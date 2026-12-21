using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using DPFP;
using DPFP.Capture;
using DPFP.Processing;
using DPFP.Verification;

namespace JsoRecepcion
{
    public class FingerprintMatchEventArgs : EventArgs
    {
        public bool Matched { get; set; }
        public bool IsActive { get; set; }
        public string MemberId { get; set; } = "";
        public string MemberName { get; set; } = "";
        public string Phone { get; set; } = "";
        public string Plan { get; set; } = "Mensualidad";
        public string GymId { get; set; } = "default";
        public string MemberStatus { get; set; } = "active";
        public string ExpiryDate { get; set; } = "";
        public int Streak { get; set; }
        public long VerifyLatencyMs { get; set; }
        public string TemplateBase64 { get; set; } = "";
        public string FpHash { get; set; } = "";
        public string HuellaId { get; set; } = "";
    }

    public class EnrollmentStepEventArgs : EventArgs
    {
        public int Step { get; set; }
        public int FeaturesNeeded { get; set; }
        public bool Completed { get; set; }
        public bool Failed { get; set; }
        public string MemberId { get; set; } = "";
        public string TemplateBase64 { get; set; } = "";
        public string HuellaId { get; set; } = "";
        public string FpHash { get; set; } = "";
        public string Message { get; set; } = "";
    }

    public class FingerprintService : DPFP.Capture.EventHandler, IDisposable
    {
        // PROBABILITY_ONE / 10000 (0x7FFFFFFF / 10000 ≈ 0.01% FAR): umbral equilibrado para gimnasio
        private const int TargetFarRequested = 214748;
        private const int PerMemberCooldownSeconds = 3;
        private const int EnrollmentRequiredTouches = 4;

        private sealed class IndexedTemplateEntry
        {
            public string CacheKey { get; set; } = "";
            public string MemberId { get; set; } = "";
            public string MemberName { get; set; } = "Socio";
            public string Phone { get; set; } = "";
            public string Plan { get; set; } = "Mensualidad";
            public string GymId { get; set; } = "default";
            public string Status { get; set; } = "active";
            public string ExpiryDate { get; set; } = "";
            public int Streak { get; set; }
            public string FingerprintId { get; set; } = "";
            public Template Template { get; set; }
        }

        private readonly object lockObj = new object();
        private Capture capturer;
        private Enrollment enroller;
        private int _enrolledTouchCount = 0;
        private bool _isCapturing = false;
        private bool isEnrolling;
        private int _enrollmentPausedFlag = 0;
        private int _isProcessingFlag = 0;
        private int _isRecoveringFlag = 0;
        private volatile string _readerHardwareState = "DISCONNECTED";
        private string enrollingMemberId = "";
        private readonly ConcurrentDictionary<string, DateTime> _memberCooldownUntil =
            new ConcurrentDictionary<string, DateTime>(StringComparer.OrdinalIgnoreCase);
        private List<MemberCacheEntry> membersPool = new List<MemberCacheEntry>();
        private readonly ConcurrentDictionary<string, Template> binaryTemplates =
            new ConcurrentDictionary<string, Template>(StringComparer.OrdinalIgnoreCase);
        private readonly ConcurrentDictionary<string, string> _cachedTemplateB64ByKey =
            new ConcurrentDictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        private List<IndexedTemplateEntry> _ramTemplatesPool = new List<IndexedTemplateEntry>();

        public string ReaderHardwareState => _readerHardwareState;
        public bool IsEnrollmentPaused => Interlocked.CompareExchange(ref _enrollmentPausedFlag, 0, 0) == 1;
        public string HuellasFolder { get; private set; }
        public int EnrolledTemplatesCount
        {
            get
            {
                List<IndexedTemplateEntry> snap = Volatile.Read(ref _ramTemplatesPool);
                return Math.Max(binaryTemplates.Count, snap?.Count ?? 0);
            }
        }
        public bool IsReaderConnected { get; private set; }
        public bool IsCapturing
        {
            get
            {
                lock (lockObj)
                {
                    return _isCapturing;
                }
            }
        }
        public string ReaderProductName { get; private set; } = "DigitalPersona U.are.U 4500";
        public string LastStatusMessage { get; private set; } = "Inicializando lector biométrico...";
        public bool IsReaderBusyConflict { get; private set; }
        public string ConflictDetail { get; private set; } = "";

        public FingerprintService()
        {
            HuellasFolder = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "huellas");
            try
            {
                Directory.CreateDirectory(HuellasFolder);
            }
            catch
            {
                HuellasFolder = !string.IsNullOrWhiteSpace(Program.HuellasRoot)
                    ? Program.HuellasRoot
                    : Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "huellas");
            }
        }

        public static bool IsExpiryValidLocal(string status, string expiryDateRaw)
        {
            string s = (status ?? "").Trim().ToLowerInvariant();
            if (s == "inactive" || s == "inactivo" || s == "suspended" || s == "suspendido")
            {
                return false;
            }
            if (string.IsNullOrWhiteSpace(expiryDateRaw))
            {
                return true;
            }
            string trimmed = expiryDateRaw.Trim();
            string datePart = trimmed.Length >= 10 ? trimmed.Substring(0, 10) : trimmed;
            if (DateTime.TryParseExact(
                datePart,
                "yyyy-MM-dd",
                CultureInfo.InvariantCulture,
                DateTimeStyles.None,
                out DateTime exactExp))
            {
                return exactExp.Date >= DateTime.Now.Date;
            }
            if (DateTime.TryParse(trimmed, CultureInfo.CurrentCulture, DateTimeStyles.AssumeLocal, out DateTime parsedExp))
            {
                return parsedExp.Date >= DateTime.Now.Date;
            }
            return true;
        }

        private static string SanitizeMemberIdForFile(string memberId)
        {
            if (string.IsNullOrWhiteSpace(memberId)) return "";
            StringBuilder sb = new StringBuilder();
            foreach (char ch in memberId.Trim())
            {
                if (char.IsLetterOrDigit(ch) || ch == '-' || ch == '_' || ch == '.')
                {
                    sb.Append(ch);
                }
            }
            return sb.ToString();
        }

        public string GetTemplateFilePath(string memberId)
        {
            string clean = SanitizeMemberIdForFile(memberId);
            if (string.IsNullOrWhiteSpace(clean)) return "";
            return Path.Combine(HuellasFolder, clean + ".fpt");
        }

        private static string ExtractMemberIdFromKey(string cacheKey)
        {
            if (string.IsNullOrWhiteSpace(cacheKey)) return "";
            string clean = cacheKey.Trim();
            int sep = clean.IndexOf("__", StringComparison.Ordinal);
            return sep > 0 ? clean.Substring(0, sep).Trim() : clean;
        }

        private static Template HydrateTemplateBase64(string templateBase64)
        {
            if (string.IsNullOrWhiteSpace(templateBase64)) return null;
            try
            {
                byte[] tplBytes = Convert.FromBase64String(templateBase64.Trim());
                using MemoryStream ms = new MemoryStream(tplBytes);
                return new Template(ms);
            }
            catch
            {
                return null;
            }
        }

        private static IndexedTemplateEntry BuildEntry(MemberCacheEntry meta, string cacheKey, string fpId, Template tpl)
        {
            string expRaw = !string.IsNullOrWhiteSpace(meta?.expiry_date)
                ? meta.expiry_date.Trim()
                : (!string.IsNullOrWhiteSpace(meta?.expires_at) ? meta.expires_at.Trim() : "");
            string cleanExp = expRaw.Length >= 10 ? expRaw.Substring(0, 10) : expRaw;
            return new IndexedTemplateEntry
            {
                CacheKey = cacheKey,
                MemberId = (meta?.id ?? ExtractMemberIdFromKey(cacheKey)).Trim(),
                MemberName = !string.IsNullOrWhiteSpace(meta?.name) ? meta.name.Trim() : "Socio",
                Phone = (meta?.phone ?? "").Trim(),
                Plan = !string.IsNullOrWhiteSpace(meta?.plan) ? meta.plan.Trim() : "Mensualidad",
                GymId = !string.IsNullOrWhiteSpace(meta?.gym_id) ? meta.gym_id.Trim() : "default",
                Status = !string.IsNullOrWhiteSpace(meta?.status) ? meta.status.Trim() : "active",
                ExpiryDate = cleanExp,
                Streak = meta?.streak ?? 0,
                FingerprintId = !string.IsNullOrWhiteSpace(fpId) ? fpId.Trim() : (!string.IsNullOrWhiteSpace(meta?.fingerprint_id) ? meta.fingerprint_id.Trim() : (meta?.id ?? "")),
                Template = tpl,
            };
        }

        private void RebuildIndexedRamPool()
        {
            List<MemberCacheEntry> snapshot;
            lock (lockObj)
            {
                snapshot = new List<MemberCacheEntry>(membersPool);
            }

            Dictionary<string, MemberCacheEntry> memberById = new Dictionary<string, MemberCacheEntry>(StringComparer.OrdinalIgnoreCase);
            foreach (MemberCacheEntry m in snapshot)
            {
                if (m == null || string.IsNullOrWhiteSpace(m.id)) continue;
                memberById[m.id.Trim()] = m;
            }

            List<IndexedTemplateEntry> nextIndex = new List<IndexedTemplateEntry>();
            HashSet<string> seenKeys = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

            // 1) Deserialización incremental de plantillas en RAM con try/catch individual por socio
            // Solo decodifica y guarda en disco los archivos .fpt nuevos o modificados
            foreach (MemberCacheEntry m in snapshot)
            {
                try
                {
                    if (m == null || string.IsNullOrWhiteSpace(m.id)) continue;
                    string memberId = m.id.Trim();
                    string fpId = !string.IsNullOrWhiteSpace(m.fingerprint_id) ? m.fingerprint_id.Trim() : memberId;

                    if (!string.IsNullOrWhiteSpace(m.fingerprint_template) && !seenKeys.Contains(memberId))
                    {
                        Template tpl = ResolveOrDecodeIncrementalTemplate(memberId, m.fingerprint_template);
                        if (tpl == null)
                        {
                            binaryTemplates.TryGetValue(memberId, out tpl);
                        }
                        if (tpl != null)
                        {
                            seenKeys.Add(memberId);
                            nextIndex.Add(BuildEntry(m, memberId, fpId, tpl));
                        }
                    }

                    string altKey = memberId + "__alt";
                    if (!string.IsNullOrWhiteSpace(m.fingerprint_template_alt) && !seenKeys.Contains(altKey))
                    {
                        Template altTpl = ResolveOrDecodeIncrementalTemplate(altKey, m.fingerprint_template_alt);
                        if (altTpl == null)
                        {
                            binaryTemplates.TryGetValue(altKey, out altTpl);
                        }
                        if (altTpl != null)
                        {
                            seenKeys.Add(altKey);
                            nextIndex.Add(BuildEntry(m, altKey, fpId, altTpl));
                        }
                    }

                    if (m.fingerprint_templates != null)
                    {
                        int extraIdx = 0;
                        foreach (MemberFingerprintEntry extra in m.fingerprint_templates)
                        {
                            extraIdx++;
                            if (extra == null || string.IsNullOrWhiteSpace(extra.fingerprint_template)) continue;
                            string suffix = !string.IsNullOrWhiteSpace(extra.id)
                                ? SanitizeMemberIdForFile(extra.id)
                                : ("fp" + extraIdx);
                            string extraKey = memberId + "__" + (string.IsNullOrWhiteSpace(suffix) ? ("fp" + extraIdx) : suffix);
                            if (seenKeys.Contains(extraKey)) continue;
                            Template extraTpl = ResolveOrDecodeIncrementalTemplate(extraKey, extra.fingerprint_template);
                            if (extraTpl != null)
                            {
                                seenKeys.Add(extraKey);
                                string entryFpId = !string.IsNullOrWhiteSpace(extra.fingerprint_id) ? extra.fingerprint_id : fpId;
                                nextIndex.Add(BuildEntry(m, extraKey, entryFpId, extraTpl));
                            }
                        }
                    }
                }
                catch
                {
                    // Ignorar plantilla corrupta o error individual de deserialización por socio sin interrumpir el resto
                }
            }

            // 2) Complementar con archivos locales *.fpt aún no presentes en el pool remoto (ej. enrolamiento offline reciente)
            foreach (KeyValuePair<string, Template> kvp in binaryTemplates)
            {
                try
                {
                    if (kvp.Value == null || string.IsNullOrWhiteSpace(kvp.Key)) continue;
                    string cacheKey = kvp.Key.Trim();
                    if (seenKeys.Contains(cacheKey)) continue;
                    string memberId = ExtractMemberIdFromKey(cacheKey);
                    if (string.IsNullOrWhiteSpace(memberId)) continue;
                    seenKeys.Add(cacheKey);
                    memberById.TryGetValue(memberId, out MemberCacheEntry meta);
                    nextIndex.Add(BuildEntry(
                        meta ?? new MemberCacheEntry { id = memberId, name = "Socio" },
                        cacheKey,
                        !string.IsNullOrWhiteSpace(meta?.fingerprint_id) ? meta.fingerprint_id : memberId,
                        kvp.Value
                    ));
                }
                catch
                {
                    // Ignorar entrada .fpt defectuosa individual
                }
            }

            // Reemplazo atómico lock-free de la referencia en RAM
            Interlocked.Exchange(ref _ramTemplatesPool, nextIndex);
        }

        private Template ResolveOrDecodeIncrementalTemplate(string cacheKey, string templateBase64)
        {
            if (string.IsNullOrWhiteSpace(cacheKey) || string.IsNullOrWhiteSpace(templateBase64)) return null;
            string cleanKey = cacheKey.Trim();
            string cleanB64 = templateBase64.Trim();

            if (_cachedTemplateB64ByKey.TryGetValue(cleanKey, out string existingB64) &&
                string.Equals(existingB64, cleanB64, StringComparison.Ordinal) &&
                binaryTemplates.TryGetValue(cleanKey, out Template existingTpl) &&
                existingTpl != null)
            {
                return existingTpl;
            }

            Template decoded = HydrateTemplateBase64(cleanB64);
            if (decoded == null) return null;

            binaryTemplates[cleanKey] = decoded;
            _cachedTemplateB64ByKey[cleanKey] = cleanB64;
            SaveBinaryTemplateToDisk(cleanKey, decoded, skipRebuild: true);
            return decoded;
        }

        public int LoadAllBinaryTemplatesFromDisk()
        {
            int loaded = 0;
            try
            {
                Directory.CreateDirectory(HuellasFolder);
                binaryTemplates.Clear();
                _cachedTemplateB64ByKey.Clear();
                foreach (string file in Directory.GetFiles(HuellasFolder, "*.fpt"))
                {
                    try
                    {
                        string cacheKey = Path.GetFileNameWithoutExtension(file);
                        if (string.IsNullOrWhiteSpace(cacheKey)) continue;
                        byte[] rawBytes = File.ReadAllBytes(file);
                        using MemoryStream ms = new MemoryStream(rawBytes);
                        Template tpl = new Template(ms);
                        binaryTemplates[cacheKey] = tpl;
                        _cachedTemplateB64ByKey[cacheKey] = Convert.ToBase64String(rawBytes);
                        loaded++;
                    }
                    catch
                    {
                        // Ignorar archivos .fpt dañados sin romper el arranque
                    }
                }
            }
            catch { }
            RebuildIndexedRamPool();
            return loaded;
        }

        public bool SaveBinaryTemplateToDisk(string cacheKey, Template tpl, bool skipRebuild = false)
        {
            if (tpl == null || string.IsNullOrWhiteSpace(cacheKey)) return false;
            try
            {
                Directory.CreateDirectory(HuellasFolder);
                string cleanKey = cacheKey.Trim();
                string filePath = GetTemplateFilePath(cleanKey);
                if (string.IsNullOrWhiteSpace(filePath)) return false;
                byte[] bytes = tpl.Bytes;
                string newB64 = bytes != null ? Convert.ToBase64String(bytes) : "";
                if (File.Exists(filePath) &&
                    _cachedTemplateB64ByKey.TryGetValue(cleanKey, out string existingB64) &&
                    string.Equals(existingB64, newB64, StringComparison.Ordinal))
                {
                    binaryTemplates[cleanKey] = tpl;
                    if (!skipRebuild) RebuildIndexedRamPool();
                    return true;
                }
                using (FileStream fs = File.Create(filePath))
                {
                    tpl.Serialize(fs);
                    fs.Flush();
                }
                binaryTemplates[cleanKey] = tpl;
                if (!string.IsNullOrWhiteSpace(newB64))
                {
                    _cachedTemplateB64ByKey[cleanKey] = newB64;
                }
                if (!skipRebuild) RebuildIndexedRamPool();
                return true;
            }
            catch
            {
                return false;
            }
        }

        public bool SaveBinaryTemplateBase64(string memberId, string templateBase64)
        {
            if (string.IsNullOrWhiteSpace(memberId) || string.IsNullOrWhiteSpace(templateBase64)) return false;
            try
            {
                byte[] raw = Convert.FromBase64String(templateBase64.Trim());
                using MemoryStream ms = new MemoryStream(raw);
                Template tpl = new Template(ms);
                return SaveBinaryTemplateToDisk(memberId.Trim(), tpl);
            }
            catch
            {
                return false;
            }
        }

        public bool SaveSecondaryBinaryTemplateBase64(string memberId, string slotOrFpId, string templateBase64)
        {
            if (string.IsNullOrWhiteSpace(memberId) || string.IsNullOrWhiteSpace(templateBase64)) return false;
            string cleanSlot = SanitizeMemberIdForFile(string.IsNullOrWhiteSpace(slotOrFpId) ? "alt" : slotOrFpId);
            string cacheKey = memberId.Trim() + "__" + (string.IsNullOrWhiteSpace(cleanSlot) ? "alt" : cleanSlot);
            return SaveBinaryTemplateBase64(cacheKey, templateBase64);
        }

        public bool DeleteBinaryTemplate(string memberId)
        {
            if (string.IsNullOrWhiteSpace(memberId)) return false;
            string cleanId = memberId.Trim();
            foreach (string key in binaryTemplates.Keys)
            {
                if (string.Equals(ExtractMemberIdFromKey(key), cleanId, StringComparison.OrdinalIgnoreCase))
                {
                    binaryTemplates.TryRemove(key, out _);
                    _cachedTemplateB64ByKey.TryRemove(key, out _);
                    try
                    {
                        string filePath = GetTemplateFilePath(key);
                        if (!string.IsNullOrWhiteSpace(filePath) && File.Exists(filePath))
                        {
                            File.Delete(filePath);
                        }
                    }
                    catch { }
                }
            }
            RebuildIndexedRamPool();
            return true;
        }

        public event EventHandler<FingerprintMatchEventArgs> FingerprintVerified;
        public event EventHandler<EnrollmentStepEventArgs> EnrollmentStep;
        public event EventHandler<string> ReaderStatusChanged;
        public event EventHandler<string> HardwareError;

        public void SetMembersPool(List<MemberCacheEntry> members)
        {
            lock (lockObj)
            {
                membersPool = members != null ? new List<MemberCacheEntry>(members) : new List<MemberCacheEntry>();
            }
            RebuildIndexedRamPool();
        }

        public void RefreshReaderPresence()
        {
            if (IsEnrollmentPaused || isEnrolling) return;
            try
            {
                ReadersCollection readers = new ReadersCollection();
                bool hasReader = readers != null && readers.Count > 0;
                if (hasReader)
                {
                    foreach (ReaderDescription rd in readers.Values)
                    {
                        if (!string.IsNullOrEmpty(rd.ProductName))
                        {
                            ReaderProductName = rd.ProductName;
                        }
                        break;
                    }
                    if (IsCapturing && IsReaderConnected)
                    {
                        _readerHardwareState = "ONLINE";
                        return;
                    }
                    // Lector físico presente pero captura detenida/desconectada: lanzar auto-recuperación sin borrar RAM
                    IsReaderConnected = false;
                    _readerHardwareState = "RECOVERING";
                    TriggerAutoRecoveryAsync();
                }
                else
                {
                    bool wasConnectedOrCapturing = IsReaderConnected || IsCapturing;
                    if (IsCapturing || capturer != null)
                    {
                        StopCapture();
                    }
                    IsReaderConnected = false;
                    if (_isRecoveringFlag == 0)
                    {
                        _readerHardwareState = "DISCONNECTED";
                    }
                    if (wasConnectedOrCapturing)
                    {
                        LastStatusMessage = "Lector DigitalPersona U.are.U 4500 desconectado (USB).";
                        ReaderStatusChanged?.Invoke(this, LastStatusMessage);
                    }
                }
            }
            catch
            {
                // No bloquear timer de presencia
            }
        }

        private void TriggerAutoRecoveryAsync()
        {
            if (IsEnrollmentPaused || isEnrolling) return;
            if (Interlocked.CompareExchange(ref _isRecoveringFlag, 1, 0) != 0)
            {
                return;
            }

            _ = Task.Run(async () =>
            {
                try
                {
                    _readerHardwareState = "RECOVERING";
                    LastStatusMessage = "Reconectando lector biométrico U.are.U 4500...";
                    ReaderStatusChanged?.Invoke(this, LastStatusMessage);

                    // Cerrar y liberar limpiamente handle previo de Capture SIN tocar _ramTemplatesPool
                    StopCapture();
                    await Task.Delay(1000).ConfigureAwait(false);

                    if (IsEnrollmentPaused || isEnrolling) return;

                    ReadersCollection readers = new ReadersCollection();
                    if (readers == null || readers.Count <= 0)
                    {
                        IsReaderConnected = false;
                        _readerHardwareState = "DISCONNECTED";
                        LastStatusMessage = "Lector DigitalPersona U.are.U 4500 desconectado (USB).";
                        ReaderStatusChanged?.Invoke(this, LastStatusMessage);
                        return;
                    }

                    bool started = StartContinuousCapture(forceRestart: true);
                    _readerHardwareState = started ? "ONLINE" : "DISCONNECTED";
                }
                catch
                {
                    IsReaderConnected = false;
                    _readerHardwareState = "DISCONNECTED";
                }
                finally
                {
                    Interlocked.Exchange(ref _isRecoveringFlag, 0);
                }
            });
        }

        public bool StartContinuousCapture(bool forceRestart = false)
        {
            lock (lockObj)
            {
                if (!forceRestart && _isCapturing && capturer != null)
                {
                    IsReaderConnected = true;
                    _readerHardwareState = "ONLINE";
                    return true;
                }
            }

            if (forceRestart)
            {
                StopCapture();
            }

            try
            {
                ReadersCollection readers = new ReadersCollection();
                if (readers.Count <= 0)
                {
                    IsReaderConnected = false;
                    _readerHardwareState = "DISCONNECTED";
                    LastStatusMessage = "Lector DigitalPersona U.are.U 4500 desconectado.";
                    ReaderStatusChanged?.Invoke(this, LastStatusMessage);
                    return false;
                }

                foreach (ReaderDescription rd in readers.Values)
                {
                    if (!string.IsNullOrEmpty(rd.ProductName))
                    {
                        ReaderProductName = rd.ProductName;
                    }
                    break;
                }

                // Abrir el lector DigitalPersona UNA sola vez con Priority.Low y sin número de serie fijo
                Capture created = new Capture(Priority.Low);
                created.EventHandler = this;
                created.StartCapture();

                lock (lockObj)
                {
                    capturer = created;
                    _isCapturing = true;
                }
                IsReaderConnected = true;
                _readerHardwareState = "ONLINE";
                IsReaderBusyConflict = false;
                ConflictDetail = "";
                LastStatusMessage = "Lector conectado (" + ReaderProductName + ")";
                ReaderStatusChanged?.Invoke(this, LastStatusMessage);
                return true;
            }
            catch (Exception ex)
            {
                IsReaderConnected = false;
                _readerHardwareState = "DISCONNECTED";
                bool isBusy = IsAcquisitionBusyMessage(ex.Message);
                IsReaderBusyConflict = isBusy;
                ConflictDetail = isBusy
                    ? "El lector de huella está siendo usado por otro programa (" + ex.Message + ")"
                    : "";
                LastStatusMessage = isBusy
                    ? "El lector de huella está siendo usado por otro programa: " + ex.Message
                    : "Error iniciando U.are.U 4500: " + ex.Message;
                ReaderStatusChanged?.Invoke(this, LastStatusMessage);
                HardwareError?.Invoke(this, LastStatusMessage);
                return false;
            }
        }

        public static bool IsAcquisitionBusyMessage(string message)
        {
            if (string.IsNullOrWhiteSpace(message)) return false;
            string m = message.ToLowerInvariant();
            return m.Contains("failed to start acquisition") ||
                   m.Contains("acquisition") ||
                   m.Contains("in use") ||
                   m.Contains("en uso") ||
                   m.Contains("occupied") ||
                   m.Contains("ocupado") ||
                   m.Contains("busy") ||
                   m.Contains("access is denied") ||
                   m.Contains("acceso denegado");
        }

        public (bool Released, string Detail) ReleaseConflictingProcessesAndRestartService()
        {
            List<string> killedNames = new List<string>();
            int myPid = Environment.ProcessId;
            string[] conflictKeywords =
            {
                "gimnasio",
                "gym hdeleon",
                "gymhdeleon",
                "zkfinger",
                "dpfpdemo",
                "onetouchdemo",
                "biometrico",
                "checador",
            };

            try
            {
                StopCapture();
                foreach (Process proc in Process.GetProcesses())
                {
                    try
                    {
                        if (proc.Id == myPid) continue;
                        string pname = (proc.ProcessName ?? "").Trim();
                        if (string.IsNullOrWhiteSpace(pname) ||
                            string.Equals(pname, "JSO-Recepcion", StringComparison.OrdinalIgnoreCase))
                        {
                            continue;
                        }
                        string lowerName = pname.ToLowerInvariant();
                        string lowerTitle = "";
                        try { lowerTitle = (proc.MainWindowTitle ?? "").ToLowerInvariant(); } catch { }

                        bool matchesLegacy = false;
                        foreach (string kw in conflictKeywords)
                        {
                            if (lowerName.Contains(kw) || lowerTitle.Contains(kw))
                            {
                                matchesLegacy = true;
                                break;
                            }
                        }
                        if (!matchesLegacy) continue;

                        proc.Kill(entireProcessTree: true);
                        proc.WaitForExit(1500);
                        killedNames.Add(pname);
                    }
                    catch
                    {
                        // Ignorar procesos sin permiso o que ya cerraron
                    }
                }
            }
            catch { }

            try
            {
                ProcessStartInfo psi = new ProcessStartInfo
                {
                    FileName = "cmd.exe",
                    Arguments = "/c \"net stop DpHostW /y >nul 2>&1 & net start DpHostW >nul 2>&1 & net stop WbioSrvc /y >nul 2>&1 & net start WbioSrvc >nul 2>&1\"",
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    WindowStyle = ProcessWindowStyle.Hidden
                };
                using Process svcProc = Process.Start(psi);
                svcProc?.WaitForExit(6000);
            }
            catch { }

            Thread.Sleep(350);
            bool started = StartContinuousCapture(forceRestart: true);
            string summary = started
                ? (killedNames.Count > 0
                    ? "Lector liberado (se cerró: " + string.Join(", ", killedNames) + ") y reiniciado."
                    : "Servicio biométrico y lector U.are.U 4500 liberados y reiniciados.")
                : ("No se pudo liberar automáticamente: " + LastStatusMessage);
            return (started, summary);
        }

        public void StopCapture()
        {
            lock (lockObj)
            {
                if (capturer != null)
                {
                    try
                    {
                        capturer.StopCapture();
                    }
                    catch { }
                    try
                    {
                        capturer.Dispose();
                    }
                    catch { }
                    capturer = null;
                }
                _isCapturing = false;
            }
        }

        public void BeginEnrollment(string memberId = "")
        {
            Interlocked.Exchange(ref _enrollmentPausedFlag, 1);
            int initialNeeded = EnrollmentRequiredTouches;
            bool needsStart;
            lock (lockObj)
            {
                enrollingMemberId = memberId ?? "";
                enroller = new Enrollment();
                _enrolledTouchCount = 0;
                isEnrolling = true;
                initialNeeded = Math.Max(1, (int)enroller.FeaturesNeeded);
                needsStart = !_isCapturing || capturer == null;
            }
            if (needsStart)
            {
                StartContinuousCapture(false);
            }
            EnrollmentStep?.Invoke(this, new EnrollmentStepEventArgs
            {
                Step = 0,
                FeaturesNeeded = initialNeeded,
                MemberId = memberId ?? "",
                Message = $"Verificación en pausa · Coloca el dedo en el lector U.are.U 4500 (1 de {initialNeeded})..."
            });
        }

        public void CancelEnrollment()
        {
            lock (lockObj)
            {
                isEnrolling = false;
                enroller = null;
                _enrolledTouchCount = 0;
                enrollingMemberId = "";
            }
            Interlocked.Exchange(ref _enrollmentPausedFlag, 0);
        }

        public void OnComplete(object CaptureObj, string ReaderSerialNumber, Sample Sample)
        {
            if (Interlocked.CompareExchange(ref _isProcessingFlag, 1, 0) != 0)
            {
                return;
            }

            try
            {
                bool enrollNow;
                lock (lockObj)
                {
                    enrollNow = isEnrolling || IsEnrollmentPaused;
                }

                if (enrollNow)
                {
                    HandleEnrollmentTouch(Sample);
                    return;
                }

                HandleVerificationTouch(Sample);
            }
            catch (Exception ex)
            {
                HardwareError?.Invoke(this, "Error procesando lectura biométrica: " + ex.Message);
            }
            finally
            {
                Interlocked.Exchange(ref _isProcessingFlag, 0);
            }
        }

        private void HandleEnrollmentTouch(Sample sample)
        {
            try
            {
                FeatureSet fs = ExtractFeatureSet(sample, DataPurpose.Enrollment);
                if (fs == null)
                {
                    // Descartar lecturas borrosas/no-Good en silencio sin errores ni tiempos muertos
                    return;
                }

                lock (lockObj)
                {
                    if (!isEnrolling || enroller == null) return;
                    string mid = enrollingMemberId;
                    if (_enrolledTouchCount == 0 && !string.IsNullOrWhiteSpace(mid))
                    {
                        FeatureSet dupCheckFs = ExtractFeatureSet(sample, DataPurpose.Verification);
                        if (dupCheckFs != null)
                        {
                            Verification dupVerifier = new Verification { FARRequested = TargetFarRequested };
                            List<IndexedTemplateEntry> ramSnapshot = Volatile.Read(ref _ramTemplatesPool);
                            foreach (IndexedTemplateEntry existingEntry in ramSnapshot ?? new List<IndexedTemplateEntry>())
                            {
                                if (existingEntry?.Template == null || string.IsNullOrWhiteSpace(existingEntry.MemberId)) continue;
                                if (string.Equals(existingEntry.MemberId, mid, StringComparison.OrdinalIgnoreCase)) continue;
                                try
                                {
                                    Verification.Result dupRes = new Verification.Result();
                                    dupVerifier.Verify(dupCheckFs, existingEntry.Template, ref dupRes);
                                    if (dupRes.Verified)
                                    {
                                        isEnrolling = false;
                                        enroller = null;
                                        _enrolledTouchCount = 0;
                                        enrollingMemberId = "";
                                        Interlocked.Exchange(ref _enrollmentPausedFlag, 0);

                                        EnrollmentStep?.Invoke(this, new EnrollmentStepEventArgs
                                        {
                                            Step = 0,
                                            FeaturesNeeded = EnrollmentRequiredTouches,
                                            Failed = true,
                                            MemberId = existingEntry.MemberId,
                                            Message = "Esta huella ya pertenece al socio " + existingEntry.MemberName + " (" + existingEntry.MemberId + ")."
                                        });
                                        return;
                                    }
                                }
                                catch { }
                            }
                        }
                    }

                    try
                    {
                        enroller.AddFeatures(fs);
                        _enrolledTouchCount++;
                    }
                    catch
                    {
                        // Si el SDK rechaza la muestra, descartar en silencio esperando el siguiente toque óptimo
                        return;
                    }

                    string midAfter = enrollingMemberId;
                    if (enroller.TemplateStatus == Enrollment.Status.Failed)
                    {
                        enroller = new Enrollment();
                        _enrolledTouchCount = 0;
                        int resetNeeded = Math.Max(1, (int)enroller.FeaturesNeeded);
                        EnrollmentStep?.Invoke(this, new EnrollmentStepEventArgs
                        {
                            Step = 0,
                            FeaturesNeeded = resetNeeded,
                            Failed = false,
                            MemberId = midAfter,
                            Message = $"No se logró consolidar la plantilla. Reiniciando (1 de {resetNeeded})..."
                        });
                        return;
                    }

                    int needed = Math.Max(0, (int)enroller.FeaturesNeeded);
                    int stepNow = Math.Max(1, EnrollmentRequiredTouches - needed);

                    if (enroller.TemplateStatus == Enrollment.Status.Ready && needed == 0 && enroller.Template != null)
                    {
                        Template enrolledTemplate = enroller.Template;
                        byte[] bytes = enrolledTemplate.Bytes;
                        string tplB64 = Convert.ToBase64String(bytes);
                        if (string.IsNullOrWhiteSpace(tplB64) || tplB64.Trim().Length <= 20)
                        {
                            enroller = new Enrollment();
                            _enrolledTouchCount = 0;
                            EnrollmentStep?.Invoke(this, new EnrollmentStepEventArgs
                            {
                                Step = 0,
                                FeaturesNeeded = EnrollmentRequiredTouches,
                                Failed = true,
                                MemberId = midAfter,
                                Message = "La plantilla generada está incompleta, vuelve a capturar los 4 toques."
                            });
                            return;
                        }

                        string fpHash = ComputeSha256(bytes);
                        string huellaId = !string.IsNullOrWhiteSpace(midAfter)
                            ? midAfter
                            : ("FP-" + fpHash.Substring(0, 12).ToUpperInvariant());

                        if (!string.IsNullOrWhiteSpace(midAfter))
                        {
                            SaveBinaryTemplateToDisk(midAfter, enrolledTemplate);
                        }

                        isEnrolling = false;
                        enroller = null;
                        _enrolledTouchCount = 0;
                        enrollingMemberId = "";
                        Interlocked.Exchange(ref _enrollmentPausedFlag, 0);

                        EnrollmentStep?.Invoke(this, new EnrollmentStepEventArgs
                        {
                            Step = EnrollmentRequiredTouches,
                            FeaturesNeeded = 0,
                            Completed = true,
                            MemberId = midAfter,
                            TemplateBase64 = tplB64,
                            FpHash = fpHash,
                            HuellaId = huellaId,
                            Message = "Huella guardada en binario local (.fpt) ✓ (4/4 toques)"
                        });
                        return;
                    }

                    EnrollmentStep?.Invoke(this, new EnrollmentStepEventArgs
                    {
                        Step = Math.Min(EnrollmentRequiredTouches - 1, stepNow),
                        FeaturesNeeded = needed,
                        MemberId = midAfter,
                        Message = $"Lectura {Math.Min(EnrollmentRequiredTouches - 1, stepNow)} de {EnrollmentRequiredTouches} capturada ✓ Coloca el mismo dedo nuevamente (faltan {needed})..."
                    });
                }
            }
            catch (Exception ex)
            {
                string mid;
                lock (lockObj)
                {
                    mid = enrollingMemberId;
                    isEnrolling = false;
                    enroller = null;
                    _enrolledTouchCount = 0;
                    enrollingMemberId = "";
                }
                Interlocked.Exchange(ref _enrollmentPausedFlag, 0);
                EnrollmentStep?.Invoke(this, new EnrollmentStepEventArgs
                {
                    Step = 0,
                    FeaturesNeeded = EnrollmentRequiredTouches,
                    Failed = true,
                    MemberId = mid,
                    Message = "Error de enrolamiento: " + ex.Message
                });
            }
        }

        private void HandleVerificationTouch(Sample sample)
        {
            if (IsEnrollmentPaused) return;
            Stopwatch sw = Stopwatch.StartNew();

            FeatureSet fs = ExtractFeatureSet(sample, DataPurpose.Verification);
            if (fs == null)
            {
                // Descartar lecturas borrosas/no-Good en silencio sin disparar errores ni tiempos muertos
                return;
            }

            if (IsEnrollmentPaused) return;

            byte[] fsBytes = fs.Bytes;
            string fsB64 = Convert.ToBase64String(fsBytes);
            string fpHash = ComputeSha256(fsBytes);
            string huellaId = "FP-" + fpHash.Substring(0, 12).ToUpperInvariant();

            // Lectura atómica exclusiva de los DPFPTemplate cargados en RAM (0 peticiones HTTP / 0 espera a disco)
            List<IndexedTemplateEntry> ramPool = Volatile.Read(ref _ramTemplatesPool);

            Verification verifier = new Verification { FARRequested = TargetFarRequested };
            IndexedTemplateEntry bestMatch = null;
            int bestFarAchieved = int.MaxValue;

            if (ramPool != null)
            {
                foreach (IndexedTemplateEntry entry in ramPool)
                {
                    if (entry?.Template == null || string.IsNullOrWhiteSpace(entry.MemberId)) continue;
                    try
                    {
                        Verification.Result result = new Verification.Result();
                        verifier.Verify(fs, entry.Template, ref result);
                        if (result.Verified && result.FARAchieved < bestFarAchieved)
                        {
                            bestFarAchieved = result.FARAchieved;
                            bestMatch = entry;
                        }
                    }
                    catch
                    {
                        // Ignorar plantilla corrupta individual y continuar con la siguiente
                    }
                }
            }

            if (IsEnrollmentPaused) return;

            if (bestMatch != null && !string.IsNullOrWhiteSpace(bestMatch.MemberId))
            {
                string matchedMemberId = bestMatch.MemberId.Trim();
                DateTime nowLocal = DateTime.Now;

                // Cooldown estricto de 1 segundo por member_id individual para evitar dobles registros del mismo socio
                if (_memberCooldownUntil.TryGetValue(matchedMemberId, out DateTime cooldownUntil) && nowLocal < cooldownUntil)
                {
                    return;
                }

                _memberCooldownUntil[matchedMemberId] = nowLocal.AddSeconds(PerMemberCooldownSeconds);

                // Limpiar entradas expiradas del diccionario de cooldown sin bloquear
                foreach (var kv in _memberCooldownUntil)
                {
                    if (kv.Value <= nowLocal)
                    {
                        _memberCooldownUntil.TryRemove(kv.Key, out _);
                    }
                }

                bool isActive = IsExpiryValidLocal(bestMatch.Status, bestMatch.ExpiryDate);
                sw.Stop();

                FingerprintVerified?.Invoke(this, new FingerprintMatchEventArgs
                {
                    Matched = true,
                    IsActive = isActive,
                    MemberId = matchedMemberId,
                    MemberName = !string.IsNullOrWhiteSpace(bestMatch.MemberName) ? bestMatch.MemberName : "Socio",
                    Phone = bestMatch.Phone ?? "",
                    Plan = !string.IsNullOrWhiteSpace(bestMatch.Plan) ? bestMatch.Plan : "Mensualidad",
                    GymId = !string.IsNullOrWhiteSpace(bestMatch.GymId) ? bestMatch.GymId : "default",
                    MemberStatus = !string.IsNullOrWhiteSpace(bestMatch.Status) ? bestMatch.Status : "active",
                    ExpiryDate = bestMatch.ExpiryDate ?? "",
                    Streak = bestMatch.Streak,
                    VerifyLatencyMs = sw.ElapsedMilliseconds,
                    TemplateBase64 = fsB64,
                    FpHash = fpHash,
                    HuellaId = !string.IsNullOrWhiteSpace(bestMatch.FingerprintId) ? bestMatch.FingerprintId : matchedMemberId
                });
                return;
            }

            sw.Stop();
            FingerprintVerified?.Invoke(this, new FingerprintMatchEventArgs
            {
                Matched = false,
                IsActive = false,
                MemberId = "",
                MemberName = "",
                VerifyLatencyMs = sw.ElapsedMilliseconds,
                TemplateBase64 = fsB64,
                FpHash = fpHash,
                HuellaId = huellaId
            });
        }

        private static FeatureSet ExtractFeatureSet(Sample sample, DataPurpose purpose)
        {
            try
            {
                FeatureExtraction fx = new FeatureExtraction();
                CaptureFeedback feedback = CaptureFeedback.None;
                FeatureSet fs = new FeatureSet();
                fx.CreateFeatureSet(sample, purpose, ref feedback, ref fs);

                // Aceptar únicamente capturas con calidad óptima (CaptureFeedback.Good)
                if (feedback != CaptureFeedback.Good)
                {
                    return null;
                }

                byte[] raw = fs?.Bytes;
                return raw != null && raw.Length > 0 ? fs : null;
            }
            catch
            {
                return null;
            }
        }

        private static string ComputeSha256(byte[] data)
        {
            using SHA256 sha = SHA256.Create();
            byte[] h = sha.ComputeHash(data);
            StringBuilder sb = new StringBuilder(h.Length * 2);
            foreach (byte b in h) sb.Append(b.ToString("x2"));
            return sb.ToString();
        }

        public void OnFingerTouch(object CaptureObj, string ReaderSerialNumber)
        {
            ReaderStatusChanged?.Invoke(this, "Dedo detectado en el lector...");
        }

        public void OnFingerGone(object CaptureObj, string ReaderSerialNumber)
        {
            ReaderStatusChanged?.Invoke(this, (IsEnrollmentPaused || isEnrolling) ? "Enrolando huella..." : "Lector conectado (" + ReaderProductName + ")");
        }

        public void OnReaderConnect(object CaptureObj, string ReaderSerialNumber)
        {
            try
            {
                ReadersCollection readers = new ReadersCollection();
                foreach (ReaderDescription rd in readers.Values)
                {
                    if (!string.IsNullOrEmpty(rd.ProductName))
                    {
                        ReaderProductName = rd.ProductName;
                    }
                    break;
                }
            }
            catch { }

            IsReaderConnected = true;
            LastStatusMessage = "Lector conectado (" + ReaderProductName + ")";
            ReaderStatusChanged?.Invoke(this, LastStatusMessage);
        }

        public void OnReaderDisconnect(object CaptureObj, string ReaderSerialNumber)
        {
            IsReaderConnected = false;
            _readerHardwareState = "RECOVERING";
            LastStatusMessage = "Lector DigitalPersona desconectado (USB). Reconectando...";
            ReaderStatusChanged?.Invoke(this, LastStatusMessage);
            TriggerAutoRecoveryAsync();
        }

        public void OnSampleQuality(object CaptureObj, string ReaderSerialNumber, CaptureFeedback CaptureFeedback)
        {
            // Descartar lecturas borrosas en silencio sin disparar errores ni tiempos muertos
        }

        public void Dispose()
        {
            StopCapture();
        }
    }
}

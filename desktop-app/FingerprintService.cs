using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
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
        private const int PerMemberCooldownSeconds = 15;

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
        private readonly List<byte[]> validEnrollFeatures = new List<byte[]>(3);
        private bool _isCapturing = false;
        private bool isEnrolling;
        private int _enrollmentPausedFlag = 0;
        private string enrollingMemberId = "";
        private string activeReaderSerial = "";
        private DateTime verificationCooldownUntilUtc = DateTime.MinValue;
        private DateTime enrollmentTouchDebounceUntilUtc = DateTime.MinValue;
        private readonly ConcurrentDictionary<string, DateTime> _memberCooldownUntil =
            new ConcurrentDictionary<string, DateTime>(StringComparer.OrdinalIgnoreCase);
        private List<MemberCacheEntry> membersPool = new List<MemberCacheEntry>();
        private readonly ConcurrentDictionary<string, Template> binaryTemplates =
            new ConcurrentDictionary<string, Template>(StringComparer.OrdinalIgnoreCase);
        private List<IndexedTemplateEntry> _ramTemplatesPool = new List<IndexedTemplateEntry>();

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

            // 1) Deserializar plantillas de cada socio en RAM con try/catch individual por socio
            foreach (MemberCacheEntry m in snapshot)
            {
                try
                {
                    if (m == null || string.IsNullOrWhiteSpace(m.id)) continue;
                    string memberId = m.id.Trim();
                    string fpId = !string.IsNullOrWhiteSpace(m.fingerprint_id) ? m.fingerprint_id.Trim() : memberId;

                    if (!string.IsNullOrWhiteSpace(m.fingerprint_template) && !seenKeys.Contains(memberId))
                    {
                        Template tpl = HydrateTemplateBase64(m.fingerprint_template);
                        if (tpl == null)
                        {
                            binaryTemplates.TryGetValue(memberId, out tpl);
                        }
                        if (tpl != null)
                        {
                            seenKeys.Add(memberId);
                            binaryTemplates[memberId] = tpl;
                            SaveBinaryTemplateToDisk(memberId, tpl, skipRebuild: true);
                            nextIndex.Add(BuildEntry(m, memberId, fpId, tpl));
                        }
                    }

                    string altKey = memberId + "__alt";
                    if (!string.IsNullOrWhiteSpace(m.fingerprint_template_alt) && !seenKeys.Contains(altKey))
                    {
                        Template altTpl = HydrateTemplateBase64(m.fingerprint_template_alt);
                        if (altTpl == null)
                        {
                            binaryTemplates.TryGetValue(altKey, out altTpl);
                        }
                        if (altTpl != null)
                        {
                            seenKeys.Add(altKey);
                            binaryTemplates[altKey] = altTpl;
                            SaveBinaryTemplateToDisk(altKey, altTpl, skipRebuild: true);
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
                            Template extraTpl = HydrateTemplateBase64(extra.fingerprint_template);
                            if (extraTpl != null)
                            {
                                seenKeys.Add(extraKey);
                                binaryTemplates[extraKey] = extraTpl;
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

        public int LoadAllBinaryTemplatesFromDisk()
        {
            int loaded = 0;
            try
            {
                Directory.CreateDirectory(HuellasFolder);
                binaryTemplates.Clear();
                foreach (string file in Directory.GetFiles(HuellasFolder, "*.fpt"))
                {
                    try
                    {
                        string cacheKey = Path.GetFileNameWithoutExtension(file);
                        if (string.IsNullOrWhiteSpace(cacheKey)) continue;
                        using FileStream fs = File.OpenRead(file);
                        Template tpl = new Template(fs);
                        binaryTemplates[cacheKey] = tpl;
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
                using (FileStream fs = File.Create(filePath))
                {
                    tpl.Serialize(fs);
                    fs.Flush();
                }
                binaryTemplates[cleanKey] = tpl;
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

        public void ActivateCooldown(double seconds = 2.5)
        {
            lock (lockObj)
            {
                DateTime next = DateTime.UtcNow.AddSeconds(Math.Max(0.5, seconds));
                if (next > verificationCooldownUntilUtc)
                {
                    verificationCooldownUntilUtc = next;
                }
            }
        }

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
                    bool needsStart;
                    lock (lockObj)
                    {
                        needsStart = !_isCapturing || capturer == null;
                    }
                    if (needsStart)
                    {
                        StartContinuousCapture(false);
                    }
                }
                else
                {
                    bool wasActive;
                    lock (lockObj)
                    {
                        wasActive = IsReaderConnected || _isCapturing || capturer != null;
                    }
                    if (wasActive)
                    {
                        StopCapture();
                        IsReaderConnected = false;
                        LastStatusMessage = "Lector DigitalPersona U.are.U 4500 desconectado (USB).";
                        ReaderStatusChanged?.Invoke(this, LastStatusMessage);
                    }
                }
            }
            catch
            {
                StopCapture();
                if (IsReaderConnected)
                {
                    IsReaderConnected = false;
                    ReaderStatusChanged?.Invoke(this, "Lector DigitalPersona desconectado.");
                }
            }
        }

        public bool StartContinuousCapture(bool forceRestart = false)
        {
            lock (lockObj)
            {
                if (!forceRestart && _isCapturing && capturer != null)
                {
                    IsReaderConnected = true;
                    return true;
                }
            }

            StopCapture();

            try
            {
                ReadersCollection readers = new ReadersCollection();
                if (readers.Count <= 0)
                {
                    lock (lockObj)
                    {
                        _isCapturing = false;
                        activeReaderSerial = "";
                    }
                    IsReaderConnected = false;
                    LastStatusMessage = "Lector DigitalPersona U.are.U 4500 desconectado.";
                    ReaderStatusChanged?.Invoke(this, LastStatusMessage);
                    return false;
                }

                string pickedSerial = "";
                foreach (ReaderDescription rd in readers.Values)
                {
                    if (!string.IsNullOrEmpty(rd.ProductName))
                    {
                        ReaderProductName = rd.ProductName;
                    }
                    if (!string.IsNullOrWhiteSpace(rd.SerialNumber))
                    {
                        pickedSerial = rd.SerialNumber.Trim();
                    }
                    break;
                }

                Capture created = null;
                try
                {
                    created = !string.IsNullOrWhiteSpace(pickedSerial)
                        ? new Capture(pickedSerial, Priority.High)
                        : new Capture(Priority.High);
                    created.EventHandler = this;
                    created.StartCapture();
                }
                catch
                {
                    // Reintentar con Priority.Normal después de liberar si Priority.High falló al crear adquisición
                    try { created?.StopCapture(); } catch { }
                    try { created?.Dispose(); } catch { }
                    created = !string.IsNullOrWhiteSpace(pickedSerial)
                        ? new Capture(pickedSerial, Priority.Normal)
                        : new Capture(Priority.Normal);
                    created.EventHandler = this;
                    created.StartCapture();
                }

                lock (lockObj)
                {
                    capturer = created;
                    activeReaderSerial = pickedSerial;
                    _isCapturing = true;
                }
                IsReaderConnected = true;
                IsReaderBusyConflict = false;
                ConflictDetail = "";
                LastStatusMessage = "Lector conectado (" + ReaderProductName + ")";
                ReaderStatusChanged?.Invoke(this, LastStatusMessage);
                return true;
            }
            catch (Exception ex)
            {
                StopCapture();
                IsReaderConnected = false;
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
                activeReaderSerial = "";
            }
        }

        public void BeginEnrollment(string memberId = "")
        {
            Interlocked.Exchange(ref _enrollmentPausedFlag, 1);
            bool needsStart;
            lock (lockObj)
            {
                enrollingMemberId = memberId ?? "";
                enroller = new Enrollment();
                validEnrollFeatures.Clear();
                isEnrolling = true;
                enrollmentTouchDebounceUntilUtc = DateTime.MinValue;
                needsStart = !_isCapturing || capturer == null;
            }
            if (needsStart)
            {
                StartContinuousCapture(false);
            }
            EnrollmentStep?.Invoke(this, new EnrollmentStepEventArgs
            {
                Step = 0,
                FeaturesNeeded = 3,
                MemberId = memberId ?? "",
                Message = "Verificación en pausa · Coloca el dedo en el lector U.are.U 4500 (1 de 3)..."
            });
        }

        public void CancelEnrollment()
        {
            lock (lockObj)
            {
                isEnrolling = false;
                enroller = null;
                validEnrollFeatures.Clear();
                enrollingMemberId = "";
                verificationCooldownUntilUtc = DateTime.UtcNow.AddSeconds(2.0);
            }
            Interlocked.Exchange(ref _enrollmentPausedFlag, 0);
        }

        public void OnComplete(object CaptureObj, string ReaderSerialNumber, Sample Sample)
        {
            try
            {
                bool enrollNow;
                bool inEnrollDebounce;
                bool inVerifyCooldown;
                lock (lockObj)
                {
                    enrollNow = isEnrolling || IsEnrollmentPaused;
                    inEnrollDebounce = DateTime.UtcNow < enrollmentTouchDebounceUntilUtc;
                    inVerifyCooldown = DateTime.UtcNow < verificationCooldownUntilUtc;
                }

                if (enrollNow)
                {
                    if (inEnrollDebounce)
                    {
                        return;
                    }
                    lock (lockObj)
                    {
                        enrollmentTouchDebounceUntilUtc = DateTime.UtcNow.AddSeconds(0.5);
                    }
                    HandleEnrollmentTouch(Sample);
                    return;
                }

                if (inVerifyCooldown || IsEnrollmentPaused)
                {
                    return;
                }

                ActivateCooldown(1.2);
                HandleVerificationTouch(Sample);
            }
            catch (Exception ex)
            {
                HardwareError?.Invoke(this, "Error procesando lectura biométrica: " + ex.Message);
            }
        }

        private void HandleEnrollmentTouch(Sample sample)
        {
            try
            {
                FeatureSet fs = ExtractFeatureSet(sample, DataPurpose.Enrollment);
                if (fs == null)
                {
                    int currentStep;
                    string mid;
                    lock (lockObj)
                    {
                        currentStep = validEnrollFeatures.Count;
                        mid = enrollingMemberId;
                    }
                    EnrollmentStep?.Invoke(this, new EnrollmentStepEventArgs
                    {
                        Step = currentStep,
                        FeaturesNeeded = Math.Max(0, 3 - currentStep),
                        Failed = true,
                        MemberId = mid,
                        Message = "Toma movida, vuelve a apoyar el mismo dedo sin deslizarlo"
                    });
                    return;
                }

                lock (lockObj)
                {
                    if (!isEnrolling) return;
                    string mid = enrollingMemberId;
                    if (validEnrollFeatures.Count == 0 && !string.IsNullOrWhiteSpace(mid))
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
                                        validEnrollFeatures.Clear();
                                        enrollingMemberId = "";
                                        verificationCooldownUntilUtc = DateTime.UtcNow.AddSeconds(2.5);
                                        Interlocked.Exchange(ref _enrollmentPausedFlag, 0);

                                        EnrollmentStep?.Invoke(this, new EnrollmentStepEventArgs
                                        {
                                            Step = 0,
                                            FeaturesNeeded = 3,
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

                    validEnrollFeatures.Add(fs.Bytes);
                    string midAfter = enrollingMemberId;
                    if (validEnrollFeatures.Count < 3)
                    {
                        int step = validEnrollFeatures.Count;
                        int rem = 3 - step;
                        EnrollmentStep?.Invoke(this, new EnrollmentStepEventArgs
                        {
                            Step = step,
                            FeaturesNeeded = rem,
                            MemberId = midAfter,
                            Message = "Lectura " + step + " de 3 capturada ✓ Coloca el mismo dedo nuevamente..."
                        });
                        return;
                    }

                    enroller = new Enrollment();
                    for (int k = 0; k < 3; k++)
                    {
                        enroller.AddFeatures(new FeatureSet(new MemoryStream(validEnrollFeatures[k])));
                    }
                    if (enroller.FeaturesNeeded > 0 && enroller.TemplateStatus != Enrollment.Status.Ready)
                    {
                        enroller.AddFeatures(new FeatureSet(new MemoryStream(validEnrollFeatures[2])));
                    }
                    if (enroller.FeaturesNeeded > 0 && enroller.TemplateStatus != Enrollment.Status.Ready)
                    {
                        enroller.AddFeatures(new FeatureSet(new MemoryStream(validEnrollFeatures[1])));
                    }

                    if (enroller.TemplateStatus == Enrollment.Status.Ready && enroller.Template != null)
                    {
                        Template enrolledTemplate = enroller.Template;
                        byte[] bytes = enrolledTemplate.Bytes;
                        string tplB64 = Convert.ToBase64String(bytes);
                        if (string.IsNullOrWhiteSpace(tplB64) || tplB64.Trim().Length <= 20)
                        {
                            validEnrollFeatures.RemoveAt(validEnrollFeatures.Count - 1);
                            int preserved = validEnrollFeatures.Count;
                            enroller = new Enrollment();
                            EnrollmentStep?.Invoke(this, new EnrollmentStepEventArgs
                            {
                                Step = preserved,
                                FeaturesNeeded = Math.Max(0, 3 - preserved),
                                Failed = true,
                                MemberId = midAfter,
                                Message = "Toma movida, vuelve a apoyar el mismo dedo sin deslizarlo"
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
                        validEnrollFeatures.Clear();
                        enrollingMemberId = "";
                        verificationCooldownUntilUtc = DateTime.UtcNow.AddSeconds(2.5);
                        Interlocked.Exchange(ref _enrollmentPausedFlag, 0);

                        EnrollmentStep?.Invoke(this, new EnrollmentStepEventArgs
                        {
                            Step = 3,
                            FeaturesNeeded = 0,
                            Completed = true,
                            MemberId = midAfter,
                            TemplateBase64 = tplB64,
                            FpHash = fpHash,
                            HuellaId = huellaId,
                            Message = "Huella guardada en binario local (.fpt) ✓ (3/3 toques)"
                        });
                        return;
                    }

                    if (validEnrollFeatures.Count >= 3)
                    {
                        validEnrollFeatures.RemoveAt(validEnrollFeatures.Count - 1);
                    }
                    int keepStep = validEnrollFeatures.Count;
                    enroller = new Enrollment();
                    EnrollmentStep?.Invoke(this, new EnrollmentStepEventArgs
                    {
                        Step = keepStep,
                        FeaturesNeeded = Math.Max(0, 3 - keepStep),
                        Failed = true,
                        MemberId = midAfter,
                        Message = "Toma movida, vuelve a apoyar el mismo dedo sin deslizarlo"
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
                    validEnrollFeatures.Clear();
                    enrollingMemberId = "";
                    verificationCooldownUntilUtc = DateTime.UtcNow.AddSeconds(2.5);
                }
                Interlocked.Exchange(ref _enrollmentPausedFlag, 0);
                EnrollmentStep?.Invoke(this, new EnrollmentStepEventArgs
                {
                    Step = 0,
                    FeaturesNeeded = 3,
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
                ReaderStatusChanged?.Invoke(this, "Lectura vacía o muy tenue. Coloca el dedo en el lector.");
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

                // Cooldown estricto de 15 segundos por socio para evitar lecturas dobles
                if (_memberCooldownUntil.TryGetValue(matchedMemberId, out DateTime cooldownUntil) && nowLocal < cooldownUntil)
                {
                    int waitSecs = Math.Max(1, (int)Math.Ceiling((cooldownUntil - nowLocal).TotalSeconds));
                    ReaderStatusChanged?.Invoke(
                        this,
                        $"Lectura repetida ignorada ({bestMatch.MemberName} · espera {waitSecs}s)."
                    );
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

            ActivateCooldown(1.5);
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

                // Descartar únicamente lecturas vacías o corruptas (NoFinger, TooLight, TooDark, None)
                if (feedback == CaptureFeedback.None ||
                    feedback == CaptureFeedback.NoFinger ||
                    feedback == CaptureFeedback.TooLight ||
                    feedback == CaptureFeedback.TooDark)
                {
                    return null;
                }

                if (purpose == DataPurpose.Enrollment && feedback == CaptureFeedback.NotEnoughFeatures)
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
            bool shouldRehook;
            lock (lockObj)
            {
                bool sameLiveCapturer = _isCapturing && capturer != null && ReferenceEquals(CaptureObj, capturer);
                bool sameSerial =
                    string.IsNullOrWhiteSpace(activeReaderSerial) ||
                    string.IsNullOrWhiteSpace(ReaderSerialNumber) ||
                    string.Equals(activeReaderSerial, ReaderSerialNumber, StringComparison.OrdinalIgnoreCase);
                shouldRehook = !sameLiveCapturer || !sameSerial;
            }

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

            if (shouldRehook)
            {
                // Si el lector se conectó o cambió de puerto USB, liberar primero StopCapture/Dispose y re-enganchar el primer lector disponible
                System.Threading.Tasks.Task.Run(() =>
                {
                    try
                    {
                        StopCapture();
                        StartContinuousCapture(false);
                    }
                    catch { }
                });
                return;
            }

            IsReaderConnected = true;
            LastStatusMessage = "Lector conectado (" + ReaderProductName + ")";
            ReaderStatusChanged?.Invoke(this, LastStatusMessage);
        }

        public void OnReaderDisconnect(object CaptureObj, string ReaderSerialNumber)
        {
            StopCapture();
            IsReaderConnected = false;
            LastStatusMessage = "Lector DigitalPersona desconectado (USB).";
            ReaderStatusChanged?.Invoke(this, LastStatusMessage);
            HardwareError?.Invoke(this, LastStatusMessage);
        }

        public void OnSampleQuality(object CaptureObj, string ReaderSerialNumber, CaptureFeedback CaptureFeedback)
        {
            if (CaptureFeedback == CaptureFeedback.None ||
                CaptureFeedback == CaptureFeedback.NoFinger ||
                CaptureFeedback == CaptureFeedback.TooLight ||
                CaptureFeedback == CaptureFeedback.TooDark ||
                CaptureFeedback == CaptureFeedback.NotEnoughFeatures)
            {
                ReaderStatusChanged?.Invoke(this, "Ajusta el dedo en el centro del sensor.");
            }
        }

        public void Dispose()
        {
            StopCapture();
        }
    }
}

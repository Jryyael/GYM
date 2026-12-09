using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using DPFP;
using DPFP.Capture;
using DPFP.Processing;
using DPFP.Verification;

namespace JsoRecepcion
{
    public class FingerprintMatchEventArgs : EventArgs
    {
        public bool Matched { get; set; }
        public string MemberId { get; set; } = "";
        public string MemberName { get; set; } = "";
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
        private readonly object lockObj = new object();
        private Capture capturer;
        private Enrollment enroller;
        private bool _isCapturing = false;
        private bool isEnrolling;
        private string enrollingMemberId = "";
        private string activeReaderSerial = "";
        private DateTime verificationCooldownUntilUtc = DateTime.MinValue;
        private List<MemberCacheEntry> membersPool = new List<MemberCacheEntry>();
        private readonly ConcurrentDictionary<string, Template> binaryTemplates =
            new ConcurrentDictionary<string, Template>(StringComparer.OrdinalIgnoreCase);

        public string HuellasFolder { get; private set; }
        public int EnrolledTemplatesCount => binaryTemplates.Count;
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

        public FingerprintService()
        {
            HuellasFolder = !string.IsNullOrWhiteSpace(Program.HuellasRoot)
                ? Program.HuellasRoot
                : Path.Combine(Program.AppInstallRoot, "huellas");
            try
            {
                Directory.CreateDirectory(HuellasFolder);
            }
            catch { }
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
                        string memberId = Path.GetFileNameWithoutExtension(file);
                        if (string.IsNullOrWhiteSpace(memberId)) continue;
                        using FileStream fs = File.OpenRead(file);
                        Template tpl = new Template(fs);
                        binaryTemplates[memberId] = tpl;
                        loaded++;
                    }
                    catch
                    {
                        // Ignorar archivos .fpt dañados sin romper el arranque
                    }
                }
            }
            catch { }
            return loaded;
        }

        public bool SaveBinaryTemplateToDisk(string memberId, Template tpl)
        {
            if (tpl == null || string.IsNullOrWhiteSpace(memberId)) return false;
            try
            {
                Directory.CreateDirectory(HuellasFolder);
                string cleanId = memberId.Trim();
                string filePath = GetTemplateFilePath(cleanId);
                if (string.IsNullOrWhiteSpace(filePath)) return false;
                using (FileStream fs = File.Create(filePath))
                {
                    tpl.Serialize(fs);
                    fs.Flush();
                }
                binaryTemplates[cleanId] = tpl;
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

        public bool DeleteBinaryTemplate(string memberId)
        {
            if (string.IsNullOrWhiteSpace(memberId)) return false;
            string cleanId = memberId.Trim();
            binaryTemplates.TryRemove(cleanId, out _);
            try
            {
                string filePath = GetTemplateFilePath(cleanId);
                if (!string.IsNullOrWhiteSpace(filePath) && File.Exists(filePath))
                {
                    File.Delete(filePath);
                }
                return true;
            }
            catch
            {
                return false;
            }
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
        }

        public void RefreshReaderPresence()
        {
            if (isEnrolling) return;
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
                LastStatusMessage = "Lector conectado (" + ReaderProductName + ")";
                ReaderStatusChanged?.Invoke(this, LastStatusMessage);
                return true;
            }
            catch (Exception ex)
            {
                StopCapture();
                IsReaderConnected = false;
                LastStatusMessage = "Error iniciando U.are.U 4500: " + ex.Message;
                ReaderStatusChanged?.Invoke(this, LastStatusMessage);
                HardwareError?.Invoke(this, LastStatusMessage);
                return false;
            }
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
            bool needsStart;
            lock (lockObj)
            {
                enrollingMemberId = memberId ?? "";
                enroller = new Enrollment();
                isEnrolling = true;
                needsStart = !_isCapturing || capturer == null;
            }
            if (needsStart)
            {
                StartContinuousCapture(false);
            }
            EnrollmentStep?.Invoke(this, new EnrollmentStepEventArgs
            {
                Step = 0,
                FeaturesNeeded = 4,
                MemberId = enrollingMemberId,
                Message = "Coloca el dedo en el lector U.are.U 4500 (1 de 4)..."
            });
        }

        public void CancelEnrollment()
        {
            lock (lockObj)
            {
                isEnrolling = false;
                enroller = null;
                enrollingMemberId = "";
                verificationCooldownUntilUtc = DateTime.UtcNow.AddSeconds(1.5);
            }
        }

        public void OnComplete(object CaptureObj, string ReaderSerialNumber, Sample Sample)
        {
            try
            {
                bool enrollNow;
                bool inCooldown;
                lock (lockObj)
                {
                    enrollNow = isEnrolling && enroller != null;
                    inCooldown = !enrollNow && DateTime.UtcNow < verificationCooldownUntilUtc;
                }

                if (inCooldown)
                {
                    return;
                }

                if (enrollNow)
                {
                    HandleEnrollmentTouch(Sample);
                }
                else
                {
                    HandleVerificationTouch(Sample);
                }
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
                    int rem;
                    string mid;
                    lock (lockObj)
                    {
                        rem = enroller != null ? (int)enroller.FeaturesNeeded : 4;
                        mid = enrollingMemberId;
                    }
                    EnrollmentStep?.Invoke(this, new EnrollmentStepEventArgs
                    {
                        Step = Math.Max(0, 4 - rem),
                        FeaturesNeeded = rem,
                        MemberId = mid,
                        Message = "Lectura borrosa. Vuelve a colocar el dedo firme en el sensor."
                    });
                    return;
                }

                lock (lockObj)
                {
                    if (enroller == null) return;
                    string mid = enrollingMemberId;
                    if (enroller.FeaturesNeeded == 4 && !string.IsNullOrWhiteSpace(mid))
                    {
                        FeatureSet dupCheckFs = ExtractFeatureSet(sample, DataPurpose.Verification);
                        if (dupCheckFs != null)
                        {
                            Verification dupVerifier = new Verification { FARRequested = 21474 };
                            foreach (KeyValuePair<string, Template> existingKvp in binaryTemplates)
                            {
                                if (existingKvp.Value == null || string.IsNullOrWhiteSpace(existingKvp.Key)) continue;
                                if (string.Equals(existingKvp.Key, mid, StringComparison.OrdinalIgnoreCase)) continue;
                                try
                                {
                                    Verification.Result dupRes = new Verification.Result();
                                    dupVerifier.Verify(dupCheckFs, existingKvp.Value, ref dupRes);
                                    if (dupRes.Verified)
                                    {
                                        MemberCacheEntry existingMeta = membersPool.Find(m =>
                                            m != null && string.Equals(m.id, existingKvp.Key, StringComparison.OrdinalIgnoreCase)
                                        );
                                        string existingName = !string.IsNullOrWhiteSpace(existingMeta?.name)
                                            ? existingMeta.name
                                            : existingKvp.Key;
                                        isEnrolling = false;
                                        enroller = null;
                                        enrollingMemberId = "";
                                        verificationCooldownUntilUtc = DateTime.UtcNow.AddSeconds(3.0);

                                        EnrollmentStep?.Invoke(this, new EnrollmentStepEventArgs
                                        {
                                            Step = 0,
                                            FeaturesNeeded = 4,
                                            Failed = true,
                                            MemberId = existingKvp.Key,
                                            Message = "Esta huella ya pertenece al socio " + existingName + " (" + existingKvp.Key + ")."
                                        });
                                        return;
                                    }
                                }
                                catch { }
                            }
                        }
                    }

                    enroller.AddFeatures(fs);
                    int remaining = (int)enroller.FeaturesNeeded;
                    int step = Math.Min(4, Math.Max(1, 4 - remaining));
                    string midAfter = enrollingMemberId;

                    if (enroller.TemplateStatus == Enrollment.Status.Ready)
                    {
                        Template enrolledTemplate = enroller.Template;
                        byte[] bytes = enrolledTemplate.Bytes;
                        string tplB64 = Convert.ToBase64String(bytes);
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
                        enrollingMemberId = "";
                        verificationCooldownUntilUtc = DateTime.UtcNow.AddSeconds(3.0);

                        EnrollmentStep?.Invoke(this, new EnrollmentStepEventArgs
                        {
                            Step = 4,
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

                    if (enroller.TemplateStatus == Enrollment.Status.Failed)
                    {
                        enroller.Clear();
                        EnrollmentStep?.Invoke(this, new EnrollmentStepEventArgs
                        {
                            Step = 0,
                            FeaturesNeeded = 4,
                            Failed = true,
                            MemberId = midAfter,
                            Message = "Muestras inconsistentes. Inicia los 4 toques con el mismo dedo."
                        });
                        return;
                    }

                    EnrollmentStep?.Invoke(this, new EnrollmentStepEventArgs
                    {
                        Step = step,
                        FeaturesNeeded = remaining,
                        MemberId = midAfter,
                        Message = "Lectura " + step + " de 4 capturada ✓ Coloca el dedo nuevamente..."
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
                    enrollingMemberId = "";
                }
                EnrollmentStep?.Invoke(this, new EnrollmentStepEventArgs
                {
                    Step = 0,
                    FeaturesNeeded = 4,
                    Failed = true,
                    MemberId = mid,
                    Message = "Error de enrolamiento: " + ex.Message
                });
            }
        }

        private void HandleVerificationTouch(Sample sample)
        {
            FeatureSet fs = ExtractFeatureSet(sample, DataPurpose.Verification);
            if (fs == null)
            {
                ReaderStatusChanged?.Invoke(this, "Coloca el dedo firme en el centro del lector.");
                return;
            }

            byte[] fsBytes = fs.Bytes;
            string fsB64 = Convert.ToBase64String(fsBytes);
            string fpHash = ComputeSha256(fsBytes);
            string huellaId = "FP-" + fpHash.Substring(0, 12).ToUpperInvariant();

            List<MemberCacheEntry> snapshot;
            lock (lockObj)
            {
                snapshot = new List<MemberCacheEntry>(membersPool);
            }

            Verification verifier = new Verification { FARRequested = 21474 };
            string bestMemberId = "";
            string bestMemberName = "";
            int bestFar = int.MaxValue;
            Template bestHydratedTpl = null;
            bool matchedFromBase64 = false;

            // 1) Evaluar TODOS los archivos locales C:\JSO-Recepcion\huellas\*.fpt y elegir el mejor score (FARAchieved más bajo)
            foreach (KeyValuePair<string, Template> kvp in binaryTemplates)
            {
                if (kvp.Value == null || string.IsNullOrWhiteSpace(kvp.Key)) continue;
                try
                {
                    Verification.Result result = new Verification.Result();
                    verifier.Verify(fs, kvp.Value, ref result);
                    if (result.Verified && result.FARAchieved < bestFar)
                    {
                        string candidateId = kvp.Key.Trim();
                        MemberCacheEntry cachedMeta = snapshot.Find(m =>
                            m != null && string.Equals(m.id, candidateId, StringComparison.OrdinalIgnoreCase)
                        );
                        bestFar = result.FARAchieved;
                        bestMemberId = candidateId;
                        bestMemberName = !string.IsNullOrWhiteSpace(cachedMeta?.name) ? cachedMeta.name : "Socio";
                        bestHydratedTpl = null;
                        matchedFromBase64 = false;
                    }
                }
                catch
                {
                    // Ignorar plantilla corrupta individual y continuar con las demás
                }
            }

            // 2) Evaluar plantillas Base64 cacheadas que aún no están en disco y comparar score
            foreach (MemberCacheEntry member in snapshot)
            {
                if (member == null || string.IsNullOrWhiteSpace(member.id) || string.IsNullOrWhiteSpace(member.fingerprint_template))
                {
                    continue;
                }
                string candidateId = member.id.Trim();
                if (binaryTemplates.ContainsKey(candidateId)) continue;

                string savedTemplateBase64 = member.fingerprint_template.Trim();
                try
                {
                    byte[] tplBytes = Convert.FromBase64String(savedTemplateBase64);
                    using MemoryStream ms = new MemoryStream(tplBytes);
                    Template hydratedTpl = new Template(ms);
                    Verification.Result result = new Verification.Result();
                    verifier.Verify(fs, hydratedTpl, ref result);
                    if (result.Verified && result.FARAchieved < bestFar)
                    {
                        bestFar = result.FARAchieved;
                        bestMemberId = candidateId;
                        bestMemberName = !string.IsNullOrWhiteSpace(member.name) ? member.name : "Socio";
                        bestHydratedTpl = hydratedTpl;
                        matchedFromBase64 = true;
                    }
                }
                catch
                {
                    // Ignorar plantilla Base64 inválida y continuar
                }
            }

            if (!string.IsNullOrWhiteSpace(bestMemberId))
            {
                if (matchedFromBase64 && bestHydratedTpl != null)
                {
                    SaveBinaryTemplateToDisk(bestMemberId, bestHydratedTpl);
                }
                ActivateCooldown(3.0);
                FingerprintVerified?.Invoke(this, new FingerprintMatchEventArgs
                {
                    Matched = true,
                    MemberId = bestMemberId,
                    MemberName = bestMemberName,
                    TemplateBase64 = fsB64,
                    FpHash = fpHash,
                    HuellaId = bestMemberId
                });
                return;
            }

            FingerprintVerified?.Invoke(this, new FingerprintMatchEventArgs
            {
                Matched = false,
                MemberId = "",
                MemberName = "",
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
                return feedback == CaptureFeedback.Good ? fs : null;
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
            ReaderStatusChanged?.Invoke(this, isEnrolling ? "Enrolando huella..." : "Lector conectado (" + ReaderProductName + ")");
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
            if (CaptureFeedback != CaptureFeedback.Good)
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

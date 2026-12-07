using System;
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
        private bool isEnrolling;
        private string enrollingMemberId = "";
        private DateTime verificationCooldownUntilUtc = DateTime.MinValue;
        private List<MemberCacheEntry> membersPool = new List<MemberCacheEntry>();

        public bool IsReaderConnected { get; private set; }
        public string ReaderProductName { get; private set; } = "DigitalPersona U.are.U 4500";
        public string LastStatusMessage { get; private set; } = "Inicializando lector biométrico...";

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

        public bool StartContinuousCapture()
        {
            StopCapture();
            try
            {
                ReadersCollection readers = new ReadersCollection();
                if (readers.Count <= 0)
                {
                    IsReaderConnected = false;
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

                capturer = new Capture();
                capturer.EventHandler = this;
                capturer.StartCapture();
                IsReaderConnected = true;
                LastStatusMessage = "Lector conectado (" + ReaderProductName + ")";
                ReaderStatusChanged?.Invoke(this, LastStatusMessage);
                return true;
            }
            catch (Exception ex)
            {
                IsReaderConnected = false;
                LastStatusMessage = "Error iniciando U.are.U 4500: " + ex.Message;
                ReaderStatusChanged?.Invoke(this, LastStatusMessage);
                HardwareError?.Invoke(this, LastStatusMessage);
                return false;
            }
        }

        public void StopCapture()
        {
            try
            {
                if (capturer != null)
                {
                    capturer.StopCapture();
                    capturer.Dispose();
                    capturer = null;
                }
            }
            catch { }
        }

        public void BeginEnrollment(string memberId = "")
        {
            lock (lockObj)
            {
                enrollingMemberId = memberId ?? "";
                enroller = new Enrollment();
                isEnrolling = true;
            }
            if (!IsReaderConnected)
            {
                StartContinuousCapture();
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
                    enroller.AddFeatures(fs);
                    int remaining = (int)enroller.FeaturesNeeded;
                    int step = Math.Min(4, Math.Max(1, 4 - remaining));
                    string mid = enrollingMemberId;

                    if (enroller.TemplateStatus == Enrollment.Status.Ready)
                    {
                        byte[] bytes = enroller.Template.Bytes;
                        string tplB64 = Convert.ToBase64String(bytes);
                        string fpHash = ComputeSha256(bytes);
                        string huellaId = "FP-" + fpHash.Substring(0, 12).ToUpperInvariant();
                        isEnrolling = false;
                        enroller = null;
                        enrollingMemberId = "";
                        verificationCooldownUntilUtc = DateTime.UtcNow.AddSeconds(2.5);

                        EnrollmentStep?.Invoke(this, new EnrollmentStepEventArgs
                        {
                            Step = 4,
                            FeaturesNeeded = 0,
                            Completed = true,
                            MemberId = mid,
                            TemplateBase64 = tplB64,
                            FpHash = fpHash,
                            HuellaId = huellaId,
                            Message = "Huella registrada correctamente (4/4 toques) ✓"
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
                            MemberId = mid,
                            Message = "Muestras inconsistentes. Inicia los 4 toques con el mismo dedo."
                        });
                        return;
                    }

                    EnrollmentStep?.Invoke(this, new EnrollmentStepEventArgs
                    {
                        Step = step,
                        FeaturesNeeded = remaining,
                        MemberId = mid,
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

            Verification verifier = new Verification();
            Verification.Result result = new Verification.Result();

            foreach (MemberCacheEntry member in snapshot)
            {
                if (member == null || string.IsNullOrWhiteSpace(member.fingerprint_template)) continue;

                string savedTemplateBase64 = member.fingerprint_template.Trim();
                bool matched = false;
                try
                {
                    byte[] tplBytes = Convert.FromBase64String(savedTemplateBase64);
                    using MemoryStream ms = new MemoryStream(tplBytes);
                    Template tpl = new Template(ms);
                    verifier.Verify(fs, tpl, ref result);
                    if (result.Verified)
                    {
                        matched = true;
                    }
                }
                catch
                {
                    // La plantilla almacenada no es un DPFP.Template válido (p. ej. FeatureSet antiguo de 1 toque): ignorar sin comparar texto.
                    matched = false;
                }

                if (matched)
                {
                    ActivateCooldown(2.5);
                    FingerprintVerified?.Invoke(this, new FingerprintMatchEventArgs
                    {
                        Matched = true,
                        MemberId = member.id,
                        MemberName = member.name,
                        TemplateBase64 = fsB64,
                        FpHash = fpHash,
                        HuellaId = huellaId
                    });
                    return;
                }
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
            IsReaderConnected = true;
            LastStatusMessage = "Lector conectado (" + ReaderProductName + ")";
            ReaderStatusChanged?.Invoke(this, LastStatusMessage);
        }

        public void OnReaderDisconnect(object CaptureObj, string ReaderSerialNumber)
        {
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

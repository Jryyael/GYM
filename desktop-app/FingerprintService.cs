using System;
using System.Collections.Generic;
using System.IO;
using DPFP;
using DPFP.Capture;
using DPFP.Processing;
using DPFP.Verification;

namespace JsoRecepcion
{
    public class FingerprintIdentifyEventArgs : EventArgs
    {
        public bool Matched { get; set; }
        public MemberRecord Member { get; set; }
        public string FeatureSetBase64 { get; set; }
        public byte[] RawFeatureSetBytes { get; set; }
    }

    public class EnrollmentProgressEventArgs : EventArgs
    {
        public int FeaturesNeeded { get; set; }
        public int CompletedTouches { get; set; }
        public int TotalTouches { get; set; }
        public bool Finished { get; set; }
        public bool Failed { get; set; }
        public string TemplateBase64 { get; set; }
        public string Message { get; set; }
    }

    public class FingerprintService : DPFP.Capture.EventHandler, IDisposable
    {
        private readonly object lockObj = new object();
        private Capture capturer;
        private Enrollment enroller;
        private bool isEnrolling;
        private List<MemberRecord> cachedMembers = new List<MemberRecord>();

        public bool IsSdkAvailable { get; private set; }
        public bool IsReaderConnected { get; private set; }
        public string ReaderProductName { get; private set; }
        public string LastStatusMessage { get; private set; }

        public event EventHandler<FingerprintIdentifyEventArgs> MemberIdentified;
        public event EventHandler<FingerprintIdentifyEventArgs> UnknownFingerprintDetected;
        public event EventHandler<EnrollmentProgressEventArgs> EnrollmentProgress;
        public event EventHandler<string> ReaderStatusChanged;

        public FingerprintService()
        {
            ReaderProductName = "DigitalPersona U.are.U 4500";
            LastStatusMessage = "Inicializando lector biométrico...";
        }

        public void SetMembersPool(List<MemberRecord> members)
        {
            lock (lockObj)
            {
                cachedMembers = members != null ? new List<MemberRecord>(members) : new List<MemberRecord>();
            }
        }

        public bool StartContinuousCapture()
        {
            StopCapture();
            try
            {
                ReadersCollection readers = new ReadersCollection();
                IsSdkAvailable = true;
                if (readers.Count <= 0)
                {
                    IsReaderConnected = false;
                    LastStatusMessage = "Lector U.are.U 4500 no conectado.";
                    RaiseReaderStatus(LastStatusMessage);
                    return false;
                }

                foreach (ReaderDescription desc in readers.Values)
                {
                    if (!string.IsNullOrEmpty(desc.ProductName))
                    {
                        ReaderProductName = desc.ProductName;
                    }
                    break;
                }

                capturer = new Capture();
                capturer.EventHandler = this;
                capturer.StartCapture();
                IsReaderConnected = true;
                LastStatusMessage = "Escucha continua activa (" + ReaderProductName + ")";
                RaiseReaderStatus(LastStatusMessage);
                return true;
            }
            catch (Exception ex)
            {
                IsReaderConnected = false;
                LastStatusMessage = "Sensor no disponible: " + ex.Message;
                RaiseReaderStatus(LastStatusMessage);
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

        public void BeginEnrollment()
        {
            lock (lockObj)
            {
                enroller = new Enrollment();
                isEnrolling = true;
            }
            RaiseEnrollmentProgress(new EnrollmentProgressEventArgs
            {
                FeaturesNeeded = 4,
                CompletedTouches = 0,
                TotalTouches = 4,
                Finished = false,
                Failed = false,
                Message = "Coloca el dedo en el lector U.are.U 4500 (Toque 1 de 4)."
            });
        }

        public void CancelEnrollment()
        {
            lock (lockObj)
            {
                isEnrolling = false;
                enroller = null;
            }
        }

        public void OnComplete(object CaptureObj, string ReaderSerialNumber, Sample Sample)
        {
            bool enrollingNow;
            lock (lockObj)
            {
                enrollingNow = isEnrolling && enroller != null;
            }

            if (enrollingNow)
            {
                ProcessEnrollmentSample(Sample);
            }
            else
            {
                ProcessVerificationSample(Sample);
            }
        }

        private void ProcessEnrollmentSample(Sample sample)
        {
            try
            {
                FeatureSet fs = ExtractFeatureSet(sample, DataPurpose.Enrollment);
                if (fs == null)
                {
                    RaiseEnrollmentProgress(new EnrollmentProgressEventArgs
                    {
                        FeaturesNeeded = enroller != null ? (int)enroller.FeaturesNeeded : 4,
                        CompletedTouches = enroller != null ? 4 - (int)enroller.FeaturesNeeded : 0,
                        TotalTouches = 4,
                        Finished = false,
                        Failed = false,
                        Message = "Lectura borrosa. Vuelve a colocar el dedo firme en el centro."
                    });
                    return;
                }

                lock (lockObj)
                {
                    if (enroller == null) return;
                    enroller.AddFeatures(fs);
                    int remaining = (int)enroller.FeaturesNeeded;
                    int done = Math.Max(0, 4 - remaining);

                    if (enroller.TemplateStatus == Enrollment.Status.Ready)
                    {
                        byte[] tplBytes = enroller.Template.Bytes;
                        string tplBase64 = Convert.ToBase64String(tplBytes);
                        isEnrolling = false;
                        enroller = null;
                        RaiseEnrollmentProgress(new EnrollmentProgressEventArgs
                        {
                            FeaturesNeeded = 0,
                            CompletedTouches = 4,
                            TotalTouches = 4,
                            Finished = true,
                            Failed = false,
                            TemplateBase64 = tplBase64,
                            Message = "Huella enrolada con éxito (4/4 toques)."
                        });
                        return;
                    }
                    else if (enroller.TemplateStatus == Enrollment.Status.Failed)
                    {
                        enroller.Clear();
                        RaiseEnrollmentProgress(new EnrollmentProgressEventArgs
                        {
                            FeaturesNeeded = 4,
                            CompletedTouches = 0,
                            TotalTouches = 4,
                            Finished = false,
                            Failed = true,
                            Message = "Las muestras no coincidieron entre sí. Intenta 4 toques del mismo dedo."
                        });
                        return;
                    }

                    RaiseEnrollmentProgress(new EnrollmentProgressEventArgs
                    {
                        FeaturesNeeded = remaining,
                        CompletedTouches = done,
                        TotalTouches = 4,
                        Finished = false,
                        Failed = false,
                        Message = "Muestra " + done + " de 4 capturada. Coloca el dedo (" + remaining + " restantes)."
                    });
                }
            }
            catch (Exception ex)
            {
                lock (lockObj)
                {
                    isEnrolling = false;
                    enroller = null;
                }
                RaiseEnrollmentProgress(new EnrollmentProgressEventArgs
                {
                    FeaturesNeeded = 4,
                    CompletedTouches = 0,
                    TotalTouches = 4,
                    Finished = false,
                    Failed = true,
                    Message = "Error durante el enrolamiento: " + ex.Message
                });
            }
        }

        private void ProcessVerificationSample(Sample sample)
        {
            try
            {
                FeatureSet fs = ExtractFeatureSet(sample, DataPurpose.Verification);
                if (fs == null)
                {
                    RaiseReaderStatus("Calidad insuficiente. Presiona firme el dedo en el sensor.");
                    return;
                }

                byte[] rawFs = fs.Bytes;
                string fsBase64 = Convert.ToBase64String(rawFs);

                List<MemberRecord> snapshot;
                lock (lockObj)
                {
                    snapshot = new List<MemberRecord>(cachedMembers);
                }

                Verification verifier = new Verification();
                Verification.Result result = new Verification.Result();

                for (int i = 0; i < snapshot.Count; i++)
                {
                    MemberRecord m = snapshot[i];
                    if (m == null || string.IsNullOrWhiteSpace(m.fingerprint_template)) continue;

                    bool matched = false;
                    try
                    {
                        byte[] tplBytes = Convert.FromBase64String(m.fingerprint_template.Trim());
                        using (MemoryStream ms = new MemoryStream(tplBytes))
                        {
                            Template tpl = new Template(ms);
                            verifier.Verify(fs, tpl, ref result);
                            if (result.Verified)
                            {
                                matched = true;
                            }
                        }
                    }
                    catch
                    {
                        if (string.Equals(m.fingerprint_template.Trim(), fsBase64, StringComparison.Ordinal))
                        {
                            matched = true;
                        }
                    }

                    if (matched)
                    {
                        if (MemberIdentified != null)
                        {
                            MemberIdentified(this, new FingerprintIdentifyEventArgs
                            {
                                Matched = true,
                                Member = m,
                                FeatureSetBase64 = fsBase64,
                                RawFeatureSetBytes = rawFs
                            });
                        }
                        return;
                    }
                }

                if (UnknownFingerprintDetected != null)
                {
                    UnknownFingerprintDetected(this, new FingerprintIdentifyEventArgs
                    {
                        Matched = false,
                        Member = null,
                        FeatureSetBase64 = fsBase64,
                        RawFeatureSetBytes = rawFs
                    });
                }
            }
            catch (Exception ex)
            {
                RaiseReaderStatus("Error verificando huella: " + ex.Message);
            }
        }

        private FeatureSet ExtractFeatureSet(Sample sample, DataPurpose purpose)
        {
            FeatureExtraction extractor = new FeatureExtraction();
            CaptureFeedback feedback = CaptureFeedback.None;
            FeatureSet fs = new FeatureSet();
            extractor.CreateFeatureSet(sample, purpose, ref feedback, ref fs);
            if (feedback == CaptureFeedback.Good)
            {
                return fs;
            }
            return null;
        }

        public void OnFingerTouch(object CaptureObj, string ReaderSerialNumber)
        {
            RaiseReaderStatus("Dedo detectado en el lector...");
        }

        public void OnFingerGone(object CaptureObj, string ReaderSerialNumber)
        {
            RaiseReaderStatus(isEnrolling ? "Enrolando huella..." : "Escucha continua activa (" + ReaderProductName + ")");
        }

        public void OnReaderConnect(object CaptureObj, string ReaderSerialNumber)
        {
            IsReaderConnected = true;
            LastStatusMessage = "Lector conectado (" + ReaderProductName + ")";
            RaiseReaderStatus(LastStatusMessage);
        }

        public void OnReaderDisconnect(object CaptureObj, string ReaderSerialNumber)
        {
            IsReaderConnected = false;
            LastStatusMessage = "Lector U.are.U 4500 desconectado";
            RaiseReaderStatus(LastStatusMessage);
        }

        public void OnSampleQuality(object CaptureObj, string ReaderSerialNumber, CaptureFeedback CaptureFeedback)
        {
            if (CaptureFeedback != CaptureFeedback.Good)
            {
                RaiseReaderStatus("Ajusta el dedo en el centro del sensor.");
            }
        }

        private void RaiseEnrollmentProgress(EnrollmentProgressEventArgs args)
        {
            if (EnrollmentProgress != null) EnrollmentProgress(this, args);
        }

        private void RaiseReaderStatus(string msg)
        {
            if (ReaderStatusChanged != null) ReaderStatusChanged(this, msg);
        }

        public void Dispose()
        {
            StopCapture();
        }
    }
}

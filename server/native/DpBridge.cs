using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Management;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using DPFP;
using DPFP.Capture;
using DPFP.Processing;
using DPFP.Verification;

namespace GymFlowDpBridge
{
    public class UsbDeviceInfo
    {
        public bool usbPresent;
        public string friendlyName;
        public string deviceId;
        public string status;
    }

    internal sealed class CaptureEventHandler : DPFP.Capture.EventHandler
    {
        public readonly ManualResetEvent Done = new ManualResetEvent(false);
        public Sample CapturedSample;
        public string EventError;
        public CaptureFeedback Feedback = CaptureFeedback.None;
        public bool ReaderConnected;

        public void ResetForNextSample()
        {
            CapturedSample = null;
            EventError = null;
            Feedback = CaptureFeedback.None;
            Done.Reset();
        }

        public void OnComplete(object Capture, string ReaderSerialNumber, Sample Sample)
        {
            CapturedSample = Sample;
            Done.Set();
        }

        public void OnFingerGone(object Capture, string ReaderSerialNumber) { }
        public void OnFingerTouch(object Capture, string ReaderSerialNumber) { }

        public void OnReaderConnect(object Capture, string ReaderSerialNumber)
        {
            ReaderConnected = true;
        }

        public void OnReaderDisconnect(object Capture, string ReaderSerialNumber)
        {
            EventError = "El lector DigitalPersona se desconectó o fue bloqueado durante la captura.";
            Done.Set();
        }

        public void OnSampleQuality(object Capture, string ReaderSerialNumber, CaptureFeedback CaptureFeedback)
        {
            Feedback = CaptureFeedback;
        }
    }

    internal static class Program
    {
        private static readonly string[] SdkLookupDirs = new[]
        {
            AppDomain.CurrentDomain.BaseDirectory,
            Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "sdk"),
            @"C:\Program Files\DigitalPersona\One Touch SDK\.NET\Bin",
            @"C:\Program Files (x86)\DigitalPersona\One Touch SDK\.NET\Bin"
        };

        private static readonly JavaScriptSerializer Json = new JavaScriptSerializer
        {
            MaxJsonLength = 16 * 1024 * 1024
        };

        [STAThread]
        private static int Main(string[] args)
        {
            Console.OutputEncoding = Encoding.UTF8;
            AppDomain.CurrentDomain.AssemblyResolve += OnAssemblyResolve;

            try
            {
                string command = args.Length > 0 ? args[0].Trim().ToLowerInvariant() : "probe";
                Dictionary<string, string> flags = ParseFlags(args);

                if (command == "probe" || command == "status")
                {
                    return HandleProbe();
                }
                if (command == "monitor" || command == "watch")
                {
                    string candidatesFile = GetStrFlag(flags, "candidatesfile", "");
                    int cooldownMs = GetIntFlag(flags, "cooldownms", 250);
                    return HandleContinuousMonitor(candidatesFile, cooldownMs);
                }
                if (command == "capture-enroll" || command == "enroll-stream")
                {
                    int steps = GetIntFlag(flags, "steps", 3);
                    int timeoutMs = GetIntFlag(flags, "timeoutms", 30000);
                    return HandleCaptureEnrollStream(steps, timeoutMs);
                }
                if (command == "capture")
                {
                    int step = GetIntFlag(flags, "step", 1);
                    int timeoutMs = GetIntFlag(flags, "timeoutms", 25000);
                    string purpose = GetStrFlag(flags, "purpose", "enroll");
                    return HandleCaptureSingle(step, timeoutMs, purpose);
                }
                if (command == "enroll")
                {
                    return HandleEnrollStdin();
                }
                if (command == "verify" || command == "identify")
                {
                    return HandleVerify();
                }

                EmitError("UNKNOWN_COMMAND", "Comando no soportado en DpBridge: " + command);
                return 1;
            }
            catch (Exception ex)
            {
                Exception root = ex.InnerException ?? ex;
                WriteStdErr("[DpBridge Fatal] " + root.ToString());
                EmitError(
                    "DP_BRIDGE_ERROR",
                    "No se pudo conectar con el lector DigitalPersona: " + root.Message,
                    root.GetType().FullName
                );
                return 1;
            }
        }

        private static Assembly OnAssemblyResolve(object sender, ResolveEventArgs args)
        {
            string shortName = new AssemblyName(args.Name).Name + ".dll";
            foreach (string dir in SdkLookupDirs)
            {
                if (string.IsNullOrEmpty(dir)) continue;
                string candidate = Path.Combine(dir, shortName);
                if (File.Exists(candidate))
                {
                    return Assembly.LoadFrom(candidate);
                }
            }
            return null;
        }

        private static Dictionary<string, string> ParseFlags(string[] args)
        {
            var dict = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            for (int i = 1; i < args.Length; i++)
            {
                string arg = args[i];
                if (!arg.StartsWith("--")) continue;
                string key = arg.Substring(2);
                string val = "true";
                if (i + 1 < args.Length && !args[i + 1].StartsWith("--"))
                {
                    val = args[++i];
                }
                dict[key] = val;
            }
            return dict;
        }

        private static int GetIntFlag(Dictionary<string, string> flags, string key, int defVal)
        {
            string s;
            int n;
            if (flags.TryGetValue(key, out s) && int.TryParse(s, out n)) return n;
            return defVal;
        }

        private static string GetStrFlag(Dictionary<string, string> flags, string key, string defVal)
        {
            string s;
            return flags.TryGetValue(key, out s) && !string.IsNullOrEmpty(s) ? s : defVal;
        }

        private static void WriteJson(object payload)
        {
            Console.WriteLine(Json.Serialize(payload));
            Console.Out.Flush();
        }

        private static void WriteStdErr(string text)
        {
            if (string.IsNullOrEmpty(text)) return;
            Console.Error.WriteLine(text);
            Console.Error.Flush();
        }

        private static void EmitError(string code, string message, string detail = null)
        {
            WriteStdErr("[" + code + "] " + message + (detail != null ? (" (" + detail + ")") : ""));
            WriteJson(new
            {
                ok = false,
                type = "error",
                code = code,
                sdkKind = "DPFPDevNET",
                error = message,
                detail = detail
            });
        }

        private static bool PumpWait(ManualResetEvent doneEvent, int timeoutMs)
        {
            var sw = Stopwatch.StartNew();
            while (sw.ElapsedMilliseconds < timeoutMs)
            {
                if (doneEvent.WaitOne(25))
                {
                    return true;
                }
                Application.DoEvents();
            }
            return doneEvent.WaitOne(0);
        }

        private static string Sha256Hex(byte[] bytes)
        {
            using (SHA256 sha = SHA256.Create())
            {
                byte[] h = sha.ComputeHash(bytes);
                var sb = new StringBuilder(h.Length * 2);
                for (int i = 0; i < h.Length; i++) sb.Append(h[i].ToString("x2"));
                return sb.ToString();
            }
        }

        private static UsbDeviceInfo DetectDigitalPersonaUsb()
        {
            var info = new UsbDeviceInfo
            {
                usbPresent = false,
                friendlyName = "",
                deviceId = "",
                status = "DISCONNECTED"
            };
            try
            {
                using (var searcher = new ManagementObjectSearcher(
                    "SELECT Name, DeviceID, Status FROM Win32_PnPEntity WHERE DeviceID LIKE '%VID_05BA%'"))
                {
                    foreach (ManagementObject obj in searcher.Get())
                    {
                        info.usbPresent = true;
                        info.friendlyName = Convert.ToString(obj["Name"]) ?? "U.are.U Fingerprint Reader";
                        info.deviceId = Convert.ToString(obj["DeviceID"]) ?? "";
                        info.status = Convert.ToString(obj["Status"]) ?? "OK";
                        break;
                    }
                }
            }
            catch
            {
            }
            return info;
        }

        // Prioritizes Priority.Low (DigitalPersona One Touch cooperative mode) with ManualResetEvent + STA pump
        // so background/Node child processes receive OnComplete even when browser holds foreground focus.
        private static Capture StartCapturerWithPriority(
            string serialNumber,
            CaptureEventHandler handler,
            out string activePriority)
        {
            Priority[] order = new[] { Priority.Low, Priority.Normal, Priority.High };
            Exception lastEx = null;
            var attempts = new List<string>();

            foreach (Priority prio in order)
            {
                Capture candidate = null;
                try
                {
                    candidate = !string.IsNullOrEmpty(serialNumber)
                        ? new Capture(serialNumber, prio)
                        : new Capture(prio);
                    candidate.EventHandler = handler;
                    candidate.StartCapture();
                    activePriority = prio.ToString();
                    return candidate;
                }
                catch (Exception ex)
                {
                    lastEx = ex;
                    attempts.Add("Priority." + prio + ": " + ex.Message);
                    if (candidate != null)
                    {
                        try { candidate.StopCapture(); } catch { }
                    }
                }
            }

            WriteStdErr("[StartCapture failed all priorities] " + string.Join(" | ", attempts.ToArray()));
            throw lastEx ?? new InvalidOperationException("No se pudo iniciar la captura en el lector DigitalPersona.");
        }

        private static int HandleProbe()
        {
            UsbDeviceInfo usb = DetectDigitalPersonaUsb();
            var readers = new ReadersCollection();

            if (readers.Count == 0)
            {
                string reason = usb.usbPresent
                    ? "Dispositivo USB detectado (" + usb.friendlyName + "), pero ReadersCollection del SDK no devolvió lectores activos."
                    : "No se detecta el lector USB DigitalPersona (VID_05BA) conectado en Windows.";
                WriteStdErr("[READER_NOT_CONNECTED] " + reason);
                WriteJson(new
                {
                    ok = false,
                    code = "READER_NOT_CONNECTED",
                    usbPresent = usb.usbPresent,
                    deviceName = usb.friendlyName,
                    deviceId = usb.deviceId,
                    usbStatus = usb.status,
                    sdkAvailable = true,
                    sdkKind = "DPFPDevNET",
                    readerCount = 0,
                    error = "No se pudo conectar con el lector DigitalPersona: " + reason
                });
                return 1;
            }

            ReaderDescription first = null;
            foreach (ReaderDescription rd in readers.Values)
            {
                first = rd;
                break;
            }

            string readerName = (first != null && !string.IsNullOrEmpty(first.ProductName))
                ? first.ProductName
                : (!string.IsNullOrEmpty(usb.friendlyName) ? usb.friendlyName : "DigitalPersona U.are.U 4500");
            string serial = first != null ? (first.SerialNumber ?? "") : "";

            WriteJson(new
            {
                ok = true,
                usbPresent = true,
                deviceName = usb.friendlyName,
                deviceId = usb.deviceId,
                usbStatus = usb.status,
                sdkAvailable = true,
                sdkKind = "DPFPDevNET",
                readerCount = readers.Count,
                readerName = readerName,
                serialNumber = serial,
                mensaje = "Lector DigitalPersona conectado y listo (" + readerName + ")."
            });
            return 0;
        }

        private static int HandleCaptureEnrollStream(int targetSteps, int timeoutPerStepMs)
        {
            UsbDeviceInfo usb = DetectDigitalPersonaUsb();
            var readers = new ReadersCollection();
            if (readers.Count == 0)
            {
                string reason = usb.usbPresent
                    ? "Hardware detectado, pero el servicio de DigitalPersona no liberó ningún lector activo."
                    : "No se detecta el lector USB DigitalPersona U.are.U 4500 conectado.";
                EmitError("READER_NOT_CONNECTED", "No se pudo conectar con el lector DigitalPersona: " + reason);
                return 1;
            }

            ReaderDescription first = null;
            foreach (ReaderDescription rd in readers.Values)
            {
                first = rd;
                break;
            }

            string serialNumber = first != null ? (first.SerialNumber ?? "") : "";
            string readerName = (first != null && !string.IsNullOrEmpty(first.ProductName))
                ? first.ProductName
                : "DigitalPersona U.are.U 4500";

            var handler = new CaptureEventHandler();
            Capture capturer = null;
            string activePriority;

            try
            {
                capturer = StartCapturerWithPriority(serialNumber, handler, out activePriority);
            }
            catch (Exception ex)
            {
                EmitError(
                    "READER_BLOCKED",
                    "No se pudo conectar con el lector DigitalPersona (bloqueado o en uso): " + ex.Message,
                    ex.GetType().FullName
                );
                return 1;
            }

            try
            {
                var enrollment = new Enrollment();
                var capturedBytesList = new List<byte[]>();

                WriteJson(new
                {
                    ok = true,
                    type = "ready",
                    readerName = readerName,
                    serialNumber = serialNumber,
                    priority = activePriority,
                    sdkKind = "DPFPDevNET",
                    mensaje = "Lector DigitalPersona encendido (" + readerName + "). Coloca el dedo (1 de " + targetSteps + ")..."
                });

                int step = 1;
                int qualityRetries = 0;

                while (step <= targetSteps)
                {
                    handler.ResetForNextSample();
                    if (!PumpWait(handler.Done, timeoutPerStepMs))
                    {
                        EmitError(
                            "CAPTURE_TIMEOUT",
                            "Tiempo de espera agotado esperando la lectura " + step + " de " + targetSteps + " en el lector DigitalPersona."
                        );
                        return 1;
                    }

                    if (!string.IsNullOrEmpty(handler.EventError) || handler.CapturedSample == null)
                    {
                        EmitError(
                            "CAPTURE_FAILED",
                            handler.EventError ?? "No se obtuvo muestra de huella del lector DigitalPersona."
                        );
                        return 1;
                    }

                    var extractor = new FeatureExtraction();
                    CaptureFeedback fb = CaptureFeedback.None;
                    var fs = new FeatureSet();
                    extractor.CreateFeatureSet(handler.CapturedSample, DataPurpose.Enrollment, ref fb, ref fs);

                    if (fb != CaptureFeedback.Good || fs == null)
                    {
                        qualityRetries++;
                        if (qualityRetries > 6)
                        {
                            EmitError(
                                "BAD_QUALITY",
                                "Demasiados intentos con calidad insuficiente (" + fb.ToString() + "). Limpia el sensor e intenta de nuevo."
                            );
                            return 1;
                        }
                        WriteJson(new
                        {
                            ok = true,
                            type = "retry",
                            step = step,
                            progreso = step == 1 ? 0 : step == 2 ? 33 : 66,
                            feedback = fb.ToString(),
                            mensaje = "Muestra borrosa (" + fb.ToString() + "). Vuelve a colocar el dedo (" + step + "/" + targetSteps + ")..."
                        });
                        continue;
                    }

                    byte[] sampleBytes = fs.Bytes;
                    capturedBytesList.Add(sampleBytes);
                    enrollment.AddFeatures(fs);

                    int progreso = step == 1 ? 33 : step == 2 ? 66 : 100;
                    string sampleB64 = Convert.ToBase64String(sampleBytes);
                    string sampleHash = Sha256Hex(sampleBytes);

                    if (step < targetSteps)
                    {
                        WriteJson(new
                        {
                            ok = true,
                            type = "step",
                            step = step,
                            progreso = progreso,
                            completado = false,
                            readerName = readerName,
                            serialNumber = serialNumber,
                            quality = fb.ToString(),
                            format = "DPFP_FEATURESET",
                            sdkKind = "DPFPDevNET",
                            sampleBase64 = sampleB64,
                            fpHash = sampleHash,
                            mensaje = step == 1
                                ? "Lectura 1 de 3 capturada ✓ Levanta y coloca el dedo (2/3)..."
                                : "Lectura 2 de 3 capturada ✓ Levanta y coloca el dedo (3/3)..."
                        });
                        step++;
                        continue;
                    }

                    // Step 3 completed: One Touch SDK Enrollment needs FeaturesNeeded == 0 (4 FeatureSets).
                    // Feed captured feature sets so the 3-touch UI flow yields a valid DPFP.Template binary.
                    int safety = 0;
                    while (enrollment.TemplateStatus == Enrollment.Status.Insufficient && safety < capturedBytesList.Count)
                    {
                        using (var ms = new MemoryStream(capturedBytesList[safety % capturedBytesList.Count]))
                        {
                            enrollment.AddFeatures(new FeatureSet(ms));
                        }
                        safety++;
                    }

                    if (enrollment.TemplateStatus != Enrollment.Status.Ready || enrollment.Template == null)
                    {
                        EmitError(
                            "DIGITALPERSONA_ENROLL_ERROR",
                            "No se pudo consolidar la plantilla (estado: " + enrollment.TemplateStatus.ToString() + "). Asegúrate de usar el mismo dedo en las 3 lecturas."
                        );
                        return 1;
                    }

                    byte[] finalBytes = enrollment.Template.Bytes;
                    string enrolledB64 = Convert.ToBase64String(finalBytes);
                    string enrolledHash = Sha256Hex(finalBytes);

                    WriteJson(new
                    {
                        ok = true,
                        type = "complete",
                        step = 3,
                        progreso = 100,
                        completado = true,
                        readerName = readerName,
                        serialNumber = serialNumber,
                        quality = fb.ToString(),
                        format = "DPFP_TEMPLATE",
                        sdkKind = "DPFPDevNET",
                        sampleBase64 = sampleB64,
                        templateBase64 = enrolledB64,
                        fpHash = enrolledHash,
                        mensaje = "Huella registrada correctamente ✓"
                    });
                    return 0;
                }

                return 0;
            }
            finally
            {
                try { if (capturer != null) capturer.StopCapture(); } catch { }
                try { handler.Done.Dispose(); } catch { }
            }
        }

        private sealed class CandidateRecord
        {
            public string MemberId;
            public string HuellaId;
            public Template Template;
        }

        private static List<CandidateRecord> LoadCandidatesFile(string filePath)
        {
            var list = new List<CandidateRecord>();
            if (string.IsNullOrEmpty(filePath) || !File.Exists(filePath))
            {
                return list;
            }
            try
            {
                string raw = File.ReadAllText(filePath, Encoding.UTF8);
                var items = Json.Deserialize<ArrayList>(raw);
                if (items == null) return list;
                foreach (object obj in items)
                {
                    var d = obj as Dictionary<string, object>;
                    if (d == null) continue;
                    string tplB64 = d.ContainsKey("templateBase64") ? Convert.ToString(d["templateBase64"]) : "";
                    if (string.IsNullOrEmpty(tplB64)) continue;
                    try
                    {
                        byte[] bytes = Convert.FromBase64String(tplB64);
                        using (var ms = new MemoryStream(bytes))
                        {
                            list.Add(new CandidateRecord
                            {
                                MemberId = d.ContainsKey("memberId") ? Convert.ToString(d["memberId"]) : "",
                                HuellaId = d.ContainsKey("huellaId") ? Convert.ToString(d["huellaId"]) : "",
                                Template = new Template(ms)
                            });
                        }
                    }
                    catch
                    {
                        // Skip malformed template record
                    }
                }
            }
            catch (Exception ex)
            {
                WriteStdErr("[LoadCandidatesFile] " + ex.Message);
            }
            return list;
        }

        private static int HandleContinuousMonitor(string candidatesFile, int cooldownMs)
        {
            UsbDeviceInfo usb = DetectDigitalPersonaUsb();
            var readers = new ReadersCollection();
            if (readers.Count == 0)
            {
                string reason = usb.usbPresent
                    ? "Hardware detectado, pero no hay lectores activos en ReadersCollection."
                    : "No se detecta el lector USB DigitalPersona U.are.U 4500 conectado.";
                EmitError("READER_NOT_CONNECTED", "No se pudo conectar con el lector DigitalPersona: " + reason);
                return 1;
            }

            ReaderDescription first = null;
            foreach (ReaderDescription rd in readers.Values)
            {
                first = rd;
                break;
            }

            string serialNumber = first != null ? (first.SerialNumber ?? "") : "";
            string readerName = (first != null && !string.IsNullOrEmpty(first.ProductName))
                ? first.ProductName
                : "DigitalPersona U.are.U 4500";

            var handler = new CaptureEventHandler();
            Capture capturer = null;
            string activePriority;

            try
            {
                capturer = StartCapturerWithPriority(serialNumber, handler, out activePriority);
            }
            catch (Exception ex)
            {
                EmitError(
                    "READER_BLOCKED",
                    "No se pudo iniciar escucha continua DigitalPersona: " + ex.Message,
                    ex.GetType().FullName
                );
                return 1;
            }

            bool stopRequested = false;
            var stopSignal = new Thread(() =>
            {
                try
                {
                    string line;
                    while ((line = Console.In.ReadLine()) != null)
                    {
                        if (line.Trim().Equals("STOP", StringComparison.OrdinalIgnoreCase))
                        {
                            stopRequested = true;
                            break;
                        }
                    }
                    stopRequested = true;
                }
                catch
                {
                    stopRequested = true;
                }
            });
            stopSignal.IsBackground = true;
            stopSignal.Start();

            DateTime lastLoadedWrite = DateTime.MinValue;
            List<CandidateRecord> candidates = new List<CandidateRecord>();

            Action refreshCandidatesIfChanged = () =>
            {
                if (string.IsNullOrEmpty(candidatesFile) || !File.Exists(candidatesFile)) return;
                DateTime mtime = File.GetLastWriteTimeUtc(candidatesFile);
                if (mtime > lastLoadedWrite)
                {
                    candidates = LoadCandidatesFile(candidatesFile);
                    lastLoadedWrite = mtime;
                }
            };

            try
            {
                refreshCandidatesIfChanged();
                WriteJson(new
                {
                    ok = true,
                    type = "ready",
                    mode = "monitor",
                    readerName = readerName,
                    serialNumber = serialNumber,
                    priority = activePriority,
                    sdkKind = "DPFPDevNET",
                    candidateCount = candidates.Count,
                    mensaje = "Lector DigitalPersona en escucha continua (" + readerName + ")."
                });

                var extractor = new FeatureExtraction();
                var verifier = new DPFP.Verification.Verification();
                var vr = new DPFP.Verification.Verification.Result();
                DateTime lastEmitUtc = DateTime.MinValue;

                while (!stopRequested)
                {
                    handler.ResetForNextSample();

                    while (!stopRequested && !PumpWait(handler.Done, 800))
                    {
                        refreshCandidatesIfChanged();
                    }

                    if (stopRequested) break;

                    if (!string.IsNullOrEmpty(handler.EventError))
                    {
                        EmitError("READER_DISCONNECTED", handler.EventError);
                        return 1;
                    }

                    if (handler.CapturedSample == null)
                    {
                        continue;
                    }

                    if (cooldownMs > 0 && (DateTime.UtcNow - lastEmitUtc).TotalMilliseconds < cooldownMs)
                    {
                        continue;
                    }

                    refreshCandidatesIfChanged();

                    CaptureFeedback fb = CaptureFeedback.None;
                    var fs = new FeatureSet();
                    extractor.CreateFeatureSet(handler.CapturedSample, DataPurpose.Verification, ref fb, ref fs);

                    if (fb != CaptureFeedback.Good || fs == null)
                    {
                        WriteJson(new
                        {
                            ok = true,
                            type = "retry",
                            feedback = fb.ToString(),
                            mensaje = "Coloca el dedo completo en el lector (" + fb.ToString() + ")."
                        });
                        continue;
                    }

                    byte[] probeBytes = fs.Bytes;
                    string probeHash = Sha256Hex(probeBytes);
                    string matchedMemberId = null;
                    string matchedHuellaId = null;
                    int farAchieved = 0;

                    for (int i = 0; i < candidates.Count; i++)
                    {
                        CandidateRecord cand = candidates[i];
                        if (cand.Template == null) continue;
                        verifier.Verify(fs, cand.Template, ref vr);
                        if (vr.Verified)
                        {
                            matchedMemberId = cand.MemberId;
                            matchedHuellaId = cand.HuellaId;
                            farAchieved = vr.FARAchieved;
                            break;
                        }
                    }

                    lastEmitUtc = DateTime.UtcNow;
                    WriteJson(new
                    {
                        ok = true,
                        type = "scan",
                        matched = !string.IsNullOrEmpty(matchedMemberId),
                        memberId = matchedMemberId,
                        huellaId = matchedHuellaId,
                        farAchieved = farAchieved,
                        quality = fb.ToString(),
                        fpHash = probeHash,
                        readerName = readerName,
                        candidateCount = candidates.Count
                    });
                }

                return 0;
            }
            finally
            {
                stopRequested = true;
                try { if (capturer != null) capturer.StopCapture(); } catch { }
                try { handler.Done.Dispose(); } catch { }
            }
        }

        private static int HandleCaptureSingle(int step, int timeoutMs, string purpose)
        {
            UsbDeviceInfo usb = DetectDigitalPersonaUsb();
            var readers = new ReadersCollection();
            if (readers.Count == 0)
            {
                EmitError(
                    "READER_NOT_CONNECTED",
                    "No se pudo conectar con el lector DigitalPersona: no hay lectores activos en ReadersCollection."
                );
                return 1;
            }

            ReaderDescription first = null;
            foreach (ReaderDescription rd in readers.Values)
            {
                first = rd;
                break;
            }

            string serialNumber = first != null ? (first.SerialNumber ?? "") : "";
            string readerName = (first != null && !string.IsNullOrEmpty(first.ProductName))
                ? first.ProductName
                : "DigitalPersona U.are.U 4500";

            var handler = new CaptureEventHandler();
            Capture capturer = null;
            string activePriority;

            try
            {
                capturer = StartCapturerWithPriority(serialNumber, handler, out activePriority);
            }
            catch (Exception ex)
            {
                EmitError(
                    "READER_BLOCKED",
                    "No se pudo conectar con el lector DigitalPersona (bloqueado o en uso): " + ex.Message,
                    ex.GetType().FullName
                );
                return 1;
            }

            try
            {
                if (!PumpWait(handler.Done, timeoutMs))
                {
                    EmitError(
                        "CAPTURE_TIMEOUT",
                        "Tiempo de espera agotado esperando el dedo en el lector DigitalPersona."
                    );
                    return 1;
                }
                if (!string.IsNullOrEmpty(handler.EventError) || handler.CapturedSample == null)
                {
                    EmitError(
                        "CAPTURE_FAILED",
                        handler.EventError ?? "No se obtuvo muestra del lector DigitalPersona."
                    );
                    return 1;
                }

                var extractor = new FeatureExtraction();
                CaptureFeedback fb = CaptureFeedback.None;
                var fs = new FeatureSet();
                DataPurpose dp = (purpose == "verify") ? DataPurpose.Verification : DataPurpose.Enrollment;
                extractor.CreateFeatureSet(handler.CapturedSample, dp, ref fb, ref fs);

                if (fb != CaptureFeedback.Good || fs == null)
                {
                    EmitError(
                        "BAD_QUALITY",
                        "Muestra de huella incompleta (" + fb.ToString() + "). Coloca el dedo nuevamente."
                    );
                    return 1;
                }

                byte[] bytes = fs.Bytes;
                WriteJson(new
                {
                    ok = true,
                    step = step,
                    sdkKind = "DPFPDevNET",
                    priority = activePriority,
                    deviceName = usb.friendlyName,
                    deviceId = usb.deviceId,
                    readerName = readerName,
                    serialNumber = serialNumber,
                    quality = fb.ToString(),
                    format = "DPFP_FEATURESET",
                    templateBase64 = Convert.ToBase64String(bytes),
                    fpHash = Sha256Hex(bytes)
                });
                return 0;
            }
            finally
            {
                try { if (capturer != null) capturer.StopCapture(); } catch { }
                try { handler.Done.Dispose(); } catch { }
            }
        }

        private static int HandleEnrollStdin()
        {
            string inputText = Console.In.ReadToEnd();
            var req = Json.Deserialize<Dictionary<string, object>>(inputText);
            var rawList = req["samples"] as ArrayList;

            var enroll = new Enrollment();
            var rawBytesList = new List<byte[]>();
            if (rawList != null)
            {
                foreach (object item in rawList)
                {
                    byte[] bytes = Convert.FromBase64String(Convert.ToString(item));
                    rawBytesList.Add(bytes);
                    using (var ms = new MemoryStream(bytes))
                    {
                        enroll.AddFeatures(new FeatureSet(ms));
                    }
                }
            }

            int safety = 0;
            while (enroll.TemplateStatus == Enrollment.Status.Insufficient && safety < rawBytesList.Count)
            {
                using (var ms = new MemoryStream(rawBytesList[safety % rawBytesList.Count]))
                {
                    enroll.AddFeatures(new FeatureSet(ms));
                }
                safety++;
            }

            if (enroll.TemplateStatus != Enrollment.Status.Ready || enroll.Template == null)
            {
                EmitError(
                    "DIGITALPERSONA_ENROLL_ERROR",
                    "No se pudo consolidar la plantilla (estado: " + enroll.TemplateStatus.ToString() + ")."
                );
                return 1;
            }

            byte[] finalBytes = enroll.Template.Bytes;
            WriteJson(new
            {
                ok = true,
                enrolledTemplateBase64 = Convert.ToBase64String(finalBytes),
                fpHash = Sha256Hex(finalBytes)
            });
            return 0;
        }

        private static int HandleVerify()
        {
            string inputText = Console.In.ReadToEnd();
            var req = Json.Deserialize<Dictionary<string, object>>(inputText);
            string probeBase64 = Convert.ToString(req["probeBase64"]);
            var rawCands = req["candidates"] as ArrayList;

            byte[] probeBytes = Convert.FromBase64String(probeBase64);
            FeatureSet probeFs;
            using (var ms = new MemoryStream(probeBytes))
            {
                probeFs = new FeatureSet(ms);
            }

            var verifier = new DPFP.Verification.Verification();
            var vr = new DPFP.Verification.Verification.Result();

            if (rawCands != null)
            {
                foreach (object obj in rawCands)
                {
                    var d = obj as Dictionary<string, object>;
                    if (d == null) continue;
                    string tplB64 = d.ContainsKey("templateBase64") ? Convert.ToString(d["templateBase64"]) : "";
                    if (string.IsNullOrEmpty(tplB64)) continue;

                    byte[] tplBytes = Convert.FromBase64String(tplB64);
                    using (var tms = new MemoryStream(tplBytes))
                    {
                        var tpl = new Template(tms);
                        verifier.Verify(probeFs, tpl, ref vr);
                        if (vr.Verified)
                        {
                            WriteJson(new
                            {
                                ok = true,
                                matched = true,
                                memberId = d.ContainsKey("memberId") ? Convert.ToString(d["memberId"]) : null,
                                huellaId = d.ContainsKey("huellaId") ? Convert.ToString(d["huellaId"]) : null,
                                farAchieved = vr.FARAchieved
                            });
                            return 0;
                        }
                    }
                }
            }

            WriteJson(new
            {
                ok = true,
                matched = false,
                memberId = (string)null,
                huellaId = (string)null
            });
            return 0;
        }
    }
}

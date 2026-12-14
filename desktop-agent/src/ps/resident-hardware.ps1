param(
  [string]$SdkDir = "",
  [string]$FallbackSdkDir = "C:\gym 2.0\gym hdeleon 2.0",
  [string]$ComPort = "AUTO",
  [int]$BaudRate = 9600,
  [string]$GateCommand = "@",
  [switch]$SkipReader
)

$ErrorActionPreference = 'Stop'

function Emit-Json($obj) {
  $obj | ConvertTo-Json -Compress -Depth 6
}

$lookupDirs = @(
  $SdkDir,
  $FallbackSdkDir,
  "C:\gym 2.0\gym hdeleon 2.0",
  "C:\Program Files\DigitalPersona\One Touch SDK\.NET\Bin",
  "C:\Program Files (x86)\DigitalPersona\One Touch SDK\.NET\Bin"
) | Where-Object { $_ -and $_.Trim().Length -gt 0 } | Select-Object -Unique

$requiredDlls = @('DPFPShrNET.dll', 'DPFPDevNET.dll', 'DPFPEngNET.dll', 'DPFPVerNET.dll')
$resolvedDir = $null
$dllDetails = @{}

foreach ($d in $lookupDirs) {
  $allPresent = $true
  foreach ($dll in $requiredDlls) {
    if (-not (Test-Path (Join-Path $d $dll))) {
      $allPresent = $false
      break
    }
  }
  if ($allPresent) {
    $resolvedDir = $d
    break
  }
}

foreach ($dll in $requiredDlls) {
  $p = if ($resolvedDir) { Join-Path $resolvedDir $dll } else { "" }
  $dllDetails[$dll] = [bool]($p -and (Test-Path $p))
}

$hasDpfp = [bool]$resolvedDir

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Web.Extensions
Add-Type -AssemblyName System.Management

if ($hasDpfp) {
  [void][System.Reflection.Assembly]::LoadFrom((Join-Path $resolvedDir 'DPFPShrNET.dll'))
  [void][System.Reflection.Assembly]::LoadFrom((Join-Path $resolvedDir 'DPFPDevNET.dll'))
  [void][System.Reflection.Assembly]::LoadFrom((Join-Path $resolvedDir 'DPFPEngNET.dll'))
  [void][System.Reflection.Assembly]::LoadFrom((Join-Path $resolvedDir 'DPFPVerNET.dll'))
}

$dpfpUsing = if ($hasDpfp) {
@"
using DPFP;
using DPFP.Capture;
using DPFP.Processing;
using DPFP.Verification;
"@
} else { "" }

$dpfpFields = if ($hasDpfp) {
@"
    private Capture capturer;
    private Enrollment enroller;
    private readonly List<byte[]> validEnrollFeatures = new List<byte[]>(3);
    private System.Windows.Forms.Timer readerWatchTimer;
    private bool watchInitialized = false;
"@
} else { "" }

$dpfpInterface = if ($hasDpfp) { ", DPFP.Capture.EventHandler" } else { "" }

$dpfpMethods = if ($hasDpfp) {
@"
    private void EnsureReaderWatcher() {
      if (watchInitialized || stopped) return;
      watchInitialized = true;
      readerWatchTimer = new System.Windows.Forms.Timer();
      readerWatchTimer.Interval = 3000;
      readerWatchTimer.Tick += (sender, args) => {
        if (stopped || ReaderConnected) return;
        try {
          var rc = new ReadersCollection();
          if (rc.Count > 0) {
            StartReader(false);
          }
        } catch {}
      };
      readerWatchTimer.Start();
    }

    public bool StartReader(bool skipReader) {
      if (skipReader) {
        ReaderConnected = false;
        ReaderLabel = "DigitalPersona U.are.U 4500 (Modo sin lector)";
        return false;
      }
      EnsureReaderWatcher();
      try {
        var readers = new ReadersCollection();
        if (readers.Count == 0) {
          ReaderConnected = false;
          ReaderLabel = "DigitalPersona U.are.U 4500";
          Emit(new {
            ok = false,
            type = "status",
            code = "READER_NOT_CONNECTED",
            connected = false,
            readerLabel = ReaderLabel,
            sdkLoaded = true,
            sdkDir = SdkDirUsed,
            error = "Lector DigitalPersona U.are.U 4500 no conectado."
          });
          return false;
        }
        StopReaderSafe();
        foreach (ReaderDescription rd in readers.Values) {
          if (!string.IsNullOrEmpty(rd.ProductName)) {
            ReaderLabel = rd.ProductName;
          }
          break;
        }
        capturer = new Capture();
        capturer.EventHandler = this;
        enroller = new Enrollment();
        validEnrollFeatures.Clear();
        capturer.StartCapture();
        ReaderConnected = true;
        Emit(new {
          ok = true,
          type = "ready",
          connected = true,
          mode = currentMode,
          readerLabel = ReaderLabel,
          sdkLoaded = true,
          sdkDir = SdkDirUsed
        });
        return true;
      } catch (Exception ex) {
        ReaderConnected = false;
        Emit(new {
          ok = false,
          type = "status",
          code = "READER_INIT_ERROR",
          connected = false,
          readerLabel = ReaderLabel,
          sdkLoaded = true,
          sdkDir = SdkDirUsed,
          error = ex.Message
        });
        return false;
      }
    }

    private FeatureSet ExtractFeatures(Sample sample, DataPurpose purpose) {
      var extractor = new FeatureExtraction();
      CaptureFeedback feedback = CaptureFeedback.None;
      var features = new FeatureSet();
      extractor.CreateFeatureSet(sample, purpose, ref feedback, ref features);
      if (feedback == CaptureFeedback.None ||
          feedback == CaptureFeedback.NoFinger ||
          feedback == CaptureFeedback.TooLight ||
          feedback == CaptureFeedback.TooDark) {
        return null;
      }
      if (purpose == DataPurpose.Enrollment && feedback == CaptureFeedback.NotEnoughFeatures) {
        return null;
      }
      byte[] raw = features != null ? features.Bytes : null;
      return (raw != null && raw.Length > 0) ? features : null;
    }

    public void OnComplete(object CaptureObj, string ReaderSerialNumber, Sample Sample) {
      try {
        if (stopped) return;
        string modeSnapshot;
        int preservedStep = 0;
        lock (syncRoot) {
          DateTime now = DateTime.UtcNow;
          if (now < cooldownUntilUtc) {
            return;
          }
          cooldownUntilUtc = now.AddMilliseconds(1500);
          modeSnapshot = currentMode;
          preservedStep = validEnrollFeatures.Count;
        }

        FeatureSet verifyFeatures = ExtractFeatures(Sample, DataPurpose.Verification);
        FeatureSet enrollFeatures = null;
        if (modeSnapshot == "enroll") {
          enrollFeatures = ExtractFeatures(Sample, DataPurpose.Enrollment);
        }

        FeatureSet chosenForSample = verifyFeatures != null ? verifyFeatures : enrollFeatures;
        if (chosenForSample == null) {
          Emit(new {
            ok = false,
            type = "retry",
            mode = modeSnapshot,
            progress = modeSnapshot == "enroll" ? preservedStep : 0,
            message = modeSnapshot == "enroll"
              ? "Toma movida, vuelve a apoyar el mismo dedo sin deslizarlo"
              : "Muestra de huella borrosa. Apoya el dedo plano y firme de nuevo."
          });
          return;
        }

        byte[] sampleBytes = chosenForSample.Bytes;
        string sampleB64 = Convert.ToBase64String(sampleBytes);
        string sampleHash = Sha256Hex(sampleBytes);

        if (modeSnapshot == "enroll") {
          if (enrollFeatures == null) {
            Emit(new {
              ok = false,
              type = "retry",
              mode = "enroll",
              progress = preservedStep,
              message = "Toma movida, vuelve a apoyar el mismo dedo sin deslizarlo"
            });
            return;
          }

          string tplB64 = null;
          string tplHash = sampleHash;
          int progress = 0;
          bool done = false;
          bool failed = false;

          lock (syncRoot) {
            byte[] fBytes = enrollFeatures.Bytes;
            validEnrollFeatures.Add(fBytes);
            if (validEnrollFeatures.Count < 3) {
              progress = validEnrollFeatures.Count;
              done = false;
            } else {
              enroller = new Enrollment();
              for (int k = 0; k < 3; k++) {
                enroller.AddFeatures(new FeatureSet(new MemoryStream(validEnrollFeatures[k])));
              }
              if (enroller.FeaturesNeeded > 0 && enroller.TemplateStatus != Enrollment.Status.Ready) {
                enroller.AddFeatures(new FeatureSet(new MemoryStream(validEnrollFeatures[2])));
              }
              if (enroller.FeaturesNeeded > 0 && enroller.TemplateStatus != Enrollment.Status.Ready) {
                enroller.AddFeatures(new FeatureSet(new MemoryStream(validEnrollFeatures[1])));
              }
              if (enroller.TemplateStatus == Enrollment.Status.Ready && enroller.Template != null && enroller.Template.Bytes != null && enroller.Template.Bytes.Length > 20) {
                byte[] tplBytes = enroller.Template.Bytes;
                string candidateB64 = Convert.ToBase64String(tplBytes);
                if (!string.IsNullOrEmpty(candidateB64) && candidateB64.Trim().Length > 20) {
                  tplB64 = candidateB64;
                  tplHash = Sha256Hex(tplBytes);
                  progress = 3;
                  done = true;
                  validEnrollFeatures.Clear();
                  enroller = new Enrollment();
                  currentMode = "verify";
                } else {
                  failed = true;
                }
              } else {
                failed = true;
              }

              if (failed) {
                if (validEnrollFeatures.Count >= 3) {
                  validEnrollFeatures.RemoveAt(validEnrollFeatures.Count - 1);
                }
                progress = validEnrollFeatures.Count;
                enroller = new Enrollment();
              }
            }
          }

          if (failed) {
            Emit(new {
              ok = true,
              type = "retry",
              mode = "enroll",
              progress = progress,
              message = "Toma movida, vuelve a apoyar el mismo dedo sin deslizarlo"
            });
            return;
          }

          Emit(new {
            ok = true,
            type = "scan",
            mode = "enroll",
            sample = sampleB64,
            template = tplB64,
            progress = progress,
            done = done,
            fpHash = tplHash
          });
          return;
        }

        Emit(new {
          ok = true,
          type = "scan",
          mode = "verify",
          sample = sampleB64,
          template = (string)null,
          progress = 1,
          done = true,
          fpHash = sampleHash
        });
      } catch (Exception ex) {
        Emit(new {
          ok = false,
          type = "error",
          mode = currentMode,
          error = ex.Message
        });
      }
    }

    public void OnFingerGone(object CaptureObj, string ReaderSerialNumber) {}
    public void OnFingerTouch(object CaptureObj, string ReaderSerialNumber) {}
    public void OnReaderConnect(object CaptureObj, string ReaderSerialNumber) {
      ReaderConnected = true;
      Emit(new { ok = true, type = "status", connected = true, readerLabel = ReaderLabel, sdkLoaded = true });
    }
    public void OnReaderDisconnect(object CaptureObj, string ReaderSerialNumber) {
      ReaderConnected = false;
      Emit(new { ok = false, type = "status", code = "READER_DISCONNECTED", connected = false, readerLabel = ReaderLabel, sdkLoaded = true });
    }
    public void OnSampleQuality(object CaptureObj, string ReaderSerialNumber, CaptureFeedback CaptureFeedback) {}

    private void VerifySampleFile(string reqId, string jsonPath) {
      var sw = Stopwatch.StartNew();
      try {
        string raw = File.ReadAllText(jsonPath, Encoding.UTF8);
        var root = Json.Deserialize<Dictionary<string, object>>(raw);
        string sampleB64 = root.ContainsKey("sample") && root["sample"] != null ? Convert.ToString(root["sample"]) : "";
        bool openGate = root.ContainsKey("openGate") && Convert.ToBoolean(root["openGate"]);
        string gatePort = root.ContainsKey("port") && root["port"] != null ? Convert.ToString(root["port"]) : activeComPort;
        int gateBaud = root.ContainsKey("baudRate") && root["baudRate"] != null ? Convert.ToInt32(root["baudRate"]) : activeBaudRate;
        string gateCmd = root.ContainsKey("command") && root["command"] != null ? Convert.ToString(root["command"]) : activeGateCommand;
        var arr = root.ContainsKey("templates") ? (root["templates"] as ArrayList) : null;

        if (string.IsNullOrEmpty(sampleB64)) {
          Emit(new { ok = false, type = "verify_result", reqId = reqId, verified = false, matched = false, code = "MISSING_SAMPLE", error = "Falta sample Base64." });
          return;
        }
        byte[] sampleBytes = Convert.FromBase64String(sampleB64);
        var features = new FeatureSet(new MemoryStream(sampleBytes));
        string fpHash = Sha256Hex(sampleBytes);
        var verifier = new Verification();
        verifier.FARRequested = 214748; // PROBABILITY_ONE / 10000 (~0.01% FAR)
        var res = new Verification.Result();

        if (arr != null) {
          for (int i = 0; i < arr.Count; i++) {
            var dict = arr[i] as Dictionary<string, object>;
            if (dict == null) continue;
            string tplB64 = dict.ContainsKey("template") && dict["template"] != null ? Convert.ToString(dict["template"]) : "";
            if (string.IsNullOrEmpty(tplB64)) continue;
            string id = dict.ContainsKey("memberId") && dict["memberId"] != null ? Convert.ToString(dict["memberId"]) : (dict.ContainsKey("id") && dict["id"] != null ? Convert.ToString(dict["id"]) : i.ToString());
            string huellaId = dict.ContainsKey("huellaId") && dict["huellaId"] != null ? Convert.ToString(dict["huellaId"]) : "";
            bool allowed = !dict.ContainsKey("allowed") || Convert.ToBoolean(dict["allowed"]);

            try {
              byte[] tplBytes = Convert.FromBase64String(tplB64);
              var tpl = new Template(new MemoryStream(tplBytes));
              verifier.Verify(features, tpl, ref res);
              if (res.Verified) {
                bool gateOpened = false;
                long gateLatencyMs = 0;
                if (openGate && allowed) {
                  var gateOut = PulseGateFast(gatePort, gateBaud, gateCmd);
                  gateOpened = gateOut.Item1;
                  gateLatencyMs = gateOut.Item2;
                }
                sw.Stop();
                Emit(new {
                  ok = true,
                  type = "verify_result",
                  reqId = reqId,
                  verified = allowed,
                  matched = true,
                  allowed = allowed,
                  matchedId = id,
                  memberId = id,
                  huellaId = huellaId,
                  matchedIndex = i,
                  fpHash = fpHash,
                  gateOpened = gateOpened,
                  gateLatencyMs = gateLatencyMs,
                  latencyMs = sw.ElapsedMilliseconds
                });
                return;
              }
            } catch {}
          }
        }

        sw.Stop();
        Emit(new {
          ok = true,
          type = "verify_result",
          reqId = reqId,
          verified = false,
          matched = false,
          allowed = true,
          matchedId = "",
          memberId = "",
          huellaId = "",
          matchedIndex = -1,
          fpHash = fpHash,
          gateOpened = false,
          latencyMs = sw.ElapsedMilliseconds
        });
      } catch (Exception ex) {
        sw.Stop();
        Emit(new {
          ok = false,
          type = "verify_result",
          reqId = reqId,
          verified = false,
          matched = false,
          error = ex.Message,
          latencyMs = sw.ElapsedMilliseconds
        });
      }
    }

    private void StopReaderSafe() {
      try {
        if (capturer != null) {
          capturer.StopCapture();
          capturer.Dispose();
          capturer = null;
        }
      } catch {}
    }
"@
} else {
@"
    public bool StartReader(bool skipReader) {
      ReaderConnected = false;
      Emit(new {
        ok = false,
        type = "status",
        code = "SDK_NOT_FOUND",
        connected = false,
        readerLabel = ReaderLabel,
        sdkLoaded = false,
        sdkDir = SdkDirUsed,
        error = "DLLs DPFP (.NET) no cargadas."
      });
      return false;
    }

    private void VerifySampleFile(string reqId, string jsonPath) {
      Emit(new {
        ok = false,
        type = "verify_result",
        reqId = reqId,
        verified = false,
        matched = false,
        code = "SDK_NOT_FOUND",
        error = "DLLs de DigitalPersona no cargadas en este equipo."
      });
    }

    private void StopReaderSafe() {}
"@
}

$csharpCode = @"
using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Printing;
using System.IO;
using System.IO.Ports;
using System.Management;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
$dpfpUsing

namespace JsoResidentAgent {
  public class ResidentHardwareHost : ApplicationContext$dpfpInterface {
    private static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = 32 * 1024 * 1024 };
    private readonly object emitLock = new object();
    private readonly object syncRoot = new object();
    private readonly object serialLock = new object();
$dpfpFields
    private SerialPort persistentPort;
    private volatile bool cachedSerialOpen = false;
    private volatile string cachedSerialPort = "COM5";
    private string activeComPort = "COM5";
    private int activeBaudRate = 9600;
    private string activeGateCommand = "@";
    private string currentMode = "verify";
    private bool stopped = false;
    private DateTime cooldownUntilUtc = DateTime.MinValue;

    public bool ReaderConnected { get; private set; }
    public string ReaderLabel { get; private set; }
    public string SdkDirUsed { get; private set; }
    public bool SdkLoaded { get; private set; }

    public ResidentHardwareHost(string sdkDirUsed, bool sdkLoaded, string initialPort, int initialBaud, string initialCmd) {
      ReaderLabel = "DigitalPersona U.are.U 4500";
      SdkDirUsed = sdkDirUsed ?? "";
      SdkLoaded = sdkLoaded;
      activeComPort = string.IsNullOrWhiteSpace(initialPort) ? "AUTO" : initialPort.Trim();
      activeBaudRate = initialBaud > 0 ? initialBaud : 9600;
      activeGateCommand = string.IsNullOrEmpty(initialCmd) ? "@" : initialCmd;
    }

    private void Emit(object payload) {
      try {
        string line = Json.Serialize(payload);
        lock (emitLock) {
          Console.Out.WriteLine(line);
          Console.Out.Flush();
        }
      } catch (Exception ex) {
        try { Console.Error.WriteLine("EMIT_ERR: " + ex.Message); } catch {}
      }
    }

    private static string Sha256Hex(byte[] bytes) {
      using (var sha = SHA256.Create()) {
        byte[] hash = sha.ComputeHash(bytes);
        var sb = new StringBuilder(hash.Length * 2);
        foreach (byte b in hash) sb.Append(b.ToString("x2"));
        return sb.ToString();
      }
    }

    public List<Dictionary<string, object>> ScanSerialPortsInfo() {
      var list = new List<Dictionary<string, object>>();
      var mapDesc = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
      try {
        using (var searcher = new ManagementObjectSearcher("SELECT Name, PNPDeviceID FROM Win32_PnPEntity WHERE Name LIKE '%(COM%'")) {
          foreach (ManagementObject obj in searcher.Get()) {
            string name = Convert.ToString(obj["Name"] ?? "");
            int l = name.LastIndexOf("(COM", StringComparison.OrdinalIgnoreCase);
            int r = name.LastIndexOf(")", StringComparison.OrdinalIgnoreCase);
            if (l >= 0 && r > l) {
              string port = name.Substring(l + 1, r - l - 1).Trim().ToUpperInvariant();
              if (!mapDesc.ContainsKey(port)) mapDesc[port] = name;
            }
          }
        }
      } catch {}

      string[] names = new string[0];
      try { names = SerialPort.GetPortNames(); } catch {}
      var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
      foreach (string p in names) {
        if (string.IsNullOrWhiteSpace(p)) continue;
        string clean = p.Trim().ToUpperInvariant();
        if (!seen.Add(clean)) continue;
        string desc = mapDesc.ContainsKey(clean) ? mapDesc[clean] : clean;
        bool isCh340 = desc.IndexOf("CH340", StringComparison.OrdinalIgnoreCase) >= 0 ||
                       desc.IndexOf("1A86", StringComparison.OrdinalIgnoreCase) >= 0 ||
                       desc.IndexOf("USB-SERIAL", StringComparison.OrdinalIgnoreCase) >= 0;
        bool isBluetooth = desc.IndexOf("Bluetooth", StringComparison.OrdinalIgnoreCase) >= 0;
        bool isOpen = cachedSerialOpen && string.Equals(cachedSerialPort, clean, StringComparison.OrdinalIgnoreCase);
        list.Add(new Dictionary<string, object> {
          { "port", clean },
          { "description", desc },
          { "isCh340", isCh340 },
          { "isBluetooth", isBluetooth },
          { "connected", isOpen }
        });
      }
      return list;
    }

    public string ResolvePreferredPort(string requested) {
      var ports = ScanSerialPortsInfo();
      if (!string.IsNullOrWhiteSpace(requested) && !string.Equals(requested, "AUTO", StringComparison.OrdinalIgnoreCase)) {
        string upper = requested.Trim().ToUpperInvariant();
        foreach (var item in ports) {
          if (string.Equals(Convert.ToString(item["port"]), upper, StringComparison.OrdinalIgnoreCase)) return upper;
        }
        return upper;
      }
      foreach (var item in ports) {
        if (Convert.ToBoolean(item["isCh340"])) return Convert.ToString(item["port"]);
      }
      foreach (var item in ports) {
        if (!Convert.ToBoolean(item["isBluetooth"])) return Convert.ToString(item["port"]);
      }
      return "NONE";
    }

    public Tuple<bool, string> EnsurePersistentPortOpen(string portName, int baudRate) {
      string targetPort = ResolvePreferredPort(portName);
      int targetBaud = baudRate > 0 ? baudRate : 9600;
      lock (serialLock) {
        activeComPort = targetPort == "NONE" ? "COM5" : targetPort;
        activeBaudRate = targetBaud;

        if (string.Equals(targetPort, "NONE", StringComparison.OrdinalIgnoreCase)) {
          ClosePersistentPortUnsafe();
          return Tuple.Create(false, "Controlador USB CH340 / Arduino no conectado.");
        }

        if (persistentPort != null && persistentPort.IsOpen &&
            string.Equals(persistentPort.PortName, targetPort, StringComparison.OrdinalIgnoreCase) &&
            persistentPort.BaudRate == targetBaud) {
          cachedSerialOpen = true;
          cachedSerialPort = targetPort;
          return Tuple.Create(true, targetPort);
        }

        ClosePersistentPortUnsafe();

        try {
          var sp = new SerialPort(targetPort, targetBaud, Parity.None, 8, StopBits.One);
          sp.DtrEnable = false;
          sp.RtsEnable = false;
          sp.NewLine = "\n";
          sp.ReadTimeout = 500;
          sp.WriteTimeout = 500;
          sp.Open();
          persistentPort = sp;
          cachedSerialOpen = true;
          cachedSerialPort = targetPort;
          return Tuple.Create(true, targetPort);
        } catch (Exception ex) {
          ClosePersistentPortUnsafe();
          return Tuple.Create(false, ex.Message);
        }
      }
    }

    private void ClosePersistentPortUnsafe() {
      cachedSerialOpen = false;
      try {
        if (persistentPort != null) {
          if (persistentPort.IsOpen) persistentPort.Close();
          persistentPort.Dispose();
        }
      } catch {}
      persistentPort = null;
    }

    public Tuple<bool, long, string> PulseGateFast(string portName, int baudRate, string commandStr) {
      var sw = Stopwatch.StartNew();
      lock (serialLock) {
        string cmd = string.IsNullOrEmpty(commandStr) ? activeGateCommand : commandStr;
        string targetPort = string.IsNullOrWhiteSpace(portName) ? activeComPort : portName;
        int targetBaud = baudRate > 0 ? baudRate : activeBaudRate;

        try {
          if (persistentPort == null || !persistentPort.IsOpen ||
              (!string.IsNullOrWhiteSpace(targetPort) && !string.Equals(targetPort, "AUTO", StringComparison.OrdinalIgnoreCase) &&
               !string.Equals(persistentPort.PortName, targetPort, StringComparison.OrdinalIgnoreCase))) {
            var opened = EnsurePersistentPortOpen(targetPort, targetBaud);
            if (!opened.Item1) {
              sw.Stop();
              return Tuple.Create(false, sw.ElapsedMilliseconds, opened.Item2);
            }
          }
          persistentPort.DtrEnable = false;
          persistentPort.RtsEnable = false;
          persistentPort.Write(cmd + "\n");
          sw.Stop();
          return Tuple.Create(true, sw.ElapsedMilliseconds, persistentPort.PortName);
        } catch (Exception ex) {
          ClosePersistentPortUnsafe();
          sw.Stop();
          return Tuple.Create(false, sw.ElapsedMilliseconds, ex.Message);
        }
      }
    }

    public List<string> ListInstalledPrinters(out string defaultPrinter) {
      defaultPrinter = "";
      var outList = new List<string>();
      try {
        var ps = new PrinterSettings();
        defaultPrinter = ps.PrinterName ?? "";
      } catch {}
      try {
        foreach (string p in PrinterSettings.InstalledPrinters) {
          if (!string.IsNullOrWhiteSpace(p)) outList.Add(p);
        }
      } catch {}
      return outList;
    }

    public string PrintReceiptTicket(string jsonPath) {
      try {
        string raw = File.ReadAllText(jsonPath, Encoding.UTF8);
        var root = Json.Deserialize<Dictionary<string, object>>(raw);
        string printerName = root.ContainsKey("printerName") && root["printerName"] != null ? Convert.ToString(root["printerName"]) : "";
        string title = root.ContainsKey("title") && root["title"] != null ? Convert.ToString(root["title"]) : "J$O GYM - TICKET DE PRUEBA";
        var linesObj = root.ContainsKey("lines") ? (root["lines"] as ArrayList) : null;
        var lines = new List<string>();
        if (linesObj != null) {
          foreach (var item in linesObj) {
            if (item != null) lines.Add(Convert.ToString(item));
          }
        }
        if (lines.Count == 0) {
          lines.Add("--------------------------------");
          lines.Add("J$O HARDWARE AGENT");
          lines.Add("Fecha: " + DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss"));
          lines.Add("Prueba de impresion termica OK");
          lines.Add("--------------------------------");
        }

        var doc = new PrintDocument();
        if (!string.IsNullOrWhiteSpace(printerName)) {
          doc.PrinterSettings.PrinterName = printerName;
        }
        if (!doc.PrinterSettings.IsValid) {
          return "Impresora no valida o desconectada: " + doc.PrinterSettings.PrinterName;
        }

        doc.PrintPage += (s, ev) => {
          using (var titleFont = new Font("Consolas", 10, FontStyle.Bold))
          using (var bodyFont = new Font("Consolas", 9, FontStyle.Regular)) {
            float y = 8;
            ev.Graphics.DrawString(title, titleFont, Brushes.Black, 6, y);
            y += 20;
            foreach (string ln in lines) {
              ev.Graphics.DrawString(ln, bodyFont, Brushes.Black, 6, y);
              y += 15;
            }
          }
          ev.HasMorePages = false;
        };
        doc.Print();
        return "";
      } catch (Exception ex) {
        return ex.Message;
      }
    }

    public void StartSerialOnBoot() {
      var serialBootThread = new Thread(() => {
        try {
          var res = EnsurePersistentPortOpen(activeComPort, activeBaudRate);
          var ports = ScanSerialPortsInfo();
          Emit(new {
            type = "serial_status",
            ok = res.Item1,
            connected = res.Item1,
            port = res.Item1 ? res.Item2 : activeComPort,
            baudRate = activeBaudRate,
            persistent = res.Item1,
            availablePorts = ports,
            error = res.Item1 ? "" : res.Item2
          });
        } catch {}
      });
      serialBootThread.IsBackground = true;
      serialBootThread.Start();
    }

    public void StartCommandLoop() {
      var t = new Thread(() => {
        try {
          string line;
          while ((line = Console.In.ReadLine()) != null) {
            string cmd = line.Trim();
            if (string.IsNullOrEmpty(cmd)) continue;
            string[] parts = cmd.Split(new[] { ' ' }, 4, StringSplitOptions.RemoveEmptyEntries);
            string op = parts[0].ToUpperInvariant();

            if (op == "STOP") {
              Shutdown();
              break;
            } else if (op == "PAUSE_CAPTURE") {
              string reqId = parts.Length >= 2 ? parts[1] : "";
              try {
                StopReaderSafe();
                ReaderConnected = false;
              } catch {}
              Emit(new { ok = true, type = "paused", reqId = reqId });
            } else if (op == "RESUME_VERIFY") {
              string reqId = parts.Length >= 2 ? parts[1] : "";
              lock (syncRoot) {
                currentMode = "verify";
                if (hasDpfpInitNeeded()) ResetEnroller();
              }
              bool okRes = true;
              try {
                if (!ReaderConnected) {
                  okRes = StartReader(false);
                }
              } catch { okRes = false; }
              Emit(new { ok = okRes, type = "mode", mode = "verify", reqId = reqId });
            } else if (op == "MODE" && parts.Length >= 2) {
              lock (syncRoot) {
                currentMode = string.Equals(parts[1], "enroll", StringComparison.OrdinalIgnoreCase) ? "enroll" : "verify";
                if (hasDpfpInitNeeded()) ResetEnroller();
              }
              Emit(new { ok = true, type = "mode", mode = currentMode });
            } else if (op == "OPEN_GATE") {
              string reqId = parts.Length >= 2 ? parts[1] : "";
              string pName = parts.Length >= 3 ? parts[2] : activeComPort;
              int bRate = activeBaudRate;
              int parsedB;
              if (parts.Length >= 4 && int.TryParse(parts[3], out parsedB)) bRate = parsedB;
              var res = PulseGateFast(pName, bRate, activeGateCommand);
              Emit(new {
                type = "gate_result",
                reqId = reqId,
                ok = res.Item1,
                opened = res.Item1,
                port = res.Item1 ? res.Item3 : ResolvePreferredPort(pName),
                latencyMs = res.Item2,
                persistent = true,
                message = res.Item1
                  ? ("Pulso '@' enviado en " + res.Item2 + " ms por puerto persistente " + res.Item3 + ".")
                  : ("No se pudo abrir " + ResolvePreferredPort(pName) + ": " + res.Item3),
                error = res.Item1 ? "" : res.Item3
              });
            } else if (op == "PORT_CONNECT") {
              string reqId = parts.Length >= 2 ? parts[1] : "";
              string pName = parts.Length >= 3 ? parts[2] : "AUTO";
              int bRate = 9600;
              int parsedPortBaud;
              if (parts.Length >= 4 && int.TryParse(parts[3], out parsedPortBaud)) bRate = parsedPortBaud;
              var res = EnsurePersistentPortOpen(pName, bRate);
              var ports = ScanSerialPortsInfo();
              Emit(new {
                type = "ports_result",
                reqId = reqId,
                ok = res.Item1,
                connected = res.Item1,
                port = res.Item1 ? res.Item2 : ResolvePreferredPort(pName),
                baudRate = bRate,
                availablePorts = ports,
                error = res.Item1 ? "" : res.Item2
              });
            } else if (op == "PORT_RELEASE") {
              string reqId = parts.Length >= 2 ? parts[1] : "";
              lock (serialLock) { ClosePersistentPortUnsafe(); }
              Emit(new { type = "ports_result", reqId = reqId, ok = true, connected = false, port = activeComPort, availablePorts = ScanSerialPortsInfo() });
            } else if (op == "SCAN_PORTS") {
              string reqId = parts.Length >= 2 ? parts[1] : "";
              var ports = ScanSerialPortsInfo();
              bool conn = false;
              string cPort = activeComPort;
              lock (serialLock) {
                conn = persistentPort != null && persistentPort.IsOpen;
                if (conn) cPort = persistentPort.PortName;
              }
              Emit(new { type = "ports_result", reqId = reqId, ok = true, connected = conn, port = cPort, availablePorts = ports });
            } else if (op == "LIST_PRINTERS") {
              string reqId = parts.Length >= 2 ? parts[1] : "";
              string defP;
              var listP = ListInstalledPrinters(out defP);
              Emit(new { type = "printers_result", reqId = reqId, ok = true, defaultPrinter = defP, printers = listP });
            } else if (op == "PRINT_TICKET" && parts.Length >= 3) {
              string[] p3 = cmd.Split(new[] { ' ' }, 3, StringSplitOptions.RemoveEmptyEntries);
              string reqId = p3[1];
              string jsonPath = p3[2].Trim();
              string err = PrintReceiptTicket(jsonPath);
              Emit(new { type = "print_result", reqId = reqId, ok = string.IsNullOrEmpty(err), error = err, message = string.IsNullOrEmpty(err) ? "Ticket enviado a la impresora termica." : err });
            } else if (op == "VERIFY" && parts.Length >= 3) {
              string[] p3 = cmd.Split(new[] { ' ' }, 3, StringSplitOptions.RemoveEmptyEntries);
              string reqId = p3[1];
              string jsonPath = p3[2].Trim();
              VerifySampleFile(reqId, jsonPath);
            } else if (op == "SET_GATE_CMD" && parts.Length >= 2) {
              activeGateCommand = parts[1];
            } else if (op == "PING") {
              string reqId = parts.Length >= 2 ? parts[1] : "";
              Emit(new {
                type = "pong",
                reqId = reqId,
                ok = true,
                readerConnected = ReaderConnected,
                readerLabel = ReaderLabel,
                sdkLoaded = SdkLoaded,
                serialConnected = cachedSerialOpen,
                port = cachedSerialPort
              });
            }
          }
        } catch (Exception ex) {
          try { Console.Error.WriteLine("CMD_LOOP_ERR: " + ex.ToString()); } catch {}
        }
      });
      t.IsBackground = true;
      t.Start();
    }

    private bool hasDpfpInitNeeded() { return SdkLoaded; }
    private void ResetEnroller() {
$dpfpResetBody
    }

    public void Shutdown() {
      stopped = true;
      StopReaderSafe();
      lock (serialLock) { ClosePersistentPortUnsafe(); }
      try { ExitThread(); } catch {}
      try { Application.Exit(); } catch {}
    }

$dpfpMethods
  }
}
"@

$resetBody = if ($hasDpfp) { "      validEnrollFeatures.Clear(); enroller = new Enrollment();" } else { "" }
$csharpCode = $csharpCode.Replace('$dpfpResetBody', $resetBody)

$refs = New-Object System.Collections.Generic.List[string]
if ($hasDpfp) {
  $refs.Add((Join-Path $resolvedDir 'DPFPShrNET.dll'))
  $refs.Add((Join-Path $resolvedDir 'DPFPDevNET.dll'))
  $refs.Add((Join-Path $resolvedDir 'DPFPEngNET.dll'))
  $refs.Add((Join-Path $resolvedDir 'DPFPVerNET.dll'))
}
$refs.Add('System.Windows.Forms.dll')
$refs.Add('System.Drawing.dll')
$refs.Add('System.Web.Extensions.dll')
$refs.Add('System.Management.dll')

Add-Type -TypeDefinition $csharpCode -ReferencedAssemblies $refs.ToArray()

$hostObj = New-Object JsoResidentAgent.ResidentHardwareHost($resolvedDir, $hasDpfp, $ComPort, $BaudRate, $GateCommand)
$hostObj.StartReader([bool]$SkipReader) | Out-Null
$hostObj.StartSerialOnBoot()
$hostObj.StartCommandLoop()
[void][System.Windows.Forms.Application]::Run($hostObj)

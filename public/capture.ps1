param(
  [int]$Port = 5000,
  [string]$ComPort = "COM5",
  [int]$BaudRate = 9600,
  [string]$SdkDir = "C:\gym 2.0\gym hdeleon 2.0"
)

$ErrorActionPreference = 'Stop'

# 1) Evitar duplicados verificando si el puerto ya está escuchando antes de iniciar
try {
  $probe = New-Object System.Net.Sockets.TcpClient
  $iar = $probe.BeginConnect("127.0.0.1", $Port, $null, $null)
  if ($iar.AsyncWaitHandle.WaitOne(400, $false) -and $probe.Connected) {
    $probe.EndConnect($iar)
    $probe.Close()
    Write-Host "[JSO-Bridge] El puerto $Port ya esta activo. No se abrira instancia duplicada."
    exit 0
  }
  $probe.Close()
} catch {
  # Puerto libre, continuar
}

# Mutex global por si otra instancia está arrancando al mismo milisegundo
$createdNew = $false
$mutex = New-Object System.Threading.Mutex($true, "Global\JSO_Hardware_Bridge_$Port", [ref]$createdNew)
if (-not $createdNew) {
  Write-Host "[JSO-Bridge] Otra instancia ya esta en ejecucion."
  exit 0
}

$lookupDirs = @(
  $SdkDir,
  (Join-Path $env:LOCALAPPDATA "JSO-Bridge"),
  "C:\gym 2.0\gym hdeleon 2.0",
  "C:\Program Files (x86)\DigitalPersona\One Touch SDK\.NET\Bin",
  "C:\Program Files\DigitalPersona\One Touch SDK\.NET\Bin",
  "C:\Program Files (x86)\DigitalPersona\Bin",
  $PSScriptRoot
) | Select-Object -Unique

$resolvedDir = $null
foreach ($d in $lookupDirs) {
  if ($d -and (Test-Path (Join-Path $d 'DPFPShrNET.dll')) -and (Test-Path (Join-Path $d 'DPFPDevNET.dll')) -and (Test-Path (Join-Path $d 'DPFPEngNET.dll')) -and (Test-Path (Join-Path $d 'DPFPVerNET.dll'))) {
    $resolvedDir = $d
    break
  }
}

$csharpBridge = @"
using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.IO.Ports;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
"@

if ($resolvedDir) {
  [void][System.Reflection.Assembly]::LoadFrom((Join-Path $resolvedDir 'DPFPShrNET.dll'))
  [void][System.Reflection.Assembly]::LoadFrom((Join-Path $resolvedDir 'DPFPDevNET.dll'))
  [void][System.Reflection.Assembly]::LoadFrom((Join-Path $resolvedDir 'DPFPEngNET.dll'))
  [void][System.Reflection.Assembly]::LoadFrom((Join-Path $resolvedDir 'DPFPVerNET.dll'))
}

Add-Type -AssemblyName System.Web.Extensions

$bridgeCode = @"
using System;
using System.Collections;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.IO;
using System.IO.Ports;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using DPFP;
using DPFP.Capture;
using DPFP.Processing;
using DPFP.Verification;

namespace JsoCleanBridge {
  public class HardwareHub : DPFP.Capture.EventHandler {
    private static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = 32 * 1024 * 1024 };
    private readonly object captureLock = new object();
    private readonly object scanLock = new object();
    private readonly object sseLock = new object();
    private readonly List<HttpListenerResponse> sseClients = new List<HttpListenerResponse>();
    private readonly ManualResetEventSlim scanSignal = new ManualResetEventSlim(false);
    private readonly int port;
    private string defaultComPort;
    private int baudRate;

    private HttpListener listener;
    private Capture capturer;
    private Enrollment enroller;
    private Timer reconnectTimer;
    private bool stopping = false;

    public bool ReaderConnected { get; private set; }
    public string ReaderLabel { get; private set; }
    public string Mode { get; private set; }
    private Dictionary<string, object> lastScan = null;
    private int scanSeq = 0;

    public HardwareHub(int port, string comPort, int baudRate) {
      this.port = port;
      this.defaultComPort = string.IsNullOrEmpty(comPort) ? "COM5" : comPort;
      this.baudRate = baudRate > 0 ? baudRate : 9600;
      this.ReaderLabel = "DigitalPersona U.are.U 4500";
      this.Mode = "verify";
      this.ReaderConnected = false;
    }

    public void Start() {
      listener = new HttpListener();
      listener.Prefixes.Add("http://localhost:" + port + "/");
      listener.Prefixes.Add("http://127.0.0.1:" + port + "/");
      listener.Start();

      TryStartCapture();
      reconnectTimer = new Timer(_ => {
        if (!stopping && !ReaderConnected) TryStartCapture();
      }, null, 2000, 2000);

      Console.WriteLine("[JSO capture.ps1] Escuchando en http://localhost:" + port + " | Torniquete " + defaultComPort);

      while (!stopping && listener.IsListening) {
        try {
          var ctx = listener.GetContext();
          ThreadPool.QueueUserWorkItem(_ => HandleRequest(ctx));
        } catch (HttpListenerException) {
          if (stopping) break;
        } catch {
          if (stopping) break;
        }
      }
    }

    private void TryStartCapture() {
      lock (captureLock) {
        try {
          var readers = new ReadersCollection();
          if (readers.Count == 0) {
            ReaderConnected = false;
            return;
          }
          foreach (var rd in readers.Values) {
            if (!string.IsNullOrEmpty(rd.ProductName)) { ReaderLabel = rd.ProductName; break; }
          }
          if (capturer == null) {
            capturer = new Capture();
            capturer.EventHandler = this;
          }
          try { capturer.StopCapture(); } catch {}
          capturer.StartCapture();
          ReaderConnected = true;
          BroadcastSse("status", BuildStatusPayload());
        } catch {
          ReaderConnected = false;
          try { if (capturer != null) capturer.StopCapture(); } catch {}
          capturer = null;
        }
      }
    }

    private Dictionary<string, object> BuildStatusPayload() {
      string[] ports = SerialPort.GetPortNames();
      bool gateFound = false;
      foreach (string p in ports) {
        if (string.Equals(p, defaultComPort, StringComparison.OrdinalIgnoreCase)) { gateFound = true; break; }
      }
      return new Dictionary<string, object> {
        { "ok", true },
        { "online", true },
        { "mode", Mode },
        { "fingerprintConnected", ReaderConnected },
        { "defaultPort", defaultComPort },
        { "comPorts", ports },
        { "availablePorts", ports },
        { "hardware", new Dictionary<string, object> {
            { "lector", new Dictionary<string, object> {
                { "connected", ReaderConnected },
                { "label", ReaderLabel }
              }
            },
            { "torniquete", new Dictionary<string, object> {
                { "connected", gateFound },
                { "port", defaultComPort },
                { "baudRate", baudRate },
                { "availablePorts", ports }
              }
            }
          }
        }
      };
    }

    private Dictionary<string, object> BuildDevicesPayload() {
      string[] ports = SerialPort.GetPortNames();
      var portObjs = new ArrayList();
      foreach (string p in ports) {
        portObjs.Add(new Dictionary<string, object> {
          { "port", p },
          { "path", p },
          { "label", p + " - Windows COM" }
        });
      }
      return new Dictionary<string, object> {
        { "ok", true },
        { "fingerprintConnected", ReaderConnected },
        { "defaultPort", defaultComPort },
        { "comPorts", portObjs },
        { "availablePorts", ports },
        { "printers", new ArrayList() },
        { "biometricReaders", ReaderConnected ? new ArrayList { ReaderLabel } : new ArrayList() }
      };
    }

    private string ClassifyComError(string rawMsg, string pName) {
      string lower = (rawMsg ?? "").ToLowerInvariant();
      if (lower.Contains("access is denied") || lower.Contains("acceso denegado") || lower.Contains("in use") || lower.Contains("en uso") || lower.Contains("busy") || lower.Contains("locked") || lower.Contains("ocupado")) {
        return "Cierra el programa viejo Gimnasio.exe para liberar " + pName;
      }
      if (lower.Contains("file not found") || lower.Contains("cannot find") || lower.Contains("cannot open") || lower.Contains("does not exist") || lower.Contains("no existe") || lower.Contains("not found") || lower.Contains("no encontrado")) {
        return "Puerto no encontrado (" + pName + ")";
      }
      return "No se pudo abrir " + pName + ": " + rawMsg;
    }

    private Dictionary<string, object> OpenGate(string targetPort, int baud) {
      string pName = string.IsNullOrEmpty(targetPort) || targetPort == "AUTO" ? defaultComPort : targetPort;
      int bRate = baud > 0 ? baud : baudRate;
      SerialPort sp = null;
      try {
        sp = new SerialPort(pName, bRate);
        sp.DtrEnable = false;
        sp.RtsEnable = false;
        sp.ReadTimeout = 1000;
        sp.WriteTimeout = 1000;
        sp.Open();
        sp.DtrEnable = true;
        sp.RtsEnable = true;
        sp.Write("OPEN\r\n");
        Thread.Sleep(400);
        sp.DtrEnable = false;
        sp.RtsEnable = false;
        BroadcastSse("gate_opened", new Dictionary<string, object> { { "ok", true }, { "port", pName } });
        return new Dictionary<string, object> {
          { "ok", true },
          { "opened", true },
          { "port", pName },
          { "message", "Torniquete abierto en " + pName + " (" + bRate + " baudios)." }
        };
      } catch (Exception ex) {
        string cleanErr = ClassifyComError(ex.Message, pName);
        return new Dictionary<string, object> {
          { "ok", false },
          { "opened", false },
          { "port", pName },
          { "error", cleanErr }
        };
      } finally {
        try { if (sp != null && sp.IsOpen) sp.Close(); } catch {}
        try { if (sp != null) sp.Dispose(); } catch {}
      }
    }

    private Dictionary<string, object> VerifyCandidates(string sampleB64, ArrayList templatesArr) {
      if (string.IsNullOrEmpty(sampleB64) || templatesArr == null) {
        return new Dictionary<string, object> { { "ok", false }, { "verified", false }, { "error", "Faltan datos de muestra o plantillas." } };
      }
      byte[] fsBytes = Convert.FromBase64String(sampleB64);
      FeatureSet fs;
      using (var ms = new MemoryStream(fsBytes)) { fs = new FeatureSet(ms); }
      string fpHash;
      using (var sha = SHA256.Create()) {
        byte[] h = sha.ComputeHash(fs.Bytes);
        var sb = new StringBuilder();
        foreach (byte b in h) sb.Append(b.ToString("x2"));
        fpHash = sb.ToString();
      }
      var verifier = new Verification();
      var vr = new Verification.Result();
      for (int i = 0; i < templatesArr.Count; i++) {
        var obj = templatesArr[i] as Dictionary<string, object>;
        if (obj == null) continue;
        string tplB64 = obj.ContainsKey("template") ? Convert.ToString(obj["template"]) : (obj.ContainsKey("huellaTemplate") ? Convert.ToString(obj["huellaTemplate"]) : "");
        if (string.IsNullOrEmpty(tplB64)) continue;
        try {
          using (var tms = new MemoryStream(Convert.FromBase64String(tplB64))) {
            var tpl = new Template(tms);
            verifier.Verify(fs, tpl, ref vr);
            if (vr.Verified) {
              bool allowed = !obj.ContainsKey("allowed") || Convert.ToBoolean(obj["allowed"]);
              string id = obj.ContainsKey("memberId") ? Convert.ToString(obj["memberId"]) : (obj.ContainsKey("id") ? Convert.ToString(obj["id"]) : "");
              return new Dictionary<string, object> {
                { "ok", true },
                { "verified", allowed },
                { "matched", true },
                { "allowed", allowed },
                { "memberId", id },
                { "matchedId", id },
                { "matchedIndex", i },
                { "fpHash", fpHash }
              };
            }
          }
        } catch {}
      }
      return new Dictionary<string, object> {
        { "ok", true },
        { "verified", false },
        { "matched", false },
        { "allowed", false },
        { "fpHash", fpHash }
      };
    }

    private void SendJson(HttpListenerResponse res, int code, object body) {
      res.StatusCode = code;
      res.ContentType = "application/json; charset=utf-8";
      res.Headers["Access-Control-Allow-Origin"] = "*";
      res.Headers["Access-Control-Allow-Private-Network"] = "true";
      res.Headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS";
      res.Headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization";
      byte[] buf = Encoding.UTF8.GetBytes(Json.Serialize(body));
      res.ContentLength64 = buf.Length;
      res.OutputStream.Write(buf, 0, buf.Length);
      res.OutputStream.Close();
    }

    private void BroadcastSse(string eventName, object payload) {
      string frame = "event: " + eventName + "\ndata: " + Json.Serialize(payload) + "\n\n";
      byte[] buf = Encoding.UTF8.GetBytes(frame);
      lock (sseLock) {
        for (int i = sseClients.Count - 1; i >= 0; i--) {
          var cli = sseClients[i];
          try {
            cli.OutputStream.Write(buf, 0, buf.Length);
            cli.OutputStream.Flush();
          } catch {
            try { cli.OutputStream.Close(); } catch {}
            sseClients.RemoveAt(i);
          }
        }
      }
    }

    private void HandleRequest(HttpListenerContext ctx) {
      var req = ctx.Request;
      var res = ctx.Response;
      string route = (req.Url != null ? req.Url.AbsolutePath : "/").ToLowerInvariant();
      if (req.HttpMethod == "OPTIONS") {
        res.StatusCode = 204;
        res.Headers["Access-Control-Allow-Origin"] = "*";
        res.Headers["Access-Control-Allow-Private-Network"] = "true";
        res.Headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS";
        res.Headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization";
        res.OutputStream.Close();
        return;
      }

      if (req.HttpMethod == "GET" && (route == "/status" || route == "/health")) {
        SendJson(res, 200, BuildStatusPayload());
        return;
      }

      if (req.HttpMethod == "GET" && route == "/devices") {
        SendJson(res, 200, BuildDevicesPayload());
        return;
      }

      if (req.HttpMethod == "GET" && route == "/events") {
        res.StatusCode = 200;
        res.ContentType = "text/event-stream; charset=utf-8";
        res.Headers["Cache-Control"] = "no-cache";
        res.Headers["Access-Control-Allow-Origin"] = "*";
        res.Headers["Access-Control-Allow-Private-Network"] = "true";
        byte[] hello = Encoding.UTF8.GetBytes("event: status\ndata: " + Json.Serialize(BuildStatusPayload()) + "\n\n");
        res.OutputStream.Write(hello, 0, hello.Length);
        res.OutputStream.Flush();
        lock (sseLock) { sseClients.Add(res); }
        return;
      }

      if (req.HttpMethod == "GET" && route == "/next-scan") {
        int startSeq;
        lock (scanLock) { startSeq = scanSeq; }
        DateTime deadline = DateTime.UtcNow.AddSeconds(25);
        while (DateTime.UtcNow < deadline && !stopping) {
          scanSignal.Wait(500);
          lock (scanLock) {
            if (scanSeq > startSeq && lastScan != null) {
              SendJson(res, 200, lastScan);
              return;
            }
          }
        }
        SendJson(res, 200, new Dictionary<string, object> { { "ok", true }, { "timeout", true } });
        return;
      }

      string bodyRaw = "";
      using (var sr = new StreamReader(req.InputStream, Encoding.UTF8)) { bodyRaw = sr.ReadToEnd(); }
      Dictionary<string, object> bodyObj = new Dictionary<string, object>();
      if (!string.IsNullOrEmpty(bodyRaw)) {
        try { bodyObj = Json.Deserialize<Dictionary<string, object>>(bodyRaw) ?? new Dictionary<string, object>(); } catch {}
      }

      if (req.HttpMethod == "POST" && route == "/listener-mode") {
        Mode = (bodyObj.ContainsKey("mode") && Convert.ToString(bodyObj["mode"]) == "enroll") ? "enroll" : "verify";
        if (Mode == "enroll") enroller = new Enrollment();
        SendJson(res, 200, new Dictionary<string, object> { { "ok", true }, { "mode", Mode } });
        return;
      }

      if (req.HttpMethod == "POST" && (route == "/open-turnstile" || route == "/turnstile/open" || route == "/open-gate")) {
        string p = bodyObj.ContainsKey("port") ? Convert.ToString(bodyObj["port"]) : defaultComPort;
        int b = bodyObj.ContainsKey("baudRate") ? Convert.ToInt32(bodyObj["baudRate"]) : baudRate;
        var outGate = OpenGate(p, b);
        SendJson(res, Convert.ToBoolean(outGate["ok"]) ? 200 : 500, outGate);
        return;
      }

      if ((req.HttpMethod == "POST" || req.HttpMethod == "GET") && (route == "/fingerprint/capture" || route == "/capture" || route == "/capture-fingerprint" || route == "/fingerprint" || route == "/scan" || route == "/read-fingerprint" || route == "/capture-sample")) {
        bool isSample = route == "/capture-sample" || (bodyObj.ContainsKey("mode") && Convert.ToString(bodyObj["mode"]) == "sample");
        Mode = isSample ? "verify" : "enroll";
        if (!isSample) enroller = new Enrollment();
        int startSeq;
        lock (scanLock) { startSeq = scanSeq; }
        DateTime deadline = DateTime.UtcNow.AddSeconds(22);
        while (DateTime.UtcNow < deadline && !stopping) {
          scanSignal.Wait(400);
          lock (scanLock) {
            if (scanSeq > startSeq && lastScan != null && (!isSample ? Convert.ToBoolean(lastScan["done"]) : true)) {
              var snap = new Dictionary<string, object>(lastScan);
              Mode = "verify";
              SendJson(res, 200, snap);
              return;
            }
          }
        }
        Mode = "verify";
        SendJson(res, 408, new Dictionary<string, object> { { "ok", false }, { "error", "Tiempo de espera agotado en lector U.are.U 4500." } });
        return;
      }

      if (req.HttpMethod == "POST" && (route == "/fingerprint/identify" || route == "/verify-fingerprint" || route == "/fingerprint/verify")) {
        string sample = bodyObj.ContainsKey("sample") ? Convert.ToString(bodyObj["sample"]) : (bodyObj.ContainsKey("templateBase64") ? Convert.ToString(bodyObj["templateBase64"]) : "");
        ArrayList templates = bodyObj.ContainsKey("templates") ? (bodyObj["templates"] as ArrayList) : null;
        if (string.IsNullOrEmpty(sample)) {
          Mode = "verify";
          int startSeq;
          lock (scanLock) { startSeq = scanSeq; }
          DateTime deadline = DateTime.UtcNow.AddSeconds(20);
          while (DateTime.UtcNow < deadline && !stopping) {
            scanSignal.Wait(400);
            lock (scanLock) {
              if (scanSeq > startSeq && lastScan != null && lastScan.ContainsKey("sample")) {
                sample = Convert.ToString(lastScan["sample"]);
                break;
              }
            }
          }
        }
        var ver = VerifyCandidates(sample, templates);
        if (ver.ContainsKey("verified") && Convert.ToBoolean(ver["verified"]) && bodyObj.ContainsKey("openGate") && Convert.ToBoolean(bodyObj["openGate"])) {
          var gRes = OpenGate(defaultComPort, baudRate);
          ver["gateOpened"] = gRes["opened"];
        }
        SendJson(res, Convert.ToBoolean(ver["ok"]) ? 200 : 400, ver);
        return;
      }

      SendJson(res, 404, new Dictionary<string, object> { { "ok", false }, { "error", "Ruta no encontrada: " + route } });
    }

    public void OnComplete(object CaptureObj, string ReaderSerialNumber, Sample Sample) {
      if (Sample == null) return;
      try {
        var extractor = new FeatureExtraction();
        CaptureFeedback fb = CaptureFeedback.None;
        var purpose = (Mode == "enroll") ? DataPurpose.Enrollment : DataPurpose.Verification;
        var fs = new FeatureSet();
        extractor.CreateFeatureSet(Sample, purpose, ref fb, ref fs);
        if (fb != CaptureFeedback.Good || fs == null) return;

        string fsB64 = Convert.ToBase64String(fs.Bytes);
        string fpHash;
        using (var sha = SHA256.Create()) {
          byte[] h = sha.ComputeHash(fs.Bytes);
          var sb = new StringBuilder();
          foreach (byte b in h) sb.Append(b.ToString("x2"));
          fpHash = sb.ToString();
        }

        Dictionary<string, object> emitPayload = null;
        if (Mode == "enroll") {
          if (enroller == null) enroller = new Enrollment();
          enroller.AddFeatures(fs);
          int needed = (int)enroller.FeaturesNeeded;
          if (enroller.TemplateStatus == Enrollment.Status.Ready && enroller.Template != null) {
            string tplB64 = Convert.ToBase64String(enroller.Template.Bytes);
            Mode = "verify";
            enroller = null;
            emitPayload = new Dictionary<string, object> {
              { "ok", true },
              { "mode", "enroll" },
              { "done", true },
              { "progress", 4 },
              { "samplesNeeded", 0 },
              { "template", tplB64 },
              { "sample", fsB64 },
              { "fpHash", fpHash }
            };
          } else {
            emitPayload = new Dictionary<string, object> {
              { "ok", true },
              { "mode", "enroll" },
              { "done", false },
              { "progress", Math.Max(1, 4 - needed) },
              { "samplesNeeded", needed },
              { "sample", fsB64 },
              { "fpHash", fpHash }
            };
          }
        } else {
          emitPayload = new Dictionary<string, object> {
            { "ok", true },
            { "mode", "verify" },
            { "done", true },
            { "sample", fsB64 },
            { "fpHash", fpHash }
          };
        }

        if (emitPayload != null) {
          lock (scanLock) {
            scanSeq++;
            emitPayload["id"] = scanSeq;
            lastScan = emitPayload;
            scanSignal.Set();
            ThreadPool.QueueUserWorkItem(_ => {
              Thread.Sleep(50);
              scanSignal.Reset();
            });
          }
          BroadcastSse("scan", emitPayload);
        }
      } catch {}
    }

    public void OnFingerGone(object CaptureObj, string ReaderSerialNumber) {}
    public void OnFingerTouch(object CaptureObj, string ReaderSerialNumber) {}
    public void OnReaderConnect(object CaptureObj, string ReaderSerialNumber) {
      ReaderConnected = true;
      BroadcastSse("status", BuildStatusPayload());
    }
    public void OnReaderDisconnect(object CaptureObj, string ReaderSerialNumber) {
      ReaderConnected = false;
      BroadcastSse("status", BuildStatusPayload());
    }
    public void OnSampleQuality(object CaptureObj, string ReaderSerialNumber, CaptureFeedback CaptureFeedback) {}
  }
}
"@

if (-not $resolvedDir) {
  Write-Error "[JSO-Bridge] No se encontraron las DLLs de DigitalPersona (DPFP*.dll). Asegura tener instalado One Touch SDK / Drivers DigitalPersona."
  exit 1
}

Add-Type -TypeDefinition $bridgeCode -ReferencedAssemblies @(
  (Join-Path $resolvedDir 'DPFPShrNET.dll'),
  (Join-Path $resolvedDir 'DPFPDevNET.dll'),
  (Join-Path $resolvedDir 'DPFPEngNET.dll'),
  (Join-Path $resolvedDir 'DPFPVerNET.dll'),
  'System.Web.Extensions.dll'
)

$hub = New-Object JsoCleanBridge.HardwareHub($Port, $ComPort, $BaudRate)
$hub.Start()

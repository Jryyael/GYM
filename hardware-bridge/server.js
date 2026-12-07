'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { spawn } = require('child_process');

const PORT = Number(process.env.PORT) || 5000;
const BRIDGE_DIR = process.env.JSO_BRIDGE_DIR || 'C:\\jso-bridge';
const SDK_DEFAULT_DIR = 'C:\\gym 2.0\\gym hdeleon 2.0';
const DEFAULT_COM_PORT = process.env.JSO_TURNSTILE_PORT || 'COM5';
const VERSION = '1.0.0';

function getPowerShell32Exe() {
  const sysRoot = process.env.SystemRoot || 'C:\\Windows';
  const sysWow64Ps = path.join(sysRoot, 'SysWOW64', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  if (fs.existsSync(sysWow64Ps)) {
    return sysWow64Ps;
  }
  return 'powershell.exe';
}

const CAPTURE_PS1 = String.raw`param(
  [int]$TimeoutSeconds = 18,
  [string]$SdkDir = "C:\gym 2.0\gym hdeleon 2.0",
  [string]$Mode = "enroll"
)

$ErrorActionPreference = 'Stop'

function Emit-Json($obj) {
  $obj | ConvertTo-Json -Compress -Depth 6
}

$lookupDirs = @(
  $SdkDir,
  "C:\gym 2.0\gym hdeleon 2.0",
  "C:\Program Files (x86)\DigitalPersona\One Touch SDK\.NET\Bin",
  "C:\Program Files\DigitalPersona\One Touch SDK\.NET\Bin"
) | Select-Object -Unique

$resolvedDir = $null
foreach ($d in $lookupDirs) {
  if ($d -and (Test-Path (Join-Path $d 'DPFPDevNET.dll')) -and (Test-Path (Join-Path $d 'DPFPEngNET.dll')) -and (Test-Path (Join-Path $d 'DPFPShrNET.dll'))) {
    $resolvedDir = $d
    break
  }
}

if (-not $resolvedDir) {
  Emit-Json @{
    ok = $false
    code = "SDK_NOT_FOUND"
    error = "No se encontraron las DLLs de DigitalPersona en '$SdkDir'."
  }
  exit 1
}

$dllShr = Join-Path $resolvedDir 'DPFPShrNET.dll'
$dllDev = Join-Path $resolvedDir 'DPFPDevNET.dll'
$dllEng = Join-Path $resolvedDir 'DPFPEngNET.dll'

[void][System.Reflection.Assembly]::LoadFrom($dllShr)
[void][System.Reflection.Assembly]::LoadFrom($dllDev)
[void][System.Reflection.Assembly]::LoadFrom($dllEng)
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$csharpCode = @"
using System;
using System.Drawing;
using System.Security.Cryptography;
using System.Text;
using System.Windows.Forms;
using DPFP;
using DPFP.Capture;
using DPFP.Processing;

namespace JsoHardwareBridgeUi {
  public class EnrollmentForm : Form, DPFP.Capture.EventHandler {
    private Label lblTitle;
    private Label lblStatus;
    private ProgressBar progressBar;
    private Button btnCancel;
    private System.Windows.Forms.Timer timeoutTimer;
    private Capture capturer;
    private Enrollment enroller;
    private string captureMode;
    private bool finished = false;

    public bool Ok { get; private set; }
    public string TemplateBase64 { get; private set; }
    public string FormatName { get; private set; }
    public string FpHash { get; private set; }
    public string ErrorMessage { get; private set; }

    public EnrollmentForm(int timeoutSeconds, string mode) {
      captureMode = (mode ?? "enroll").Trim().ToLowerInvariant();
      bool isSample = captureMode == "sample";

      this.Text = isSample ? "JSO - Lectura Rapida" : "JSO - Registro de Huella";
      this.FormBorderStyle = FormBorderStyle.FixedToolWindow;
      this.MaximizeBox = false;
      this.MinimizeBox = false;
      this.ShowInTaskbar = false;
      this.StartPosition = FormStartPosition.CenterScreen;
      this.TopMost = true;
      this.ClientSize = new Size(370, 148);
      this.BackColor = Color.White;

      lblTitle = new Label();
      lblTitle.Text = "DigitalPersona U.are.U 4500";
      lblTitle.Font = new Font("Segoe UI", 10, FontStyle.Bold);
      lblTitle.Location = new Point(16, 12);
      lblTitle.AutoSize = true;
      this.Controls.Add(lblTitle);

      lblStatus = new Label();
      lblStatus.Text = isSample
        ? "Coloca tu dedo una vez en el lector..."
        : "Coloca tu dedo en el lector (4 toques)...";
      lblStatus.Font = new Font("Segoe UI", 9f, FontStyle.Regular);
      lblStatus.Location = new Point(16, 38);
      lblStatus.Size = new Size(338, 28);
      this.Controls.Add(lblStatus);

      progressBar = new ProgressBar();
      progressBar.Minimum = 0;
      progressBar.Maximum = isSample ? 1 : 4;
      progressBar.Value = 0;
      progressBar.Location = new Point(16, 72);
      progressBar.Size = new Size(338, 18);
      this.Controls.Add(progressBar);

      btnCancel = new Button();
      btnCancel.Text = "Cancelar";
      btnCancel.Location = new Point(268, 102);
      btnCancel.Size = new Size(86, 30);
      btnCancel.Click += (s, e) => {
        ErrorMessage = "Captura cancelada por el operador.";
        FinishAndClose(false);
      };
      this.Controls.Add(btnCancel);

      timeoutTimer = new System.Windows.Forms.Timer();
      timeoutTimer.Interval = Math.Max(3000, timeoutSeconds * 1000);
      timeoutTimer.Tick += (s, e) => {
        ErrorMessage = "Tiempo de espera agotado esperando huella.";
        FinishAndClose(false);
      };

      this.Load += OnFormLoad;
      this.FormClosing += (s, e) => StopSafe();
    }

    private void OnFormLoad(object sender, EventArgs e) {
      try {
        var readers = new ReadersCollection();
        if (readers.Count == 0) {
          ErrorMessage = "Lector DigitalPersona U.are.U 4500 no conectado.";
          FinishAndClose(false);
          return;
        }
        if (captureMode != "sample") {
          enroller = new Enrollment();
        }
        capturer = new Capture();
        capturer.EventHandler = this;
        capturer.StartCapture();
        timeoutTimer.Start();
      } catch (Exception ex) {
        ErrorMessage = ex.Message;
        FinishAndClose(false);
      }
    }

    private void StopSafe() {
      try { if (timeoutTimer != null) timeoutTimer.Stop(); } catch {}
      try { if (capturer != null) capturer.StopCapture(); } catch {}
    }

    private void FinishAndClose(bool ok) {
      if (finished) return;
      finished = true;
      Ok = ok;
      StopSafe();
      if (this.IsHandleCreated) {
        try {
          this.BeginInvoke((Action)(() => {
            this.Hide();
            this.Close();
          }));
        } catch {}
      }
    }

    private void SetUi(string msg, int stepVal) {
      if (this.IsHandleCreated && !finished) {
        try {
          this.BeginInvoke((Action)(() => {
            lblStatus.Text = msg;
            if (stepVal >= 0 && stepVal <= progressBar.Maximum) {
              progressBar.Value = stepVal;
            }
          }));
        } catch {}
      }
    }

    private static string ComputeHash(byte[] bytes) {
      using (var sha = SHA256.Create()) {
        byte[] h = sha.ComputeHash(bytes);
        var sb = new StringBuilder();
        for (int i = 0; i < h.Length; i++) sb.Append(h[i].ToString("x2"));
        return sb.ToString();
      }
    }

    public void OnComplete(object CaptureObj, string ReaderSerialNumber, Sample Sample) {
      if (finished || Sample == null) return;
      try {
        var extractor = new FeatureExtraction();
        CaptureFeedback fb = CaptureFeedback.None;
        var fs = new FeatureSet();

        if (captureMode == "sample") {
          extractor.CreateFeatureSet(Sample, DataPurpose.Verification, ref fb, ref fs);
          if (fb != CaptureFeedback.Good || fs == null) {
            SetUi("Muestra incompleta. Vuelve a colocar el dedo...", 0);
            return;
          }
          byte[] sampleBytes = fs.Bytes;
          TemplateBase64 = Convert.ToBase64String(sampleBytes);
          FormatName = "DPFP_FEATURESET";
          FpHash = ComputeHash(sampleBytes);
          SetUi("Muestra capturada.", 1);
          FinishAndClose(true);
          return;
        }

        extractor.CreateFeatureSet(Sample, DataPurpose.Enrollment, ref fb, ref fs);
        if (fb != CaptureFeedback.Good || fs == null) {
          SetUi("Muestra incompleta. Vuelve a colocar el dedo...", (int)Math.Min(4, 4 - enroller.FeaturesNeeded));
          return;
        }
        enroller.AddFeatures(fs);
        int needed = (int)enroller.FeaturesNeeded;
        int done = Math.Max(0, Math.Min(4, 4 - needed));
        if (enroller.TemplateStatus == Enrollment.Status.Ready && enroller.Template != null) {
          byte[] bytes = enroller.Template.Bytes;
          TemplateBase64 = Convert.ToBase64String(bytes);
          FormatName = "DPFP_TEMPLATE";
          FpHash = ComputeHash(bytes);
          SetUi("Huella registrada correctamente.", 4);
          FinishAndClose(true);
        } else if (enroller.TemplateStatus == Enrollment.Status.Failed) {
          enroller.Clear();
          SetUi("Las muestras no coincidieron. Inicia nuevamente (0/4)...", 0);
        } else {
          SetUi("Lectura " + done + "/4 capturada. Coloca el mismo dedo nuevamente...", done);
        }
      } catch (Exception ex) {
        ErrorMessage = ex.Message;
        FinishAndClose(false);
      }
    }

    public void OnFingerGone(object CaptureObj, string ReaderSerialNumber) {}
    public void OnFingerTouch(object CaptureObj, string ReaderSerialNumber) {}
    public void OnReaderConnect(object CaptureObj, string ReaderSerialNumber) {}
    public void OnReaderDisconnect(object CaptureObj, string ReaderSerialNumber) {
      ErrorMessage = "Lector desconectado durante la captura.";
      FinishAndClose(false);
    }
    public void OnSampleQuality(object CaptureObj, string ReaderSerialNumber, CaptureFeedback CaptureFeedback) {}
  }
}
"@

Add-Type -TypeDefinition $csharpCode -ReferencedAssemblies @($dllShr, $dllDev, $dllEng, 'System.Windows.Forms.dll', 'System.Drawing.dll')

$form = New-Object JsoHardwareBridgeUi.EnrollmentForm($TimeoutSeconds, $Mode)
[void][System.Windows.Forms.Application]::Run($form)

if ($form.Ok -and -not [string]::IsNullOrEmpty($form.TemplateBase64)) {
  Emit-Json @{
    ok = $true
    template = $form.TemplateBase64
    fpHash = $form.FpHash
    format = $(if ($form.FormatName) { $form.FormatName } else { "DPFP_TEMPLATE" })
    message = "Huella capturada correctamente."
  }
  exit 0
}

Emit-Json @{
  ok = $false
  error = $(if ($form.ErrorMessage) { $form.ErrorMessage } else { "No se completo la captura." })
}
exit 1
`;

const VERIFY_PS1 = String.raw`param(
  [Parameter(Mandatory=$true)]
  [string]$InputFile,
  [int]$TimeoutSeconds = 18,
  [string]$SdkDir = "C:\gym 2.0\gym hdeleon 2.0"
)

$ErrorActionPreference = 'Stop'

function Emit-Json($obj) {
  $obj | ConvertTo-Json -Compress -Depth 6
}

if (-not (Test-Path $InputFile)) {
  Emit-Json @{ ok = $false; verified = $false; error = "Archivo de candidatos no encontrado." }
  exit 1
}

$lookupDirs = @(
  $SdkDir,
  "C:\gym 2.0\gym hdeleon 2.0",
  "C:\Program Files (x86)\DigitalPersona\One Touch SDK\.NET\Bin",
  "C:\Program Files\DigitalPersona\One Touch SDK\.NET\Bin"
) | Select-Object -Unique

$resolvedDir = $null
foreach ($d in $lookupDirs) {
  if ($d -and (Test-Path (Join-Path $d 'DPFPDevNET.dll')) -and (Test-Path (Join-Path $d 'DPFPEngNET.dll')) -and (Test-Path (Join-Path $d 'DPFPShrNET.dll')) -and (Test-Path (Join-Path $d 'DPFPVerNET.dll'))) {
    $resolvedDir = $d
    break
  }
}

if (-not $resolvedDir) {
  Emit-Json @{
    ok = $false
    verified = $false
    error = "No se encontraron las DLLs de DigitalPersona en '$SdkDir'."
  }
  exit 1
}

$dllShr = Join-Path $resolvedDir 'DPFPShrNET.dll'
$dllDev = Join-Path $resolvedDir 'DPFPDevNET.dll'
$dllEng = Join-Path $resolvedDir 'DPFPEngNET.dll'
$dllVer = Join-Path $resolvedDir 'DPFPVerNET.dll'

[void][System.Reflection.Assembly]::LoadFrom($dllShr)
[void][System.Reflection.Assembly]::LoadFrom($dllDev)
[void][System.Reflection.Assembly]::LoadFrom($dllEng)
[void][System.Reflection.Assembly]::LoadFrom($dllVer)
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Web.Extensions

$csharpCode = @"
using System;
using System.Collections;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using DPFP;
using DPFP.Capture;
using DPFP.Processing;
using DPFP.Verification;

namespace JsoHardwareBridgeUi {
  public class VerifyCandidate {
    public string Id;
    public string MemberId;
    public string HuellaId;
    public bool Allowed;
    public Template Tpl;
  }

  public class CleanCaptureForm : Form, DPFP.Capture.EventHandler {
    private Label lblStatus;
    private System.Windows.Forms.Timer timeoutTimer;
    private Capture capturer;
    private List<VerifyCandidate> candidates = new List<VerifyCandidate>();
    private bool finished = false;

    public bool Ok { get; private set; }
    public bool TimedOut { get; private set; }
    public bool Verified { get; private set; }
    public bool Matched { get; private set; }
    public bool Allowed { get; private set; }
    public string MatchedId { get; private set; }
    public string HuellaId { get; private set; }
    public int MatchedIndex { get; private set; }
    public string FpHash { get; private set; }
    public string ErrorMessage { get; private set; }

    protected override bool ShowWithoutActivation {
      get { return true; }
    }

    public CleanCaptureForm(string inputFile, int timeoutSeconds) {
      MatchedIndex = -1;
      Allowed = true;
      LoadCandidates(inputFile);

      this.Text = "JSO Sensor";
      this.FormBorderStyle = FormBorderStyle.None;
      this.ShowInTaskbar = false;
      this.StartPosition = FormStartPosition.Manual;
      this.TopMost = true;
      this.ClientSize = new Size(256, 40);
      this.BackColor = Color.FromArgb(15, 23, 42);

      var area = Screen.PrimaryScreen != null ? Screen.PrimaryScreen.WorkingArea : new Rectangle(0, 0, 1280, 720);
      this.Location = new Point(Math.Max(8, area.Right - this.Width - 16), Math.Max(8, area.Bottom - this.Height - 16));

      lblStatus = new Label();
      lblStatus.Text = "JSO · Lector activo (U.are.U 4500)";
      lblStatus.ForeColor = Color.FromArgb(167, 243, 208);
      lblStatus.Font = new Font("Segoe UI", 8.5f, FontStyle.Bold);
      lblStatus.TextAlign = ContentAlignment.MiddleCenter;
      lblStatus.Dock = DockStyle.Fill;
      this.Controls.Add(lblStatus);

      timeoutTimer = new System.Windows.Forms.Timer();
      timeoutTimer.Interval = Math.Max(3000, timeoutSeconds * 1000);
      timeoutTimer.Tick += (s, e) => {
        TimedOut = true;
        ErrorMessage = "Tiempo de espera agotado esperando huella.";
        FinishAndClose(false);
      };

      this.Load += OnFormLoad;
      this.FormClosing += (s, e) => StopSafe();
    }

    public static List<VerifyCandidate> ParseCandidates(ArrayList arr) {
      var list = new List<VerifyCandidate>();
      if (arr == null) return list;

      foreach (object item in arr) {
        try {
          string tplB64 = null;
          string cid = "";
          string mid = "";
          string hid = "";
          bool isAllowed = true;

          if (item is string) {
            tplB64 = (string)item;
          } else if (item is Dictionary<string, object>) {
            var dict = (Dictionary<string, object>)item;
            if (dict.ContainsKey("template")) tplB64 = Convert.ToString(dict["template"]);
            else if (dict.ContainsKey("huellaTemplate")) tplB64 = Convert.ToString(dict["huellaTemplate"]);
            if (dict.ContainsKey("id")) cid = Convert.ToString(dict["id"]);
            if (dict.ContainsKey("memberId")) mid = Convert.ToString(dict["memberId"]);
            if (dict.ContainsKey("huellaId")) hid = Convert.ToString(dict["huellaId"]);
            if (dict.ContainsKey("allowed") && dict["allowed"] is bool) isAllowed = (bool)dict["allowed"];
          }

          if (string.IsNullOrWhiteSpace(tplB64)) continue;
          byte[] bytes = Convert.FromBase64String(tplB64);
          using (var ms = new MemoryStream(bytes)) {
            list.Add(new VerifyCandidate {
              Id = !string.IsNullOrEmpty(mid) ? mid : cid,
              MemberId = mid,
              HuellaId = hid,
              Allowed = isAllowed,
              Tpl = new Template(ms)
            });
          }
        } catch {}
      }
      return list;
    }

    public static string VerifyFromSampleJson(string inputFile) {
      string raw = File.ReadAllText(inputFile, Encoding.UTF8);
      var js = new JavaScriptSerializer { MaxJsonLength = 32 * 1024 * 1024 };
      var root = js.Deserialize<Dictionary<string, object>>(raw);
      string sampleB64 = null;
      if (root.ContainsKey("sample")) sampleB64 = Convert.ToString(root["sample"]);
      else if (root.ContainsKey("probeBase64")) sampleB64 = Convert.ToString(root["probeBase64"]);
      if (string.IsNullOrWhiteSpace(sampleB64)) return null;

      byte[] sampleBytes = Convert.FromBase64String(sampleB64);
      FeatureSet fs;
      using (var ms = new MemoryStream(sampleBytes)) {
        fs = new FeatureSet(ms);
      }

      string hashHex;
      using (var sha = SHA256.Create()) {
        byte[] h = sha.ComputeHash(sampleBytes);
        var sb = new StringBuilder();
        for (int i = 0; i < h.Length; i++) sb.Append(h[i].ToString("x2"));
        hashHex = sb.ToString();
      }

      var arr = root.ContainsKey("templates") ? (root["templates"] as ArrayList) : null;
      var cands = ParseCandidates(arr);
      var verifier = new Verification();
      var vr = new Verification.Result();

      for (int i = 0; i < cands.Count; i++) {
        var cand = cands[i];
        verifier.Verify(fs, cand.Tpl, ref vr);
        if (vr.Verified) {
          return js.Serialize(new {
            ok = true,
            verified = cand.Allowed,
            matched = true,
            allowed = cand.Allowed,
            matchedId = cand.Id,
            memberId = cand.Id,
            huellaId = cand.HuellaId,
            matchedIndex = i,
            fpHash = hashHex
          });
        }
      }

      return js.Serialize(new {
        ok = true,
        verified = false,
        matched = false,
        allowed = true,
        matchedId = "",
        memberId = "",
        huellaId = "",
        matchedIndex = -1,
        fpHash = hashHex
      });
    }

    private void LoadCandidates(string inputFile) {
      string raw = File.ReadAllText(inputFile, Encoding.UTF8);
      var js = new JavaScriptSerializer { MaxJsonLength = 32 * 1024 * 1024 };
      var root = js.Deserialize<Dictionary<string, object>>(raw);
      var arr = root.ContainsKey("templates") ? (root["templates"] as ArrayList) : null;
      candidates = ParseCandidates(arr);
    }

    private void OnFormLoad(object sender, EventArgs e) {
      try {
        var readers = new ReadersCollection();
        if (readers.Count == 0) {
          ErrorMessage = "Lector DigitalPersona U.are.U 4500 no conectado.";
          FinishAndClose(false);
          return;
        }
        capturer = new Capture();
        capturer.EventHandler = this;
        capturer.StartCapture();
        timeoutTimer.Start();
      } catch (Exception ex) {
        ErrorMessage = ex.Message;
        FinishAndClose(false);
      }
    }

    private void StopSafe() {
      try { if (timeoutTimer != null) timeoutTimer.Stop(); } catch {}
      try { if (capturer != null) capturer.StopCapture(); } catch {}
    }

    private void FinishAndClose(bool ok) {
      if (finished) return;
      finished = true;
      Ok = ok;
      StopSafe();
      if (this.IsHandleCreated) {
        try {
          this.BeginInvoke((Action)(() => {
            this.Hide();
            this.Close();
          }));
        } catch {}
      }
    }

    public void OnComplete(object CaptureObj, string ReaderSerialNumber, Sample Sample) {
      if (finished || Sample == null) return;
      try {
        var extractor = new FeatureExtraction();
        CaptureFeedback fb = CaptureFeedback.None;
        var fs = new FeatureSet();
        extractor.CreateFeatureSet(Sample, DataPurpose.Verification, ref fb, ref fs);
        if (fb != CaptureFeedback.Good || fs == null) {
          if (this.IsHandleCreated && !finished) {
            this.BeginInvoke((Action)(() => { lblStatus.Text = "Muestra borrosa, intenta nuevamente..."; }));
          }
          return;
        }

        using (var sha = SHA256.Create()) {
          byte[] h = sha.ComputeHash(fs.Bytes);
          var sb = new StringBuilder();
          for (int i = 0; i < h.Length; i++) sb.Append(h[i].ToString("x2"));
          FpHash = sb.ToString();
        }

        var verifier = new Verification();
        var vr = new Verification.Result();
        for (int i = 0; i < candidates.Count; i++) {
          var cand = candidates[i];
          verifier.Verify(fs, cand.Tpl, ref vr);
          if (vr.Verified) {
            Matched = true;
            Allowed = cand.Allowed;
            Verified = cand.Allowed;
            MatchedId = cand.Id;
            HuellaId = cand.HuellaId;
            MatchedIndex = i;
            FinishAndClose(true);
            return;
          }
        }

        Matched = false;
        Verified = false;
        FinishAndClose(true);
      } catch (Exception ex) {
        ErrorMessage = ex.Message;
        FinishAndClose(false);
      }
    }

    public void OnFingerGone(object CaptureObj, string ReaderSerialNumber) {}
    public void OnFingerTouch(object CaptureObj, string ReaderSerialNumber) {}
    public void OnReaderConnect(object CaptureObj, string ReaderSerialNumber) {}
    public void OnReaderDisconnect(object CaptureObj, string ReaderSerialNumber) {
      ErrorMessage = "Lector desconectado durante la verificacion.";
      FinishAndClose(false);
    }
    public void OnSampleQuality(object CaptureObj, string ReaderSerialNumber, CaptureFeedback CaptureFeedback) {}
  }
}
"@

Add-Type -TypeDefinition $csharpCode -ReferencedAssemblies @($dllShr, $dllDev, $dllEng, $dllVer, 'System.Windows.Forms.dll', 'System.Drawing.dll', 'System.Web.Extensions.dll')

$directJson = [JsoHardwareBridgeUi.CleanCaptureForm]::VerifyFromSampleJson($InputFile)
if ($directJson) {
  Write-Output $directJson
  exit 0
}

$form = New-Object JsoHardwareBridgeUi.CleanCaptureForm($InputFile, $TimeoutSeconds)
[void][System.Windows.Forms.Application]::Run($form)

if ($form.Ok) {
  Emit-Json @{
    ok = $true
    verified = $form.Verified
    matched = $form.Matched
    allowed = $form.Allowed
    matchedId = $form.MatchedId
    memberId = $form.MatchedId
    huellaId = $form.HuellaId
    matchedIndex = $form.MatchedIndex
    fpHash = $form.FpHash
  }
  exit 0
}

Emit-Json @{
  ok = $false
  verified = $false
  matched = $false
  timeout = [bool]$form.TimedOut
  code = $(if ($form.TimedOut) { "CAPTURE_TIMEOUT" } else { "VERIFY_FAILED" })
  error = $(if ($form.ErrorMessage) { $form.ErrorMessage } else { "Error al verificar huella." })
}
exit 1
`;

const OPEN_GATE_PS1 = String.raw`param(
  [string]$PortName = "COM5",
  [int]$BaudRate = 9600,
  [string]$Command = "OPEN",
  [int]$PulseMs = 400
)

$ErrorActionPreference = 'Stop'

function Emit-Json($obj) {
  $obj | ConvertTo-Json -Compress
}

function Classify-ComError([string]$rawMsg, [string]$pName) {
  if ($rawMsg -match 'access is denied|acceso denegado|in use|en uso|busy|locked|ocupado|unauthorizedaccess') {
    return ("Cierra el programa viejo Gimnasio.exe para liberar " + $pName)
  }
  if ($rawMsg -match 'file not found|cannot find|cannot open|does not exist|no existe|not found|no encontrado|filenotfound') {
    return ("Puerto no encontrado (" + $pName + ")")
  }
  return ("No se pudo abrir " + $pName + ": " + $rawMsg)
}

$port = $null
try {
  $port = New-Object System.IO.Ports.SerialPort
  $port.PortName = $PortName
  $port.BaudRate = $BaudRate
  $port.DtrEnable = $false
  $port.RtsEnable = $false
  $port.ReadTimeout = 1000
  $port.WriteTimeout = 1000
  $port.Open()
  $port.DtrEnable = $true
  $port.RtsEnable = $true
  if ($Command -eq 'RELAY_HEX') {
    [byte[]]$hexCmd = @(0xA0, 0x01, 0x01, 0xA2)
    $port.Write($hexCmd, 0, $hexCmd.Length)
  } elseif ($Command -eq 'BYTE_01' -or $Command -eq 'HEX_01') {
    [byte[]]$oneByte = @(0x01)
    $port.Write($oneByte, 0, $oneByte.Length)
  } else {
    $port.Write(($Command + [char]13 + [char]10))
  }
  Start-Sleep -Milliseconds ([Math]::Min(5000, [Math]::Max(150, $PulseMs)))
  $port.DtrEnable = $false
  $port.RtsEnable = $false

  Emit-Json @{
    ok = $true
    opened = $true
    port = $PortName
    message = "Pulso '$Command' enviado correctamente a $PortName ($BaudRate baudios)."
  }
  exit 0
} catch {
  $cleanErr = Classify-ComError ([string]$_.Exception.Message) $PortName
  Emit-Json @{
    ok = $false
    opened = $false
    port = $PortName
    error = $cleanErr
  }
  exit 1
} finally {
  try { if ($port -and $port.IsOpen) { $port.Close() } } catch {}
  try { if ($port) { $port.Dispose() } } catch {}
}
`;

const STATUS_PS1 = String.raw`param(
  [string]$PortName = "COM5",
  [string]$SdkDir = "C:\gym 2.0\gym hdeleon 2.0",
  [switch]$SkipReader
)

$ErrorActionPreference = 'SilentlyContinue'

$ports = @([System.IO.Ports.SerialPort]::GetPortNames())
$gateConnected = $ports -contains $PortName

$readerConnected = $false
$readerLabel = "U.are.U 4500"

if (-not $SkipReader) {
  try {
    $dllShr = Join-Path $SdkDir 'DPFPShrNET.dll'
    $dllDev = Join-Path $SdkDir 'DPFPDevNET.dll'
    if ((Test-Path $dllShr) -and (Test-Path $dllDev)) {
      [void][System.Reflection.Assembly]::LoadFrom($dllShr)
      [void][System.Reflection.Assembly]::LoadFrom($dllDev)
      $readers = New-Object DPFP.Capture.ReadersCollection
      if ($readers.Count -gt 0) {
        $readerConnected = $true
        foreach ($rd in $readers.Values) {
          if ($rd.ProductName) { $readerLabel = $rd.ProductName }
          break
        }
      }
    }
  } catch {}
}

if (-not $readerConnected -and -not $SkipReader) {
  try {
    $usb = Get-CimInstance Win32_PnPEntity | Where-Object {
      $_.Name -match 'U\.are\.U|DigitalPersona|Crossmatch|Biometric' -and $_.Status -eq 'OK'
    } | Select-Object -First 1
    if ($usb) {
      $readerConnected = $true
      $readerLabel = $usb.Name
    }
  } catch {}
}

@{
  ok = $true
  lectorConnected = [bool]$readerConnected
  lectorLabel = $readerLabel
  torniqueteConnected = [bool]$gateConnected
  port = $PortName
  availablePorts = $ports
} | ConvertTo-Json -Compress
`;

const LISTENER_PS1 = String.raw`param(
  [string]$SdkDir = "C:\gym 2.0\gym hdeleon 2.0"
)

$ErrorActionPreference = 'Stop'

function Emit-Json($obj) {
  [Console]::Out.WriteLine(($obj | ConvertTo-Json -Compress -Depth 6))
  [Console]::Out.Flush()
}

$lookupDirs = @(
  $SdkDir,
  "C:\gym 2.0\gym hdeleon 2.0",
  "C:\Program Files (x86)\DigitalPersona\One Touch SDK\.NET\Bin",
  "C:\Program Files\DigitalPersona\One Touch SDK\.NET\Bin"
) | Select-Object -Unique

$resolvedDir = $null
foreach ($d in $lookupDirs) {
  if ($d -and (Test-Path (Join-Path $d 'DPFPDevNET.dll')) -and (Test-Path (Join-Path $d 'DPFPEngNET.dll')) -and (Test-Path (Join-Path $d 'DPFPShrNET.dll'))) {
    $resolvedDir = $d
    break
  }
}

if (-not $resolvedDir) {
  Emit-Json @{
    ok = $false
    type = "status"
    code = "SDK_NOT_FOUND"
    connected = $false
    error = "No se encontraron las DLLs de DigitalPersona en '$SdkDir'."
  }
  exit 1
}

$dllShr = Join-Path $resolvedDir 'DPFPShrNET.dll'
$dllDev = Join-Path $resolvedDir 'DPFPDevNET.dll'
$dllEng = Join-Path $resolvedDir 'DPFPEngNET.dll'

[void][System.Reflection.Assembly]::LoadFrom($dllShr)
[void][System.Reflection.Assembly]::LoadFrom($dllDev)
[void][System.Reflection.Assembly]::LoadFrom($dllEng)
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Web.Extensions

$csharpCode = @"
using System;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using DPFP;
using DPFP.Capture;
using DPFP.Processing;

namespace JsoHardwareBridgeUi {
  public class BackgroundFingerprintListener : ApplicationContext, DPFP.Capture.EventHandler {
    private static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = 16 * 1024 * 1024 };
    private readonly object syncRoot = new object();
    private Capture capturer;
    private Enrollment enroller;
    private string currentMode = "verify";
    private bool stopped = false;

    public string ReaderLabel { get; private set; }

    public BackgroundFingerprintListener() {
      ReaderLabel = "DigitalPersona U.are.U 4500";
    }

    public bool Start() {
      try {
        var readers = new ReadersCollection();
        if (readers.Count == 0) {
          Emit(new {
            ok = false,
            type = "status",
            code = "READER_NOT_CONNECTED",
            connected = false,
            readerLabel = ReaderLabel,
            error = "Lector DigitalPersona U.are.U 4500 no conectado."
          });
          return false;
        }
        foreach (ReaderDescription rd in readers.Values) {
          if (!string.IsNullOrEmpty(rd.ProductName)) {
            ReaderLabel = rd.ProductName;
          }
          break;
        }

        capturer = new Capture();
        capturer.EventHandler = this;
        capturer.StartCapture();

        var cmdThread = new Thread(ReadCommandsLoop);
        cmdThread.IsBackground = true;
        cmdThread.Start();

        Emit(new {
          ok = true,
          type = "ready",
          connected = true,
          mode = currentMode,
          readerLabel = ReaderLabel
        });
        return true;
      } catch (Exception ex) {
        Emit(new {
          ok = false,
          type = "status",
          code = "LISTENER_START_ERROR",
          connected = false,
          readerLabel = ReaderLabel,
          error = ex.Message
        });
        return false;
      }
    }

    private void ReadCommandsLoop() {
      try {
        string line;
        while (!stopped && (line = Console.In.ReadLine()) != null) {
          string cmd = line.Trim();
          if (cmd.Equals("STOP", StringComparison.OrdinalIgnoreCase)) {
            Shutdown();
            break;
          }
          if (cmd.Equals("MODE enroll", StringComparison.OrdinalIgnoreCase)) {
            lock (syncRoot) {
              currentMode = "enroll";
              enroller = new Enrollment();
            }
            Emit(new { ok = true, type = "mode", mode = "enroll", progress = 0 });
          } else if (cmd.Equals("MODE verify", StringComparison.OrdinalIgnoreCase)) {
            lock (syncRoot) {
              currentMode = "verify";
              enroller = null;
            }
            Emit(new { ok = true, type = "mode", mode = "verify", progress = 0 });
          }
        }
      } catch {
        Shutdown();
      }
    }

    private void Shutdown() {
      if (stopped) return;
      stopped = true;
      try { if (capturer != null) capturer.StopCapture(); } catch {}
      try { this.ExitThread(); } catch {}
    }

    private static void Emit(object payload) {
      try {
        Console.Out.WriteLine(Json.Serialize(payload));
        Console.Out.Flush();
      } catch {}
    }

    private static string Sha256Hex(byte[] bytes) {
      using (var sha = SHA256.Create()) {
        byte[] h = sha.ComputeHash(bytes);
        var sb = new StringBuilder();
        for (int i = 0; i < h.Length; i++) sb.Append(h[i].ToString("x2"));
        return sb.ToString();
      }
    }

    public void OnComplete(object CaptureObj, string ReaderSerialNumber, Sample Sample) {
      if (stopped || Sample == null) return;
      try {
        var extractor = new FeatureExtraction();
        CaptureFeedback fbVerify = CaptureFeedback.None;
        var fsVerify = new FeatureSet();
        extractor.CreateFeatureSet(Sample, DataPurpose.Verification, ref fbVerify, ref fsVerify);

        if (fbVerify != CaptureFeedback.Good || fsVerify == null) {
          Emit(new {
            ok = true,
            type = "retry",
            mode = currentMode,
            progress = 0,
            message = "Muestra incompleta (" + fbVerify.ToString() + "). Vuelve a colocar el dedo."
          });
          return;
        }

        string sampleB64 = Convert.ToBase64String(fsVerify.Bytes);
        string sampleHash = Sha256Hex(fsVerify.Bytes);

        string activeMode;
        lock (syncRoot) {
          activeMode = currentMode;
        }

        if (activeMode == "enroll") {
          CaptureFeedback fbEnroll = CaptureFeedback.None;
          var fsEnroll = new FeatureSet();
          extractor.CreateFeatureSet(Sample, DataPurpose.Enrollment, ref fbEnroll, ref fsEnroll);
          if (fbEnroll != CaptureFeedback.Good || fsEnroll == null) {
            Emit(new {
              ok = true,
              type = "retry",
              mode = "enroll",
              progress = enroller != null ? (int)Math.Max(0, 4 - enroller.FeaturesNeeded) : 0,
              message = "Coloca el dedo completo para registro."
            });
            return;
          }

          string tplB64 = null;
          string tplHash = sampleHash;
          int progress = 0;
          bool done = false;
          bool failed = false;

          lock (syncRoot) {
            if (enroller == null) enroller = new Enrollment();
            enroller.AddFeatures(fsEnroll);
            progress = Math.Max(0, Math.Min(4, 4 - (int)enroller.FeaturesNeeded));
            if (enroller.TemplateStatus == Enrollment.Status.Ready && enroller.Template != null) {
              byte[] tplBytes = enroller.Template.Bytes;
              tplB64 = Convert.ToBase64String(tplBytes);
              tplHash = Sha256Hex(tplBytes);
              done = true;
              enroller = null;
              currentMode = "verify";
            } else if (enroller.TemplateStatus == Enrollment.Status.Failed) {
              enroller.Clear();
              failed = true;
              progress = 0;
            }
          }

          if (failed) {
            Emit(new {
              ok = true,
              type = "retry",
              mode = "enroll",
              progress = 0,
              message = "Las muestras no coincidieron. Intenta 4 toques nuevamente."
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
      Emit(new { ok = true, type = "status", connected = true, readerLabel = ReaderLabel });
    }
    public void OnReaderDisconnect(object CaptureObj, string ReaderSerialNumber) {
      Emit(new { ok = false, type = "status", code = "READER_DISCONNECTED", connected = false, readerLabel = ReaderLabel });
      Shutdown();
    }
    public void OnSampleQuality(object CaptureObj, string ReaderSerialNumber, CaptureFeedback CaptureFeedback) {}
  }
}
"@

Add-Type -TypeDefinition $csharpCode -ReferencedAssemblies @($dllShr, $dllDev, $dllEng, 'System.Windows.Forms.dll', 'System.Web.Extensions.dll')

$listener = New-Object JsoHardwareBridgeUi.BackgroundFingerprintListener
if ($listener.Start()) {
  [void][System.Windows.Forms.Application]::Run($listener)
  exit 0
}
exit 1
`;

function ensureBridgeFilesAndStartup() {
  try {
    if (!fs.existsSync(BRIDGE_DIR)) {
      fs.mkdirSync(BRIDGE_DIR, { recursive: true });
    }
    fs.writeFileSync(path.join(BRIDGE_DIR, 'capture.ps1'), CAPTURE_PS1, 'utf8');
    fs.writeFileSync(path.join(BRIDGE_DIR, 'verify.ps1'), VERIFY_PS1, 'utf8');
    fs.writeFileSync(path.join(BRIDGE_DIR, 'open-gate.ps1'), OPEN_GATE_PS1, 'utf8');
    fs.writeFileSync(path.join(BRIDGE_DIR, 'status.ps1'), STATUS_PS1, 'utf8');
    fs.writeFileSync(path.join(BRIDGE_DIR, 'listener.ps1'), LISTENER_PS1, 'utf8');
  } catch (err) {
    console.error('[JSO-Bridge] Error extrayendo scripts en C:\\jso-bridge:', err.message);
  }

  // Registrar acceso directo en Startup de Windows
  if (process.env.JSO_SKIP_STARTUP === '1') return;
  try {
    const appData = process.env.APPDATA;
    if (!appData) return;
    const startupDir = path.join(
      appData,
      'Microsoft',
      'Windows',
      'Start Menu',
      'Programs',
      'Startup'
    );
    if (!fs.existsSync(startupDir)) return;

    const shortcutPath = path.join(startupDir, 'JSO-Hardware-Bridge.lnk');
    const isPackagedExe =
      process.pkg !== undefined || path.basename(process.execPath).toLowerCase() !== 'node.exe';
    const targetPath = isPackagedExe ? process.execPath : process.execPath;
    const targetArgs = isPackagedExe ? '' : `"${__filename}"`;
    const workDir = isPackagedExe ? path.dirname(process.execPath) : __dirname;

    const vbsSafe = (s) => String(s || '').replace(/'/g, "''");
    const psCmd = `$ws = New-Object -ComObject WScript.Shell; $s = $ws.CreateShortcut('${vbsSafe(
      shortcutPath
    )}'); $s.TargetPath = '${vbsSafe(targetPath)}'; $s.Arguments = '${vbsSafe(
      targetArgs
    )}'; $s.WorkingDirectory = '${vbsSafe(
      workDir
    )}'; $s.WindowStyle = 7; $s.Description = 'JSO Hardware Bridge (U.are.U 4500 + COM5)'; $s.Save()`;

    const child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psCmd], {
      windowsHide: true,
      stdio: 'ignore',
    });
    child.unref();
  } catch (err) {
    console.error('[JSO-Bridge] No se pudo registrar Startup:', err.message);
  }
}

function runPowerShell(psExe, args, timeoutMs = 25000, abortSignal = null) {
  return new Promise((resolve) => {
    if (abortSignal && abortSignal.aborted) {
      resolve({ ok: false, aborted: true, error: 'Operación cancelada por el cliente.' });
      return;
    }

    const child = spawn(psExe, args, {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    let settled = false;

    const cleanupChild = () => {
      try {
        child.kill();
      } catch {
        // ignore
      }
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanupChild();
      resolve({ ok: false, aborted: true, error: 'Operación cancelada por el cliente.' });
    };

    if (abortSignal) {
      abortSignal.addEventListener('abort', onAbort, { once: true });
    }

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      if (abortSignal) abortSignal.removeEventListener('abort', onAbort);
      cleanupChild();
      resolve({ ok: false, timeout: true, code: 'CAPTURE_TIMEOUT', error: 'Tiempo de espera agotado en PowerShell.', stdout, stderr });
    }, timeoutMs);

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (abortSignal) abortSignal.removeEventListener('abort', onAbort);
      resolve({ ok: false, error: err.message, stdout, stderr });
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (abortSignal) abortSignal.removeEventListener('abort', onAbort);
      const lines = stdout
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      const lastLine = lines[lines.length - 1] || '';
      try {
        const parsed = JSON.parse(lastLine);
        resolve(parsed);
      } catch {
        resolve({
          ok: code === 0,
          error: stderr.trim() || `PowerShell terminó con código ${code}`,
          raw: stdout.trim(),
        });
      }
    });
  });
}

async function triggerGatePulse(portName = DEFAULT_COM_PORT, options = {}) {
  const scriptPath = path.join(BRIDGE_DIR, 'open-gate.ps1');
  const baudRate = Number(options.baudRate) || 9600;
  const command = String(options.command || 'OPEN').trim() || 'OPEN';
  const pulseMs = Math.min(5000, Math.max(200, Number(options.pulseMs) || 600));
  return runPowerShell(
    getPowerShell32Exe(),
    [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      scriptPath,
      '-PortName',
      portName,
      '-BaudRate',
      String(baudRate),
      '-Command',
      command,
      '-PulseMs',
      String(pulseMs),
    ],
    8000
  );
}
const triggerSerialGatePulse = triggerGatePulse;

let cachedStatus = null;
let cachedStatusAt = 0;

const sseClients = new Set();
const scanWaiters = new Set();

const listenerState = {
  proc: null,
  connected: false,
  label: 'DigitalPersona U.are.U 4500',
  mode: 'verify',
  restartTimer: null,
  lastScan: null,
};

function sendSseEvent(eventName, data) {
  const frame = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const clientRes of sseClients) {
    try {
      if (!clientRes.writableEnded) {
        clientRes.write(frame);
      } else {
        sseClients.delete(clientRes);
      }
    } catch {
      sseClients.delete(clientRes);
    }
  }
}

function setListenerMode(mode = 'verify') {
  const normalized = mode === 'enroll' ? 'enroll' : 'verify';
  listenerState.mode = normalized;
  if (listenerState.proc && listenerState.proc.stdin && !listenerState.proc.stdin.destroyed) {
    try {
      listenerState.proc.stdin.write(`MODE ${normalized}\n`);
    } catch {
      // ignore stdin write failures
    }
  }
}

function waitForListenerScan({ modeFilter = '', requireDone = false, timeoutMs = 25000, signal = null } = {}) {
  return new Promise((resolve) => {
    if (signal && signal.aborted) {
      resolve({ ok: false, aborted: true });
      return;
    }

    const waiter = {
      modeFilter,
      requireDone,
      timer: null,
      resolve: null,
    };

    const cleanup = () => {
      if (waiter.timer) clearTimeout(waiter.timer);
      scanWaiters.delete(waiter);
      if (signal) signal.removeEventListener('abort', onAbort);
    };

    const onAbort = () => {
      cleanup();
      resolve({ ok: false, aborted: true, error: 'Operación cancelada.' });
    };

    waiter.resolve = (payload) => {
      cleanup();
      resolve(payload);
    };

    waiter.timer = setTimeout(() => {
      cleanup();
      resolve({
        ok: false,
        timeout: true,
        code: 'CAPTURE_TIMEOUT',
        error: 'Tiempo de espera agotado esperando huella.',
      });
    }, timeoutMs);

    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }
    scanWaiters.add(waiter);
  });
}

function handleListenerMessage(msg) {
  if (!msg || typeof msg !== 'object') return;
  if (msg.type === 'ready' || msg.type === 'status') {
    listenerState.connected = Boolean(msg.connected);
    if (msg.readerLabel) listenerState.label = msg.readerLabel;
    if (msg.mode) listenerState.mode = msg.mode;
    cachedStatus = null;
    sendSseEvent('status', {
      ok: true,
      connected: listenerState.connected,
      mode: listenerState.mode,
      readerLabel: listenerState.label,
      timestamp: Date.now(),
    });
    return;
  }

  if (msg.type === 'mode') {
    listenerState.mode = msg.mode || listenerState.mode;
    sendSseEvent('mode', {
      ok: true,
      mode: listenerState.mode,
      progress: Number(msg.progress) || 0,
      timestamp: Date.now(),
    });
    return;
  }

  if (msg.type === 'scan' || msg.type === 'retry') {
    const payload = {
      ok: true,
      type: msg.type,
      mode: msg.mode || listenerState.mode || 'verify',
      sample: msg.sample || '',
      template: msg.template || null,
      progress: Number(msg.progress) || 0,
      done: Boolean(msg.done),
      fpHash: msg.fpHash || '',
      message: msg.message || '',
      timestamp: Date.now(),
    };
    listenerState.lastScan = payload;
    if (payload.mode === 'enroll' && payload.done && payload.template) {
      listenerState.mode = 'verify';
    }
    sendSseEvent('scan', payload);

    if (msg.type === 'scan') {
      for (const w of Array.from(scanWaiters)) {
        if (w.modeFilter && w.modeFilter !== payload.mode) continue;
        if (w.requireDone && (!payload.done || !payload.template)) continue;
        w.resolve(payload);
      }
    }
  }
}

function startBackgroundListener() {
  if (listenerState.restartTimer) {
    clearTimeout(listenerState.restartTimer);
    listenerState.restartTimer = null;
  }
  if (listenerState.proc) return;
  if (process.env.JSO_SKIP_LISTENER === '1') return;

  const scriptPath = path.join(BRIDGE_DIR, 'listener.ps1');
  if (!fs.existsSync(scriptPath)) return;

  try {
    const child = spawn(
      getPowerShell32Exe(),
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-STA', '-File', scriptPath, '-SdkDir', SDK_DEFAULT_DIR],
      {
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
      }
    );
    listenerState.proc = child;
    let buffer = '';

    child.stdout.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      let idx;
      while ((idx = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, idx).trim();
        buffer = buffer.slice(idx + 1);
        if (!line) continue;
        try {
          handleListenerMessage(JSON.parse(line));
        } catch {
          // ignore non-JSON debug lines
        }
      }
    });

    child.on('close', () => {
      if (listenerState.proc === child) {
        listenerState.proc = null;
      }
      if (listenerState.connected) {
        listenerState.connected = false;
        cachedStatus = null;
        sendSseEvent('status', {
          ok: true,
          connected: false,
          mode: listenerState.mode,
          readerLabel: listenerState.label,
          timestamp: Date.now(),
        });
      }
      listenerState.restartTimer = setTimeout(() => {
        startBackgroundListener();
      }, 3500);
    });
  } catch {
    listenerState.proc = null;
  }
}

async function queryHardwareStatus() {
  const now = Date.now();
  if (cachedStatus && now - cachedStatusAt < 1500) {
    return cachedStatus;
  }
  const scriptPath = path.join(BRIDGE_DIR, 'status.ps1');
  const args = [
    '-NoProfile',
    '-ExecutionPolicy',
    'Bypass',
    '-STA',
    '-File',
    scriptPath,
    '-PortName',
    DEFAULT_COM_PORT,
    '-SdkDir',
    SDK_DEFAULT_DIR,
  ];
  if (listenerState.connected) {
    args.push('-SkipReader');
  }

  const res = await runPowerShell(getPowerShell32Exe(), args, 2600);
  const lectorConnected = listenerState.connected || Boolean(res?.lectorConnected);
  const lectorLabel = listenerState.connected
    ? listenerState.label
    : res?.lectorLabel || 'DigitalPersona U.are.U 4500';

  const availablePorts = Array.isArray(res?.availablePorts) ? res.availablePorts : [];
  const defaultPort = res?.port || DEFAULT_COM_PORT;

  const payload = {
    ok: true,
    version: VERSION,
    mode: listenerState.mode,
    fingerprintConnected: lectorConnected,
    defaultPort,
    comPorts: availablePorts.map((p) => ({ port: p, path: p, label: p })),
    biometricReaders: lectorConnected ? [lectorLabel] : [],
    hardware: {
      lector: {
        connected: lectorConnected,
        label: lectorLabel,
        status: lectorConnected ? 'connected' : 'disconnected',
      },
      torniquete: {
        connected: Boolean(res?.torniqueteConnected),
        port: defaultPort,
        baudRate: 9600,
        status: res?.torniqueteConnected ? 'connected' : 'disconnected',
      },
    },
    availablePorts,
  };
  cachedStatus = payload;
  cachedStatusAt = now;
  return payload;
}

function sendJson(res, statusCode, body) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Private-Network': 'true',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  });
  res.end(JSON.stringify(body));
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total <= 16 * 1024 * 1024) {
        chunks.push(chunk);
      }
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8').trim();
        resolve(text ? JSON.parse(text) : {});
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

let hardwareBusy = false;

ensureBridgeFilesAndStartup();
startBackgroundListener();

async function captureFingerprint(req, res, mode = 'enroll') {
  if (hardwareBusy) {
    sendJson(res, 409, { ok: false, error: 'El lector biométrico ya está ocupado en otra captura.' });
    return;
  }
  hardwareBusy = true;
  const abortController = new AbortController();
  const onClose = () => {
    if (!res.writableEnded) {
      abortController.abort();
    }
  };
  res.on('close', onClose);
  try {
    // Usar el listener continuo en segundo plano si está conectado (sin ventana modal)
    if (listenerState.connected && listenerState.proc) {
      setListenerMode(mode === 'sample' ? 'verify' : 'enroll');
      const scanRes = await waitForListenerScan({
        modeFilter: mode === 'sample' ? 'verify' : 'enroll',
        requireDone: mode !== 'sample',
        timeoutMs: 25000,
        signal: abortController.signal,
      });
      setListenerMode('verify');
      if (res.writableEnded) return;
      const tpl = mode === 'sample' ? scanRes?.sample : scanRes?.template;
      if (scanRes?.ok && tpl) {
        sendJson(res, 200, {
          ok: true,
          template: tpl,
          sample: scanRes.sample || tpl,
          huellaId: `FP-${Date.now().toString().slice(-6)}`,
          fpHash: scanRes.fpHash || '',
          format: mode === 'sample' ? 'DPFP_FEATURESET' : 'DPFP_TEMPLATE',
          message: 'Huella capturada correctamente.',
        });
      } else {
        sendJson(res, 400, {
          ok: false,
          timeout: Boolean(scanRes?.timeout),
          error: scanRes?.error || 'No se pudo capturar la huella.',
        });
      }
      return;
    }

    const scriptPath = path.join(BRIDGE_DIR, 'capture.ps1');
    const capRes = await runPowerShell(
      getPowerShell32Exe(),
      [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-STA',
        '-File',
        scriptPath,
        '-TimeoutSeconds',
        '18',
        '-SdkDir',
        SDK_DEFAULT_DIR,
        '-Mode',
        mode,
      ],
      20000,
      abortController.signal
    );
    if (res.writableEnded) return;
    if (capRes?.ok && capRes?.template) {
      sendJson(res, 200, {
        ok: true,
        templateBase64: capRes.template,
        template: capRes.template,
        sample: capRes.template,
        huellaId: `FP-${Date.now().toString().slice(-6)}`,
        fpHash: capRes.fpHash || '',
        format: capRes.format || (mode === 'sample' ? 'DPFP_FEATURESET' : 'DPFP_TEMPLATE'),
        message: capRes.message || 'Huella capturada correctamente.',
      });
    } else {
      sendJson(res, 400, {
        ok: false,
        timeout: Boolean(capRes?.timeout),
        error: capRes?.error || 'No se pudo capturar la huella.',
      });
    }
  } finally {
    res.removeListener('close', onClose);
    if (mode !== 'sample') setListenerMode('verify');
    hardwareBusy = false;
  }
}

const CAPTURE_ROUTE_ALIASES = new Set([
  '/fingerprint/capture',
  '/capture',
  '/capture-fingerprint',
  '/fingerprint',
  '/scan',
  '/read-fingerprint',
  '/api/fingerprint/capture',
  '/api/capture',
  '/api/capture-fingerprint',
  '/api/fingerprint',
  '/api/scan',
  '/api/read-fingerprint',
]);

const SAMPLE_ROUTE_ALIASES = new Set(['/capture-sample', '/api/capture-sample']);

const STATUS_ROUTE_ALIASES = new Set(['/status', '/api/status', '/health', '/api/health']);
const DEVICES_ROUTE_ALIASES = new Set(['/devices', '/api/devices']);
const OPEN_GATE_ROUTE_ALIASES = new Set([
  '/open-turnstile',
  '/turnstile/open',
  '/open-gate',
  '/api/open-turnstile',
  '/api/turnstile/open',
  '/api/open-gate',
]);
const VERIFY_ROUTE_ALIASES = new Set([
  '/fingerprint/identify',
  '/verify-fingerprint',
  '/fingerprint/verify',
  '/verify',
  '/api/fingerprint/identify',
  '/api/verify-fingerprint',
  '/api/fingerprint/verify',
  '/api/verify',
]);

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Private-Network': 'true',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    });
    res.end();
    return;
  }

  const reqUrl = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  const route = (reqUrl.pathname || '/').replace(/\/+$/, '').toLowerCase() || '/';

  if (req.method === 'GET' && STATUS_ROUTE_ALIASES.has(route)) {
    const statusData = await queryHardwareStatus();
    sendJson(res, 200, statusData);
    return;
  }

  if (req.method === 'GET' && DEVICES_ROUTE_ALIASES.has(route)) {
    const statusData = await queryHardwareStatus();
    sendJson(res, 200, {
      ok: true,
      fingerprintConnected: statusData.fingerprintConnected,
      defaultPort: statusData.defaultPort,
      comPorts: statusData.comPorts,
      availablePorts: statusData.availablePorts,
      printers: [],
      biometricReaders: statusData.biometricReaders,
    });
    return;
  }

  if (req.method === 'GET' && route === '/events') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Private-Network': 'true',
    });
    sseClients.add(res);
    res.write(
      `event: status\ndata: ${JSON.stringify({
        ok: true,
        connected: listenerState.connected,
        mode: listenerState.mode,
        readerLabel: listenerState.label,
        timestamp: Date.now(),
      })}\n\n`
    );
    const keepAlive = setInterval(() => {
      if (!res.writableEnded) {
        res.write(': keepalive\n\n');
      }
    }, 15000);
    req.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
    });
    return;
  }

  if (req.method === 'GET' && route === '/next-scan') {
    const modeFilter = reqUrl.searchParams.get('mode') || '';
    const timeoutMs = Math.min(60000, Math.max(1000, Number(reqUrl.searchParams.get('timeoutMs')) || 25000));
    const abortController = new AbortController();
    const onClose = () => {
      if (!res.writableEnded) abortController.abort();
    };
    res.on('close', onClose);
    try {
      const scanRes = await waitForListenerScan({
        modeFilter,
        requireDone: false,
        timeoutMs,
        signal: abortController.signal,
      });
      if (res.writableEnded || scanRes?.aborted) return;
      sendJson(res, 200, scanRes);
    } finally {
      res.removeListener('close', onClose);
    }
    return;
  }

  if (req.method === 'POST' && route === '/listener-mode') {
    const body = await readJsonBody(req);
    const nextMode = body.mode === 'enroll' ? 'enroll' : 'verify';
    setListenerMode(nextMode);
    sendJson(res, 200, { ok: true, mode: listenerState.mode });
    return;
  }

  if (req.method === 'POST' && OPEN_GATE_ROUTE_ALIASES.has(route)) {
    const body = await readJsonBody(req);
    const targetPort = typeof body.port === 'string' && body.port.trim() ? body.port.trim() : DEFAULT_COM_PORT;
    const gateRes = await triggerGatePulse(targetPort, {
      baudRate: body.baudRate,
      command: body.command,
      pulseMs: body.pulseMs,
    });
    sendJson(res, gateRes?.ok ? 200 : 500, {
      ok: Boolean(gateRes?.ok),
      opened: Boolean(gateRes?.opened ?? gateRes?.ok),
      port: targetPort,
      hardware: {
        torniquete: {
          port: targetPort,
          opened: Boolean(gateRes?.opened ?? gateRes?.ok),
        },
      },
      message: gateRes?.message || gateRes?.error || '',
      error: gateRes?.ok ? undefined : gateRes?.error,
    });
    return;
  }

  if ((req.method === 'POST' || req.method === 'GET') && CAPTURE_ROUTE_ALIASES.has(route)) {
    await captureFingerprint(req, res, 'enroll');
    return;
  }

  if ((req.method === 'POST' || req.method === 'GET') && SAMPLE_ROUTE_ALIASES.has(route)) {
    await captureFingerprint(req, res, 'sample');
    return;
  }

  if (req.method === 'POST' && VERIFY_ROUTE_ALIASES.has(route)) {
    const body = await readJsonBody(req);
    const templates = Array.isArray(body.templates)
      ? body.templates
      : Array.isArray(body.members)
      ? body.members
      : [];
    const openGate = body.openGate !== false;
    const targetPort =
      typeof body.port === 'string' && body.port.trim() ? body.port.trim() : DEFAULT_COM_PORT;
    let incomingSample =
      typeof body.sample === 'string' && body.sample.trim()
        ? body.sample.trim()
        : typeof body.templateBase64 === 'string' && body.templateBase64.trim()
        ? body.templateBase64.trim()
        : typeof body.probeBase64 === 'string' && body.probeBase64.trim()
        ? body.probeBase64.trim()
        : '';

    const abortController = new AbortController();
    const onClose = () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    };
    res.on('close', onClose);

    // Si no viene sample y el listener continuo está conectado, esperar el siguiente toque del lector
    if (!incomingSample && listenerState.connected && listenerState.proc) {
      setListenerMode('verify');
      const scanRes = await waitForListenerScan({
        modeFilter: 'verify',
        requireDone: false,
        timeoutMs: 18000,
        signal: abortController.signal,
      });
      if (res.writableEnded || scanRes?.aborted) {
        res.removeListener('close', onClose);
        return;
      }
      if (!scanRes?.ok || !scanRes?.sample) {
        res.removeListener('close', onClose);
        sendJson(res, 400, {
          ok: false,
          verified: false,
          matched: false,
          timeout: Boolean(scanRes?.timeout),
          code: scanRes?.code || 'CAPTURE_TIMEOUT',
          error: scanRes?.error || 'Tiempo de espera agotado esperando huella.',
        });
        return;
      }
      incomingSample = scanRes.sample;
    }

    if (!incomingSample && hardwareBusy) {
      res.removeListener('close', onClose);
      sendJson(res, 409, {
        ok: false,
        verified: false,
        error: 'El lector biométrico está ocupado en este momento.',
      });
      return;
    }

    const usedLock = !incomingSample;
    if (usedLock) hardwareBusy = true;
    const tempFile = path.join(
      os.tmpdir(),
      `jso-verify-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.json`
    );

    try {
      fs.writeFileSync(
        tempFile,
        JSON.stringify({
          templates,
          ...(incomingSample ? { sample: incomingSample } : {}),
        }),
        'utf8'
      );
      const scriptPath = path.join(BRIDGE_DIR, 'verify.ps1');
      const verRes = await runPowerShell(
        getPowerShell32Exe(),
        [
          '-NoProfile',
          '-ExecutionPolicy',
          'Bypass',
          '-STA',
          '-File',
          scriptPath,
          '-InputFile',
          tempFile,
          '-TimeoutSeconds',
          '15',
          '-SdkDir',
          SDK_DEFAULT_DIR,
        ],
        18000,
        abortController.signal
      );

      if (res.writableEnded || verRes?.aborted) return;

      let gateOpened = false;
      if (verRes?.ok && verRes?.verified === true && openGate) {
        const pulse = await triggerGatePulse(targetPort);
        gateOpened = Boolean(pulse?.ok);
      }

      const resolvedTpl = incomingSample || verRes?.templateBase64 || verRes?.template || verRes?.sample || '';
      sendJson(res, verRes?.ok ? 200 : 400, {
        ok: Boolean(verRes?.ok),
        verified: Boolean(verRes?.verified),
        matched: Boolean(verRes?.matched ?? verRes?.verified),
        allowed: verRes?.allowed !== false,
        timeout: Boolean(verRes?.timeout || verRes?.code === 'CAPTURE_TIMEOUT'),
        code: verRes?.code || '',
        matchedId: verRes?.matchedId || verRes?.memberId || '',
        memberId: verRes?.memberId || verRes?.matchedId || '',
        huellaId: verRes?.huellaId || '',
        matchedIndex: typeof verRes?.matchedIndex === 'number' ? verRes.matchedIndex : -1,
        fpHash: verRes?.fpHash || '',
        templateBase64: resolvedTpl,
        template: resolvedTpl,
        sample: resolvedTpl,
        gateOpened,
        error: verRes?.ok ? undefined : verRes?.error,
      });
    } finally {
      res.removeListener('close', onClose);
      if (usedLock) hardwareBusy = false;
      try {
        if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
      } catch {
        // ignore cleanup error
      }
    }
    return;
  }

  sendJson(res, 404, { ok: false, error: `Ruta no encontrada: ${route}` });
});

const net = require('net');

server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE') {
    console.warn(`[JSO-Hardware-Bridge] El puerto ${PORT} ya está en uso (otra instancia activa).`);
    return;
  }
  console.error('[JSO-Hardware-Bridge] Error de servidor:', err?.message || err);
});

const probeSocket = net.createConnection({ port: PORT, host: '127.0.0.1' });
probeSocket.setTimeout(400);
probeSocket.on('connect', () => {
  probeSocket.destroy();
  console.log(`[JSO-Hardware-Bridge] Puerto ${PORT} ya activo en otra instancia. Omitiendo arranque duplicado.`);
});
probeSocket.on('timeout', () => {
  probeSocket.destroy();
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`[JSO-Hardware-Bridge v${VERSION}] Escuchando en http://localhost:${PORT}`);
    console.log(`[JSO-Hardware-Bridge] Scripts en ${BRIDGE_DIR} | Torniquete ${DEFAULT_COM_PORT} @ 9600`);
  });
});
probeSocket.on('error', () => {
  probeSocket.destroy();
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`[JSO-Hardware-Bridge v${VERSION}] Escuchando en http://localhost:${PORT}`);
    console.log(`[JSO-Hardware-Bridge] Scripts en ${BRIDGE_DIR} | Torniquete ${DEFAULT_COM_PORT} @ 9600`);
  });
});

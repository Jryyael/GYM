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
  [string]$SdkDir = "C:\gym 2.0\gym hdeleon 2.0"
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
  public class CaptureForm : Form, DPFP.Capture.EventHandler {
    private Label lblTitle;
    private Label lblStatus;
    private ProgressBar progressBar;
    private Button btnCancel;
    private System.Windows.Forms.Timer timeoutTimer;
    private Capture capturer;
    private Enrollment enroller;
    private bool finished = false;

    public bool Ok { get; private set; }
    public string TemplateBase64 { get; private set; }
    public string FpHash { get; private set; }
    public string ErrorMessage { get; private set; }

    public CaptureForm(int timeoutSeconds) {
      this.Text = "JSO - Captura Biometrica";
      this.FormBorderStyle = FormBorderStyle.FixedDialog;
      this.MaximizeBox = false;
      this.MinimizeBox = false;
      this.StartPosition = FormStartPosition.CenterScreen;
      this.TopMost = true;
      this.ClientSize = new Size(420, 175);
      this.BackColor = Color.White;

      lblTitle = new Label();
      lblTitle.Text = "DigitalPersona U.are.U 4500";
      lblTitle.Font = new Font("Segoe UI", 11, FontStyle.Bold);
      lblTitle.Location = new Point(20, 16);
      lblTitle.AutoSize = true;
      this.Controls.Add(lblTitle);

      lblStatus = new Label();
      lblStatus.Text = "Coloca tu dedo en el lector (4 toques)...";
      lblStatus.Font = new Font("Segoe UI", 9.5f, FontStyle.Regular);
      lblStatus.Location = new Point(20, 48);
      lblStatus.Size = new Size(380, 32);
      this.Controls.Add(lblStatus);

      progressBar = new ProgressBar();
      progressBar.Minimum = 0;
      progressBar.Maximum = 4;
      progressBar.Value = 0;
      progressBar.Location = new Point(20, 88);
      progressBar.Size = new Size(380, 22);
      this.Controls.Add(progressBar);

      btnCancel = new Button();
      btnCancel.Text = "Cancelar";
      btnCancel.Location = new Point(310, 126);
      btnCancel.Size = new Size(90, 32);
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
        enroller = new Enrollment();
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
        try { this.BeginInvoke((Action)(() => this.Close())); } catch {}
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

    public void OnComplete(object CaptureObj, string ReaderSerialNumber, Sample Sample) {
      if (finished || Sample == null) return;
      try {
        var extractor = new FeatureExtraction();
        CaptureFeedback fb = CaptureFeedback.None;
        var fs = new FeatureSet();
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
          using (var sha = SHA256.Create()) {
            byte[] h = sha.ComputeHash(bytes);
            var sb = new StringBuilder();
            for (int i = 0; i < h.Length; i++) sb.Append(h[i].ToString("x2"));
            FpHash = sb.ToString();
          }
          SetUi("Huella capturada correctamente.", 4);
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

$form = New-Object JsoHardwareBridgeUi.CaptureForm($TimeoutSeconds)
[void][System.Windows.Forms.Application]::Run($form)

if ($form.Ok -and -not [string]::IsNullOrEmpty($form.TemplateBase64)) {
  Emit-Json @{
    ok = $true
    template = $form.TemplateBase64
    fpHash = $form.FpHash
    format = "DPFP_TEMPLATE"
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

  public class VerifyForm : Form, DPFP.Capture.EventHandler {
    private Label lblTitle;
    private Label lblStatus;
    private Button btnCancel;
    private System.Windows.Forms.Timer timeoutTimer;
    private Capture capturer;
    private List<VerifyCandidate> candidates = new List<VerifyCandidate>();
    private bool finished = false;

    public bool Ok { get; private set; }
    public bool Verified { get; private set; }
    public bool Matched { get; private set; }
    public bool Allowed { get; private set; }
    public string MatchedId { get; private set; }
    public string HuellaId { get; private set; }
    public int MatchedIndex { get; private set; }
    public string FpHash { get; private set; }
    public string ErrorMessage { get; private set; }

    public VerifyForm(string inputFile, int timeoutSeconds) {
      MatchedIndex = -1;
      Allowed = true;
      LoadCandidates(inputFile);

      this.Text = "JSO - Verificacion de Acceso";
      this.FormBorderStyle = FormBorderStyle.FixedDialog;
      this.MaximizeBox = false;
      this.MinimizeBox = false;
      this.StartPosition = FormStartPosition.CenterScreen;
      this.TopMost = true;
      this.ClientSize = new Size(400, 145);
      this.BackColor = Color.White;

      lblTitle = new Label();
      lblTitle.Text = "Validar Huella (U.are.U 4500)";
      lblTitle.Font = new Font("Segoe UI", 11, FontStyle.Bold);
      lblTitle.Location = new Point(20, 16);
      lblTitle.AutoSize = true;
      this.Controls.Add(lblTitle);

      lblStatus = new Label();
      lblStatus.Text = "Coloca el dedo en el sensor para validar acceso...";
      lblStatus.Font = new Font("Segoe UI", 9.5f, FontStyle.Regular);
      lblStatus.Location = new Point(20, 48);
      lblStatus.Size = new Size(360, 34);
      this.Controls.Add(lblStatus);

      btnCancel = new Button();
      btnCancel.Text = "Cancelar";
      btnCancel.Location = new Point(290, 94);
      btnCancel.Size = new Size(90, 32);
      btnCancel.Click += (s, e) => {
        ErrorMessage = "Verificacion cancelada.";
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

    private void LoadCandidates(string inputFile) {
      string raw = File.ReadAllText(inputFile, Encoding.UTF8);
      var js = new JavaScriptSerializer { MaxJsonLength = 32 * 1024 * 1024 };
      var root = js.Deserialize<Dictionary<string, object>>(raw);
      var arr = root.ContainsKey("templates") ? (root["templates"] as ArrayList) : null;
      if (arr == null) return;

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
            candidates.Add(new VerifyCandidate {
              Id = !string.IsNullOrEmpty(mid) ? mid : cid,
              MemberId = mid,
              HuellaId = hid,
              Allowed = isAllowed,
              Tpl = new Template(ms)
            });
          }
        } catch {}
      }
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
        try { this.BeginInvoke((Action)(() => this.Close())); } catch {}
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

$form = New-Object JsoHardwareBridgeUi.VerifyForm($InputFile, $TimeoutSeconds)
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
  error = $(if ($form.ErrorMessage) { $form.ErrorMessage } else { "Error al verificar huella." })
}
exit 1
`;

const OPEN_GATE_PS1 = String.raw`param(
  [string]$PortName = "COM5",
  [int]$BaudRate = 9600
)

$ErrorActionPreference = 'Stop'

function Emit-Json($obj) {
  $obj | ConvertTo-Json -Compress
}

try {
  $port = New-Object System.IO.Ports.SerialPort
  $port.PortName = $PortName
  $port.BaudRate = $BaudRate
  $port.DtrEnable = $false
  $port.RtsEnable = $false
  $port.ReadTimeout = 1000
  $port.WriteTimeout = 1000
  $port.Open()
  Start-Sleep -Seconds 2
  $port.WriteLine('@')
  Start-Sleep -Milliseconds 150
  $port.Close()
  $port.Dispose()

  Emit-Json @{
    ok = $true
    opened = $true
    port = $PortName
    message = "Pulso '@' enviado correctamente a $PortName ($BaudRate baudios)."
  }
  exit 0
} catch {
  try { if ($port -and $port.IsOpen) { $port.Close() } } catch {}
  try { if ($port) { $port.Dispose() } } catch {}
  Emit-Json @{
    ok = $false
    opened = $false
    port = $PortName
    error = ("No se pudo abrir " + $PortName + ": " + $_.Exception.Message)
  }
  exit 1
}
`;

const STATUS_PS1 = String.raw`param(
  [string]$PortName = "COM5",
  [string]$SdkDir = "C:\gym 2.0\gym hdeleon 2.0"
)

$ErrorActionPreference = 'SilentlyContinue'

$ports = @([System.IO.Ports.SerialPort]::GetPortNames())
$gateConnected = $ports -contains $PortName

$readerConnected = $false
$readerLabel = "U.are.U 4500"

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

if (-not $readerConnected) {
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

function ensureBridgeFilesAndStartup() {
  try {
    if (!fs.existsSync(BRIDGE_DIR)) {
      fs.mkdirSync(BRIDGE_DIR, { recursive: true });
    }
    fs.writeFileSync(path.join(BRIDGE_DIR, 'capture.ps1'), CAPTURE_PS1, 'utf8');
    fs.writeFileSync(path.join(BRIDGE_DIR, 'verify.ps1'), VERIFY_PS1, 'utf8');
    fs.writeFileSync(path.join(BRIDGE_DIR, 'open-gate.ps1'), OPEN_GATE_PS1, 'utf8');
    fs.writeFileSync(path.join(BRIDGE_DIR, 'status.ps1'), STATUS_PS1, 'utf8');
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

function runPowerShell(psExe, args, timeoutMs = 25000) {
  return new Promise((resolve) => {
    const child = spawn(psExe, args, {
      windowsHide: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        child.kill();
      } catch {
        // ignore
      }
      resolve({ ok: false, error: 'Tiempo de espera agotado en PowerShell.', stdout, stderr });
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
      resolve({ ok: false, error: err.message, stdout, stderr });
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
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

async function triggerSerialGatePulse(portName = DEFAULT_COM_PORT) {
  const scriptPath = path.join(BRIDGE_DIR, 'open-gate.ps1');
  return runPowerShell(
    getPowerShell32Exe(),
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, '-PortName', portName],
    10000
  );
}

let cachedStatus = null;
let cachedStatusAt = 0;

async function queryHardwareStatus() {
  const now = Date.now();
  if (cachedStatus && now - cachedStatusAt < 1500) {
    return cachedStatus;
  }
  const scriptPath = path.join(BRIDGE_DIR, 'status.ps1');
  const res = await runPowerShell(
    getPowerShell32Exe(),
    [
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
    ],
    2600
  );

  const payload = {
    ok: true,
    version: VERSION,
    hardware: {
      lector: {
        connected: Boolean(res?.lectorConnected),
        label: res?.lectorLabel || 'DigitalPersona U.are.U 4500',
        status: res?.lectorConnected ? 'connected' : 'disconnected',
      },
      torniquete: {
        connected: Boolean(res?.torniqueteConnected),
        port: res?.port || DEFAULT_COM_PORT,
        baudRate: 9600,
        status: res?.torniqueteConnected ? 'connected' : 'disconnected',
      },
    },
    availablePorts: Array.isArray(res?.availablePorts) ? res.availablePorts : [],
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

async function captureFingerprint(req, res) {
  if (hardwareBusy) {
    sendJson(res, 409, { ok: false, error: 'El lector biométrico ya está ocupado en otra captura.' });
    return;
  }
  hardwareBusy = true;
  try {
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
      ],
      20000
    );
    if (capRes?.ok && capRes?.template) {
      sendJson(res, 200, {
        ok: true,
        template: capRes.template,
        huellaId: `FP-${Date.now().toString().slice(-6)}`,
        fpHash: capRes.fpHash || '',
        format: capRes.format || 'DPFP_TEMPLATE',
        message: capRes.message || 'Huella capturada correctamente.',
      });
    } else {
      sendJson(res, 400, {
        ok: false,
        error: capRes?.error || 'No se pudo capturar la huella.',
      });
    }
  } finally {
    hardwareBusy = false;
  }
}

const CAPTURE_ROUTE_ALIASES = new Set([
  '/capture-fingerprint',
  '/fingerprint',
  '/scan',
  '/read-fingerprint',
  '/api/capture-fingerprint',
  '/api/fingerprint',
  '/api/scan',
  '/api/read-fingerprint',
]);

const STATUS_ROUTE_ALIASES = new Set(['/status', '/api/status', '/health']);
const OPEN_GATE_ROUTE_ALIASES = new Set(['/open-gate', '/api/open-gate']);
const VERIFY_ROUTE_ALIASES = new Set([
  '/verify-fingerprint',
  '/verify',
  '/api/verify-fingerprint',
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

  if (req.method === 'POST' && OPEN_GATE_ROUTE_ALIASES.has(route)) {
    const body = await readJsonBody(req);
    const targetPort = typeof body.port === 'string' && body.port.trim() ? body.port.trim() : DEFAULT_COM_PORT;
    const gateRes = await triggerSerialGatePulse(targetPort);
    sendJson(res, gateRes?.ok ? 200 : 500, {
      ok: Boolean(gateRes?.ok),
      opened: Boolean(gateRes?.opened ?? gateRes?.ok),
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
    await captureFingerprint(req, res);
    return;
  }

  if (req.method === 'POST' && VERIFY_ROUTE_ALIASES.has(route)) {
    if (hardwareBusy) {
      sendJson(res, 409, {
        ok: false,
        verified: false,
        error: 'El lector biométrico está ocupado en este momento.',
      });
      return;
    }
    hardwareBusy = true;
    const tempFile = path.join(
      os.tmpdir(),
      `jso-verify-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.json`
    );
    try {
      const body = await readJsonBody(req);
      const templates = Array.isArray(body.templates) ? body.templates : [];
      const openGate = body.openGate !== false;
      const targetPort =
        typeof body.port === 'string' && body.port.trim() ? body.port.trim() : DEFAULT_COM_PORT;

      fs.writeFileSync(tempFile, JSON.stringify({ templates }), 'utf8');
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
          '18',
          '-SdkDir',
          SDK_DEFAULT_DIR,
        ],
        20000
      );

      let gateOpened = false;
      if (verRes?.ok && verRes?.verified === true && openGate) {
        const pulse = await triggerSerialGatePulse(targetPort);
        gateOpened = Boolean(pulse?.ok);
      }

      sendJson(res, verRes?.ok ? 200 : 400, {
        ok: Boolean(verRes?.ok),
        verified: Boolean(verRes?.verified),
        matched: Boolean(verRes?.matched ?? verRes?.verified),
        allowed: verRes?.allowed !== false,
        matchedId: verRes?.matchedId || verRes?.memberId || '',
        memberId: verRes?.memberId || verRes?.matchedId || '',
        huellaId: verRes?.huellaId || '',
        matchedIndex: typeof verRes?.matchedIndex === 'number' ? verRes.matchedIndex : -1,
        fpHash: verRes?.fpHash || '',
        gateOpened,
        error: verRes?.ok ? undefined : verRes?.error,
      });
    } finally {
      hardwareBusy = false;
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

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[JSO-Hardware-Bridge v${VERSION}] Escuchando en http://localhost:${PORT}`);
  console.log(`[JSO-Hardware-Bridge] Scripts en ${BRIDGE_DIR} | Torniquete ${DEFAULT_COM_PORT} @ 9600`);
});

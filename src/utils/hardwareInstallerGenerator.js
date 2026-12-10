import JSZip from 'jszip';

export const HARDWARE_INSTALLER_FILENAME = 'JSO-Hardware-Setup.zip';

/**
 * Construye los archivos del Instalador Todo-en-Uno para Windows usando JSZip
 * inyectando la configuración actual del gimnasio.
 */
export function buildHardwareInstallerFiles(gymConfig = {}) {
  const hw = gymConfig?.hardwareConfig || {};
  const accessHw = hw.accessHardware || {};
  const printerHw = hw.printer || {};
  const fingerprintHw = hw.fingerprint || {};

  const seededConfig = {
    gymId: gymConfig?.gym_id || 'default',
    gymName: gymConfig?.nombreGym || 'J$O Gimnasio',
    turnstilePort: accessHw.portOrEndpoint || gymConfig?.turnstileUsb?.puerto || 'COM5',
    baudRate: Number(accessHw.baudRate || gymConfig?.turnstileUsb?.baudRate) || 9600,
    serialCommand: String(accessHw.serialCommand || gymConfig?.turnstileUsb?.comandoSerial || 'OPEN').trim() || 'OPEN',
    pulseMs: Number(accessHw.pulseMs) || 600,
    paperWidth: printerHw.paperWidth === '80mm' ? '80mm' : '58mm',
    defaultPrinter: printerHw.usbDeviceLabel || '',
    readerBrand: fingerprintHw.readerBrand || 'DigitalPersona U.are.U 4500',
  };

  const installBat = [
    '@echo off',
    'chcp 65001 >nul',
    'title J$O Hardware Setup - Instalador Todo-en-Uno',
    '',
    'net session >nul 2>&1',
    'if %errorlevel% neq 0 (',
    '  echo [J$O] Solicitando permisos de Administrador ^(UAC^)...',
    '  powershell -NoProfile -Command "Start-Process -FilePath \'%~f0\' -Verb RunAs"',
    '  exit /b',
    ')',
    '',
    'cd /d "%~dp0"',
    'echo ============================================================',
    'echo   J$O / GymFlow OS - Instalador Todo-en-Uno de Hardware',
    'echo ============================================================',
    'echo.',
    'powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup.ps1"',
    'if %errorlevel% neq 0 (',
    '  echo.',
    '  echo [ERROR] La instalacion encontro un problema. Revisa los detalles arriba.',
    '  pause',
    '  exit /b 1',
    ')',
    'echo.',
    'echo Presiona cualquier tecla para cerrar esta ventana...',
    'pause >nul',
    '',
  ].join('\r\n');

  const packageJson = JSON.stringify(
    {
      name: 'jso-hardware-bridge',
      version: '2.0.0',
      private: true,
      description: 'Puente Universal J$O / GymFlow OS (127.0.0.1:5000)',
      main: 'bridge.js',
      scripts: {
        start: 'node bridge.js',
      },
      dependencies: {
        cors: '^2.8.5',
        express: '^4.21.2',
        serialport: '^12.0.0',
        ws: '^8.18.0',
      },
    },
    null,
    2
  );

  const initialConfigJson = JSON.stringify(seededConfig, null, 2);

  const dpfpHelperPs1 = String.raw`param(
  [ValidateSet('capture', 'verify', 'status')]
  [string]$Mode = 'capture',
  [ValidateSet('Verification', 'Enrollment')]
  [string]$Purpose = 'Verification',
  [string]$InputFile = '',
  [string]$SdkDir = '',
  [int]$TimeoutSeconds = 15
)

$ErrorActionPreference = 'Stop'

function Emit-Json($obj) {
  [Console]::Out.WriteLine(($obj | ConvertTo-Json -Compress -Depth 6))
  [Console]::Out.Flush()
}

$requiredDlls = @('DPFPDevNET.dll', 'DPFPEngNET.dll', 'DPFPVerNET.dll', 'DPFPShrNET.dll')
$candidateDirs = @(
  $SdkDir,
  $env:DPFP_SDK_DIR,
  $PSScriptRoot,
  'C:\JSO-Hardware',
  'C:\Program Files (x86)\DigitalPersona\Bin',
  'C:\Program Files\DigitalPersona\Bin',
  'C:\Program Files (x86)\DigitalPersona\One Touch SDK\.NET\Bin',
  'C:\Program Files\DigitalPersona\One Touch SDK\.NET\Bin',
  'C:\gym 2.0\gym hdeleon 2.0'
) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -Unique

$resolvedSdkDir = ''
$dllMap = @{}
foreach ($dir in $candidateDirs) {
  $foundHere = @{}
  foreach ($dllName in $requiredDlls) {
    $full = Join-Path $dir $dllName
    if (Test-Path $full) { $foundHere[$dllName] = $full }
  }
  if ($foundHere.Count -eq $requiredDlls.Count) {
    $resolvedSdkDir = $dir
    $dllMap = $foundHere
    break
  }
}

if ($dllMap.Count -lt $requiredDlls.Count) {
  foreach ($dir in $candidateDirs) {
    foreach ($dllName in $requiredDlls) {
      if (-not $dllMap.ContainsKey($dllName)) {
        $full = Join-Path $dir $dllName
        if (Test-Path $full) {
          $dllMap[$dllName] = $full
          if (-not $resolvedSdkDir) { $resolvedSdkDir = $dir }
        }
      }
    }
  }
}

$loadedDllPaths = @()
if ($dllMap.Count -eq $requiredDlls.Count) {
  try {
    foreach ($dllName in @('DPFPShrNET.dll', 'DPFPDevNET.dll', 'DPFPEngNET.dll', 'DPFPVerNET.dll')) {
      $p = $dllMap[$dllName]
      Add-Type -Path $p
      $loadedDllPaths += $p
    }
  } catch {
    Emit-Json @{
      ok = $false
      sdkLoaded = $false
      fingerprintConnected = $false
      sdkPath = $resolvedSdkDir
      sdkDlls = $loadedDllPaths
      error = ('Error cargando SDK DigitalPersona: ' + $_.Exception.Message)
    }
    exit 0
  }
} else {
  try {
    Add-Type -AssemblyName 'DPFPShrNET'
    Add-Type -AssemblyName 'DPFPDevNET'
    Add-Type -AssemblyName 'DPFPEngNET'
    Add-Type -AssemblyName 'DPFPVerNET'
    $loadedDllPaths = @(
      [DPFP.Sample].Assembly.Location,
      [DPFP.Capture.Capture].Assembly.Location,
      [DPFP.Processing.FeatureExtraction].Assembly.Location,
      [DPFP.Verification.Verification].Assembly.Location
    )
    if ($loadedDllPaths[0]) { $resolvedSdkDir = Split-Path -Parent $loadedDllPaths[0] }
  } catch {
    Emit-Json @{
      ok = $false
      sdkLoaded = $false
      fingerprintConnected = $false
      sdkPath = ''
      sdkDlls = @()
      error = 'No se encontraron DPFPDevNET.dll, DPFPEngNET.dll, DPFPVerNET.dll y DPFPShrNET.dll.'
    }
    exit 0
  }
}

if ($Mode -eq 'status') {
  try {
    $readers = New-Object DPFP.Capture.ReadersCollection
    $connected = ($readers.Count -gt 0)
    $readerLabel = 'DigitalPersona U.are.U 4500'
    foreach ($rd in $readers.Values) {
      if ($rd.ProductName) { $readerLabel = [string]$rd.ProductName; break }
    }
    Emit-Json @{
      ok = $true
      sdkLoaded = $true
      sdkPath = $resolvedSdkDir
      sdkDlls = $loadedDllPaths
      fingerprintConnected = [bool]$connected
      readerCount = $readers.Count
      readerLabel = $readerLabel
      error = ''
    }
  } catch {
    Emit-Json @{
      ok = $false
      sdkLoaded = $true
      sdkPath = $resolvedSdkDir
      sdkDlls = $loadedDllPaths
      fingerprintConnected = $false
      error = $_.Exception.Message
    }
  }
  exit 0
}

$csharpSource = @'
using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using DPFP;
using DPFP.Capture;
using DPFP.Processing;
using DPFP.Verification;

public class JsoDpfpHelper : DPFP.Capture.EventHandler {
  private readonly AutoResetEvent waitEvt = new AutoResetEvent(false);
  private string capturedBase64 = "";
  private string capturedHash = "";
  private string captureError = "";
  private DataPurpose capturePurpose = DataPurpose.Verification;

  public void OnComplete(object CaptureObj, string ReaderSerialNumber, Sample Sample) {
    try {
      var fx = new FeatureExtraction();
      var feedback = CaptureFeedback.None;
      var fs = new FeatureSet();
      fx.CreateFeatureSet(Sample, capturePurpose, ref feedback, ref fs);
      if (feedback == CaptureFeedback.None ||
          feedback == CaptureFeedback.NoFinger ||
          feedback == CaptureFeedback.TooLight ||
          feedback == CaptureFeedback.TooDark) {
        captureError = "Lectura muy tenue o sin dedo. Coloca el dedo en el lector U.are.U 4500.";
        waitEvt.Set();
        return;
      }
      byte[] raw = fs != null ? fs.Bytes : null;
      if (raw == null || raw.Length == 0) {
        captureError = "No se pudieron extraer características de la huella.";
        waitEvt.Set();
        return;
      }
      capturedBase64 = Convert.ToBase64String(raw);
      using (var sha = SHA256.Create()) {
        byte[] hashBytes = sha.ComputeHash(raw);
        var sb = new StringBuilder();
        foreach (byte b in hashBytes) sb.Append(b.ToString("x2"));
        capturedHash = sb.ToString();
      }
    } catch (Exception ex) {
      captureError = ex.Message;
    }
    waitEvt.Set();
  }

  public void OnFingerGone(object C, string R) {}
  public void OnFingerTouch(object C, string R) {}
  public void OnReaderConnect(object C, string R) {}
  public void OnReaderDisconnect(object C, string R) {}
  public void OnSampleQuality(object C, string R, CaptureFeedback F) {}

  public Dictionary<string, object> CaptureSample(int timeoutSeconds, string purposeName) {
    capturePurpose = string.Equals(purposeName, "Enrollment", StringComparison.OrdinalIgnoreCase)
      ? DataPurpose.Enrollment
      : DataPurpose.Verification;
    capturedBase64 = "";
    capturedHash = "";
    captureError = "";

    var readers = new ReadersCollection();
    if (readers.Count <= 0) {
      return new Dictionary<string, object> {
        { "ok", false },
        { "fingerprintConnected", false },
        { "error", "Lector DigitalPersona U.are.U 4500 desconectado." }
      };
    }

    Capture cap = null;
    try {
      cap = new Capture();
      cap.EventHandler = this;
      cap.StartCapture();
      bool signaled = waitEvt.WaitOne(Math.Max(3, timeoutSeconds) * 1000);
      if (!signaled) {
        return new Dictionary<string, object> {
          { "ok", false },
          { "timeout", true },
          { "fingerprintConnected", true },
          { "error", "Tiempo de espera agotado: no se coloco el dedo en el U.are.U 4500." }
        };
      }
      if (!string.IsNullOrEmpty(captureError) || string.IsNullOrEmpty(capturedBase64)) {
        return new Dictionary<string, object> {
          { "ok", false },
          { "fingerprintConnected", true },
          { "error", string.IsNullOrEmpty(captureError) ? "No se pudo extraer caracteristicas de la huella." : captureError }
        };
      }
      string fpId = "FP-" + (capturedHash.Length >= 12 ? capturedHash.Substring(0, 12).ToUpperInvariant() : DateTimeOffset.UtcNow.ToUnixTimeMilliseconds().ToString());
      return new Dictionary<string, object> {
        { "ok", true },
        { "fingerprintConnected", true },
        { "templateBase64", capturedBase64 },
        { "template", capturedBase64 },
        { "sample", capturedBase64 },
        { "fpHash", capturedHash },
        { "huellaId", fpId },
        { "format", "DPFP_FEATURESET" }
      };
    } finally {
      try { if (cap != null) cap.StopCapture(); } catch {}
      try { if (cap != null) cap.Dispose(); } catch {}
    }
  }

  public Dictionary<string, object> VerifyFeatureSet(string sampleBase64, object[] candidates) {
    byte[] fsBytes = Convert.FromBase64String(sampleBase64);
    FeatureSet fs;
    using (var ms = new MemoryStream(fsBytes)) {
      fs = new FeatureSet(ms);
    }
    string fpHash;
    using (var sha = SHA256.Create()) {
      byte[] hashBytes = sha.ComputeHash(fs.Bytes);
      var sb = new StringBuilder();
      foreach (byte b in hashBytes) sb.Append(b.ToString("x2"));
      fpHash = sb.ToString();
    }
    string fpId = "FP-" + (fpHash.Length >= 12 ? fpHash.Substring(0, 12).ToUpperInvariant() : DateTimeOffset.UtcNow.ToUnixTimeMilliseconds().ToString());

    var verifier = new Verification();
    verifier.FARRequested = 214748; // PROBABILITY_ONE / 10000 (~0.01% FAR)
    var result = new Verification.Result();

    if (candidates != null) {
      for (int i = 0; i < candidates.Length; i++) {
        var obj = candidates[i] as IDictionary;
        if (obj == null) continue;
        string tplB64 = "";
        if (obj.Contains("fingerprint_template") && obj["fingerprint_template"] != null) tplB64 = Convert.ToString(obj["fingerprint_template"]).Trim();
        if (string.IsNullOrEmpty(tplB64) && obj.Contains("templateBase64") && obj["templateBase64"] != null) tplB64 = Convert.ToString(obj["templateBase64"]).Trim();
        if (string.IsNullOrEmpty(tplB64) && obj.Contains("template") && obj["template"] != null) tplB64 = Convert.ToString(obj["template"]).Trim();
        if (string.IsNullOrEmpty(tplB64) && obj.Contains("huellaTemplate") && obj["huellaTemplate"] != null) tplB64 = Convert.ToString(obj["huellaTemplate"]).Trim();
        if (string.IsNullOrEmpty(tplB64)) continue;

        bool matchedHere = false;
        try {
          using (var tms = new MemoryStream(Convert.FromBase64String(tplB64))) {
            var tpl = new Template(tms);
            verifier.Verify(fs, tpl, ref result);
            if (result.Verified) {
              matchedHere = true;
            }
          }
        } catch {
          if (string.Equals(tplB64, sampleBase64, StringComparison.Ordinal)) {
            matchedHere = true;
          }
        }

        if (matchedHere) {
          bool allowed = true;
          if (obj.Contains("allowed") && obj["allowed"] != null) {
            allowed = Convert.ToBoolean(obj["allowed"]);
          }
          string memberId = "";
          if (obj.Contains("memberId") && obj["memberId"] != null) memberId = Convert.ToString(obj["memberId"]);
          else if (obj.Contains("id") && obj["id"] != null) memberId = Convert.ToString(obj["id"]);

          return new Dictionary<string, object> {
            { "ok", true },
            { "matched", true },
            { "verified", allowed },
            { "allowed", allowed },
            { "memberId", memberId },
            { "matchedId", memberId },
            { "matchedIndex", i },
            { "fpHash", fpHash },
            { "huellaId", fpId },
            { "templateBase64", sampleBase64 },
            { "template", sampleBase64 },
            { "sample", sampleBase64 }
          };
        }
      }
    }

    return new Dictionary<string, object> {
      { "ok", true },
      { "matched", false },
      { "verified", false },
      { "allowed", false },
      { "memberId", "" },
      { "matchedId", "" },
      { "fpHash", fpHash },
      { "huellaId", fpId },
      { "templateBase64", sampleBase64 },
      { "template", sampleBase64 },
      { "sample", sampleBase64 }
    };
  }
}
'@

if (-not ('JsoDpfpHelper' -as [type])) {
  Add-Type -TypeDefinition $csharpSource -ReferencedAssemblies $loadedDllPaths
}

$helper = New-Object JsoDpfpHelper

if ($Mode -eq 'capture') {
  $res = $helper.CaptureSample($TimeoutSeconds, $Purpose)
  $res['sdkLoaded'] = $true
  $res['sdkPath'] = $resolvedSdkDir
  $res['sdkDlls'] = $loadedDllPaths
  Emit-Json $res
  exit 0
}

if ($Mode -eq 'verify') {
  $payloadObj = $null
  if ($InputFile -and (Test-Path $InputFile)) {
    $rawJson = Get-Content -Raw -Path $InputFile -Encoding UTF8
    if ($rawJson) { $payloadObj = $rawJson | ConvertFrom-Json }
  }
  $sampleB64 = ''
  if ($payloadObj) {
    if ($payloadObj.sample) { $sampleB64 = [string]$payloadObj.sample }
    elseif ($payloadObj.templateBase64) { $sampleB64 = [string]$payloadObj.templateBase64 }
  }
  if (-not $sampleB64) {
    $cap = $helper.CaptureSample($TimeoutSeconds, 'Verification')
    if (-not $cap['ok']) {
      $cap['matched'] = $false
      $cap['verified'] = $false
      $cap['sdkLoaded'] = $true
      $cap['sdkPath'] = $resolvedSdkDir
      Emit-Json $cap
      exit 0
    }
    $sampleB64 = [string]$cap['templateBase64']
  }

  $candList = New-Object System.Collections.ArrayList
  if ($payloadObj -and $payloadObj.templates) {
    foreach ($item in $payloadObj.templates) {
      $ht = @{
        memberId = if ($item.memberId) { [string]$item.memberId } elseif ($item.id) { [string]$item.id } else { '' }
        id = if ($item.id) { [string]$item.id } else { '' }
        fingerprint_template = if ($item.fingerprint_template) { [string]$item.fingerprint_template } else { '' }
        templateBase64 = if ($item.templateBase64) { [string]$item.templateBase64 } else { '' }
        template = if ($item.template) { [string]$item.template } else { '' }
        huellaTemplate = if ($item.huellaTemplate) { [string]$item.huellaTemplate } else { '' }
        allowed = if ($null -ne $item.allowed) { [bool]$item.allowed } else { $true }
      }
      [void]$candList.Add($ht)
    }
  }
  $res = $helper.VerifyFeatureSet($sampleB64, $candList.ToArray())
  $res['sdkLoaded'] = $true
  $res['sdkPath'] = $resolvedSdkDir
  Emit-Json $res
  exit 0
}
`;

  const bridgeJs = `/* J$O / GymFlow OS - Puente Universal de Hardware (127.0.0.1:5000) */
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { execFile } = require('child_process');
const express = require('express');
const cors = require('cors');
const { WebSocketServer } = require('ws');

let SerialPort = null;
try {
  ({ SerialPort } = require('serialport'));
} catch (_) {
  SerialPort = null;
}

const HOST = '127.0.0.1';
const PORT = 5000;
const CONFIG_PATH = path.join(__dirname, 'config.json');

function getPowerShell32Exe() {
  const wow = 'C:\\\\Windows\\\\SysWOW64\\\\WindowsPowerShell\\\\v1.0\\\\powershell.exe';
  if (fs.existsSync(wow)) return wow;
  return 'powershell.exe';
}

function loadConfig() {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
    }
  } catch (_) {}
  return {
    gymId: 'default',
    gymName: 'J$O Gimnasio',
    turnstilePort: 'COM5',
    baudRate: 9600,
    serialCommand: 'OPEN',
    pulseMs: 400,
    includeByte01: false,
    paperWidth: '58mm',
    defaultPrinter: '',
    readerBrand: 'DigitalPersona U.are.U 4500',
    sdkDir: '',
  };
}

function classifyComError(err, portName) {
  const raw = err && err.message ? String(err.message) : String(err || '');
  const portLabel = portName || 'COM5';
  if (/access is denied|acceso denegado|in use|en uso|busy|locked|ebusy|eacces|permission|ocupado|opening com|unauthorizedaccess/i.test(raw)) {
    return 'Cierra el programa viejo Gimnasio.exe para liberar ' + portLabel;
  }
  if (/file not found|cannot find|cannot open|does not exist|no existe|enoent|no such file|not found|no encontrado/i.test(raw)) {
    return 'Puerto no encontrado (' + portLabel + ')';
  }
  return raw || ('No se pudo abrir ' + portLabel);
}

function runPowerShell(psCommand, timeoutMs = 4500) {
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psCommand],
      { timeout: timeoutMs, windowsHide: true },
      (err, stdout) => {
        if (err) return resolve('');
        resolve(String(stdout || '').trim());
      }
    );
  });
}

function execDpfpHelperOnce(psExe, scriptFile, args = [], timeoutMs = 22000) {
  return new Promise((resolve) => {
    execFile(
      psExe,
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-STA', '-File', scriptFile, ...args],
      { timeout: timeoutMs, windowsHide: true },
      (err, stdout, stderr) => {
        const text = String(stdout || '').trim();
        const lines = text.split(/\\r?\\n/).map((s) => s.trim()).filter(Boolean);
        for (let i = lines.length - 1; i >= 0; i--) {
          if (lines[i].startsWith('{') && lines[i].endsWith('}')) {
            try {
              return resolve(JSON.parse(lines[i]));
            } catch (_) {}
          }
        }
        resolve({
          ok: false,
          error: (err && err.message) || String(stderr || '').trim() || 'Error ejecutando dpfp-helper.ps1.',
        });
      }
    );
  });
}

async function runDpfpHelper(args = [], timeoutMs = 22000) {
  const cfg = loadConfig();
  const helperPath = path.join(__dirname, 'dpfp-helper.ps1');
  if (!fs.existsSync(helperPath)) {
    return { ok: false, sdkLoaded: false, error: 'Falta dpfp-helper.ps1 en C:\\\\JSO-Hardware.' };
  }
  const fullArgs = cfg.sdkDir ? [...args, '-SdkDir', cfg.sdkDir] : args;
  const primaryExe = getPowerShell32Exe();
  let res = await execDpfpHelperOnce(primaryExe, helperPath, fullArgs, timeoutMs);
  if (
    !res.ok &&
    /BadImageFormatException|incorrect format|formato incorrecto/i.test(String(res.error || '')) &&
    primaryExe !== 'powershell.exe'
  ) {
    res = await execDpfpHelperOnce('powershell.exe', helperPath, fullArgs, timeoutMs);
  }
  return res;
}

async function detectAllDevices() {
  const portMap = new Map();
  if (SerialPort && typeof SerialPort.list === 'function') {
    try {
      const list = await SerialPort.list();
      for (const p of list || []) {
        if (p && p.path) {
          const key = String(p.path).trim().toUpperCase();
          portMap.set(key, {
            port: key,
            path: key,
            label: [key, p.manufacturer, p.friendlyName].filter(Boolean).join(' - '),
            manufacturer: p.manufacturer || '',
          });
        }
      }
    } catch (_) {}
  }

  const rawWmiCom = await runPowerShell(
    'try { (Get-CimInstance Win32_PnPEntity | Where-Object { $_.Name -match "\\\\(COM\\\\d+\\\\)" } | Select-Object -ExpandProperty Name) -join "|" } catch { "" }'
  );
  for (const name of rawWmiCom.split('|').map((s) => s.trim()).filter(Boolean)) {
    const m = name.match(/\\((COM\\d+)\\)/i);
    if (m) {
      const key = m[1].toUpperCase();
      if (!portMap.has(key)) {
        portMap.set(key, { port: key, path: key, label: name, manufacturer: 'USB-SERIAL' });
      }
    }
  }

  const rawCom = await runPowerShell('[System.IO.Ports.SerialPort]::GetPortNames() -join ","');
  for (const part of rawCom.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean)) {
    if (!portMap.has(part)) {
      portMap.set(part, { port: part, path: part, label: part + ' - Windows COM', manufacturer: 'Windows COM' });
    }
  }

  const comPorts = Array.from(portMap.values()).sort((a, b) => a.port.localeCompare(b.port, undefined, { numeric: true }));

  const rawPrinters = await runPowerShell(
    'try { (Get-Printer | Select-Object Name,DriverName,Default | ConvertTo-Json -Compress) } catch { "[]" }'
  );
  let printers = [];
  try {
    const parsed = JSON.parse(rawPrinters || '[]');
    const arr = Array.isArray(parsed) ? parsed : parsed && parsed.Name ? [parsed] : [];
    printers = arr
      .filter((pr) => pr && pr.Name)
      .map((pr) => ({
        name: pr.Name,
        driver: pr.DriverName || '',
        isDefault: Boolean(pr.Default),
      }));
  } catch (_) {}

  const rawBio = await runPowerShell(
    'try { (Get-PnpDevice -PresentOnly | Where-Object { $_.FriendlyName -match "DigitalPersona|U\\\\.are\\\\.U|ZKTeco|SecuGen" -and $_.Status -eq "OK" } | Select-Object -ExpandProperty FriendlyName) -join "|" } catch { "" }'
  );
  const biometricReaders = rawBio
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean);

  return { comPorts, printers, biometricReaders };
}

let captureInProgress = false;

async function capturePhysicalFingerprint(timeoutSec = 15, purpose = 'Verification') {
  if (captureInProgress) {
    return { ok: false, error: 'Lectura de huella en curso. Espera un segundo e intenta de nuevo.' };
  }
  captureInProgress = true;
  try {
    const res = await runDpfpHelper(
      ['-Mode', 'capture', '-Purpose', purpose === 'Enrollment' ? 'Enrollment' : 'Verification', '-TimeoutSeconds', String(timeoutSec)],
      (timeoutSec + 5) * 1000
    );
    return res || { ok: false, error: 'Sin respuesta del lector biométrico.' };
  } finally {
    captureInProgress = false;
  }
}

async function verifyPhysicalFingerprint(templates = [], incomingSample = '', timeoutSec = 15) {
  const sample = String(incomingSample || '').trim();
  const normalizedTemplates = (Array.isArray(templates) ? templates : []).map((t) => ({
    memberId: String((t && (t.memberId || t.id)) || ''),
    id: String((t && (t.id || t.memberId)) || ''),
    fingerprint_template: String((t && (t.fingerprint_template || t.templateBase64 || t.template || t.huellaTemplate)) || '').trim(),
    allowed: t && t.allowed !== undefined ? Boolean(t.allowed) : true,
  }));

  const tempInput = path.join(os.tmpdir(), 'jso-dpfp-inp-' + Date.now() + '-' + Math.random().toString(16).slice(2, 6) + '.json');
  try {
    fs.writeFileSync(tempInput, JSON.stringify({ sample, templateBase64: sample, templates: normalizedTemplates }), 'utf8');
    const verRes = await runDpfpHelper(
      ['-Mode', 'verify', '-InputFile', tempInput, '-TimeoutSeconds', String(timeoutSec)],
      (timeoutSec + 6) * 1000
    );
    return verRes || { ok: false, matched: false, verified: false, error: 'Error al identificar huella.' };
  } finally {
    try { if (fs.existsSync(tempInput)) fs.unlinkSync(tempInput); } catch (_) {}
  }
}

const app = express();
app.use(cors({ origin: '*' }));
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});
app.use(express.json({ limit: '4mb' }));

const server = http.createServer(app);
const wss = new WebSocketServer({ server });

function broadcastWs(payload) {
  const txt = JSON.stringify(payload);
  wss.clients.forEach((client) => {
    if (client.readyState === 1) {
      try {
        client.send(txt);
      } catch (_) {}
    }
  });
}

let cachedSdkStatus = null;
let cachedSdkStatusAt = 0;

async function getDpfpSdkStatus(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && cachedSdkStatus && now - cachedSdkStatusAt < 4000) {
    return cachedSdkStatus;
  }
  const st = await runDpfpHelper(['-Mode', 'status'], 6000);
  cachedSdkStatus = {
    sdkLoaded: Boolean(st && st.sdkLoaded),
    sdkPath: (st && st.sdkPath) || '',
    sdkDlls: Array.isArray(st && st.sdkDlls) ? st.sdkDlls : [],
    fingerprintConnected: Boolean(st && st.fingerprintConnected),
    readerLabel: (st && st.readerLabel) || '',
    error: (st && st.error) || '',
  };
  cachedSdkStatusAt = now;
  return cachedSdkStatus;
}

async function buildStatusPayload() {
  const cfg = loadConfig();
  const [devs, sdkSt] = await Promise.all([detectAllDevices(), getDpfpSdkStatus(false)]);
  const preferredPort = cfg.turnstilePort || (devs.comPorts[0] && devs.comPorts[0].port) || 'COM5';
  const hasCom = devs.comPorts.length > 0;
  const hasReader = Boolean(sdkSt.fingerprintConnected || devs.biometricReaders.length > 0);
  const readerLabel =
    sdkSt.readerLabel || devs.biometricReaders[0] || cfg.readerBrand || 'DigitalPersona U.are.U 4500';

  return {
    ok: true,
    online: true,
    version: '2.2.0',
    host: HOST,
    port: PORT,
    fingerprintConnected: hasReader,
    sdkLoaded: sdkSt.sdkLoaded,
    sdkPath: sdkSt.sdkPath,
    sdkDlls: sdkSt.sdkDlls,
    defaultPort: preferredPort,
    availablePorts: devs.comPorts.map((p) => p.port),
    config: cfg,
    comPorts: devs.comPorts,
    printers: devs.printers,
    biometricReaders: devs.biometricReaders.length > 0 ? devs.biometricReaders : (hasReader ? [readerLabel] : []),
    hardware: {
      lector: {
        connected: hasReader,
        label: readerLabel,
        sdkLoaded: sdkSt.sdkLoaded,
        sdkPath: sdkSt.sdkPath,
        status: hasReader ? 'connected' : 'standby',
      },
      torniquete: {
        connected: hasCom,
        port: preferredPort,
        baudRate: cfg.baudRate || 9600,
        status: hasCom ? 'connected' : 'standby',
      },
    },
    message: 'Puente Universal J$O activo en http://127.0.0.1:5000',
  };
}

app.get('/status', async (_req, res) => {
  res.json(await buildStatusPayload());
});

app.get('/health', async (_req, res) => {
  res.json(await buildStatusPayload());
});

app.get('/devices', async (_req, res) => {
  const cfg = loadConfig();
  const [devs, sdkSt] = await Promise.all([detectAllDevices(), getDpfpSdkStatus(false)]);
  const preferredPort = cfg.turnstilePort || (devs.comPorts[0] && devs.comPorts[0].port) || 'COM5';
  res.json({
    ok: true,
    fingerprintConnected: Boolean(sdkSt.fingerprintConnected || devs.biometricReaders.length > 0),
    sdkLoaded: sdkSt.sdkLoaded,
    sdkPath: sdkSt.sdkPath,
    sdkDlls: sdkSt.sdkDlls,
    defaultPort: preferredPort,
    comPorts: devs.comPorts,
    availablePorts: devs.comPorts.map((p) => p.port),
    printers: devs.printers,
    biometricReaders: devs.biometricReaders,
    config: cfg,
  });
});

async function executeTurnstilePulse(reqBody = {}) {
  const cfg = loadConfig();
  const targetPort = String(reqBody?.port || cfg.turnstilePort || 'COM5').trim() || 'COM5';
  const baudRate = Number(reqBody?.baudRate || cfg.baudRate) || 9600;
  const command = String(reqBody?.command || cfg.serialCommand || 'OPEN').trim() || 'OPEN';
  const pulseMs = Math.min(5000, Math.max(150, Number(reqBody?.pulseMs || cfg.pulseMs) || 400));
  const includeByte01 = Boolean(reqBody?.includeByte01 ?? cfg.includeByte01);

  if (!SerialPort) {
    return { status: 500, body: { ok: false, opened: false, port: targetPort, error: 'Modulo serialport no instalado en C:\\\\JSO-Hardware.' } };
  }

  let portObj = null;
  try {
    portObj = new SerialPort({ path: targetPort, baudRate, autoOpen: false });
    await new Promise((resolve, reject) => {
      portObj.open((err) => (err ? reject(err) : resolve()));
    });

    await new Promise((resolve) => {
      portObj.set({ dtr: true, rts: true }, () => resolve());
    });

    let payload;
    if (command === 'RELAY_HEX') {
      payload = Buffer.from([0xa0, 0x01, 0x01, 0xa2]);
    } else if (command === 'BYTE_01' || command === 'HEX_01') {
      payload = Buffer.from([0x01]);
    } else if (command === 'CHAR_1' || command === '1') {
      payload = Buffer.from('1\\r\\n', 'utf8');
    } else {
      payload = includeByte01
        ? Buffer.concat([Buffer.from(command + '\\r\\n', 'utf8'), Buffer.from([0x01])])
        : Buffer.from(command + '\\r\\n', 'utf8');
    }

    await new Promise((resolve, reject) => {
      portObj.write(payload, (err) => (err ? reject(err) : portObj.drain(() => resolve())));
    });

    await new Promise((resolve) => setTimeout(resolve, pulseMs));
    await new Promise((resolve) => {
      portObj.set({ dtr: false, rts: false }, () => resolve());
    });

    broadcastWs({ type: 'TURNSTILE_OPENED', port: targetPort, command, at: new Date().toISOString() });
    return {
      status: 200,
      body: {
        ok: true,
        opened: true,
        port: targetPort,
        baudRate,
        command,
        pulseMs,
        message: 'Pulso "' + command + '" enviado a ' + targetPort + ' ✓',
      },
    };
  } catch (err) {
    const cleanErr = classifyComError(err, targetPort);
    return {
      status: 500,
      body: {
        ok: false,
        opened: false,
        port: targetPort,
        error: cleanErr,
      },
    };
  } finally {
    if (portObj && portObj.isOpen) {
      await new Promise((resolve) => portObj.close(() => resolve()));
    }
  }
}

async function handleOpenTurnstile(req, res) {
  const result = await executeTurnstilePulse(req.body || {});
  return res.status(result.status).json(result.body);
}

app.post('/open-turnstile', handleOpenTurnstile);
app.post('/turnstile/open', handleOpenTurnstile);
app.post('/open-gate', handleOpenTurnstile);

async function handleCaptureFingerprint(req, res) {
  const purpose = (req.body && req.body.purpose) || (req.query && req.query.purpose) || 'Verification';
  const capRes = await capturePhysicalFingerprint(15, purpose);
  if (capRes && capRes.ok) {
    const tpl = String(capRes.templateBase64 || capRes.template || '');
    const out = {
      ...capRes,
      templateBase64: tpl,
      template: tpl,
      sample: String(capRes.sample || tpl),
    };
    broadcastWs({
      type: 'FINGERPRINT_CAPTURED',
      huellaId: out.huellaId,
      fpHash: out.fpHash,
      templateBase64: out.templateBase64,
      template: out.template,
      at: new Date().toISOString(),
    });
    return res.status(200).json(out);
  }
  return res.status(400).json({
    ok: false,
    timeout: Boolean(capRes && capRes.timeout),
    fingerprintConnected: Boolean(capRes && capRes.fingerprintConnected),
    error: (capRes && capRes.error) || 'No se pudo capturar la huella del lector.',
  });
}

app.get('/fingerprint/capture', handleCaptureFingerprint);
app.post('/fingerprint/capture', handleCaptureFingerprint);
app.get('/capture', handleCaptureFingerprint);
app.post('/capture', handleCaptureFingerprint);
app.get('/capture-fingerprint', handleCaptureFingerprint);
app.post('/capture-fingerprint', handleCaptureFingerprint);
app.post('/capture-sample', handleCaptureFingerprint);

async function handleIdentifyFingerprint(req, res) {
  const body = req.body || {};
  const templates = Array.isArray(body.templates)
    ? body.templates
    : Array.isArray(body.members)
    ? body.members
    : [];
  const incomingSample = String(
    body.sample || body.templateBase64 || body.probeBase64 || body.template || ''
  ).trim();
  const verRes = await verifyPhysicalFingerprint(templates, incomingSample);
  let gateOpened = false;
  let gateError = '';
  const isAllowed = verRes && verRes.matched && verRes.allowed !== false;
  if (verRes && verRes.ok && isAllowed && body.openGate !== false) {
    const gateRes = await executeTurnstilePulse({ port: body.port });
    gateOpened = Boolean(gateRes && gateRes.body && gateRes.body.opened);
    gateError = gateOpened ? '' : (gateRes && gateRes.body && gateRes.body.error) || '';
  }
  return res.status(verRes && verRes.ok ? 200 : 400).json({
    ...verRes,
    verified: Boolean(isAllowed),
    matched: Boolean(verRes && verRes.matched),
    gateOpened,
    ...(gateError ? { gateError } : {}),
  });
}

app.post('/fingerprint/identify', handleIdentifyFingerprint);
app.post('/verify-fingerprint', handleIdentifyFingerprint);
app.post('/fingerprint/verify', handleIdentifyFingerprint);

server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE') {
    process.exit(0);
  }
  console.error('[J$O Bridge Error]', err);
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  console.log('[J$O Bridge] Activo en http://' + HOST + ':' + PORT);
});
`;

  const setupPs1 = `\uFEFF$ErrorActionPreference = 'Stop'
$TargetDir = 'C:\\JSO-Hardware'
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host '[1/5] Creando C:\\JSO-Hardware y exclusion en Windows Defender...' -ForegroundColor Cyan
New-Item -ItemType Directory -Force -Path $TargetDir | Out-Null
try {
  Add-MpPreference -ExclusionPath $TargetDir -ErrorAction SilentlyContinue
} catch {}

Write-Host '[2/5] Verificando Node.js LTS...' -ForegroundColor Cyan
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
  Write-Host 'Instalando Node.js LTS via winget...' -ForegroundColor Yellow
  winget install OpenJS.NodeJS.LTS --silent --accept-package-agreements --accept-source-agreements
  $env:Path = [System.Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [System.Environment]::GetEnvironmentVariable('Path','User') + ';C:\\Program Files\\nodejs'
  $nodeCmd = Get-Command node -ErrorAction SilentlyContinue
}
if (-not $nodeCmd) {
  throw 'No se pudo localizar Node.js despues de instalar. Reinicia la terminal e intenta de nuevo.'
}
$nodeVersion = & $nodeCmd.Source -v
Write-Host ("Node.js listo: " + $nodeVersion) -ForegroundColor Green

Write-Host '[3/5] Copiando bridge.js, dpfp-helper.ps1 y package.json e instalando dependencias...' -ForegroundColor Cyan
Copy-Item -Force (Join-Path $ScriptDir 'bridge.js') (Join-Path $TargetDir 'bridge.js')
$srcHelper = Join-Path $ScriptDir 'dpfp-helper.ps1'
if (Test-Path $srcHelper) {
  Copy-Item -Force $srcHelper (Join-Path $TargetDir 'dpfp-helper.ps1')
}
$srcPkg = Join-Path $ScriptDir 'package.json'
$dstPkg = Join-Path $TargetDir 'package.json'
if (Test-Path $srcPkg) {
  Copy-Item -Force $srcPkg $dstPkg
} else {
  $fallbackPkg = @'
${packageJson}
'@
  Set-Content -Path $dstPkg -Value $fallbackPkg -Encoding UTF8
}

Push-Location $TargetDir
& npm install --production --no-audit --no-fund --loglevel=error
Pop-Location

Write-Host '[4/5] Escaneando puertos COM, lectores biometricos e impresoras USB...' -ForegroundColor Cyan
$ports = @()
try { $ports = [System.IO.Ports.SerialPort]::GetPortNames() } catch {}
$pnp = @()
try { $pnp = Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue } catch {}

$bioMatches = @($pnp | Where-Object { $_.FriendlyName -match 'DigitalPersona|U\\.are\\.U|ZKTeco|SecuGen' } | Select-Object -ExpandProperty FriendlyName)
$serialMatches = @($pnp | Where-Object { $_.FriendlyName -match 'CH340|CH341|FTDI|Prolific|Arduino|USB-SERIAL|CP210' } | Select-Object -ExpandProperty FriendlyName)

$detectedCom = $null
foreach ($name in $serialMatches) {
  if ($name -match '\\((COM\\d+)\\)') {
    $detectedCom = $Matches[1]
    break
  }
}
if (-not $detectedCom -and $ports.Count -gt 0) {
  $detectedCom = $ports[0]
}
if (-not $detectedCom) {
  $detectedCom = '${seededConfig.turnstilePort}'
}

$detectedPrinter = '${seededConfig.defaultPrinter.replace(/'/g, "''")}'
if (-not $detectedPrinter) {
  try {
    $defPr = Get-Printer -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty Name
    if ($defPr) { $detectedPrinter = $defPr }
  } catch {}
}

$sdkSearchPaths = @(
  'C:\\Program Files (x86)\\DigitalPersona\\Bin',
  'C:\\Program Files\\DigitalPersona\\Bin',
  'C:\\Program Files (x86)\\DigitalPersona\\One Touch SDK\\.NET\\Bin',
  'C:\\Program Files\\DigitalPersona\\One Touch SDK\\.NET\\Bin',
  $TargetDir,
  'C:\\gym 2.0\\gym hdeleon 2.0'
)
$detectedSdkDir = ''
foreach ($candDir in $sdkSearchPaths) {
  if ((Test-Path (Join-Path $candDir 'DPFPDevNET.dll')) -and (Test-Path (Join-Path $candDir 'DPFPVerNET.dll'))) {
    $detectedSdkDir = $candDir
    break
  }
}

$cfgObj = @{
  gymId = '${seededConfig.gymId}'
  gymName = '${seededConfig.gymName.replace(/'/g, "''")}'
  turnstilePort = $detectedCom
  baudRate = ${seededConfig.baudRate}
  serialCommand = '${seededConfig.serialCommand.replace(/'/g, "''")}'
  pulseMs = 400
  includeByte01 = $false
  paperWidth = '${seededConfig.paperWidth}'
  defaultPrinter = $detectedPrinter
  readerBrand = $(if ($bioMatches.Count -gt 0) { $bioMatches[0] } else { '${seededConfig.readerBrand.replace(/'/g, "''")}' })
  sdkDir = $detectedSdkDir
  detectedComPorts = $ports
  detectedBiometrics = $bioMatches
}
$cfgJson = $cfgObj | ConvertTo-Json -Depth 5
Set-Content -Path (Join-Path $TargetDir 'config.json') -Value $cfgJson -Encoding UTF8

Write-Host '[5/5] Registrando auto-inicio invisible y arrancando puente en 127.0.0.1:5000...' -ForegroundColor Cyan
try {
  Get-NetTCPConnection -LocalPort 5000 -ErrorAction SilentlyContinue | ForEach-Object {
    Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue
  }
} catch {}

$startupDir = 'C:\\ProgramData\\Microsoft\\Windows\\Start Menu\\Programs\\Startup'
New-Item -ItemType Directory -Force -Path $startupDir | Out-Null
$vbsPath = Join-Path $startupDir 'JSO-Hardware-Bridge.vbs'
$nodeExe = $nodeCmd.Source
$vbsLines = @(
  'Set WshShell = CreateObject("WScript.Shell")',
  ('WshShell.Run """' + $nodeExe + '"" ""C:\\JSO-Hardware\\bridge.js""", 0, False')
)
Set-Content -Path $vbsPath -Value ($vbsLines -join [Environment]::NewLine) -Encoding ASCII

Start-Process -FilePath 'wscript.exe' -ArgumentList ('"' + $vbsPath + '"') -WindowStyle Hidden
Start-Sleep -Seconds 2

Write-Host ''
Write-Host '✅ INSTALACION COMPLETADA AL 100%' -ForegroundColor Green
Write-Host ("Puerto COM detectado: " + $detectedCom) -ForegroundColor Gray
Write-Host ("Servicio activo en: http://127.0.0.1:5000/status") -ForegroundColor Gray
`;

  const leemeTxt = [
    '=========================================================',
    'J$O / GymFlow OS — Instalador Todo-en-Uno de Hardware',
    '=========================================================',
    '',
    '1. Extraer carpeta completa (clic derecho -> Extraer todo...).',
    '2. Doble clic en Instalar-JSO-TodoEnUno.bat y aceptar permisos de Administrador (UAC).',
    '',
    'Listo: C:\\JSO-Hardware quedara corriendo invisible en http://127.0.0.1:5000',
    'y al recargar la web se cargaran automaticamente tus puertos COM e impresoras.',
    '',
  ].join('\r\n');

  return {
    'Instalar-JSO-TodoEnUno.bat': installBat,
    'setup.ps1': setupPs1,
    'dpfp-helper.ps1': dpfpHelperPs1,
    'bridge.js': bridgeJs,
    'package.json': packageJson,
    'config.json': initialConfigJson,
    'LEEME.txt': leemeTxt,
  };
}

/**
 * Genera el Blob ZIP dinámico en memoria usando JSZip.
 */
export async function generateHardwareInstallerZipBlob(gymConfig = {}) {
  const files = buildHardwareInstallerFiles(gymConfig);
  const zip = new JSZip();
  Object.entries(files).forEach(([fileName, content]) => {
    zip.file(fileName, content);
  });
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}

/**
 * Dispara la descarga inmediata de JSO-Hardware-Setup.zip en el navegador.
 */
export async function downloadHardwareInstallerZip(gymConfig = {}) {
  const blob = await generateHardwareInstallerZipBlob(gymConfig);
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { ok: false, filename: HARDWARE_INSTALLER_FILENAME, size: blob.size || 0 };
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = HARDWARE_INSTALLER_FILENAME;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return { ok: true, filename: HARDWARE_INSTALLER_FILENAME, size: blob.size };
}

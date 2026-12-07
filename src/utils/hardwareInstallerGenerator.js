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
    pulseMs: 600,
    paperWidth: '58mm',
    defaultPrinter: '',
    readerBrand: 'DigitalPersona U.are.U 4500',
  };
}

function classifyComError(err, portName) {
  const raw = err && err.message ? String(err.message) : String(err || '');
  const portLabel = portName || 'COM5';
  if (/access is denied|acceso denegado|in use|en uso|busy|locked|ebusy|eacces|permission|ocupado/i.test(raw)) {
    return 'Puerto ocupado por otra app (' + portLabel + ')';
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

function runPowerShell32File(scriptFile, args = [], timeoutMs = 20000) {
  return new Promise((resolve) => {
    execFile(
      getPowerShell32Exe(),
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
          error: (err && err.message) || String(stderr || '').trim() || 'Error ejecutando lector PowerShell.',
        });
      }
    );
  });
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

async function capturePhysicalFingerprint(timeoutSec = 15) {
  if (captureInProgress) {
    return { ok: false, error: 'Lectura de huella en curso. Espera un segundo e intenta de nuevo.' };
  }
  captureInProgress = true;
  const tempPs1 = path.join(os.tmpdir(), 'jso-dpfp-cap-' + Date.now() + '.ps1');
  const scriptBody = [
    'param([int]$TimeoutSeconds = 15)',
    '$ErrorActionPreference = "Stop"',
    '$candidateDirs = @(',
    '  $env:DPFP_SDK_DIR,',
    '  "C:\\\\JSO-Hardware",',
    '  "C:\\\\Program Files\\\\DigitalPersona\\\\One Touch SDK\\\\.NET\\\\Bin",',
    '  "C:\\\\Program Files (x86)\\\\DigitalPersona\\\\One Touch SDK\\\\.NET\\\\Bin",',
    '  "C:\\\\gym 2.0\\\\gym hdeleon 2.0"',
    ') | Where-Object { $_ -and (Test-Path $_) }',
    '$loaded = $false',
    'foreach ($dir in $candidateDirs) {',
    '  $s = Join-Path $dir "DPFPShrNET.dll"',
    '  $d = Join-Path $dir "DPFPDevNET.dll"',
    '  $e = Join-Path $dir "DPFPEngNET.dll"',
    '  if ((Test-Path $s) -and (Test-Path $d) -and (Test-Path $e)) {',
    '    [void][System.Reflection.Assembly]::LoadFrom($s)',
    '    [void][System.Reflection.Assembly]::LoadFrom($d)',
    '    [void][System.Reflection.Assembly]::LoadFrom($e)',
    '    $loaded = $true; break',
    '  }',
    '}',
    'if (-not $loaded) {',
    '  try {',
    '    [void][System.Reflection.Assembly]::LoadWithPartialName("DPFPShrNET")',
    '    [void][System.Reflection.Assembly]::LoadWithPartialName("DPFPDevNET")',
    '    [void][System.Reflection.Assembly]::LoadWithPartialName("DPFPEngNET")',
    '    $null = [DPFP.Capture.ReadersCollection]',
    '    $loaded = $true',
    '  } catch {}',
    '}',
    'if (-not $loaded) {',
    '  @{ ok = $false; fingerprintConnected = $false; error = "SDK DigitalPersona U.are.U 4500 no encontrado en Windows." } | ConvertTo-Json -Compress',
    '  exit 0',
    '}',
    '$readers = New-Object DPFP.Capture.ReadersCollection',
    'if ($readers.Count -le 0) {',
    '  @{ ok = $false; fingerprintConnected = $false; error = "Lector DigitalPersona U.are.U 4500 desconectado." } | ConvertTo-Json -Compress',
    '  exit 0',
    '}',
    '$sync = @{ done = $false; sample = $null; err = "" }',
    'Add-Type -TypeDefinition @"',
    'using System;',
    'using System.IO;',
    'using System.Security.Cryptography;',
    'using System.Text;',
    'using System.Threading;',
    'using DPFP;',
    'using DPFP.Capture;',
    'using DPFP.Processing;',
    'public class JsoCapHandler : DPFP.Capture.EventHandler {',
    '  public AutoResetEvent WaitEvt = new AutoResetEvent(false);',
    '  public string SampleB64 = "";',
    '  public string FpHash = "";',
    '  public string ErrorMsg = "";',
    '  public void OnComplete(object Capture, string ReaderSerialNumber, Sample Sample) {',
    '    try {',
    '      var fx = new FeatureExtraction();',
    '      var fb = CaptureFeedback.None;',
    '      var fs = new FeatureSet();',
    '      fx.CreateFeatureSet(Sample, DataPurpose.Verification, ref fb, ref fs);',
    '      if (fb != CaptureFeedback.Good) { ErrorMsg = "Coloca la huella firme en el centro del lector."; WaitEvt.Set(); return; }',
    '      byte[] raw = fs.Bytes;',
    '      SampleB64 = Convert.ToBase64String(raw);',
    '      using (var sha = SHA256.Create()) {',
    '        byte[] h = sha.ComputeHash(raw);',
    '        var sb = new StringBuilder();',
    '        foreach (byte b in h) sb.Append(b.ToString("x2"));',
    '        FpHash = sb.ToString();',
    '      }',
    '    } catch (Exception ex) { ErrorMsg = ex.Message; }',
    '    WaitEvt.Set();',
    '  }',
    '  public void OnFingerGone(object C, string R) {}',
    '  public void OnFingerTouch(object C, string R) {}',
    '  public void OnReaderConnect(object C, string R) {}',
    '  public void OnReaderDisconnect(object C, string R) {}',
    '  public void OnSampleQuality(object C, string R, CaptureFeedback F) {}',
    '}',
    '"@ -ReferencedAssemblies @([DPFP.Sample].Assembly.Location, [DPFP.Capture.Capture].Assembly.Location, [DPFP.Processing.FeatureExtraction].Assembly.Location)',
    '$cap = New-Object DPFP.Capture.Capture',
    '$handler = New-Object JsoCapHandler',
    '$cap.EventHandler = $handler',
    '$cap.StartCapture()',
    '$signaled = $handler.WaitEvt.WaitOne($TimeoutSeconds * 1000)',
    'try { $cap.StopCapture() } catch {}',
    'try { $cap.Dispose() } catch {}',
    'if (-not $signaled) {',
    '  @{ ok = $false; timeout = $true; fingerprintConnected = $true; error = "Tiempo agotado: no se coloco el dedo en el U.are.U 4500." } | ConvertTo-Json -Compress',
    '  exit 0',
    '}',
    'if ($handler.ErrorMsg) {',
    '  @{ ok = $false; fingerprintConnected = $true; error = $handler.ErrorMsg } | ConvertTo-Json -Compress',
    '  exit 0',
    '}',
    '@{ ok = $true; fingerprintConnected = $true; template = $handler.SampleB64; sample = $handler.SampleB64; fpHash = $handler.FpHash; huellaId = ("FP-" + $handler.FpHash.Substring(0, 12).ToUpper()); format = "DPFP_FEATURESET" } | ConvertTo-Json -Compress',
  ].join('\\r\\n');

  try {
    fs.writeFileSync(tempPs1, scriptBody, 'utf8');
    const res = await runPowerShell32File(tempPs1, ['-TimeoutSeconds', String(timeoutSec)], (timeoutSec + 5) * 1000);
    return res || { ok: false, error: 'Sin respuesta del lector biométrico.' };
  } finally {
    captureInProgress = false;
    try { if (fs.existsSync(tempPs1)) fs.unlinkSync(tempPs1); } catch (_) {}
  }
}

async function verifyPhysicalFingerprint(templates = [], incomingSample = '') {
  let sample = String(incomingSample || '').trim();
  let fpHash = '';
  if (!sample) {
    const cap = await capturePhysicalFingerprint(15);
    if (!cap || !cap.ok) return cap || { ok: false, verified: false, error: 'No se capturo la huella.' };
    sample = cap.sample || cap.template || '';
    fpHash = cap.fpHash || '';
  } else {
    fpHash = crypto.createHash('sha256').update(Buffer.from(sample, 'base64')).digest('hex');
  }

  const normalizedTemplates = Array.isArray(templates) ? templates : [];
  const tempInput = path.join(os.tmpdir(), 'jso-dpfp-inp-' + Date.now() + '.json');
  const tempPs1 = path.join(os.tmpdir(), 'jso-dpfp-ver-' + Date.now() + '.ps1');
  const scriptBody = [
    'param([string]$InputFile)',
    '$ErrorActionPreference = "Stop"',
    '$data = Get-Content -Raw -Path $InputFile | ConvertFrom-Json',
    '$candidateDirs = @(',
    '  $env:DPFP_SDK_DIR,',
    '  "C:\\\\JSO-Hardware",',
    '  "C:\\\\Program Files\\\\DigitalPersona\\\\One Touch SDK\\\\.NET\\\\Bin",',
    '  "C:\\\\Program Files (x86)\\\\DigitalPersona\\\\One Touch SDK\\\\.NET\\\\Bin",',
    '  "C:\\\\gym 2.0\\\\gym hdeleon 2.0"',
    ') | Where-Object { $_ -and (Test-Path $_) }',
    '$loaded = $false',
    'foreach ($dir in $candidateDirs) {',
    '  $s = Join-Path $dir "DPFPShrNET.dll"',
    '  $e = Join-Path $dir "DPFPEngNET.dll"',
    '  if ((Test-Path $s) -and (Test-Path $e)) {',
    '    [void][System.Reflection.Assembly]::LoadFrom($s)',
    '    [void][System.Reflection.Assembly]::LoadFrom($e)',
    '    $loaded = $true; break',
    '  }',
    '}',
    'if (-not $loaded) {',
    '  @{ ok = $true; verified = $false; matched = $false; fallbackRequired = $true } | ConvertTo-Json -Compress',
    '  exit 0',
    '}',
    '$fsBytes = [Convert]::FromBase64String($data.sample)',
    '$ms = New-Object System.IO.MemoryStream(,$fsBytes)',
    '$fs = New-Object DPFP.FeatureSet($ms)',
    '$verifier = New-Object DPFP.Verification.Verification',
    '$vr = New-Object DPFP.Verification.Verification+Result',
    'for ($i = 0; $i -lt $data.templates.Count; $i++) {',
    '  $item = $data.templates[$i]',
    '  $tplStr = if ($item.template) { [string]$item.template } elseif ($item.huellaTemplate) { [string]$item.huellaTemplate } else { "" }',
    '  if (-not $tplStr) { continue }',
    '  try {',
    '    $tb = [Convert]::FromBase64String($tplStr)',
    '    $tms = New-Object System.IO.MemoryStream(,$tb)',
    '    $tpl = New-Object DPFP.Template($tms)',
    '    $verifier.Verify($fs, $tpl, [ref]$vr)',
    '    if ($vr.Verified) {',
    '      $id = if ($item.memberId) { [string]$item.memberId } else { [string]$item.id }',
    '      $allowed = if ($null -ne $item.allowed) { [bool]$item.allowed } else { $true }',
    '      @{ ok = $true; verified = $allowed; matched = $true; allowed = $allowed; memberId = $id; matchedId = $id; matchedIndex = $i } | ConvertTo-Json -Compress',
    '      exit 0',
    '    }',
    '  } catch {}',
    '}',
    '@{ ok = $true; verified = $false; matched = $false; allowed = $false } | ConvertTo-Json -Compress',
  ].join('\\r\\n');

  try {
    fs.writeFileSync(tempInput, JSON.stringify({ sample, templates: normalizedTemplates }), 'utf8');
    fs.writeFileSync(tempPs1, scriptBody, 'utf8');
    const verRes = await runPowerShell32File(tempPs1, ['-InputFile', tempInput], 12000);
    if (verRes && verRes.matched) {
      return { ...verRes, fpHash };
    }
    const exactMatch = normalizedTemplates.findIndex((t) => {
      const tpl = String((t && (t.template || t.huellaTemplate)) || '').trim();
      const th = String((t && t.fpHash) || '').trim().toLowerCase();
      return (tpl && tpl === sample) || (th && fpHash && th === fpHash.toLowerCase());
    });
    if (exactMatch >= 0) {
      const item = normalizedTemplates[exactMatch];
      const allowed = item.allowed !== false;
      const memberId = String(item.memberId || item.id || '');
      return {
        ok: true,
        verified: allowed,
        matched: true,
        allowed,
        memberId,
        matchedId: memberId,
        matchedIndex: exactMatch,
        fpHash,
      };
    }
    return { ok: true, verified: false, matched: false, allowed: false, fpHash };
  } finally {
    try { if (fs.existsSync(tempInput)) fs.unlinkSync(tempInput); } catch (_) {}
    try { if (fs.existsSync(tempPs1)) fs.unlinkSync(tempPs1); } catch (_) {}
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

async function buildStatusPayload() {
  const cfg = loadConfig();
  const devs = await detectAllDevices();
  const preferredPort = cfg.turnstilePort || (devs.comPorts[0] && devs.comPorts[0].port) || 'COM5';
  const hasCom = devs.comPorts.length > 0;
  const hasReader = devs.biometricReaders.length > 0;

  return {
    ok: true,
    online: true,
    version: '2.1.0',
    host: HOST,
    port: PORT,
    fingerprintConnected: hasReader,
    defaultPort: preferredPort,
    availablePorts: devs.comPorts.map((p) => p.port),
    config: cfg,
    comPorts: devs.comPorts,
    printers: devs.printers,
    biometricReaders: devs.biometricReaders,
    hardware: {
      lector: {
        connected: hasReader,
        label: devs.biometricReaders[0] || cfg.readerBrand || 'DigitalPersona U.are.U 4500',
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
  const devs = await detectAllDevices();
  const preferredPort = cfg.turnstilePort || (devs.comPorts[0] && devs.comPorts[0].port) || 'COM5';
  res.json({
    ok: true,
    fingerprintConnected: devs.biometricReaders.length > 0,
    defaultPort: preferredPort,
    comPorts: devs.comPorts,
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
  const pulseMs = Math.min(5000, Math.max(200, Number(reqBody?.pulseMs || cfg.pulseMs) || 600));

  if (!SerialPort) {
    return { status: 500, body: { ok: false, opened: false, port: targetPort, error: 'Modulo serialport no instalado en C:\\\\JSO-Hardware.' } };
  }

  let portObj = null;
  try {
    portObj = new SerialPort({ path: targetPort, baudRate, autoOpen: false });
    await new Promise((resolve, reject) => {
      portObj.open((err) => (err ? reject(err) : resolve()));
    });

    const payload =
      command === 'RELAY_HEX'
        ? Buffer.from([0xa0, 0x01, 0x01, 0xa2])
        : Buffer.from(command + '\\n', 'utf8');

    await new Promise((resolve, reject) => {
      portObj.write(payload, (err) => (err ? reject(err) : portObj.drain(() => resolve())));
    });

    await new Promise((resolve) => {
      portObj.set({ dtr: true, rts: true }, () => resolve());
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

async function handleCaptureFingerprint(_req, res) {
  const capRes = await capturePhysicalFingerprint(15);
  if (capRes && capRes.ok) {
    broadcastWs({
      type: 'FINGERPRINT_CAPTURED',
      huellaId: capRes.huellaId,
      fpHash: capRes.fpHash,
      template: capRes.template,
      at: new Date().toISOString(),
    });
    return res.status(200).json(capRes);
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

async function handleVerifyFingerprint(req, res) {
  const body = req.body || {};
  const templates = Array.isArray(body.templates) ? body.templates : [];
  const incomingSample = String(body.sample || body.probeBase64 || body.template || '').trim();
  const verRes = await verifyPhysicalFingerprint(templates, incomingSample);
  let gateOpened = false;
  let gateError = '';
  if (verRes && verRes.ok && verRes.verified && body.openGate !== false) {
    const gateRes = await executeTurnstilePulse({ port: body.port });
    gateOpened = Boolean(gateRes && gateRes.body && gateRes.body.opened);
    gateError = gateOpened ? '' : (gateRes && gateRes.body && gateRes.body.error) || '';
  }
  return res.status(verRes && verRes.ok ? 200 : 400).json({
    ...verRes,
    gateOpened,
    ...(gateError ? { gateError } : {}),
  });
}

app.post('/verify-fingerprint', handleVerifyFingerprint);
app.post('/fingerprint/verify', handleVerifyFingerprint);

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

Write-Host '[3/5] Copiando bridge.js y package.json e instalando dependencias...' -ForegroundColor Cyan
Copy-Item -Force (Join-Path $ScriptDir 'bridge.js') (Join-Path $TargetDir 'bridge.js')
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

$cfgObj = @{
  gymId = '${seededConfig.gymId}'
  gymName = '${seededConfig.gymName.replace(/'/g, "''")}'
  turnstilePort = $detectedCom
  baudRate = ${seededConfig.baudRate}
  serialCommand = '${seededConfig.serialCommand.replace(/'/g, "''")}'
  pulseMs = ${seededConfig.pulseMs}
  paperWidth = '${seededConfig.paperWidth}'
  defaultPrinter = $detectedPrinter
  readerBrand = $(if ($bioMatches.Count -gt 0) { $bioMatches[0] } else { '${seededConfig.readerBrand.replace(/'/g, "''")}' })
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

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
const path = require('path');
const http = require('http');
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

function runPowerShell(psCommand) {
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psCommand],
      { timeout: 4500, windowsHide: true },
      (err, stdout) => {
        if (err) return resolve('');
        resolve(String(stdout || '').trim());
      }
    );
  });
}

async function detectAllDevices() {
  const comPorts = [];
  if (SerialPort && typeof SerialPort.list === 'function') {
    try {
      const list = await SerialPort.list();
      for (const p of list || []) {
        if (p && p.path) {
          comPorts.push({
            port: p.path,
            path: p.path,
            label: [p.path, p.manufacturer, p.friendlyName].filter(Boolean).join(' - '),
            manufacturer: p.manufacturer || '',
          });
        }
      }
    } catch (_) {}
  }

  if (comPorts.length === 0) {
    const rawCom = await runPowerShell('[System.IO.Ports.SerialPort]::GetPortNames() -join ","');
    for (const part of rawCom.split(',').map((s) => s.trim()).filter(Boolean)) {
      comPorts.push({ port: part, path: part, label: part, manufacturer: 'Windows COM' });
    }
  }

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
    'try { (Get-PnpDevice -PresentOnly | Where-Object { $_.FriendlyName -match "DigitalPersona|U\\\\.are\\\\.U|ZKTeco|SecuGen" } | Select-Object -ExpandProperty FriendlyName) -join "|" } catch { "" }'
  );
  const biometricReaders = rawBio
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean);

  return { comPorts, printers, biometricReaders };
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
app.use(express.json({ limit: '1mb' }));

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

app.get('/status', async (_req, res) => {
  const cfg = loadConfig();
  const devs = await detectAllDevices();
  const preferredPort = cfg.turnstilePort || (devs.comPorts[0] && devs.comPorts[0].port) || 'COM5';
  const hasCom = devs.comPorts.length > 0;
  const hasReader = devs.biometricReaders.length > 0;

  res.json({
    ok: true,
    online: true,
    version: '2.0.0',
    host: HOST,
    port: PORT,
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
  });
});

app.get('/devices', async (_req, res) => {
  const cfg = loadConfig();
  const devs = await detectAllDevices();
  res.json({
    ok: true,
    comPorts: devs.comPorts,
    printers: devs.printers,
    biometricReaders: devs.biometricReaders,
    config: cfg,
  });
});

async function handleOpenTurnstile(req, res) {
  const cfg = loadConfig();
  const targetPort = String(req.body?.port || cfg.turnstilePort || 'COM5').trim();
  const baudRate = Number(req.body?.baudRate || cfg.baudRate) || 9600;
  const command = String(req.body?.command || cfg.serialCommand || 'OPEN').trim() || 'OPEN';
  const pulseMs = Math.min(5000, Math.max(200, Number(req.body?.pulseMs || cfg.pulseMs) || 600));

  if (!SerialPort) {
    return res.status(500).json({ ok: false, error: 'Modulo serialport no instalado en C:\\\\JSO-Hardware.' });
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
    return res.json({
      ok: true,
      opened: true,
      port: targetPort,
      baudRate,
      command,
      message: 'Pulso "' + command + '" enviado a ' + targetPort + ' ✓',
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      opened: false,
      port: targetPort,
      error: err && err.message ? err.message : 'No se pudo abrir ' + targetPort,
    });
  } finally {
    if (portObj && portObj.isOpen) {
      await new Promise((resolve) => portObj.close(() => resolve()));
    }
  }
}

app.post('/open-turnstile', handleOpenTurnstile);
app.post('/open-gate', handleOpenTurnstile);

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

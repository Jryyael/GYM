import React, { useEffect, useState } from 'react';
import JSZip from 'jszip';
import {
  Barcode,
  Camera,
  CheckCircle2,
  DoorOpen,
  Download,
  FileCode2,
  Fingerprint,
  Monitor,
  Printer,
  ShieldCheck,
} from 'lucide-react';
import {
  getBridgeStatus,
  isNativeWebView2,
  openBridgeTurnstile,
} from '../services/hardwareBridge';
import fingerprintService from '../services/fingerprintService';
import { loadHardwareConfig, saveHardwareConfig } from '../services/hardwareConfigStore';
import { printThermalTicket } from '../services/thermalPrinterService';

export const DESKTOP_APP_ZIP_URL = '/downloads/JSO-Recepcion-Instalador.zip';
export const DESKTOP_APP_ZIP_FILENAME = 'JSO-Recepcion-Instalador.zip';

const HARDWARE_PROFILE_OPTIONS = [
  {
    id: 'base_black_horse',
    label: 'Paquete 1 · Base Black Horse',
    summary: 'U.are.U 4500 + Relé Serial COM5 + Impresora Térmica 58mm',
  },
  {
    id: 'base_plus_facial',
    label: 'Paquete 1 + Paquete 2 (Híbrido)',
    summary: 'Base Black Horse + Módulo Extra de Reconocimiento Facial',
  },
  {
    id: 'facial_extra',
    label: 'Solo Paquete 2 · Terminal Facial',
    summary: 'Solo cámaras / terminales faciales sin drivers U.are.U 4500',
  },
];

export default function LocalBridgeConnectorCard({
  gymConfig,
  theme,
  compact = false,
  compactInstallerOnly = false,
  onSaveHardwareConfig,
}) {
  const nativeMode = isNativeWebView2();
  const [nativeStatus, setNativeStatus] = useState(null);
  const [actionNote, setActionNote] = useState('');
  const [isOpeningGate, setIsOpeningGate] = useState(false);
  const [isPrintingTest, setIsPrintingTest] = useState(false);
  const [isPackagingFacial, setIsPackagingFacial] = useState(false);

  const initialHw = loadHardwareConfig(gymConfig?.hardwareConfig);
  const [selectedPort, setSelectedPort] = useState(
    initialHw?.accessHardware?.portOrEndpoint ||
      gymConfig?.turnstileUsb?.puerto ||
      'COM5'
  );
  const [paperWidth, setPaperWidth] = useState(
    initialHw?.printer?.paperWidth === '80mm' ? '80mm' : '58mm'
  );
  const [hardwareProfile, setHardwareProfile] = useState(
    initialHw?.hardwareProfile || 'base_black_horse'
  );
  const [facialEndpoint, setFacialEndpoint] = useState(
    initialHw?.facialModule?.terminalEndpoint || ''
  );

  const gymId = String(gymConfig?.gym_id || 'default').trim() || 'default';
  const gymName = String(gymConfig?.nombreGym || 'BLACK HORSE').trim() || 'BLACK HORSE';
  const baudRate = Number(initialHw?.accessHardware?.baudRate) || 9600;

  useEffect(() => {
    if (!nativeMode) return undefined;
    let active = true;
    getBridgeStatus().then((st) => {
      if (active && st) {
        setNativeStatus(st);
        if (st.defaultPort && !selectedPort) setSelectedPort(st.defaultPort);
      }
    });
    const unsub = fingerprintService.subscribeEvents({
      onStatus: (st) => {
        if (active && st) setNativeStatus(st);
      },
    });
    return () => {
      active = false;
      unsub();
    };
  }, [nativeMode]);

  const persistProfileSelection = (nextProfile, nextEndpoint = facialEndpoint) => {
    setHardwareProfile(nextProfile);
    const prev = loadHardwareConfig(gymConfig?.hardwareConfig);
    const merged = saveHardwareConfig({
      ...prev,
      hardwareProfile: nextProfile,
      facialModule: {
        ...(prev.facialModule || {}),
        enabled: nextProfile !== 'base_black_horse',
        terminalEndpoint: String(nextEndpoint || '').trim(),
      },
    });
    onSaveHardwareConfig?.(merged);
    const chosen = HARDWARE_PROFILE_OPTIONS.find((opt) => opt.id === nextProfile);
    setActionNote(
      `Perfil de hardware asociado a "${gymName}" (${gymId}): ${chosen?.label || nextProfile}.`
    );
  };

  const handlePortChange = (nextPort) => {
    setSelectedPort(nextPort);
    const prev = loadHardwareConfig(gymConfig?.hardwareConfig);
    saveHardwareConfig({
      ...prev,
      accessHardware: {
        ...prev.accessHardware,
        portOrEndpoint: nextPort,
      },
    });
  };

  const handlePaperWidthChange = (nextWidth) => {
    const clean = nextWidth === '80mm' ? '80mm' : '58mm';
    setPaperWidth(clean);
    const prev = loadHardwareConfig(gymConfig?.hardwareConfig);
    saveHardwareConfig({
      ...prev,
      printer: {
        ...prev.printer,
        paperWidth: clean,
      },
    });
  };

  const handleOpenGateTest = async () => {
    if (isOpeningGate) return;
    setIsOpeningGate(true);
    setActionNote('');
    try {
      const res = await openBridgeTurnstile({
        port: selectedPort || 'COM5',
        baudRate,
        command: initialHw?.accessHardware?.serialCommand || 'OPEN',
        pulseMs: 350,
      });
      setActionNote(
        res?.message ||
          res?.error ||
          (nativeMode
            ? `Pulso enviado a ${selectedPort}.`
            : 'Abre J$O Recepción en tu PC para activar físicamente el torniquete.')
      );
    } finally {
      setIsOpeningGate(false);
    }
  };

  const handlePrintTest = async () => {
    if (isPrintingTest) return;
    setIsPrintingTest(true);
    setActionNote('');
    try {
      const res = await printThermalTicket(
        {
          type: 'prueba',
          gymName,
          subtitle: 'Ticket de Prueba',
          turno: 'Recepción',
          operador: 'Admin',
          metodo: 'Efectivo',
          items: [{ nombre: 'Prueba Impresora Térmica', qty: 1, precioMXN: 0, subtotal: 0 }],
          totalMXN: 0,
        },
        { ...initialHw.printer, paperWidth }
      );
      setActionNote(res?.message || `Ticket de prueba (${paperWidth}) listo.`);
    } finally {
      setIsPrintingTest(false);
    }
  };

  const handleDownloadCustomizedConfig = () => {
    try {
      const appUrl =
        gymId && gymId !== 'default'
          ? `https://gym-tau-puce.vercel.app/gym/${encodeURIComponent(gymId)}/admin`
          : 'https://gym-tau-puce.vercel.app/admin';
      const cfg = {
        appUrl,
        supabaseUrl: import.meta.env.VITE_SUPABASE_URL || 'https://nfuaycfauiozemhqbnhp.supabase.co',
        supabaseAnonKey:
          import.meta.env.VITE_SUPABASE_ANON_KEY ||
          'sb_publishable_Pq2IMmkKtizi2PTqLveGEg_Jp6F9hTF',
        gymId,
        hardwareProfile,
        facialModuleEnabled: hardwareProfile !== 'base_black_horse',
        comPort: selectedPort || 'COM5',
        baudRate,
        pulseMs: 350,
        serialCommand: 'OPEN',
        paperWidth,
        defaultPrinter: initialHw?.printer?.usbDeviceLabel || '',
        syncIntervalSeconds: 10,
      };
      const blob = new Blob([JSON.stringify(cfg, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'appsettings.json';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      setActionNote(
        `Archivo appsettings.json descargado para "${gymName}" (${hardwareProfile}). Cópialo en C:\\JSO-Recepcion\\appsettings.json.`
      );
    } catch (err) {
      setActionNote(err?.message || 'No se pudo generar appsettings.json.');
    }
  };

  const handleDownloadFacialModuleZip = async () => {
    if (isPackagingFacial) return;
    setIsPackagingFacial(true);
    setActionNote('');
    try {
      const zip = new JSZip();
      const facialCfg = {
        module: 'blackhorse-facial-extra',
        gymId,
        gymName,
        hardwareProfile,
        terminalEndpoint: String(facialEndpoint || 'http://192.168.1.201').trim(),
        turnstileComPort: selectedPort || 'COM5',
        baudRate,
        listenPort: 5055,
        driverIsolation: 'no-dpfp-usb',
        supabaseUrl: import.meta.env.VITE_SUPABASE_URL || 'https://nfuaycfauiozemhqbnhp.supabase.co',
        generatedAt: new Date().toISOString(),
      };
      const relayScript = [
        `// BLACK HORSE - Modulo Extra Reconocimiento Facial (${gymName})`,
        `// Puerto independiente HTTP :5055 sin colision con drivers U.are.U 4500`,
        `const http = require('http');`,
        `const fs = require('fs');`,
        `const cfg = JSON.parse(fs.readFileSync(__dirname + '/facial-connector-config.json', 'utf8'));`,
        `const server = http.createServer((req, res) => {`,
        `  if (req.url === '/health') {`,
        `    res.writeHead(200, { 'Content-Type': 'application/json' });`,
        `    return res.end(JSON.stringify({ ok: true, module: cfg.module, gymId: cfg.gymId }));`,
        `  }`,
        `  let body = '';`,
        `  req.on('data', (c) => (body += c));`,
        `  req.on('end', () => {`,
        `    res.writeHead(200, { 'Content-Type': 'application/json' });`,
        `    res.end(JSON.stringify({ ok: true, received: body.length, gymId: cfg.gymId }));`,
        `  });`,
        `});`,
        `server.listen(cfg.listenPort || 5055, '127.0.0.1', () => {`,
        `  console.log('[BLACK HORSE Facial] Escuchando en http://127.0.0.1:' + (cfg.listenPort || 5055));`,
        `});`,
      ].join('\r\n');
      const installBat = [
        `@echo off`,
        `echo Instalando Modulo Extra Facial BLACK HORSE (%~dp0) en C:\\JSO-Facial-Module...`,
        `if not exist "C:\\JSO-Facial-Module" mkdir "C:\\JSO-Facial-Module"`,
        `copy /Y "%~dp0facial-connector-config.json" "C:\\JSO-Facial-Module\\facial-connector-config.json"`,
        `copy /Y "%~dp0facial-bridge-relay.js" "C:\\JSO-Facial-Module\\facial-bridge-relay.js"`,
        `echo Listo: Modulo Facial aislado instalado sin tocar drivers de huella.`,
        `pause`,
      ].join('\r\n');

      zip.file('facial-connector-config.json', JSON.stringify(facialCfg, null, 2));
      zip.file('facial-bridge-relay.js', relayScript);
      zip.file('Instalar-Modulo-Facial.bat', installBat);

      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `BlackHorse-Modulo-Facial-${gymId}.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      setActionNote(
        `Paquete 2 (BlackHorse-Modulo-Facial-${gymId}.zip) descargado para terminales faciales sin mezclar drivers de U.are.U 4500.`
      );
    } catch (err) {
      setActionNote(err?.message || 'No se pudo generar el paquete del módulo facial.');
    } finally {
      setIsPackagingFacial(false);
    }
  };

  const lectorConnected = nativeMode
    ? Boolean(
        nativeStatus?.fingerprintConnected ??
          nativeStatus?.hardware?.lector?.connected ??
          true
      )
    : false;
  const lectorLabel =
    nativeStatus?.readerLabel ||
    nativeStatus?.hardware?.lector?.label ||
    'DigitalPersona U.are.U 4500';
  const detectedPorts = Array.isArray(nativeStatus?.comPorts) ? nativeStatus.comPorts : [];
  const localTemplatesCount = Number(nativeStatus?.enrolledTemplatesCount) || 0;

  return (
    <section
      className={`rounded-2xl border border-neutral-200 bg-white ${
        compact ? 'p-4 sm:p-5' : 'p-5 sm:p-6'
      } space-y-4`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-extrabold text-neutral-950">
            Hardware de Recepción y App de Windows
          </h2>
          <p className="text-xs sm:text-sm text-neutral-600 mt-0.5">
            Estado en vivo de lector biométrico, torniquete serial, escáner de códigos de barras e impresora térmica de mostrador.
          </p>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-900 shrink-0">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
          {nativeMode ? 'J$O Recepción Windows Activo ✓' : 'Instalador Windows Todo-en-Uno'}
        </span>
      </div>

      {/* 1. Estado de Hardware en Tiempo Real (oculto en Turnstile para evitar tarjetas duplicadas) */}
      {!compactInstallerOnly && (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {/* Lector Biométrico */}
        <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-10 w-10 rounded-xl bg-white border border-neutral-200 flex items-center justify-center shrink-0">
              <Fingerprint className="h-5 w-5 text-neutral-900" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-neutral-950 truncate">
                Lector Biométrico (U.are.U 4500)
              </div>
              <div className="text-[11px] text-neutral-600 truncate">
                {lectorLabel}
                {nativeMode ? ` · ${localTemplatesCount} huella(s) .fpt locales` : ''}
              </div>
            </div>
          </div>
          <span
            className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold border ${
              lectorConnected
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                : 'border-neutral-300 bg-white text-neutral-700'
            }`}
          >
            {nativeMode ? (lectorConnected ? 'Conectado' : 'En espera') : 'Nativo Windows'}
          </span>
        </div>

        {/* Control de Torniquete */}
        <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-10 w-10 rounded-xl bg-white border border-neutral-200 flex items-center justify-center shrink-0">
              <DoorOpen className="h-5 w-5 text-neutral-900" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-neutral-950 truncate">
                Control de Torniquete
              </div>
              <div className="flex items-center gap-1.5 mt-0.5">
                <select
                  aria-label="Puerto COM del Torniquete"
                  value={selectedPort}
                  onChange={(e) => handlePortChange(e.target.value)}
                  className="rounded-lg border border-neutral-300 bg-white px-2 py-0.5 text-[11px] font-mono font-bold text-neutral-950"
                >
                  {detectedPorts.map((cp) => (
                    <option key={cp.port} value={cp.port}>
                      {cp.port} ✓
                    </option>
                  ))}
                  {Array.from({ length: 20 }, (_, i) => `COM${i + 1}`)
                    .filter((c) => !detectedPorts.some((d) => d.port === c))
                    .map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                </select>
                <span className="text-[11px] font-mono text-neutral-500">{baudRate} baud</span>
              </div>
            </div>
          </div>
          <button
            type="button"
            disabled={isOpeningGate}
            onClick={handleOpenGateTest}
            className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-950 bg-white px-3 py-1.5 text-xs font-bold text-neutral-950 hover:bg-neutral-950 hover:text-white disabled:opacity-50 transition cursor-pointer shrink-0"
          >
            <DoorOpen className="h-3.5 w-3.5" />
            {isOpeningGate ? 'Abriendo...' : 'Probar Torniquete'}
          </button>
        </div>

        {/* Escáner de Código de Barras */}
        <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-10 w-10 rounded-xl bg-white border border-neutral-200 flex items-center justify-center shrink-0">
              <Barcode className="h-5 w-5 text-neutral-900" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-neutral-950 truncate">
                Escáner de Código de Barras
              </div>
              <div className="text-[11px] text-neutral-600 truncate">
                Modo HID USB / Bluetooth Plug &amp; Play en Mostrador POS
              </div>
            </div>
          </div>
          <span className="shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold border border-emerald-300 bg-emerald-50 text-emerald-800">
            Plug &amp; Play ✓
          </span>
        </div>

        {/* Impresora Térmica */}
        <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-10 w-10 rounded-xl bg-white border border-neutral-200 flex items-center justify-center shrink-0">
              <Printer className="h-5 w-5 text-neutral-900" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-neutral-950 truncate">
                Impresora Térmica ({paperWidth})
              </div>
              <div className="flex items-center gap-1.5 mt-0.5">
                {['58mm', '80mm'].map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => handlePaperWidthChange(w)}
                    className={`rounded-md border px-2 py-0.5 text-[10px] font-mono font-bold cursor-pointer ${
                      paperWidth === w
                        ? 'border-neutral-950 bg-neutral-950 text-white'
                        : 'border-neutral-300 bg-white text-neutral-700'
                    }`}
                  >
                    {w}
                  </button>
                ))}
                <span className="text-[10px] text-neutral-500">Bluetooth / USB Windows</span>
              </div>
            </div>
          </div>
          <button
            type="button"
            disabled={isPrintingTest}
            onClick={handlePrintTest}
            className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3 py-1.5 text-xs font-bold text-neutral-900 hover:border-neutral-950 disabled:opacity-50 transition cursor-pointer shrink-0"
          >
            <Printer className="h-3.5 w-3.5" />
            {isPrintingTest ? 'Preparando...' : 'Imprimir Ticket de Prueba'}
          </button>
        </div>
      </div>
      )}

      {actionNote && (
        <div
          role="status"
          className="rounded-xl border border-neutral-300 bg-neutral-50 px-3.5 py-2 text-xs font-semibold text-neutral-900"
        >
          {actionNote}
        </div>
      )}

      {/* 2. Descargables Modulares Separados por Perfil de Sucursal */}
      <div className="space-y-3">
        <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-extrabold text-neutral-950 flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-[#E10600]" />
              <span>Perfil de Hardware para esta Sucursal ({gymName})</span>
            </div>
            <span className="rounded-full bg-neutral-950 px-2.5 py-0.5 text-[10px] font-mono font-bold text-white">
              gym_id: {gymId}
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
            {HARDWARE_PROFILE_OPTIONS.map((opt) => {
              const selected = hardwareProfile === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => persistProfileSelection(opt.id)}
                  className={`text-left rounded-xl border p-2.5 transition cursor-pointer ${
                    selected
                      ? 'border-[#E10600] bg-white ring-1 ring-[#E10600] shadow-xs'
                      : 'border-neutral-200 bg-white/70 hover:border-neutral-400'
                  }`}
                >
                  <div className="text-xs font-extrabold text-neutral-950">{opt.label}</div>
                  <div className="text-[11px] text-neutral-500 mt-0.5">{opt.summary}</div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {/* Paquete 1: Base Black Horse */}
          <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 flex flex-col justify-between gap-3">
            <div className="space-y-1 text-xs text-neutral-700">
              <div className="inline-flex items-center gap-1.5 rounded bg-neutral-950 px-2 py-0.5 text-[10px] font-black uppercase text-white">
                Paquete 1 · Base Black Horse
              </div>
              <div className="font-extrabold text-neutral-950 flex items-center gap-1.5 pt-1">
                <Monitor className="h-3.5 w-3.5 text-neutral-700" />
                <span>Lector U.are.U 4500 + Relé Serial COM5 + Impresora 58mm</span>
              </div>
              <div>
                1. Descomprime <span className="font-mono font-semibold">{DESKTOP_APP_ZIP_FILENAME}</span> y ejecuta <span className="font-mono font-semibold">Instalar-JSO-Recepcion.bat</span> como Administrador.
              </div>
              <div>
                2. Sin drivers faciales ni cámaras para evitar conflictos USB.
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!compactInstallerOnly && (
                <button
                  type="button"
                  onClick={handleDownloadCustomizedConfig}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs font-bold text-neutral-900 hover:border-neutral-950 transition cursor-pointer"
                >
                  <FileCode2 className="h-3.5 w-3.5 shrink-0" />
                  Config sucursal (.json)
                </button>
              )}

              <a
                href={DESKTOP_APP_ZIP_URL}
                download={DESKTOP_APP_ZIP_FILENAME}
                onClick={() =>
                  setActionNote(
                    'Descargando Paquete 1 (Base Black Horse: JSO-Recepcion-Instalador.zip)... Descomprímelo y ejecuta Instalar-JSO-Recepcion.bat como Administrador.'
                  )
                }
                style={theme?.buttonStyle}
                className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold hover:opacity-90 transition cursor-pointer shadow-xs no-underline"
              >
                <Download className="h-3.5 w-3.5 shrink-0" />
                Descargar Paquete 1 (.zip)
              </a>
            </div>
          </div>

          {/* Paquete 2: Módulo Extra - Reconocimiento Facial */}
          <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 flex flex-col justify-between gap-3">
            <div className="space-y-1.5 text-xs text-neutral-700">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded bg-[#E10600] px-2 py-0.5 text-[10px] font-black uppercase text-white">
                  Paquete 2 · Módulo Extra
                </span>
                <span className="text-[10px] font-bold text-neutral-500">
                  {hardwareProfile === 'base_black_horse' ? 'Opcional (Desactivado)' : 'Activo en sucursal ✓'}
                </span>
              </div>
              <div className="font-extrabold text-neutral-950 flex items-center gap-1.5">
                <Camera className="h-3.5 w-3.5 text-[#E10600]" />
                <span>Conector de Reconocimiento Facial (Terminales / Cámaras)</span>
              </div>
              <p className="text-[11px] text-neutral-600">
                Descargable aparte en carpeta aislada (<span className="font-mono">C:\JSO-Facial-Module</span>) para sucursales con terminal facial sin interferir con el lector de huella.
              </p>
              <input
                type="text"
                value={facialEndpoint}
                onChange={(e) => setFacialEndpoint(e.target.value)}
                onBlur={() => {
                  if (hardwareProfile !== 'base_black_horse') {
                    persistProfileSelection(hardwareProfile, facialEndpoint);
                  }
                }}
                placeholder="IP / Endpoint cámara o terminal facial (ej. http://192.168.1.201)"
                className="w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-[11px] font-mono text-neutral-950 focus:border-[#E10600] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isPackagingFacial}
                onClick={handleDownloadFacialModuleZip}
                className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-950 bg-neutral-950 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-neutral-800 disabled:opacity-50 transition cursor-pointer"
              >
                <Download className="h-3.5 w-3.5 shrink-0" />
                {isPackagingFacial ? 'Empaquetando...' : 'Descargar Paquete 2 Facial (.zip)'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  DoorOpen,
  Download,
  FileCode2,
  Fingerprint,
  Monitor,
  Printer,
} from 'lucide-react';
import {
  getBridgeStatus,
  isNativeWebView2,
  openBridgeTurnstile,
  subscribeBridgeEvents,
} from '../services/hardwareBridge';
import { printThermalTicket } from '../services/thermalPrinterService';

export const DESKTOP_APP_ZIP_URL = '/downloads/JSO-Recepcion-Instalador.zip';
export const DESKTOP_APP_ZIP_FILENAME = 'JSO-Recepcion-Instalador.zip';

export default function LocalBridgeConnectorCard({ gymConfig, theme, compact = false }) {
  const nativeMode = isNativeWebView2();
  const [nativeStatus, setNativeStatus] = useState(null);
  const [actionNote, setActionNote] = useState('');
  const [isOpeningGate, setIsOpeningGate] = useState(false);
  const [isPrintingTest, setIsPrintingTest] = useState(false);

  const gymId = String(gymConfig?.gym_id || 'default').trim() || 'default';
  const gymName = String(gymConfig?.nombreGym || 'J$O GYM').trim() || 'J$O GYM';
  const gatePort =
    gymConfig?.hardwareConfig?.accessHardware?.portOrEndpoint ||
    gymConfig?.turnstileUsb?.puerto ||
    nativeStatus?.defaultPort ||
    'COM5';
  const baudRate = Number(gymConfig?.hardwareConfig?.accessHardware?.baudRate) || 9600;
  const paperWidth = gymConfig?.hardwareConfig?.printer?.paperWidth === '80mm' ? '80mm' : '58mm';

  useEffect(() => {
    if (!nativeMode) return undefined;
    let active = true;
    getBridgeStatus().then((st) => {
      if (active && st) setNativeStatus(st);
    });
    const unsub = subscribeBridgeEvents({
      onStatus: (st) => {
        if (active && st) setNativeStatus(st);
      },
      onError: (err) => {
        if (active && err?.message) setActionNote(err.message);
      },
    });
    return () => {
      active = false;
      unsub();
    };
  }, [nativeMode]);

  const handleOpenGateTest = async () => {
    if (isOpeningGate) return;
    setIsOpeningGate(true);
    setActionNote('');
    try {
      const res = await openBridgeTurnstile({
        port: gatePort,
        baudRate,
        command: gymConfig?.hardwareConfig?.accessHardware?.serialCommand || 'OPEN',
        pulseMs: 350,
      });
      setActionNote(res?.message || res?.error || '');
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
          subtitle: 'Ticket de Prueba Hardware',
          turno: 'Recepción',
          operador: 'Admin',
          metodo: 'Efectivo',
          items: [{ nombre: 'Prueba Impresora Térmica', qty: 1, precioMXN: 0, subtotal: 0 }],
          totalMXN: 0,
        },
        gymConfig?.hardwareConfig?.printer
      );
      setActionNote(res?.message || 'Ticket enviado.');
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
        comPort: gatePort,
        baudRate,
        pulseMs: 350,
        serialCommand: 'OPEN',
        paperWidth,
        defaultPrinter: gymConfig?.hardwareConfig?.printer?.usbDeviceLabel || '',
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
        `Archivo appsettings.json descargado para "${gymName}". Colócalo en C:\\JSO-Recepcion\\appsettings.json.`
      );
    } catch (err) {
      setActionNote(err?.message || 'No se pudo generar appsettings.json.');
    }
  };

  const lectorConnected = nativeMode
    ? Boolean(nativeStatus?.fingerprintConnected ?? nativeStatus?.hardware?.lector?.connected)
    : false;
  const lectorLabel =
    nativeStatus?.readerLabel ||
    nativeStatus?.hardware?.lector?.label ||
    'DigitalPersona U.are.U 4500';

  return (
    <section
      className={`rounded-2xl border border-neutral-200 bg-white ${
        compact ? 'p-4 sm:p-5' : 'p-5 sm:p-6'
      } space-y-4`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-extrabold text-neutral-950">
            J$O Recepción — App Nativa Windows (WebView2 + Hardware Directo)
          </h2>
          <p className="text-xs sm:text-sm text-neutral-600 mt-0.5">
            Programa instalable completo (<span className="font-mono font-semibold">JSO-Recepcion.exe</span>) con acceso directo en Escritorio y Menú Inicio. Ejecuta lector{' '}
            <span className="font-semibold">U.are.U 4500</span>, torniquete <span className="font-mono font-semibold">{gatePort}</span>, tickets térmicos y caché Supabase sin abrir navegador aparte ni puentes en{' '}
            <span className="font-mono">localhost:5000</span>.
          </p>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-900 shrink-0">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
          {nativeMode ? 'App Nativa Windows Activa ✓' : 'Instalador Windows · Actualización limpia'}
        </span>
      </div>

      {/* Estado de hardware nativo */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-lg bg-white border border-neutral-200 flex items-center justify-center shrink-0">
              <Fingerprint className="h-4 w-4 text-neutral-900" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-neutral-950 truncate">Lector Biométrico</div>
              <div className="text-[11px] text-neutral-600 truncate">{lectorLabel}</div>
            </div>
          </div>
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold border ${
              !nativeMode || lectorConnected
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                : 'border-amber-300 bg-amber-50 text-amber-800'
            }`}
          >
            {nativeMode ? (lectorConnected ? 'Conectado' : 'En espera') : 'Nativo DPFP'}
          </span>
        </div>

        <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-lg bg-white border border-neutral-200 flex items-center justify-center shrink-0">
              <DoorOpen className="h-4 w-4 text-neutral-900" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-neutral-950 truncate">
                Torniquete ({gatePort})
              </div>
              <div className="text-[11px] font-mono text-neutral-600 truncate">
                {baudRate} baud · DTR/RTS + OPEN (350ms)
              </div>
            </div>
          </div>
          <span className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold border border-emerald-300 bg-emerald-50 text-emerald-800">
            {nativeMode ? 'Conectado' : 'SerialPort'}
          </span>
        </div>

        <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-lg bg-white border border-neutral-200 flex items-center justify-center shrink-0">
              <Printer className="h-4 w-4 text-neutral-900" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-neutral-950 truncate">Impresora Térmica</div>
              <div className="text-[11px] text-neutral-600 truncate">
                Tickets {paperWidth} + Caché local
              </div>
            </div>
          </div>
          <span className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold border border-neutral-300 bg-white text-neutral-800">
            {nativeMode ? 'Listo' : 'Incluido'}
          </span>
        </div>
      </div>

      {actionNote && (
        <div
          role="status"
          className="rounded-xl border border-neutral-300 bg-neutral-50 px-3.5 py-2 text-xs font-semibold text-neutral-900"
        >
          {actionNote}
        </div>
      )}

      {/* Acciones directas o Descarga de Instalador Todo-en-Uno */}
      <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1 text-xs text-neutral-700">
          <div className="font-extrabold text-neutral-950 flex items-center gap-1.5">
            <Monitor className="h-3.5 w-3.5 text-neutral-700" />
            <span>
              Instalador Windows Todo-en-Uno (<span className="font-mono">{DESKTOP_APP_ZIP_FILENAME}</span>)
            </span>
          </div>
          <div>
            1. Descarga y descomprime <span className="font-mono font-semibold">{DESKTOP_APP_ZIP_FILENAME}</span> (incluye{' '}
            <span className="font-mono">Instalar-JSO-Recepcion.bat</span>, <span className="font-mono">install.ps1</span>,{' '}
            <span className="font-mono">JSO-Recepcion.exe</span> y <span className="font-mono">appsettings.json</span>).
          </div>
          <div>
            2. Ejecuta <span className="font-mono font-semibold">Instalar-JSO-Recepcion.bat</span>: instala WebView2 si falta, configura <span className="font-mono">C:\JSO-Recepcion</span> sin borrar tus datos previos y crea el acceso directo en el Escritorio.
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {nativeMode && (
            <>
              <button
                type="button"
                disabled={isOpeningGate}
                onClick={handleOpenGateTest}
                className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-950 bg-white px-3 py-2 text-xs font-bold text-neutral-950 hover:bg-neutral-950 hover:text-white disabled:opacity-50 transition cursor-pointer"
              >
                <DoorOpen className="h-3.5 w-3.5" />
                {isOpeningGate ? 'Abriendo...' : `Probar Torniquete ${gatePort}`}
              </button>

              <button
                type="button"
                disabled={isPrintingTest}
                onClick={handlePrintTest}
                className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs font-bold text-neutral-900 hover:border-neutral-950 disabled:opacity-50 transition cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5" />
                Ticket de Prueba
              </button>
            </>
          )}

          <button
            type="button"
            onClick={handleDownloadCustomizedConfig}
            className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs font-bold text-neutral-900 hover:border-neutral-950 transition cursor-pointer"
          >
            <FileCode2 className="h-3.5 w-3.5 shrink-0" />
            appsettings.json ({gymId})
          </button>

          <a
            href={DESKTOP_APP_ZIP_URL}
            download={DESKTOP_APP_ZIP_FILENAME}
            onClick={() =>
              setActionNote(
                'Descargando JSO-Recepcion-Instalador.zip... Descomprímelo y ejecuta Instalar-JSO-Recepcion.bat.'
              )
            }
            style={theme?.buttonStyle}
            className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold hover:opacity-90 transition cursor-pointer shadow-xs no-underline"
          >
            <Download className="h-3.5 w-3.5 shrink-0" />
            Descargar Instalador J$O Recepción (.zip)
          </a>
        </div>
      </div>
    </section>
  );
}

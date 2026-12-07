import React, { useState } from 'react';
import {
  CheckCircle2,
  DoorOpen,
  Download,
  FileCode2,
  Fingerprint,
  Monitor,
  Printer,
} from 'lucide-react';

export const DESKTOP_APP_ZIP_URL = '/downloads/JSO-Recepcion-Windows.zip';
export const DESKTOP_APP_ZIP_FILENAME = 'JSO-Recepcion-Windows.zip';

export default function LocalBridgeConnectorCard({ gymConfig, theme, compact = false }) {
  const [downloadNote, setDownloadNote] = useState('');

  const gymId = String(gymConfig?.gym_id || 'default').trim() || 'default';
  const gymName = String(gymConfig?.nombreGym || 'J$O GYM').trim() || 'J$O GYM';
  const gatePort =
    gymConfig?.hardwareConfig?.accessHardware?.portOrEndpoint ||
    gymConfig?.turnstileUsb?.puerto ||
    'COM5';
  const baudRate = Number(gymConfig?.hardwareConfig?.accessHardware?.baudRate) || 9600;
  const paperWidth = gymConfig?.hardwareConfig?.printer?.paperWidth === '80mm' ? '80mm' : '58mm';

  const handleDownloadCustomizedConfig = () => {
    try {
      const cfg = {
        supabaseUrl: import.meta.env.VITE_SUPABASE_URL || 'https://nfuaycfauiozemhqbnhp.supabase.co',
        supabaseAnonKey:
          import.meta.env.VITE_SUPABASE_ANON_KEY ||
          'sb_publishable_Pq2IMmkKtizi2PTqLveGEg_Jp6F9hTF',
        gymId,
        gymSlug: gymId === 'default' ? '' : gymId,
        gymName,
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
      setDownloadNote(
        `Archivo appsettings.json descargado para "${gymName}" (gym_id: ${gymId}). Colócalo junto a JSO-Recepcion.exe.`
      );
    } catch (err) {
      setDownloadNote(err?.message || 'No se pudo generar appsettings.json.');
    }
  };

  return (
    <section
      className={`rounded-2xl border border-neutral-200 bg-white ${
        compact ? 'p-4 sm:p-5' : 'p-5 sm:p-6'
      } space-y-4`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-extrabold text-neutral-950">
            App Nativa de Escritorio J$O Recepción (Windows .NET)
          </h2>
          <p className="text-xs sm:text-sm text-neutral-600 mt-0.5">
            Ejecutable nativo <span className="font-mono font-semibold">JSO-Recepcion.exe</span> sin navegador ni puentes locales: habla directo con el lector{' '}
            <span className="font-semibold">DigitalPersona U.are.U 4500</span>, torniquete serial{' '}
            <span className="font-mono font-semibold">{gatePort}</span>, impresora térmica y Supabase HTTPS.
          </p>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-900 shrink-0">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
          App Nativa Windows · Sin localhost:5000
        </span>
      </div>

      {/* Capacidades nativas integradas */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-lg bg-white border border-neutral-200 flex items-center justify-center shrink-0">
              <Fingerprint className="h-4 w-4 text-neutral-900" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-neutral-950 truncate">
                DigitalPersona One Touch SDK
              </div>
              <div className="text-[11px] text-neutral-600 truncate">
                Enrolamiento 4 toques + 1:N en vivo
              </div>
            </div>
          </div>
          <span className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold border border-emerald-300 bg-emerald-50 text-emerald-800">
            Nativo .NET
          </span>
        </div>

        <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-lg bg-white border border-neutral-200 flex items-center justify-center shrink-0">
              <DoorOpen className="h-4 w-4 text-neutral-900" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-neutral-950 truncate">
                Torniquete CH340 ({gatePort})
              </div>
              <div className="text-[11px] font-mono text-neutral-600 truncate">
                {baudRate} baud · DTR/RTS + OPEN (350ms)
              </div>
            </div>
          </div>
          <span className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold border border-neutral-300 bg-white text-neutral-800">
            SerialPort
          </span>
        </div>

        <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-lg bg-white border border-neutral-200 flex items-center justify-center shrink-0">
              <Printer className="h-4 w-4 text-neutral-900" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-neutral-950 truncate">
                Tickets + 2.º Monitor
              </div>
              <div className="text-[11px] text-neutral-600 truncate">
                Impresión térmica {paperWidth} y pantalla socio
              </div>
            </div>
          </div>
          <span className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold border border-neutral-300 bg-white text-neutral-800">
            Incluido
          </span>
        </div>
      </div>

      {downloadNote && (
        <div
          role="status"
          className="rounded-xl border border-neutral-300 bg-neutral-50 px-3.5 py-2 text-xs font-semibold text-neutral-900"
        >
          {downloadNote}
        </div>
      )}

      {/* Descarga directa de JSO-Recepcion-Windows.zip */}
      <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1 text-xs text-neutral-700">
          <div className="font-extrabold text-neutral-950 flex items-center gap-1.5">
            <Monitor className="h-3.5 w-3.5 text-neutral-700" />
            <span>
              Paquete Windows listo para ejecutar (<span className="font-mono">{DESKTOP_APP_ZIP_FILENAME}</span>)
            </span>
          </div>
          <div>
            1. Descarga y extrae <span className="font-mono font-semibold">{DESKTOP_APP_ZIP_FILENAME}</span> (incluye{' '}
            <span className="font-mono">JSO-Recepcion.exe</span>, las 4 DLLs{' '}
            <span className="font-mono">DPFP*.dll</span> y <span className="font-mono">appsettings.json</span>).
          </div>
          <div>
            2. Cierra el programa viejo (<span className="font-mono">Gimnasio.exe</span>) para liberar{' '}
            <span className="font-mono">{gatePort}</span> y abre <span className="font-mono font-semibold">JSO-Recepcion.exe</span>.
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleDownloadCustomizedConfig}
            className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs font-bold text-neutral-900 hover:border-neutral-950 transition cursor-pointer"
          >
            <FileCode2 className="h-3.5 w-3.5 shrink-0" />
            Configurar appsettings.json ({gymId})
          </button>

          <a
            href={DESKTOP_APP_ZIP_URL}
            download={DESKTOP_APP_ZIP_FILENAME}
            onClick={() =>
              setDownloadNote(
                'Descargando JSO-Recepcion-Windows.zip... Descomprímelo y abre JSO-Recepcion.exe en la PC de recepción.'
              )
            }
            style={theme?.buttonStyle}
            className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold hover:opacity-90 transition cursor-pointer shadow-xs no-underline"
          >
            <Download className="h-3.5 w-3.5 shrink-0" />
            Descargar App de Escritorio J$O Recepción (.zip)
          </a>
        </div>
      </div>
    </section>
  );
}

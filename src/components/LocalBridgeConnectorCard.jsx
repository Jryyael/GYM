import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  DoorOpen,
  Download,
  Fingerprint,
  Printer,
  RefreshCw,
  WifiOff,
} from 'lucide-react';
import {
  getBridgeDevices,
  getBridgeStatus,
  openBridgeTurnstile,
} from '../services/hardwareBridge';
import { printThermalTicket } from '../services/thermalPrinterService';
import { downloadHardwareInstallerZip } from '../utils/hardwareInstallerGenerator';

export default function LocalBridgeConnectorCard({ gymConfig, theme, compact = false }) {
  const [status, setStatus] = useState(null);
  const [devices, setDevices] = useState({ comPorts: [], printers: [], biometricReaders: [] });
  const [isChecking, setIsChecking] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isOpeningGate, setIsOpeningGate] = useState(false);
  const [isPrintingTest, setIsPrintingTest] = useState(false);
  const [actionFeedback, setActionFeedback] = useState('');

  const refreshBridgeStatus = useCallback(async () => {
    setIsChecking(true);
    try {
      const res = await getBridgeStatus();
      setStatus(res);
      if (res?.online) {
        const devRes = await getBridgeDevices().catch(() => null);
        setDevices({
          comPorts: devRes?.comPorts?.length ? devRes.comPorts : res.comPorts || [],
          printers: devRes?.printers?.length ? devRes.printers : res.printers || [],
          biometricReaders: devRes?.biometricReaders?.length
            ? devRes.biometricReaders
            : res.biometricReaders || [],
        });
      }
      return res;
    } finally {
      setIsChecking(false);
    }
  }, []);

  useEffect(() => {
    refreshBridgeStatus();
    const intervalMs =
      status?.online && status?.hardware?.lector?.connected ? 8000 : 2000;
    const timer = setInterval(refreshBridgeStatus, intervalMs);
    return () => clearInterval(timer);
  }, [refreshBridgeStatus, status?.online, status?.hardware?.lector?.connected]);

  const gatePort =
    gymConfig?.hardwareConfig?.accessHardware?.portOrEndpoint ||
    status?.hardware?.torniquete?.port ||
    devices.comPorts[0]?.port ||
    'COM5';
  const baudRate =
    Number(gymConfig?.hardwareConfig?.accessHardware?.baudRate) || 9600;
  const serialCommand =
    gymConfig?.hardwareConfig?.accessHardware?.serialCommand || 'OPEN';

  const handleDownloadInstaller = async () => {
    if (isDownloading) return;
    setIsDownloading(true);
    setActionFeedback('');
    try {
      const res = await downloadHardwareInstallerZip(gymConfig || {});
      setActionFeedback(
        res.ok
          ? 'Instalador JSO-Hardware-Setup.zip descargado. Descomprímelo y ejecuta Instalar-JSO-TodoEnUno.bat como Administrador.'
          : 'No se pudo iniciar la descarga.'
      );
    } catch (err) {
      setActionFeedback(err?.message || 'Error generando JSO-Hardware-Setup.zip.');
    } finally {
      setIsDownloading(false);
    }
  };

  const handleOpenGateTest = async () => {
    if (isOpeningGate) return;
    setIsOpeningGate(true);
    setActionFeedback('');
    try {
      const res = await openBridgeTurnstile({
        port: gatePort,
        baudRate,
        command: serialCommand,
        pulseMs: Number(gymConfig?.hardwareConfig?.accessHardware?.pulseMs) || 600,
        reason: 'Probar Torniquete Ahora',
      });
      setActionFeedback(res.message || res.error || '');
      refreshBridgeStatus();
    } finally {
      setIsOpeningGate(false);
    }
  };

  const handlePrintTestTicket = async () => {
    if (isPrintingTest) return;
    setIsPrintingTest(true);
    setActionFeedback('');
    try {
      const res = await printThermalTicket(
        {
          type: 'prueba',
          gymName: gymConfig?.nombreGym || 'J$O',
          subtitle: 'Ticket de Prueba Hardware',
          turno: 'Recepción',
          operador: 'Admin',
          metodo: 'Efectivo',
          items: [
            { nombre: 'Prueba Impresora Térmica', qty: 1, precioMXN: 0, subtotal: 0 },
          ],
          totalMXN: 0,
        },
        gymConfig?.hardwareConfig?.printer
      );
      setActionFeedback(res.message || 'Ticket de prueba enviado.');
    } finally {
      setIsPrintingTest(false);
    }
  };

  const bridgeOnline = Boolean(status?.online);
  const lectorConnected = Boolean(status?.hardware?.lector?.connected);
  const lectorLabel =
    devices.biometricReaders[0] ||
    status?.hardware?.lector?.label ||
    'DigitalPersona U.are.U 4500';
  const gateConnected = Boolean(status?.hardware?.torniquete?.connected);
  const defaultPrinterName =
    gymConfig?.hardwareConfig?.printer?.usbDeviceLabel ||
    devices.printers.find((p) => p.isDefault)?.name ||
    devices.printers[0]?.name ||
    '';

  return (
    <section
      className={`rounded-2xl border border-neutral-200 bg-white ${
        compact ? 'p-4 sm:p-5' : 'p-5 sm:p-6'
      } space-y-4`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-extrabold text-neutral-950">
            Instalador Todo-en-Uno y Puente PC Recepción
          </h2>
          <p className="text-xs sm:text-sm text-neutral-600 mt-0.5">
            Conecta automáticamente lectores biométricos, puertos COM de torniquete e impresoras térmicas en <span className="font-mono font-semibold">http://127.0.0.1:5000</span> con auto-instalación de Node.js, exclusión de Windows Defender e inicio oculto.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${
              bridgeOnline
                ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                : 'border-neutral-300 bg-neutral-100 text-neutral-700'
            }`}
          >
            {bridgeOnline ? (
              <>
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                Puente PC Activo ({devices.comPorts.length} COM · {devices.printers.length} Impr.)
              </>
            ) : (
              <>
                <WifiOff className="h-3.5 w-3.5 text-neutral-500" />
                Sin conector en PC
              </>
            )}
          </span>
        </div>
      </div>

      {/* Estado en vivo de Lector, Torniquete e Impresora */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-lg bg-white border border-neutral-200 flex items-center justify-center shrink-0">
              <Fingerprint className="h-4 w-4 text-neutral-900" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-neutral-950 truncate">
                Lector Biométrico
              </div>
              <div className="text-[11px] text-neutral-600 truncate">{lectorLabel}</div>
            </div>
          </div>
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold border ${
              lectorConnected
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                : 'border-red-200 bg-red-50 text-red-700'
            }`}
          >
            {lectorConnected ? 'Conectado' : 'En espera'}
          </span>
        </div>

        <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-lg bg-white border border-neutral-200 flex items-center justify-center shrink-0">
              <DoorOpen className="h-4 w-4 text-neutral-900" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-neutral-950 truncate">
                Torniquete Serial
              </div>
              <div className="text-[11px] font-mono text-neutral-600 truncate">
                {gatePort} · {baudRate} baud · {serialCommand}
              </div>
            </div>
          </div>
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold border ${
              gateConnected
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                : 'border-neutral-300 bg-white text-neutral-700'
            }`}
          >
            {gateConnected ? 'Detectado' : 'Sin COM'}
          </span>
        </div>

        <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-lg bg-white border border-neutral-200 flex items-center justify-center shrink-0">
              <Printer className="h-4 w-4 text-neutral-900" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-neutral-950 truncate">
                Impresora Térmica
              </div>
              <div className="text-[11px] text-neutral-600 truncate">
                {defaultPrinterName || 'Driver USB Windows / Sistema'}
              </div>
            </div>
          </div>
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold border ${
              devices.printers.length > 0
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                : 'border-neutral-300 bg-white text-neutral-700'
            }`}
          >
            {devices.printers.length > 0 ? `${devices.printers.length} detect.` : 'Sistema'}
          </span>
        </div>
      </div>

      {actionFeedback && (
        <div
          role="status"
          className="rounded-xl border border-neutral-300 bg-neutral-50 px-3.5 py-2 text-xs font-semibold text-neutral-900"
        >
          {actionFeedback}
        </div>
      )}

      {/* Descarga Todo-en-Uno (JSO-Hardware-Setup.zip) + Pruebas directas */}
      <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1 text-xs text-neutral-700">
          <div className="font-extrabold text-neutral-950">
            Instalador Automático Windows (<span className="font-mono">JSO-Hardware-Setup.zip</span>)
          </div>
          <div>
            1. Descarga y extrae <span className="font-mono font-semibold">JSO-Hardware-Setup.zip</span> (incluye{' '}
            <span className="font-mono">Instalar-JSO-TodoEnUno.bat</span>,{' '}
            <span className="font-mono">setup.ps1</span>, <span className="font-mono">bridge.js</span> y{' '}
            <span className="font-mono">LEEME.txt</span>).
          </div>
          <div>
            2. Haz doble clic en <span className="font-mono font-semibold">Instalar-JSO-TodoEnUno.bat</span> y acepta permisos de Administrador (UAC).
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={isChecking}
            onClick={refreshBridgeStatus}
            className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs font-bold text-neutral-900 hover:border-neutral-950 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isChecking ? 'animate-spin' : ''}`} />
            Verificar estado
          </button>

          <button
            type="button"
            disabled={isOpeningGate}
            onClick={handleOpenGateTest}
            className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-950 bg-white px-3 py-2 text-xs font-bold text-neutral-950 hover:bg-neutral-950 hover:text-white disabled:opacity-50 transition cursor-pointer"
          >
            <DoorOpen className="h-3.5 w-3.5" />
            {isOpeningGate ? 'Abriendo...' : 'Probar Torniquete Ahora'}
          </button>

          <button
            type="button"
            disabled={isPrintingTest}
            onClick={handlePrintTestTicket}
            className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs font-bold text-neutral-900 hover:border-neutral-950 disabled:opacity-50 transition cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" />
            Imprimir Ticket de Prueba
          </button>

          <button
            type="button"
            disabled={isDownloading}
            onClick={handleDownloadInstaller}
            style={theme?.buttonStyle}
            className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold hover:opacity-90 disabled:opacity-50 transition cursor-pointer shadow-xs"
          >
            <Download className="h-3.5 w-3.5 shrink-0" />
            {isDownloading
              ? 'Generando .zip...'
              : 'Descargar Instalador Completo de Hardware (.zip)'}
          </button>
        </div>
      </div>
    </section>
  );
}

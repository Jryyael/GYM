import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  DoorOpen,
  Download,
  Fingerprint,
  RefreshCw,
  WifiOff,
} from 'lucide-react';
import {
  getBridgeStatus,
  openBridgeGate,
} from '../services/hardwareBridge';

export default function LocalBridgeConnectorCard({ theme, compact = false }) {
  const [status, setStatus] = useState(null);
  const [isChecking, setIsChecking] = useState(false);
  const [isOpeningGate, setIsOpeningGate] = useState(false);
  const [actionFeedback, setActionFeedback] = useState('');

  const refreshBridgeStatus = useCallback(async () => {
    setIsChecking(true);
    try {
      const res = await getBridgeStatus();
      setStatus(res);
      return res;
    } finally {
      setIsChecking(false);
    }
  }, []);

  useEffect(() => {
    refreshBridgeStatus();
    const timer = setInterval(refreshBridgeStatus, 15000);
    return () => clearInterval(timer);
  }, [refreshBridgeStatus]);

  const handleOpenGateTest = async () => {
    if (isOpeningGate) return;
    setIsOpeningGate(true);
    setActionFeedback('');
    try {
      const res = await openBridgeGate({ port: status?.hardware?.torniquete?.port || 'COM5' });
      setActionFeedback(res.message || res.error || '');
      refreshBridgeStatus();
    } finally {
      setIsOpeningGate(false);
    }
  };

  const bridgeOnline = Boolean(status?.online);
  const lectorConnected = Boolean(status?.hardware?.lector?.connected);
  const lectorLabel = status?.hardware?.lector?.label || 'U.are.U 4500';
  const gateConnected = Boolean(status?.hardware?.torniquete?.connected);
  const gatePort = status?.hardware?.torniquete?.port || 'COM5';

  return (
    <section
      className={`rounded-2xl border border-neutral-200 bg-white ${
        compact ? 'p-4 sm:p-5' : 'p-5 sm:p-6'
      } space-y-4`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-extrabold text-neutral-950">
            Conector PC Recepción (JSO Hardware Agent)
          </h2>
          <p className="text-xs sm:text-sm text-neutral-600 mt-0.5">
            Agente instalable de Windows en <span className="font-mono font-semibold">http://localhost:5000</span> y <span className="font-mono font-semibold">ws://localhost:5000</span> para lector U.are.U 4500, torniquete COM5, impresora y escáner USB.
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
                Puente PC Activo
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

      {/* Estado en vivo de Lector y Torniquete */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
            className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold border ${
              lectorConnected
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                : 'border-red-200 bg-red-50 text-red-700'
            }`}
          >
            {lectorConnected ? 'Conectado' : 'Desconectado'}
          </span>
        </div>

        <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-lg bg-white border border-neutral-200 flex items-center justify-center shrink-0">
              <DoorOpen className="h-4 w-4 text-neutral-900" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-neutral-950 truncate">
                Torniquete Serial Arduino
              </div>
              <div className="text-[11px] font-mono text-neutral-600 truncate">
                {gatePort} · 9600 baudios
              </div>
            </div>
          </div>
          <span
            className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold border ${
              gateConnected
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                : 'border-red-200 bg-red-50 text-red-700'
            }`}
          >
            {gateConnected ? 'Conectado' : 'Desconectado'}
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

      {/* Descarga directa .exe + botones de prueba */}
      <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1 text-xs text-neutral-700">
          <div className="font-extrabold text-neutral-950">
            Instalador Clásico de Windows x64 (con drivers DPFP incluidos e inicio automático)
          </div>
          <div>1. Descarga y ejecuta <span className="font-mono font-semibold">JSO-Hardware-Setup.exe</span>.</div>
          <div>2. Se minimizará en la bandeja del sistema e iniciará automáticamente con Windows.</div>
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
            {isOpeningGate ? 'Abriendo...' : `Abrir Torniquete (${gatePort})`}
          </button>

          <a
            href="/JSO-Hardware-Setup.exe"
            download="JSO-Hardware-Setup.exe"
            style={theme?.buttonStyle}
            className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold hover:opacity-90 transition cursor-pointer shadow-xs"
          >
            <Download className="h-3.5 w-3.5 shrink-0" />
            Descargar Instalador J$O (.exe)
          </a>
        </div>
      </div>
    </section>
  );
}

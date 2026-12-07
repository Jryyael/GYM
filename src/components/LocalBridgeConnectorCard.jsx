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
    const intervalMs =
      status?.online && status?.hardware?.lector?.connected ? 8000 : 2000;
    const timer = setInterval(refreshBridgeStatus, intervalMs);
    return () => clearInterval(timer);
  }, [refreshBridgeStatus, status?.online, status?.hardware?.lector?.connected]);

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
            Conector PC Recepción (Puente Limpio PowerShell + Auto-inicio)
          </h2>
          <p className="text-xs sm:text-sm text-neutral-600 mt-0.5">
            Puente nativo en PowerShell en <span className="font-mono font-semibold">http://localhost:5000</span> para lector DigitalPersona U.are.U 4500 y torniquete COM5 (sin <span className="font-mono">.exe</span> sin firmar ni bloqueos de Windows Defender).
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

      {/* Descarga limpia capture.ps1 + .bat de auto-inicio (shell:startup, sin falsos positivos AV) */}
      <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1 text-xs text-neutral-700">
          <div className="font-extrabold text-neutral-950">
            Paquete Limpio para Windows (<span className="font-mono">JSO-Puente-Windows.zip</span>)
          </div>
          <div>1. Descarga y descomprime <span className="font-mono font-semibold">JSO-Puente-Windows.zip</span> (contiene <span className="font-mono">capture.ps1</span> + <span className="font-mono">.bat</span> sin <span className="font-mono">.exe</span>).</div>
          <div>2. Ejecuta <span className="font-mono font-semibold">Instalar-Puente-JSO.bat</span> para registrar el inicio en <span className="font-mono">shell:startup</span> sin bloqueos de Windows Defender.</div>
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
            href="/capture.ps1"
            download="capture.ps1"
            className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs font-bold text-neutral-900 hover:border-neutral-950 transition cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 shrink-0" />
            capture.ps1
          </a>

          <a
            href="/JSO-Puente-Windows.zip"
            download="JSO-Puente-Windows.zip"
            style={theme?.buttonStyle}
            className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold hover:opacity-90 transition cursor-pointer shadow-xs"
          >
            <Download className="h-3.5 w-3.5 shrink-0" />
            Descargar Puente (.zip)
          </a>
        </div>
      </div>
    </section>
  );
}

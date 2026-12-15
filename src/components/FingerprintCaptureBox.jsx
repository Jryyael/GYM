import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Check, Fingerprint, RotateCcw, Usb, X } from 'lucide-react';
import { backendSync } from '../services/apiClient';
import {
  captureBridgeFingerprint,
  deleteNativeMemberFingerprint,
  getBridgeStatus,
  isNativeWebView2,
  setBridgeListenerMode,
  subscribeBridgeEvents,
} from '../services/hardwareBridge';

const TOTAL_ENROLL_STEPS = 4;
const DEFAULT_MESSAGE = 'Presiona "Capturar huella" para iniciar lectura física en U.are.U 4500 (4 toques).';

function resolveBiometricReaderName(rawPort = '') {
  const clean = String(rawPort || '').trim();
  if (!clean || /^auto$/i.test(clean) || /^com\d+$/i.test(clean)) {
    return 'DigitalPersona U.are.U 4500';
  }
  return clean;
}

function notifyEnrollmentActive(active) {
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('jso:enrollment-active', { detail: { active } }));
    }
  } catch {
    // ignore
  }
}

export default function FingerprintCaptureBox({
  value = '',
  memberId = '',
  usbReader,
  existingMembers = [],
  theme,
  onChange,
  onProbeUsb,
  compact = false,
}) {
  const activePort = resolveBiometricReaderName(usbReader?.puerto);
  const [bridgeLectorConnected, setBridgeLectorConnected] = useState(() => isNativeWebView2());
  const [bridgeLectorLabel, setBridgeLectorLabel] = useState('DigitalPersona U.are.U 4500');
  const usbConnected = bridgeLectorConnected || isNativeWebView2() || Boolean(usbReader?.conectado);

  const [step, setStep] = useState(value ? TOTAL_ENROLL_STEPS : 0);
  const [featuresNeeded, setFeaturesNeeded] = useState(value ? 0 : TOTAL_ENROLL_STEPS);
  const [isReading, setIsReading] = useState(false);
  const [statusMessage, setStatusMessage] = useState(
    value ? 'Huella registrada correctamente ✓' : DEFAULT_MESSAGE
  );
  const [hardwareNote, setHardwareNote] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const abortRef = useRef(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    getBridgeStatus().then((st) => {
      if (!mountedRef.current) return;
      if (st?.online) {
        setBridgeLectorConnected(Boolean(st.hardware?.lector?.connected));
        setBridgeLectorLabel(st.hardware?.lector?.label || 'U.are.U 4500');
      }
    });
    return () => {
      mountedRef.current = false;
      if (abortRef.current) {
        abortRef.current.abort();
      }
    };
  }, []);

  useEffect(() => {
    if (!isReading) {
      if (value) {
        setStep(TOTAL_ENROLL_STEPS);
        setFeaturesNeeded(0);
        setStatusMessage('Huella vinculada ✓ (100%)');
      } else if (step >= TOTAL_ENROLL_STEPS) {
        setStep(0);
        setFeaturesNeeded(TOTAL_ENROLL_STEPS);
        setStatusMessage(DEFAULT_MESSAGE);
      }
    }
  }, [value]);

  const abortCapture = (silent = false) => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    if (!silent && mountedRef.current) {
      setIsReading(false);
      setStep(value ? TOTAL_ENROLL_STEPS : 0);
      setFeaturesNeeded(value ? 0 : TOTAL_ENROLL_STEPS);
      setStatusMessage(value ? 'Huella registrada correctamente ✓' : 'Lectura cancelada.');
    }
  };

  const handleReset = () => {
    abortCapture(true);
    if (memberId) deleteNativeMemberFingerprint(memberId);
    setStep(0);
    setFeaturesNeeded(TOTAL_ENROLL_STEPS);
    setIsReading(false);
    setErrorMsg('');
    setHardwareNote('');
    setStatusMessage('Huella reiniciada. Presiona "Capturar huella" para leer 4 toques.');
    onChange?.('', activePort, null);
  };

  const handleProbeUsb = async () => {
    if (isReading) return;
    setErrorMsg('');
    const bridgeStatus = await getBridgeStatus();
    if (!mountedRef.current) return;
    if (bridgeStatus?.online) {
      const lectorOn = Boolean(bridgeStatus.hardware?.lector?.connected);
      const label = bridgeStatus.hardware?.lector?.label || 'U.are.U 4500';
      setBridgeLectorConnected(lectorOn);
      setBridgeLectorLabel(label);
      if (lectorOn) {
        setHardwareNote(`Conector PC activo: ${label} conectado ✓`);
        return;
      }
    }
    const res = await onProbeUsb?.(activePort);
    if (!mountedRef.current) return;
    if (res?.conectado) {
      setHardwareNote(res.mensaje || `Lector DigitalPersona conectado (${res.puerto || activePort}).`);
    } else {
      setErrorMsg(
        res?.mensaje ||
          'No se detectó el lector DigitalPersona U.are.U 4500. Verifica USB y abre J$O Recepción.'
      );
    }
  };

  const startPhysicalCapture = async () => {
    if (isReading) return;
    abortCapture(true);

    const controller = new AbortController();
    abortRef.current = controller;

    setStep(0);
    setFeaturesNeeded(TOTAL_ENROLL_STEPS);
    setIsReading(true);
    setErrorMsg('');
    setHardwareNote('');
    setStatusMessage('Coloca el dedo en el lector U.are.U 4500 (toque 1 de 4)...');
    notifyEnrollmentActive(true);
    setBridgeListenerMode('enroll').catch(() => {});

    const unsubEvents = subscribeBridgeEvents({
      onScan: (evt) => {
        if (!mountedRef.current || controller.signal.aborted || evt?.mode !== 'enroll') return;
        const hasFn = evt.featuresNeeded !== undefined && evt.featuresNeeded !== null;
        const rawNeeded = hasFn
          ? Math.max(0, Math.min(TOTAL_ENROLL_STEPS, Number(evt.featuresNeeded)))
          : null;
        const resolvedStep =
          rawNeeded !== null
            ? TOTAL_ENROLL_STEPS - rawNeeded
            : Math.min(TOTAL_ENROLL_STEPS, Math.max(0, Number(evt.step ?? evt.progress) || 0));

        if (evt.type === 'retry') {
          setStep(resolvedStep);
          setFeaturesNeeded(rawNeeded !== null ? rawNeeded : TOTAL_ENROLL_STEPS - resolvedStep);
          setStatusMessage(
            evt.message || 'Toma movida, vuelve a apoyar el mismo dedo sin deslizarlo'
          );
          return;
        }
        setStep(resolvedStep);
        setFeaturesNeeded(rawNeeded !== null ? rawNeeded : TOTAL_ENROLL_STEPS - resolvedStep);
        if (resolvedStep > 0) {
          setStatusMessage(
            resolvedStep >= TOTAL_ENROLL_STEPS
              ? 'Huella vinculada ✓ (100%)'
              : evt.message || `Lectura ${resolvedStep} de ${TOTAL_ENROLL_STEPS} capturada ✓ Coloca el dedo nuevamente...`
          );
          setHardwareNote(
            `Enrolamiento biométrico ${resolvedStep}/${TOTAL_ENROLL_STEPS} (DPFP Template)`
          );
        } else if (evt.message) {
          setStatusMessage(evt.message);
        }
      },
    });

    // 1) Captura nativa de 4 toques reales (DPFP.Template) en J$O Recepción
    let bridgeCap;
    try {
      bridgeCap = await captureBridgeFingerprint({
        memberId,
        signal: controller.signal,
      });
    } finally {
      unsubEvents();
      notifyEnrollmentActive(false);
      setBridgeListenerMode('verify').catch(() => {});
    }

    if (!mountedRef.current || controller.signal.aborted || bridgeCap?.aborted) {
      setIsReading(false);
      return;
    }

    const validBridgeTpl = String(bridgeCap?.template || '').trim();
    if (bridgeCap?.ok && validBridgeTpl.length > 20) {
      abortRef.current = null;
      setIsReading(false);
      setBridgeLectorConnected(true);
      const nextHuellaId =
        memberId || bridgeCap.huellaId || `FP-${Date.now().toString().slice(-6)}`;
      setStep(TOTAL_ENROLL_STEPS);
      setFeaturesNeeded(0);
      setStatusMessage('Huella vinculada ✓ (100%)');
      setHardwareNote(`Plantilla binaria DPFP (.fpt) vinculada a ${nextHuellaId}.`);
      onChange?.(nextHuellaId, bridgeLectorLabel || activePort, {
        huellaTemplate: validBridgeTpl,
        huellaFpHash: bridgeCap.fpHash || '',
        huellaFormat: bridgeCap.format || 'DPFP_TEMPLATE',
        savedToDb: false,
      });
      return;
    }

    // Si el conector PC está en línea pero rechazó/expiró la captura, mostrar error real sin falsos positivos
    if (!bridgeCap?.unreachable) {
      abortRef.current = null;
      setIsReading(false);
      setStep(0);
      setFeaturesNeeded(TOTAL_ENROLL_STEPS);
      setErrorMsg(bridgeCap?.error || 'No se completó la captura en U.are.U 4500.');
      setStatusMessage('Captura interrumpida.');
      return;
    }

    setStep(0);
    setFeaturesNeeded(TOTAL_ENROLL_STEPS);
    setStatusMessage('Conector PC no detectado; intentando puente heredado...');

    const finalRes = await backendSync.captureFingerprintStream({
      memberId,
      puerto: activePort,
      timeoutMs: 30000,
      signal: controller.signal,
      onEvent: (evt) => {
        if (!mountedRef.current || controller.signal.aborted || !evt) return;

        if (evt.ok === false || evt.type === 'error') {
          const msg =
            evt?.error?.message ||
            evt?.error ||
            'No se pudo conectar con el lector DigitalPersona.';
          setErrorMsg(typeof msg === 'string' ? msg : 'No se pudo conectar con el lector DigitalPersona.');
          setStatusMessage('Captura interrumpida: error en el lector físico.');
          setStep(0);
          setFeaturesNeeded(TOTAL_ENROLL_STEPS);
          return;
        }

        if (evt.type === 'ready') {
          setStatusMessage(evt.mensaje || 'Lector encendido. Coloca el dedo (1 de 4)...');
          setHardwareNote(
            `${evt.puerto || activePort} (${evt.priority || 'Low'} · ${evt.sdkKind || 'DPFP'})`
          );
          return;
        }

        if (evt.type === 'retry') {
          setStatusMessage(
            evt.message || 'Toma movida, vuelve a apoyar el mismo dedo sin deslizarlo'
          );
          return;
        }

        if (evt.type === 'step' && evt.step) {
          const s = Math.min(TOTAL_ENROLL_STEPS, Math.max(0, Number(evt.step)));
          setStep(s);
          setFeaturesNeeded(TOTAL_ENROLL_STEPS - s);
          setStatusMessage(
            evt.mensaje || `Lectura ${s} de ${TOTAL_ENROLL_STEPS} capturada ✓ Coloca el dedo nuevamente...`
          );
          setHardwareNote(
            `Lectura física ${s}/${TOTAL_ENROLL_STEPS} (${evt.puerto || activePort} · ${evt.quality || 'Good'})`
          );
          return;
        }

        if (evt.type === 'complete' || evt.completado) {
          setStep(TOTAL_ENROLL_STEPS);
          setFeaturesNeeded(0);
          setStatusMessage(evt.mensaje || 'Huella registrada correctamente ✓');
          setHardwareNote(
            evt.savedToDb
              ? `Plantilla consolidada y guardada en base de datos (${evt.huellaId}).`
              : `Lectura ${TOTAL_ENROLL_STEPS}/${TOTAL_ENROLL_STEPS} consolidada (${evt.huellaId}).`
          );
        }
      },
    });

    if (!mountedRef.current || controller.signal.aborted || finalRes?.aborted) {
      setIsReading(false);
      return;
    }

    abortRef.current = null;
    setIsReading(false);

    const legacyTpl = String(finalRes?.templateBase64 || '').trim();
    if (!finalRes || finalRes.ok !== true || legacyTpl.length <= 20) {
      const realErr =
        finalRes?.error?.message ||
        (typeof finalRes?.error === 'string' ? finalRes.error : '') ||
        finalRes?.mensaje ||
        'No se pudo conectar con el lector DigitalPersona (servidor local o sensor sin respuesta).';
      setStep(0);
      setFeaturesNeeded(TOTAL_ENROLL_STEPS);
      setErrorMsg(realErr);
      setStatusMessage('Captura interrumpida: error en el lector físico.');
      return;
    }

    setStep(TOTAL_ENROLL_STEPS);
    setFeaturesNeeded(0);
    onChange?.(memberId || finalRes.huellaId, finalRes.puerto || activePort, {
      huellaTemplate: legacyTpl,
      huellaFpHash: finalRes.fpHash || '',
      huellaFormat: finalRes.format || finalRes.sdkKind || 'DPFP_TEMPLATE',
      savedToDb: Boolean(finalRes.savedToDb),
    });
  };

  const progressPercent = Math.min(100, Math.round((step / TOTAL_ENROLL_STEPS) * 100));
  const isCompleted = step >= TOTAL_ENROLL_STEPS && Boolean(value);

  return (
    <div
      className={`rounded-xl border border-neutral-200 bg-neutral-50 ${
        compact ? 'p-3.5' : 'p-4'
      } space-y-3`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-bold uppercase tracking-wider text-neutral-950">
          Capturar / Vincular Huella en Lector
        </div>
        <span
          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-mono font-bold ${
            usbConnected
              ? 'border-neutral-950 bg-neutral-950 text-white'
              : 'border-neutral-400 bg-white text-neutral-800'
          }`}
        >
          <Usb className="h-3 w-3" />
          {usbConnected ? `${activePort} ✓` : 'DigitalPersona: Sin conexión'}
        </span>
      </div>

      {/* Visual Icon + Real Step Status + 0 -> 33 -> 66 -> 100 Progress Bar */}
      <div className="flex items-center gap-3">
        <div
          className={`h-11 w-11 shrink-0 rounded-xl border flex items-center justify-center transition ${
            isCompleted
              ? 'border-neutral-950 bg-neutral-950 text-white'
              : isReading
              ? 'border-neutral-950 bg-white text-neutral-950 animate-pulse'
              : errorMsg
              ? 'border-neutral-950 border-dashed bg-neutral-200 text-neutral-950'
              : 'border-neutral-300 bg-white text-neutral-400'
          }`}
        >
          {isCompleted ? (
            <Check className="h-5 w-5" />
          ) : errorMsg ? (
            <AlertCircle className="h-5 w-5" />
          ) : (
            <Fingerprint className="h-5 w-5" />
          )}
        </div>

        <div className="flex-1 min-w-0 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-neutral-950 truncate">{statusMessage}</span>
            <span className="font-mono font-bold text-neutral-950 shrink-0">
              {progressPercent}%
            </span>
          </div>

          <div className="h-2.5 w-full rounded-full bg-neutral-200 overflow-hidden">
            <div
              className="h-full bg-neutral-950 transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-[11px] text-neutral-600 font-mono">
            <span>
              Lectura {step}/{TOTAL_ENROLL_STEPS}
              {isReading && featuresNeeded > 0 ? ` · Faltan ${featuresNeeded}` : ''}
            </span>
            <span>{value ? `ID: ${value}` : 'Sin huella'}</span>
          </div>
        </div>
      </div>

      {hardwareNote && !errorMsg && (
        <div className="text-[11px] text-neutral-600 font-medium">{hardwareNote}</div>
      )}

      {errorMsg && (
        <div className="rounded-lg border border-neutral-950 border-dashed bg-white px-3 py-2 text-xs font-semibold text-neutral-950">
          {errorMsg}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={startPhysicalCapture}
          disabled={isReading}
          style={!isReading ? theme?.buttonStyle : undefined}
          className={`flex-1 min-w-[160px] rounded-xl px-3.5 py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
            isReading
              ? 'bg-neutral-300 text-neutral-700 cursor-not-allowed opacity-75'
              : 'hover:opacity-90'
          }`}
        >
          <Fingerprint className={`h-3.5 w-3.5 ${isReading ? 'animate-pulse' : ''}`} />
          {isReading ? 'Esperando dedo físico...' : 'Capturar huella'}
        </button>

        {isReading && (
          <button
            type="button"
            onClick={() => abortCapture(false)}
            className="rounded-xl border border-neutral-950 bg-white px-3 py-2 text-xs font-semibold text-neutral-950 hover:bg-neutral-100 inline-flex items-center gap-1 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" /> Cancelar lectura
          </button>
        )}

        <button
          type="button"
          onClick={handleReset}
          disabled={isReading}
          className="rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs font-semibold text-neutral-800 hover:border-neutral-950 disabled:opacity-50 inline-flex items-center gap-1 cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Reiniciar
        </button>

        {onProbeUsb && (
          <button
            type="button"
            onClick={handleProbeUsb}
            disabled={isReading}
            className="rounded-xl border border-neutral-200 bg-white px-2.5 py-2 text-[11px] font-semibold text-neutral-600 hover:text-neutral-950 disabled:opacity-50 cursor-pointer"
          >
            Probar USB
          </button>
        )}
      </div>
    </div>
  );
}

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Barcode,
  ChevronDown,
  ChevronUp,
  DoorOpen,
  Fingerprint,
  LogOut,
  Monitor,
  Printer,
  Search,
  Settings2,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  notifyAccessDeniedTone,
  triggerTurnstileOpen,
} from '../services/accessHardwareService';
import { getTurnstileBadgeInfo } from '../services/gymApi';
import { loadHardwareConfig } from '../services/hardwareConfigStore';
import { enrichMember, getMexicoDateTimeParts, normalizeText } from '../utils/memberEnrich';
import { formatTimeNow } from '../utils/storage';
import SafeImage from '../components/SafeImage';
import {
  classifyComOpenError,
  getBridgeStatus,
  identifyBridgeFingerprint,
  isNativeWebView2,
  openBridgeTurnstile,
} from '../services/hardwareBridge';

function formatLiveDateShort(date = new Date()) {
  try {
    return date.toLocaleDateString('es-MX', {
      weekday: 'long',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
      date.getDate()
    ).padStart(2, '0')}`;
  }
}

export default function TurnstilePage({
  members,
  accessLogs,
  gymConfig,
  liveOccupancy,
  graceRuleEnabled,
  graceDaysLimit,
  localBridgeOnline = true,
  bridgeStatus: controlledBridgeStatus,
  autoCheckinEnabled: controlledAutoCheckinEnabled,
  onToggleAutoCheckin,
  autoListeningActive: controlledAutoListeningActive,
  autoUnrecognizedAlert: controlledAutoUnrecognizedAlert,
  onToggleGraceRule,
  onToggleSplash,
  onSimulateCheckIn,
  onPhysicalFingerprintCheckIn,
  onAutoFingerprintAccess,
  hasOpenModal = false,
  onManualOpenTurnstile,
  onSimulateExit,
  onChangeExitMode,
  onOpenSecondMonitor,
  onGoToChargeMember,
  hardwareStatus = null,
  isAdmin = true,
  onOpenHardwareSettings,
}) {
  const { port: turnstilePort } = getTurnstileBadgeInfo(
    gymConfig?.turnstileUsb
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [hardwareExpanded, setHardwareExpanded] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [physicalScanError, setPhysicalScanError] = useState('');
  const membersLookupMap = useMemo(() => {
    const map = new Map();
    (Array.isArray(members) ? members : []).forEach((m) => {
      if (!m) return;
      if (m.id !== undefined && m.id !== null) map.set(String(m.id), m);
      const fp = String(m.huellaId || m.fingerprint_id || '').trim();
      if (fp) map.set(`fp:${fp}`, m);
    });
    return map;
  }, [members]);
  const [debouncedPhysicalScanError, setDebouncedPhysicalScanError] = useState('');
  useEffect(() => {
    if (!physicalScanError) {
      setDebouncedPhysicalScanError('');
      return undefined;
    }
    const timer = setTimeout(() => {
      setDebouncedPhysicalScanError(physicalScanError);
    }, 1500);
    return () => clearTimeout(timer);
  }, [physicalScanError]);
  const [localBridgeStatus, setLocalBridgeStatus] = useState(null);
  const [localAutoCheckinEnabled, setLocalAutoCheckinEnabled] = useState(false);
  const [localAutoListeningActive, setLocalAutoListeningActive] = useState(false);
  const [localAutoUnrecognizedAlert, setLocalAutoUnrecognizedAlert] = useState('');
  const hasExternalListener = typeof onToggleAutoCheckin === 'function';
  const bridgeStatus = hasExternalListener ? controlledBridgeStatus : localBridgeStatus;
  const autoCheckinEnabled = hasExternalListener
    ? Boolean(controlledAutoCheckinEnabled)
    : localAutoCheckinEnabled;
  const autoListeningActive = hasExternalListener
    ? Boolean(controlledAutoListeningActive)
    : localAutoListeningActive;
  const autoUnrecognizedAlert = hasExternalListener
    ? controlledAutoUnrecognizedAlert || ''
    : localAutoUnrecognizedAlert;
  const setBridgeStatus = setLocalBridgeStatus;
  const setAutoCheckinEnabled = setLocalAutoCheckinEnabled;
  const setAutoListeningActive = setLocalAutoListeningActive;
  const setAutoUnrecognizedAlert = setLocalAutoUnrecognizedAlert;

  const [turnstileState, setTurnstileState] = useState('Bloqueado');
  const [turnstileMessage, setTurnstileMessage] = useState(
    'Listo para lectura física o apertura manual.'
  );
  const [deniedMemberId, setDeniedMemberId] = useState(null);
  const [countdown, setCountdown] = useState(0);
  const [clockNow, setClockNow] = useState(() => formatTimeNow());
  const [dateNow, setDateNow] = useState(() => formatLiveDateShort(new Date()));

  const timerRef = useRef(null);
  const physicalAbortRef = useRef(null);
  const autoLoopAbortRef = useRef(null);
  const userOverrodeAutoRef = useRef(false);
  const membersRef = useRef(members);
  membersRef.current = members;
  const autoAccessRef = useRef(onAutoFingerprintAccess);
  autoAccessRef.current = onAutoFingerprintAccess;
  const graceRef = useRef({ graceRuleEnabled, graceDaysLimit });
  graceRef.current = { graceRuleEnabled, graceDaysLimit };

  useEffect(() => {
    const tick = setInterval(() => {
      setClockNow(formatTimeNow());
      setDateNow(formatLiveDateShort(new Date()));
    }, 1000);

    let mounted = true;
    let bridgePollTimer = null;
    if (!hasExternalListener) {
      const pollBridge = () => {
        getBridgeStatus().then((st) => {
          if (!mounted) return;
          setBridgeStatus(st);
          const lectorOn = Boolean(
            st?.hardware?.lector === true || st?.hardware?.lector?.connected
          );
          if (lectorOn && !userOverrodeAutoRef.current) {
            setAutoCheckinEnabled(true);
          }
        });
      };
      pollBridge();
      bridgePollTimer = setInterval(pollBridge, 15000);
    }

    return () => {
      mounted = false;
      clearInterval(tick);
      if (bridgePollTimer) clearInterval(bridgePollTimer);
      if (timerRef.current) clearTimeout(timerRef.current);
      if (physicalAbortRef.current) physicalAbortRef.current.abort();
      if (autoLoopAbortRef.current) autoLoopAbortRef.current.abort();
    };
  }, [hasExternalListener]);

  // Listen for reception-wide global auto-checkin results to reflect status on Turnstile card
  useEffect(() => {
    if (!hasExternalListener || typeof window === 'undefined') return undefined;
    const onGlobalCheckin = (evt) => {
      const detail = evt?.detail;
      if (!detail) return;
      if (detail.allowed) {
        setDeniedMemberId(null);
        setPhysicalScanError('');
        startTurnstileOpen(detail.message || 'Acceso concedido · Torniquete abierto ✓');
      } else {
        notifyAccessDeniedTone();
        if (detail.memberId) setDeniedMemberId(detail.memberId);
        setTurnstileState('Acceso Denegado');
        setTurnstileMessage(
          detail.message || (detail.unrecognized ? 'Huella no reconocida' : 'Membresía vencida')
        );
      }
    };
    window.addEventListener('jso:auto-checkin-result', onGlobalCheckin);
    return () => window.removeEventListener('jso:auto-checkin-result', onGlobalCheckin);
  }, [hasExternalListener]);

  const isNativeAppActive = Boolean(
    isNativeWebView2() ||
      bridgeStatus?.nativeApp ||
      (localBridgeOnline && bridgeStatus?.online && bridgeStatus?.fingerprintConnected)
  );
  const bridgeLectorOnline = Boolean(
    bridgeStatus?.fingerprintConnected ||
      bridgeStatus?.hardware?.lector === true ||
      bridgeStatus?.hardware?.lector?.connected ||
      isNativeWebView2() ||
      bridgeStatus?.nativeApp
  );

  // Escucha automática continua en recepción (solo fallback standalone si App.jsx no controla el listener)
  useEffect(() => {
    if (hasExternalListener || isNativeWebView2()) {
      return undefined;
    }
    if (!autoCheckinEnabled || !bridgeLectorOnline || hasOpenModal || isScanning) {
      if (autoLoopAbortRef.current) {
        autoLoopAbortRef.current.abort();
        autoLoopAbortRef.current = null;
      }
      setAutoListeningActive(false);
      return undefined;
    }

    let cancelled = false;
    const loopController = new AbortController();
    autoLoopAbortRef.current = loopController;

    const sleepAbortable = (ms) =>
      new Promise((resolve) => {
        if (cancelled || loopController.signal.aborted) {
          resolve();
          return;
        }
        const t = setTimeout(() => {
          loopController.signal.removeEventListener('abort', onAbort);
          resolve();
        }, ms);
        const onAbort = () => {
          clearTimeout(t);
          resolve();
        };
        loopController.signal.addEventListener('abort', onAbort, { once: true });
      });

    const runAutoCheckinLoop = async () => {
      setAutoListeningActive(true);
      while (!cancelled && !loopController.signal.aborted) {
        const { graceRuleEnabled: graceOn, graceDaysLimit: graceDays } = graceRef.current;
        const sociosConHuella = (membersRef.current || []).filter((m) =>
          Boolean(m?.huellaTemplate || m?.fingerprint_template)
        );

        const templatesPayload = sociosConHuella.map((s) => {
          const enriched = enrichMember(s);
          const allowed =
            enriched.estadoVencimiento !== 'vencido' ||
            (graceOn && enriched.diasVencido <= (Number(graceDays) || 1));
          const tpl = s.huellaTemplate || s.fingerprint_template || '';
          return {
            id: s.id,
            memberId: s.id,
            huellaId: s.huellaId || '',
            allowed,
            fingerprint_template: tpl,
            template: tpl,
          };
        });

        const res = await identifyBridgeFingerprint({
          templates: templatesPayload,
          openGate: true,
          signal: loopController.signal,
        });

        if (cancelled || loopController.signal.aborted || res?.aborted) {
          break;
        }

        if (res?.unreachable) {
          setAutoListeningActive(false);
          await sleepAbortable(3000);
          continue;
        }

        if (res?.ok && res?.verified === true && res?.memberId) {
          setAutoUnrecognizedAlert('');
          setPhysicalScanError('');
          const accessResult = autoAccessRef.current?.({
            memberId: res.memberId,
            gateOpened: res.gateOpened,
          });
          if (accessResult?.allowed) {
            startTurnstileOpen(
              accessResult.message || 'Acceso concedido · Torniquete abierto ✓'
            );
          }
          // Pausa de 2s antes de escuchar al siguiente socio
          await sleepAbortable(2000);
          continue;
        }

        if (res?.ok && res?.matched && res?.allowed === false && res?.memberId) {
          notifyAccessDeniedTone();
          const deniedRes = autoAccessRef.current?.({
            memberId: res.memberId,
            gateOpened: false,
          });
          setDeniedMemberId(res.memberId);
          setTurnstileState('Acceso Denegado');
          setTurnstileMessage(deniedRes?.message || 'Membresía vencida. Acceso denegado.');
          setAutoUnrecognizedAlert(deniedRes?.message || 'Membresía vencida');
          setTimeout(() => setAutoUnrecognizedAlert(''), 2500);
          await sleepAbortable(2000);
          continue;
        }

        if (res?.ok && res?.verified === false && !res?.matched && !res?.timeout) {
          notifyAccessDeniedTone();
          const retryMsg = 'Huella no reconocida — apoya el dedo plano y firme de nuevo';
          setTurnstileState('Acceso Denegado');
          setTurnstileMessage(retryMsg);
          setAutoUnrecognizedAlert(retryMsg);
          setTimeout(() => setAutoUnrecognizedAlert(''), 3000);
          await sleepAbortable(1500);
          continue;
        }

        if (res?.timeout) {
          await sleepAbortable(250);
          continue;
        }

        await sleepAbortable(1500);
      }
      if (!cancelled) {
        setAutoListeningActive(false);
      }
    };

    runAutoCheckinLoop();

    return () => {
      cancelled = true;
      loopController.abort();
      if (autoLoopAbortRef.current === loopController) {
        autoLoopAbortRef.current = null;
      }
      setAutoListeningActive(false);
    };
  }, [hasExternalListener, autoCheckinEnabled, bridgeLectorOnline, hasOpenModal, isScanning]);

  const exitMode = gymConfig?.modoSalida || 'boton';
  const membersOnFloor = useMemo(
    () => (members || []).filter((m) => m.enPiso),
    [members]
  );

  const searchMatches = useMemo(() => {
    const tokens = normalizeText(searchQuery).split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return [];
    return members
      .map((m) => enrichMember(m))
      .filter((m) => {
        const hay = normalizeText(
          `${m.nombre || ''} ${m.huellaId || ''} ${m.id || ''} ${m.telefono || ''}`
        );
        return tokens.every((t) => hay.includes(t));
      })
      .slice(0, 6);
  }, [members, searchQuery]);

  const startTurnstileOpen = (message) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setDeniedMemberId(null);
    setTurnstileState('Pulso enviado ✓');
    setTurnstileMessage(message);
    setCountdown(1);

    timerRef.current = setTimeout(() => {
      setTurnstileState('Bloqueado');
      setTurnstileMessage('Paso liberado · Cierre automático tras giro.');
      setCountdown(0);
    }, 900);
  };

  const triggerCheckInForMember = (memberId, method = 'Respaldo recepción') => {
    if (isScanning || !memberId) return;
    setIsScanning(true);
    try {
      const result = onSimulateCheckIn({ memberId, method });

      if (result.allowed) {
        startTurnstileOpen(result.message);
        setSearchQuery('');
        triggerTurnstileOpen(
          `Acceso: ${result.checkinDisplay?.member?.nombre || 'Socio'}`,
          gymConfig?.hardwareConfig?.accessHardware
        ).catch(() => {});
      } else {
        notifyAccessDeniedTone();
        if (timerRef.current) clearTimeout(timerRef.current);
        setDeniedMemberId(result.memberId);
        setTurnstileState('Acceso Denegado');
        setTurnstileMessage(result.message);
        setCountdown(0);

        timerRef.current = setTimeout(() => {
          setTurnstileState('Bloqueado');
        }, 1200);
      }
    } finally {
      setIsScanning(false);
    }
  };

  const handleVerifyNativeReader = async () => {
    setPhysicalScanError('');
    const nativeSt = await getBridgeStatus();
    if (nativeSt) {
      setBridgeStatus(nativeSt);
    }
    const readerOn = Boolean(
      nativeSt?.fingerprintConnected ??
        nativeSt?.hardware?.lector?.connected ??
        (isNativeWebView2() || nativeSt?.nativeApp)
    );
    if (readerOn) {
      if (hasExternalListener) {
        onToggleAutoCheckin?.(true);
      } else {
        setAutoCheckinEnabled(true);
      }
      const msg = `${
        nativeSt?.readerLabel || 'DigitalPersona U.are.U 4500'
      } conectado en Windows ✓ (USB HID, sin puerto COM). Lectura continua activa.`;
      setTurnstileMessage(msg);
    } else {
      const err = 'Conecta el lector DigitalPersona U.are.U 4500 por USB o abre J$O Recepción en Windows.';
      setPhysicalScanError(err);
      setTurnstileMessage(err);
    }
  };

  const triggerBiometricAccessVerify = async () => {
    if (isScanning) return;
    if (autoLoopAbortRef.current) autoLoopAbortRef.current.abort();
    if (physicalAbortRef.current) physicalAbortRef.current.abort();

    const controller = new AbortController();
    physicalAbortRef.current = controller;
    setIsScanning(true);
    setPhysicalScanError('');
    setTurnstileMessage('Validando huella de acceso en U.are.U 4500...');

    try {
      const result = await onPhysicalFingerprintCheckIn?.({ signal: controller.signal });
      if (controller.signal.aborted || result?.aborted) {
        setTurnstileMessage('Lectura de huella cancelada.');
        return;
      }

      if (result?.pendingNativeTouch) {
        setPhysicalScanError('');
        setTurnstileMessage(result.message || 'Coloca el dedo en el lector U.are.U 4500...');
        return;
      }

      if (result?.allowed) {
        startTurnstileOpen(result.message);
        triggerTurnstileOpen(
          `Huella: ${result.checkinDisplay?.member?.nombre || 'Socio'}`,
          gymConfig?.hardwareConfig?.accessHardware
        ).catch(() => {});
      } else {
        notifyAccessDeniedTone();
        const errMsg = result?.message || 'No se pudo validar la huella en U.are.U 4500.';
        setPhysicalScanError(errMsg);
        setTurnstileState('Acceso Denegado');
        setTurnstileMessage(errMsg);
        if (result?.memberId) setDeniedMemberId(result.memberId);
      }
    } finally {
      physicalAbortRef.current = null;
      setIsScanning(false);
    }
  };

  const handleManualOpen = async () => {
    const targetPort =
      turnstilePort && turnstilePort !== 'AUTO'
        ? turnstilePort
        : bridgeStatus?.detectedComPort || bridgeStatus?.hardware?.torniquete?.port || 'AUTO';
    onManualOpenTurnstile?.({
      pulseMs: 600,
      puertoUsb: targetPort,
    });
    const bridgeRes = await openBridgeTurnstile({
      port: targetPort,
      reason: 'Apertura manual desde Acceso',
    });
    if (bridgeRes?.ok) {
      startTurnstileOpen(bridgeRes.message || `Pulso enviado al torniquete ✓`);
      return;
    }
    if (!bridgeRes?.unreachable) {
      const cleanComError = classifyComOpenError(bridgeRes?.error || bridgeRes?.message, targetPort);
      setTurnstileState(cleanComError);
      setTurnstileMessage(bridgeRes?.error || `${cleanComError} (${targetPort}).`);
      return;
    }
    const webRes = await triggerTurnstileOpen(
      'Pulso manual desde Acceso',
      gymConfig?.hardwareConfig?.accessHardware
    ).catch(() => null);
    if (webRes?.ok) {
      startTurnstileOpen('Pulso serial enviado ✓');
      return;
    }
    setTurnstileState('App Windows no detectada');
    setTurnstileMessage('Abre la app de recepción en Windows para operar el torniquete.');
  };

  return (
    <div className="w-full max-w-full overflow-x-hidden space-y-4 text-zinc-900">
      {/* 4 Periféricos de Recepción en Fila */}
      {(() => {
        const hwConfig = gymConfig?.hardwareConfig || {};
        const fpStateUpper = String(hardwareStatus?.fingerprintState || bridgeStatus?.fingerprintState || '').toUpperCase();
        const turnStateUpper = String(hardwareStatus?.turnstileState || bridgeStatus?.turnstileState || '').toUpperCase();
        const fpOn = fpStateUpper
          ? fpStateUpper === 'ONLINE'
          : Boolean(bridgeLectorOnline || hardwareStatus?.fingerprintConnected || gymConfig?.usbReader?.conectado);
        const fpRecovering = fpStateUpper === 'RECOVERING';
        const turnOn = turnStateUpper
          ? turnStateUpper === 'ONLINE'
          : Boolean(
              bridgeStatus?.turnstileConnected ??
                hardwareStatus?.turnstileConnected ??
                getTurnstileBadgeInfo(gymConfig?.turnstileUsb).connected
            );
        const turnRecovering = turnStateUpper === 'RECOVERING';
        const scannerOn = Boolean(
          hwConfig?.barcode?.enabled || hwConfig?.barcode?.conectado || bridgeStatus?.scannerConnected
        );
        const printerOn = Boolean(
          hwConfig?.printer?.enabled ||
            hwConfig?.printer?.conectado ||
            hwConfig?.printer?.printerName ||
            bridgeStatus?.printerConnected
        );
        const detectedPort =
          hardwareStatus?.detectedComPort ||
          bridgeStatus?.detectedComPort ||
          hardwareStatus?.defaultPort ||
          turnstilePort ||
          'AUTO';

        const cards = [
          {
            id: 'fingerprint',
            title: 'Lector de Huella',
            shortTitle: 'Huella',
            detail:
              hardwareStatus?.readerLabel ||
              bridgeStatus?.readerLabel ||
              gymConfig?.usbReader?.puerto ||
              'DigitalPersona U.are.U 4500',
            connected: fpOn,
            recovering: fpRecovering,
            icon: Fingerprint,
            actionLabel: 'Probar lector',
            onAction: handleVerifyNativeReader,
          },
          {
            id: 'turnstile',
            title: 'Torniquete COM',
            shortTitle: 'Torniquete',
            detail: `Puerto: ${detectedPort}`,
            connected: turnOn,
            recovering: turnRecovering,
            icon: DoorOpen,
            actionLabel: 'Probar pulso',
            onAction: handleManualOpen,
          },
          {
            id: 'scanner',
            title: 'Pistola Escáner',
            shortTitle: 'Escáner',
            detail: hwConfig?.barcode?.mode || 'Modo teclado USB HID',
            connected: scannerOn,
            recovering: false,
            icon: Barcode,
            actionLabel: isAdmin && onOpenHardwareSettings ? 'Configurar' : 'Activo en POS',
            onAction: isAdmin && onOpenHardwareSettings ? onOpenHardwareSettings : undefined,
          },
          {
            id: 'printer',
            title: 'Impresora de Tickets',
            shortTitle: 'Impresora',
            detail: hwConfig?.printer?.printerName || 'Térmica 58mm / 80mm',
            connected: printerOn,
            recovering: false,
            icon: Printer,
            actionLabel: isAdmin && onOpenHardwareSettings ? 'Configurar' : 'Térmica',
            onAction: isAdmin && onOpenHardwareSettings ? onOpenHardwareSettings : undefined,
          },
        ];

        return (
          <section className="space-y-2.5">
            <div className="rounded-2xl border border-zinc-200 bg-white px-3.5 py-2.5 shadow-2xs flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 min-w-0">
                {cards.map((card) => {
                  const Icon = card.icon;
                  const statusDotClass = card.recovering
                    ? 'bg-amber-500 animate-pulse'
                    : card.connected
                    ? 'bg-emerald-500'
                    : 'bg-zinc-400';
                  return (
                    <div
                      key={`compact-${card.id}`}
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-800 whitespace-nowrap"
                      title={`${card.title}: ${card.recovering ? 'Reconectando' : card.connected ? 'Conectado' : 'Desconectado'}`}
                    >
                      <Icon className="h-3.5 w-3.5 text-zinc-600 shrink-0" />
                      <span>{card.shortTitle}</span>
                      <span className={`h-2 w-2 rounded-full shrink-0 ${statusDotClass}`} />
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setHardwareExpanded((prev) => !prev)}
                aria-expanded={hardwareExpanded}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-slate-50 hover:border-zinc-400 px-3 py-1.5 text-xs font-extrabold text-zinc-800 transition cursor-pointer shrink-0 whitespace-nowrap"
              >
                <Settings2 className="h-3.5 w-3.5 text-zinc-600 shrink-0" />
                <span>Configurar equipos</span>
                {hardwareExpanded ? (
                  <ChevronUp className="h-3.5 w-3.5 text-zinc-500 shrink-0" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 text-zinc-500 shrink-0" />
                )}
              </button>
            </div>

            {hardwareExpanded && (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {cards.map((card) => {
                  const Icon = card.icon;
                  const statusDotClass = card.recovering
                    ? 'bg-amber-500 animate-pulse'
                    : card.connected
                    ? 'bg-emerald-500'
                    : 'bg-zinc-400';
                  const statusBadgeClass = card.recovering
                    ? 'border-amber-200 bg-amber-50 text-amber-800'
                    : card.connected
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-zinc-200 bg-zinc-100 text-zinc-600';
                  const statusText = card.recovering
                    ? 'Reconectando'
                    : card.connected
                    ? 'Conectado'
                    : 'Desconectado';
                  return (
                    <div
                      key={card.id}
                      className="rounded-2xl border border-zinc-200 bg-white p-3.5 shadow-2xs flex flex-col justify-between gap-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="h-8 w-8 rounded-xl bg-slate-100 border border-zinc-200 flex items-center justify-center shrink-0">
                            <Icon className="h-4 w-4 text-zinc-800" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-black text-zinc-900 truncate">
                              {card.title}
                            </div>
                            <div className="text-[11px] font-medium text-zinc-500 truncate">
                              {card.detail}
                            </div>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-zinc-100">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${statusBadgeClass}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${statusDotClass}`} />
                          {statusText}
                        </span>
                        <div className="flex items-center gap-1">
                          {card.onAction && (
                            <button
                              type="button"
                              onClick={card.onAction}
                              className="rounded-lg border border-zinc-200 bg-slate-50 px-2 py-1 text-[10px] font-bold text-zinc-800 hover:border-zinc-950 transition cursor-pointer"
                            >
                              {card.actionLabel}
                            </button>
                          )}
                          {isAdmin &&
                            onOpenHardwareSettings &&
                            (card.id === 'fingerprint' || card.id === 'turnstile') && (
                              <button
                                type="button"
                                onClick={onOpenHardwareSettings}
                                title="Configurar en Ajustes"
                                aria-label={`Configurar ${card.title}`}
                                className="rounded-lg border border-zinc-200 bg-white p-1 text-zinc-500 hover:text-zinc-950 hover:border-zinc-400 transition cursor-pointer"
                              >
                                <Settings2 className="h-3 w-3" />
                              </button>
                            )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        );
      })()}

      {/* Cabecera Operativa Diaria de Accesos */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-[11px] font-black uppercase tracking-widest text-[#E10600]">
              <span className="h-2 w-2 rounded-full bg-[#E10600]" />
              <span>Operación Diaria de Puerta</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-zinc-900">
              Accesos y Control de Aforo
            </h1>
            <p className="text-xs text-zinc-600 capitalize">
              {dateNow} · <span className="font-mono text-zinc-800">{clockNow}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="rounded-xl border border-zinc-200 bg-slate-50 px-4 py-2 text-center">
              <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-600">
                Aforo actual
              </div>
              <div className="font-mono text-xl font-black text-zinc-900 leading-tight">
                {liveOccupancy} <span className="text-xs text-zinc-500">/ {Math.max(1, Number(gymConfig?.capacidadMaxima) || 150)}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleManualOpen}
              className="min-h-[48px] whitespace-nowrap inline-flex items-center justify-center gap-2 rounded-xl bg-[#E10600] px-5 py-2.5 text-sm font-black text-white shadow-sm hover:bg-red-700 transition cursor-pointer"
            >
              <DoorOpen className="h-4 w-4 shrink-0" />
              <span>Abrir Torniquete</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onSimulateExit?.({ modeOverride: 'boton', method: 'Botón Torniquete' });
                setTurnstileMessage('Salida anónima registrada (-1 aforo).');
              }}
              className="min-h-[48px] whitespace-nowrap inline-flex items-center justify-center gap-2 rounded-xl bg-zinc-950 px-4 py-2.5 text-xs sm:text-sm font-bold text-white hover:bg-zinc-800 transition cursor-pointer"
            >
              <LogOut className="h-4 w-4 text-[#E10600] shrink-0" />
              <span>Registrar Salida Manual (-1)</span>
            </button>

            {onOpenSecondMonitor && (
              <button
                type="button"
                onClick={onOpenSecondMonitor}
                className="min-h-[48px] whitespace-nowrap inline-flex items-center justify-center gap-2 rounded-xl border border-zinc-300 bg-white px-3.5 py-2.5 text-xs font-bold text-zinc-800 hover:border-zinc-950 transition cursor-pointer"
              >
                <Monitor className="h-4 w-4 shrink-0" />
                <span>2do Monitor</span>
              </button>
            )}
          </div>
        </div>

        {/* Estado de Puerta + Auto Check-in Huella + Búsqueda Rápida */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 pt-3 border-t border-zinc-200 items-center">
          <div className="lg:col-span-5 flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-2 rounded-xl border border-zinc-300 bg-slate-50 px-3 py-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoCheckinEnabled}
                onChange={(e) => {
                  userOverrodeAutoRef.current = true;
                  const next = e.target.checked;
                  if (hasExternalListener) {
                    onToggleAutoCheckin(next);
                  } else {
                    setAutoCheckinEnabled(next);
                    if (!next && autoLoopAbortRef.current) {
                      autoLoopAbortRef.current.abort();
                    }
                  }
                }}
                className="h-4 w-4 accent-[#E10600] cursor-pointer"
              />
              <span className="text-xs font-extrabold text-zinc-900">Auto Check-in (Huella)</span>
            </label>

            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold border ${
                autoListeningActive || (autoCheckinEnabled && isNativeAppActive && !hasOpenModal)
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                  : autoCheckinEnabled && hasOpenModal
                  ? 'border-amber-300 bg-amber-50 text-amber-800'
                  : 'border-zinc-300 bg-slate-50 text-zinc-600'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  autoListeningActive || (autoCheckinEnabled && isNativeAppActive && !hasOpenModal)
                    ? 'bg-emerald-500 animate-pulse'
                    : autoCheckinEnabled && bridgeLectorOnline
                    ? 'bg-amber-500'
                    : 'bg-zinc-400'
                }`}
              />
              {autoListeningActive || (autoCheckinEnabled && isNativeAppActive && !hasOpenModal)
                ? 'Escuchando huellas'
                : autoCheckinEnabled && hasOpenModal
                ? 'Pausado'
                : autoCheckinEnabled && !bridgeLectorOnline
                ? 'Esperando U.are.U 4500'
                : 'Apagado'}
            </span>

            <button
              type="button"
              disabled={isScanning}
              onClick={triggerBiometricAccessVerify}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-bold text-zinc-900 hover:border-zinc-950 disabled:opacity-50 cursor-pointer"
            >
              <Fingerprint className="h-3.5 w-3.5 text-[#E10600]" />
              <span>{isScanning ? 'Leyendo...' : 'Validar Huella'}</span>
            </button>
          </div>

          {/* Buscador para check-in manual rápido */}
          <div className="lg:col-span-4 relative">
            <Search className="h-4 w-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Check-in rápido por nombre o teléfono..."
              className="w-full rounded-xl border border-zinc-300 bg-white pl-9 pr-3 py-2 text-xs font-semibold text-zinc-900 placeholder-zinc-400 focus:border-[#E10600] focus:outline-none"
            />
            {searchMatches.length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-1 z-30 rounded-xl border border-zinc-200 bg-white divide-y divide-zinc-200 shadow-2xl overflow-hidden">
                {searchMatches.map((m) => (
                  <button
                    key={`qm-${m.id}`}
                    type="button"
                    onClick={() => triggerCheckInForMember(m.id, 'Check-in Manual Recepción')}
                    className="w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 hover:bg-slate-50 cursor-pointer"
                  >
                    <span className="font-bold text-zinc-900 truncate">{m.nombre}</span>
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 shrink-0">
                      <UserCheck className="h-3 w-3" /> Check-in
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-3 flex flex-wrap items-center justify-end gap-3 text-xs">
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-zinc-700 font-semibold">
              <input
                type="checkbox"
                checked={gymConfig.mostrarPantallazo !== false}
                onChange={() => onToggleSplash?.()}
                className="h-3.5 w-3.5 accent-[#E10600] cursor-pointer"
              />
              <span>Pantallazo</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-zinc-700 font-semibold">
              <input
                type="checkbox"
                checked={graceRuleEnabled}
                onChange={() => onToggleGraceRule?.()}
                className="h-3.5 w-3.5 accent-[#E10600] cursor-pointer"
              />
              <span>Tolerancia ({graceDaysLimit || 1}d)</span>
            </label>
          </div>
        </div>

        {/* Estado actual de puerta o alertas */}
        <div
          className={`rounded-xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
            countdown > 0
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
              : /Acceso Denegado|ocupado|no encontrado|Error|sin conexión/i.test(turnstileState)
              ? 'border-red-300 bg-red-50 text-red-900'
              : 'border-zinc-200 bg-slate-50 text-zinc-700'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-black uppercase tracking-wider text-zinc-900 shrink-0">
              {turnstileState}:
            </span>
            <span className="truncate">{turnstileMessage}</span>
          </div>
          {deniedMemberId && onGoToChargeMember && (
            <button
              type="button"
              onClick={() => onGoToChargeMember(deniedMemberId)}
              className="rounded-lg bg-[#E10600] px-3 py-1 text-xs font-black text-white hover:bg-red-700 cursor-pointer shrink-0"
            >
              Cobrar socio
            </button>
          )}
        </div>

        {(autoUnrecognizedAlert || debouncedPhysicalScanError) && (
          <div
            role="alert"
            className="rounded-xl border border-red-300 bg-red-50 px-3.5 py-2 text-xs font-bold text-red-800 flex items-center gap-2"
          >
            <AlertCircle className="h-4 w-4 shrink-0 text-[#E10600]" />
            <span>{autoUnrecognizedAlert || debouncedPhysicalScanError}</span>
          </div>
        )}
      </section>

      {/* 2 Columnas Operativas: Bitácora en Vivo | Socios en Piso */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Izquierda: Bitácora en Vivo de Accesos */}
        <section className="lg:col-span-7 rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-sm space-y-3 min-w-0">
          <div className="flex items-center justify-between gap-2 border-b border-zinc-200 pb-3">
            <div>
              <h2 className="text-sm sm:text-base font-black text-zinc-900 flex items-center gap-2">
                <Activity className="h-4 w-4 text-[#E10600]" />
                <span>Bitácora en Vivo de Accesos ({(accessLogs || []).length})</span>
              </h2>
              <p className="text-[11px] text-zinc-600 mt-0.5">
                Entradas, salidas y validaciones biométricas recientes.
              </p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
              En vivo
            </span>
          </div>

          {!Array.isArray(accessLogs) || accessLogs.length === 0 ? (
            <div className="rounded-xl border border-zinc-200 bg-slate-50 px-4 py-8 text-center text-xs text-zinc-500">
              Aún no hay movimientos registrados en puerta.
            </div>
          ) : (
            <div className="space-y-2 max-h-[520px] overflow-y-auto pr-1">
              {accessLogs.slice(0, 30).map((log, idx) => {
                const isAllowed = log?.permitido !== false && log?.allowed !== false;
                const logMemberId = String(log?.memberId || log?.socioId || log?.member_id || '').trim();
                const logFpId = String(log?.huellaId || log?.fingerprint_id || '').trim();
                const matchedMember =
                  (logMemberId ? membersLookupMap.get(logMemberId) : null) ||
                  (logFpId ? membersLookupMap.get(`fp:${logFpId}`) : null) ||
                  null;
                const who =
                  log?.memberName ||
                  log?.member_name ||
                  log?.nombre ||
                  log?.socioNombre ||
                  log?.memberNombre ||
                  matchedMember?.nombre ||
                  matchedMember?.name ||
                  'Socio';
                const timeStr =
                  log?.hora || (log?.timestamp ? getMexicoDateTimeParts(log.timestamp).hora : '');
                const methodStr = log?.metodo || log?.method || 'Puerta';
                const detailStr = log?.detalle || log?.resultado || '';

                return (
                  <div
                    key={log?.id || `acc-log-${idx}`}
                    className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-zinc-200 bg-slate-50 px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] font-bold text-zinc-600 shrink-0">
                          {timeStr || '--:--'}
                        </span>
                        <span className="font-black text-zinc-900 truncate">{who}</span>
                      </div>
                      <div className="text-[11px] text-zinc-600 truncate mt-0.5">
                        {methodStr}
                        {detailStr ? ` · ${detailStr}` : ''}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${
                          isAllowed
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                            : 'border-red-300 bg-red-50 text-red-700'
                        }`}
                      >
                        {isAllowed ? 'Permitido' : 'Denegado'}
                      </span>
                      {!isAllowed && logMemberId && onGoToChargeMember && (
                        <button
                          type="button"
                          onClick={() => onGoToChargeMember(logMemberId)}
                          className="rounded-lg bg-[#E10600] px-2.5 py-1 text-[10px] font-black text-white hover:bg-red-700 cursor-pointer"
                        >
                          Cobrar
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Derecha: Socios en Piso + Modo de Salida */}
        <section className="lg:col-span-5 rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-sm space-y-3.5 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-zinc-200 pb-3">
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-black text-zinc-900 flex items-center gap-2">
                <Users className="h-4 w-4 text-[#E10600] shrink-0" />
                <span>Socios en Piso Ahora ({membersOnFloor.length})</span>
              </h2>
              <p className="text-[11px] text-zinc-600 mt-0.5">
                {exitMode === 'huella'
                  ? 'Salida validada con huella.'
                  : 'Salida libre con botón o 1 clic.'}
              </p>
            </div>

            <div className="inline-flex rounded-xl border border-zinc-200 bg-slate-50 p-1 shrink-0">
              <button
                type="button"
                onClick={() => onChangeExitMode?.('huella')}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                  exitMode === 'huella'
                    ? 'bg-[#E10600] text-white'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                Con Huella
              </button>
              <button
                type="button"
                onClick={() => onChangeExitMode?.('boton')}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                  exitMode === 'boton'
                    ? 'bg-[#E10600] text-white'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                Botón Libre
              </button>
            </div>
          </div>

          {membersOnFloor.length === 0 ? (
            <p className="rounded-xl border border-zinc-200 bg-slate-50 px-4 py-8 text-center text-xs text-zinc-500">
              Ningún socio marcado dentro del gimnasio en este momento.
            </p>
          ) : (
            <div className="space-y-2 max-h-[480px] overflow-y-auto pr-1">
              {membersOnFloor.map((m) => (
                <div
                  key={`floor-${m.id}`}
                  className="flex items-center justify-between gap-2.5 rounded-xl border border-zinc-200 bg-slate-50 px-3 py-2.5"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <SafeImage
                      src={m.fotoUrl}
                      fallbackLabel={m.nombre}
                      className="h-9 w-9 rounded-lg shrink-0 border border-zinc-200"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-zinc-900 truncate">{m.nombre}</div>
                      <div className="text-[11px] text-zinc-600 truncate">
                        {m.ultimaVisita || 'En piso'}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      onSimulateExit?.({
                        memberId: m.id,
                        method: 'Salida manual recepción',
                      })
                    }
                    className="shrink-0 rounded-xl bg-zinc-950 px-3 py-1.5 text-xs font-bold text-white hover:bg-[#E10600] transition cursor-pointer"
                  >
                    Marcar salida
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Barcode,
  Bluetooth,
  DoorOpen,
  Fingerprint,
  LogOut,
  Printer,
  Search,
  Settings2,
  Usb,
  Users,
  X,
} from 'lucide-react';
import {
  isWebSerialSupported,
  listAuthorizedSerialPorts,
  notifyAccessDeniedTone,
  requestAndDetectSerialPort,
  subscribeSerialPortEvents,
  triggerTurnstileOpen,
} from '../services/accessHardwareService';
import { getTurnstileBadgeInfo } from '../services/gymApi';
import { loadHardwareConfig, saveHardwareConfig } from '../services/hardwareConfigStore';
import {
  checkBluetoothAvailability,
  connectBluetoothPrinter,
  connectBluetoothScannerDevice,
  getBluetoothPrinterStatus,
  getBluetoothScannerStatus,
  printThermalTicket,
  subscribeBluetoothAvailability,
} from '../services/thermalPrinterService';
import { enrichMember, normalizeText } from '../utils/memberEnrich';
import { formatMXN, formatTimeNow } from '../utils/storage';
import HardwareGuidePanel from '../components/HardwareGuidePanel';
import HardwarePeripheralsPanel from '../components/HardwarePeripheralsPanel';
import LocalBridgeConnectorCard from '../components/LocalBridgeConnectorCard';
import SafeImage from '../components/SafeImage';
import TurnstileUsbPanel from '../components/TurnstileUsbPanel';
import UsbReaderPanel from '../components/UsbReaderPanel';
import {
  captureBridgeFingerprint,
  classifyComOpenError,
  getBridgeStatus,
  identifyBridgeFingerprint,
  isNativeWebView2,
  openBridgeTurnstile,
  requestNativeReadFingerprint,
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
  theme,
  liveOccupancy,
  lastCheckinDisplay,
  graceRuleEnabled,
  graceDaysLimit,
  isAdmin = true,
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
  onSimulateUnmatchedFingerprint,
  onAutoFingerprintAccess,
  hasOpenModal = false,
  onManualOpenTurnstile,
  onSimulateExit,
  onChangeExitMode,
  onGoToChargeMember,
  onDetectUsbPorts,
  onSaveUsbPort,
  onTestUsbReader,
  onSaveTurnstileUsbConfig,
  onTestTurnstileUsb,
  products = [],
  onSaveHardwareConfig,
}) {
  const configuredSeconds = Math.min(
    30,
    Math.max(1, Math.round(Number(gymConfig?.turnstileUsb?.ventanaSegundos) || 5))
  );
  const { label: turnstileBadge, port: turnstilePort } = getTurnstileBadgeInfo(
    gymConfig?.turnstileUsb
  );
  const hardwareCfg = loadHardwareConfig(gymConfig?.hardwareConfig);
  const btPrinterStatus = getBluetoothPrinterStatus();

  const [searchQuery, setSearchQuery] = useState('');
  const [isScanning, setIsScanning] = useState(false);
  const [physicalScanError, setPhysicalScanError] = useState('');
  const [showUsbPanel, setShowUsbPanel] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [hardwareNote, setHardwareNote] = useState('');
  const [detectedPortsLabel, setDetectedPortsLabel] = useState('');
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
  const [btAvailable, setBtAvailable] = useState(true);
  const [btSupported, setBtSupported] = useState(true);
  const [btOffAlert, setBtOffAlert] = useState(false);

  const [scannerMode, setScannerMode] = useState(hardwareCfg.barcode.mode || 'usb');
  const [scannerConnectedState, setScannerConnectedState] = useState(() =>
    hardwareCfg.barcode.mode === 'bluetooth'
      ? Boolean(getBluetoothScannerStatus().connected)
      : Boolean(hardwareCfg.barcode.connected)
  );
  const [scannerNote, setScannerNote] = useState(hardwareCfg.barcode.deviceLabel || '');

  const [printerMode, setPrinterMode] = useState(hardwareCfg.printer.mode || 'system_usb');
  const [printerConnectedState, setPrinterConnectedState] = useState(() =>
    hardwareCfg.printer.mode === 'bluetooth_escpos'
      ? Boolean(btPrinterStatus.connected)
      : Boolean(hardwareCfg.printer.usbConnected)
  );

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

  const recheckBluetoothAvailability = async () => {
    try {
      const avail = await checkBluetoothAvailability();
      setBtSupported(avail.supported);
      setBtAvailable(avail.available);
      setBtOffAlert(avail.supported && !avail.available);
      return avail;
    } catch {
      return { supported: false, available: false };
    }
  };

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

    recheckBluetoothAvailability();
    listAuthorizedSerialPorts().then((res) => {
      if (res.portsCount > 0 && res.labels.length > 0) {
        setDetectedPortsLabel(res.labels.slice(0, 3).join(', '));
      }
    });

    const unsubBt = subscribeBluetoothAvailability((available) => {
      setBtAvailable(available);
      setBtOffAlert(!available);
    });

    const unsubSerial = subscribeSerialPortEvents({
      onConnect: async () => {
        const res = await listAuthorizedSerialPorts();
        setDetectedPortsLabel(
          res.labels.length > 0 ? res.labels.slice(0, 3).join(', ') : 'Puerto USB conectado'
        );
      },
      onDisconnect: async () => {
        const res = await listAuthorizedSerialPorts();
        setDetectedPortsLabel(
          res.labels.length > 0 ? res.labels.slice(0, 3).join(', ') : 'Sin puertos USB'
        );
      },
    });

    const handleHwChange = () => {
      const latest = loadHardwareConfig(gymConfig?.hardwareConfig);
      setPrinterConnectedState(
        latest.printer.mode === 'bluetooth_escpos'
          ? Boolean(getBluetoothPrinterStatus().connected)
          : Boolean(latest.printer.usbConnected)
      );
      setScannerConnectedState(
        latest.barcode.mode === 'bluetooth'
          ? Boolean(getBluetoothScannerStatus().connected)
          : Boolean(latest.barcode.connected)
      );
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('gymflow:hardware-status-changed', handleHwChange);
    }

    return () => {
      mounted = false;
      clearInterval(tick);
      if (bridgePollTimer) clearInterval(bridgePollTimer);
      unsubBt();
      unsubSerial();
      if (typeof window !== 'undefined') {
        window.removeEventListener('gymflow:hardware-status-changed', handleHwChange);
      }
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
  const readerUiConnected = Boolean(
    bridgeLectorOnline || gymConfig?.usbReader?.conectado
  );
  const rawReaderLabel =
    bridgeStatus?.readerLabel ||
    bridgeStatus?.hardware?.lector?.label ||
    (/^com\d+$|^auto$/i.test(String(gymConfig?.usbReader?.puerto || '').trim())
      ? ''
      : gymConfig?.usbReader?.puerto) ||
    'DigitalPersona U.are.U 4500';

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
          const newTpl = res.templateBase64 || res.template || res.sample || '';
          setTurnstileState('Acceso Denegado');
          setTurnstileMessage('Huella nueva detectada · Selecciona al socio para vincularla.');
          setAutoUnrecognizedAlert('Huella nueva detectada · Vincula a un socio');
          if (newTpl && onSimulateUnmatchedFingerprint) {
            onSimulateUnmatchedFingerprint({
              templateBase64: newTpl,
              template: newTpl,
              sample: newTpl,
              huellaId: res.huellaId || `FP-${Date.now().toString().slice(-6)}`,
            });
          }
          setTimeout(() => setAutoUnrecognizedAlert(''), 2500);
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
      setHardwareNote(msg);
      setTurnstileMessage(msg);
    } else {
      const err = 'Conecta el lector DigitalPersona U.are.U 4500 por USB o abre J$O Recepción en Windows.';
      setPhysicalScanError(err);
      setTurnstileMessage(err);
    }
  };

  const triggerPhysicalFingerprintScan = async () => {
    if (isScanning && !isNativeAppActive) return;
    if (autoLoopAbortRef.current) autoLoopAbortRef.current.abort();
    if (physicalAbortRef.current) physicalAbortRef.current.abort();

    if (isNativeAppActive || isNativeWebView2()) {
      setPhysicalScanError('');
      if (hasExternalListener) {
        onToggleAutoCheckin?.(true);
      } else {
        setAutoCheckinEnabled(true);
      }
      const readRes = isNativeWebView2() ? await requestNativeReadFingerprint() : null;
      const nativeSt = await getBridgeStatus();
      if (nativeSt) setBridgeStatus(nativeSt);
      const readerOn = Boolean(
        readRes?.connected ??
          readRes?.capturing ??
          nativeSt?.fingerprintConnected ??
          nativeSt?.hardware?.lector?.connected ??
          (isNativeWebView2() || nativeSt?.nativeApp)
      );
      const msg = readerOn
        ? readRes?.capturing
          ? 'Lector DigitalPersona U.are.U 4500 capturando en vivo ✓ · Coloca el dedo en el sensor.'
          : 'Lector DigitalPersona U.are.U 4500 activo en Windows · Coloca el dedo en el sensor para lectura continua.'
        : 'Puente Windows activo · Conecta el lector DigitalPersona U.are.U 4500 por USB.';
      setPhysicalScanError(readerOn ? '' : msg);
      setHardwareNote(msg);
      setTurnstileMessage(msg);
      setIsScanning(false);
      return;
    }

    const controller = new AbortController();
    physicalAbortRef.current = controller;
    setIsScanning(true);
    setPhysicalScanError('');
    setHardwareNote('');
    setTurnstileMessage('Encendiendo sensor DigitalPersona U.are.U 4500... Coloca el dedo.');

    try {
      const capRes = await captureBridgeFingerprint({ signal: controller.signal });
      if (controller.signal.aborted || capRes?.aborted) {
        setTurnstileMessage('Lectura de huella cancelada.');
        return;
      }

      const capturedTpl = capRes?.templateBase64 || capRes?.template || '';
      if (capRes?.ok && capturedTpl) {
        setPhysicalScanError('');
        if (onPhysicalFingerprintCheckIn) {
          const checkRes = await onPhysicalFingerprintCheckIn({
            preCapturedSample: capturedTpl,
            signal: controller.signal,
          });
          if (controller.signal.aborted || checkRes?.aborted) {
            setTurnstileMessage('Lectura de huella cancelada.');
            return;
          }
          if (checkRes?.allowed) {
            startTurnstileOpen(checkRes.message || 'Acceso concedido · Torniquete abierto ✓');
            setHardwareNote(checkRes.message || `Huella reconocida ✓ (${capRes.huellaId || 'U.are.U 4500'})`);
            return;
          }
          if (checkRes?.unrecognized) {
            setHardwareNote('Huella nueva detectada · Selecciona un socio para vincularla.');
            setTurnstileMessage('Huella nueva detectada · Selecciona un socio para vincularla.');
            return;
          }
          notifyAccessDeniedTone();
          const deniedMsg = checkRes?.message || 'Acceso denegado en lector U.are.U 4500.';
          setHardwareNote(deniedMsg);
          setTurnstileState('Acceso Denegado');
          setTurnstileMessage(deniedMsg);
          if (checkRes?.memberId) setDeniedMemberId(checkRes.memberId);
          return;
        }
        setHardwareNote(`Huella leída correctamente ✓ (${capRes.huellaId || 'U.are.U 4500'})`);
        setTurnstileState('Huella leída ✓');
        setTurnstileMessage(
          capRes.message || 'Huella física leída correctamente desde U.are.U 4500 ✓'
        );
        return;
      }

      const errMsg =
        capRes?.error || capRes?.message || 'No se pudo capturar huella en U.are.U 4500.';
      setPhysicalScanError(errMsg);
      setHardwareNote(errMsg);
      setTurnstileMessage(errMsg);
    } finally {
      physicalAbortRef.current = null;
      setIsScanning(false);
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
        setHardwareNote(result.message || 'Lector U.are.U 4500 activo en Windows.');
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

  const triggerSimulatedFingerprintRead = async () => {
    setPhysicalScanError('');
    setHardwareNote('Verificando lectura en el padrón de huellas...');
    const res = await onPhysicalFingerprintCheckIn?.();
    if (!res?.allowed && onSimulateUnmatchedFingerprint) {
      onSimulateUnmatchedFingerprint();
    }
  };

  const cancelPhysicalFingerprintScan = () => {
    if (physicalAbortRef.current) {
      physicalAbortRef.current.abort();
      physicalAbortRef.current = null;
    }
    setIsScanning(false);
    setTurnstileMessage('Lectura cancelada.');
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
      startTurnstileOpen(bridgeRes.message || `Pulso 'OPEN' enviado a ${targetPort} ✓`);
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
      startTurnstileOpen(`Pulso serial enviado (${targetPort}) ✓`);
      return;
    }
    setTurnstileState('App Windows no detectada');
    setTurnstileMessage(`Abre J$O Recepción en Windows para operar el torniquete (${targetPort}).`);
  };

  const handleDetectUsbSerialPorts = async (target = 'turnstile') => {
    try {
      let webSerialInfo = '';
      if (isWebSerialSupported()) {
        const serialRes = await requestAndDetectSerialPort();
        if (serialRes.labels.length > 0) {
          webSerialInfo = serialRes.labels.slice(0, 3).join(', ');
        } else if (serialRes.portsCount > 0) {
          webSerialInfo = `${serialRes.portsCount} puerto(s) Web Serial`;
        }
      }

      const bridgeRes = await onDetectUsbPorts?.();
      const portsList = Array.isArray(bridgeRes?.ports) ? bridgeRes.ports : [];
      const portNames = portsList.map((p) => p.path || p.puerto).filter(Boolean);
      const firstPort = portNames[0] || '';
      if (firstPort) {
        setDetectedPortsLabel(portNames.slice(0, 3).join(', '));
        if (target === 'fingerprint' && onSaveUsbPort) {
          onSaveUsbPort(firstPort);
        } else if (target === 'turnstile' && onSaveTurnstileUsbConfig) {
          onSaveTurnstileUsbConfig({ puerto: firstPort });
        }
        return firstPort;
      } else if (webSerialInfo) {
        setDetectedPortsLabel(webSerialInfo);
        return webSerialInfo;
      } else {
        setDetectedPortsLabel('Sin puertos USB activos');
        return '';
      }
    } catch {
      setDetectedPortsLabel('Sin puertos USB activos');
      return '';
    }
  };

  const handleDetectScanner = async () => {
    if (scannerMode === 'bluetooth') {
      const avail = await recheckBluetoothAvailability();
      if (avail.supported && !avail.available) {
        setScannerConnectedState(false);
        setScannerNote('Bluetooth apagado en PC');
        return;
      }
      const res = await connectBluetoothScannerDevice();
      setScannerConnectedState(Boolean(res?.connected));
      setScannerNote(res?.deviceName || res?.message || 'Bluetooth verificado');
      if (res?.bluetoothOff) setBtOffAlert(true);
      return;
    }

    const detected = await handleDetectUsbSerialPorts('scanner');
    const verifiedUsb = Boolean(detected);
    saveHardwareConfig({
      barcode: {
        ...hardwareCfg.barcode,
        mode: 'usb',
        connected: verifiedUsb,
        deviceLabel: verifiedUsb ? detected : '',
      },
    });
    setScannerConnectedState(verifiedUsb);
    setScannerNote(
      verifiedUsb
        ? `USB detectado (${detected})`
        : 'Sin puerto USB detectado (escanea un código HID físico para verificar)'
    );
  };

  const handleConnectPrinter = async () => {
    if (printerMode === 'bluetooth_escpos') {
      const avail = await recheckBluetoothAvailability();
      if (avail.supported && !avail.available) {
        setPrinterConnectedState(false);
        setHardwareNote(
          'El Bluetooth de tu PC está apagado. Enciéndelo en Windows para vincular el equipo'
        );
        return;
      }
      const res = await connectBluetoothPrinter();
      setPrinterConnectedState(Boolean(res?.connected));
      setHardwareNote(res?.message || 'Bluetooth verificado.');
      if (res?.bluetoothOff) setBtOffAlert(true);
      saveHardwareConfig({
        printer: {
          ...hardwareCfg.printer,
          mode: 'bluetooth_escpos',
          bluetoothConnected: Boolean(res?.connected),
          bluetoothDeviceName: res?.deviceName || hardwareCfg.printer.bluetoothDeviceName,
        },
      });
      return;
    }

    const portLabel = await handleDetectUsbSerialPorts('printer');
    const verifiedUsb = Boolean(portLabel);
    saveHardwareConfig({
      printer: {
        ...hardwareCfg.printer,
        mode: 'system_usb',
        usbConnected: verifiedUsb,
        usbDeviceLabel: verifiedUsb ? portLabel : '',
      },
    });
    setPrinterConnectedState(verifiedUsb);
    setHardwareNote(
      verifiedUsb
        ? `Impresora USB detectada (${portLabel})`
        : 'Sin impresora USB/Serial detectada. Conéctala y vuelve a intentar.'
    );
  };

  const checadorMember = lastCheckinDisplay?.member || null;

  return (
    <div className="w-full max-w-full overflow-x-hidden space-y-5">
      {btOffAlert && (printerMode === 'bluetooth_escpos' || scannerMode === 'bluetooth') && (
        <div
          role="alert"
          className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-950 flex flex-wrap items-center justify-between gap-2"
        >
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="h-4 w-4 text-red-600 shrink-0" />
            El Bluetooth de tu PC está apagado. Enciéndelo en Windows para vincular el equipo
          </span>
          <button
            type="button"
            onClick={recheckBluetoothAvailability}
            className="rounded-xl border border-amber-800 bg-white px-3 py-1 text-[11px] font-extrabold text-amber-950 hover:bg-amber-950 hover:text-white transition cursor-pointer"
          >
            Volver a verificar
          </button>
        </div>
      )}

      {/* 1. Las 4 Tarjetas de Hardware en 1 Sola Línea Horizontal con Detección y Prueba */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 w-full">
        {/* Card 1: Lector de Huella */}
        <article className="rounded-2xl border border-neutral-200 bg-white p-4 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-neutral-950">
              <Fingerprint className={`h-4 w-4 shrink-0 ${isScanning ? 'animate-pulse' : ''}`} />
              <span>Lector de Huella</span>
            </div>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                readerUiConnected
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-neutral-100 text-neutral-600 border border-neutral-200'
              }`}
            >
              {readerUiConnected ? 'Conectado' : 'Desconectado'}
            </span>
          </div>

          <div className="text-[11px] text-neutral-600 truncate">
            Dispositivo:{' '}
            <strong className="font-mono text-neutral-950">
              {rawReaderLabel}
            </strong>
          </div>

          {physicalScanError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] font-semibold text-red-800 flex items-start gap-1.5">
              <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <span className="line-clamp-2">{physicalScanError}</span>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <button
              type="button"
              onClick={handleVerifyNativeReader}
              className="w-full inline-flex items-center justify-center gap-1 rounded-xl border border-neutral-300 bg-neutral-50 py-1.5 px-2 text-[11px] font-bold text-neutral-800 hover:border-neutral-950 cursor-pointer"
            >
              <Fingerprint className="h-3 w-3 shrink-0" /> Verificar lector U.are.U 4500 (USB)
            </button>
            <div className="flex gap-1.5">
              <button
                type="button"
                disabled={isScanning && !isNativeAppActive}
                onClick={triggerPhysicalFingerprintScan}
                style={!(isScanning && !isNativeAppActive) ? theme?.buttonStyle : undefined}
                className="flex-1 rounded-xl bg-neutral-950 text-white py-1.5 px-2.5 text-xs font-bold disabled:bg-neutral-200 disabled:text-neutral-600 hover:opacity-90 cursor-pointer"
              >
                {isScanning && !isNativeAppActive ? 'Esperando dedo...' : 'Leer huella física'}
              </button>
              {isScanning && !isNativeAppActive && (
                <button
                  type="button"
                  onClick={cancelPhysicalFingerprintScan}
                  className="rounded-xl border border-neutral-950 bg-white px-2.5 py-1.5 text-xs font-bold text-neutral-950 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <button
              type="button"
              disabled={isScanning}
              onClick={triggerSimulatedFingerprintRead}
              className="w-full rounded-xl border border-neutral-300 bg-white py-1.5 px-2.5 text-[11px] font-bold text-neutral-900 hover:border-neutral-950 cursor-pointer"
            >
              Simular / Probar lectura de huella
            </button>
          </div>
        </article>

        {/* Card 2: Torniquete */}
        <article
          className={`rounded-2xl border p-4 flex flex-col justify-between gap-2.5 transition ${
            countdown > 0
              ? 'border-neutral-950 bg-neutral-950 text-white'
              : /Acceso Denegado|ocupado|no encontrado|Error|sin conexión/i.test(turnstileState)
              ? 'border-red-300 bg-red-50 text-red-950'
              : 'border-neutral-200 bg-white text-neutral-950'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-extrabold">
              <DoorOpen className="h-4 w-4 shrink-0" />
              <span>Torniquete</span>
            </div>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                countdown > 0
                  ? 'bg-emerald-500 text-white'
                  : bridgeStatus?.hardware?.torniquete?.connected ||
                    gymConfig?.turnstileUsb?.conectado
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-neutral-100 text-neutral-600 border border-neutral-200'
              }`}
            >
              {bridgeStatus?.hardware?.torniquete?.connected ||
              gymConfig?.turnstileUsb?.conectado ||
              countdown > 0
                ? 'Conectado'
                : 'Desconectado'}
            </span>
          </div>

          <div className="text-[11px] opacity-85 truncate">
            Puerto:{' '}
            <strong className="font-mono">
              {bridgeStatus?.detectedComPort || bridgeStatus?.hardware?.torniquete?.port || detectedPortsLabel || turnstileBadge}
            </strong>{' '}
            · {turnstileState}
          </div>

          <div className="flex flex-col gap-1.5">
            <button
              type="button"
              onClick={() => handleDetectUsbSerialPorts('turnstile')}
              className={`w-full inline-flex items-center justify-center gap-1 rounded-xl border py-1.5 px-2 text-[11px] font-bold transition cursor-pointer ${
                countdown > 0
                  ? 'border-white/30 bg-white/10 text-white'
                  : 'border-neutral-300 bg-neutral-50 text-neutral-800 hover:border-neutral-950'
              }`}
            >
              <Usb className="h-3 w-3 shrink-0" /> Detectar Puerto USB / Serial
            </button>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={handleManualOpen}
                className="flex-1 rounded-xl border border-neutral-950 bg-white py-1.5 px-2.5 text-xs font-bold text-neutral-950 hover:bg-neutral-950 hover:text-white transition cursor-pointer"
              >
                Probar Pulso
              </button>
              {deniedMemberId && (
                <button
                  type="button"
                  onClick={() => onGoToChargeMember(deniedMemberId)}
                  style={theme.buttonStyle}
                  className="rounded-xl px-2.5 py-1.5 text-xs font-bold hover:opacity-90 cursor-pointer"
                >
                  Cobrar
                </button>
              )}
            </div>
          </div>
        </article>

        {/* Card 3: Pistola Escáner */}
        <article className="rounded-2xl border border-neutral-200 bg-white p-4 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-neutral-950">
              <Barcode className="h-4 w-4 shrink-0" />
              <span>Pistola Escáner</span>
            </div>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                scannerConnectedState
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-red-50 text-red-700 border border-red-200'
              }`}
            >
              {scannerConnectedState ? 'Conectado' : 'Desconectado'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1 rounded-xl border border-neutral-200 bg-neutral-100 p-0.5">
            {[
              { id: 'usb', label: 'USB' },
              { id: 'bluetooth', label: 'Bluetooth' },
            ].map((sm) => (
              <button
                key={sm.id}
                type="button"
                onClick={async () => {
                  setScannerMode(sm.id);
                  saveHardwareConfig({
                    barcode: { ...hardwareCfg.barcode, mode: sm.id },
                  });
                  if (sm.id === 'bluetooth') {
                    const avail = await recheckBluetoothAvailability();
                    setScannerConnectedState(
                      Boolean(avail.available && getBluetoothScannerStatus().connected)
                    );
                  } else {
                    setScannerConnectedState(Boolean(loadHardwareConfig().barcode.connected));
                  }
                }}
                className={`rounded-lg py-1 text-[11px] font-bold cursor-pointer ${
                  scannerMode === sm.id
                    ? 'bg-white text-neutral-950 shadow-xs'
                    : 'text-neutral-600'
                }`}
              >
                {sm.label}
              </button>
            ))}
          </div>

          <div className="text-[11px] text-neutral-600 truncate">
            {scannerNote || (scannerMode === 'bluetooth' ? 'Bluetooth HID / BLE' : 'HID USB / Serial')}
          </div>

          <div className="flex flex-col gap-1.5">
            <button
              type="button"
              onClick={handleDetectScanner}
              className="w-full inline-flex items-center justify-center gap-1 rounded-xl border border-neutral-300 bg-neutral-50 py-1.5 px-2 text-[11px] font-bold text-neutral-800 hover:border-neutral-950 cursor-pointer"
            >
              {scannerMode === 'bluetooth' ? (
                <Bluetooth className="h-3 w-3 shrink-0" />
              ) : (
                <Usb className="h-3 w-3 shrink-0" />
              )}
              Detectar Equipo / Conexión
            </button>

            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined') {
                  window.dispatchEvent(
                    new CustomEvent('gymflow:simulate-barcode', {
                      detail: { code: '7501000100014' },
                    })
                  );
                }
              }}
              className="w-full rounded-xl border border-neutral-950 bg-white py-1.5 px-2.5 text-xs font-bold text-neutral-950 hover:bg-neutral-950 hover:text-white transition cursor-pointer"
            >
              Probar Escáner
            </button>
          </div>
        </article>

        {/* Card 4: Impresora de Tickets */}
        <article className="rounded-2xl border border-neutral-200 bg-white p-4 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-neutral-950">
              <Printer className="h-4 w-4 shrink-0" />
              <span>Impresora de Tickets</span>
            </div>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                printerConnectedState
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-red-50 text-red-700 border border-red-200'
              }`}
            >
              {printerConnectedState ? 'Conectado' : 'Desconectado'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1 rounded-xl border border-neutral-200 bg-neutral-100 p-0.5">
            {[
              { id: 'system_usb', label: 'USB' },
              { id: 'bluetooth_escpos', label: 'Bluetooth' },
            ].map((pm) => (
              <button
                key={pm.id}
                type="button"
                onClick={async () => {
                  setPrinterMode(pm.id);
                  saveHardwareConfig({
                    printer: { ...hardwareCfg.printer, mode: pm.id },
                  });
                  if (pm.id === 'bluetooth_escpos') {
                    const avail = await recheckBluetoothAvailability();
                    setPrinterConnectedState(
                      Boolean(avail.available && getBluetoothPrinterStatus().connected)
                    );
                  } else {
                    setPrinterConnectedState(Boolean(loadHardwareConfig().printer.usbConnected));
                  }
                }}
                className={`rounded-lg py-1 text-[11px] font-bold cursor-pointer ${
                  printerMode === pm.id
                    ? 'bg-white text-neutral-950 shadow-xs'
                    : 'text-neutral-600'
                }`}
              >
                {pm.label}
              </button>
            ))}
          </div>

          {hardwareNote && (
            <p className="text-[10px] font-semibold text-neutral-600 truncate">{hardwareNote}</p>
          )}

          <div className="flex flex-col gap-1.5">
            <button
              type="button"
              onClick={handleConnectPrinter}
              className="w-full inline-flex items-center justify-center gap-1 rounded-xl border border-neutral-300 bg-neutral-50 py-1.5 px-2 text-[11px] font-bold text-neutral-800 hover:border-neutral-950 cursor-pointer"
            >
              {printerMode === 'bluetooth_escpos' ? (
                <Bluetooth className="h-3 w-3 shrink-0" />
              ) : (
                <Usb className="h-3 w-3 shrink-0" />
              )}
              Detectar Equipo / Conexión
            </button>
            <button
              type="button"
              onClick={() =>
                printThermalTicket(
                  {
                    type: 'prueba',
                    gymName: gymConfig?.nombreGym || 'J$O',
                    turno: 'Acceso',
                    items: [{ nombre: 'Ticket de prueba', qty: 1, precioMXN: 20, subtotal: 20 }],
                    totalMXN: 20,
                    metodo: 'Efectivo',
                  },
                  { ...hardwareCfg.printer, mode: printerMode }
                ).then((res) => {
                  if (res?.message) setHardwareNote(res.message);
                })
              }
              className="w-full rounded-xl border border-neutral-950 bg-white py-1.5 px-2.5 text-xs font-bold text-neutral-950 hover:bg-neutral-950 hover:text-white transition cursor-pointer"
            >
              Ticket de Prueba
            </button>
          </div>
        </article>
      </section>

      <LocalBridgeConnectorCard compact gymConfig={gymConfig} theme={theme} />

      {/* 2. Zona Principal: Checador (Izq) + Recepción Respaldo & Conexión USB (Arriba Derecha) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Izquierda: Checador en Recepción */}
        <section className="lg:col-span-7 rounded-2xl border border-neutral-200 bg-white overflow-hidden">
          <div className="border-b border-neutral-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                Checador en Recepción · Aforo: {liveOccupancy}/{gymConfig.capacidadMaxima}
              </div>
              <div className="text-base font-extrabold text-neutral-950">
                {checadorMember
                  ? lastCheckinDisplay.allowed === false
                    ? 'Último registro: Acceso denegado'
                    : 'Último registro: Acceso permitido'
                  : 'En espera de lectura de huella o respaldo'}
              </div>
            </div>

            <div className="font-mono text-xs sm:text-sm font-bold text-neutral-800 capitalize">
              {dateNow} · {clockNow}
            </div>
          </div>

          {/* Interruptor Lector Biométrico Activo (Auto Check-in) */}
          <div className="border-b border-neutral-100 bg-neutral-50/80 px-5 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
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
                className="h-4 w-4 accent-emerald-600 cursor-pointer"
              />
              <span className="text-xs font-extrabold text-neutral-900">
                Lector Biométrico Activo (Auto Check-in)
              </span>
            </label>

            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold border ${
                autoListeningActive || (autoCheckinEnabled && isNativeAppActive && !hasOpenModal)
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                  : autoCheckinEnabled && hasOpenModal
                  ? 'border-amber-300 bg-amber-50 text-amber-900'
                  : 'border-neutral-200 bg-white text-neutral-600'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  autoListeningActive || (autoCheckinEnabled && isNativeAppActive && !hasOpenModal)
                    ? 'bg-emerald-500 animate-pulse'
                    : autoCheckinEnabled && bridgeLectorOnline
                    ? 'bg-amber-500'
                    : 'bg-neutral-400'
                }`}
              />
              {autoListeningActive || (autoCheckinEnabled && isNativeAppActive && !hasOpenModal)
                ? 'Escuchando huellas en vivo...'
                : autoCheckinEnabled && hasOpenModal
                ? 'Pausado (ventana abierta)'
                : autoCheckinEnabled && !bridgeLectorOnline
                ? 'Esperando U.are.U 4500'
                : 'Apagado'}
            </span>
          </div>

          {autoUnrecognizedAlert && (
            <div
              role="alert"
              className="mx-5 mt-4 rounded-xl border border-red-400 bg-red-50 px-3.5 py-2.5 text-xs font-extrabold text-red-700 flex items-center gap-2"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
              <span>{autoUnrecognizedAlert}</span>
            </div>
          )}

          {checadorMember ? (
            <div className="p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <SafeImage
                    src={checadorMember.fotoUrl}
                    fallbackLabel={checadorMember.nombre}
                    className="h-16 w-16 rounded-2xl border border-neutral-300 text-xl shrink-0"
                  />
                  <div className="min-w-0 space-y-0.5">
                    <h2 className="text-xl sm:text-2xl font-extrabold text-neutral-950 truncate">
                      {checadorMember.nombre}
                    </h2>
                    <p className="text-xs sm:text-sm text-neutral-600">
                      {checadorMember.estadoEtiqueta} · Lleva{' '}
                      <strong className="text-neutral-950">{checadorMember.mesesEnGym || 1}</strong>{' '}
                      {(checadorMember.mesesEnGym || 1) === 1 ? 'mes' : 'meses'}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 shrink-0">
                  <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
                      Vencimiento
                    </div>
                    <div className="font-mono text-sm sm:text-base font-extrabold text-neutral-950">
                      {checadorMember.fechaVencimiento}
                    </div>
                  </div>
                  <div
                    className={`rounded-xl border px-3.5 py-2.5 ${
                      (checadorMember.adeudoMXN || 0) > 0
                        ? 'border-neutral-950 bg-neutral-950 text-white'
                        : 'border-neutral-200 bg-neutral-50 text-neutral-950'
                    }`}
                  >
                    <div className="text-[11px] font-semibold uppercase tracking-wide opacity-70">
                      Adeudo
                    </div>
                    <div className="font-mono text-sm sm:text-base font-extrabold">
                      {(checadorMember.adeudoMXN || 0) > 0
                        ? formatMXN(checadorMember.adeudoMXN)
                        : '$0'}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-8 text-center text-sm text-neutral-500">
              Coloca el dedo en el lector o usa el buscador de la derecha para registrar entrada.
            </div>
          )}
        </section>

        {/* Derecha Arriba: Recepción / Respaldo Huella + Conexión USB */}
        <section className="lg:col-span-5 space-y-4">
          <div className="rounded-2xl border border-neutral-200 bg-white p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm sm:text-base font-extrabold text-neutral-950 flex items-center gap-2">
                <Fingerprint className="h-4 w-4" /> Recepción (Respaldo Huella)
              </h2>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={isScanning}
                  onClick={triggerBiometricAccessVerify}
                  style={!isScanning ? theme.buttonStyle : undefined}
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold disabled:opacity-50 hover:opacity-90 cursor-pointer"
                >
                  <Fingerprint className="h-3.5 w-3.5" />
                  {isScanning ? 'Leyendo...' : 'Validar Acceso (Huella)'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowUsbPanel((prev) => !prev)}
                  className="inline-flex items-center gap-1 rounded-lg border border-neutral-300 bg-neutral-50 px-2.5 py-1 text-[11px] font-bold text-neutral-800 hover:border-neutral-950 cursor-pointer"
                >
                  <Settings2 className="h-3.5 w-3.5" />
                  {showUsbPanel ? 'Ocultar USB' : 'Conexión USB'}
                </button>
              </div>
            </div>

            <div className="relative">
              <Search className="h-4 w-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar socio por nombre o ID de huella..."
                className="w-full rounded-xl border border-neutral-300 bg-white pl-10 pr-3 py-2 text-sm text-neutral-950 placeholder-neutral-400 focus:border-neutral-950 focus:outline-none"
              />
            </div>

            {searchQuery.trim() !== '' && (
              <div className="divide-y divide-neutral-200 border border-neutral-200 rounded-xl overflow-hidden">
                {searchMatches.length === 0 ? (
                  <div className="p-4 text-xs text-neutral-500 text-center">Sin coincidencias.</div>
                ) : (
                  searchMatches.map((m) => (
                    <div
                      key={m.id}
                      className="p-3 bg-white flex items-center justify-between gap-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <SafeImage
                          src={m.fotoUrl}
                          fallbackLabel={m.nombre}
                          className="h-9 w-9 rounded-lg shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-neutral-950 truncate">
                            {m.nombre}
                          </div>
                          <div className="text-[11px] text-neutral-500">
                            Vence {m.fechaVencimiento} ·{' '}
                            {m.adeudoMXN > 0 ? `Debe ${formatMXN(m.adeudoMXN)}` : 'Sin adeudo'}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={isScanning}
                        onClick={() => triggerCheckInForMember(m.id, 'Respaldo recepción')}
                        style={theme.buttonStyle}
                        className="shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold hover:opacity-90 cursor-pointer"
                      >
                        Checar entrada
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              <label className="flex items-center justify-between gap-2 rounded-xl border border-neutral-200 px-3 py-2.5 cursor-pointer text-xs">
                <span className="font-semibold text-neutral-900">Pantallazo al entrar</span>
                <input
                  type="checkbox"
                  checked={gymConfig.mostrarPantallazo !== false}
                  onChange={() => onToggleSplash?.()}
                  className="h-4 w-4 accent-neutral-950 cursor-pointer"
                />
              </label>

              <label className="flex items-center justify-between gap-2 rounded-xl border border-neutral-200 px-3 py-2.5 cursor-pointer text-xs">
                <span className="font-semibold text-neutral-900">
                  Tolerancia ({graceDaysLimit || 1} día)
                </span>
                <input
                  type="checkbox"
                  checked={graceRuleEnabled}
                  onChange={() => onToggleGraceRule?.()}
                  className="h-4 w-4 accent-neutral-950 cursor-pointer"
                />
              </label>
            </div>
          </div>

          {showUsbPanel && (
            <div className="space-y-3">
              <HardwarePeripheralsPanel
                gymConfig={gymConfig}
                products={products}
                theme={theme}
                onSaveHardwareConfig={onSaveHardwareConfig}
                onSimulateFingerprint={triggerSimulatedFingerprintRead}
              />
              <UsbReaderPanel
                compact
                usbReader={gymConfig?.usbReader}
                theme={theme}
                onDetectPorts={onDetectUsbPorts}
                onSavePort={onSaveUsbPort}
                onTestReader={onTestUsbReader}
              />
              <TurnstileUsbPanel
                compact
                turnstileUsb={gymConfig?.turnstileUsb}
                theme={theme}
                onDetectPorts={onDetectUsbPorts}
                onSaveConfig={onSaveTurnstileUsbConfig}
                onTestTurnstile={async (payload) => {
                  const res = await onTestTurnstileUsb?.(payload);
                  if (res?.conectado) {
                    startTurnstileOpen(res.mensaje);
                  } else if (res?.mensaje) {
                    setTurnstileState(
                      classifyComOpenError(res.mensaje, payload?.puerto || turnstilePort)
                    );
                    setTurnstileMessage(res.mensaje);
                  }
                  return res;
                }}
              />
              {isAdmin && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setShowGuide((prev) => !prev)}
                    className="text-xs font-semibold text-neutral-600 underline cursor-pointer"
                  >
                    {showGuide ? 'Ocultar guía API local' : 'Ver guía API local'}
                  </button>
                </div>
              )}
              {showGuide && isAdmin && <HardwareGuidePanel />}
            </div>
          )}
        </section>
      </div>

      {/* 2.5 Control Híbrido de Salidas y Socios Actualmente Dentro */}
      <section className="w-full rounded-2xl border border-neutral-200 bg-white p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-neutral-100 pb-3">
          <div className="space-y-0.5">
            <h2 className="text-sm sm:text-base font-extrabold text-neutral-950 flex items-center gap-2">
              <LogOut className="h-4 w-4 shrink-0" /> Control de Salidas y Aforo en Vivo
            </h2>
            <p className="text-xs text-neutral-500">
              {exitMode === 'huella'
                ? 'Modo Huella Automática activo: al detectar huella de un socio dentro, registra su salida y estancia automáticamente.'
                : 'Modo Salida Libre con Botón activo: permite registrar salidas anónimas (-1) sin huella o marcar salidas manuales.'}
            </p>
          </div>

          {/* Switch Modo de Salida */}
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-neutral-100 p-1 w-full sm:w-auto shrink-0">
            <button
              type="button"
              onClick={() => onChangeExitMode?.('huella')}
              className={`min-h-[44px] sm:min-h-0 rounded-lg px-3 py-2 text-xs font-bold transition cursor-pointer ${
                exitMode === 'huella'
                  ? 'bg-neutral-950 text-white shadow-xs'
                  : 'text-neutral-700 hover:text-neutral-950'
              }`}
            >
              Salida con Huella
            </button>
            <button
              type="button"
              onClick={() => onChangeExitMode?.('boton')}
              className={`min-h-[44px] sm:min-h-0 rounded-lg px-3 py-2 text-xs font-bold transition cursor-pointer ${
                exitMode === 'boton'
                  ? 'bg-neutral-950 text-white shadow-xs'
                  : 'text-neutral-700 hover:text-neutral-950'
              }`}
            >
              Salida Libre con Botón
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Botón táctil Salida Libre por Botón / Estado de Huella Salida */}
          <div className="lg:col-span-5 rounded-xl border border-neutral-200 bg-neutral-50 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-neutral-500">
                Aforo actual dentro
              </span>
              <span className="font-mono text-lg font-black text-neutral-950">
                {liveOccupancy} / {gymConfig?.capacidadMaxima || 120}
              </span>
            </div>

            {exitMode === 'huella' ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-semibold text-emerald-900">
                Lector biométrico listo en modo salida automática: al escanear a un socio activo en piso, descuenta -1 y guarda su tiempo de estancia.
              </div>
            ) : (
              <div className="rounded-xl border border-neutral-200 bg-white px-3 py-2.5 text-xs text-neutral-600">
                Ideal cuando el socio presiona botón físico de torniquete al salir sin pasar huella.
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                onSimulateExit?.({ modeOverride: 'boton', method: 'Botón Torniquete' });
                setTurnstileMessage('Salida anónima por botón registrada (-1 aforo).');
              }}
              style={exitMode === 'boton' ? theme?.buttonStyle : undefined}
              className={`w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-extrabold transition cursor-pointer ${
                exitMode === 'boton'
                  ? 'hover:opacity-90'
                  : 'border border-neutral-300 bg-white text-neutral-900 hover:border-neutral-950'
              }`}
            >
              <LogOut className="h-4 w-4 shrink-0" />
              Registrar Salida (Botón Torniquete)
            </button>
          </div>

          {/* Socios Actualmente Dentro del Gimnasio */}
          <div className="lg:col-span-7 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-neutral-600 inline-flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5" />
                Socios en piso ahora ({membersOnFloor.length})
              </span>
            </div>

            {membersOnFloor.length === 0 ? (
              <p className="rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-5 text-center text-xs text-neutral-500">
                Ningún socio marcado dentro del gimnasio en este momento.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-60 overflow-y-auto pr-1">
                {membersOnFloor.map((m) => (
                  <div
                    key={`floor-${m.id}`}
                    className="flex items-center justify-between gap-2.5 rounded-xl border border-neutral-200 bg-neutral-50 p-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <SafeImage
                        src={m.fotoUrl}
                        fallbackLabel={m.nombre}
                        className="h-9 w-9 rounded-lg shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-neutral-950 truncate">
                          {m.nombre}
                        </div>
                        <div className="text-[11px] text-neutral-500 truncate">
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
                      className="min-h-[44px] sm:min-h-0 shrink-0 rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs font-bold text-neutral-900 hover:border-neutral-950 hover:bg-neutral-950 hover:text-white transition cursor-pointer"
                    >
                      Marcar salida
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 3. Log en Tiempo Real de Accesos (Entradas y Salidas) */}
      <section className="w-full rounded-2xl border border-neutral-200 bg-white p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm sm:text-base font-extrabold text-neutral-950">
            Log en tiempo real de accesos
          </h3>
          <span className="font-mono text-xs text-neutral-500">{accessLogs.length} eventos</span>
        </div>

        {accessLogs.length === 0 ? (
          <p className="text-xs text-neutral-400 py-6 text-center border border-neutral-200 rounded-xl">
            Aún no hay entradas registradas hoy.
          </p>
        ) : (
          <>
            {/* Vista Tarjetas Móvil */}
            <div className="sm:hidden space-y-2.5 max-h-80 overflow-y-auto">
              {accessLogs.map((log) => (
                <div
                  key={`mob-${log.id}`}
                  className="rounded-xl border border-neutral-200 bg-neutral-50 p-3.5 flex items-center justify-between gap-2.5"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-xs font-extrabold text-neutral-950 truncate">
                      {log.socioNombre}
                    </div>
                    <div className="text-[11px] text-neutral-500 truncate">
                      {log.metodo || log.estadoMembresia || 'Registro'}
                      {log.tiempoEstancia ? ` · Estancia ${log.tiempoEstancia}` : ''}
                    </div>
                  </div>
                  <div className="shrink-0 text-right space-y-1">
                    <div className="font-mono text-xs font-bold text-neutral-700">{log.hora}</div>
                    {log.tipoEvento === 'salida' && (
                      <span className="inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                        Salida
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Tabla Escritorio */}
            <div className="hidden sm:block w-full overflow-x-auto rounded-xl border border-neutral-200 max-h-80 overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                    <th className="py-2.5 px-4 w-36">Hora</th>
                    <th className="py-2.5 px-4">Nombre del socio / Evento</th>
                    <th className="py-2.5 px-4">Detalle</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 bg-white">
                  {accessLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-neutral-50">
                      <td className="py-2.5 px-4 font-mono font-bold text-neutral-700 whitespace-nowrap">
                        {log.hora}
                      </td>
                      <td className="py-2.5 px-4 font-bold text-neutral-950">
                        <span>{log.socioNombre}</span>
                        {log.tipoEvento === 'salida' && (
                          <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-900">
                            Salida{log.tiempoEstancia ? ` · ${log.tiempoEstancia}` : ''}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-neutral-600">
                        {log.detalle || log.metodo || 'Acceso'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

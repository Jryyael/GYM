import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BarChart3,
  Barcode,
  ChevronDown,
  CloudUpload,
  CreditCard,
  DoorOpen,
  Dumbbell,
  Fingerprint,
  LifeBuoy,
  Lock,
  LogOut,
  Monitor,
  Printer,
  RefreshCw,
  RotateCcw,
  Settings,
  Smartphone,
  Trophy,
  User,
  Users,
  Wallet,
  Wifi,
  WifiOff,
  Wrench,
  X,
} from 'lucide-react';
import { getTurnstileBadgeInfo } from '../services/gymApi';
import { getBridgeStatus, getLatestNativeHardwareStatus, isNativeWebView2 } from '../services/hardwareBridge';
import { loadHardwareConfig } from '../services/hardwareConfigStore';
import {
  checkBluetoothAvailability,
  getBluetoothPrinterStatus,
  getBluetoothScannerStatus,
  subscribeBluetoothAvailability,
} from '../services/thermalPrinterService';
import { subscribeSerialPortEvents } from '../services/accessHardwareService';
import SafeImage from './SafeImage';
import BlackHorseLogo from './BlackHorseLogo';
import ShiftAnimatedBadge from './ShiftAnimatedBadge';
import RoleBadge, { RoleIcon, normalizeRoleKey } from './RoleBadge';

function formatOfficialNavRole(rol) {
  if (rol === 'Admin') return 'Admin';
  if (rol === 'Coach') return 'Coach';
  return 'Recepcionista';
}

const UNIFIED_NAV_ITEMS = [
  { id: 'membresias', label: 'Membresías', icon: CreditCard },
  { id: 'cash', label: 'Caja', icon: Wallet },
  { id: 'access', label: 'Accesos', icon: Fingerprint },
  { id: 'routines', label: 'Rutinas', icon: Dumbbell },
  { id: 'machines', label: 'Máquinas', icon: Wrench },
  { id: 'coaches', label: 'Coaches', icon: Users },
  { id: 'roulette', label: 'Pase de Temporada', icon: Trophy },
  { id: 'reports', label: 'Reportes', icon: BarChart3 },
  { id: 'settings', label: 'Ajustes', icon: Settings },
];

export default function Navbar({
  activeTab,
  onSelectTab,
  gymConfig,
  theme,
  currentShift = 'Matutino',
  isCashOpen = true,
  onCloseCashShift,
  liveOccupancy,
  totalMembers,
  backendOnline,
  localBridgeOnline = backendOnline,
  canUseHardwareBridge = true,
  connectivityMode = 'auto',
  isOfflineEffective = false,
  isSyncing = false,
  pendingSyncCount = 0,
  onChangeConnectivityMode,
  onForceSync,
  onSyncMembersToCloud,
  isSyncingMembersCloud = false,
  hardwareStatus = null,
  fingerprintState = null,
  ramTemplatesCount = 0,
  syncingTemplates = false,
  onSyncFingerprints,
  onRestartFingerprintReader,
  onReleaseAndRestartReader,
  pendingCoachRequestsCount = 0,
  onOpenPortal,
  activeUser,
  users = [],
  isAdmin = true,
  isManagerOrAdmin = true,
  canEditCoach = false,
  canOperateReception = true,
  onSwitchUser,
  onLockOrSwitchOperator,
  onOpenSecondMonitor,
  onQuickOpenDoor,
  onOpenSupportTicket,
  onResetDemo,
  onLogout,
  isResetting,
  initialSystemMenuOpen = false,
}) {
  const [showPinModal, setShowPinModal] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [showSystemMenu, setShowSystemMenu] = useState(Boolean(initialSystemMenuOpen));
  const [showConnectivityModal, setShowConnectivityModal] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [hwRevision, setHwRevision] = useState(0);
  const [btRadioAvailable, setBtRadioAvailable] = useState(true);
  const [liveNativeHw, setLiveNativeHw] = useState(() => hardwareStatus || getLatestNativeHardwareStatus());

  useEffect(() => {
    if (hardwareStatus) {
      setLiveNativeHw(hardwareStatus);
    }
  }, [hardwareStatus]);

  const systemMenuRef = useRef(null);
  const userMenuRef = useRef(null);

  useEffect(() => {
    let mounted = true;
    if (isNativeWebView2() && !liveNativeHw) {
      getBridgeStatus().then((st) => {
        if (mounted && st?.nativeApp) {
          setLiveNativeHw(st);
        }
      });
    }
    checkBluetoothAvailability().then((res) => {
      if (mounted && res.supported) {
        setBtRadioAvailable(res.available);
      }
    });
    const bump = () => setHwRevision((r) => r + 1);
    const onNativeHwStatus = (evt) => {
      if (!mounted) return;
      if (evt?.detail && typeof evt.detail === 'object') {
        setLiveNativeHw(evt.detail);
      }
      bump();
    };
    const unsubBt = subscribeBluetoothAvailability((avail) => {
      if (mounted) setBtRadioAvailable(avail);
      bump();
    });
    const unsubSerial = subscribeSerialPortEvents({ onConnect: bump, onDisconnect: bump });
    if (typeof window !== 'undefined') {
      window.addEventListener('gymflow:hardware-status-changed', bump);
      window.addEventListener('jso:hardware-status', onNativeHwStatus);
      window.addEventListener('storage', bump);
    }
    return () => {
      mounted = false;
      unsubBt();
      unsubSerial();
      if (typeof window !== 'undefined') {
        window.removeEventListener('gymflow:hardware-status-changed', bump);
        window.removeEventListener('jso:hardware-status', onNativeHwStatus);
        window.removeEventListener('storage', bump);
      }
    };
  }, []);

  useEffect(() => {
    if (!showSystemMenu && !showUserMenu) return undefined;
    const handleOutside = (e) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target)) {
        setShowUserMenu(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') {
        setShowSystemMenu(false);
        setShowUserMenu(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [showSystemMenu, showUserMenu]);

  const isDarkHeader = theme?.headerIsDark;
  const subtleBorder = isDarkHeader ? 'border-white/15' : 'border-neutral-200';
  const subtleBg = isDarkHeader ? 'bg-white/10' : 'bg-neutral-100/80';
  const mutedText = isDarkHeader ? 'text-white/75' : 'text-neutral-600';

  const rawRole = activeUser?.rol || (isAdmin ? 'Admin' : 'Recepcionista');
  const activeRole = normalizeRoleKey(rawRole);
  const activeRoleLabel = formatOfficialNavRole(activeRole);

  const canViewItem = (id) => {
    if (activeRole === 'Admin' || isAdmin) return true;
    if (activeRole === 'Coach') {
      return (
        ['routines', 'machines'].includes(id) ||
        (canOperateReception && ['membresias', 'cash', 'access'].includes(id))
      );
    }
    return ['membresias', 'cash', 'access', 'routines', 'machines'].includes(id);
  };

  const visibleNavItems = UNIFIED_NAV_ITEMS.filter(
    (item, idx, arr) =>
      canViewItem(item.id) && arr.findIndex((other) => other.id === item.id) === idx
  );
  const normalizedActiveTab = activeTab === 'turnstile' ? 'access' : activeTab;

  const hasWebViewBridge = isNativeWebView2() || Boolean(liveNativeHw?.nativeApp);
  const hasHardwareBridgeActive = hasWebViewBridge || (canUseHardwareBridge && localBridgeOnline);

  const usbReader = gymConfig?.usbReader || {
    puerto: 'DigitalPersona U.are.U 4500',
    conectado: false,
  };
  const usbConnected =
    canUseHardwareBridge &&
    hasHardwareBridgeActive &&
    (hasWebViewBridge
      ? liveNativeHw && typeof liveNativeHw.fingerprintConnected === 'boolean'
        ? liveNativeHw.fingerprintConnected || Boolean(liveNativeHw.nativeApp)
        : true
      : Boolean(usbReader.conectado));

  const [debouncedFpOccupied, setDebouncedFpOccupied] = useState(false);
  const rawFpOccupied = Boolean(
    fingerprintState?.readerOccupiedByOtherApp || fingerprintState?.turnstileOccupied
  );
  useEffect(() => {
    if (!rawFpOccupied) {
      setDebouncedFpOccupied(false);
      return undefined;
    }
    const timer = setTimeout(() => setDebouncedFpOccupied(true), 1500);
    return () => clearTimeout(timer);
  }, [rawFpOccupied]);

  const [debouncedFpDisconnected, setDebouncedFpDisconnected] = useState(false);
  useEffect(() => {
    if (!canUseHardwareBridge || usbConnected) {
      setDebouncedFpDisconnected(false);
      return undefined;
    }
    const timer = setTimeout(() => setDebouncedFpDisconnected(true), 1500);
    return () => clearTimeout(timer);
  }, [canUseHardwareBridge, usbConnected]);

  const [debouncedTurnDisconnected, setDebouncedTurnDisconnected] = useState(false);
  const turnstileUsb = gymConfig?.turnstileUsb || {};
  const { label: rawTurnLabel, connected: rawTurnConnected } = getTurnstileBadgeInfo(turnstileUsb);
  const turnConnected =
    canUseHardwareBridge &&
    hasHardwareBridgeActive &&
    (liveNativeHw && typeof liveNativeHw.turnstileConnected === 'boolean'
      ? liveNativeHw.turnstileConnected
      : rawTurnConnected);
  useEffect(() => {
    if (!canUseHardwareBridge || turnConnected) {
      setDebouncedTurnDisconnected(false);
      return undefined;
    }
    const timer = setTimeout(() => setDebouncedTurnDisconnected(true), 1500);
    return () => clearTimeout(timer);
  }, [canUseHardwareBridge, turnConnected]);
  const hardwareNotDetected = canUseHardwareBridge && !hasHardwareBridgeActive;
  const usbLabel = hardwareNotDetected
    ? 'Hardware local no detectado en este equipo'
    : usbConnected
    ? `USB: ${liveNativeHw?.readerLabel || 'DigitalPersona U.are.U 4500'} ✓`
    : 'USB: Desconectado';

  const turnLabel = hardwareNotDetected
    ? 'Hardware local no detectado en este equipo'
    : liveNativeHw && typeof liveNativeHw.turnstileConnected === 'boolean'
    ? liveNativeHw.turnstileConnected
      ? `Torniquete: ${liveNativeHw.detectedComPort || liveNativeHw.defaultPort || turnstileUsb.puerto || 'USB CH340'} ✓`
      : `Torniquete: ${liveNativeHw.detectedComPort || liveNativeHw.defaultPort || 'USB'} desconectado`
    : rawTurnLabel;

  const liveHwConfig = loadHardwareConfig(gymConfig?.hardwareConfig);
  void hwRevision;
  const scannerConnected =
    canUseHardwareBridge &&
    hasHardwareBridgeActive &&
    (liveNativeHw && typeof liveNativeHw.scannerConnected === 'boolean'
      ? Boolean(
          liveNativeHw.scannerConnected ||
            (liveHwConfig.barcode.mode === 'bluetooth'
              ? btRadioAvailable && getBluetoothScannerStatus().connected
              : liveHwConfig.barcode.connected)
        )
      : liveHwConfig.barcode.mode === 'bluetooth'
      ? Boolean(btRadioAvailable && getBluetoothScannerStatus().connected)
      : Boolean(liveHwConfig.barcode.connected));
  const printerConnected =
    canUseHardwareBridge &&
    hasHardwareBridgeActive &&
    (liveNativeHw && typeof liveNativeHw.printerConnected === 'boolean'
      ? Boolean(
          liveNativeHw.printerConnected ||
            (liveHwConfig.printer.mode === 'bluetooth_escpos'
              ? btRadioAvailable && getBluetoothPrinterStatus().connected
              : liveHwConfig.printer.usbConnected)
        )
      : liveHwConfig.printer.mode === 'bluetooth_escpos'
      ? Boolean(btRadioAvailable && getBluetoothPrinterStatus().connected)
      : Boolean(liveHwConfig.printer.usbConnected));

  const peripheralItems = [
    {
      id: 'fingerprint',
      label: 'Lector de Huella',
      connected: usbConnected,
      icon: Fingerprint,
    },
    {
      id: 'turnstile',
      label: 'Torniquete COM',
      connected: turnConnected,
      icon: DoorOpen,
    },
    {
      id: 'scanner',
      label: 'Pistola Escáner',
      connected: scannerConnected,
      icon: Barcode,
    },
    {
      id: 'printer',
      label: 'Impresora de Tickets',
      connected: printerConnected,
      icon: Printer,
    },
  ];

  const syncStatusLabel = isSyncing
    ? `Sincronizando (${pendingSyncCount})...`
    : isOfflineEffective
    ? `Offline · ${pendingSyncCount} respaldados localmente`
    : pendingSyncCount > 0
    ? `En línea · ${pendingSyncCount} por subir`
    : 'En línea · Sincronizado';

  const nextConnectivityMode =
    connectivityMode === 'auto'
      ? 'offline'
      : connectivityMode === 'offline'
      ? 'online'
      : 'auto';
  const connectivityModeLabel =
    connectivityMode === 'offline'
      ? 'Modo Offline'
      : connectivityMode === 'online'
      ? 'Modo En Línea'
      : 'Automático';

  const statusPillLabel = isSyncing
    ? `Sincronizando (${pendingSyncCount})`
    : isOfflineEffective
    ? `Offline · ${pendingSyncCount} respaldados localmente`
    : pendingSyncCount > 0
    ? `En línea · ${pendingSyncCount} por subir`
    : 'En línea · Sincronizado';

  const statusDotClass = isSyncing
    ? 'bg-amber-500 animate-pulse'
    : isOfflineEffective
    ? 'bg-red-500'
    : 'bg-emerald-500';

  const adminAccount = users.find((u) => u.rol === 'Admin' && u.activo !== false);

  const handleRoleButtonClick = () => {
    setShowUserMenu(false);
    setShowSystemMenu(false);
    if (isAdmin) {
      onSelectTab('settings');
    } else {
      setPinInput('');
      setShowPinModal(true);
    }
  };

  const handleUnlockAdmin = (e) => {
    e.preventDefault();
    if (!adminAccount || !onSwitchUser) return;
    const ok = onSwitchUser({ userId: adminAccount.id, pin: pinInput });
    if (ok) {
      setShowPinModal(false);
      setPinInput('');
    }
  };

  const renderNavButton = (item) => {
    const Icon = item.icon;
    const isActive = normalizedActiveTab === item.id;
    return (
      <button
        key={item.id}
        type="button"
        data-active={isActive ? 'true' : 'false'}
        onClick={() => onSelectTab(item.id)}
        style={isActive ? { backgroundColor: 'var(--brand-primary, #E10600)', color: '#FFFFFF', borderColor: 'var(--brand-primary, #E10600)' } : undefined}
        className={`bh-nav-tab group flex-1 whitespace-nowrap shrink-0 h-9 inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-xs sm:text-sm font-bold cursor-pointer ${
          isActive
            ? 'shadow-sm shadow-red-600/20'
            : 'text-[#0F172A] hover:bg-slate-100 hover:text-slate-950'
        }`}
      >
        <Icon className="bh-nav-icon h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
        <span>{item.label}</span>
        {item.id === 'routines' && pendingCoachRequestsCount > 0 && (
          <span
            className={`inline-flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 font-mono text-[10px] font-extrabold ${
              isActive ? 'bg-white text-[#E10600]' : 'bg-[#E10600] text-white'
            }`}
          >
            {pendingCoachRequestsCount}
          </span>
        )}
      </button>
    );
  };

  return (
    <>
    <header
      style={{ backgroundColor: '#09090B', color: '#FFFFFF' }}
      className="sticky top-0 z-40 w-full max-w-full overflow-x-hidden shadow-xs"
    >
      <div className="w-full bg-[#09090B] border-b border-[#27272A]">
        <div className="mx-auto w-full max-w-[1440px] px-3 sm:px-6 lg:px-8">
          {/* Compact Single-Band Black Top Row */}
          <div className="flex flex-wrap lg:flex-nowrap items-center justify-between gap-2 py-2">
            {/* Left: Brand Identity (BLACK HORSE SVG / Custom Multi-Gym) + Occupancy + Quick Hardware Actions */}
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => onSelectTab('membresias')}
                className="inline-flex items-center text-left cursor-pointer group shrink-0 py-0.5"
              >
                <BlackHorseLogo
                  variant="auto"
                  brandName={theme?.brandName || gymConfig?.nombreGym || 'BLACK HORSE'}
                  slogan={theme?.brandSlogan || gymConfig?.eslogan || 'WE MAKE PRO ATHLETES'}
                  logoUrl={gymConfig?.logoUrl}
                  primaryColor={theme?.brandPrimary || '#E10600'}
                  accentColor={theme?.brandAccent || '#FFFFFF'}
                  lightText={true}
                  size="sm"
                />
              </button>

              <div
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#27272A] bg-[#18181B] px-2.5 py-1 text-[11px] text-white whitespace-nowrap shadow-2xs"
              >
                <span>
                  <span className="text-zinc-300 font-medium">En gym: </span>
                  <strong className="font-mono font-extrabold text-white">{liveOccupancy}</strong>
                </span>
                <span className="text-zinc-600">|</span>
                <span>
                  <span className="text-zinc-300 font-medium">Socios: </span>
                  <strong className="font-mono font-extrabold text-white">{totalMembers}</strong>
                </span>
              </div>

              {onOpenSecondMonitor && (
                <button
                  type="button"
                  onClick={onOpenSecondMonitor}
                  title="Abrir pantalla del Segundo Monitor"
                  className="hidden sm:inline-flex whitespace-nowrap items-center gap-1.5 rounded-lg border border-[#27272A] bg-[#18181B] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-zinc-800 hover:border-zinc-600 transition cursor-pointer shrink-0 shadow-2xs"
                >
                  <Monitor className="h-3.5 w-3.5 text-zinc-200 shrink-0 pointer-events-none" />
                  <span className="pointer-events-none text-white">2do Monitor</span>
                </button>
              )}

              {onQuickOpenDoor && (
                <button
                  type="button"
                  onClick={onQuickOpenDoor}
                  style={theme?.buttonStyle}
                  title="Enviar pulso para abrir puerta / torniquete"
                  className="relative z-10 whitespace-nowrap inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-bold hover:opacity-90 transition cursor-pointer select-none shrink-0"
                >
                  <DoorOpen className="h-3.5 w-3.5 shrink-0 pointer-events-none" />
                  <span className="pointer-events-none">Abrir Torniquete</span>
                </button>
              )}
            </div>

            {/* Right Utilities: Peripheral Strip, Discrete Sync Badge & Compact Menu */}
            <div className="flex flex-wrap items-center justify-end gap-1.5 sm:gap-2 min-w-0">
              {/* Compact 4-Peripheral Status Strip + Reiniciar lector */}
              <div
                aria-label="Estado de periféricos"
                className="inline-flex items-center gap-1 rounded-lg border border-[#27272A] bg-[#18181B] px-1.5 py-0.5"
              >
                {peripheralItems.map((hw) => {
                  const HwIcon = hw.icon;
                  const isFingerprint = hw.id === 'fingerprint';
                  const isTurnstile = hw.id === 'turnstile';
                  const fpReconnecting =
                    isFingerprint &&
                    Boolean(
                      fingerprintState?.reconnecting ||
                        fingerprintState?.restartPending ||
                        (!hw.connected && !debouncedFpDisconnected)
                    );
                  const turnReconnecting = isTurnstile && !hw.connected && !debouncedTurnDisconnected;
                  const fpStatusLabel = fpReconnecting
                    ? 'Reconectando lector...'
                    : turnReconnecting
                    ? 'Verificando puerto COM...'
                    : hw.connected
                    ? 'Conectado'
                    : hardwareNotDetected
                    ? 'Sin puente WebView2'
                    : 'Desconectado';
                  return (
                    <button
                      key={hw.id}
                      type="button"
                      onClick={() => onSelectTab('access')}
                      title={`${hw.label}: ${fpStatusLabel}`}
                      aria-label={`${hw.label}: ${fpStatusLabel}`}
                      className={`h-6 w-6 inline-flex items-center justify-center rounded-md border transition cursor-pointer ${
                        fpReconnecting || turnReconnecting
                          ? 'bg-amber-500/20 text-amber-300 border-amber-500/50 animate-pulse'
                          : hw.connected
                          ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40 hover:bg-emerald-500/30'
                          : 'bg-rose-500/20 text-rose-400 border-rose-500/40 hover:bg-rose-500/30'
                      }`}
                    >
                      <HwIcon className="h-3 w-3 shrink-0 pointer-events-none" />
                    </button>
                  );
                })}
                {canUseHardwareBridge && (
                  <span
                    title="Plantillas biométricas cargadas en memoria RAM del lector"
                    className="hidden sm:inline-flex items-center rounded-md border border-zinc-700 bg-zinc-900/90 px-1.5 py-0.5 text-[10px] font-mono font-bold text-emerald-300"
                  >
                    {ramTemplatesCount || fingerprintState?.ramTemplatesCount || 0} huellas activas
                  </span>
                )}
                {canUseHardwareBridge && onSyncFingerprints && (
                  <button
                    type="button"
                    disabled={Boolean(syncingTemplates || fingerprintState?.syncingTemplates)}
                    onClick={onSyncFingerprints}
                    title="Descargar huellas desde Supabase y recargar el comparador biométrico"
                    className="whitespace-nowrap inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-[10px] font-bold text-zinc-100 hover:bg-zinc-800 hover:text-white disabled:opacity-50 transition cursor-pointer"
                  >
                    <RefreshCw
                      className={`h-2.5 w-2.5 shrink-0 text-emerald-400 ${
                        syncingTemplates || fingerprintState?.syncingTemplates ? 'animate-spin' : ''
                      }`}
                    />
                    <span className="hidden md:inline">Sincronizar huellas</span>
                  </button>
                )}
                {canUseHardwareBridge && (onReleaseAndRestartReader || onRestartFingerprintReader) && (
                  <button
                    type="button"
                    disabled={Boolean(fingerprintState?.restartPending || fingerprintState?.releasePending)}
                    onClick={() =>
                      debouncedFpOccupied && onReleaseAndRestartReader
                        ? onReleaseAndRestartReader()
                        : onRestartFingerprintReader?.()
                    }
                    title={
                      debouncedFpOccupied
                        ? 'Liberar programa anterior y reiniciar lector/COM en 1 clic'
                        : 'Reiniciar lector U.are.U 4500 en 1 clic'
                    }
                    className={`whitespace-nowrap inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-bold disabled:opacity-50 transition cursor-pointer ${
                      debouncedFpOccupied
                        ? 'border-rose-500/70 bg-rose-600 text-white hover:bg-rose-700 animate-pulse'
                        : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800 hover:text-white'
                    }`}
                  >
                    <RotateCcw
                      className={`h-2.5 w-2.5 shrink-0 ${
                        fingerprintState?.restartPending ||
                        fingerprintState?.releasePending ||
                        fingerprintState?.reconnecting
                          ? 'animate-spin text-amber-300'
                          : debouncedFpOccupied
                          ? 'text-white'
                          : 'text-[#E10600]'
                      }`}
                    />
                    <span className="hidden sm:inline">
                      {fingerprintState?.releasePending
                        ? 'Liberando...'
                        : debouncedFpOccupied
                        ? 'Liberar Lector'
                        : 'Reiniciar lector'}
                    </span>
                  </button>
                )}
              </div>

              {/* Sync Indicator Pill + Sincronizar ahora */}
              <div className="relative inline-flex items-center gap-1" ref={systemMenuRef}>
                <button
                  type="button"
                  aria-expanded={showSystemMenu}
                  onClick={() => {
                    setShowUserMenu(false);
                    setShowSystemMenu((prev) => !prev);
                  }}
                  title={`${syncStatusLabel} · ${usbLabel} · ${turnLabel}`}
                  className={`whitespace-nowrap inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                    isOfflineEffective
                      ? 'border-rose-500/50 bg-rose-950/70 text-rose-200 hover:bg-rose-900/70'
                      : 'border-[#27272A] bg-[#18181B] text-white hover:bg-zinc-800 hover:border-zinc-600'
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${statusDotClass}`} />
                  <span>{statusPillLabel}</span>
                  <ChevronDown className="h-3 w-3 text-zinc-300 shrink-0" />
                </button>
                {onForceSync && (
                  <button
                    type="button"
                    disabled={isSyncing}
                    onClick={() => onForceSync()}
                    title="Sincronizar ahora con Supabase"
                    className={`whitespace-nowrap inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold transition cursor-pointer disabled:opacity-50 ${
                      isOfflineEffective || pendingSyncCount > 0
                        ? 'border-amber-500/60 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30'
                        : 'border-[#27272A] bg-[#18181B] text-zinc-200 hover:bg-zinc-800 hover:text-white'
                    }`}
                  >
                    <RefreshCw
                      className={`h-3 w-3 shrink-0 ${isSyncing ? 'animate-spin text-amber-300' : 'text-emerald-400'}`}
                    />
                    <span className="hidden md:inline">Sincronizar ahora</span>
                  </button>
                )}

              {showSystemMenu &&
                (() => {
                  const systemModalContent = (
                    <div
                      role="dialog"
                      aria-modal="true"
                      aria-label="Estado del Sistema y Hardware"
                      onClick={() => setShowSystemMenu(false)}
                      className="fixed inset-0 z-[9998] flex items-center justify-center bg-neutral-950/75 backdrop-blur-sm p-4"
                    >
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="w-full max-w-3xl rounded-2xl border border-neutral-200 bg-white text-neutral-950 shadow-2xl overflow-hidden"
                      >
                        <div className="flex items-center justify-between gap-3 bg-neutral-950 px-5 py-4 text-white">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${statusDotClass}`} />
                            <div>
                              <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                                Diagnóstico en Tiempo Real
                              </div>
                              <h3 className="text-base font-extrabold truncate">
                                Estado del Sistema y Hardware
                              </h3>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setShowSystemMenu(false)}
                            aria-label="Cerrar ventana de sistema"
                            className="rounded-lg bg-zinc-800 p-1.5 text-neutral-200 hover:bg-zinc-700 cursor-pointer shrink-0"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>

                        <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
                          {/* Columna 1: Estado de Conexión y Sincronización */}
                          <div className="rounded-2xl border border-neutral-200 bg-neutral-50 p-4 flex flex-col justify-between gap-3">
                            <div className="space-y-3">
                              <div className="flex items-center justify-between gap-2 border-b border-neutral-200 pb-2">
                                <span className="text-xs font-extrabold uppercase tracking-wider text-neutral-700">
                                  Conexión y Sincronización
                                </span>
                                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-neutral-950">
                                  <span className={`h-2 w-2 rounded-full ${statusDotClass}`} />
                                  {syncStatusLabel}
                                </span>
                              </div>

                              <div className="flex items-center justify-between gap-2 rounded-xl border border-neutral-200 bg-white px-3 py-2.5 text-xs">
                                <span className="inline-flex items-center gap-1.5 font-semibold text-neutral-700">
                                  {isOfflineEffective ? (
                                    <WifiOff className="h-4 w-4 text-red-600" />
                                  ) : (
                                    <Wifi className="h-4 w-4 text-emerald-600" />
                                  )}
                                  Modo actual:{' '}
                                  <strong className="text-neutral-950">{connectivityModeLabel}</strong>
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setShowSystemMenu(false);
                                    setShowConnectivityModal(true);
                                  }}
                                  className="whitespace-nowrap rounded-lg bg-indigo-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-indigo-700 transition cursor-pointer"
                                >
                                  Cambiar modo
                                </button>
                              </div>

                              <div className="flex items-center justify-between text-xs px-1 text-neutral-600">
                                <span>Operaciones en cola local:</span>
                                <span className="font-mono font-bold text-neutral-950">
                                  {pendingSyncCount} pendiente(s)
                                </span>
                              </div>
                            </div>

                            <div className="space-y-2">
                              {onForceSync && (
                                <button
                                  type="button"
                                  disabled={isSyncing}
                                  onClick={() => onForceSync()}
                                  className="w-full whitespace-nowrap inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 transition cursor-pointer disabled:opacity-50"
                                >
                                  <RefreshCw
                                    className={`h-3.5 w-3.5 shrink-0 ${isSyncing ? 'animate-spin' : ''}`}
                                  />
                                  Forzar sincronización ahora
                                </button>
                              )}
                              {onSyncMembersToCloud && (
                                <button
                                  type="button"
                                  disabled={isSyncingMembersCloud}
                                  onClick={() => onSyncMembersToCloud()}
                                  className="w-full whitespace-nowrap inline-flex items-center justify-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3.5 py-2 text-xs font-bold text-neutral-900 hover:border-neutral-950 transition cursor-pointer disabled:opacity-50"
                                >
                                  <CloudUpload className="h-3.5 w-3.5 shrink-0" />
                                  {isSyncingMembersCloud ? 'Subiendo...' : 'Subir socios locales a la nube ahora'}
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Columna 2: Periféricos Completos sin Scroll */}
                          <div className="rounded-2xl border border-neutral-200 bg-neutral-50 p-4 flex flex-col justify-between gap-3">
                            <div className="space-y-2.5">
                              <div className="border-b border-neutral-200 pb-2 text-xs font-extrabold uppercase tracking-wider text-neutral-700">
                                Periféricos de Recepción (4)
                              </div>

                              <div className="grid grid-cols-1 gap-2 text-xs">
                                {peripheralItems.map((hw) => {
                                  const HwIcon = hw.icon;
                                  const detailText =
                                    hw.id === 'fingerprint'
                                      ? usbLabel
                                      : hw.id === 'turnstile'
                                      ? turnLabel
                                      : hw.connected
                                      ? 'Conectado'
                                      : 'Desconectado';
                                  return (
                                    <div
                                      key={`sys-modal-${hw.id}`}
                                      className="flex items-center justify-between gap-2 rounded-xl border border-neutral-200 bg-white px-3 py-2"
                                    >
                                      <span className="inline-flex items-center gap-2 font-bold text-neutral-800">
                                        <HwIcon className="h-3.5 w-3.5 shrink-0 text-neutral-600" />
                                        <span>{hw.label}</span>
                                      </span>
                                      <span
                                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold border ${
                                          hw.connected
                                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                            : 'bg-red-50 text-red-700 border-red-200'
                                        }`}
                                      >
                                        {detailText}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>

                            <div className="flex items-center gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setShowSystemMenu(false);
                                  onSelectTab('access');
                                }}
                                className="flex-1 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-indigo-700 transition cursor-pointer"
                              >
                                Configurar Hardware y Acceso
                              </button>
                              <button
                                type="button"
                                onClick={() => setShowSystemMenu(false)}
                                className="rounded-xl bg-zinc-800 px-4 py-2 text-xs font-bold text-white hover:bg-zinc-700 transition cursor-pointer"
                              >
                                Cerrar
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                  return typeof document !== 'undefined'
                    ? createPortal(systemModalContent, document.body)
                    : systemModalContent;
                })()}
            </div>

            <div className="relative" ref={userMenuRef}>
              <button
                type="button"
                aria-expanded={showUserMenu}
                onClick={() => {
                  setShowSystemMenu(false);
                  setShowUserMenu((prev) => !prev);
                }}
                title={`Menú de cuenta (${activeUser?.nombre || activeRoleLabel})`}
                aria-label="Menú de cuenta y accesos"
                className="whitespace-nowrap inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-[#18181B] px-2 py-1 text-[11px] font-bold text-white hover:bg-zinc-800 hover:border-zinc-500 transition cursor-pointer"
              >
                <RoleIcon rol={activeRole} className="h-3.5 w-3.5 text-zinc-200 shrink-0 pointer-events-none" />
                <ChevronDown className="h-3 w-3 text-zinc-300 shrink-0 pointer-events-none" />
              </button>

              <div
                aria-hidden={!showUserMenu}
                className={`${
                  showUserMenu ? 'block' : 'hidden'
                } absolute right-0 top-full mt-2 w-64 max-w-[calc(100vw-2rem)] z-50 rounded-2xl border border-neutral-200 bg-white text-neutral-950 shadow-xl p-3 space-y-2`}
              >
                <div className="px-2 py-1.5 border-b border-neutral-100">
                  <div className="text-xs font-bold text-neutral-950 truncate">
                    <RoleBadge nombre={activeUser?.nombre || 'Administrador'} rol={activeRole} showRoleText={false} />
                  </div>
                  <div className="text-[11px] text-neutral-500 mt-0.5">
                    Rol: {activeRoleLabel}
                  </div>
                </div>

                {isAdmin && (
                  <button
                    type="button"
                    onClick={handleRoleButtonClick}
                    className="w-full whitespace-nowrap flex items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 transition cursor-pointer"
                  >
                    <Settings className="h-4 w-4 shrink-0" />
                    <span>Ajustes y Roles</span>
                  </button>
                )}

                <a
                  href="/coach"
                  onClick={() => setShowUserMenu(false)}
                  className="w-full whitespace-nowrap flex items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 transition cursor-pointer"
                >
                  <Dumbbell className="h-4 w-4 shrink-0" />
                  <span>Panel Coach (/coach)</span>
                </a>
                <a
                  href="/mi-gym"
                  onClick={() => setShowUserMenu(false)}
                  className="w-full whitespace-nowrap flex items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 transition cursor-pointer"
                >
                  <Smartphone className="h-4 w-4 shrink-0" />
                  <span>Portal Socios (/mi-gym)</span>
                </a>

                {isAdmin && onResetDemo && (
                  <button
                    type="button"
                    disabled={isResetting}
                    onClick={() => {
                      setShowUserMenu(false);
                      onResetDemo();
                    }}
                    className="w-full whitespace-nowrap flex items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold text-neutral-600 hover:bg-neutral-100 hover:text-neutral-950 transition cursor-pointer disabled:opacity-50"
                  >
                    <RotateCcw className={`h-4 w-4 shrink-0 ${isResetting ? 'animate-spin' : ''}`} />
                    <span>Restaurar datos demo</span>
                  </button>
                )}

                {onOpenSupportTicket && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowUserMenu(false);
                      onOpenSupportTicket();
                    }}
                    className="w-full whitespace-nowrap flex items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 transition cursor-pointer"
                  >
                    <LifeBuoy className="h-4 w-4 shrink-0" />
                    <span>Reportar falla / Sugerencia</span>
                  </button>
                )}

                {onLogout && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowUserMenu(false);
                      onLogout();
                    }}
                    className="w-full whitespace-nowrap flex items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 transition cursor-pointer border-t border-neutral-100 mt-1 pt-2"
                  >
                    <LogOut className="h-4 w-4 shrink-0" />
                    <span>Cerrar sesión</span>
                  </button>
                )}
              </div>
            </div>
            </div>
          </div>
        </div>
      </div>

      {/* Desktop Unified Single-Row Full-Width Horizontal Navigation Bar (White surface below Black Header) */}
      <div className="hidden md:block w-full border-b border-[#E2E8F0] bg-white">
        <nav
          aria-label="Navegación principal"
          className="mx-auto w-full max-w-[1440px] px-4 sm:px-6 lg:px-8 py-1.5 flex items-center justify-between gap-1.5 overflow-x-auto"
        >
          {visibleNavItems.map(renderNavButton)}
        </nav>
      </div>

      {/* Franja Central de Turno, Rol/Operador, Cambio de Turno y Cerrar Caja debajo de pestañas */}
      <div className="w-full border-b border-[#E2E8F0] bg-[#F8FAFC] px-3 sm:px-6 py-2">
        <div className="mx-auto w-full max-w-[1440px] flex flex-wrap items-center justify-center gap-2.5 sm:gap-3.5">
          <ShiftAnimatedBadge
            shift={currentShift}
            compact
            labelPrefix="TURNO"
          />

          <div
            className="inline-flex items-center gap-2 rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-1.5 text-xs sm:text-sm font-black tracking-wide text-[#0F172A] shadow-2xs"
            title={`Operador activo: ${activeUser?.nombre || 'Admin'} (${activeRoleLabel})`}
          >
            <RoleIcon rol={activeRole} className="h-4 w-4 text-[#E10600] shrink-0" />
            <span className="uppercase text-[#E10600] font-black">
              {String(activeRoleLabel || 'ADMIN').toUpperCase()}
            </span>
            <span className="text-slate-300 font-bold">·</span>
            <span className="text-[#0F172A] font-extrabold truncate max-w-[200px] sm:max-w-xs">
              {activeUser?.nombre || 'Osvaldo Sánchez'}
            </span>
          </div>

          {onLockOrSwitchOperator && (
            <button
              type="button"
              onClick={onLockOrSwitchOperator}
              title="Cambiar turno o cambiar de operador"
              className="whitespace-nowrap inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs sm:text-sm font-bold text-[#0F172A] hover:bg-slate-100 hover:border-slate-400 transition cursor-pointer shrink-0 shadow-2xs"
            >
              <RefreshCw className="h-3.5 w-3.5 text-slate-600 shrink-0 pointer-events-none" />
              <span className="pointer-events-none">Cambiar turno / operador</span>
            </button>
          )}

          {onCloseCashShift && canOperateReception && (
            <button
              type="button"
              onClick={onCloseCashShift}
              title={isCashOpen ? 'Ir a Cerrar Caja / Corte de Turno' : 'Caja cerrada · Ir a abrir turno'}
              style={isCashOpen ? { backgroundColor: 'var(--brand-primary, #E10600)', color: '#FFFFFF' } : undefined}
              className={`whitespace-nowrap inline-flex items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs sm:text-sm font-black transition cursor-pointer shrink-0 shadow-sm ${
                isCashOpen
                  ? 'shadow-[#E10600]/20 hover:brightness-110'
                  : 'border border-slate-300 bg-white text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Lock className="h-3.5 w-3.5 shrink-0 pointer-events-none" />
              <span className="pointer-events-none">{isCashOpen ? 'Cerrar caja' : 'Caja cerrada'}</span>
            </button>
          )}
        </div>
      </div>

      {showPinModal && !isAdmin && (
        <div
          onClick={() => setShowPinModal(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
        >
          <form
            onSubmit={handleUnlockAdmin}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-neutral-200 bg-white p-5 space-y-4 shadow-xl text-neutral-950"
          >
            <div>
              <h3 className="text-base font-bold">Cambiar a modo Administrador</h3>
              <p className="text-xs text-neutral-500 mt-0.5">
                Ingresa el PIN de Admin (por defecto: 1010) para desbloquear reportes y ajustes.
              </p>
            </div>
            <input
              type="password"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="PIN Admin"
              maxLength={8}
              className="w-full rounded-xl border border-neutral-300 px-3.5 py-2.5 text-base font-mono focus:border-neutral-950 focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowPinModal(false)}
                className="whitespace-nowrap rounded-xl bg-zinc-800 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-700 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="whitespace-nowrap rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-700 cursor-pointer"
              >
                Desbloquear
              </button>
            </div>
          </form>
        </div>
      )}

      {showConnectivityModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Modo de Conexión del Sistema"
            onClick={() => setShowConnectivityModal(false)}
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-neutral-950/75 backdrop-blur-sm p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white text-neutral-950 shadow-2xl overflow-hidden"
            >
              <div className="flex items-center justify-between gap-3 bg-neutral-950 px-5 py-4 text-white">
                <div className="flex items-center gap-2.5 min-w-0">
                  {isOfflineEffective ? (
                    <WifiOff className="h-5 w-5 text-red-400 shrink-0" />
                  ) : (
                    <Wifi className="h-5 w-5 text-emerald-400 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                      Conectividad y Respaldo
                    </div>
                    <h3 className="text-base font-extrabold truncate">
                      Modo de Operación: {connectivityModeLabel}
                    </h3>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowConnectivityModal(false)}
                  aria-label="Cerrar modal de conectividad"
                  className="rounded-lg bg-zinc-800 p-1.5 text-neutral-200 hover:bg-zinc-700 cursor-pointer shrink-0"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-neutral-700">
                    <span
                      className={`h-2.5 w-2.5 rounded-full ${
                        typeof navigator !== 'undefined' && !navigator.onLine
                          ? 'bg-red-500'
                          : 'bg-emerald-500'
                      }`}
                    />
                    Red:{' '}
                    <strong className="text-neutral-950">
                      {typeof navigator !== 'undefined' && !navigator.onLine
                        ? 'Sin internet'
                        : 'Activa'}
                    </strong>
                  </span>
                  <span className="font-mono font-bold text-neutral-700">
                    Cola sync: {pendingSyncCount}
                  </span>
                </div>

                <p className="text-xs text-neutral-600 text-center">
                  <strong className="text-emerald-700">En Línea:</strong> sincroniza en tiempo real ·{' '}
                  <strong className="text-indigo-700">Local:</strong> guarda en equipo y sube al reconectar.
                </p>

                <div className="flex flex-col sm:flex-row flex-wrap gap-2 pt-2 border-t border-neutral-100">
                  <button
                    type="button"
                    onClick={() => {
                      onChangeConnectivityMode?.('online');
                      if (typeof navigator === 'undefined' || navigator.onLine) {
                        onForceSync?.();
                      }
                      setShowConnectivityModal(false);
                    }}
                    className="flex-1 whitespace-nowrap rounded-xl bg-emerald-600 px-3.5 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 transition cursor-pointer"
                  >
                    Activar Modo en Línea
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onChangeConnectivityMode?.('offline');
                      setShowConnectivityModal(false);
                    }}
                    className="flex-1 whitespace-nowrap rounded-xl bg-indigo-600 px-3.5 py-2.5 text-xs font-bold text-white hover:bg-indigo-700 transition cursor-pointer"
                  >
                    Seguir en Local
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowConnectivityModal(false)}
                    className="whitespace-nowrap rounded-xl bg-zinc-800 px-4 py-2.5 text-xs font-bold text-white hover:bg-zinc-700 transition cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </header>

    {/* Mobile Fixed Bottom Touch Navigation Bar */}
    <nav
      aria-label="Navegación móvil"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-zinc-800 bg-[#09090B]/95 text-white backdrop-blur-md shadow-[0_-4px_16px_rgba(0,0,0,0.4)] px-1.5 py-1.5"
    >
      <div className="grid grid-flow-col auto-cols-fr gap-1">
        {visibleNavItems.map((item) => {
          const Icon = item.icon;
          const isActive = normalizedActiveTab === item.id;
          return (
            <button
              key={`mob-nav-${item.id}`}
              type="button"
              data-active={isActive ? 'true' : 'false'}
              onClick={() => onSelectTab(item.id)}
              style={isActive ? { backgroundColor: 'var(--brand-primary, #E10600)', color: '#FFFFFF' } : undefined}
              className={`bh-nav-tab min-h-[46px] flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[10px] font-bold transition cursor-pointer ${
                isActive ? 'shadow-xs' : 'text-zinc-400 hover:bg-zinc-900 hover:text-white'
              }`}
            >
              <Icon className="bh-nav-icon h-4 w-4 shrink-0" />
              <span className="truncate max-w-full">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
    </>
  );
}

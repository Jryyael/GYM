import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BarChart3,
  Barcode,
  Bell,
  ChevronDown,
  CloudUpload,
  CreditCard,
  DoorOpen,
  Dumbbell,
  Fingerprint,
  Lock,
  LogOut,
  Monitor,
  Printer,
  RefreshCw,
  RotateCcw,
  Settings,
  Smartphone,
  Trophy,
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
import BlackHorseLogo from './BlackHorseLogo';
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
  pendingPreregistrations = [],
  pendingPaymentNotices = [],
  pendingFeedbackItems = [],
  onSelectNotificationSection = null,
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
  const [showHardwarePopover, setShowHardwarePopover] = useState(false);
  const [showSystemMenu, setShowSystemMenu] = useState(Boolean(initialSystemMenuOpen));
  const [showConnectivityModal, setShowConnectivityModal] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [showNotifPopover, setShowNotifPopover] = useState(false);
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
  const notifMenuRef = useRef(null);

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
    if (!showSystemMenu && !showUserMenu && !showHardwarePopover && !showNotifPopover) {
      return undefined;
    }
    const handleOutside = (e) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target)) {
        setShowUserMenu(false);
      }
      if (systemMenuRef.current && !systemMenuRef.current.contains(e.target)) {
        setShowHardwarePopover(false);
      }
      if (notifMenuRef.current && !notifMenuRef.current.contains(e.target)) {
        setShowNotifPopover(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') {
        setShowSystemMenu(false);
        setShowUserMenu(false);
        setShowHardwarePopover(false);
        setShowNotifPopover(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [showSystemMenu, showUserMenu, showHardwarePopover, showNotifPopover]);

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
        ['routines'].includes(id) ||
        (canOperateReception && ['membresias', 'cash', 'access'].includes(id))
      );
    }
    return ['membresias', 'cash', 'access', 'routines'].includes(id);
  };

  const visibleNavItems = UNIFIED_NAV_ITEMS.filter(
    (item, idx, arr) =>
      canViewItem(item.id) && arr.findIndex((other) => other.id === item.id) === idx
  ).map((item) =>
    item.id === 'membresias' && activeRole !== 'Admin' && !isAdmin
      ? { ...item, label: 'Recepción' }
      : item
  );
  const normalizedActiveTab =
    activeTab === 'turnstile' || activeTab === 'accesos'
      ? 'access'
      : activeTab === 'rutinas'
      ? 'routines'
      : activeTab;

  const GESTION_SUB_IDS = ['machines', 'coaches', 'roulette'];
  const [showGestionMenu, setShowGestionMenu] = useState(false);
  const [gestionAnchorRect, setGestionAnchorRect] = useState(null);
  const gestionBtnRef = useRef(null);
  const gestionPortalRef = useRef(null);

  const primaryDesktopNavItems = isAdmin
    ? visibleNavItems.filter((item) => !GESTION_SUB_IDS.includes(item.id))
    : visibleNavItems;
  const gestionSubItems = isAdmin
    ? visibleNavItems.filter((item) => GESTION_SUB_IDS.includes(item.id))
    : [];
  const isGestionTabActive = GESTION_SUB_IDS.includes(normalizedActiveTab);

  useEffect(() => {
    if (!showGestionMenu) return undefined;
    const handleOutside = (event) => {
      const target = event.target;
      if (gestionBtnRef.current?.contains(target)) return;
      if (gestionPortalRef.current?.contains(target)) return;
      setShowGestionMenu(false);
    };
    const handleEsc = (event) => {
      if (event.key === 'Escape') setShowGestionMenu(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [showGestionMenu]);

  const hasWebViewBridge = isNativeWebView2() || Boolean(liveNativeHw?.nativeApp);
  const hasHardwareBridgeActive = hasWebViewBridge || (canUseHardwareBridge && localBridgeOnline);

  const nativeFpState = String(liveNativeHw?.fingerprintState || '').toUpperCase();
  const nativeTurnState = String(liveNativeHw?.turnstileState || '').toUpperCase();

  const usbReader = gymConfig?.usbReader || {
    puerto: 'DigitalPersona U.are.U 4500',
    conectado: false,
  };
  const usbConnected =
    canUseHardwareBridge &&
    hasHardwareBridgeActive &&
    (hasWebViewBridge
      ? nativeFpState
        ? nativeFpState === 'ONLINE'
        : liveNativeHw && typeof liveNativeHw.fingerprintConnected === 'boolean'
        ? liveNativeHw.fingerprintConnected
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

  const isFpRecovering = Boolean(
    canUseHardwareBridge &&
      hasHardwareBridgeActive &&
      (nativeFpState === 'RECOVERING' ||
        fingerprintState?.reconnecting ||
        fingerprintState?.restartPending)
  );

  const [debouncedFpDisconnected, setDebouncedFpDisconnected] = useState(false);
  useEffect(() => {
    if (!canUseHardwareBridge || usbConnected || isFpRecovering) {
      setDebouncedFpDisconnected(false);
      return undefined;
    }
    const timer = setTimeout(() => setDebouncedFpDisconnected(true), 1500);
    return () => clearTimeout(timer);
  }, [canUseHardwareBridge, usbConnected, isFpRecovering]);

  const [debouncedTurnDisconnected, setDebouncedTurnDisconnected] = useState(false);
  const turnstileUsb = gymConfig?.turnstileUsb || {};
  const { label: rawTurnLabel, connected: rawTurnConnected } = getTurnstileBadgeInfo(turnstileUsb);
  const turnConnected =
    canUseHardwareBridge &&
    hasHardwareBridgeActive &&
    (nativeTurnState
      ? nativeTurnState === 'ONLINE'
      : liveNativeHw && typeof liveNativeHw.turnstileConnected === 'boolean'
      ? liveNativeHw.turnstileConnected
      : rawTurnConnected);
  const isTurnRecovering = Boolean(
    canUseHardwareBridge && hasHardwareBridgeActive && nativeTurnState === 'RECOVERING'
  );
  useEffect(() => {
    if (!canUseHardwareBridge || turnConnected || isTurnRecovering) {
      setDebouncedTurnDisconnected(false);
      return undefined;
    }
    const timer = setTimeout(() => setDebouncedTurnDisconnected(true), 1500);
    return () => clearTimeout(timer);
  }, [canUseHardwareBridge, turnConnected, isTurnRecovering]);
  const hardwareNotDetected = canUseHardwareBridge && !hasHardwareBridgeActive;
  const usbLabel = hardwareNotDetected
    ? 'Hardware local no detectado en este equipo'
    : isFpRecovering
    ? 'USB: Reconectando...'
    : usbConnected
    ? `USB: ${liveNativeHw?.readerLabel || 'DigitalPersona U.are.U 4500'} ✓`
    : 'USB: Desconectado';

  const turnLabel = hardwareNotDetected
    ? 'Hardware local no detectado en este equipo'
    : isTurnRecovering
    ? `Torniquete: ${liveNativeHw?.detectedComPort || liveNativeHw?.defaultPort || 'COM'} reconectando...`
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
      recovering: isFpRecovering,
      disconnectedAlert: nativeFpState === 'DISCONNECTED' || debouncedFpDisconnected,
      icon: Fingerprint,
    },
    {
      id: 'turnstile',
      label: 'Torniquete COM',
      connected: turnConnected,
      recovering: isTurnRecovering,
      disconnectedAlert: nativeTurnState === 'DISCONNECTED' || debouncedTurnDisconnected,
      icon: DoorOpen,
    },
    {
      id: 'scanner',
      label: 'Pistola Escáner',
      connected: scannerConnected,
      recovering: false,
      disconnectedAlert: false,
      icon: Barcode,
    },
    {
      id: 'printer',
      label: 'Impresora de Tickets',
      connected: printerConnected,
      recovering: false,
      disconnectedAlert: false,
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

  const handleUnlockAdmin = (e) => {
    e.preventDefault();
    if (!adminAccount || !onSwitchUser) return;
    const ok = onSwitchUser({ userId: adminAccount.id, pin: pinInput });
    if (ok) {
      setShowPinModal(false);
      setPinInput('');
    }
  };

  const fpReconnectingHeader = Boolean(
    canUseHardwareBridge &&
      (fingerprintState?.reconnecting ||
        fingerprintState?.restartPending ||
        (!usbConnected && !debouncedFpDisconnected))
  );
  const readerPillDotClass = debouncedFpOccupied
    ? 'bg-[#E10600] animate-pulse'
    : fpReconnectingHeader
    ? 'bg-amber-400 animate-pulse'
    : usbConnected
    ? 'bg-emerald-500'
    : 'bg-zinc-500';
  const readerPillLabel = debouncedFpOccupied
    ? 'Lector ocupado'
    : fpReconnectingHeader
    ? 'Conectando lector'
    : usbConnected
    ? 'Lector listo'
    : 'Lector desconectado';

  const connectedHardwareCount = peripheralItems.filter((hw) => hw.connected).length;
  const anyHardwareRecovering = Boolean(
    nativeFpState === 'RECOVERING' ||
      nativeTurnState === 'RECOVERING' ||
      isFpRecovering ||
      isTurnRecovering
  );
  const anyHardwareFailure = Boolean(
    debouncedFpOccupied ||
      nativeFpState === 'DISCONNECTED' ||
      nativeTurnState === 'DISCONNECTED' ||
      peripheralItems.some((hw) => hw.disconnectedAlert)
  );
  const hardwareSummaryDotClass = anyHardwareRecovering
    ? 'bg-amber-400 animate-pulse'
    : debouncedFpOccupied
    ? 'bg-[#E10600] animate-pulse'
    : anyHardwareFailure
    ? 'bg-[#E10600]'
    : connectedHardwareCount > 0
    ? 'bg-emerald-400'
    : 'bg-zinc-500';
  const hardwareSummaryText = anyHardwareRecovering
    ? 'Reconectando...'
    : `Equipos ${connectedHardwareCount}/4`;

  const renderNavButton = (item) => {
    const Icon = item.icon;
    const isActive = normalizedActiveTab === item.id;
    const activeFg = theme?.brandPrimaryFg || 'var(--brand-primary-fg, #FFFFFF)';
    const headerLight = theme?.headerIsDark === false;
    return (
      <button
        key={item.id}
        type="button"
        data-active={isActive ? 'true' : 'false'}
        onClick={() => onSelectTab(item.id)}
        style={
          isActive
            ? {
                backgroundColor: 'var(--brand-primary, #E10600)',
                color: activeFg,
                borderColor: headerLight ? 'rgba(9, 9, 11, 0.14)' : 'rgba(255, 255, 255, 0.14)',
              }
            : undefined
        }
        className={`bh-nav-tab group whitespace-nowrap shrink-0 h-8 inline-flex items-center justify-center gap-1 2xl:gap-1.5 rounded-lg border px-2 2xl:px-3 text-[11px] 2xl:text-xs font-semibold transition-all cursor-pointer ${
          isActive
            ? 'shadow-sm shadow-[#E10600]/25'
            : headerLight
            ? 'border-transparent text-zinc-700 hover:bg-black/[0.06] hover:border-black/[0.08] hover:text-zinc-950'
            : 'border-transparent text-zinc-400 hover:bg-white/[0.06] hover:border-white/[0.08] hover:text-white'
        }`}
      >
        <Icon
          style={isActive ? { color: activeFg } : undefined}
          className={`bh-nav-icon h-3.5 w-3.5 shrink-0 ${
            isActive
              ? ''
              : headerLight
              ? 'text-zinc-600 group-hover:text-zinc-950'
              : 'text-zinc-400 group-hover:text-white'
          }`}
        />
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
      style={theme?.headerStyle || { backgroundColor: '#09090B', color: '#FFFFFF' }}
      className="sticky top-0 z-40 w-full max-w-full backdrop-blur-md border-b border-white/[0.1] shadow-xs transition-colors"
    >
      <div className="mx-auto w-full max-w-[1720px] px-2.5 sm:px-4 2xl:px-5">
        {/* Top Bar with Refined Nav Tabs + Compact Hardware Pill + Operator + Cerrar Caja */}
        <div className="flex items-center justify-between gap-2 xl:gap-2.5 h-[60px] py-2">
          {/* Left: Gym Logo */}
          <button
            type="button"
            onClick={() => onSelectTab('membresias')}
            className="inline-flex items-center text-left cursor-pointer group shrink-0 py-0.5 md:pr-2 xl:pr-3 md:border-r md:border-zinc-800/80"
          >
            <BlackHorseLogo
              variant="auto"
              brandName={theme?.brandName || gymConfig?.nombreGym || 'J$O'}
              slogan={theme?.brandSlogan || gymConfig?.eslogan || 'Gestión de Gimnasios'}
              logoUrl={gymConfig?.logoUrl || gymConfig?.logoMobileUrl || ''}
              primaryColor={theme?.brandPrimary || '#E10600'}
              accentColor={theme?.brandAccent || '#FFFFFF'}
              lightText={theme?.headerIsDark !== false}
              size="sm"
            />
          </button>

          {/* Center: Main Navigation (No clipping, hidden scrollbar) */}
          <div
            style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
            className="hidden md:flex flex-1 min-w-0 justify-center md:overflow-x-auto lg:overflow-visible [&::-webkit-scrollbar]:hidden px-0.5"
          >
            <nav
              aria-label="Navegación principal"
              className="flex items-center gap-0.5 xl:gap-1 mx-auto shrink-0"
            >
              {primaryDesktopNavItems.slice(0, 4).map(renderNavButton)}
              {gestionSubItems.length > 0 && (
                <div className="relative shrink-0">
                  <button
                    ref={gestionBtnRef}
                    type="button"
                    onClick={() => {
                      if (gestionBtnRef.current) {
                        setGestionAnchorRect(gestionBtnRef.current.getBoundingClientRect());
                      }
                      setShowHardwarePopover(false);
                      setShowUserMenu(false);
                      setShowNotifPopover(false);
                      setShowGestionMenu((prev) => !prev);
                    }}
                    aria-expanded={showGestionMenu}
                    aria-haspopup="menu"
                    style={
                      isGestionTabActive
                        ? {
                            backgroundColor: 'var(--brand-primary, #E10600)',
                            color: theme?.brandPrimaryFg || 'var(--brand-primary-fg, #FFFFFF)',
                            borderColor:
                              theme?.headerIsDark === false
                                ? 'rgba(9, 9, 11, 0.14)'
                                : 'rgba(255, 255, 255, 0.14)',
                          }
                        : undefined
                    }
                    className={`bh-nav-tab group whitespace-nowrap shrink-0 h-8 inline-flex items-center justify-center gap-1 2xl:gap-1.5 rounded-lg border px-2 2xl:px-3 text-[11px] 2xl:text-xs font-semibold transition-all cursor-pointer ${
                      isGestionTabActive
                        ? 'shadow-sm shadow-[#E10600]/25'
                        : theme?.headerIsDark === false
                        ? 'border-transparent text-zinc-700 hover:bg-black/[0.06] hover:border-black/[0.08] hover:text-zinc-950'
                        : 'border-transparent text-zinc-400 hover:bg-white/[0.06] hover:border-white/[0.08] hover:text-white'
                    }`}
                  >
                    <Wrench
                      style={
                        isGestionTabActive
                          ? { color: theme?.brandPrimaryFg || 'var(--brand-primary-fg, #FFFFFF)' }
                          : undefined
                      }
                      className={`h-3.5 w-3.5 shrink-0 ${
                        isGestionTabActive
                          ? ''
                          : theme?.headerIsDark === false
                          ? 'text-zinc-600 group-hover:text-zinc-950'
                          : 'text-zinc-400 group-hover:text-white'
                      }`}
                    />
                    <span>Gestión</span>
                    <ChevronDown
                      className={`h-3 w-3 shrink-0 transition-transform ${
                        showGestionMenu ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                {showGestionMenu &&
                  typeof document !== 'undefined' &&
                  createPortal(
                    <div
                      ref={gestionPortalRef}
                      role="menu"
                      style={{
                        position: 'fixed',
                        top: (gestionAnchorRect?.bottom ?? 64) + 6,
                        left: Math.max(
                          8,
                          Math.min(
                            (gestionAnchorRect?.left ?? 16),
                            (typeof window !== 'undefined' ? window.innerWidth : 1366) - 230
                          )
                        ),
                      }}
                      className="z-[9999] w-56 rounded-xl border border-zinc-800 bg-[#09090B] p-1.5 text-white shadow-2xl"
                    >
                      <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                        Gestión del gimnasio
                      </div>
                      {gestionSubItems.map((sub) => {
                        const SubIcon = sub.icon;
                        const activeSub = normalizedActiveTab === sub.id;
                        return (
                          <button
                            key={sub.id}
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              onSelectTab?.(sub.id);
                              setShowGestionMenu(false);
                            }}
                            className={`mt-0.5 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-bold transition cursor-pointer ${
                              activeSub
                                ? 'bg-[#E10600] text-white'
                                : 'text-zinc-200 hover:bg-zinc-900 hover:text-white'
                            }`}
                          >
                            <SubIcon className="h-3.5 w-3.5 shrink-0" />
                            <span>{sub.label}</span>
                          </button>
                        );
                      })}
                    </div>,
                    document.body
                  )}
              </div>
            )}
            {primaryDesktopNavItems.slice(4).map(renderNavButton)}
            </nav>
          </div>

          {/* Right: Notification Bell + Compact Hardware Pill + Active Shift/Operator Pill + Cerrar Caja */}
          <div className="flex items-center justify-end gap-1.5 xl:gap-2 shrink-0 pl-2 xl:pl-2.5 border-l border-zinc-800/80">
            {/* Notification Bell Popover */}
            {(() => {
              const preregList = Array.isArray(pendingPreregistrations) ? pendingPreregistrations : [];
              const noticeList = Array.isArray(pendingPaymentNotices) ? pendingPaymentNotices : [];
              const feedbackList = Array.isArray(pendingFeedbackItems) ? pendingFeedbackItems : [];
              const totalNotifs = preregList.length + noticeList.length + feedbackList.length;
              return (
                <div className="relative" ref={notifMenuRef}>
                  <button
                    type="button"
                    aria-expanded={showNotifPopover}
                    aria-label="Notificaciones de recepción"
                    onClick={() => {
                      setShowHardwarePopover(false);
                      setShowUserMenu(false);
                      setShowGestionMenu(false);
                      setShowNotifPopover((prev) => !prev);
                    }}
                    className="relative h-8 w-8 rounded-lg border border-zinc-800 bg-[#141417] inline-flex items-center justify-center text-zinc-200 hover:bg-[#18181B] hover:border-zinc-600 transition cursor-pointer"
                  >
                    <Bell className="h-4 w-4 shrink-0" />
                    {totalNotifs > 0 && (
                      <span className="absolute -top-1 -right-1 inline-flex min-w-[16px] h-4 items-center justify-center rounded-full bg-[#E10600] px-1 text-[10px] font-black text-white shadow-xs">
                        {totalNotifs > 99 ? '99+' : totalNotifs}
                      </span>
                    )}
                  </button>

                  {showNotifPopover && (
                    <div
                      role="dialog"
                      aria-label="Notificaciones pendientes"
                      className="absolute right-0 top-full mt-2 w-80 sm:w-96 max-w-[calc(100vw-2rem)] max-h-[75vh] overflow-y-auto z-50 rounded-2xl border border-zinc-800 bg-[#111114] text-white shadow-2xl p-3 space-y-3"
                    >
                      <div className="flex items-center justify-between px-1 pb-2 border-b border-zinc-800">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                          Notificaciones
                        </span>
                        <span className="text-[11px] font-mono font-semibold text-zinc-300">
                          {totalNotifs} pendiente{totalNotifs === 1 ? '' : 's'}
                        </span>
                      </div>

                      {totalNotifs === 0 ? (
                        <div className="py-6 text-center text-xs text-zinc-400">
                          Todo al día · Sin notificaciones pendientes
                        </div>
                      ) : (
                        <div className="space-y-3">
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between px-1">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                                Pre-registros
                              </span>
                              <span className="text-[10px] font-mono text-zinc-400">
                                {preregList.length}
                              </span>
                            </div>
                            {preregList.length === 0 ? (
                              <p className="px-2 py-1 text-[11px] text-zinc-500">Sin pendientes</p>
                            ) : (
                              preregList.slice(0, 6).map((item) => (
                                <button
                                  key={item.id}
                                  type="button"
                                  onClick={() => {
                                    setShowNotifPopover(false);
                                    onSelectNotificationSection?.('preregistros');
                                  }}
                                  className="w-full text-left rounded-xl border border-zinc-800/80 bg-[#141417] px-2.5 py-2 hover:border-zinc-600 hover:bg-[#18181B] transition cursor-pointer flex items-center justify-between gap-2"
                                >
                                  <span className="text-xs font-semibold text-zinc-100 truncate">
                                    {item.nombre || item.name || 'Prospecto'}
                                  </span>
                                  <span
                                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                      item.registration_type === 'migrated'
                                        ? 'bg-amber-500/20 text-amber-300'
                                        : 'bg-emerald-500/20 text-emerald-300'
                                    }`}
                                  >
                                    {item.registration_type === 'migrated' ? 'Migración' : 'Nuevo'}
                                  </span>
                                </button>
                              ))
                            )}
                          </div>

                          <div className="space-y-1.5 border-t border-zinc-800/80 pt-2">
                            <div className="flex items-center justify-between px-1">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                                Avisos de pago
                              </span>
                              <span className="text-[10px] font-mono text-zinc-400">
                                {noticeList.length}
                              </span>
                            </div>
                            {noticeList.length === 0 ? (
                              <p className="px-2 py-1 text-[11px] text-zinc-500">Sin pendientes</p>
                            ) : (
                              noticeList.slice(0, 6).map((notice) => (
                                <button
                                  key={notice.id}
                                  type="button"
                                  onClick={() => {
                                    setShowNotifPopover(false);
                                    onSelectNotificationSection?.('avisos');
                                  }}
                                  className="w-full text-left rounded-xl border border-zinc-800/80 bg-[#141417] px-2.5 py-2 hover:border-zinc-600 hover:bg-[#18181B] transition cursor-pointer flex items-center justify-between gap-2"
                                >
                                  <span className="text-xs font-semibold text-zinc-100 truncate">
                                    {notice.memberNombre || notice.memberName || 'Socio'}
                                  </span>
                                  <span className="shrink-0 text-[11px] font-mono text-zinc-300">
                                    ${Number(notice.montoMXN || 0).toLocaleString('es-MX')} ·{' '}
                                    {notice.tarifa || 'Membresía'}
                                  </span>
                                </button>
                              ))
                            )}
                          </div>

                          <div className="space-y-1.5 border-t border-zinc-800/80 pt-2">
                            <div className="flex items-center justify-between px-1">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                                Quejas / Feedback
                              </span>
                              <span className="text-[10px] font-mono text-zinc-400">
                                {feedbackList.length}
                              </span>
                            </div>
                            {feedbackList.length === 0 ? (
                              <p className="px-2 py-1 text-[11px] text-zinc-500">Sin pendientes</p>
                            ) : (
                              feedbackList.slice(0, 6).map((fb) => (
                                <button
                                  key={fb.id}
                                  type="button"
                                  onClick={() => {
                                    setShowNotifPopover(false);
                                    onSelectNotificationSection?.('feedback');
                                  }}
                                  className="w-full text-left rounded-xl border border-zinc-800/80 bg-[#141417] px-2.5 py-2 hover:border-zinc-600 hover:bg-[#18181B] transition cursor-pointer space-y-0.5"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#E10600]">
                                      {fb.category || 'Sugerencia'}
                                    </span>
                                    <span className="text-[10px] text-zinc-400 truncate">
                                      {fb.sender_name || 'Socio'}
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-zinc-300 line-clamp-2">
                                    {fb.message || 'Sin detalle'}
                                  </p>
                                </button>
                              ))
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Compact Interactive Hardware Status Pill + Popover */}
            <div className="relative" ref={systemMenuRef}>
              <button
                type="button"
                aria-expanded={showHardwarePopover}
                aria-label="Equipos y diagnóstico de hardware"
                onClick={() => {
                  setShowUserMenu(false);
                  setShowGestionMenu(false);
                  setShowNotifPopover(false);
                  setShowHardwarePopover((prev) => !prev);
                }}
                title={`${peripheralItems
                  .map(
                    (hw) =>
                      `${hw.label}: ${
                        hw.id === 'fingerprint' && debouncedFpOccupied
                          ? 'Ocupado'
                          : hw.recovering
                          ? 'Reconectando...'
                          : hw.connected
                          ? 'ONLINE'
                          : 'DISCONNECTED'
                      }`
                  )
                  .join(' · ')} · ${syncStatusLabel} (Clic para ver equipos)`}
                className={`whitespace-nowrap inline-flex items-center gap-1.5 rounded-lg border px-2.5 h-8 text-[11px] font-semibold transition cursor-pointer ${
                  anyHardwareRecovering
                    ? 'border-amber-500/45 bg-amber-500/12 text-amber-200 hover:bg-amber-500/20'
                    : debouncedFpOccupied || anyHardwareFailure
                    ? 'border-[#E10600]/60 bg-[#E10600]/15 text-red-200 hover:bg-[#E10600]/25'
                    : 'border-zinc-800 bg-[#141417] text-zinc-200 hover:bg-[#18181B] hover:border-zinc-600'
                }`}
              >
                <span className={`h-2 w-2 rounded-full shrink-0 ${hardwareSummaryDotClass}`} />
                <span>{hardwareSummaryText}</span>
                <ChevronDown
                  className={`h-3 w-3 text-zinc-400 shrink-0 transition-transform ${
                    showHardwarePopover ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {showHardwarePopover && (
                <div
                  role="dialog"
                  aria-label="Estado de periféricos de recepción"
                  className="absolute right-0 top-full mt-2 w-72 max-w-[calc(100vw-2rem)] z-50 rounded-2xl border border-zinc-800 bg-[#111114] text-white shadow-2xl p-3 space-y-2.5"
                >
                  <div className="flex items-center justify-between px-1 pb-2 border-b border-zinc-800">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                      Equipos de Recepción
                    </span>
                    <span className="text-[11px] font-mono font-semibold text-zinc-300">
                      {connectedHardwareCount}/4 activos
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    {peripheralItems.map((hw) => {
                      const HwIcon = hw.icon;
                      const isOcc = hw.id === 'fingerprint' && debouncedFpOccupied;
                      const isRec = !isOcc && Boolean(hw.recovering);
                      const isOnline = !isOcc && !isRec && Boolean(hw.connected);
                      const dotClass = isOcc
                        ? 'bg-[#E10600] animate-pulse'
                        : isRec
                        ? 'bg-amber-400 animate-pulse'
                        : isOnline
                        ? 'bg-emerald-400'
                        : 'bg-[#E10600]';
                      const badgeText = isOcc
                        ? 'Ocupado'
                        : isRec
                        ? 'Reconectando...'
                        : isOnline
                        ? 'ONLINE'
                        : 'DISCONNECTED';
                      const badgeTextClass = isOcc
                        ? 'text-red-300'
                        : isRec
                        ? 'text-amber-300'
                        : isOnline
                        ? 'text-emerald-300'
                        : 'text-red-400';

                      return (
                        <div
                          key={`hw-pop-${hw.id}`}
                          className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-white/[0.03] px-2.5 py-2 text-xs"
                        >
                          <span className="inline-flex items-center gap-2 min-w-0">
                            <HwIcon className="h-3.5 w-3.5 shrink-0 text-zinc-300" />
                            <span className="font-medium text-zinc-100 truncate">{hw.label}</span>
                          </span>
                          <span className={`inline-flex items-center gap-1.5 shrink-0 text-[10px] font-mono font-bold ${badgeTextClass}`}>
                            <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${dotClass}`} />
                            <span>{badgeText}</span>
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  <div className="pt-1.5 border-t border-zinc-800 space-y-1.5">
                    {onQuickOpenDoor && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowHardwarePopover(false);
                          onQuickOpenDoor();
                        }}
                        className="w-full whitespace-nowrap flex items-center justify-center gap-2 rounded-xl bg-white text-zinc-950 px-3 py-2 text-xs font-bold hover:bg-zinc-200 transition cursor-pointer"
                      >
                        <DoorOpen className="h-3.5 w-3.5 shrink-0" />
                        <span>Abrir Torniquete</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setShowHardwarePopover(false);
                        setShowSystemMenu(true);
                      }}
                      className="w-full whitespace-nowrap flex items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-800 hover:text-white transition cursor-pointer"
                    >
                      <Fingerprint className="h-3.5 w-3.5 shrink-0 text-zinc-300" />
                      <span>Diagnóstico USB / Sync</span>
                    </button>
                  </div>
                </div>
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
                        className="w-full max-w-3xl rounded-2xl border border-[#27272A] bg-white text-neutral-950 shadow-2xl overflow-hidden"
                      >
                        <div className="flex items-center justify-between gap-3 bg-[#09090B] px-5 py-4 text-white border-b border-[#27272A]">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${statusDotClass}`} />
                            <div>
                              <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                                Diagnóstico Técnico y Hardware
                              </div>
                              <h3 className="text-base font-extrabold truncate">
                                Estado del Sistema y Periféricos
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
                                  className="whitespace-nowrap rounded-lg bg-zinc-900 px-3 py-1 text-[11px] font-bold text-white hover:bg-zinc-700 transition cursor-pointer"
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
                              <div className="flex items-center justify-between text-xs px-1 text-neutral-600">
                                <span>Huellas en RAM / Aforo:</span>
                                <span className="font-mono font-bold text-neutral-950">
                                  {ramTemplatesCount || fingerprintState?.ramTemplatesCount || 0} huellas · {liveOccupancy}/{totalMembers} en gym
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
                              {canUseHardwareBridge && onSyncFingerprints && (
                                <button
                                  type="button"
                                  disabled={Boolean(syncingTemplates || fingerprintState?.syncingTemplates)}
                                  onClick={onSyncFingerprints}
                                  className="w-full whitespace-nowrap inline-flex items-center justify-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3.5 py-2 text-xs font-bold text-neutral-900 hover:border-neutral-950 transition cursor-pointer disabled:opacity-50"
                                >
                                  <RefreshCw
                                    className={`h-3.5 w-3.5 shrink-0 text-emerald-600 ${
                                      syncingTemplates || fingerprintState?.syncingTemplates ? 'animate-spin' : ''
                                    }`}
                                  />
                                  Sincronizar huellas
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

                          {/* Columna 2: Periféricos y acciones técnicas */}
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
                                      : hw.recovering
                                      ? 'Reconectando...'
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
                                          hw.recovering
                                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                                            : hw.connected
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

                            <div className="space-y-2 pt-1">
                              <div className="flex flex-wrap items-center gap-2">
                                {canUseHardwareBridge && (onReleaseAndRestartReader || onRestartFingerprintReader) && (
                                  <button
                                    type="button"
                                    disabled={Boolean(fingerprintState?.restartPending || fingerprintState?.releasePending)}
                                    onClick={() =>
                                      debouncedFpOccupied && onReleaseAndRestartReader
                                        ? onReleaseAndRestartReader()
                                        : onRestartFingerprintReader?.()
                                    }
                                    className="flex-1 whitespace-nowrap inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#E10600] px-3 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50 transition cursor-pointer"
                                  >
                                    <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                                    {debouncedFpOccupied ? 'Liberar Lector' : 'Reiniciar lector'}
                                  </button>
                                )}
                                {onQuickOpenDoor && (
                                  <button
                                    type="button"
                                    onClick={onQuickOpenDoor}
                                    className="flex-1 whitespace-nowrap inline-flex items-center justify-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs font-bold text-neutral-900 hover:border-neutral-950 transition cursor-pointer"
                                  >
                                    <DoorOpen className="h-3.5 w-3.5 shrink-0" />
                                    Abrir Torniquete
                                  </button>
                                )}
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setShowSystemMenu(false);
                                    onSelectTab('access');
                                  }}
                                  className="flex-1 rounded-xl bg-zinc-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-zinc-800 transition cursor-pointer"
                                >
                                  Configurar Hardware
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setShowSystemMenu(false)}
                                  className="rounded-xl bg-zinc-200 px-4 py-2 text-xs font-bold text-neutral-900 hover:bg-zinc-300 transition cursor-pointer"
                                >
                                  Cerrar
                                </button>
                              </div>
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

            {/* Active Shift / Operator Pill + Dropdown */}
            <div className="relative" ref={userMenuRef}>
              <button
                type="button"
                aria-expanded={showUserMenu}
                onClick={() => {
                  setShowSystemMenu(false);
                  setShowHardwarePopover(false);
                  setShowGestionMenu(false);
                  setShowNotifPopover(false);
                  setShowUserMenu((prev) => !prev);
                }}
                title={`Turno ${currentShift} · ${activeUser?.nombre || activeRoleLabel} (${activeRoleLabel})`}
                aria-label="Turno y operador activo"
                className="whitespace-nowrap inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-[#141417] px-2.5 h-8 text-[11px] font-semibold text-white hover:bg-[#18181B] hover:border-zinc-600 transition cursor-pointer"
              >
                <RoleIcon rol={activeRole} className="h-3.5 w-3.5 shrink-0 text-[#E10600] pointer-events-none" />
                <span className="text-[11px] font-semibold text-zinc-100 max-w-[90px] truncate">
                  {String(activeUser?.nombre || activeRoleLabel).trim().split(/\s+/)[0]}
                </span>
                <ChevronDown
                  className={`h-3 w-3 text-zinc-400 shrink-0 pointer-events-none transition-transform ${
                    showUserMenu ? 'rotate-180' : ''
                  }`}
                />
              </button>

              <div
                aria-hidden={!showUserMenu}
                className={`${
                  showUserMenu ? 'block' : 'hidden'
                } absolute right-0 top-full mt-2 w-64 max-w-[calc(100vw-2rem)] z-50 rounded-2xl border border-zinc-200 bg-white text-neutral-950 shadow-2xl p-2.5 space-y-1.5`}
              >
                <div className="px-2.5 py-2 border-b border-neutral-100">
                  <div className="text-xs font-bold text-neutral-950 truncate">
                    <RoleBadge nombre={activeUser?.nombre || 'Administrador'} rol={activeRole} showRoleText={false} />
                  </div>
                  <div className="text-[11px] text-neutral-500 mt-0.5">
                    Rol: {activeRoleLabel} · Turno: {currentShift}
                  </div>
                  <div className="text-[10px] font-mono text-neutral-500 mt-0.5">
                    En gym: {liveOccupancy} · Socios: {totalMembers}
                  </div>
                </div>

                {/* Grupo 1: Operación */}
                {onLockOrSwitchOperator && (
                  <div className="py-0.5">
                    <div className="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                      Operación
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setShowUserMenu(false);
                        onLockOrSwitchOperator();
                      }}
                      className="w-full whitespace-nowrap flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 transition cursor-pointer"
                    >
                      <RefreshCw className="h-4 w-4 shrink-0 text-[#E10600]" />
                      <span>Cambiar turno / operador</span>
                    </button>
                  </div>
                )}

                {/* Grupo 2: Otras pantallas */}
                <div className="border-t border-neutral-100 pt-1.5 space-y-0.5">
                  <div className="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                    Otras pantallas
                  </div>
                  {onOpenSecondMonitor && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowUserMenu(false);
                        onOpenSecondMonitor();
                      }}
                      className="w-full whitespace-nowrap flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 transition cursor-pointer"
                    >
                      <Monitor className="h-4 w-4 shrink-0 text-neutral-600" />
                      <span>Abrir 2do Monitor</span>
                    </button>
                  )}
                  <a
                    href="/coach"
                    onClick={() => setShowUserMenu(false)}
                    className="w-full whitespace-nowrap flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 transition cursor-pointer"
                  >
                    <Dumbbell className="h-4 w-4 shrink-0 text-neutral-600" />
                    <span>Panel Coach (/coach)</span>
                  </a>
                  <a
                    href="/mi-gym"
                    onClick={() => setShowUserMenu(false)}
                    className="w-full whitespace-nowrap flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 transition cursor-pointer"
                  >
                    <Smartphone className="h-4 w-4 shrink-0 text-neutral-600" />
                    <span>Portal Socios (/mi-gym)</span>
                  </a>
                </div>

                {/* Grupo 3: Sesión */}
                {onLogout && (
                  <div className="border-t border-neutral-100 pt-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setShowUserMenu(false);
                        onLogout();
                      }}
                      className="w-full whitespace-nowrap flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 transition cursor-pointer"
                    >
                      <LogOut className="h-4 w-4 shrink-0" />
                      <span>Cerrar sesión</span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Cerrar Caja Button */}
            {onCloseCashShift && canOperateReception && (
              <button
                type="button"
                onClick={onCloseCashShift}
                title={isCashOpen ? 'Ir a Cerrar Caja / Corte de Turno' : 'Caja cerrada · Ir a abrir turno'}
                className={`whitespace-nowrap inline-flex items-center gap-1.5 rounded-lg px-2.5 h-8 text-xs font-bold transition cursor-pointer shrink-0 ${
                  isCashOpen
                    ? 'border border-zinc-700/90 bg-[#141417] text-zinc-100 hover:border-[#E10600]/70 hover:bg-[#E10600]/15 hover:text-white'
                    : 'border border-amber-500/45 bg-amber-500/12 text-amber-200 hover:bg-amber-500/20'
                }`}
              >
                <Lock
                  className={`h-3.5 w-3.5 shrink-0 pointer-events-none ${
                    isCashOpen ? 'text-[#E10600]' : ''
                  }`}
                />
                {isCashOpen ? (
                  <>
                    <span className="pointer-events-none hidden 2xl:inline">Cerrar Caja</span>
                    <span className="pointer-events-none 2xl:hidden">Corte</span>
                  </>
                ) : (
                  <span className="pointer-events-none">Caja cerrada</span>
                )}
              </button>
            )}
          </div>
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
              style={
                isActive
                  ? {
                      backgroundColor: 'var(--brand-primary, #E10600)',
                      color: theme?.brandPrimaryFg || 'var(--brand-primary-fg, #FFFFFF)',
                    }
                  : undefined
              }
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

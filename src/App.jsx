import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  BellRing,
  Check,
  CheckCircle2,
  Copy,
  Dumbbell,
  ExternalLink,
  MessageCircle,
  Send,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import ErrorBoundary from './components/ErrorBoundary';
import Navbar from './components/Navbar';
import CheckinSplashModal from './components/CheckinSplashModal';
import MissingPhoneAlertModal from './components/MissingPhoneAlertModal';
import GlobalBarcodePOSListener from './components/GlobalBarcodePOSListener';
import CoachesManagerSection from './components/CoachesManagerSection';
import OperatorSwitchModal from './components/OperatorSwitchModal';
import ProductFormModal from './components/ProductFormModal';
import ShiftHandoverConfirmModal from './components/ShiftHandoverConfirmModal';
import SupportTicketModal from './components/SupportTicketModal';
import ThermalReceiptPrintHost from './components/ThermalReceiptPrint';
import UnknownFingerprintEnrollModal from './components/UnknownFingerprintEnrollModal';
import MemberFormModal from './components/MemberFormModal';
import BlackHorseLogo from './components/BlackHorseLogo';
import JsoLogo from './components/JsoLogo';
import StaffLoginPage from './components/StaffLoginPage';
import { signOutStaffFromSupabase } from './services/supabaseAuth';
import { lazyWithRetry } from './utils/lazyWithRetry';

const CoachPortalPage = lazyWithRetry(
  () => import('./components/CoachPortalPage'),
  'coach-portal'
);
const MemberPortalPage = lazyWithRetry(
  () => import('./components/MemberPortalPage'),
  'member-portal'
);
const MemberPreregistrationPage = lazyWithRetry(
  () => import('./components/MemberPreregistrationPage'),
  'member-preregistration'
);
const JriCommandPage = lazyWithRetry(
  () => import('./components/JriCommandPage'),
  'jri-command'
);
const SuperAdminPage = lazyWithRetry(
  () => import('./components/SuperAdminPage'),
  'super-admin'
);
const StreakRouletteAdminPage = lazyWithRetry(
  () => import('./components/StreakRouletteAdminPage'),
  'streak-roulette'
);
const SecondMonitorView = lazyWithRetry(
  () => import('./components/SecondMonitorView'),
  'second-monitor'
);
const CashAndMembersPage = lazyWithRetry(
  () => import('./pages/CashAndMembersPage'),
  'cash-members'
);
const CajaPage = lazyWithRetry(
  () => import('./pages/CajaPage'),
  'caja-pos'
);
const RoutinesPage = lazyWithRetry(
  () => import('./pages/RoutinesPage'),
  'routines'
);
const MachinesPage = lazyWithRetry(
  () => import('./pages/MachinesPage'),
  'machines'
);
const ReportsAndCutsPage = lazyWithRetry(
  () => import('./pages/ReportsAndCutsPage'),
  'reports-cuts'
);
const SettingsPage = lazyWithRetry(
  () => import('./pages/SettingsPage'),
  'settings'
);
import { GYM_CAPACITY } from './data/mockData';
import { triggerTurnstileOpen } from './services/accessHardwareService';
import fingerprintService from './services/fingerprintService';
import { saveHardwareConfig } from './services/hardwareConfigStore';
import {
  broadcastJsoCheckinDisplay,
  deleteNativeMemberFingerprint,
  getBridgeStatus,
  identifyBridgeFingerprint,
  isNativeWebView2,
  logNativeCheckinCloud,
  openBridgeGate,
  openBridgeTurnstile,
  subscribeBridgeEvents,
  syncBridgeTemplates,
  syncNativeMemberTemplate,
  verifyBridgeFingerprint,
} from './services/hardwareBridge';
import {
  buildPricesMapFromPlans,
  enrichMember,
  getMexicoDateString,
  normalizeMembershipPlans,
  resolveMembershipPlan,
  schedulesToDiasApertura,
} from './utils/memberEnrich';
import {
  backendSync,
  checkBackendHealth,
  checkLocalBridgeHealth,
  getApiEndpointsConfig,
  setApiForceOffline,
  setApiGymId,
  setApiUserRole,
  subscribeAccessStream,
} from './services/apiClient';
import {
  DEFAULT_USB_PORTS,
  adjustMachineAvailableUnits,
  applyAuthenticatedStaffSession,
  canDeleteFinancialHistory,
  canEditCoachRoutines,
  canOperateReception,
  canUseLocalHardwareBridge,
  canViewGlobalCharts,
  cancelMemberPaymentNotice,
  cancelPosSale,
  closeShiftCut,
  closeOperatorTurnAudit,
  completePosSale,
  computeCashSummary,
  confirmAllMemberPaymentNotices,
  confirmMemberPaymentNotice,
  createMasterGymDatabase,
  createMemberPaymentNotice,
  deleteCatalogProduct,
  deleteGymMachine,
  deleteGymMember,
  deleteStaffUser,
  filterCollectionByGymId,
  getActiveUser,
  importBulkMembers,
  isAdminUser,
  isManagerOrAdmin,
  openCashRegisterShift,
  recordMemberDailyWeight,
  recordMemberExerciseLog,
  recordTurnstileExit,
  registerMemberFingerprint,
  registerMemberPayment,
  registerCajaPurchaseOrExpense,
  registerShiftExpense,
  resolveMasterGymRequest,
  resolveMemberFrequencyRequest,
  restoreFullBackup,
  saveCatalogProduct,
  saveCoachProfile,
  saveGymMachine,
  saveManualCoachRoutine,
  saveMemberProfile,
  saveStaffUser,
  saveTurnstileUsbConfig,
  saveUsbReaderPort,
  setCashRegisterShift,
  submitMemberFrequencyRequest,
  submitPhysicalCount,
  switchActiveGymWorkspace,
  switchActiveUser,
  switchOperatorWithPin,
  testTurnstileUsbConnection,
  testUsbReaderConnection,
  toggleCoachActiveStatus,
  toggleGymAccessStatus,
  toggleMachineMaintenance,
  toggleMemberRestDay,
  updateClosedShiftCut,
  updateGymConfig,
  updateGymRoutineTemplate,
  updateMachineBaseOccupancy,
  updateMasterGymStatusAndExpiry,
  validateTurnstileAccess,
} from './services/gymApi';
import {
  DEFAULT_GYM_ID,
  buildPortalAccessWhatsApp,
  clearAllLocalBrowserCache,
  clearStaffSession,
  createEmptyMobilePortalState,
  dedupeStaffUsers,
  formatMXN,
  getLocalResetEpoch,
  loadGymState,
  loadOperatorLock,
  loadPortalSession,
  loadPosCart,
  loadStaffSession,
  normalizarTelefono,
  normalizePhone,
  normalizeStaffNameKey,
  purgeLegacyMobilePortalCache,
  resetGymState,
  resetSystemToZero,
  resolveMemberPortalPin,
  saveGymState,
  saveOperatorLock,
  savePosCart,
  saveScopedGymDatabase,
  saveStaffSession,
  setLocalResetEpoch,
} from './utils/storage';
import { initSessionPublicIp, setAuditCloudPublisher } from './utils/auditClient';
import { resolveTenantRoute } from './utils/tenantRouting';
import { resolveTenantBrandName } from './utils/brandUtils';
import {
  bulkUpsertMembersToCloud,
  clearMemberCustomWeekFlagInCloud,
  closeSeasonAndCrownChampionInCloud,
  closeShiftResetCloudOccupancyAndRoutines,
  createCoachRequestInCloud,
  deleteGymExpenseInCloud,
  deleteGymMachineInCloud,
  deleteMemberFromCloud,
  deleteMemberRoutineInCloud,
  deleteOrDeactivateProductInCloud,
  deleteStreakRouletteInCloud,
  deterministicUuidFromKey,
  ensureValidUuid,
  fetchCoachesFromCloud,
  fetchGymBrandingFromCloud,
  fetchGymFeedbackFromCloud,
  fetchGymResetEpochFromCloud,
  fetchGymSchedulesFromCloud,
  fetchMembershipPlansFromCloud,
  fetchPendingPreregistrationsFromCloud,
  fetchProductsFromCloud,
  fetchStreakRoulettesFromCloud,
  finalizeStreakRouletteSpinInCloud,
  flushOfflineQueueToSupabase,
  getSupabaseClient,
  hydrateGymExerciseRow,
  hydrateMemberFromSupabaseRow,
  hydrateMemberRoutineRow,
  insertMemberToCloud,
  isGymSubscriptionBlocked,
  isSupabaseConfigured,
  isValidUuid,
  loadCachedGymBranding,
  markRoulettePrizeDeliveredInCloud,
  pullGymDataFromCloud,
  pushOperationToSupabase,
  resetDatabaseZeroCloudAndLocal,
  resetSeasonStreaksInCloud,
  resolveBrandingGymId,
  resolveCanonicalGymId,
  resolveCoachRequestInCloud,
  resolveGymBySlugOrIdFromCloud,
  saveCachedGymBranding,
  saveGymBrandConfigToCloud,
  saveGymHardwareConfigToCloud,
  saveGymOperationalConfigToCloud,
  saveMemberFingerprintToCloud,
  spinStreakRouletteInCloud,
  subscribeRealtimeGym,
  subscribeRealtimePreregistrations,
  syncGymStateToCloud,
  updateMemberPhoneInCloud,
  updateMemberProfileInCloud,
  updatePreregistrationStatusInCloud,
  upsertAuditEventToCloud,
  upsertCoachInCloud,
  upsertGymExpenseInCloud,
  upsertGymExpensesBatchInCloud,
  upsertGymExerciseInCloud,
  upsertGymMachineInCloud,
  upsertGymMasterToCloud,
  upsertMemberRoutineInCloud,
  upsertMemberToCloud,
  upsertProductToCloud,
  upsertStreakRouletteInCloud,
  verifyCloudMembersCount,
} from './services/syncEngine';
import {
  cleanupOfflineQueueOnBoot,
  clearSyncQueue,
  enqueueSyncOperation,
  loadConnectivityMode,
  loadMembersAndFingerprintsFromIndexedDB,
  loadSyncQueue,
  loadSyncQueueFromIndexedDB,
  mirrorMembersAndFingerprintsToIndexedDB,
  purgeAllIndexedDBData,
  removeMemberFromIndexedDB,
  removeSyncedOperations,
  saveConnectivityMode,
  saveSyncQueue,
} from './utils/syncQueue';
import { getMexicoDateTimeParts } from './utils/memberEnrich';

const OPERATIONAL_CONFIG_KEYS = [
  'capacidadMaxima',
  'monitor2Config',
  'modoSalida',
  'whatsappNumero',
  'ownerWhatsappNumero',
  'modoEnvioWhatsapp',
  'frasesMotivacionales',
  'recomendacionesObjetivo',
  'mostrarPantallazo',
];

const BRAND_CONFIG_KEYS = [
  'nombreGym',
  'eslogan',
  'logoUrl',
  'logoMobileUrl',
  'brandPrimary',
  'brandAccent',
  'bgColor',
  'coloresPorZona',
];

function extractOperationalConfigPatch(src) {
  if (!src || typeof src !== 'object') return {};
  const opFallback =
    src.hardwareConfig?.operationalConfig &&
    typeof src.hardwareConfig.operationalConfig === 'object'
      ? src.hardwareConfig.operationalConfig
      : {};
  const merged = { ...opFallback, ...src };
  const patch = {};
  if (merged.capacidadMaxima !== undefined && Number.isFinite(Number(merged.capacidadMaxima))) {
    patch.capacidadMaxima = Math.max(10, Number(merged.capacidadMaxima));
  }
  if (merged.monitor2Config && typeof merged.monitor2Config === 'object') {
    patch.monitor2Config = merged.monitor2Config;
  }
  if (typeof merged.modoSalida === 'string' && merged.modoSalida) {
    patch.modoSalida = merged.modoSalida;
  }
  if (typeof src.whatsappNumero === 'string') {
    patch.whatsappNumero = src.whatsappNumero.replace(/\D/g, '');
  } else if ('whatsappNumero' in opFallback && typeof opFallback.whatsappNumero === 'string') {
    patch.whatsappNumero = opFallback.whatsappNumero.replace(/\D/g, '');
  }
  if ('ownerWhatsappNumero' in merged && typeof merged.ownerWhatsappNumero === 'string') {
    patch.ownerWhatsappNumero = merged.ownerWhatsappNumero;
  }
  if (typeof merged.modoEnvioWhatsapp === 'string' && merged.modoEnvioWhatsapp) {
    patch.modoEnvioWhatsapp = merged.modoEnvioWhatsapp;
  }
  if (Array.isArray(merged.frasesMotivacionales)) {
    patch.frasesMotivacionales = merged.frasesMotivacionales;
  }
  if (merged.recomendacionesObjetivo && typeof merged.recomendacionesObjetivo === 'object') {
    patch.recomendacionesObjetivo = merged.recomendacionesObjetivo;
  }
  if (typeof merged.mostrarPantallazo === 'boolean') {
    patch.mostrarPantallazo = merged.mostrarPantallazo;
  }
  return patch;
}
import { detectShiftFromDate, resolveAutoShiftInfo } from './utils/shiftUtils';
import { resolveZoneTheme } from './utils/theme';

function broadcastMonitorUpdate() {
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel('gymflow_monitor');
      ch.postMessage({ type: 'SYNC', timestamp: Date.now() });
      ch.close();
    }
  } catch {
    // Ignore if BroadcastChannel is unavailable
  }
}

function resolveCurrentRoute() {
  if (typeof window === 'undefined') {
    return { mode: 'admin', gymSlug: 'default', loginOnly: false, isSuperAdmin: false, redirectTo: null };
  }
  const resolved = resolveTenantRoute({
    hostname: window.location.hostname,
    pathname: window.location.pathname,
    search: window.location.search,
  });
  if (resolved.redirectTo && window.history?.replaceState) {
    window.history.replaceState({}, '', resolved.redirectTo);
  }
  return resolved;
}

function ViewSuspenseFallback({ compact = false }) {
  if (compact) {
    return (
      <div className="w-full py-12 px-4 flex items-center justify-center">
        <div className="w-full max-w-sm rounded-2xl border border-zinc-800 bg-[#121215] px-5 py-6 text-center space-y-3 shadow-lg">
          <div className="mx-auto h-7 w-7 rounded-full border-2 border-zinc-700 border-t-[#E10600] animate-spin" />
          <div className="space-y-1">
            <p className="text-[11px] font-black uppercase tracking-[0.2em] text-[#E10600]">
              J$O
            </p>
            <p className="text-xs font-semibold text-zinc-300">Cargando módulo...</p>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="min-h-screen bg-[#09090B] text-white flex items-center justify-center p-6">
      <div className="w-full max-w-xs rounded-3xl border border-zinc-800 bg-[#121215] px-6 py-7 text-center space-y-3.5 shadow-2xl">
        <div className="mx-auto h-8 w-8 rounded-full border-2 border-zinc-700 border-t-[#E10600] animate-spin" />
        <div className="space-y-1">
          <p className="text-[11px] font-black uppercase tracking-[0.22em] text-[#E10600]">
            J$O
          </p>
          <p className="text-xs font-semibold text-zinc-300">Cargando vista...</p>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const initialRoute = resolveCurrentRoute();
  const isMonitorQuery =
    initialRoute.mode === 'monitor' ||
    (typeof window !== 'undefined' &&
      (new URLSearchParams(window.location.search).get('view') === 'monitor' ||
        /\/monitor\/?$/i.test(window.location.pathname)));

  const [staffSession, setStaffSession] = useState(() => loadStaffSession());
  const [authReady, setAuthReady] = useState(false);
  const [gymState, setGymState] = useState(() => {
    if (initialRoute.mode === 'portal' || initialRoute.mode === 'registro') {
      purgeLegacyMobilePortalCache();
      return createEmptyMobilePortalState(initialRoute.gymSlug || DEFAULT_GYM_ID);
    }
    const loaded = loadGymState();
    const sess = loadStaffSession();
    if (sess?.userId && (initialRoute.gymSlug || 'default') === 'default') {
      const needsSync =
        loaded.activeUserId !== sess.userId ||
        (sess.gym_id && loaded.gymConfig?.gym_id !== sess.gym_id);
      if (needsSync) {
        return applyAuthenticatedStaffSession(loaded, {
          user: {
            id: sess.userId,
            email: sess.email,
            nombre: sess.nombre,
            rol: sess.rol,
            gym_id: sess.gym_id,
          },
          gym: {
            gym_id: sess.gym_id,
            nombreGym: sess.nombreGym || loaded.gymConfig?.nombreGym,
          },
        }).state;
      }
    }
    return loaded;
  });
  const gymStateRef = React.useRef(gymState);
  gymStateRef.current = gymState;

  const commitGymState = useCallback((updaterOrNext) => {
    const current = gymStateRef.current;
    const next =
      typeof updaterOrNext === 'function' ? updaterOrNext(current) : updaterOrNext;
    if (!next) return current;
    gymStateRef.current = next;
    if (initialRoute.mode !== 'portal' && initialRoute.mode !== 'registro') {
      saveGymState(next);
      broadcastMonitorUpdate();
    }
    setGymState(next);
    return next;
  }, [initialRoute.mode]);

  const [portalSession, setPortalSession] = useState(() => loadPortalSession());
  const [cloudAuthSyncNonce, setCloudAuthSyncNonce] = useState(0);
  const [swUpdatePending, setSwUpdatePending] = useState(() =>
    typeof window !== 'undefined' ? Boolean(window.__bhSwUpdatePending) : false
  );

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onSwReady = () => setSwUpdatePending(true);
    window.addEventListener('bh:sw-update-ready', onSwReady);
    const sw = window.navigator?.serviceWorker;
    let hadCtrl = Boolean(sw?.controller);
    const onCtrlChange = () => {
      if (hadCtrl) {
        setSwUpdatePending(true);
      } else {
        hadCtrl = true;
      }
    };
    sw?.addEventListener?.('controllerchange', onCtrlChange);
    return () => {
      window.removeEventListener('bh:sw-update-ready', onSwReady);
      sw?.removeEventListener?.('controllerchange', onCtrlChange);
    };
  }, []);
  const [activeTab, setActiveTab] = useState('membresias');
  const [gymSubTab, setGymSubTab] = useState('routines'); // 'routines' | 'machines' | 'coaches'
  const [initialSettingsSection, setInitialSettingsSection] = useState('branding');
  const [monitorMode, setMonitorMode] = useState(isMonitorQuery);
  const [portalMode, setPortalMode] = useState(initialRoute.mode === 'portal');
  const [registroMode, setRegistroMode] = useState(initialRoute.mode === 'registro');
  const [coachMode, setCoachMode] = useState(initialRoute.mode === 'coach');
  const [pendingPreregistrations, setPendingPreregistrations] = useState([]);
  const [pendingFeedbackItems, setPendingFeedbackItems] = useState([]);
  const [requestedMembersLeftTab, setRequestedMembersLeftTab] = useState(null);
  const [loginRouteMode, setLoginRouteMode] = useState(Boolean(initialRoute.loginOnly));
  const [adminMasterRouteMode, setAdminMasterRouteMode] = useState(false);
  const [jriCommandMode, setJriCommandMode] = useState(initialRoute.mode === 'superadmin');
  const [superAdminImpersonate, setSuperAdminImpersonate] = useState(() => {
    try {
      if (typeof window === 'undefined' || !window.sessionStorage) return null;
      const raw = window.sessionStorage.getItem('bh_superadmin_impersonate');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [activeTenantSlug, setActiveTenantSlug] = useState(() => {
    try {
      if (
        typeof window !== 'undefined' &&
        initialRoute.mode === 'admin' &&
        (initialRoute.gymSlug || 'default') === 'default' &&
        window.sessionStorage
      ) {
        const raw = window.sessionStorage.getItem('bh_superadmin_impersonate');
        const parsed = raw ? JSON.parse(raw) : null;
        if (parsed?.slug) return parsed.slug;
      }
    } catch {
      // ignore storage errors
    }
    return initialRoute.gymSlug || 'default';
  });
  const [tenantLookupDone, setTenantLookupDone] = useState(
    () => (initialRoute.gymSlug || 'default') === 'default'
  );
  const [tenantNotFound, setTenantNotFound] = useState(false);
  const [supportModalOpen, setSupportModalOpen] = useState(false);
  const [operatorLocked, setOperatorLocked] = useState(
    () => loadOperatorLock() || Boolean(gymState?.cashShiftSession?.isOpen === false)
  );
  const [splashDisplay, setSplashDisplay] = useState(null);
  const splashAutoClearRef = React.useRef(null);
  const showAutoClearingSplash = useCallback((displayObj, autoMs = 4500) => {
    if (splashAutoClearRef.current) {
      clearTimeout(splashAutoClearRef.current);
      splashAutoClearRef.current = null;
    }
    if (
      typeof window !== 'undefined' &&
      String(window.location.pathname || '').toLowerCase().includes('/mi-gym')
    ) {
      setSplashDisplay(null);
      return;
    }
    setSplashDisplay(displayObj);
    if (displayObj && autoMs > 0) {
      splashAutoClearRef.current = setTimeout(() => {
        setSplashDisplay(null);
        splashAutoClearRef.current = null;
      }, autoMs);
    }
  }, []);
  const [missingPhoneAlertMember, setMissingPhoneAlertMember] = useState(null);
  const [isSavingMissingPhone, setIsSavingMissingPhone] = useState(false);
  const [pendingUnknownFingerprint, setPendingUnknownFingerprint] = useState(null);
  const [newMemberFingerprintDraft, setNewMemberFingerprintDraft] = useState(null);
  const [preselectedMemberId, setPreselectedMemberId] = useState(null);
  const [initialPosTab, setInitialPosTab] = useState(null);
  const [initialCajaTab, setInitialCajaTab] = useState('inventario');
  const clearInitialCajaTab = useCallback(() => setInitialCajaTab(null), []);
  const clearInitialPosTab = useCallback(() => setInitialPosTab(null), []);
  const [posCart, setPosCartState] = useState(() => loadPosCart());
  const posCartRef = React.useRef(posCart);
  posCartRef.current = posCart;
  const setPosCart = useCallback((updaterOrNext) => {
    setPosCartState((prev) => {
      const next =
        typeof updaterOrNext === 'function' ? updaterOrNext(prev) : updaterOrNext;
      posCartRef.current = next;
      savePosCart(next);
      return next;
    });
  }, []);
  const [confirmedMembershipModal, setConfirmedMembershipModal] = useState(null);
  const [copiedWelcomeMsg, setCopiedWelcomeMsg] = useState(false);
  const [preselectedRoutineMemberId, setPreselectedRoutineMemberId] = useState(null);
  const [routineRequestNote, setRoutineRequestNote] = useState('');
  const [isSendingRoutineRequest, setIsSendingRoutineRequest] = useState(false);
  const [routineRequestSentDone, setRoutineRequestSentDone] = useState(false);
  const [routineRequestError, setRoutineRequestError] = useState('');
  const [barcodeDraftForNewProduct, setBarcodeDraftForNewProduct] = useState(null);
  const [handoverConfirmIntent, setHandoverConfirmIntent] = useState(null); // null | 'switch' | 'logout'
  const [backendOnline, setBackendOnline] = useState(false);
  const [localBridgeOnline, setLocalBridgeOnline] = useState(false);
  const [navigatorOnline, setNavigatorOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine !== false : true
  );
  const [connectivityMode, setConnectivityMode] = useState(() => loadConnectivityMode());
  const [pendingSyncCount, setPendingSyncCount] = useState(() => cleanupOfflineQueueOnBoot(2000).length);
  const [isSyncing, setIsSyncing] = useState(false);
  const [cloudReachable, setCloudReachable] = useState(true);
  const [cloudSyncBanner, setCloudSyncBanner] = useState(null);

  useEffect(() => {
    if (!cloudSyncBanner) return undefined;
    const delay = cloudSyncBanner.ok ? 3000 : 6000;
    const timer = setTimeout(() => {
      setCloudSyncBanner(null);
    }, delay);
    return () => clearTimeout(timer);
  }, [cloudSyncBanner]);
  const isFlushingCloudRef = React.useRef(false);
  const runCloudQueueWorkerRef = React.useRef(null);
  const [isSyncingMembersCloud, setIsSyncingMembersCloud] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [toast, setToast] = useState(null);
  const showSplashRef = React.useRef(true);
  showSplashRef.current = gymState.gymConfig?.mostrarPantallazo !== false;
  const cloudMembersAuthoritativeRef = React.useRef(false);

  const activeGymId = resolveCanonicalGymId(
    gymState.gymConfig?.gym_id || staffSession?.gym_id || 'default'
  );
  const [bootEpochChecked, setBootEpochChecked] = useState(
    () =>
      initialRoute.mode === 'portal' ||
      initialRoute.mode === 'registro' ||
      initialRoute.mode === 'superadmin' ||
      !isSupabaseConfigured()
  );
  const endpointConfig = getApiEndpointsConfig();
  const cloudConfigured = Boolean(endpointConfig.cloudApiOrigin || endpointConfig.supabaseConfigured);
  const isOfflineEffective =
    connectivityMode === 'offline' ||
    !navigatorOnline ||
    !cloudReachable ||
    (connectivityMode === 'online' && !backendOnline && !isSupabaseConfigured());

  useEffect(() => {
    setApiGymId(activeGymId);
  }, [activeGymId]);

  // Registrar publicador no bloqueante de auditoría en public.gyms.hardware_config.audit_log y capturar IP pública 1 vez por sesión
  useEffect(() => {
    initSessionPublicIp().catch(() => {});
    setAuditCloudPublisher((entry) => {
      if (!isSupabaseConfigured()) return Promise.resolve({ ok: false });
      return upsertAuditEventToCloud(entry, entry?.gym_id || activeGymId);
    });
    return () => setAuditCloudPublisher(null);
  }, [activeGymId]);

  useEffect(() => {
    setApiForceOffline(connectivityMode === 'offline');
  }, [connectivityMode]);

  const scopedMembers = useMemo(
    () => filterCollectionByGymId(gymState.members, activeGymId),
    [gymState.members, activeGymId]
  );
  const [bridgeStatus, setBridgeStatus] = useState(null);
  const [nativeHardwareStatus, setNativeHardwareStatus] = useState(null);
  const [fingerprintState, setFingerprintState] = useState(() => fingerprintService.getState());
  const [debouncedHardwareAlert, setDebouncedHardwareAlert] = useState(false);
  const rawHardwareOccupied = Boolean(
    fingerprintState?.readerOccupiedByOtherApp || fingerprintState?.turnstileOccupied
  );
  useEffect(() => {
    if (!rawHardwareOccupied) {
      setDebouncedHardwareAlert(false);
      return undefined;
    }
    const timer = setTimeout(() => {
      setDebouncedHardwareAlert(true);
    }, 1500);
    return () => clearTimeout(timer);
  }, [rawHardwareOccupied]);
  const [autoCheckinEnabled, setAutoCheckinEnabled] = useState(() => isNativeWebView2());
  const [autoListeningActive, setAutoListeningActive] = useState(false);
  const [autoUnrecognizedAlert, setAutoUnrecognizedAlert] = useState('');
  const [enrollmentPaused, setEnrollmentPaused] = useState(false);
  const autoCheckinEnabledRef = React.useRef(autoCheckinEnabled);
  autoCheckinEnabledRef.current = autoCheckinEnabled;
  const enrollmentPausedRef = React.useRef(enrollmentPaused);
  enrollmentPausedRef.current = enrollmentPaused;
  const userOverrodeAutoRef = React.useRef(false);
  const lastScanSignatureRef = React.useRef({ sig: '', at: 0 });
  const scopedMembersRef = React.useRef(scopedMembers);
  scopedMembersRef.current = scopedMembers;
  const handleSimulateCheckInRef = React.useRef(null);
  const showToastRef = React.useRef(null);
  const pendingUnknownFingerprintRef = React.useRef(pendingUnknownFingerprint);
  pendingUnknownFingerprintRef.current = pendingUnknownFingerprint;
  const newMemberFingerprintDraftRef = React.useRef(newMemberFingerprintDraft);
  newMemberFingerprintDraftRef.current = newMemberFingerprintDraft;
  const [isSyncingTemplates, setIsSyncingTemplates] = useState(false);
  const handleManualSyncFingerprintsRef = React.useRef(null);
  const scopedMachines = useMemo(
    () => filterCollectionByGymId(gymState.machines, activeGymId),
    [gymState.machines, activeGymId]
  );
  const scopedRenewals = useMemo(
    () => filterCollectionByGymId(gymState.renewals, activeGymId),
    [gymState.renewals, activeGymId]
  );
  const scopedTransactions = useMemo(
    () => filterCollectionByGymId(gymState.transactions, activeGymId),
    [gymState.transactions, activeGymId]
  );
  const scopedExpenses = useMemo(
    () => filterCollectionByGymId(gymState.expenses, activeGymId),
    [gymState.expenses, activeGymId]
  );
  const scopedShiftHistory = useMemo(
    () => filterCollectionByGymId(gymState.shiftHistory, activeGymId),
    [gymState.shiftHistory, activeGymId]
  );
  const scopedAccessLogs = useMemo(
    () => filterCollectionByGymId(gymState.accessLogs, activeGymId),
    [gymState.accessLogs, activeGymId]
  );
  const scopedUsers = useMemo(
    () => filterCollectionByGymId(gymState.users, activeGymId),
    [gymState.users, activeGymId]
  );
  const scopedPaymentNotices = useMemo(
    () => filterCollectionByGymId(gymState.paymentNotices || [], activeGymId),
    [gymState.paymentNotices, activeGymId]
  );
  const pendingPaymentNotices = useMemo(
    () => scopedPaymentNotices.filter((n) => n?.estado === 'pendiente'),
    [scopedPaymentNotices]
  );
  const scopedFrequencyRequests = useMemo(
    () => filterCollectionByGymId(gymState.frequencyRequests || [], activeGymId),
    [gymState.frequencyRequests, activeGymId]
  );
  const scopedCoaches = useMemo(
    () => filterCollectionByGymId(gymState.coaches || [], activeGymId),
    [gymState.coaches, activeGymId]
  );
  const scopedMemberRoutines = useMemo(() => {
    const rawList = Array.isArray(gymState.memberRoutines) ? gymState.memberRoutines : [];
    const memberScoped = filterCollectionByGymId(
      rawList.filter((r) => r && !r.is_general),
      activeGymId
    );
    const generalScoped = rawList.filter((r) => {
      if (!r?.is_general) return false;
      const rGym = resolveCanonicalGymId(r.gym_id || activeGymId);
      const currGym = resolveCanonicalGymId(activeGymId);
      return rGym === currGym || rGym === 'default' || r.gym_id === 'black-horse';
    });
    return [...memberScoped, ...generalScoped];
  }, [gymState.memberRoutines, activeGymId]);
  const scopedMemberFingerprints = useMemo(
    () => filterCollectionByGymId(gymState.memberFingerprints || [], activeGymId),
    [gymState.memberFingerprints, activeGymId]
  );
  const scopedStreakRoulettes = useMemo(
    () => filterCollectionByGymId(gymState.streakRoulettes || [], activeGymId),
    [gymState.streakRoulettes, activeGymId]
  );
  const scopedGymExpenses = useMemo(
    () => filterCollectionByGymId(gymState.gymExpenses || [], activeGymId),
    [gymState.gymExpenses, activeGymId]
  );
  const scopedGymExercises = useMemo(() => {
    const rawList = Array.isArray(gymState.gymExercises) ? gymState.gymExercises : [];
    const currCanonical = resolveCanonicalGymId(activeGymId);
    return rawList.filter((ex) => {
      if (!ex || ex.is_active === false) return false;
      const exGym = String(ex.gym_id || '').trim().toLowerCase();
      if (!exGym || exGym === 'global' || exGym === 'default') return true;
      return exGym === String(activeGymId || '').toLowerCase() || resolveCanonicalGymId(exGym) === currCanonical;
    });
  }, [gymState.gymExercises, activeGymId]);

  const theme = useMemo(
    () => resolveZoneTheme(gymState.gymConfig),
    [gymState.gymConfig]
  );

  useEffect(() => {
    if (typeof document === 'undefined' || !theme?.cssVars) return;
    document.documentElement.style.setProperty('--brand-primary', theme.brandPrimary || '#E10600');
    document.documentElement.style.setProperty(
      '--brand-primary-fg',
      theme.brandPrimaryFg || '#FFFFFF'
    );
    document.documentElement.style.setProperty('--brand-accent', theme.brandAccent || '#FFFFFF');
    document.documentElement.style.setProperty('--brand-bg', theme.headerBg || '#09090B');
  }, [theme]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const name = String(gymState.gymConfig?.nombreGym || 'J$O').trim() || 'J$O';
    document.title = `${name} | Panel`;
  }, [gymState.gymConfig?.nombreGym]);

  useEffect(() => {
    let active = true;
    const brandId = resolveBrandingGymId(activeGymId);
    const cached = loadCachedGymBranding(brandId);
    if (cached) {
      commitGymState((prev) => ({
        ...prev,
        gymConfig: {
          ...prev.gymConfig,
          nombreGym: cached.gym_name || prev.gymConfig?.nombreGym,
          eslogan: cached.tagline ?? prev.gymConfig?.eslogan,
          logoUrl: cached.logo_url ?? prev.gymConfig?.logoUrl ?? '',
          logoMobileUrl: cached.logo_mobile_url ?? prev.gymConfig?.logoMobileUrl ?? '',
          brandPrimary: cached.primary_color || prev.gymConfig?.brandPrimary,
          brandAccent: cached.accent_color || prev.gymConfig?.brandAccent,
          bgColor: cached.bg_color || prev.gymConfig?.bgColor,
        },
      }));
    }
    if (!isSupabaseConfigured()) return undefined;
    fetchGymBrandingFromCloud(brandId).then((res) => {
      if (!active || !res?.ok || !res?.branding) return;
      const b = res.branding;
      commitGymState((prev) => ({
        ...prev,
        gymConfig: {
          ...prev.gymConfig,
          nombreGym: b.gym_name || prev.gymConfig?.nombreGym,
          eslogan: b.tagline ?? prev.gymConfig?.eslogan,
          logoUrl: b.logo_url ?? prev.gymConfig?.logoUrl ?? '',
          logoMobileUrl: b.logo_mobile_url ?? prev.gymConfig?.logoMobileUrl ?? '',
          brandPrimary: b.primary_color || prev.gymConfig?.brandPrimary,
          brandAccent: b.accent_color || prev.gymConfig?.brandAccent,
          bgColor: b.bg_color || prev.gymConfig?.bgColor,
        },
      }));
    });
    return () => {
      active = false;
    };
  }, [activeGymId, commitGymState]);

  const activeUser = useMemo(() => {
    const baseUser = getActiveUser(gymState);
    if (!staffSession?.userId) return baseUser;
    if (baseUser?.id === staffSession.userId && baseUser?.nombre) {
      return baseUser;
    }
    return {
      ...(baseUser || {}),
      id: staffSession.userId,
      email: staffSession.email || baseUser?.email || '',
      nombre: staffSession.nombre || baseUser?.nombre || '',
      rol: staffSession.rol || baseUser?.rol || 'Admin',
      gym_id: staffSession.gym_id || activeGymId,
    };
  }, [gymState, staffSession, activeGymId]);
  const isMemberRoleActive = Boolean(
    portalMode &&
      portalSession &&
      (portalSession.role === 'socio' || portalSession.role === 'cliente') &&
      portalSession.memberId
  );
  const isAdmin = !isMemberRoleActive && isAdminUser(gymState);
  const isManagerAdmin = !isMemberRoleActive && isManagerOrAdmin(gymState);
  const canEditCoach = !isMemberRoleActive && canEditCoachRoutines(gymState);
  const canReception = !isMemberRoleActive && canOperateReception(gymState);
  const canViewCharts = !isMemberRoleActive && isAdmin;
  const canDeleteHistory = !isMemberRoleActive && canDeleteFinancialHistory(gymState);
  const isStaffAuthenticated = Boolean(staffSession?.userId && staffSession?.rol);
  const canUseHardwareBridge =
    isStaffAuthenticated &&
    !isMemberRoleActive &&
    !portalMode &&
    !coachMode &&
    !monitorMode &&
    !loginRouteMode &&
    !adminMasterRouteMode &&
    canUseLocalHardwareBridge(activeUser?.rol);

  // Clear web staff session when window/tab closes ("X") and resolve initial auth gate cleanly
  useEffect(() => {
    if (typeof window === 'undefined') {
      setAuthReady(true);
      return undefined;
    }
    const freshSess = loadStaffSession();
    let impersonatedSess = null;
    try {
      const rawImp = window.sessionStorage?.getItem('bh_superadmin_impersonate');
      const imp = rawImp ? JSON.parse(rawImp) : null;
      if (imp?.gymId && !freshSess?.userId) {
        impersonatedSess = saveStaffSession({
          userId: 'super-admin-impersonate',
          email: imp.email || 'superadmin@blackhorse.app',
          nombre: 'Super Admin (Dueño)',
          rol: 'Admin',
          gym_id: imp.gymId,
          nombreGym: imp.gymName || imp.slug || 'J$O',
        });
      }
    } catch {
      // ignore storage errors
    }
    setStaffSession(freshSess || impersonatedSess);
    setAuthReady(true);

    const handleWindowCloseCleanup = () => {
      clearStaffSession();
    };
    window.addEventListener('beforeunload', handleWindowCloseCleanup);
    window.addEventListener('pagehide', handleWindowCloseCleanup);
    return () => {
      window.removeEventListener('beforeunload', handleWindowCloseCleanup);
      window.removeEventListener('pagehide', handleWindowCloseCleanup);
    };
  }, []);

  // Keep Supabase Auth JWT synced on TOKEN_REFRESHED / SIGNED_IN so staff sessions stay alive all shift
  useEffect(() => {
    const client = getSupabaseClient();
    if (!client?.auth?.onAuthStateChange) return undefined;
    const { data } = client.auth.onAuthStateChange((event, session) => {
      if (
        (event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN') &&
        session?.access_token &&
        String(session?.user?.app_metadata?.bh_role || '').trim().toLowerCase() !== 'member'
      ) {
        try {
          if (typeof window !== 'undefined' && window.localStorage) {
            window.localStorage.setItem('jso_staff_access_token', session.access_token);
          }
        } catch {
          // ignore storage errors
        }
        const current = loadStaffSession();
        if (current?.userId) {
          const updated = saveStaffSession({
            ...current,
            token: session.access_token,
            authProvider: 'supabase',
          });
          setStaffSession((prev) =>
            prev ? { ...prev, token: updated.token, authProvider: 'supabase' } : prev
          );
          if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
            setCloudAuthSyncNonce((n) => n + 1);
          }
        }
      } else if (event === 'SIGNED_OUT') {
        try {
          if (typeof window !== 'undefined' && window.localStorage) {
            window.localStorage.removeItem('jso_staff_access_token');
          }
        } catch {
          // ignore storage errors
        }
      }
    });
    return () => {
      try {
        data?.subscription?.unsubscribe?.();
      } catch {
        // ignore unsubscribe errors
      }
    };
  }, []);

  // Sync saved staff session (gym_id + user role) into workspace state on mount/change
  useEffect(() => {
    if (!staffSession?.userId) return;
    const needsSync =
      gymState.activeUserId !== staffSession.userId ||
      (staffSession.gym_id && gymState.gymConfig?.gym_id !== staffSession.gym_id);
    if (!needsSync) return;

    commitGymState((prev) =>
      applyAuthenticatedStaffSession(prev, {
        user: {
          id: staffSession.userId,
          email: staffSession.email,
          nombre: staffSession.nombre,
          rol: staffSession.rol,
          gym_id: staffSession.gym_id,
        },
        gym: {
          gym_id: staffSession.gym_id,
          nombreGym: prev.gymConfig?.nombreGym || staffSession.nombreGym,
        },
      }).state
    );
  }, [commitGymState, staffSession?.userId, staffSession?.gym_id, staffSession?.rol, staffSession?.nombre, staffSession?.email, staffSession?.nombreGym]);

  useEffect(() => {
    if (isMemberRoleActive) return;
    if (activeTab === 'routines' || activeTab === 'rutinas') {
      setGymSubTab('routines');
      setActiveTab('gym');
      return;
    }
    if (activeTab === 'machines' || activeTab === 'maquinas') {
      setGymSubTab(isAdmin ? 'machines' : 'routines');
      setActiveTab('gym');
      return;
    }
    if (activeTab === 'coaches') {
      setGymSubTab(isAdmin ? 'coaches' : 'routines');
      setActiveTab('gym');
      return;
    }
    if (
      ['settings', 'reports', 'roulette'].includes(activeTab) &&
      !isAdmin
    ) {
      setActiveTab(canReception ? 'membresias' : 'gym');
    } else if (
      ['membresias', 'cash', 'pos', 'access', 'accesos', 'turnstile'].includes(activeTab) &&
      !canReception
    ) {
      setGymSubTab('routines');
      setActiveTab('gym');
    } else if (
      activeTab === 'gym' &&
      !canEditCoach &&
      !canReception &&
      !isManagerAdmin
    ) {
      setActiveTab('membresias');
    } else if (
      activeTab === 'gym' &&
      !isAdmin &&
      (gymSubTab === 'machines' || gymSubTab === 'coaches')
    ) {
      setGymSubTab('routines');
    }
  }, [activeTab, gymSubTab, isMemberRoleActive, isAdmin, canViewCharts, canReception, canEditCoach, isManagerAdmin]);

  useEffect(() => {
    if (portalMode || registroMode) {
      setApiUserRole('socio', portalSession?.nombre || 'Socio', false);
      setMonitorMode(false);
      return;
    }
    setApiUserRole(activeUser?.rol || 'Admin', activeUser?.nombre, canEditCoach);
  }, [portalMode, registroMode, portalSession?.nombre, activeUser?.rol, activeUser?.nombre, canEditCoach]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const enforceRoutes = () => {
      const nextRoute = resolveCurrentRoute();
      if (nextRoute.mode === 'superadmin') {
        setJriCommandMode(true);
        setPortalMode(false);
        setRegistroMode(false);
        setLoginRouteMode(false);
        setAdminMasterRouteMode(false);
        setActiveTenantSlug('default');
        setTenantLookupDone(true);
        setTenantNotFound(false);
      } else if (nextRoute.mode === 'portal') {
        setJriCommandMode(false);
        setPortalMode(true);
        setRegistroMode(false);
        setMonitorMode(false);
        setSplashDisplay(null);
        setLoginRouteMode(false);
        setAdminMasterRouteMode(false);
        setActiveTenantSlug(nextRoute.gymSlug || 'default');
        setPortalSession((prev) => loadPortalSession() || prev);
      } else if (nextRoute.mode === 'registro') {
        setJriCommandMode(false);
        setPortalMode(false);
        setRegistroMode(true);
        setMonitorMode(false);
        setSplashDisplay(null);
        setLoginRouteMode(false);
        setAdminMasterRouteMode(false);
        setActiveTenantSlug(nextRoute.gymSlug || 'default');
      } else {
        setJriCommandMode(false);
        setPortalMode(false);
        setRegistroMode(false);
        setLoginRouteMode(Boolean(nextRoute.loginOnly));
        setAdminMasterRouteMode(false);
        setActiveTenantSlug(nextRoute.gymSlug || 'default');
      }
    };
    enforceRoutes();
    window.addEventListener('popstate', enforceRoutes);
    return () => window.removeEventListener('popstate', enforceRoutes);
  }, []);

  // Dynamic Safari / PWA manifest injection so "Agregar a pantalla de inicio" always opens /mi-gym or /gym/:slug/mi-gym,
  // while Super Admin (/super-admin) strictly preserves manifest-superadmin.json & icon-superadmin.png
  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return undefined;
    const manifestLink = document.querySelector('link[rel="manifest"]');
    const iconLinks = Array.from(document.querySelectorAll('link[rel="icon"]'));
    const appleTouchLink = document.querySelector('link[rel="apple-touch-icon"]');
    const appleTitle = document.querySelector('meta[name="apple-mobile-web-app-title"]');
    const isSuperAdminRoute =
      Boolean(jriCommandMode) ||
      /^\/super-admin(?:\/|$)/i.test(String(window.location.pathname || ''));

    if (isSuperAdminRoute) {
      if (appleTitle) appleTitle.setAttribute('content', 'XO Admin');
      if (manifestLink) manifestLink.setAttribute('href', '/manifest-superadmin.json');
      iconLinks.forEach((lnk) => lnk.setAttribute('href', '/icon-superadmin.png'));
      if (appleTouchLink) appleTouchLink.setAttribute('href', '/icon-superadmin.png');
      return undefined;
    }

    const slug = String(activeTenantSlug || 'default').trim().toLowerCase();
    const gymName = String(gymState.gymConfig?.nombreGym || 'J$O').trim() || 'J$O';

    if (appleTitle) {
      appleTitle.setAttribute('content', gymName.slice(0, 24));
    }
    iconLinks.forEach((lnk) => {
      const sizes = String(lnk.getAttribute('sizes') || '');
      lnk.setAttribute('href', sizes.includes('192') ? '/icon-app-192.png?v=2' : '/favicon-32.png?v=2');
    });
    if (appleTouchLink) {
      appleTouchLink.setAttribute('href', '/apple-touch-icon.png?v=2');
    }
    if (!manifestLink) return undefined;

    if (portalMode && slug && slug !== 'default') {
      const targetStartUrl = `/gym/${slug}/mi-gym`;
      const dynamicManifest = {
        name: `${gymName} · Portal Móvil de Socios`,
        short_name: gymName.slice(0, 12),
        description: 'Portal móvil para socios: racha, rutina personalizada, pase QR y aforo.',
        id: targetStartUrl,
        start_url: targetStartUrl,
        scope: '/',
        display: 'standalone',
        background_color: '#FFFFFF',
        theme_color: '#09090B',
        icons: [
          {
            src: `${window.location.origin}/icon-app-192.png?v=2`,
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: `${window.location.origin}/icon-app-512.png?v=2`,
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: `${window.location.origin}/icon-app-192.png?v=2`,
            sizes: '192x192',
            type: 'image/png',
            purpose: 'maskable',
          },
          {
            src: `${window.location.origin}/icon-app-512.png?v=2`,
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      };
      manifestLink.setAttribute(
        'href',
        `data:application/manifest+json;charset=utf-8,${encodeURIComponent(JSON.stringify(dynamicManifest))}`
      );
    } else {
      manifestLink.setAttribute('href', '/manifest.json?v=2');
    }
    return undefined;
  }, [jriCommandMode, portalMode, activeTenantSlug, gymState.gymConfig?.nombreGym]);

  // Resolución Multi-Tenant y alineación canónica con public.gyms ('default') al arrancar
  useEffect(() => {
    if (jriCommandMode) return undefined;
    const slugClean = String(activeTenantSlug || 'default').trim().toLowerCase() || 'default';
    let active = true;

    const applyResolvedGym = (gymObj) => {
      if (!gymObj || !active) return;
      const rawId = gymObj.id || gymObj.gym_id || slugClean;
      const targetId =
        slugClean === 'default' || rawId === DEFAULT_GYM_ID ? 'default' : resolveCanonicalGymId(rawId);
      commitGymState((prev) => {
        const currentCanonical = resolveCanonicalGymId(prev.gymConfig?.gym_id);
        const switched =
          currentCanonical !== targetId
            ? switchActiveGymWorkspace(prev, targetId).state
            : prev;
        return {
          ...switched,
          gyms: [
            { ...gymObj, id: targetId, gym_id: targetId },
            ...(switched.gyms || []).filter(
              (g) => g.gym_id !== targetId && g.gym_id !== rawId && g.slug !== slugClean
            ),
          ],
          gymConfig: {
            ...switched.gymConfig,
            gym_id: targetId,
            slug: gymObj.slug || slugClean,
            nombreGym: gymObj.nombreGym || switched.gymConfig?.nombreGym || slugClean,
            ...(typeof gymObj.eslogan === 'string' ? { eslogan: gymObj.eslogan } : {}),
            ...(typeof gymObj.logoUrl === 'string' && gymObj.logoUrl ? { logoUrl: gymObj.logoUrl } : {}),
            ...(typeof gymObj.logoMobileUrl === 'string' && gymObj.logoMobileUrl ? { logoMobileUrl: gymObj.logoMobileUrl } : {}),
            ...(gymObj.brandPrimary ? { brandPrimary: gymObj.brandPrimary } : {}),
            ...(gymObj.brandAccent ? { brandAccent: gymObj.brandAccent } : {}),
            ...(gymObj.coloresPorZona ? { coloresPorZona: gymObj.coloresPorZona } : {}),
            ...extractOperationalConfigPatch(gymObj),
            status: gymObj.status || 'active',
            suspended: Boolean(gymObj.suspended),
            expires_at: gymObj.expires_at ?? '',
            vigenciaISO: gymObj.vigenciaISO ?? gymObj.expires_at ?? '',
            ...(gymObj.hardwareConfig ? { hardwareConfig: gymObj.hardwareConfig } : {}),
          },
        };
      });
      if (gymObj.hardwareConfig) {
        saveHardwareConfig(gymObj.hardwareConfig);
      }
      setTenantNotFound(false);
      setTenantLookupDone(true);
    };

    if (slugClean === 'default') {
      setTenantLookupDone(true);
      setTenantNotFound(false);
    }

    const localMatch = (gymStateRef.current?.gyms || []).find(
      (g) =>
        (g.slug || '').toLowerCase() === slugClean ||
        g.gym_id === slugClean ||
        (slugClean === 'default' && (g.id === 'default' || g.gym_id === 'default'))
    );
    if (localMatch) {
      applyResolvedGym(localMatch);
    } else if (slugClean !== 'default') {
      setTenantLookupDone(false);
    }

    if (isSupabaseConfigured() && navigatorOnline) {
      resolveGymBySlugOrIdFromCloud(slugClean).then((res) => {
        if (!active) return;
        if (res?.found && res.gym) {
          applyResolvedGym(res.gym);
        } else if (slugClean !== 'default' && !localMatch) {
          setTenantNotFound(Boolean(res?.ok && !res.found));
          setTenantLookupDone(true);
        }
      });
    } else if (slugClean !== 'default' && !localMatch) {
      setTenantNotFound(true);
      setTenantLookupDone(true);
    }

    return () => {
      active = false;
    };
  }, [activeTenantSlug, jriCommandMode, navigatorOnline, commitGymState]);

  // Real-time connectivity detector + role-gated local hardware bridge + SSE stream
  useEffect(() => {
    let mounted = true;
    const probeHealth = async () => {
      if (canUseHardwareBridge) {
        const bridgeOk = await checkLocalBridgeHealth();
        if (mounted) {
          setLocalBridgeOnline(bridgeOk);
          if (!cloudConfigured) {
            setBackendOnline(bridgeOk);
          }
        }
      } else if (mounted) {
        setLocalBridgeOnline(false);
      }

      if (cloudConfigured) {
        const cloudOk = await checkBackendHealth(true);
        if (mounted) setBackendOnline(cloudOk);
      } else if (!canUseHardwareBridge && mounted) {
        setBackendOnline(false);
      }
    };
    probeHealth();

    const onBrowserOnline = () => {
      setNavigatorOnline(true);
      setCloudReachable(true);
      probeHealth();
      if (typeof runCloudQueueWorkerRef.current === 'function') {
        runCloudQueueWorkerRef.current({ reason: 'online' });
      }
    };
    const onBrowserOffline = () => {
      setNavigatorOnline(false);
    };

    window.addEventListener('online', onBrowserOnline);
    window.addEventListener('offline', onBrowserOffline);
    const pingTimer = setInterval(probeHealth, 12000);

    const applySseCheckin = (evt) => {
      if (!mounted || !evt) return;
      const nextDisplay = evt.checkinDisplay || evt.lastCheckinDisplay;
      if (!nextDisplay && !evt.monitorStatus && !evt.turnstileUsb && !evt.usbReader) return;

      commitGymState((prev) => ({
        ...prev,
        ...(nextDisplay ? { lastCheckinDisplay: nextDisplay } : {}),
        ...(Array.isArray(evt.accessLogs) ? { accessLogs: evt.accessLogs } : {}),
        members: nextDisplay?.allowed && nextDisplay?.member?.id
          ? prev.members.map((m) =>
              m.id === nextDisplay.member.id ? { ...m, enPiso: true } : m
            )
          : prev.members,
        gymConfig: {
          ...prev.gymConfig,
          ...(evt.turnstileUsb ? { turnstileUsb: evt.turnstileUsb } : {}),
          ...(evt.usbReader ? { usbReader: evt.usbReader } : {}),
        },
      }));

      if (
        evt.origen === 'digitalpersona_monitor' &&
        nextDisplay?.allowed &&
        showSplashRef.current
      ) {
        setSplashDisplay(nextDisplay);
      }
    };

    // Connect SSE stream to local hardware bridge ONLY for Admin, Encargado or Recepcionista/Trabajador
    const unsubscribe = canUseHardwareBridge
      ? subscribeAccessStream({
          onSnapshot: (snap) => {
            if (mounted) {
              setLocalBridgeOnline(true);
              setBackendOnline(true);
            }
            applySseCheckin(snap);
          },
          onCheckin: (evt) => {
            if (mounted) {
              setLocalBridgeOnline(true);
              setBackendOnline(true);
            }
            applySseCheckin(evt);
          },
          onPaymentNotice: (evt) => {
            if (!mounted || !evt?.notice) return;
            const notice = evt.notice;
            if ((notice.gym_id || activeGymId) !== activeGymId) return;
            commitGymState((prev) => {
              const exists = (prev.paymentNotices || []).some((n) => n.id === notice.id);
              if (exists) return prev;
              return {
                ...prev,
                paymentNotices: [notice, ...(prev.paymentNotices || [])],
              };
            });
            showToast(`Aviso de pago: ${notice.memberNombre} (${notice.cuandoPaga} ${notice.horaLlegada})`);
          },
          onPaymentNoticeConfirmed: (evt) => {
            if (!mounted || !evt?.notice) return;
            commitGymState((prev) => ({
              ...prev,
              paymentNotices: (prev.paymentNotices || []).map((n) =>
                n.id === evt.notice.id ? evt.notice : n
              ),
              ...(evt.member?.id
                ? {
                    members: prev.members.map((m) =>
                      m.id === evt.member.id ? { ...m, ...evt.member } : m
                    ),
                  }
                : {}),
            }));
          },
          onFrequencyRequestCreated: (evt) => {
            if (!mounted || !evt?.request) return;
            const freqReq = evt.request;
            if ((freqReq.gym_id || activeGymId) !== activeGymId) return;
            commitGymState((prev) => {
              const exists = (prev.frequencyRequests || []).some((r) => r.id === freqReq.id);
              if (exists) return prev;
              return {
                ...prev,
                frequencyRequests: [freqReq, ...(prev.frequencyRequests || [])],
              };
            });
            showToast(
              `Solicitud Coach: ${freqReq.memberNombre} pidió ${freqReq.muscle} F${freqReq.frequency}`
            );
          },
          onFrequencyRequestResolved: (evt) => {
            if (!mounted || !evt?.request) return;
            commitGymState((prev) => ({
              ...prev,
              frequencyRequests: (prev.frequencyRequests || []).map((r) =>
                r.id === evt.request.id ? evt.request : r
              ),
              ...(evt.member?.id
                ? {
                    members: prev.members.map((m) =>
                      m.id === evt.member.id ? { ...m, ...evt.member } : m
                    ),
                  }
                : {}),
            }));
          },
          onMonitorStatus: (evt) => {
            if (!mounted || !evt?.monitorStatus) return;
            const ms = evt.monitorStatus;
            commitGymState((prev) => ({
              ...prev,
              gymConfig: {
                ...prev.gymConfig,
                usbReader: {
                  ...(prev.gymConfig?.usbReader || {}),
                  puerto: ms.readerName || prev.gymConfig?.usbReader?.puerto || 'DigitalPersona U.are.U 4500',
                  conectado: Boolean(ms.listening),
                  estado: ms.listening ? 'conectado' : ms.error ? 'sin_respuesta' : 'sin_probar',
                  mensaje: ms.listening
                    ? `Escucha continua activa (${ms.readerName || 'U.are.U 4500'})`
                    : ms.error || prev.gymConfig?.usbReader?.mensaje || '',
                },
              },
            }));
          },
        })
      : () => {};

    return () => {
      mounted = false;
      window.removeEventListener('online', onBrowserOnline);
      window.removeEventListener('offline', onBrowserOffline);
      clearInterval(pingTimer);
      unsubscribe();
    };
  }, [activeGymId, canUseHardwareBridge, cloudConfigured]);

  const mergeCloudDataIntoState = useCallback((cloudData) => {
    if (!cloudData?.ok) return;
    const pendingQueue = loadSyncQueue();
    const pendingCreatedMemberIds = new Set();
    const pendingUpdatedMemberIds = new Set();
    for (const op of pendingQueue) {
      if (!op) continue;
      const isCreateMemberOp = op.type === 'CREATE_MEMBER';
      const isMemberOp =
        isCreateMemberOp ||
        op.table === 'members' ||
        ['UPDATE_MEMBER', 'UPDATE_FINGERPRINT', 'RENEW_MEMBER', 'LOG_MEMBER_WEIGHT', 'LOG_EXERCISE'].includes(op.type);
      if (!isMemberOp) continue;
      const candidateId =
        op.payload?.id ||
        op.payload?.memberId ||
        op.payload?.member?.id ||
        op.payload?.memberSnapshot?.id;
      if (candidateId) {
        const cleanCand = String(candidateId);
        if (isCreateMemberOp) pendingCreatedMemberIds.add(cleanCand);
        pendingUpdatedMemberIds.add(cleanCand);
      }
    }

    const hasAuthoritativeCloudMembers =
      Array.isArray(cloudData.members) && !cloudData.membersAuthBlocked;
    if (hasAuthoritativeCloudMembers) {
      cloudMembersAuthoritativeRef.current = true;
    }

    commitGymState((prev) => {
      const nextMembers = hasAuthoritativeCloudMembers
        ? (() => {
            const merged = new Map(cloudData.members.map((m) => [m.id, m]));
            for (const lm of prev.members || []) {
              if (!lm?.id) continue;
              const lmId = String(lm.id);
              const cm = merged.get(lm.id);
              // Soft-delete safe: solo conservar socios locales ausentes en Supabase si son CREATE_MEMBER pendientes de subir
              if (!cm && pendingCreatedMemberIds.has(lmId)) {
                merged.set(lm.id, lm);
              } else if (cm && pendingUpdatedMemberIds.has(lmId) && lm.updated_at && (!cm.updated_at || lm.updated_at > cm.updated_at)) {
                merged.set(lm.id, lm);
              }
            }
            return Array.from(merged.values());
          })()
        : prev.members;
      if (hasAuthoritativeCloudMembers) {
        const nextFps = Array.isArray(cloudData.memberFingerprints)
          ? cloudData.memberFingerprints
          : prev.memberFingerprints || [];
        mirrorMembersAndFingerprintsToIndexedDB(activeGymId, nextMembers, nextFps).catch(() => {});
      }
      const nextLogs =
        Array.isArray(cloudData.accessLogs) && cloudData.accessLogs.length > 0
          ? (() => {
              const logMap = new Map(cloudData.accessLogs.map((l) => [l.id, l]));
              for (const ll of prev.accessLogs || []) {
                if (ll?.id && !logMap.has(ll.id)) {
                  logMap.set(ll.id, ll);
                }
              }
              return Array.from(logMap.values()).slice(0, 250);
            })()
          : prev.accessLogs;
      const cloudGym = cloudData.gymRecord;
      if (cloudGym?.hardwareConfig) {
        saveHardwareConfig(cloudGym.hardwareConfig);
      }
      const canonicalActiveGymId = resolveCanonicalGymId(activeGymId);
      const prevUsersRaw = Array.isArray(prev.users) ? prev.users : [];
      const prevUsersDeduped = dedupeStaffUsers(prevUsersRaw, { stripLegacyDemos: true });
      const cloudCoachesRaw = Array.isArray(cloudData.coaches) ? cloudData.coaches : [];
      const branchStaffCoaches = cloudCoachesRaw.filter((c) => {
        if (!c || c.active === false) return false;
        const roleType = String(c.role_type || '').trim().toLowerCase();
        if (roleType !== 'admin' && roleType !== 'receptionist') return false;
        const cGym = resolveCanonicalGymId(c.gym_id || canonicalActiveGymId);
        return cGym === canonicalActiveGymId;
      });
      const mappedCloudStaffUsers =
        branchStaffCoaches.length > 0
          ? dedupeStaffUsers(
              branchStaffCoaches.map((c) => {
                const isAdminRole = String(c.role_type || '').trim().toLowerCase() === 'admin';
                const rol = isAdminRole ? 'Admin' : 'Recepcionista';
                const rawPhone = String(c.phone || c.telefono || '').trim();
                const clean10Phone = normalizarTelefono(rawPhone);
                const cNameKey = normalizeStaffNameKey(c.name || c.nombre || '');
                const matchedPrev =
                  prevUsersRaw.find((u) => String(u?.id || '') === String(c.id || '')) ||
                  (clean10Phone.length >= 10
                    ? prevUsersRaw.find((u) => normalizarTelefono(u?.telefono || '') === clean10Phone)
                    : null) ||
                  prevUsersRaw.find(
                    (u) =>
                      normalizeStaffNameKey(u?.nombre || '') === cNameKey &&
                      (isAdminRole ? u?.rol === 'Admin' : u?.rol !== 'Admin')
                  ) ||
                  null;
                return {
                  id: String(c.id),
                  gym_id: c.gym_id || activeGymId || 'default',
                  nombre: String(c.name || c.nombre || (isAdminRole ? 'Admin' : 'Recepción')).trim(),
                  rol,
                  telefono: clean10Phone.length >= 10 ? clean10Phone : rawPhone,
                  pin: String(c.pin || matchedPrev?.pin || '').trim(),
                  activo: c.active !== false,
                  permisos: isAdminRole
                    ? {
                        editarRutinasCoach: true,
                        atiendeRecepcion: true,
                        supervisarTurnos: true,
                        eliminarHistorial: true,
                      }
                    : {
                        editarRutinasCoach: false,
                        atiendeRecepcion: true,
                        supervisarTurnos: false,
                        eliminarHistorial: false,
                      },
                };
              }),
              { stripLegacyDemos: true }
            )
          : [];
      const nextUsersList =
        mappedCloudStaffUsers.length > 0 ? mappedCloudStaffUsers : prevUsersDeduped;
      const prevActiveObj = prevUsersRaw.find(
        (u) => String(u?.id || '') === String(prev.activeUserId || '')
      );
      let nextActiveUserId = prev.activeUserId || '';
      if (nextUsersList.length > 0) {
        const activeStillValid = nextUsersList.some(
          (u) => String(u?.id || '') === String(nextActiveUserId)
        );
        if (!activeStillValid) {
          const prevPhone = normalizarTelefono(prevActiveObj?.telefono || '');
          const prevNameKey = normalizeStaffNameKey(prevActiveObj?.nombre || '');
          const prevRol = String(prevActiveObj?.rol || '').toLowerCase();
          const equivalentUser =
            (prevPhone.length >= 10
              ? nextUsersList.find((u) => normalizarTelefono(u.telefono || '') === prevPhone)
              : null) ||
            (prevNameKey
              ? nextUsersList.find((u) => normalizeStaffNameKey(u.nombre || '') === prevNameKey)
              : null) ||
            (prevRol
              ? nextUsersList.find((u) => String(u.rol || '').toLowerCase() === prevRol)
              : null) ||
            nextUsersList[0];
          nextActiveUserId = equivalentUser?.id || '';
        }
      }
      return {
        ...prev,
        users: nextUsersList,
        activeUserId: nextActiveUserId,
        members: nextMembers,
        ...(cloudGym
          ? {
              gyms: [
                cloudGym,
                ...(prev.gyms || []).filter((g) => g.gym_id !== cloudGym.gym_id),
              ],
            }
          : {}),
        ...(cloudData.gymConfig || cloudGym || cloudData.branding
          ? {
              gymConfig: {
                ...prev.gymConfig,
                ...(cloudData.gymConfig || {}),
                ...extractOperationalConfigPatch(cloudData.gymConfig),
                ...(cloudGym
                  ? {
                      slug: cloudGym.slug || prev.gymConfig?.slug,
                      nombreGym: cloudGym.nombreGym || prev.gymConfig?.nombreGym,
                      ...(typeof cloudGym.eslogan === 'string' ? { eslogan: cloudGym.eslogan } : {}),
                      ...(typeof cloudGym.logoUrl === 'string' && cloudGym.logoUrl ? { logoUrl: cloudGym.logoUrl } : {}),
                      ...(typeof cloudGym.logoMobileUrl === 'string' && cloudGym.logoMobileUrl ? { logoMobileUrl: cloudGym.logoMobileUrl } : {}),
                      ...(cloudGym.brandPrimary ? { brandPrimary: cloudGym.brandPrimary } : {}),
                      ...(cloudGym.brandAccent ? { brandAccent: cloudGym.brandAccent } : {}),
                      ...(cloudGym.coloresPorZona ? { coloresPorZona: cloudGym.coloresPorZona } : {}),
                      ...extractOperationalConfigPatch(cloudGym),
                      ...(typeof cloudGym.owner_phone === 'string'
                        ? { owner_phone: cloudGym.owner_phone }
                        : {}),
                      ...(typeof cloudGym.receptionWhatsapp === 'string'
                        ? { receptionWhatsapp: cloudGym.receptionWhatsapp }
                        : {}),
                      status: cloudGym.status || 'active',
                      suspended: Boolean(cloudGym.suspended),
                      expires_at: cloudGym.expires_at ?? '',
                      vigenciaISO: cloudGym.vigenciaISO ?? cloudGym.expires_at ?? '',
                      ...(cloudGym.hardwareConfig ? { hardwareConfig: cloudGym.hardwareConfig } : {}),
                    }
                  : {}),
                ...(cloudData.branding
                  ? {
                      nombreGym: cloudData.branding.gym_name || prev.gymConfig?.nombreGym,
                      eslogan: cloudData.branding.tagline ?? prev.gymConfig?.eslogan,
                      logoUrl: cloudData.branding.logo_url ?? prev.gymConfig?.logoUrl ?? '',
                      logoMobileUrl: cloudData.branding.logo_mobile_url ?? prev.gymConfig?.logoMobileUrl ?? '',
                      brandPrimary: cloudData.branding.primary_color || prev.gymConfig?.brandPrimary,
                      brandAccent: cloudData.branding.accent_color || prev.gymConfig?.brandAccent,
                      bgColor: cloudData.branding.bg_color || prev.gymConfig?.bgColor,
                    }
                  : {}),
              },
            }
          : {}),
        ...(Array.isArray(cloudData.machines)
          ? { machines: cloudData.machines }
          : {}),
        ...(Array.isArray(cloudData.memberRoutines)
          ? { memberRoutines: cloudData.memberRoutines }
          : {}),
        ...(Array.isArray(cloudData.coachRequests) && cloudData.coachRequests.length > 0
          ? {
              frequencyRequests: (() => {
                const byId = new Map(cloudData.coachRequests.map((r) => [r.id, r]));
                for (const lr of prev.frequencyRequests || []) {
                  if (lr?.id && !byId.has(lr.id)) byId.set(lr.id, lr);
                }
                return Array.from(byId.values());
              })(),
            }
          : {}),
        ...(Array.isArray(cloudData.coaches) && cloudData.coaches.length > 0
          ? { coaches: cloudData.coaches }
          : {}),
        ...(Array.isArray(cloudData.memberFingerprints)
          ? { memberFingerprints: cloudData.memberFingerprints }
          : {}),
        ...(Array.isArray(cloudData.streakRoulettes)
          ? { streakRoulettes: cloudData.streakRoulettes }
          : {}),
        ...(Array.isArray(cloudData.gymExpenses)
          ? { gymExpenses: cloudData.gymExpenses }
          : {}),
        ...(Array.isArray(cloudData.gymExercises)
          ? { gymExercises: cloudData.gymExercises }
          : {}),
        ...(cloudData.productsSyncedFromCloud
          ? {
              products: (() => {
                const cloudList = Array.isArray(cloudData.products) ? cloudData.products : [];
                const byId = new Map(cloudList.map((p) => [String(p.id), p]));
                const pendingProdIds = new Set(
                  loadSyncQueue()
                    .filter(
                      (op) =>
                        op &&
                        (op.table === 'gym_products' ||
                          op.table === 'products' ||
                          ['CREATE_PRODUCT', 'UPDATE_PRODUCT', 'SAVE_PRODUCT'].includes(op.type))
                    )
                    .map((op) => String(op.payload?.id || op.payload?.productId || '').trim())
                    .filter((pid) => isValidUuid(pid))
                );
                for (const lp of prev.products || []) {
                  const lpId = String(lp?.id || '').trim();
                  if (lpId && isValidUuid(lpId) && pendingProdIds.has(lpId) && !byId.has(lpId)) {
                    byId.set(lpId, lp);
                  }
                }
                return Array.from(byId.values());
              })(),
            }
          : Array.isArray(cloudData.products) && cloudData.products.length > 0
          ? {
              products: (() => {
                const byId = new Map(cloudData.products.map((p) => [String(p.id), p]));
                for (const lp of prev.products || []) {
                  if (lp?.id && !byId.has(String(lp.id))) {
                    byId.set(String(lp.id), lp);
                  }
                }
                return Array.from(byId.values());
              })(),
            }
          : {}),
        ...(Array.isArray(cloudData.shiftHistory) && cloudData.shiftHistory.length > 0
          ? {
              shiftHistory: (() => {
                const byKey = new Map();
                for (const c of cloudData.shiftHistory) {
                  if (!c) continue;
                  const k = String(c.cloudShiftId || c.id || '');
                  if (k) byKey.set(k, c);
                }
                for (const lc of prev.shiftHistory || []) {
                  if (!lc) continue;
                  const k = String(lc.cloudShiftId || lc.id || '');
                  if (k && !byKey.has(k)) {
                    byKey.set(k, lc);
                  }
                }
                return Array.from(byKey.values()).sort((a, b) =>
                  String(b.fechaISO || b.fecha || '').localeCompare(String(a.fechaISO || a.fecha || ''))
                );
              })(),
            }
          : {}),
        ...(cloudData.openCashShift?.id && prev.cashShiftSession?.isOpen !== false
          ? {
              cashShiftSession: {
                ...(prev.cashShiftSession || {}),
                cloudShiftId: prev.cashShiftSession?.cloudShiftId || String(cloudData.openCashShift.id),
              },
            }
          : {}),
        accessLogs: nextLogs,
      };
    });
  }, [commitGymState]);

  const runCloudQueueWorker = useCallback(async ({ reason = 'interval' } = {}) => {
    if (isFlushingCloudRef.current) return null;
    if (connectivityMode === 'offline') return null;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
    if (!isSupabaseConfigured()) return null;

    const currentQueue = loadSyncQueue();
    if (currentQueue.length === 0) {
      if (reason === 'online') {
        const refreshed = await pullGymDataFromCloud(activeGymId, { slug: activeTenantSlug });
        if (refreshed?.ok) {
          mergeCloudDataIntoState(refreshed);
          setCloudSyncBanner(
            refreshed.membersAuthBlocked
              ? {
                  ok: false,
                  code: 'STAFF_AUTH_REQUIRED',
                  message: refreshed.message,
                }
              : { ok: true, message: refreshed.message }
          );
        } else if (refreshed && !refreshed.isNetworkError) {
          setCloudSyncBanner({
            ok: false,
            code: refreshed.errorCode || 'SUPABASE',
            message: refreshed.message || 'Error consultando Supabase.',
          });
        }
      }
      return null;
    }

    isFlushingCloudRef.current = true;
    setIsSyncing(true);
    try {
      const res = await flushOfflineQueueToSupabase({
        gymId: activeGymId,
        gymState: gymStateRef.current,
      });
      setPendingSyncCount(res.remaining);
      setCloudReachable(!res.isNetworkError);
      if (res.errorCode && !res.isNetworkError) {
        setCloudSyncBanner({
          ok: false,
          code: res.errorCode,
          message: res.message,
        });
      } else if (res.isNetworkError) {
        setCloudSyncBanner({
          ok: false,
          isNetwork: true,
          code: 'RED',
          message: 'Sin conexión con la nube, reintentando...',
        });
      } else if (res.ok && res.count !== undefined) {
        setCloudSyncBanner({
          ok: true,
          message: `✅ Sincronizado en la nube: ${res.count} socios`,
        });
      } else if (res.ok && res.remaining === 0 && res.synced > 0) {
        setCloudSyncBanner({
          ok: true,
          message: '✅ Conexión restablecida · Datos sincronizados con la nube',
        });
      }
      if (res.ok && res.synced > 0) {
        showToastRef.current?.(
          res.remaining === 0
            ? res.message
            : `${res.synced} operación(es) offline sincronizada(s) con Supabase.`
        );
      }
      return res;
    } finally {
      isFlushingCloudRef.current = false;
      setIsSyncing(false);
    }
  }, [activeGymId, connectivityMode, mergeCloudDataIntoState]);
  runCloudQueueWorkerRef.current = runCloudQueueWorker;

  // Paso 1 estricto al arrancar: verificar reset_epoch en public.gyms.hardware_config ANTES de vaciar syncQueue o hidratar IndexedDB
  useEffect(() => {
    if (portalMode || registroMode || jriCommandMode || !tenantLookupDone || tenantNotFound) {
      return undefined;
    }
    if (isOfflineEffective || !isSupabaseConfigured() || !navigatorOnline) {
      setBootEpochChecked(true);
      return undefined;
    }
    let active = true;
    fetchGymResetEpochFromCloud(activeGymId)
      .then(async (res) => {
        if (!active) return;
        const remoteEpoch = Number(res?.resetEpoch) || 0;
        const localEpoch = getLocalResetEpoch(activeGymId);
        if (remoteEpoch > localEpoch) {
          clearSyncQueue();
          await clearAllLocalBrowserCache(activeGymId, { preserveResetEpoch: true });
          setLocalResetEpoch(activeGymId, remoteEpoch);
          setPendingSyncCount(0);
          commitGymState((prev) => {
            const freshZero = resetSystemToZero({
              ...prev,
              gymConfig: { ...(prev?.gymConfig || {}), gym_id: activeGymId },
            });
            return {
              ...freshZero,
              gymConfig: { ...(freshZero.gymConfig || {}), gym_id: activeGymId },
            };
          });
          setCloudSyncBanner({
            ok: true,
            message: '🔄 Base reiniciada en la nube: caché local y cola anterior purgadas.',
          });
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setBootEpochChecked(true);
      });
    return () => {
      active = false;
    };
  }, [portalMode, registroMode, jriCommandMode, tenantLookupDone, tenantNotFound, activeGymId, isOfflineEffective, navigatorOnline, commitGymState]);

  // Flush queued items immediately when online (solo DESPUÉS de validar reset_epoch)
  useEffect(() => {
    if (
      !bootEpochChecked ||
      connectivityMode === 'offline' ||
      !navigatorOnline ||
      !isSupabaseConfigured() ||
      pendingSyncCount === 0
    ) {
      return undefined;
    }
    runCloudQueueWorker({ reason: 'mount_or_online' });
    const timer = setInterval(() => {
      runCloudQueueWorker({ reason: 'interval_15s' });
    }, 15000);
    return () => clearInterval(timer);
  }, [bootEpochChecked, connectivityMode, navigatorOnline, pendingSyncCount, runCloudQueueWorker]);

  // Real-time cloud pull on boot + Supabase Realtime subscription (PC recepción/admin; /mi-gym usa su propio canal 100% cloud)
  const staffAuthTokenKey = String(staffSession?.token || '');
  useEffect(() => {
    if (
      !bootEpochChecked ||
      portalMode ||
      registroMode ||
      jriCommandMode ||
      (!isStaffAuthenticated && !coachMode && !monitorMode) ||
      isOfflineEffective ||
      !isSupabaseConfigured() ||
      !tenantLookupDone ||
      tenantNotFound
    ) {
      return undefined;
    }
    let active = true;
    pullGymDataFromCloud(activeGymId, { slug: activeTenantSlug }).then((cloudData) => {
      if (!active || !cloudData) return;
      if (!cloudData.ok) {
        if (cloudData.isNetworkError) {
          setCloudReachable(false);
        } else {
          setCloudSyncBanner({
            ok: false,
            code: cloudData.errorCode || 'SUPABASE',
            message: cloudData.message || 'Error al descargar datos de Supabase.',
          });
        }
        return;
      }
      setCloudReachable(true);
      mergeCloudDataIntoState(cloudData);
      if (cloudData.membersAuthBlocked && (gymStateRef.current?.members || []).length === 0) {
        loadMembersAndFingerprintsFromIndexedDB(activeGymId)
          .then((idbCached) => {
            if (!active) return;
            const cachedList = Array.isArray(idbCached?.members) ? idbCached.members : [];
            if (cachedList.length > 0) {
              commitGymState((prev) =>
                (prev.members || []).length === 0 ? { ...prev, members: cachedList } : prev
              );
            } else {
              setCloudSyncBanner({
                ok: false,
                code: 'STAFF_AUTH_REQUIRED',
                message:
                  cloudData.message ||
                  'Sesión local sin permiso nube (0 socios visibles por RLS). Inicia sesión con Correo o perfil en la nube.',
              });
            }
          })
          .catch(() => {});
      }
      Promise.all([
        fetchGymSchedulesFromCloud(activeGymId),
        fetchMembershipPlansFromCloud(activeGymId),
      ]).then(([schedRes, plansRes]) => {
        if (!active) return;
        commitGymState((prev) => {
          const nextSchedules =
            schedRes?.ok && Array.isArray(schedRes.schedules) && schedRes.schedules.length > 0
              ? schedRes.schedules
              : prev.gymConfig?.schedules;
          const firstOpen = Array.isArray(nextSchedules)
            ? nextSchedules.find((d) => d.is_open) || nextSchedules[0]
            : null;
          const nextPlans =
            plansRes?.ok && Array.isArray(plansRes.plans) && plansRes.plans.length > 0
              ? plansRes.plans
              : prev.gymConfig?.membershipPlans;
          return {
            ...prev,
            gymConfig: {
              ...prev.gymConfig,
              ...(nextSchedules
                ? {
                    schedules: nextSchedules,
                    diasApertura: schedulesToDiasApertura(nextSchedules),
                    horarioOperacion: {
                      apertura: firstOpen?.open_time || prev.gymConfig?.horarioOperacion?.apertura || '06:00',
                      cierre: firstOpen?.close_time || prev.gymConfig?.horarioOperacion?.cierre || '22:00',
                    },
                  }
                : {}),
              ...(nextPlans
                ? {
                    membershipPlans: nextPlans,
                    preciosPlanes: {
                      ...(prev.gymConfig?.preciosPlanes || {}),
                      ...buildPricesMapFromPlans(nextPlans),
                    },
                  }
                : {}),
            },
          };
        });
      });
      if (cloudData.membersAuthBlocked) {
        if ((gymStateRef.current?.members || []).length > 0) {
          setCloudSyncBanner({
            ok: true,
            message: `Modo PIN local activo (${(gymStateRef.current?.members || []).length} socios en caché local).`,
          });
        }
      } else {
        verifyCloudMembersCount(activeGymId).then((cntRes) => {
          if (!active) return;
          if (cntRes.ok) {
            setCloudSyncBanner({ ok: true, message: cntRes.message });
          } else if (!cntRes.isNetworkError) {
            setCloudSyncBanner({
              ok: false,
              code: cntRes.errorCode || 'SUPABASE',
              message: cntRes.message,
            });
          }
        });
      }
    });
    const unsubRealtime = subscribeRealtimeGym(activeGymId, (remoteSnapshot) => {
      if (!remoteSnapshot || typeof remoteSnapshot !== 'object') return;
      if (remoteSnapshot.__tableChange) {
        const { table, newRow } = remoteSnapshot;
        if (table === 'members' && remoteSnapshot.eventType === 'DELETE') {
          const deletedId = String(remoteSnapshot.oldRow?.id || newRow?.id || '').trim();
          if (deletedId) {
            commitGymState((prev) => ({
              ...prev,
              members: (prev.members || []).filter((m) => String(m.id) !== deletedId),
              memberFingerprints: (prev.memberFingerprints || []).filter(
                (fp) => String(fp.member_id || '') !== deletedId
              ),
            }));
            removeMemberFromIndexedDB(activeGymId, deletedId);
          }
        } else if (table === 'members' && newRow?.id) {
          const targetId = String(newRow.id).trim();
          if (newRow.deleted_at) {
            commitGymState((prev) => ({
              ...prev,
              members: (prev.members || []).filter((m) => String(m.id) !== targetId),
              memberFingerprints: (prev.memberFingerprints || []).filter(
                (fp) => String(fp.member_id || '') !== targetId
              ),
            }));
            removeMemberFromIndexedDB(activeGymId, targetId);
          } else {
            const hydrated = hydrateMemberFromSupabaseRow(newRow);
            const hydratedId = String(hydrated.id);
            commitGymState((prev) => {
              const prevList = Array.isArray(prev.members) ? prev.members : [];
              const existingMatch = prevList.find((m) => String(m.id) === hydratedId);
              const nextItem = existingMatch
                ? {
                    ...hydrated,
                    ...(Array.isArray(existingMatch.memberFingerprints)
                      ? { memberFingerprints: existingMatch.memberFingerprints }
                      : {}),
                  }
                : hydrated;
              const seenIds = new Set();
              const nextMembers = [];
              if (existingMatch) {
                for (const m of prevList) {
                  if (!m?.id) continue;
                  const mId = String(m.id);
                  if (seenIds.has(mId)) continue;
                  seenIds.add(mId);
                  nextMembers.push(mId === hydratedId ? nextItem : m);
                }
              } else {
                seenIds.add(hydratedId);
                nextMembers.push(nextItem);
                for (const m of prevList) {
                  if (!m?.id) continue;
                  const mId = String(m.id);
                  if (seenIds.has(mId)) continue;
                  seenIds.add(mId);
                  nextMembers.push(m);
                }
              }
              mirrorMembersAndFingerprintsToIndexedDB(
                activeGymId,
                nextMembers,
                Array.isArray(prev.memberFingerprints) ? prev.memberFingerprints : []
              ).catch(() => {});
              return { ...prev, members: nextMembers };
            });
          }
        } else if (table === 'member_fingerprints' && (newRow?.id || remoteSnapshot.oldRow?.id)) {
          const targetFpRow = newRow || remoteSnapshot.oldRow;
          const isDelete = remoteSnapshot.eventType === 'DELETE';
          commitGymState((prev) => {
            const prevFps = Array.isArray(prev.memberFingerprints) ? prev.memberFingerprints : [];
            const nextFps = isDelete
              ? prevFps.filter((fp) => fp.id !== targetFpRow.id)
              : [
                  targetFpRow,
                  ...prevFps.filter((fp) => fp.id !== targetFpRow.id),
                ];
            const targetMid = String(targetFpRow.member_id || '').trim();
            const nextMembers = targetMid
              ? (prev.members || []).map((m) => {
                  if (String(m.id) !== targetMid) return m;
                  const prevM = Array.isArray(m.memberFingerprints) ? m.memberFingerprints : [];
                  const nextM = isDelete
                    ? prevM.filter((fp) => fp.id !== targetFpRow.id)
                    : [targetFpRow, ...prevM.filter((fp) => fp.id !== targetFpRow.id)];
                  return { ...m, memberFingerprints: nextM };
                })
              : prev.members;
            return {
              ...prev,
              memberFingerprints: nextFps,
              members: nextMembers,
            };
          });
        } else if (table === 'checkins' && newRow?.id) {
          const createdParts =
            typeof newRow.created_at === 'string' && newRow.created_at
              ? getMexicoDateTimeParts(newRow.created_at)
              : { fecha: '', hora: '' };
          const logItem = {
            id: newRow.id,
            gym_id: newRow.gym_id || activeGymId,
            memberId: newRow.member_id || '',
            nombre: newRow.member_name || '',
            tipo: 'entrada',
            metodo: newRow.method || 'Huella',
            permitido: true,
            motivo: 'Acceso concedido',
            fecha: createdParts.fecha,
            hora: createdParts.hora,
          };
          commitGymState((prev) => ({
            ...prev,
            accessLogs: [
              logItem,
              ...(prev.accessLogs || []).filter((l) => l.id !== logItem.id),
            ].slice(0, 250),
          }));
        } else if (table === 'streak_roulettes' && (newRow?.id || remoteSnapshot.oldRow?.id)) {
          const targetRow = newRow || remoteSnapshot.oldRow;
          const isDel = remoteSnapshot.eventType === 'DELETE';
          commitGymState((prev) => {
            const prevList = Array.isArray(prev.streakRoulettes) ? prev.streakRoulettes : [];
            const nextList = isDel
              ? prevList.filter((r) => r.id !== targetRow.id)
              : [...prevList.filter((r) => r.id !== targetRow.id), targetRow];
            return { ...prev, streakRoulettes: nextList };
          });
        } else if (table === 'member_routines' && (newRow || remoteSnapshot.oldRow)) {
          const evtType = String(remoteSnapshot.eventType || '').toUpperCase();
          const targetRoutineRow = newRow || remoteSnapshot.oldRow;
          const targetGymId = resolveCanonicalGymId(targetRoutineRow?.gym_id || activeGymId);
          const currentCanonicalGym = resolveCanonicalGymId(activeGymId);
          if (targetGymId !== currentCanonicalGym && !targetRoutineRow?.is_general) {
            return;
          }
          if (evtType === 'DELETE' || newRow?.deleted_at) {
            const deletedId = String(remoteSnapshot.oldRow?.id || newRow?.id || '').trim();
            if (deletedId) {
              commitGymState((prev) => ({
                ...prev,
                memberRoutines: (Array.isArray(prev.memberRoutines) ? prev.memberRoutines : []).filter(
                  (r) => String(r?.id || '') !== deletedId
                ),
              }));
            }
          } else if (newRow) {
            const hydratedRoutine = hydrateMemberRoutineRow(newRow);
            commitGymState((prev) => {
              const prevList = Array.isArray(prev.memberRoutines) ? prev.memberRoutines : [];
              const nextId = String(hydratedRoutine?.id || '').trim();
              const filtered = prevList.filter((r) => {
                if (!r) return false;
                if (nextId && r.id) return String(r.id) !== nextId;
                if (hydratedRoutine.is_general) return true;
                return (
                  r.is_general || String(r.member_id || '') !== String(hydratedRoutine.member_id || '')
                );
              });
              return {
                ...prev,
                memberRoutines: [hydratedRoutine, ...filtered],
              };
            });
          }
        } else if (table === 'gym_exercises' && (newRow || remoteSnapshot.oldRow)) {
          const evtType = String(remoteSnapshot.eventType || '').toUpperCase();
          if (evtType === 'DELETE' || newRow?.is_active === false) {
            const deletedId = String(remoteSnapshot.oldRow?.id || newRow?.id || '').trim();
            if (deletedId) {
              commitGymState((prev) => ({
                ...prev,
                gymExercises: (Array.isArray(prev.gymExercises) ? prev.gymExercises : []).filter(
                  (ex) => String(ex?.id || '') !== deletedId
                ),
              }));
            }
          } else if (newRow) {
            const hydratedEx = hydrateGymExerciseRow(newRow, 0, newRow.gym_id || activeGymId);
            commitGymState((prev) => {
              const prevList = Array.isArray(prev.gymExercises) ? prev.gymExercises : [];
              const nextId = String(hydratedEx.id || '').trim();
              const filtered = prevList.filter((ex) => String(ex?.id || '') !== nextId);
              return {
                ...prev,
                gymExercises: [hydratedEx, ...filtered],
              };
            });
          }
        } else if (table === 'products' || table === 'gym_products') {
          fetchProductsFromCloud(activeGymId, { readOnly: true }).then((pRes) => {
            if (active && pRes?.ok && Array.isArray(pRes.products)) {
              commitGymState((prev) => ({
                ...prev,
                products: pRes.products,
              }));
            }
          });
        } else if (
          (table === 'announcements' ||
            table === 'gyms' ||
            table === 'coach_requests' ||
            table === 'gym_coaches' ||
            table === 'gym_machines') &&
          newRow
        ) {
          pullGymDataFromCloud(activeGymId, { slug: activeTenantSlug }).then((fresh) => {
            if (active && fresh?.ok) mergeCloudDataIntoState(fresh);
          });
        }
      }
    });
    return () => {
      active = false;
      unsubRealtime();
    };
  }, [
    bootEpochChecked,
    portalMode,
    registroMode,
    activeGymId,
    activeTenantSlug,
    jriCommandMode,
    coachMode,
    monitorMode,
    isStaffAuthenticated,
    staffSession?.userId,
    staffAuthTokenKey,
    cloudAuthSyncNonce,
    tenantLookupDone,
    tenantNotFound,
    isOfflineEffective,
    commitGymState,
    mergeCloudDataIntoState,
  ]);

  // Carga inicial + suscripción Realtime de pre-registros de socios (member_preregistrations) en /admin
  useEffect(() => {
    if (
      !bootEpochChecked ||
      portalMode ||
      registroMode ||
      coachMode ||
      jriCommandMode ||
      isOfflineEffective ||
      !isSupabaseConfigured() ||
      !tenantLookupDone ||
      tenantNotFound
    ) {
      return undefined;
    }
    let active = true;
    const loadPending = () => {
      fetchPendingPreregistrationsFromCloud(activeGymId).then((res) => {
        if (active && res?.ok && Array.isArray(res.preregistrations)) {
          setPendingPreregistrations(res.preregistrations);
        }
      });
      fetchGymFeedbackFromCloud(activeGymId).then((res) => {
        if (active && res?.ok && Array.isArray(res.items)) {
          setPendingFeedbackItems(
            res.items.filter(
              (item) => item && (!item.status || String(item.status).toLowerCase() === 'pendiente')
            )
          );
        }
      });
    };
    loadPending();
    const unsubPrereg = subscribeRealtimePreregistrations(activeGymId, () => {
      loadPending();
    });
    const feedbackPoll = setInterval(loadPending, 30000);
    return () => {
      active = false;
      unsubPrereg();
      clearInterval(feedbackPoll);
    };
  }, [bootEpochChecked, portalMode, registroMode, coachMode, jriCommandMode, isOfflineEffective, tenantLookupDone, tenantNotFound, activeGymId]);

  // Listen to enrollment-active event so verification pauses cleanly during 4-touch enrollment
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onEnrollEvt = (evt) => {
      setEnrollmentPaused(Boolean(evt?.detail?.active));
    };
    window.addEventListener('jso:enrollment-active', onEnrollEvt);
    return () => window.removeEventListener('jso:enrollment-active', onEnrollEvt);
  }, []);

  // Poll local hardware bridge status (or subscribe to native WebView2 HARDWARE_STATUS heartbeat)
  useEffect(() => {
    if (!canUseHardwareBridge || monitorMode || portalMode || registroMode || coachMode || jriCommandMode) {
      setBridgeStatus(null);
      setNativeHardwareStatus(null);
      return undefined;
    }
    let mounted = true;
    const applyBridgeSnapshot = (st) => {
      if (!mounted || !st || typeof st !== 'object') return;
      const isNative = Boolean(st.nativeApp || isNativeWebView2());
      const lectorOn = Boolean(
        st?.fingerprintConnected ??
          (st?.hardware?.lector === true || st?.hardware?.lector?.connected) ??
          isNative
      );
      const turnstileOn = Boolean(
        st?.turnstileConnected ??
          st?.hardware?.torniquete?.connected ??
          (Array.isArray(st?.comPorts) && st.comPorts.length > 0)
      );
      const scannerOn = Boolean(st?.scannerConnected ?? st?.hardware?.escaner?.connected);
      const printerOn = Boolean(
        st?.printerConnected ??
          st?.hardware?.impresora?.connected ??
          (Array.isArray(st?.physicalPrinters) && st.physicalPrinters.length > 0)
      );
      if (isNative) {
        setLocalBridgeOnline(true);
        setNativeHardwareStatus({
          ...st,
          nativeApp: true,
          fingerprintConnected: lectorOn,
          turnstileConnected: turnstileOn,
          scannerConnected: scannerOn,
          printerConnected: printerOn,
        });
        saveHardwareConfig({
          barcode: { connected: scannerOn },
          printer: { usbConnected: printerOn },
        });
      }
      setBridgeStatus({
        ...st,
        ok: Boolean(st.ok ?? true),
        online: Boolean(st.online ?? true),
        nativeApp: isNative,
        fingerprintConnected: lectorOn,
        turnstileConnected: turnstileOn,
        scannerConnected: scannerOn,
        printerConnected: printerOn,
        hardware: {
          ...(st.hardware || {}),
          lector: {
            ...(typeof st.hardware?.lector === 'object' ? st.hardware.lector : {}),
            connected: lectorOn,
            label: st.readerLabel || st.hardware?.lector?.label || 'DigitalPersona U.are.U 4500',
            status: lectorOn ? 'connected' : 'standby',
          },
          torniquete: {
            ...(typeof st.hardware?.torniquete === 'object' ? st.hardware.torniquete : {}),
            connected: turnstileOn,
            port: st.defaultPort || st.hardware?.torniquete?.port || 'COM5',
            status: turnstileOn ? 'connected' : 'disconnected',
          },
          escaner: {
            connected: scannerOn,
            status: scannerOn ? 'connected' : 'disconnected',
          },
          impresora: {
            connected: printerOn,
            status: printerOn ? 'connected' : 'disconnected',
          },
        },
      });
      if ((lectorOn || isNative) && !userOverrodeAutoRef.current) {
        setAutoCheckinEnabled(true);
      }
    };

    getBridgeStatus().then(applyBridgeSnapshot);
    if (isNativeWebView2()) {
      const unsubNativeStatus = fingerprintService.subscribeEvents({
        onStatus: applyBridgeSnapshot,
      });
      return () => {
        mounted = false;
        unsubNativeStatus();
      };
    }
    const pollMs = bridgeStatus?.online && bridgeLectorOnline ? 8000 : 2000;
    const timer = setInterval(() => {
      getBridgeStatus().then(applyBridgeSnapshot);
    }, pollMs);
    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, [canUseHardwareBridge, monitorMode, jriCommandMode, bridgeStatus?.online]);

  const bridgeLectorOnline = Boolean(
    bridgeStatus?.hardware?.lector === true ||
      bridgeStatus?.hardware?.lector?.connected ||
      bridgeStatus?.fingerprintConnected ||
      bridgeStatus?.nativeApp ||
      isNativeWebView2()
  );

  useEffect(() => {
    const unsubFpState = fingerprintService.subscribeState((nextFpState) => {
      setFingerprintState(nextFpState);
      setAutoListeningActive(Boolean(nextFpState?.capturing || nextFpState?.connected));
    });
    return () => {
      unsubFpState();
    };
  }, []);

  // Local-First boot hydration from IndexedDB (`members`, `member_fingerprints`, `sync_queue`) — solo después de verificar reset_epoch
  useEffect(() => {
    if (portalMode || !bootEpochChecked) return undefined;
    let active = true;
    loadMembersAndFingerprintsFromIndexedDB(activeGymId).then(({ members, memberFingerprints }) => {
      if (!active) return;
      const pendingQ = loadSyncQueue();
      const pendingCreatedMemberIds = new Set(
        pendingQ
          .filter((op) => op && op.type === 'CREATE_MEMBER')
          .map((op) =>
            String(
              op.payload?.id ||
                op.payload?.memberId ||
                op.payload?.member?.id ||
                op.payload?.memberSnapshot?.id ||
                ''
            ).trim()
          )
          .filter(Boolean)
      );
      if (
        (Array.isArray(members) && members.length > 0) ||
        (Array.isArray(memberFingerprints) && memberFingerprints.length > 0)
      ) {
        commitGymState((prev) => {
          const prevMembers = Array.isArray(prev.members) ? prev.members : [];
          const memberMap = new Map(prevMembers.map((m) => [m.id, m]));
          const cloudReady = cloudMembersAuthoritativeRef.current;
          for (const idbM of members || []) {
            if (!idbM?.id) continue;
            const idStr = String(idbM.id).trim();
            // Si Supabase ya entregó public.members (deleted_at IS NULL), no reinyectar borrados/fantasma salvo CREATE_MEMBER pendiente
            if (cloudReady && !pendingCreatedMemberIds.has(idStr)) continue;
            const existing = memberMap.get(idbM.id);
            if (
              !existing ||
              (idbM.updated_at && (!existing.updated_at || idbM.updated_at > existing.updated_at)) ||
              (!existing.fingerprint_template && idbM.fingerprint_template)
            ) {
              memberMap.set(idbM.id, {
                ...(existing || {}),
                ...idbM,
              });
            }
          }
          const prevFps = Array.isArray(prev.memberFingerprints) ? prev.memberFingerprints : [];
          const fpMap = new Map(prevFps.map((f) => [f.id, f]));
          for (const idbFp of memberFingerprints || []) {
            if (idbFp?.id && !fpMap.has(idbFp.id)) {
              fpMap.set(idbFp.id, idbFp);
            }
          }
          return {
            ...prev,
            members: Array.from(memberMap.values()),
            memberFingerprints: Array.from(fpMap.values()),
          };
        });
      }
    });

    loadSyncQueueFromIndexedDB().then((idbQueue) => {
      if (!active || !Array.isArray(idbQueue) || idbQueue.length === 0) return;
      const localQ = loadSyncQueue();
      const mergedMap = new Map();
      for (const item of idbQueue) {
        if (item?.operationId) mergedMap.set(item.operationId, item);
      }
      for (const item of localQ) {
        if (item?.operationId) mergedMap.set(item.operationId, item);
      }
      const nextQueue = saveSyncQueue(Array.from(mergedMap.values()));
      setPendingSyncCount(nextQueue.length);
    });

    return () => {
      active = false;
    };
  }, [portalMode, bootEpochChecked, activeGymId, commitGymState]);

  // Preload & sync indexed biometric templates into RAM & IndexedDB (isolated strictly to Reception/Admin window)
  useEffect(() => {
    const canManageHardware =
      canUseHardwareBridge && !monitorMode && !portalMode && !coachMode && !jriCommandMode;
    if (!canManageHardware) return;
    fingerprintService.syncRamTemplatesIndex({
      gymId: activeGymId,
      members: scopedMembers,
      memberFingerprints: scopedMemberFingerprints,
      graceRuleEnabled: Boolean(gymState.graceRuleEnabled),
      graceDaysLimit: Number(gymState.graceDaysLimit) || 1,
    });
    mirrorMembersAndFingerprintsToIndexedDB(activeGymId, scopedMembers, scopedMemberFingerprints);
  }, [
    canUseHardwareBridge,
    monitorMode,
    portalMode,
    coachMode,
    jriCommandMode,
    activeGymId,
    scopedMembers,
    scopedMemberFingerprints,
    gymState.graceRuleEnabled,
    gymState.graceDaysLimit,
  ]);

  // Aviso temporal en check-in cuando llega una lectura no reconocida (nunca abre modal de registro automáticamente)
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const canManageHardware =
      canUseHardwareBridge && !monitorMode && !portalMode && !coachMode && !jriCommandMode;
    if (!canManageHardware) return undefined;

    let timerId = null;
    const handleUnknownFingerprintEvt = () => {
      if (enrollmentPausedRef.current || operatorLocked) return;
      if (pendingUnknownFingerprintRef.current || newMemberFingerprintDraftRef.current) return;
      const msg = 'Huella no reconocida — apoya el dedo plano y firme de nuevo';
      setAutoUnrecognizedAlert(msg);
      if (timerId) clearTimeout(timerId);
      timerId = setTimeout(() => setAutoUnrecognizedAlert(''), 3000);
    };

    window.addEventListener('jso:unknown-fingerprint', handleUnknownFingerprintEvt);
    return () => {
      if (timerId) clearTimeout(timerId);
      window.removeEventListener('jso:unknown-fingerprint', handleUnknownFingerprintEvt);
    };
  }, [canUseHardwareBridge, monitorMode, portalMode, coachMode, jriCommandMode, operatorLocked]);

  // Reception-wide global Singleton biometric listener (starts once per Reception session, auto-reconnects every 3s without invasive popups)
  useEffect(() => {
    const canStartGlobalReader =
      canUseHardwareBridge &&
      !monitorMode &&
      !portalMode &&
      !coachMode &&
      !jriCommandMode;

    if (!canStartGlobalReader) {
      fingerprintService.stopAcquisition();
      setAutoListeningActive(false);
      return undefined;
    }

    let cancelled = false;
    let verifying = false;
    const pollAbort = new AbortController();

    const processVerifiedScan = async (scan) => {
      if (
        cancelled ||
        !scan ||
        scan.ok === false ||
        !scan.sample ||
        (userOverrodeAutoRef.current && !autoCheckinEnabledRef.current) ||
        enrollmentPausedRef.current ||
        operatorLocked ||
        pendingUnknownFingerprintRef.current ||
        newMemberFingerprintDraftRef.current
      ) {
        return;
      }
      if (scan.mode === 'enroll') return;

      const sig = `${scan.id || ''}:${String(scan.sample).slice(0, 32)}`;
      const now = Date.now();
      if (lastScanSignatureRef.current.sig === sig && now - lastScanSignatureRef.current.at < 1500) {
        return;
      }
      if (verifying) return;
      verifying = true;
      lastScanSignatureRef.current = { sig, at: now };

      try {
        // Leer plantillas pre-indexadas directamente desde memoria RAM (cero delay de red)
        let ramTemplates = fingerprintService.getRamTemplates();
        if (ramTemplates.length === 0 && (scopedMembersRef.current || []).length > 0) {
          ramTemplates = fingerprintService.syncRamTemplatesIndex({
            gymId: activeGymId,
            members: scopedMembersRef.current || [],
            memberFingerprints: gymStateRef.current?.memberFingerprints || [],
            graceRuleEnabled: Boolean(gymStateRef.current?.graceRuleEnabled),
            graceDaysLimit: Number(gymStateRef.current?.graceDaysLimit) || 1,
          });
        }

        const directMatch = fingerprintService.findDirectMatchInRam(scan);

        if (!directMatch && ramTemplates.length === 0) {
          const msg = 'Huella no reconocida — apoya el dedo plano y firme de nuevo';
          broadcastJsoCheckinDisplay({
            memberId: '',
            nombre: 'Huella no reconocida',
            motivo: 'Apoya el dedo plano y firme de nuevo.',
            status: 'unknown',
            timestamp: Date.now(),
          });
          setAutoUnrecognizedAlert(msg);
          showToastRef.current?.(msg);
          setTimeout(() => {
            if (!cancelled) setAutoUnrecognizedAlert('');
          }, 3000);
          return;
        }

        const res = directMatch
          ? { ok: true, verified: true, memberId: directMatch.memberId }
          : await verifyBridgeFingerprint({
              sample: scan.sample,
              templates: ramTemplates,
              openGate: false,
              signal: pollAbort.signal,
            });

        if (cancelled || res?.aborted) return;

        if (res?.ok && res?.verified === true && res?.memberId) {
          setAutoUnrecognizedAlert('');
          const accessResult = handleSimulateCheckInRef.current?.({
            memberId: res.memberId,
            method: 'Lector Biométrico Auto Check-in (U.are.U 4500)',
            direction: 'auto',
          });

          if (accessResult?.allowed) {
            const port = gymStateRef.current?.gymConfig?.turnstileUsb?.puerto || 'COM5';
            openBridgeGate({
              port,
              baudRate: 9600,
              reason: 'auto-biometric-checkin',
            })
              .then((gateRes) => {
                showToastRef.current?.(
                  gateRes?.ok
                    ? `${accessResult.member?.nombre || 'Socio'}: Acceso concedido · Torniquete abierto`
                    : `${accessResult.member?.nombre || 'Socio'}: Acceso concedido`
                );
              })
              .catch(() => {
                showToastRef.current?.(`${accessResult.member?.nombre || 'Socio'}: Acceso concedido`);
              });
            if (typeof window !== 'undefined') {
              window.dispatchEvent(
                new CustomEvent('jso:auto-checkin-result', {
                  detail: {
                    ok: true,
                    allowed: true,
                    memberId: res.memberId,
                    message: accessResult.message || 'Acceso concedido · Torniquete abierto ✓',
                  },
                })
              );
            }
          } else {
            const deniedMsg = accessResult?.message || 'Membresía vencida. Acceso denegado.';
            showToastRef.current?.(deniedMsg);
            setAutoUnrecognizedAlert(deniedMsg);
            setTimeout(() => {
              if (!cancelled) setAutoUnrecognizedAlert('');
            }, 2500);
            if (typeof window !== 'undefined') {
              window.dispatchEvent(
                new CustomEvent('jso:auto-checkin-result', {
                  detail: {
                    ok: true,
                    allowed: false,
                    memberId: res.memberId,
                    message: deniedMsg,
                  },
                })
              );
            }
          }
          return;
        }

        if (
          !res?.verified &&
          !res?.unreachable &&
          !res?.timeout &&
          !res?.aborted &&
          !res?.pendingNativeTouch
        ) {
          const unrecognizedMsg = 'Huella no reconocida — apoya el dedo plano y firme de nuevo';
          broadcastJsoCheckinDisplay({
            memberId: '',
            nombre: 'Huella no reconocida',
            motivo: 'Torniquete cerrado · Apoya el dedo plano y firme de nuevo.',
            status: 'unknown',
            timestamp: Date.now(),
          });
          setAutoUnrecognizedAlert(unrecognizedMsg);
          showToastRef.current?.(unrecognizedMsg);
          setTimeout(() => {
            if (!cancelled) setAutoUnrecognizedAlert('');
          }, 3000);
          if (typeof window !== 'undefined') {
            window.dispatchEvent(
              new CustomEvent('jso:auto-checkin-result', {
                detail: {
                  ok: true,
                  allowed: false,
                  unrecognized: true,
                  message: unrecognizedMsg,
                },
              })
            );
          }
        }
      } finally {
        verifying = false;
      }
    };

    const unsubEvents = fingerprintService.subscribeEvents({
      onStatus: (nativeSt) => {
        if (!cancelled) {
          setAutoListeningActive(true);
          if (!userOverrodeAutoRef.current && (nativeSt?.fingerprintConnected || isNativeWebView2())) {
            setAutoCheckinEnabled(true);
          }
          if (isNativeWebView2() && nativeSt) {
            const lectorOnNow = Boolean(nativeSt.fingerprintConnected ?? true);
            setBridgeStatus((prev) => ({
              ...(prev || {}),
              ok: true,
              online: true,
              nativeApp: true,
              fingerprintConnected: lectorOnNow,
              defaultPort: nativeSt.defaultPort || 'COM5',
              comPorts: Array.isArray(nativeSt.comPorts) ? nativeSt.comPorts : prev?.comPorts || [],
              printers: Array.isArray(nativeSt.printers) ? nativeSt.printers : prev?.printers || [],
              hardware: {
                lector: {
                  connected: lectorOnNow,
                  label: nativeSt.readerLabel || 'DigitalPersona U.are.U 4500',
                  status: lectorOnNow ? 'connected' : 'standby',
                },
                torniquete: {
                  connected: Boolean(nativeSt.turnstileConnected),
                  port: nativeSt.defaultPort || 'COM5',
                  status: nativeSt.turnstileConnected ? 'connected' : 'disconnected',
                },
              },
            }));
          }
        }
      },
      onFingerprintMatch: async (evt) => {
        if (
          cancelled ||
          !evt ||
          (userOverrodeAutoRef.current && !autoCheckinEnabledRef.current) ||
          enrollmentPausedRef.current ||
          operatorLocked ||
          pendingUnknownFingerprintRef.current ||
          newMemberFingerprintDraftRef.current
        ) {
          return;
        }
        const cleanId = String(evt.memberId || evt.huellaId || '').trim().toUpperCase();
        if (evt.matched && cleanId) {
          const currentMembers = scopedMembersRef.current || gymStateRef.current?.members || [];
          const exactMatchedMember =
            currentMembers.find((m) => {
              if (!m) return false;
              const mFpId = String(m.fingerprint_id || '').trim().toUpperCase();
              const mHuellaId = String(m.huellaId || '').trim().toUpperCase();
              const mId = String(m.id || '').trim().toUpperCase();
              return (
                (mFpId && mFpId !== 'ACTIVA' && mFpId === cleanId) ||
                (mHuellaId && mHuellaId !== 'ACTIVA' && mHuellaId === cleanId) ||
                (mId && mId === cleanId)
              );
            }) || null;

          if (!exactMatchedMember) {
            const unrecognizedMsg = 'Huella no reconocida — apoya el dedo plano y firme de nuevo';
            broadcastJsoCheckinDisplay({
              memberId: '',
              nombre: 'Huella no reconocida',
              motivo: 'Torniquete cerrado · Apoya el dedo plano y firme de nuevo.',
              status: 'unknown',
              timestamp: Date.now(),
            });
            setAutoUnrecognizedAlert(unrecognizedMsg);
            showToastRef.current?.(unrecognizedMsg);
            setTimeout(() => {
              if (!cancelled) setAutoUnrecognizedAlert('');
            }, 3000);
            return;
          }

          setAutoUnrecognizedAlert('');
          const accessResult = handleSimulateCheckInRef.current?.({
            memberId: exactMatchedMember.id,
            huellaId: exactMatchedMember.fingerprint_id || exactMatchedMember.huellaId || cleanId,
            checkinId: evt.checkinId || '',
            method: 'DigitalPersona U.are.U 4500 (Nativo)',
            direction: 'auto',
          });
          if (accessResult?.allowed) {
            let gateRes = { ok: Boolean(evt.gateOpened) };
            if (!evt.gateOpened) {
              const port = gymStateRef.current?.gymConfig?.turnstileUsb?.puerto || 'AUTO';
              gateRes = await openBridgeTurnstile({
                port,
                baudRate: 9600,
                pulseMs: 350,
                reason: 'native-biometric-checkin',
              });
            }
            showToastRef.current?.(
              gateRes?.ok
                ? `${accessResult.member?.nombre || exactMatchedMember.nombre || 'Socio'}: Acceso concedido · Torniquete abierto`
                : `${accessResult.member?.nombre || exactMatchedMember.nombre || 'Socio'}: Acceso concedido${gateRes?.error ? ` (${gateRes.error})` : ''}`
            );
            if (typeof window !== 'undefined') {
              window.dispatchEvent(
                new CustomEvent('jso:auto-checkin-result', {
                  detail: {
                    ok: true,
                    allowed: true,
                    memberId: exactMatchedMember.id,
                    message: accessResult.message || 'Acceso concedido · Torniquete abierto ✓',
                  },
                })
              );
            }
          } else {
            const deniedMsg = accessResult?.message || 'Membresía vencida. Acceso denegado.';
            showToastRef.current?.(deniedMsg);
            setAutoUnrecognizedAlert(deniedMsg);
            setTimeout(() => {
              if (!cancelled) setAutoUnrecognizedAlert('');
            }, 2500);
            if (typeof window !== 'undefined') {
              window.dispatchEvent(
                new CustomEvent('jso:auto-checkin-result', {
                  detail: {
                    ok: true,
                    allowed: false,
                    memberId: exactMatchedMember.id,
                    message: deniedMsg,
                  },
                })
              );
            }
          }
          return;
        }

        const unrecognizedMsg = 'Huella no reconocida — apoya el dedo plano y firme de nuevo';
        broadcastJsoCheckinDisplay({
          memberId: '',
          nombre: 'Huella no reconocida',
          motivo: 'Torniquete cerrado · Apoya el dedo plano y firme de nuevo.',
          status: 'unknown',
          timestamp: Date.now(),
        });
        setAutoUnrecognizedAlert(unrecognizedMsg);
        showToastRef.current?.(unrecognizedMsg);
        setTimeout(() => {
          if (!cancelled) setAutoUnrecognizedAlert('');
        }, 3000);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('jso:auto-checkin-result', {
              detail: {
                ok: true,
                allowed: false,
                unrecognized: true,
                message: unrecognizedMsg,
              },
            })
          );
        }
      },
      onScan: (evt) => {
        if (evt?.nativeMatch) return;
        if (!cancelled) setAutoListeningActive(true);
        processVerifiedScan(evt);
      },
      onError: () => {
        // Silencioso: fingerprintService maneja reconexión automática con backoff de 3s y actualiza el header sin popups invasivos.
      },
    });

    fingerprintService.setTemplateSyncHandler(() =>
      handleManualSyncFingerprintsRef.current?.({ silent: true })
    );
    fingerprintService.startAcquisition();

    return () => {
      cancelled = true;
      pollAbort.abort();
      unsubEvents();
      fingerprintService.setTemplateSyncHandler(null);
      fingerprintService.stopAcquisition();
      setAutoListeningActive(false);
    };
  }, [
    canUseHardwareBridge,
    monitorMode,
    portalMode,
    coachMode,
    jriCommandMode,
  ]);

  // Scroll always to (0, 0) on tab or view change
  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
    }
  }, [activeTab, monitorMode]);

  useEffect(() => {
    if (activeTab === 'access' || activeTab === 'turnstile' || activeTab === 'accesos') {
      setActiveTab('membresias');
    }
  }, [activeTab]);

  const handleSelectTab = (tab, options = {}) => {
    if (tab === 'pos') {
      setInitialCajaTab('inventario');
      setActiveTab('cash');
    } else if (tab === 'routines' || tab === 'rutinas') {
      setGymSubTab('routines');
      setActiveTab('gym');
    } else if (tab === 'machines' || tab === 'maquinas') {
      setGymSubTab(isAdmin ? 'machines' : 'routines');
      setActiveTab('gym');
    } else if (tab === 'coaches') {
      setGymSubTab(isAdmin ? 'coaches' : 'routines');
      setActiveTab('gym');
    } else {
      const normalized =
        tab === 'access' || tab === 'turnstile' || tab === 'accesos'
          ? 'membresias'
          : tab === 'gimnasio'
          ? 'gym'
          : tab;
      if (normalized === 'gym' && options?.subTab) {
        const sub = options.subTab;
        setGymSubTab(!isAdmin && sub !== 'routines' ? 'routines' : sub);
      }
      if (normalized === 'settings' && options?.section) {
        setInitialSettingsSection(options.section);
      }
      setActiveTab(normalized);
    }
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
    }
  };

  // Safe localStorage persistence + notify 2nd monitor (solo PC recepción/admin; /mi-gym es 100% cloud-only)
  useEffect(() => {
    if (portalMode) return;
    saveGymState(gymState);
    broadcastMonitorUpdate();
  }, [portalMode, gymState]);

  useEffect(() => {
    if (!toast) return;
    const ms = Math.max(1500, Number(toast.durationMs) || 3000);
    const t = setTimeout(() => setToast(null), ms);
    return () => clearTimeout(t);
  }, [toast]);

  const showToast = (messageOrOptions, extraOptions = {}) => {
    if (!messageOrOptions) return;
    if (typeof messageOrOptions === 'object') {
      if (!messageOrOptions.message) return;
      setToast({
        variant: 'default',
        durationMs: 3000,
        ...messageOrOptions,
        id: Date.now(),
      });
      return;
    }
    setToast({
      message: messageOrOptions,
      variant: 'default',
      durationMs: 3000,
      ...extraOptions,
      id: Date.now(),
    });
  };
  showToastRef.current = showToast;

  const liveOccupancy = useMemo(() => {
    const maxCap = Number(gymState.gymConfig?.capacidadMaxima) || 150;
    const membersOnFloor = scopedMembers.filter((m) => m.enPiso).length;
    return Math.min(maxCap, Math.max(0, membersOnFloor));
  }, [scopedMembers, gymState.gymConfig?.capacidadMaxima]);

  const handleResetDemo = () => {
    if (isResetting) return;
    setIsResetting(true);
    setTimeout(() => {
      const fresh = resetGymState();
      commitGymState(fresh);
      setSplashDisplay(null);
      setIsResetting(false);
      showToast('Datos demo restaurados.');
    }, 180);
  };

  const handleResetSystemToZero = () => {
    const fresh = resetSystemToZero(gymStateRef.current);
    commitGymState(fresh);
    setSplashDisplay(null);
    showToast('Sistema reiniciado en ceros (Modo Producción Real).');
  };

  const handleClearLocalBrowserCache = async () => {
    clearSyncQueue();
    await clearAllLocalBrowserCache(activeGymId, { preserveResetEpoch: true });
    setPendingSyncCount(0);
    const fresh = resetSystemToZero(gymStateRef.current);
    commitGymState({
      ...fresh,
      gymConfig: { ...(fresh.gymConfig || {}), gym_id: activeGymId },
    });
    if (!isOfflineEffective && isSupabaseConfigured()) {
      const refreshed = await pullGymDataFromCloud(activeGymId, { slug: activeTenantSlug });
      if (refreshed?.ok) {
        mergeCloudDataIntoState(refreshed);
        showToast('Caché local limpiada y datos recargados limpiamente desde Supabase ✓');
        return { ok: true, message: 'Caché local limpiada y sincronizada desde la nube ✓' };
      }
    }
    showToast('Caché local de este navegador limpiada ✓');
    return { ok: true, message: 'Caché local de este navegador limpiada ✓' };
  };

  const handleResetDatabaseCloudAndLocal = async () => {
    if (!isAdmin) {
      return { ok: false, message: 'Solo Administrador puede reiniciar la base de datos en cero.' };
    }
    const res = await resetDatabaseZeroCloudAndLocal(activeGymId);
    if (!res?.ok) {
      showToast({
        message: res?.message || 'Error al reiniciar base de datos en Supabase.',
        variant: 'error',
        durationMs: 6000,
      });
      return res;
    }
    setPendingSyncCount(0);
    const fresh = resetSystemToZero({
      ...gymStateRef.current,
      gymConfig: { ...(gymStateRef.current?.gymConfig || {}), gym_id: activeGymId },
    });
    commitGymState({
      ...fresh,
      gymConfig: { ...(fresh.gymConfig || {}), gym_id: activeGymId },
    });
    setSplashDisplay(null);
    setCloudSyncBanner({ ok: true, message: res.message });
    showToast(res.message);
    return res;
  };

  const syncOrQueueOperation = async (type, payload, remoteCallFn) => {
    const nowIso = payload?.updated_at || new Date().toISOString();
    const table =
      type === 'CHECKIN_MEMBER'
        ? 'checkins'
        : type === 'CREATE_ANNOUNCEMENT' || type === 'SYNC_ANNOUNCEMENT'
        ? 'announcements'
        : type === 'POS_SALE' ||
          type === 'REGISTER_EXPENSE' ||
          type === 'CANCEL_POS_SALE' ||
          type === 'CANCEL_EXPENSE'
        ? 'movements'
        : type === 'OPEN_CASH_SHIFT' || type === 'CLOSE_CASH_SHIFT'
        ? 'cash_shifts'
        : 'members';
    const stampedPayload = {
      ...(payload || {}),
      gym_id: payload?.gym_id || activeGymId,
      updated_at: nowIso,
    };
    const opUuid = String(stampedPayload.id || `${type}-${Date.now()}`);

    // Local-First: respaldar check-in de inmediato en IndexedDB (`sync_queue`) antes de intentar red
    if (type === 'CHECKIN_MEMBER') {
      const preQueued = enqueueSyncOperation({
        uuid: opUuid,
        operationId: opUuid,
        gym_id: stampedPayload.gym_id,
        table,
        type,
        payload: stampedPayload,
        updated_at: nowIso,
      });
      setPendingSyncCount(preQueued.length);
    }

    const browserOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
    if (!isOfflineEffective && browserOnline && isSupabaseConfigured()) {
      const supaRes = await pushOperationToSupabase(type, stampedPayload, gymStateRef.current);
      if (supaRes?.ok) {
        if (type === 'CHECKIN_MEMBER') {
          const afterRemove = removeSyncedOperations([opUuid]);
          setPendingSyncCount(afterRemove.length);
        }
        setCloudReachable(true);
        if (supaRes.count !== undefined) {
          setCloudSyncBanner({ ok: true, message: `✅ Sincronizado en la nube: ${supaRes.count} socios` });
        } else {
          setCloudSyncBanner((prev) =>
            prev && !prev.ok
              ? { ok: true, message: supaRes.message || '✅ Sincronizado con Supabase' }
              : prev
          );
        }
        if (backendOnline && typeof remoteCallFn === 'function') {
          remoteCallFn().catch?.(() => {});
        }
        return supaRes;
      }
      if (!supaRes?.isNetworkError) {
        if (type === 'CHECKIN_MEMBER') {
          const afterRemove = removeSyncedOperations([opUuid]);
          setPendingSyncCount(afterRemove.length);
        }
        setCloudSyncBanner({
          ok: false,
          code: supaRes?.errorCode || 'SUPABASE',
          message: supaRes?.message || 'Error al guardar en Supabase.',
        });
        showToast(
          `Error nube [${supaRes?.errorCode || 'SUPABASE'}]: ${supaRes?.message || 'Error al guardar.'}`
        );
        return supaRes;
      }
      setCloudReachable(false);
      setCloudSyncBanner({
        ok: false,
        isNetwork: true,
        code: 'RED',
        message: 'Sin conexión con la nube, reintentando...',
      });
      if (type !== 'CHECKIN_MEMBER') {
        showToast('Sin conexión con la nube, reintentando...');
      }
    } else if (!isOfflineEffective && isSupabaseConfigured() && !browserOnline) {
      setCloudReachable(false);
      setCloudSyncBanner({
        ok: false,
        isNetwork: true,
        code: 'RED',
        message: 'Sin conexión con la nube, reintentando...',
      });
    } else if (!isOfflineEffective && backendOnline && typeof remoteCallFn === 'function') {
      const res = await remoteCallFn();
      if (res && res.ok !== false && !res.offlineForced) {
        if (type === 'CHECKIN_MEMBER') {
          const afterRemove = removeSyncedOperations([opUuid]);
          setPendingSyncCount(afterRemove.length);
        }
        return res;
      }
    }
    if (type !== 'CHECKIN_MEMBER') {
      const nextQueue = enqueueSyncOperation({
        uuid: opUuid,
        operationId: opUuid,
        gym_id: stampedPayload.gym_id,
        table,
        type,
        payload: stampedPayload,
        updated_at: nowIso,
      });
      setPendingSyncCount(nextQueue.length);
    }
    return null;
  };

  const handleForceSyncNow = async () => {
    if (isSyncing) return;
    if (connectivityMode === 'offline') {
      showToast('Tienes Modo Offline forzado. Cambia a Automático o En Línea para sincronizar.');
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      showToast('Sin Wi-Fi. Los cambios se subirán automáticamente en cuanto regrese internet.');
      return;
    }
    setIsSyncing(true);
    try {
      const queueRes = await flushOfflineQueueToSupabase({
        gymId: activeGymId,
        gymState: gymStateRef.current,
      });
      const cloudRes = isSupabaseConfigured()
        ? await syncGymStateToCloud(gymStateRef.current)
        : null;
      const anyCloudOk = Boolean(cloudRes?.syncedToCloud || (queueRes?.ok && !queueRes?.isNetworkError));
      const errCode = cloudRes?.errorCode || queueRes?.errorCode;
      const errMsg = cloudRes?.errorCode ? cloudRes.message : queueRes?.message;

      setCloudReachable(!queueRes?.isNetworkError && !cloudRes?.isNetworkError);
      setPendingSyncCount(loadSyncQueue().length);

      if (!anyCloudOk && errCode && !cloudRes?.isNetworkError && !queueRes?.isNetworkError) {
        setCloudSyncBanner({ ok: false, code: errCode, message: errMsg });
        showToast(`Error Supabase [${errCode}]: ${errMsg}`);
        return;
      }

      if (anyCloudOk) {
        const refreshed = await pullGymDataFromCloud(activeGymId, { slug: activeTenantSlug });
        if (refreshed?.ok) {
          mergeCloudDataIntoState(refreshed);
        }
        const cnt = await verifyCloudMembersCount(activeGymId);
        if (cnt.ok) {
          setCloudSyncBanner({ ok: true, message: cnt.message });
          showToast(cnt.message);
        } else {
          showToast(cloudRes?.message || 'Sincronizado con Supabase.');
        }
      } else {
        showToast('Sin Wi-Fi. Las operaciones pendientes permanecen en jso_sync_queue.');
      }
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSyncMembersToCloud = async () => {
    if (isSyncingMembersCloud) return;
    if (!isSupabaseConfigured()) {
      showToast('Supabase no está configurado en el proyecto.');
      return;
    }
    setIsSyncingMembersCloud(true);
    try {
      const res = await bulkUpsertMembersToCloud(scopedMembers, gymStateRef.current);
      if (res.ok) {
        setCloudReachable(true);
        setCloudSyncBanner({ ok: true, message: res.message });
        showToast(res.message);
      } else {
        setCloudSyncBanner({
          ok: false,
          code: res.errorCode || 'SUPABASE',
          message: res.message,
        });
        showToast(`Error al sincronizar [${res.errorCode || 'SUPABASE'}]: ${res.message}`);
      }
    } finally {
      setIsSyncingMembersCloud(false);
    }
  };

  const handleManualSyncFingerprints = async (arg = {}) => {
    const isSilent = Boolean(arg && typeof arg === 'object' && arg.silent === true);
    if (isSyncingTemplates) return;
    setIsSyncingTemplates(true);
    try {
      let currentMembers = scopedMembersRef.current || [];
      let currentExtras = gymStateRef.current?.memberFingerprints || [];
      if (!isSilent && isSupabaseConfigured()) {
        const refreshed = await pullGymDataFromCloud(activeGymId, { slug: activeTenantSlug });
        if (refreshed?.ok) {
          mergeCloudDataIntoState(refreshed);
          setCloudReachable(true);
          if (Array.isArray(refreshed.members)) {
            currentMembers = filterCollectionByGymId(refreshed.members, activeGymId);
          }
          if (Array.isArray(refreshed.memberFingerprints)) {
            currentExtras = refreshed.memberFingerprints;
          }
        }
      }
      const indexed = await fingerprintService.reloadTemplates({
        gymId: activeGymId,
        members: currentMembers,
        memberFingerprints: currentExtras,
        graceRuleEnabled: Boolean(gymStateRef.current?.graceRuleEnabled),
        graceDaysLimit: Number(gymStateRef.current?.graceDaysLimit) || 1,
      });
      await mirrorMembersAndFingerprintsToIndexedDB(activeGymId, currentMembers, currentExtras);
    } catch {
      // Sincronización silenciosa en memoria del lector sin notificaciones emergentes
    } finally {
      setIsSyncingTemplates(false);
    }
  };
  handleManualSyncFingerprintsRef.current = handleManualSyncFingerprints;

  const handleChangeConnectivityMode = (nextMode) => {
    const clean = saveConnectivityMode(nextMode);
    setConnectivityMode(clean);
    showToast(
      clean === 'offline'
        ? 'Modo Offline activado: todo se guardará localmente en syncQueue.'
        : clean === 'online'
        ? 'Modo En Línea seleccionado: reconectando y sincronizando...'
        : 'Modo Automático activado.'
    );
  };

  const handleSubmitPortalPaymentNotice = async (payload, portalToken = '') => {
    try {
      const res = createMemberPaymentNotice(gymStateRef.current, payload);
      commitGymState(res.state);
      if (res.message) showToast(res.message);
      const notice = res.notice || payload;
      await syncOrQueueOperation('CREATE_PAYMENT_NOTICE', notice, () =>
        backendSync.createPaymentNotice({ ...notice, gym_id: activeGymId }, portalToken)
      );
      return { ok: true, notice, message: res.message };
    } catch (err) {
      const errMsg = err?.message || 'No se pudo enviar el aviso de pago.';
      showToast(errMsg);
      return { ok: false, error: errMsg };
    }
  };

  const handleCancelPortalPaymentNotice = async (noticeId) => {
    try {
      const hasInState = (gymStateRef.current?.paymentNotices || []).some(
        (n) => n.id === noticeId
      );
      let nextState = gymStateRef.current;
      if (hasInState) {
        const res = cancelMemberPaymentNotice(gymStateRef.current, { noticeId });
        commitGymState(res.state);
        nextState = res.state;
      }
      await syncOrQueueOperation('CANCEL_PAYMENT_NOTICE', { id: noticeId }, () =>
        backendSync.cancelPaymentNotice(noticeId)
      );
      return { ok: true, state: nextState };
    } catch (err) {
      const errMsg = err?.message || 'No se pudo cancelar el aviso de pago.';
      return { ok: false, error: errMsg };
    }
  };

  const handleSavePortalWeight = async (payload, portalToken = '') => {
    try {
      const res = recordMemberDailyWeight(gymStateRef.current, payload);
      commitGymState(res.state);
      if (res.message) showToast(res.message);
      if (res.member && !isOfflineEffective && isSupabaseConfigured()) {
        upsertMemberToCloud(res.member, res.state).catch(() => {});
      }
      const syncResult = await syncOrQueueOperation(
        'LOG_MEMBER_WEIGHT',
        {
          memberId: payload.memberId,
          pesoKg: res.entry?.pesoKg ?? payload.pesoKg,
          estaturaCm: payload.estaturaCm,
          fecha: res.entry?.fecha ?? payload.fecha,
        },
        () =>
          backendSync.savePortalWeight(
            {
              memberId: payload.memberId,
              pesoKg: res.entry?.pesoKg ?? payload.pesoKg,
              estaturaCm: payload.estaturaCm,
              fecha: res.entry?.fecha ?? payload.fecha,
              gym_id: activeGymId,
            },
            portalToken
          )
      );
      return {
        ok: true,
        entry: syncResult?.entry || res.entry,
        member: syncResult?.member || res.member,
        message: res.message,
      };
    } catch (err) {
      const errMsg = err?.message || 'No se pudo registrar el peso de hoy.';
      showToast(errMsg);
      return { ok: false, error: errMsg };
    }
  };

  const handleConfirmAllPaymentNotices = () => {
    const pendingSnapshot = scopedPaymentNotices.filter((n) => n.estado === 'pendiente');
    const ok = applyServiceTransition(confirmAllMemberPaymentNotices, {});
      if (ok && pendingSnapshot.length > 0) {
        const collectorName = activeUser?.nombre || staffSession?.nombre || 'Admin';
        const collectorRole = activeUser?.rol || staffSession?.rol || 'Admin';
        if (!isOfflineEffective && backendOnline) {
          backendSync.confirmAllPaymentNotices();
        } else {
          for (const notice of pendingSnapshot) {
            syncOrQueueOperation('RENEW_MEMBER', {
              id: ensureValidUuid(),
              gym_id: activeGymId,
              memberId: notice.memberId,
              tipo: String(notice.tarifa || 'mensualidad').toLowerCase(),
              metodo: String(notice.metodoPago || 'efectivo').toLowerCase(),
              montoMXN: notice.montoMXN,
              collected_by_name: collectorName,
              collected_by_role: collectorRole,
            });
          }
        }
      }
  };

  const handleLogPortalExercise = async (payload, portalToken = '') => {
    try {
      const res = recordMemberExerciseLog(gymStateRef.current, payload);
      commitGymState(res.state);
      if (res.member && !isOfflineEffective && isSupabaseConfigured()) {
        upsertMemberToCloud(res.member, res.state).catch(() => {});
      }
      const syncRes = await syncOrQueueOperation(
        'LOG_EXERCISE',
        payload,
        () => backendSync.logPortalExercise({ ...payload, gym_id: activeGymId }, portalToken)
      );
      return {
        ok: true,
        member: syncRes?.member || res.member,
        message: res.message,
      };
    } catch (err) {
      return { ok: false, error: err?.message || 'No se pudo guardar el ejercicio.' };
    }
  };

  const handleSubmitPortalFrequencyRequest = async (payload, portalToken = '') => {
    try {
      const generatedId = `CREQ-${Date.now()}`;
      let cloudReqRes = null;
      if (isSupabaseConfigured() && !isOfflineEffective) {
        cloudReqRes = await createCoachRequestInCloud({
          id: generatedId,
          gymId: activeGymId,
          memberId: payload.memberId,
          memberName: payload.memberName,
          memberPhone: payload.memberPhone || '',
          coachId: payload.coachId || '',
          coachName: payload.coachName || '',
          requestType:
            payload.requestType ||
            `Asesoría · ${payload.muscle || 'Hipertrofia'}`,
          notes: payload.nota || '',
        });
        if (!cloudReqRes.ok && cloudReqRes.blockedByCooldown) {
          showToast(cloudReqRes.message);
          return {
            ok: false,
            blockedByCooldown: true,
            daysRemaining: cloudReqRes.daysRemaining,
            nextAllowedAt: cloudReqRes.nextAllowedAt,
            request: cloudReqRes.request,
            error: cloudReqRes.message,
          };
        }
      }

      const hasLocalMember = (gymStateRef.current?.members || []).some(
        (m) => String(m?.id || '') === String(payload?.memberId || '')
      );
      let res = null;
      if (hasLocalMember) {
        res = submitMemberFrequencyRequest(gymStateRef.current, payload);
        commitGymState(res.state);
        if (res.message) showToast(res.message);
      } else if (cloudReqRes?.ok) {
        showToast(cloudReqRes.message || 'Solicitud enviada al coach.');
      }

      let syncRes = null;
      if (!cloudReqRes?.ok || hasLocalMember) {
        syncRes = await syncOrQueueOperation(
          'CREATE_FREQUENCY_REQUEST',
          payload,
          () => backendSync.createFrequencyRequest({ ...payload, gym_id: activeGymId }, portalToken)
        );
      }

      return {
        ok: true,
        autoApplied: Boolean(res?.autoApplied),
        request: syncRes?.request || cloudReqRes?.request || res?.request || null,
        member: syncRes?.member || res?.member || null,
        nextAllowedAt: cloudReqRes?.nextAllowedAt || null,
        message: res?.message || cloudReqRes?.message || 'Solicitud enviada al coach.',
      };
    } catch (err) {
      const errMsg = err?.message || 'No se pudo procesar la solicitud.';
      showToast(errMsg);
      return { ok: false, error: errMsg };
    }
  };

  const handleResolveFrequencyRequest = async (
    requestId,
    accion = 'aprobar',
    extra = {}
  ) => {
    const ok = applyServiceTransition(resolveMemberFrequencyRequest, {
      requestId,
      accion,
      authorizedCoachSession: extra?.authorizedCoachSession || null,
    });
    if (ok && !isOfflineEffective) {
      if (isSupabaseConfigured()) {
        const cleanAccion = String(accion || 'aprobar').toLowerCase();
        const nextStatus =
          cleanAccion === 'aprobar'
            ? 'aprobada'
            : cleanAccion === 'en_proceso' || cleanAccion === 'en proceso'
            ? 'en_proceso'
            : cleanAccion === 'atendida' || cleanAccion === 'atender'
            ? 'atendida'
            : 'rechazada';
        resolveCoachRequestInCloud({ id: requestId, status: nextStatus, gymId: activeGymId }).catch(() => {});
      }
      if (backendOnline) {
        await backendSync.resolveFrequencyRequest(requestId, { accion });
      }
    }
  };

  const handleRefreshCoaches = useCallback(async () => {
    if (!isSupabaseConfigured() || isOfflineEffective) {
      return {
        ok: true,
        coaches: gymStateRef.current?.coaches || [],
        fromCloud: false,
      };
    }
    const res = await fetchCoachesFromCloud(activeGymId, { strictCloud: true, includePinStatus: true });
    if (res.ok && Array.isArray(res.coaches) && res.coaches.length > 0) {
      commitGymState((prev) => ({
        ...prev,
        coaches: res.coaches,
      }));
    }
    return res;
  }, [activeGymId, isOfflineEffective, commitGymState]);

  const handleSaveCoach = async (payload) => {
    const res = saveCoachProfile(gymStateRef.current, payload);
    if (isSupabaseConfigured() && !isOfflineEffective) {
      const cloudRes = await upsertCoachInCloud(
        {
          ...res.coach,
          id: payload?.id || res.coach?.id || '',
          ...(payload?.role_type ? { role_type: payload.role_type } : {}),
          ...(payload?.can_sell_pos !== undefined
            ? { can_sell_pos: Boolean(payload.can_sell_pos) }
            : {}),
          ...(payload?.can_manage_stock !== undefined
            ? { can_manage_stock: Boolean(payload.can_manage_stock) }
            : {}),
          ...(payload?.pin !== undefined ? { pin: String(payload.pin) } : {}),
          active:
            payload?.active !== undefined
              ? Boolean(payload.active)
              : res.coach?.active !== false,
        },
        activeGymId
      );
      if (!cloudRes.ok) {
        showToast(cloudRes.message || 'Error guardando coach en Supabase.');
        return {
          ok: false,
          message: cloudRes.message || 'Error guardando coach en Supabase.',
        };
      }
      const refreshRes = await fetchCoachesFromCloud(activeGymId, { strictCloud: true, includePinStatus: true });
      const finalCoaches =
        refreshRes.ok && Array.isArray(refreshRes.coaches) && refreshRes.coaches.length > 0
          ? refreshRes.coaches
          : [
              cloudRes.coach,
              ...(gymStateRef.current.coaches || []).filter(
                (c) => c.id !== cloudRes.coach.id && c.id !== res.coach.id
              ),
            ];
      commitGymState({
        ...res.state,
        coaches: finalCoaches,
      });
      showToast('Coach actualizado en la nube');
      return {
        ok: true,
        coach: cloudRes.coach,
        coaches: finalCoaches,
        message: 'Coach actualizado en la nube',
      };
    }

    commitGymState(res.state);
    if (res.message) showToast(res.message);
    return { ok: true, ...res };
  };

  const handleToggleCoachActive = async (coachId) => {
    const res = toggleCoachActiveStatus(gymStateRef.current, coachId);
    if (isSupabaseConfigured() && !isOfflineEffective) {
      const cloudRes = await upsertCoachInCloud(
        {
          ...res.coach,
          active: res.coach.active !== false,
          is_active: res.coach.active !== false,
        },
        activeGymId
      );
      if (!cloudRes.ok) {
        showToast(cloudRes.message || 'Error actualizando estado en Supabase.');
        return {
          ok: false,
          message: cloudRes.message || 'Error actualizando estado en Supabase.',
        };
      }
      const refreshRes = await fetchCoachesFromCloud(activeGymId, { strictCloud: true, includePinStatus: true });
      const finalCoaches =
        refreshRes.ok && Array.isArray(refreshRes.coaches) && refreshRes.coaches.length > 0
          ? refreshRes.coaches
          : (gymStateRef.current.coaches || []).map((c) =>
              c.id === coachId ? cloudRes.coach : c
            );
      commitGymState({
        ...res.state,
        coaches: finalCoaches,
      });
      showToast('Coach actualizado en la nube');
      return {
        ok: true,
        coach: cloudRes.coach,
        coaches: finalCoaches,
        message: 'Coach actualizado en la nube',
      };
    }

    commitGymState(res.state);
    if (res.message) showToast(res.message);
    return { ok: true, ...res };
  };

  const handleRefreshStreakRoulettes = async () => {
    if (isOfflineEffective || !isSupabaseConfigured()) return;
    const res = await fetchStreakRoulettesFromCloud(activeGymId);
    if (res?.ok && Array.isArray(res.roulettes)) {
      commitGymState((prev) => ({
        ...prev,
        streakRoulettes: res.roulettes,
      }));
    }
  };

  const handleSaveStreakRoulette = async (payload) => {
    const nowIso = new Date().toISOString();
    const localId =
      payload?.id || `ROUL-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;
    const draft = {
      ...payload,
      id: localId,
      gym_id: activeGymId,
      created_at: payload?.created_at || nowIso,
      updated_at: nowIso,
    };

    commitGymState((prev) => {
      const prevList = Array.isArray(prev.streakRoulettes) ? prev.streakRoulettes : [];
      const nextList = [...prevList.filter((r) => r.id !== localId), draft];
      return { ...prev, streakRoulettes: nextList };
    });

    if (!isOfflineEffective && navigator.onLine !== false && isSupabaseConfigured()) {
      const cloudRes = await upsertStreakRouletteInCloud(draft);
      if (cloudRes?.ok && cloudRes.roulette) {
        commitGymState((prev) => {
          const prevList = Array.isArray(prev.streakRoulettes) ? prev.streakRoulettes : [];
          return {
            ...prev,
            streakRoulettes: [
              ...prevList.filter((r) => r.id !== cloudRes.roulette.id),
              cloudRes.roulette,
            ],
          };
        });
        return { ok: true, roulette: cloudRes.roulette };
      }
      if (cloudRes && !cloudRes.ok) {
        return { ok: false, message: cloudRes.message };
      }
    }
    return { ok: true, roulette: draft };
  };

  const handleSpinStreakRouletteNow = async (
    roulette,
    eligibleParticipants = [],
    explicitRank1Member = null
  ) => {
    if (!roulette?.id) {
      return { ok: false, message: 'No hay temporada activa para cerrar.' };
    }
    const top100 = (Array.isArray(eligibleParticipants) ? eligibleParticipants : []).slice(0, 100);
    const rank1Id = String(explicitRank1Member?.id || top100[0]?.id || '');
    const rank1FullMember =
      explicitRank1Member ||
      (rank1Id ? scopedMembers.find((m) => String(m.id) === rank1Id) : null) ||
      null;

    const res = await closeSeasonAndCrownChampionInCloud({
      roulette,
      top100Participants: top100,
      rank1Member: rank1FullMember,
      gymId: activeGymId,
      gymConfig: gymState.gymConfig,
    });
    if (res?.ok && res.roulette) {
      commitGymState((prev) => {
        const prevList = Array.isArray(prev.streakRoulettes) ? prev.streakRoulettes : [];
        const updatedMembers =
          res.updatedRank1Member?.id && Array.isArray(prev.members)
            ? prev.members.map((m) =>
                String(m.id) === String(res.updatedRank1Member.id) ? res.updatedRank1Member : m
              )
            : prev.members;
        return {
          ...prev,
          members: updatedMembers,
          streakRoulettes: [
            ...prevList.filter((r) => r.id !== res.roulette.id),
            res.roulette,
          ],
        };
      });
      showToast(
        res.message || `👑 Temporada cerrada · Premio: ${res.roulette.prize_name}`
      );
    }
    return res;
  };

  const handleFinalizeStreakRoulette = async (roulette) => {
    if (!roulette?.id) return;
    if (!isOfflineEffective && isSupabaseConfigured()) {
      await finalizeStreakRouletteSpinInCloud({
        rouletteId: roulette.id,
        gymId: activeGymId,
      });
      await handleRefreshStreakRoulettes();
      return;
    }
    commitGymState((prev) => {
      const list = Array.isArray(prev.streakRoulettes) ? prev.streakRoulettes : [];
      let activatedNext = false;
      const updated = list.map((r) => {
        if (r.id === roulette.id) return { ...r, status: 'finalizada' };
        if (!activatedNext && r.status === 'programada') {
          activatedNext = true;
          return { ...r, status: 'activa' };
        }
        return r;
      });
      return { ...prev, streakRoulettes: updated };
    });
  };

  const handleMarkRouletteDelivered = async ({ rouletteId, delivered }) => {
    if (!rouletteId) return;
    const nowIso = new Date().toISOString();
    commitGymState((prev) => ({
      ...prev,
      streakRoulettes: (prev.streakRoulettes || []).map((r) =>
        r.id === rouletteId
          ? { ...r, prize_delivered: Boolean(delivered), delivered_at: delivered ? nowIso : null }
          : r
      ),
    }));
    if (!isOfflineEffective && isSupabaseConfigured()) {
      await markRoulettePrizeDeliveredInCloud({ rouletteId, delivered, gymId: activeGymId });
    }
    showToast(delivered ? 'Premio marcado como entregado ✓' : 'Entrega marcada como pendiente');
  };

  const handleDeleteStreakRoulette = async (id) => {
    if (!id) return;
    commitGymState((prev) => ({
      ...prev,
      streakRoulettes: (prev.streakRoulettes || []).filter((r) => r.id !== id),
    }));
    if (!isOfflineEffective && isSupabaseConfigured()) {
      await deleteStreakRouletteInCloud(id, activeGymId);
    }
    showToast('Ruleta eliminada de la cola.');
  };

  const handleResetSeasonStreaks = async () => {
    if (isOfflineEffective || !isSupabaseConfigured()) {
      return {
        ok: false,
        message: 'Se requiere conexión activa con Supabase para reiniciar las rachas de temporada.',
      };
    }
    const res = await resetSeasonStreaksInCloud(activeGymId);
    if (!res?.ok) {
      return {
        ok: false,
        message: res?.message || 'No se pudieron reiniciar las rachas en Supabase.',
      };
    }
    commitGymState((prev) => ({
      ...prev,
      members: (prev.members || []).map((m) => {
        const mGym = m?.gym_id || DEFAULT_GYM_ID;
        const targetGym = activeGymId === 'black-horse' ? 'default' : activeGymId;
        if (mGym !== activeGymId && mGym !== targetGym) return m;
        return {
          ...m,
          streak: 0,
          rachaActual: 0,
          asistenciasTotales: 0,
        };
      }),
    }));
    showToast(res.message || 'Rachas de temporada reiniciadas a 0 ✓');
    return res;
  };

  const handleSaveGymExpense = async (payload) => {
    const nowIso = new Date().toISOString();
    const localId = ensureValidUuid(payload?.id);
    const draft = {
      ...payload,
      id: localId,
      gym_id: activeGymId,
      created_at: payload?.created_at || nowIso,
      updated_at: nowIso,
    };

    commitGymState((prev) => {
      const prevList = Array.isArray(prev.gymExpenses) ? prev.gymExpenses : [];
      return {
        ...prev,
        gymExpenses: [draft, ...prevList.filter((e) => e.id !== localId)],
      };
    });

    if (!isOfflineEffective && navigator.onLine !== false && isSupabaseConfigured()) {
      const cloudRes = await upsertGymExpenseInCloud(draft);
      if (cloudRes?.ok && cloudRes.expense) {
        commitGymState((prev) => {
          const prevList = Array.isArray(prev.gymExpenses) ? prev.gymExpenses : [];
          return {
            ...prev,
            gymExpenses: [
              cloudRes.expense,
              ...prevList.filter((e) => e.id !== cloudRes.expense.id && e.id !== localId),
            ],
          };
        });
        return { ok: true, expense: cloudRes.expense };
      }
      if (cloudRes && !cloudRes.ok) {
        return { ok: false, message: cloudRes.message };
      }
    }
    return { ok: true, expense: draft };
  };

  const handleCloneRecurringExpenses = async (clonedList = []) => {
    const safeList = (Array.isArray(clonedList) ? clonedList : []).map((e) => ({
      ...e,
      gym_id: activeGymId,
    }));
    if (safeList.length === 0) return { ok: true, expenses: [] };

    commitGymState((prev) => {
      const prevList = Array.isArray(prev.gymExpenses) ? prev.gymExpenses : [];
      const ids = new Set(safeList.map((e) => e.id));
      return {
        ...prev,
        gymExpenses: [...safeList, ...prevList.filter((e) => !ids.has(e.id))],
      };
    });

    if (!isOfflineEffective && navigator.onLine !== false && isSupabaseConfigured()) {
      const cloudRes = await upsertGymExpensesBatchInCloud(safeList);
      if (!cloudRes?.ok) {
        return { ok: false, message: cloudRes?.message || 'Error clonando en Supabase.' };
      }
      return { ok: true, expenses: cloudRes.expenses || safeList };
    }
    return { ok: true, expenses: safeList };
  };

  const handleDeleteGymExpense = async (expenseId) => {
    if (!expenseId) return { ok: false };
    const cancelledBy = activeUser?.nombre || staffSession?.nombre || 'Admin';
    commitGymState((prev) => ({
      ...prev,
      gymExpenses: (prev.gymExpenses || []).filter((e) => e.id !== expenseId),
    }));
    if (isValidUuid(expenseId)) {
      await syncOrQueueOperation('CANCEL_EXPENSE', {
        id: expenseId,
        expenseId,
        gym_id: activeGymId,
        cancelledBy,
      });
    } else if (!isOfflineEffective && navigator.onLine !== false && isSupabaseConfigured()) {
      await deleteGymExpenseInCloud(expenseId, activeGymId, cancelledBy);
    }
    return { ok: true };
  };

  const handleRegisterQuickCajaExpense = async (payload) => {
    const expenseId = ensureValidUuid(payload?.id);
    const normalizedPm =
      payload?.payment_method === 'transferencia' ? 'transferencia' : 'efectivo_caja';
    const shiftOk = applyServiceTransition(registerShiftExpense, {
      id: expenseId,
      concepto: payload?.concept || payload?.concepto,
      montoMXN: payload?.amount ?? payload?.montoMXN,
      category: payload?.category || 'otros',
      payment_method: normalizedPm,
      metodo: normalizedPm === 'transferencia' ? 'Transferencia' : 'Efectivo',
    });
    if (!shiftOk) {
      return { ok: false, message: 'Abre la caja del turno para registrar el gasto.' };
    }
    return handleSaveGymExpense({
      ...payload,
      id: expenseId,
      payment_method: normalizedPm,
      is_recurring: false,
    });
  };

  const handleOpenCashShift = (payload = {}) => {
    const shiftUuid = ensureValidUuid(payload?.shiftId || payload?.cloudShiftId);
    const shiftLabel = detectShiftFromDate();
    const cleanPayload = {
      ...payload,
      turno: shiftLabel,
      cloudShiftId: shiftUuid,
    };
    const ok = applyServiceTransition(openCashRegisterShift, cleanPayload);
    if (ok) {
      const openerName = activeUser?.nombre || staffSession?.nombre || 'Recepción';
      const openerRole = activeUser?.rol || staffSession?.rol || 'Staff';
      const openerId = activeUser?.id || staffSession?.userId || null;
      syncOrQueueOperation(
        'OPEN_CASH_SHIFT',
        {
          id: shiftUuid,
          shiftId: shiftUuid,
          gymId: activeGymId,
          gym_id: activeGymId,
          openedByName: openerName,
          openedByRole: openerRole,
          openedById: openerId,
          shiftLabel,
          openingAmount: Number(cleanPayload.fondoInicialMXN) || 0,
        },
        () => (backendOnline ? backendSync.openCashRegister(cleanPayload) : Promise.resolve(null))
      ).then((res) => {
        if (res?.ok && res?.shiftId && res.shiftId !== shiftUuid) {
          commitGymState((prev) => ({
            ...prev,
            cashShiftSession: {
              ...(prev.cashShiftSession || {}),
              cloudShiftId: String(res.shiftId),
            },
          }));
        }
      });
    }
  };

  const handleImportMembersBulk = async (validRows) => {
    const res = importBulkMembers(gymStateRef.current, validRows);
    commitGymState(res.state);
    showToast(res.message);
    if (res.importedCount > 0) {
      await syncOrQueueOperation(
        'IMPORT_MEMBERS',
        { members: res.importedMembers },
        () => backendSync.importMembersBulk(res.importedMembers)
      );
    }
    return {
      importedCount: res.importedCount,
      skippedCount: res.skippedCount,
      message: res.message,
    };
  };

  const triggerMissingPhoneAlertIfNeeded = useCallback((memberRecord) => {
    if (!memberRecord?.id) return;
    const latestFromState =
      (gymStateRef.current?.members || []).find((m) => m.id === memberRecord.id) || memberRecord;
    const digits = String(latestFromState.telefono || latestFromState.phone || '').replace(/\D/g, '');
    if (digits.length < 10) {
      showToastRef.current?.({
        message: `${latestFromState.nombre || latestFromState.name || 'Socio'}: sin WhatsApp registrado`,
        variant: 'warning',
        durationMs: 4000,
        actionLabel: 'Agregar WhatsApp',
        onAction: () => setMissingPhoneAlertMember(latestFromState),
      });
    }
  }, []);

  const handleImportExcelMembers = async (parsedResult) => {
    const incoming = Array.isArray(parsedResult?.members) ? parsedResult.members : [];
    if (incoming.length === 0) {
      showToast('El archivo Excel no contiene socios para importar.');
      return { ok: false, summary: 'Archivo vacío.', cloudOk: false };
    }

    const nowIso = new Date().toISOString();
    const incomingMap = new Map(incoming.map((m) => [m.id, { ...m, updated_at: nowIso }]));
    let updatedState = null;

    commitGymState((prev) => {
      const mergedMap = new Map((prev.members || []).map((m) => [m.id, m]));
      for (const [id, m] of incomingMap.entries()) {
        const existing = mergedMap.get(id);
        mergedMap.set(
          id,
          existing
            ? {
                ...existing,
                ...m,
                huellaId: existing.huellaId || m.huellaId || '',
                huellaTemplate: existing.huellaTemplate || m.huellaTemplate || '',
                telefono: m.telefono || existing.telefono || '',
                phone: m.phone || existing.phone || '',
                pinPortal: m.pinPortal || existing.pinPortal || '1234',
                pin: m.pin || existing.pin || '1234',
              }
            : m
        );
      }
      updatedState = {
        ...prev,
        members: Array.from(mergedMap.values()),
      };
      return updatedState;
    });

    const summary =
      parsedResult.summary ||
      `Importados ${incoming.length} socios (${parsedResult.withPhoneCount || 0} con teléfono, ${parsedResult.pendingPhoneCount || 0} pendientes de teléfono)`;

    let cloudOk = false;
    let queued = false;
    const browserOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
    if (!isOfflineEffective && browserOnline && isSupabaseConfigured()) {
      const cloudRes = await bulkUpsertMembersToCloud(incoming, updatedState || gymStateRef.current);
      cloudOk = Boolean(cloudRes?.ok);
      if (cloudRes?.ok) {
        setCloudReachable(true);
        setCloudSyncBanner({ ok: true, message: cloudRes.message });
      } else if (cloudRes?.isNetworkError) {
        setCloudReachable(false);
        const q = enqueueSyncOperation({
          gym_id: activeGymId,
          table: 'members',
          type: 'IMPORT_MEMBERS',
          payload: { id: 'excel_bulk', members: incoming, updated_at: nowIso },
          updated_at: nowIso,
        });
        setPendingSyncCount(q.length);
        queued = true;
      } else {
        setCloudSyncBanner({
          ok: false,
          code: cloudRes?.errorCode || 'SUPABASE',
          message: cloudRes?.message || 'Error al subir Excel a Supabase.',
        });
      }
    } else if (isSupabaseConfigured()) {
      const q = enqueueSyncOperation({
        gym_id: activeGymId,
        table: 'members',
        type: 'IMPORT_MEMBERS',
        payload: { id: 'excel_bulk', members: incoming, updated_at: nowIso },
        updated_at: nowIso,
      });
      setPendingSyncCount(q.length);
      queued = true;
    }

    showToast(summary);
    return { ok: true, summary, cloudOk, queued };
  };

  const handleQuickSaveMemberPhone = async ({ member, phone, pin = '1234' }) => {
    if (!member?.id) return { ok: false, message: 'Socio inválido.' };
    const cleanPhone = normalizePhone(phone);
    if (cleanPhone.length < 10) {
      return { ok: false, message: 'El WhatsApp debe tener exactamente 10 dígitos.' };
    }
    const cleanPin = /^\d{4}$/.test(String(pin || '').trim()) ? String(pin).trim() : '1234';
    const nowIso = new Date().toISOString();
    let updatedMemberRecord = {
      ...member,
      telefono: cleanPhone,
      phone: cleanPhone,
      pinPortal: cleanPin,
      pin: cleanPin,
      updated_at: nowIso,
    };

    setIsSavingMissingPhone(true);
    try {
      commitGymState((prev) => ({
        ...prev,
        members: (prev.members || []).map((m) =>
          m.id === member.id ? (updatedMemberRecord = { ...m, ...updatedMemberRecord }) : m
        ),
      }));

      const browserOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
      if (!isOfflineEffective && browserOnline && isSupabaseConfigured()) {
        const cloudRes = await updateMemberPhoneInCloud({
          memberId: member.id,
          gymId: member.gym_id || activeGymId,
          phone: cleanPhone,
          pin: cleanPin,
          member: updatedMemberRecord,
        });
        if (!cloudRes?.ok) {
          if (cloudRes?.isNetworkError) {
            setCloudReachable(false);
            const q = enqueueSyncOperation({
              gym_id: activeGymId,
              table: 'members',
              type: 'UPDATE_MEMBER',
              payload: {
                ...updatedMemberRecord,
                member: updatedMemberRecord,
                updated_at: nowIso,
              },
              updated_at: nowIso,
            });
            setPendingSyncCount(q.length);
          } else {
            setCloudSyncBanner({
              ok: false,
              code: cloudRes?.errorCode || 'SUPABASE',
              message: cloudRes?.message || 'Error guardando WhatsApp en Supabase.',
            });
            showToast({
              message: `Error Supabase: ${cloudRes?.message || 'No se pudo guardar WhatsApp.'}`,
              variant: 'error',
              durationMs: 5000,
            });
            return { ok: false, message: cloudRes?.message };
          }
        } else {
          setCloudReachable(true);
        }
      } else if (isSupabaseConfigured()) {
        const q = enqueueSyncOperation({
          gym_id: activeGymId,
          table: 'members',
          type: 'UPDATE_MEMBER',
          payload: {
            ...updatedMemberRecord,
            member: updatedMemberRecord,
            updated_at: nowIso,
          },
          updated_at: nowIso,
        });
        setPendingSyncCount(q.length);
      }

      if (missingPhoneAlertMember?.id === member.id) {
        setMissingPhoneAlertMember(null);
      }
      showToast(
        `WhatsApp ${cleanPhone} guardado para ${updatedMemberRecord.nombre || 'Socio'} (PIN ${cleanPin}).`
      );
      return { ok: true, member: updatedMemberRecord };
    } finally {
      setIsSavingMissingPhone(false);
    }
  };

  const applyServiceTransition = (fn, payload) => {
    try {
      const { state: nextState, message } = fn(gymStateRef.current, payload);
      commitGymState(nextState);
      if (message) showToast(message);
      return nextState;
    } catch (err) {
      showToast(err?.message || 'No se pudo completar la operación.');
      return null;
    }
  };

  const handleSaveMachine = (payload) => {
    const exists = gymState.machines.some((m) => m.id === payload.id);
    const nextState = applyServiceTransition(saveGymMachine, payload);
    const savedMachine = nextState?.machines?.find((m) => m.id === payload.id) || payload;
    if (nextState && isSupabaseConfigured() && !isOfflineEffective) {
      upsertGymMachineInCloud(savedMachine, activeGymId).catch(() => {});
    }
    if (nextState && backendOnline) {
      if (exists) {
        backendSync.updateMachine(payload.id, payload);
      } else {
        backendSync.createMachine(payload);
      }
    }
  };

  const handleDeleteMachine = (machineId) => {
    const nextState = applyServiceTransition(deleteGymMachine, machineId);
    if (isSupabaseConfigured() && !isOfflineEffective) {
      deleteGymMachineInCloud(machineId, activeGymId).catch(() => {});
    }
    if (nextState && backendOnline) {
      backendSync.updateMachine(machineId, {
        estado: 'mantenimiento',
        is_active: false,
        unidadesDisponibles: 0,
      });
    }
  };

  const handleToggleMachineMaintenance = (machineId) => {
    const nextState = applyServiceTransition(toggleMachineMaintenance, machineId);
    const updated = nextState?.machines?.find((m) => m.id === machineId);
    if (updated && isSupabaseConfigured() && !isOfflineEffective) {
      upsertGymMachineInCloud(updated, activeGymId).catch(() => {});
    }
    if (updated && backendOnline) {
      backendSync.updateMachine(machineId, {
        estado: updated.estado,
        unidadesDisponibles: updated.unidadesDisponibles,
      });
    }
  };

  const handleAdjustMachineUnits = (machineId, delta) => {
    const nextState = applyServiceTransition((s) => adjustMachineAvailableUnits(s, machineId, delta));
    const updated = nextState?.machines?.find((m) => m.id === machineId);
    if (updated && isSupabaseConfigured() && !isOfflineEffective) {
      upsertGymMachineInCloud(updated, activeGymId).catch(() => {});
    }
    if (updated && backendOnline) {
      backendSync.updateMachine(machineId, {
        estado: updated.estado,
        unidadesDisponibles: updated.unidadesDisponibles,
      });
    }
  };

  const handleUpdateMachineOccupancy = (machineId, pct) => {
    const { state: nextState } = updateMachineBaseOccupancy(gymStateRef.current, machineId, pct);
    commitGymState(nextState);
    if (backendOnline) {
      backendSync.updateMachine(machineId, { ocupacionEstimada: pct });
    }
  };

  const handleSimulateCheckIn = ({
    memberId,
    huellaId,
    method,
    direction = 'entry',
    checkinId = '',
  }) => {
    const { state: nextState, result } = validateTurnstileAccess(gymStateRef.current, {
      memberId,
      huellaId,
      method,
      direction,
      checkinId,
    });
    commitGymState(nextState);

    if (result.isExit) {
      if (result.message) showToast(result.message);
      if (backendOnline) {
        backendSync.checkout({ memberId: result.memberId || memberId, huellaId });
      }
      return result;
    }

    const resolvedMember =
      result.checkinDisplay?.member ||
      (result.memberId
        ? (nextState.members || []).find((m) => m.id === result.memberId)
        : null);
    const enrichedMember = resolvedMember ? enrichMember(resolvedMember) : null;
    if (enrichedMember || result.checkinDisplay) {
      broadcastJsoCheckinDisplay({
        memberId: result.memberId || enrichedMember?.id || '',
        nombre: enrichedMember?.nombre || 'Socio',
        foto: enrichedMember?.fotoUrl || '',
        plan: enrichedMember?.tarifaHabitual || 'Mensualidad',
        diasRestantes: enrichedMember?.diasRestantes ?? 0,
        status: result.allowed ? 'granted' : 'denied',
        motivo:
          result.checkinDisplay?.detalle ||
          result.message ||
          (result.allowed ? 'Acceso concedido' : 'Membresía vencida'),
        timestamp: Date.now(),
      });
    }

    if (result.allowed) {
      const latestLog = nextState.accessLogs?.[0] || null;
      const nowMex = getMexicoDateTimeParts();
      syncOrQueueOperation(
        'CHECKIN_MEMBER',
        {
          id: ensureValidUuid(checkinId || latestLog?.id),
          memberId: result.memberId || memberId,
          nombre: enrichedMember?.nombre || latestLog?.nombre || 'Socio',
          franjaHoraria: gymState.timeSlot,
          metodo: method || latestLog?.metodo || 'Check-in Manual / Huella',
          motivo: latestLog?.motivo || 'Acceso concedido',
          permitido: true,
          fecha: latestLog?.fecha || nowMex.fecha,
          hora: latestLog?.hora || nowMex.hora,
          memberSnapshot: resolvedMember,
          updated_at: new Date().toISOString(),
        },
        () => backendSync.checkinMember(result.memberId || memberId, gymState.timeSlot)
      );
      if (nextState.gymConfig?.mostrarPantallazo !== false && result.checkinDisplay) {
        showAutoClearingSplash(result.checkinDisplay, 4000);
      }
      triggerMissingPhoneAlertIfNeeded(resolvedMember);
    }

    return result;
  };
  handleSimulateCheckInRef.current = handleSimulateCheckIn;

  const handlePhysicalFingerprintCheckIn = async ({ preCapturedSample = '', signal } = {}) => {
    const activeMembersWithTemplates = (scopedMembers || [])
      .filter((m) => Boolean(m.huellaTemplate || m.fingerprint_template))
      .map((m) => {
        const enriched = enrichMember(m);
        const graceLimit = Number(gymStateRef.current?.graceDaysLimit) || 1;
        const graceEnabled = Boolean(gymStateRef.current?.graceRuleEnabled);
        const isAllowed =
          enriched.estadoVencimiento !== 'vencido' ||
          (graceEnabled && enriched.diasVencido <= graceLimit);
        const tpl = m.huellaTemplate || m.fingerprint_template || '';
        return {
          id: m.id,
          memberId: m.id,
          huellaId: m.huellaId || '',
          allowed: isAllowed,
          fingerprint_template: tpl,
          template: tpl,
        };
      });

    // 1) Intentar primero contra el Conector PC local (http://127.0.0.1:5000/fingerprint/identify)
    const bridgeVer = await identifyBridgeFingerprint({
      sample: preCapturedSample,
      templates: activeMembersWithTemplates,
      openGate: true,
      signal,
    });

    if (bridgeVer?.aborted) {
      return {
        ok: false,
        allowed: false,
        aborted: true,
        message: 'Lectura cancelada.',
      };
    }

    if (bridgeVer?.pendingNativeTouch) {
      if (!userOverrodeAutoRef.current) {
        setAutoCheckinEnabled(true);
      }
      return {
        ok: true,
        allowed: false,
        pendingNativeTouch: true,
        message: bridgeVer.message,
      };
    }

    if (bridgeVer?.ok) {
      if (bridgeVer.matched && bridgeVer.memberId) {
        const { state: nextState, result } = validateTurnstileAccess(gymStateRef.current, {
          memberId: bridgeVer.memberId,
          method: 'DigitalPersona U.are.U 4500 (Conector PC)',
          direction: 'auto',
        });
        commitGymState(nextState);
        if (!result.isExit) {
          const resolved =
            result.checkinDisplay?.member ||
            (nextState.members || []).find((m) => m.id === (result.memberId || bridgeVer.memberId));
          const enriched = resolved ? enrichMember(resolved) : null;
          broadcastJsoCheckinDisplay({
            memberId: result.memberId || bridgeVer.memberId || '',
            nombre: enriched?.nombre || 'Socio',
            foto: enriched?.fotoUrl || '',
            plan: enriched?.tarifaHabitual || 'Mensualidad',
            diasRestantes: enriched?.diasRestantes ?? 0,
            status: result.allowed ? 'granted' : 'denied',
            motivo:
              result.checkinDisplay?.detalle ||
              result.message ||
              (result.allowed ? 'Acceso concedido' : 'Membresía vencida'),
            timestamp: Date.now(),
          });
        }
        if (
          result.allowed &&
          !result.isExit &&
          nextState.gymConfig?.mostrarPantallazo !== false &&
          result.checkinDisplay
        ) {
          showAutoClearingSplash(result.checkinDisplay, 4500);
        }
        if (result.allowed && !result.isExit) {
          const matchedMember =
            result.checkinDisplay?.member ||
            (nextState.members || []).find((m) => m.id === (result.memberId || bridgeVer.memberId));
          const latestLog = nextState.accessLogs?.[0] || null;
          syncOrQueueOperation('CHECKIN_MEMBER', {
            id: ensureValidUuid(latestLog?.id),
            memberId: result.memberId || bridgeVer.memberId,
            nombre: matchedMember?.nombre || 'Socio',
            metodo: 'DigitalPersona U.are.U 4500 (Conector PC)',
            permitido: true,
            memberSnapshot: matchedMember,
            updated_at: new Date().toISOString(),
          });
          triggerMissingPhoneAlertIfNeeded(matchedMember);
        }
        return { ok: true, ...result, gateOpened: Boolean(bridgeVer.gateOpened) };
      }
      const unrecognizedMsg = 'Huella no reconocida — apoya el dedo plano y firme de nuevo';
      broadcastJsoCheckinDisplay({
        memberId: '',
        nombre: 'Huella no reconocida',
        motivo: 'Torniquete cerrado · Apoya el dedo plano y firme de nuevo.',
        status: 'unknown',
        timestamp: Date.now(),
      });
      setAutoUnrecognizedAlert(unrecognizedMsg);
      setTimeout(() => setAutoUnrecognizedAlert(''), 3000);
      return {
        ok: false,
        allowed: false,
        unrecognized: true,
        message: unrecognizedMsg,
      };
    }

    if (!bridgeVer?.unreachable) {
      return {
        ok: false,
        allowed: false,
        message: bridgeVer?.error || 'No se pudo validar la huella en U.are.U 4500.',
      };
    }

    if (!backendOnline) {
      return {
        ok: false,
        allowed: false,
        message:
          'Abre el programa J$O Recepción en Windows para leer huellas con DigitalPersona U.are.U 4500.',
      };
    }

    const apiRes = await backendSync.checkinWithPhysicalReader({
      franjaHoraria: gymState.timeSlot,
      timeoutMs: 25000,
      signal,
    });

    if (!apiRes) {
      return {
        ok: false,
        allowed: false,
        message: 'No se pudo conectar con el lector DigitalPersona.',
      };
    }

    if (apiRes.aborted) {
      return {
        ok: false,
        allowed: false,
        aborted: true,
        message: 'Lectura cancelada.',
      };
    }

    if (!apiRes.ok) {
      return {
        ok: false,
        allowed: false,
        message:
          apiRes?.error?.message ||
          apiRes?.mensaje ||
          'No se pudo conectar con el lector DigitalPersona.',
      };
    }

    if (apiRes.member?.id) {
      const scanDir =
        apiRes.direction === 'exit'
          ? 'exit'
          : apiRes.direction === 'entry'
          ? 'entry'
          : 'auto';
      const { state: nextState, result } = validateTurnstileAccess(gymStateRef.current, {
        memberId: apiRes.member.id,
        method: 'DigitalPersona U.are.U 4500',
        direction: scanDir,
      });
      commitGymState(nextState);
      if (
        result.allowed &&
        !result.isExit &&
        nextState.gymConfig?.mostrarPantallazo !== false &&
        result.checkinDisplay
      ) {
        setSplashDisplay(result.checkinDisplay);
      }
      if (result.allowed && !result.isExit) {
        const matchedMember =
          result.checkinDisplay?.member ||
          (nextState.members || []).find((m) => m.id === (result.memberId || apiRes.member.id));
        triggerMissingPhoneAlertIfNeeded(matchedMember);
      }
      return { ok: true, ...result };
    }

    return {
      ok: false,
      allowed: false,
      message: apiRes.motivo || 'No se pudo validar la huella en el lector DigitalPersona.',
    };
  };

  const handleDetectUsbPorts = async () => {
    if (backendOnline) {
      const apiRes = await backendSync.detectUsbPorts();
      if (apiRes?.ok && Array.isArray(apiRes.ports)) {
        showToast(
          apiRes.ports.length > 0
            ? `${apiRes.ports.length} puerto(s) COM real(es) detectado(s).`
            : '0 puertos COM físicos detectados en el equipo.'
        );
        return apiRes.ports;
      }
    }
    showToast('Hardware local no detectado en este equipo.');
    return [];
  };

  const handleSaveUsbPort = async (puerto) => {
    try {
      const res = saveUsbReaderPort(gymStateRef.current, { puerto });
      commitGymState(res.state);
      showToast(res.message);
      if (backendOnline) {
        await backendSync.updateGym({ usbReader: res.usbReader });
      }
      return res.usbReader;
    } catch (err) {
      showToast(err?.message || 'No se pudo guardar el puerto USB.');
      return null;
    }
  };

  const handleTestUsbReader = async (puerto) => {
    let backendResult = null;
    if (backendOnline) {
      backendResult = await backendSync.testUsbReader(puerto);
    }
    const res = testUsbReaderConnection(gymStateRef.current, { puerto, backendResult });
    commitGymState(res.state);
    showToast(res.message);
    return res.usbReader;
  };

  const handleSaveTurnstileUsbConfig = async ({
    puerto,
    baudRate,
    ventanaSegundos,
    comandoSerial,
    webhookUrl,
  }) => {
    try {
      const res = saveTurnstileUsbConfig(gymStateRef.current, { puerto, baudRate, ventanaSegundos });
      const prevHw = res.state.gymConfig?.hardwareConfig || {};
      const nextHw = {
        ...prevHw,
        accessHardware: {
          ...(prevHw.accessHardware || {}),
          portOrEndpoint: puerto || prevHw.accessHardware?.portOrEndpoint || 'COM5',
          baudRate: Number(baudRate) || prevHw.accessHardware?.baudRate || 9600,
          serialCommand: comandoSerial || prevHw.accessHardware?.serialCommand || 'OPEN',
          ipWebhookUrl:
            webhookUrl !== undefined
              ? webhookUrl
              : prevHw.accessHardware?.ipWebhookUrl || '',
          openSeconds: Number(ventanaSegundos) || prevHw.accessHardware?.openSeconds || 5,
        },
      };
      const mergedState = {
        ...res.state,
        gymConfig: {
          ...res.state.gymConfig,
          turnstileUsb: {
            ...(res.state.gymConfig?.turnstileUsb || {}),
            ...(comandoSerial ? { comandoSerial } : {}),
            ...(webhookUrl !== undefined ? { webhookUrl } : {}),
          },
          hardwareConfig: nextHw,
        },
      };
      saveHardwareConfig(nextHw);
      commitGymState(mergedState);
      showToast(res.message);
      if (!isOfflineEffective && isSupabaseConfigured()) {
        saveGymHardwareConfigToCloud(activeGymId, nextHw).catch(() => {});
      }
      if (backendOnline) {
        await backendSync.updateGym({ turnstileUsb: mergedState.gymConfig.turnstileUsb });
      }
      return mergedState.gymConfig.turnstileUsb;
    } catch (err) {
      showToast(err?.message || 'No se pudo guardar configuración del torniquete.');
      return null;
    }
  };

  const handleTestTurnstileUsb = async ({ puerto, baudRate, ventanaSegundos } = {}) => {
    let backendResult = null;
    if (backendOnline) {
      backendResult = await backendSync.testTurnstileUsb({
        puerto,
        baudRate,
        ventanaSegundos,
      });
    }
    const res = testTurnstileUsbConnection(gymStateRef.current, {
      puerto,
      baudRate,
      ventanaSegundos,
      backendResult,
    });
    commitGymState(res.state);
    showToast(res.message);
    return res.turnstileUsb;
  };

  const handleSaveManualCoachRoutine = (payload) => {
    const res = applyServiceTransition(saveManualCoachRoutine, payload);
    if (res && payload.memberId && isSupabaseConfigured() && !isOfflineEffective) {
      const updatedMember = (gymStateRef.current?.members || []).find(
        (m) => m.id === payload.memberId
      );
      if (updatedMember) {
        upsertMemberToCloud(updatedMember, gymStateRef.current).catch(() => {});
      }
    }
    if (res && backendOnline) {
      backendSync.saveManualCoachRoutine(payload);
    }
    return Boolean(res);
  };

  const handleSaveMemberRoutine = async (payload, options = {}) => {
    const resolveIds = Array.isArray(options?.resolveRequestIds)
      ? options.resolveRequestIds.filter(Boolean)
      : [];

    const mergeRoutineIntoList = (list = [], nextRow) => {
      const nextId = String(nextRow?.id || '').trim();
      const filtered = (Array.isArray(list) ? list : []).filter((r) => {
        if (!r) return false;
        if (nextId && r.id) return String(r.id) !== nextId;
        if (nextRow.is_general) return true;
        return r.is_general || String(r.member_id || '') !== String(nextRow.member_id || '');
      });
      return [nextRow, ...filtered];
    };

    if (isSupabaseConfigured() && !isOfflineEffective) {
      const cloudRes = await upsertMemberRoutineInCloud(payload, activeGymId);
      if (!cloudRes?.ok) {
        const errMsg = cloudRes?.message || 'Error guardando rutina en Supabase.';
        showToast({ message: errMsg, variant: 'error', durationMs: 4500 });
        return { ok: false, routine: cloudRes?.routine, message: errMsg };
      }

      const savedRoutine = cloudRes.routine;
      let clearedMemberRoutineObj = null;
      const isCoachOrAdminSave =
        !payload.is_general &&
        Boolean(payload.member_id) &&
        String(payload.last_modified_by || '').trim().toLowerCase() !== 'member';

      if (isCoachOrAdminSave) {
        try {
          const currentMemberRow = (gymStateRef.current?.members || []).find(
            (m) => String(m?.id || '') === String(payload.member_id)
          );
          const flagRes = await clearMemberCustomWeekFlagInCloud({
            memberId: String(payload.member_id),
            gymId: activeGymId,
            existingRoutine: currentMemberRow?.routine || null,
          });
          clearedMemberRoutineObj = flagRes?.routine || null;
        } catch {
          // non-blocking: Realtime en /mi-gym también apaga useCustomWeek si RLS impide update directo
        }
      }

      commitGymState((prev) => ({
        ...prev,
        memberRoutines: mergeRoutineIntoList(prev.memberRoutines || [], savedRoutine),
        ...(clearedMemberRoutineObj && payload.member_id
          ? {
              members: (prev.members || []).map((m) =>
                String(m?.id || '') === String(payload.member_id)
                  ? { ...m, routine: clearedMemberRoutineObj }
                  : m
              ),
            }
          : {}),
        ...(resolveIds.length > 0
          ? {
              frequencyRequests: (prev.frequencyRequests || []).map((req) =>
                resolveIds.includes(req.id)
                  ? { ...req, status: 'atendida', estado: 'atendida' }
                  : req
              ),
            }
          : {}),
      }));

      if (resolveIds.length > 0) {
        await Promise.all(
          resolveIds.map((rid) =>
            resolveCoachRequestInCloud({ id: rid, status: 'atendida', gymId: activeGymId })
          )
        );
      }

      const okMsg =
        cloudRes.message ||
        (payload.is_general
          ? 'Rutina General guardada en public.member_routines.'
          : 'Rutina personalizada guardada en public.member_routines.');
      showToast(okMsg);
      return { ok: true, routine: savedRoutine, message: okMsg };
    }

    const failMsg = 'Se requiere conexión a Supabase para guardar rutinas en public.member_routines.';
    showToast({ message: failMsg, variant: 'error', durationMs: 4000 });
    return { ok: false, message: failMsg };
  };

  const handleOpenSecondMonitor = () => {
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('view', 'monitor');
      if (isNativeWebView2()) {
        try {
          window.chrome.webview.postMessage({
            type: 'OPEN_SECOND_MONITOR',
            url: url.toString(),
          });
          return;
        } catch {
          // fallback below
        }
      }
      const popup = window.open(url.toString(), 'gymflow_second_monitor');
      if (!popup) {
        setMonitorMode(true);
      }
    } else {
      setMonitorMode(true);
    }
  };

  const handleStaffAuthSuccess = ({ session, user, gym, nextState }) => {
    if (nextState) {
      commitGymState(nextState);
    } else if (user) {
      commitGymState((prev) => applyAuthenticatedStaffSession(prev, { user, gym }).state);
    }
    const resolvedGymId = resolveCanonicalGymId(gym?.gym_id || session?.gym_id || activeGymId);
    const resolvedSlug =
      resolvedGymId === 'default'
        ? 'default'
        : String(gym?.slug || resolvedGymId).trim().toLowerCase();
    setActiveTenantSlug(resolvedSlug);
    if (session?.token && typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem('jso_staff_access_token', String(session.token));
      } catch {
        // ignore storage errors
      }
    }
    setStaffSession(session);
    saveOperatorLock(false);
    setOperatorLocked(false);
    setPortalMode(false);
    setLoginRouteMode(false);
    setAdminMasterRouteMode(false);
    if (typeof window !== 'undefined' && window.history?.replaceState) {
      if (/^\/(login|admin-master|mi-gym|portal)\/?$/i.test(window.location.pathname)) {
        window.history.replaceState({}, '', '/admin');
      }
    }
    showToast(`Bienvenido, ${session.nombre} (${session.rol}).`);

    if (session?.token && isSupabaseConfigured() && !isOfflineEffective) {
      const client = getSupabaseClient();
      const ensureSessionAndPull = async () => {
        try {
          if (client?.auth?.setSession && session.refreshToken) {
            await client.auth.setSession({
              access_token: String(session.token),
              refresh_token: String(session.refreshToken),
            });
          } else if (client?.auth?.getSession) {
            await client.auth.getSession();
          }
        } catch {
          // non-blocking session check
        }
        setCloudAuthSyncNonce((n) => n + 1);
        const cloudData = await pullGymDataFromCloud(resolvedGymId, {
          slug: resolvedSlug,
        }).catch(() => null);
        if (cloudData?.ok) {
          setCloudReachable(true);
          mergeCloudDataIntoState(cloudData);
          if (!cloudData.membersAuthBlocked) {
            const cntRes = await verifyCloudMembersCount(resolvedGymId).catch(() => null);
            if (cntRes?.ok) {
              setCloudSyncBanner({ ok: true, message: cntRes.message });
            }
          }
        }
      };
      void ensureSessionAndPull();
    }
  };

  const performOperatorSwitchLock = () => {
    applyServiceTransition(closeOperatorTurnAudit, {});
    saveOperatorLock(true);
    setOperatorLocked(true);
  };

  const handleLockOrSwitchOperator = () => {
    if (gymStateRef.current.cashShiftSession?.isOpen !== false) {
      setHandoverConfirmIntent('switch');
      return;
    }
    performOperatorSwitchLock();
  };

  const handleUnlockOperatorWithPin = ({ identifier, pin }) => {
    const res = switchOperatorWithPin(gymStateRef.current, { identifier, pin });
    commitGymState(res.state);
    saveOperatorLock(false);
    setOperatorLocked(false);
    if (res.user) {
      const nextSess = saveStaffSession({
        ...(staffSession || {}),
        userId: res.user.id,
        email: res.user.email || staffSession?.email || '',
        nombre: res.user.nombre,
        rol: res.user.rol,
        gym_id: res.user.gym_id || activeGymId,
        nombreGym: res.state.gymConfig?.nombreGym || staffSession?.nombreGym || '',
      });
      setStaffSession(nextSess);
    }
    showToast(res.message);
    return true;
  };

  const handleSwitchStaffUser = (payload) => {
    const nextState = applyServiceTransition(switchActiveUser, payload);
    if (!nextState) return false;
    const switchedUser = getActiveUser(nextState);
    if (switchedUser) {
      const nextSess = saveStaffSession({
        ...(staffSession || {}),
        userId: switchedUser.id,
        email: switchedUser.email || staffSession?.email || '',
        nombre: switchedUser.nombre,
        rol: switchedUser.rol,
        gym_id: switchedUser.gym_id || activeGymId,
        nombreGym: nextState.gymConfig?.nombreGym || staffSession?.nombreGym || '',
      });
      setStaffSession(nextSess);
    }
    return true;
  };

  const performStaffLogout = () => {
    void signOutStaffFromSupabase();
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem('jso_staff_access_token');
      }
    } catch {
      // ignore storage errors
    }
    clearStaffSession();
    saveOperatorLock(false);
    setOperatorLocked(false);
    setStaffSession(null);
    commitGymState((prev) => ({
      ...prev,
      activeUserId: '',
    }));
    setLocalBridgeOnline(false);
    setMonitorMode(false);
    setAdminMasterRouteMode(false);
    setLoginRouteMode(true);
    if (typeof window !== 'undefined' && window.history?.replaceState) {
      if (!/^\/admin\/?$/i.test(window.location.pathname)) {
        window.history.replaceState({}, '', '/admin');
      }
    }
    showToast('Sesión cerrada correctamente.');
  };

  const handleStaffLogout = () => {
    if (gymState.cashShiftSession?.isOpen !== false) {
      setHandoverConfirmIntent('logout');
      return;
    }
    performStaffLogout();
  };

  /** Guarda o actualiza un producto de catálogo y sincroniza con Supabase + caché local. */
  const handleSaveProduct = async (payload) => {
    const rawIncomingId = String(payload?.id || '').trim();
    const resolvedLocalId = isValidUuid(rawIncomingId)
      ? rawIncomingId
      : /^PRD-\d{1,3}$/i.test(rawIncomingId)
      ? deterministicUuidFromKey(`${resolveCanonicalGymId(activeGymId)}:${rawIncomingId}`)
      : ensureValidUuid();
    const cleanPayload = {
      ...payload,
      id: resolvedLocalId,
      gym_id: activeGymId,
      is_active: payload?.is_active !== false && payload?.activo !== false,
      activo: payload?.is_active !== false && payload?.activo !== false,
    };
    if (rawIncomingId && rawIncomingId !== resolvedLocalId) {
      commitGymState((prev) => ({
        ...prev,
        products: (prev.products || []).filter((p) => String(p.id) !== rawIncomingId),
      }));
    }
    const exists = gymState.products.some(
      (p) => p.id === cleanPayload.id || (rawIncomingId && p.id === rawIncomingId)
    );
    const ok = applyServiceTransition(saveCatalogProduct, cleanPayload);
    if (!ok) {
      return { ok: false, message: 'No se pudo guardar el producto en el estado local.' };
    }
    if (backendOnline) {
      if (exists && cleanPayload._movementType === 'Entrada de producto' && cleanPayload._addedUnits) {
        backendSync.updateProduct(cleanPayload.id, {
          sumarStock: cleanPayload._addedUnits,
          precioMXN: cleanPayload.precioMXN,
          ...(cleanPayload.costoMXN !== undefined ? { costoMXN: cleanPayload.costoMXN } : {}),
        });
      } else if (exists) {
        backendSync.updateProduct(cleanPayload.id, {
          nombre: cleanPayload.nombre,
          precioMXN: cleanPayload.precioMXN,
          stock: cleanPayload.stock,
          imagenUrl: cleanPayload.imagenUrl,
          ...(cleanPayload.costoMXN !== undefined ? { costoMXN: cleanPayload.costoMXN } : {}),
        });
      } else {
        backendSync.createProduct(cleanPayload);
      }
    }
    if (!isOfflineEffective && navigator.onLine !== false && isSupabaseConfigured()) {
      const cloudRes = await upsertProductToCloud(cleanPayload, activeGymId);
      if (!cloudRes?.ok) {
        const errMsg = cloudRes?.message || 'No se pudo guardar el producto en Supabase.';
        showToast(errMsg, { variant: 'error' });
        return { ok: false, message: errMsg };
      }
      if (cloudRes?.product) {
        if (cloudRes.product.id && cloudRes.product.id !== cleanPayload.id) {
          commitGymState((prev) => ({
            ...prev,
            products: (prev.products || []).filter((p) => String(p.id) !== cleanPayload.id),
          }));
        }
        applyServiceTransition(saveCatalogProduct, cloudRes.product);
      }
      showToast(`Producto "${cleanPayload.nombre}" guardado en tienda.`);
    } else {
      showToast(`Producto "${cleanPayload.nombre}" guardado localmente.`);
    }
    return { ok: true };
  };

  /** Elimina un producto (o aplica borrado lógico `is_active = false` si tiene historial de ventas). */
  const handleDeleteProduct = async (product) => {
    const targetId = typeof product === 'string' ? product : product?.id;
    const targetName = typeof product === 'object' ? product?.nombre : targetId;
    if (!targetId) return { ok: false, message: 'Producto sin ID.' };

    let softDeleted = false;
    if (!isOfflineEffective && navigator.onLine !== false && isSupabaseConfigured()) {
      const cloudRes = await deleteOrDeactivateProductInCloud(targetId, activeGymId);
      if (cloudRes && !cloudRes.ok) {
        showToast(cloudRes.message || 'No se pudo eliminar el producto en la nube.', {
          variant: 'error',
        });
        return { ok: false, message: cloudRes.message };
      }
      softDeleted = Boolean(cloudRes?.softDeleted);
    }

    const ok = applyServiceTransition(deleteCatalogProduct, targetId, { softDelete: softDeleted });
    if (!ok) {
      return { ok: false, message: 'No tienes permiso o no se pudo eliminar localmente.' };
    }
    showToast(
      softDeleted
        ? `"${targetName}" ocultado de la tienda (conserva su historial de ventas).`
        : `"${targetName}" eliminado de la tienda.`
    );
    return { ok: true, softDeleted };
  };

  /** Registra venta POS (productos + mensualidades pendientes) con sincronización offline-first. */
  const handleCompletePosSale = (payload) => {
    const posTxUuid = ensureValidUuid(payload?.txId);
    const activeShiftId = gymStateRef.current?.cashShiftSession?.cloudShiftId || null;
    const ok = applyServiceTransition(completePosSale, { ...payload, txId: posTxUuid });
    if (ok) {
      const allItems = payload.items || [];
      const catalogItems = allItems.filter(
        (it) => it?.type !== 'membership' && !it?.isMembership
      );
      const membershipItems = allItems.filter(
        (it) => it?.type === 'membership' || it?.isMembership
      );
      if (catalogItems.length > 0) {
        const nowSaleIso = new Date().toISOString();
        const saleMexParts = getMexicoDateTimeParts(nowSaleIso);
        const collectorName = activeUser?.nombre || staffSession?.nombre || 'Admin';
        const collectorRole = activeUser?.rol || staffSession?.rol || 'Admin';
        syncOrQueueOperation(
          'POS_SALE',
          {
            id: posTxUuid,
            gym_id: activeGymId,
            shift_id: activeShiftId,
            items: catalogItems,
            metodo: payload.method,
            totalMXN: catalogItems.reduce(
              (s, it) => s + Number(it.subtotal || it.price * it.qty || 0),
              0
            ),
            collected_by_name: collectorName,
            collected_by_role: collectorRole,
            fecha: saleMexParts.fecha,
            hora: saleMexParts.hora,
            updated_at: nowSaleIso,
          },
          () => backendSync.posSale(catalogItems, payload.method)
        );
      }
      membershipItems.forEach((mItem) => {
        if (!mItem.memberId) return;
        const updatedM = (ok.members || []).find((m) => m.id === mItem.memberId);
        const nowRenewIso = new Date().toISOString();
        const renewMexParts = getMexicoDateTimeParts(nowRenewIso);
        const collectorName = activeUser?.nombre || staffSession?.nombre || 'Admin';
        const collectorRole = activeUser?.rol || staffSession?.rol || 'Admin';
        const renewPayload = {
          id: ensureValidUuid(),
          gym_id: activeGymId,
          memberId: mItem.memberId,
          feeType: mItem.planName || mItem.planId || 'Mensualidad',
          amount: Number(mItem.amount ?? mItem.precioMXN) || 0,
          method: payload.method || mItem.paymentMethod || 'Efectivo',
          collected_by_name: collectorName,
          collected_by_role: collectorRole,
          memberSnapshot: updatedM || null,
          fecha: renewMexParts.fecha,
          hora: renewMexParts.hora,
          updated_at: nowRenewIso,
        };
        syncOrQueueOperation('RENEW_MEMBER', renewPayload, () =>
          backendSync.renewMember(mItem.memberId, renewPayload)
        );
      });

      if (membershipItems.length > 0) {
        const currentCartSnapshot = Array.isArray(posCartRef.current) ? posCartRef.current : [];
        const enrichedMemberships = membershipItems.map((mItem) => {
          const cartMatch = currentCartSnapshot.find(
            (c) =>
              (c?.productId && c.productId === mItem.productId) ||
              (c?.memberId && mItem.memberId && String(c.memberId) === String(mItem.memberId))
          );
          const resolvedId = mItem.memberId || cartMatch?.memberId || mItem.memberData?.id || null;
          const updatedMember =
            (resolvedId && (ok.members || []).find((m) => String(m.id) === String(resolvedId))) ||
            mItem.memberData ||
            cartMatch?.memberData ||
            null;
          const memberName =
            mItem.memberName ||
            cartMatch?.memberName ||
            updatedMember?.nombre ||
            updatedMember?.name ||
            String(mItem.nombre || '').replace(/^Membres[ií]a\s+[^-]+-\s*/i, '').trim() ||
            'Socio';
          const memberPhone =
            mItem.memberPhone ||
            cartMatch?.memberPhone ||
            updatedMember?.telefono ||
            updatedMember?.phone ||
            '';
          const memberPin = resolveMemberPortalPin({
            ...(updatedMember || {}),
            pinPortal:
              mItem.memberPin ||
              cartMatch?.memberPin ||
              updatedMember?.pinPortal ||
              updatedMember?.pin,
          });
          const planLabel =
            mItem.planLabel ||
            cartMatch?.planLabel ||
            mItem.planName ||
            mItem.planId ||
            'Mensualidad General';
          const amount =
            Number(mItem.amount ?? mItem.precioMXN ?? cartMatch?.amount ?? cartMatch?.precioMXN) || 0;
          const method =
            payload.method || mItem.method || mItem.paymentMethod || cartMatch?.method || 'Efectivo';
          const isNewMember = Boolean(mItem.isNewMember || cartMatch?.isNewMember);
          const cleanStartISO = String(
            mItem.startDate || cartMatch?.startDate || getMexicoDateString()
          )
            .trim()
            .slice(0, 10);
          const startDate = /^\d{4}-\d{2}-\d{2}$/.test(cleanStartISO)
            ? cleanStartISO
            : getMexicoDateString();
          const validUntil =
            String(updatedMember?.expiry_date || updatedMember?.fechaVencimiento || '')
              .trim()
              .slice(0, 10) || getMexicoDateString();

          return {
            memberId: resolvedId,
            memberName,
            memberPhone,
            memberPin,
            memberData: updatedMember,
            planLabel,
            planName: planLabel,
            amount,
            amountPaid: amount,
            method,
            paymentMethod: method,
            startDate,
            validUntil,
            phone: memberPhone,
            isNewMember,
            isRenewal: !isNewMember,
          };
        });

        const primaryMembership =
          enrichedMemberships.find((x) => x.isNewMember) || enrichedMemberships[0];
        if (primaryMembership) {
          const waBundle = buildPortalAccessWhatsApp({
            member: {
              ...(primaryMembership.memberData || {}),
              id: primaryMembership.memberId,
              nombre: primaryMembership.memberName,
              telefono: primaryMembership.memberPhone,
              pinPortal: primaryMembership.memberPin,
            },
            pin: primaryMembership.memberPin,
            gymConfig: gymStateRef.current?.gymConfig,
            planName: primaryMembership.planName,
            amountPaid: primaryMembership.amountPaid,
            paymentMethod: primaryMembership.paymentMethod,
            startDate: primaryMembership.startDate,
            validUntil: primaryMembership.validUntil,
            isRenewal: primaryMembership.isRenewal,
          });
          setCopiedWelcomeMsg(false);
          setRoutineRequestNote('');
          setIsSendingRoutineRequest(false);
          setRoutineRequestSentDone(false);
          setRoutineRequestError('');
          setConfirmedMembershipModal({
            ...primaryMembership,
            pin: waBundle.pin,
            portalUrl: waBundle.portalUrl,
            plainText: waBundle.plainText,
            waLink: waBundle.waLink,
          });
        }
      }
    }
    return ok;
  };

  const handleRequestRoutineRenewalFromModal = async () => {
    if (!confirmedMembershipModal || isSendingRoutineRequest || routineRequestSentDone) return;
    setIsSendingRoutineRequest(true);
    setRoutineRequestError('');
    try {
      const reqId = `CREQ-${Date.now()}`;
      const noteText =
        String(routineRequestNote || '').trim() || 'Pagó renovación, cambiar rutina';
      const payload = {
        id: reqId,
        gymId: activeGymId,
        memberId: String(confirmedMembershipModal.memberId || ''),
        memberName: String(confirmedMembershipModal.memberName || 'Socio'),
        memberPhone: String(
          confirmedMembershipModal.phone || confirmedMembershipModal.memberPhone || ''
        ),
        coachId: null,
        coachName: '',
        requestType: 'Renovación de rutina',
        notes: noteText,
        direction: 'member_to_coach',
        bypassCooldown: true,
      };
      let savedReq = {
        id: reqId,
        gym_id: activeGymId,
        memberId: payload.memberId,
        member_id: payload.memberId,
        memberNombre: payload.memberName,
        member_name: payload.memberName,
        memberPhone: payload.memberPhone,
        member_phone: payload.memberPhone,
        coachId: '',
        coach_id: '',
        coachName: '',
        coach_name: '',
        direction: 'member_to_coach',
        request_type: 'Renovación de rutina',
        requestType: 'Renovación de rutina',
        nota: noteText,
        notes: noteText,
        status: 'pending',
        estado: 'pending',
        created_at: new Date().toISOString(),
        createdAt: new Date().toISOString(),
      };
      if (isSupabaseConfigured() && !isOfflineEffective) {
        const res = await createCoachRequestInCloud(payload);
        if (!res?.ok) {
          setRoutineRequestError(res?.message || 'No se pudo enviar la solicitud al coach.');
          return;
        }
        if (res.request) savedReq = res.request;
      }
      commitGymState((prev) => ({
        ...prev,
        frequencyRequests: [
          savedReq,
          ...(prev.frequencyRequests || []).filter((r) => r?.id !== savedReq.id),
        ],
      }));
      setRoutineRequestSentDone(true);
      showToast('Solicitud de renovación de rutina enviada al Coach.');
    } catch (err) {
      setRoutineRequestError(err?.message || 'Error al solicitar renovación de rutina.');
    } finally {
      setIsSendingRoutineRequest(false);
    }
  };

  /** Envía un concepto pendiente de mensualidad al ticket activo de Caja (sin registrar pago aún). */
  const pushMembershipToTicketAndOpenCaja = ({
    nombre,
    precioMXN,
    amount,
    metodo,
    method,
    memberId,
    memberName,
    memberPhone,
    memberPin,
    memberData = null,
    planId = 'Mensualidad',
    planName = 'Mensualidad',
    planLabel,
    durationDays = null,
    startDate = '',
    isNewMember = false,
  }) => {
    const amt = Math.max(0, Number(amount ?? precioMXN) || 0);
    const pm = method || metodo || 'Efectivo';
    const resolvedMemberId = memberId || memberData?.id || null;
    const resolvedMemberName =
      memberName || memberData?.nombre || memberData?.name || 'Socio';
    const resolvedMemberPhone =
      memberPhone || memberData?.telefono || memberData?.phone || '';
    const resolvedMemberPin =
      memberPin ||
      (memberData || resolvedMemberPhone ? resolveMemberPortalPin({ ...(memberData || {}), telefono: resolvedMemberPhone }) : '');
    const resolvedPlanLabel = planLabel || planName || planId || 'Mensualidad';
    const cleanStartDate = /^\d{4}-\d{2}-\d{2}$/.test(String(startDate || '').trim())
      ? String(startDate).trim().slice(0, 10)
      : getMexicoDateString();
    setPosCart((prev) => [
      ...prev,
      {
        productId: `MEM-${Date.now()}-${resolvedMemberId || 'NEW'}`,
        type: 'membership',
        isMembership: true,
        pendingMembership: true,
        isNewMember: Boolean(isNewMember),
        memberId: resolvedMemberId,
        memberName: resolvedMemberName,
        memberPhone: resolvedMemberPhone,
        memberPin: resolvedMemberPin,
        memberData,
        planId,
        planName,
        planLabel: resolvedPlanLabel,
        durationDays,
        startDate: cleanStartDate,
        nombre,
        amount: amt,
        precioMXN: amt,
        method: pm,
        paymentMethod: pm,
        metodo: pm,
        qty: 1,
        stock: 99,
      },
    ]);
    setInitialCajaTab('inventario');
    setInitialPosTab('ventas');
    setActiveTab('cash');
    showToast(`${nombre} agregado al ticket de Caja. Confirma el cobro para aplicar.`);
  };

  /** Guarda o actualiza un socio desde Recepción o desde el modal de huella no registrada. */
  const handleSaveMemberFromReception = async (payload) => {
    const isCreate = payload.isNewMember === true || !payload.id;
    const shouldQueueInitialPayment = isCreate && payload.cobrarAhora !== false;
    const savePayload = shouldQueueInitialPayment ? { ...payload, cobrarAhora: false } : payload;
    const prevStateSnapshot = gymStateRef.current;
    let ok = null;
    let directSavedMember = null;
    try {
      const {
        state: nextState,
        member: createdOrUpdatedMember,
        message,
      } = saveMemberProfile(gymStateRef.current, savePayload);
      commitGymState(nextState);
      ok = nextState;
      directSavedMember = createdOrUpdatedMember || null;
      if (message) showToast(message);
    } catch (err) {
      const errMsg = err?.message || 'No se pudo guardar el socio.';
      showToast({ message: errMsg, variant: 'error', durationMs: 5000 });
      return { ok: false, message: errMsg };
    }

    if (ok) {
      const targetMemberId = String(directSavedMember?.id || payload.id || '').trim();
      const savedMemberRecord =
        directSavedMember ||
        (targetMemberId ? (ok.members || []).find((m) => m.id === targetMemberId) || null : null);
      const explicitPin = payload.pinPortal ?? payload.pin;
      const nowUpdatedAt = payload.updated_at || new Date().toISOString();
      const mergedTemplate = String(
        savedMemberRecord?.fingerprint_template ||
          savedMemberRecord?.huellaTemplate ||
          payload.huellaTemplate ||
          ''
      ).trim();
      const rawFpId = String(
        savedMemberRecord?.fingerprint_id || savedMemberRecord?.huellaId || payload.huellaId || ''
      ).trim();
      const mergedFpId =
        rawFpId && rawFpId.toUpperCase() !== 'ACTIVA'
          ? rawFpId
          : mergedTemplate && targetMemberId
          ? targetMemberId
          : '';
      const syncedMembersList = (ok.members || []).map((m) =>
        m.id === targetMemberId
          ? {
              ...m,
              fingerprint_id: mergedFpId || m.fingerprint_id || '',
              huellaId: mergedFpId || m.huellaId || '',
            }
          : m
      );
      const syncedScopedMembers = filterCollectionByGymId(syncedMembersList, activeGymId);
      scopedMembersRef.current = syncedScopedMembers;
      const cloudMemberPayload = {
        ...payload,
        ...(savedMemberRecord || {}),
        id: targetMemberId,
        fingerprint_template: mergedTemplate,
        huellaTemplate: mergedTemplate,
        fingerprint_id: mergedFpId,
        huellaId: mergedFpId,
        updated_at: nowUpdatedAt,
      };

      if (mergedTemplate && targetMemberId) {
        syncNativeMemberTemplate({
          memberId: targetMemberId,
          memberName: savedMemberRecord?.nombre || payload.nombre || 'Socio',
          status: savedMemberRecord?.status || 'active',
          fingerprint_template: mergedTemplate,
          fingerprintId: mergedFpId || targetMemberId,
          gymId: savedMemberRecord?.gym_id || activeGymId,
        });
      }
      fingerprintService.reloadTemplates({
        gymId: activeGymId,
        members: syncedScopedMembers,
        memberFingerprints: filterCollectionByGymId(ok.memberFingerprints || [], activeGymId),
        graceRuleEnabled: Boolean(ok.graceRuleEnabled),
        graceDaysLimit: Number(ok.graceDaysLimit) || 1,
      });

      if (!isCreate && targetMemberId) {
        if (!isOfflineEffective && navigator.onLine !== false && isSupabaseConfigured()) {
          const cloudRes = await updateMemberProfileInCloud(cloudMemberPayload, ok, {
            strictUpdate: true,
          });
          if (!cloudRes?.ok) {
            if (cloudRes?.isNetworkError) {
              setCloudReachable(false);
              syncOrQueueOperation('UPDATE_MEMBER', {
                ...cloudMemberPayload,
                member: cloudMemberPayload,
              });
            } else {
              // Revertir estado local si Supabase/RLS rechazó la actualización
              commitGymState(prevStateSnapshot);
              const revertedScoped = filterCollectionByGymId(
                prevStateSnapshot?.members || [],
                activeGymId
              );
              scopedMembersRef.current = revertedScoped;
              fingerprintService.reloadTemplates({ gymId: activeGymId, members: revertedScoped });
              const errMsg = cloudRes?.message || 'Supabase rechazó la actualización del socio.';
              setCloudSyncBanner({ ok: false, message: `Error Supabase: ${errMsg}` });
              showToast({
                message: `Error Supabase: ${errMsg}`,
                variant: 'error',
                durationMs: 5000,
              });
              return { ok: false, message: errMsg };
            }
          } else {
            if (cloudRes.data) {
              const verifiedRow = hydrateMemberFromSupabaseRow(cloudRes.data);
              const reconciledMembers = (ok.members || []).map((m) =>
                String(m.id) === String(targetMemberId)
                  ? {
                      ...m,
                      ...verifiedRow,
                      expiry_date:
                        verifiedRow.expiry_date || cloudRes.data.expiry_date || m.expiry_date || null,
                      fechaVencimiento:
                        (verifiedRow.expiry_date || cloudRes.data.expiry_date || m.fechaVencimiento || '').slice(
                          0,
                          10
                        ),
                      status: cloudRes.data.status || verifiedRow.status || m.status || 'active',
                    }
                  : m
              );
              commitGymState({ ...ok, members: reconciledMembers });
              const reconciledScoped = filterCollectionByGymId(reconciledMembers, activeGymId);
              scopedMembersRef.current = reconciledScoped;
              fingerprintService.reloadTemplates({
                gymId: activeGymId,
                members: reconciledScoped,
                memberFingerprints: filterCollectionByGymId(ok.memberFingerprints || [], activeGymId),
                graceRuleEnabled: Boolean(ok.graceRuleEnabled),
                graceDaysLimit: Number(ok.graceDaysLimit) || 1,
              });
            }
            syncBridgeTemplates().catch(() => {});
            setCloudSyncBanner({
              ok: true,
              message: cloudRes.message || '✅ Socio actualizado en Supabase',
            });
          }
        } else {
          syncOrQueueOperation('UPDATE_MEMBER', {
            ...cloudMemberPayload,
            member: cloudMemberPayload,
          });
        }
      } else {
        const createdMember = savedMemberRecord;
        const createPayload = {
          id: createdMember?.id || targetMemberId,
          nombre: createdMember?.nombre || payload.nombre,
          telefono: createdMember?.telefono ?? payload.telefono,
          ...(explicitPin ? { pinPortal: explicitPin, pin: explicitPin } : {}),
          fotoUrl: payload.fotoUrl,
          huellaId: mergedFpId,
          fingerprint_id: mergedFpId,
          huellaTemplate: mergedTemplate,
          fingerprint_template: mergedTemplate,
          huellaFpHash: payload.huellaFpHash,
          huellaFormat: payload.huellaFormat,
          huellaPuertoUsb: payload.huellaPuertoUsb,
          sexo: payload.sexo,
          objetivo: payload.objetivo,
          nivel: payload.nivel,
          estaturaCm: payload.estaturaCm,
          tarifaHabitual: payload.feeType?.toLowerCase() || 'mensualidad',
          montoMXN: 0,
          metodo: payload.method?.toLowerCase() || 'efectivo',
          cobrarAhora: false,
          updated_at: createdMember?.updated_at || nowUpdatedAt,
        };

        if (!isOfflineEffective && navigator.onLine !== false && isSupabaseConfigured()) {
          const cloudRes = await insertMemberToCloud(cloudMemberPayload, ok);
          if (!cloudRes?.ok) {
            const errMsg = cloudRes?.message || 'Supabase rechazó el alta del socio.';
            if (cloudRes?.isNetworkError) {
              syncOrQueueOperation(
                'CREATE_MEMBER',
                {
                  ...createPayload,
                  member: cloudMemberPayload,
                },
                () => backendSync.createMember(createPayload)
              );
            } else {
              commitGymState(prevStateSnapshot);
              const revertedScoped = filterCollectionByGymId(
                prevStateSnapshot?.members || [],
                activeGymId
              );
              scopedMembersRef.current = revertedScoped;
              fingerprintService.reloadTemplates({ gymId: activeGymId, members: revertedScoped });
              setCloudSyncBanner({ ok: false, message: `Error Supabase: ${errMsg}` });
              showToast({
                message: `Error Supabase: ${errMsg}`,
                variant: 'error',
                durationMs: 5000,
              });
              return { ok: false, message: errMsg };
            }
          } else {
            setCloudSyncBanner({
              ok: true,
              message: cloudRes.message || '✅ Socio registrado en Supabase',
            });
            syncBridgeTemplates().catch(() => {});
            if (backendOnline) {
              backendSync.createMember(createPayload);
            }
          }
        } else {
          syncOrQueueOperation(
            'CREATE_MEMBER',
            {
              ...createPayload,
              member: cloudMemberPayload,
            },
            () => backendSync.createMember(createPayload)
          );
        }

        if (shouldQueueInitialPayment && createdMember) {
          const rawTicketPlan = payload.feeType || createdMember.tarifaHabitual || 'Mensualidad General';
          const activePlansList = normalizeMembershipPlans(
            gymStateRef.current?.gymConfig?.membershipPlans,
            gymStateRef.current?.gymConfig?.preciosPlanes
          );
          const matchedPlan = resolveMembershipPlan(rawTicketPlan, activePlansList);
          const ticketPlan = matchedPlan?.name || rawTicketPlan;
          const planPricesMap = {
            ...(gymStateRef.current?.gymConfig?.preciosPlanes || {}),
            ...buildPricesMapFromPlans(activePlansList),
          };
          const configuredPrice =
            matchedPlan?.price ??
            planPricesMap[ticketPlan] ??
            planPricesMap[rawTicketPlan] ??
            createdMember.montoHabitualMXN ??
            0;
          const rawAmt = Number(payload.amount);
          const ticketAmount = Math.max(
            1,
            Number.isFinite(rawAmt) && rawAmt >= 1 ? rawAmt : Number(configuredPrice) || 1
          );
          const ticketMethod = payload.method || 'Efectivo';
          const resolvedPinForTicket = resolveMemberPortalPin({
            ...createdMember,
            pinPortal: explicitPin || createdMember.pinPortal || createdMember.pin,
          });
          pushMembershipToTicketAndOpenCaja({
            nombre: `Membresía ${ticketPlan} - ${createdMember.nombre || payload.nombre || 'Socio'}`,
            precioMXN: ticketAmount,
            amount: ticketAmount,
            metodo: ticketMethod,
            method: ticketMethod,
            memberId: createdMember.id,
            memberName: createdMember.nombre || payload.nombre || 'Socio',
            memberPhone: createdMember.telefono || payload.telefono || '',
            memberPin: resolvedPinForTicket,
            memberData: {
              ...createdMember,
              pinPortal: resolvedPinForTicket,
              pin: resolvedPinForTicket,
            },
            planId: ticketPlan,
            planName: ticketPlan,
            planLabel: ticketPlan,
            durationDays: payload.durationDays || null,
            startDate: payload.startDate || payload.fechaInicioGym || getMexicoDateString(),
            isNewMember: true,
          });
        }
      }
    }
    return ok ? { ok: true, member: (ok.members || []).find((m) => String(m.id) === String(directSavedMember?.id || payload.id || '')) || directSavedMember || null } : false;
  };

  /** Agrega un producto escaneado al ticket activo y salta directo a Caja -> Inventario / Mostrador. */
  const handleBarcodeMatchedProduct = (product) => {
    if (!product?.id) return;
    const stockAvail = Number(product.stock) || 0;
    if (stockAvail <= 0) {
      showToast(`${product.nombre} está agotado (stock 0).`);
      return;
    }
    setPosCart((prev) => {
      const existing = prev.find((it) => it.productId === product.id);
      if (existing) {
        if (existing.qty >= stockAvail) {
          showToast(`Stock máximo alcanzado para ${product.nombre} (${stockAvail}).`);
          return prev;
        }
        return prev.map((it) =>
          it.productId === product.id ? { ...it, qty: it.qty + 1 } : it
        );
      }
      return [...prev, { productId: product.id, qty: 1 }];
    });
    setInitialCajaTab('inventario');
    setInitialPosTab('ventas');
    setActiveTab('cash');
    showToast(`Escaneado: ${product.nombre} agregado al Ticket de Venta.`);
  };

  /** Registra compra de surtido o gasto operativo en Caja con bitácora y sincronización. */
  const handleRegisterPurchaseOrExpense = (payload) => {
    const ok = applyServiceTransition(registerCajaPurchaseOrExpense, payload);
    if (ok) {
      const expenseSyncPayload = {
        ...payload,
        concepto:
          String(payload?.concepto || '').trim() ||
          `Compra / Surtido (+${Number(payload?.cantidad) || 1})`,
        montoMXN:
          payload?.montoMXN !== undefined && payload?.montoMXN !== null && payload?.montoMXN !== ''
            ? Number(payload.montoMXN)
            : (Number(payload?.cantidad) || 0) * (Number(payload?.costoUnitarioMXN) || 0),
      };
      syncOrQueueOperation('REGISTER_EXPENSE', expenseSyncPayload, () =>
        backendSync.registerExpense(expenseSyncPayload)
      );
    }
    return ok;
  };

  /** Cierra el corte de turno activo, reinicia aforo en 0, cierra rutinas abiertas y sincroniza en Supabase. */
  const handleCloseShiftCut = (options = {}) => {
    const membersBeforeClose = gymStateRef.current?.members || [];
    const activeShiftId = gymStateRef.current?.cashShiftSession?.cloudShiftId || null;
    const closedByName = activeUser?.nombre || staffSession?.nombre || 'Recepción';
    const ok = applyServiceTransition(closeShiftCut, options);
    if (ok) {
      const closedCut = Array.isArray(ok.shiftHistory) ? ok.shiftHistory[0] || null : null;
      syncOrQueueOperation(
        'CLOSE_CASH_SHIFT',
        {
          id: activeShiftId || ensureValidUuid(),
          gymId: activeGymId,
          gym_id: activeGymId,
          shiftId: activeShiftId,
          closingAmount: closedCut?.efectivoContadoMXN ?? null,
          closedByName,
          waterCountRemaining: closedCut?.aguasFisicasCierre ?? null,
          closedWithoutCount: Boolean(closedCut?.cierreSinConteoFinal),
          notes: closedCut?.notaAjuste || '',
          summaryJson: closedCut || {},
        },
        () => (backendOnline ? backendSync.closeShift() : Promise.resolve(null))
      );
      if (!isOfflineEffective && isSupabaseConfigured()) {
        closeShiftResetCloudOccupancyAndRoutines(membersBeforeClose, activeGymId).catch(() => {});
      }
    }
    return ok;
  };

  /** Ajusta un corte histórico (solo Admin) y notifica al backend si está activo. */
  const handleUpdateClosedCut = (payload) => {
    const ok = applyServiceTransition(updateClosedShiftCut, payload);
    if (ok && backendOnline) {
      backendSync.updateClosedCut(payload.cutId, {
        notaAjuste: payload.notaAjuste,
        totalNetoMXN: payload.netoMXN,
      });
    }
    return ok;
  };

  /** Anula una venta POS (solo Admin) y revierte su impacto en Supabase y backend si aplica. */
  const handleCancelPosSale = (saleId) => {
    const targetTx = (gymStateRef.current?.transactions || []).find((t) => t?.id === saleId) || null;
    const ok = applyServiceTransition(cancelPosSale, saleId);
    if (ok) {
      const targetUuid = targetTx?.cloudId || targetTx?.id || saleId;
      if (isValidUuid(targetUuid)) {
        syncOrQueueOperation(
          'CANCEL_POS_SALE',
          {
            id: targetUuid,
            txId: targetUuid,
            gym_id: activeGymId,
            cancelledBy: activeUser?.nombre || staffSession?.nombre || 'Admin',
            reason: 'Anulación desde Caja / Reportes',
            fallbackItems: Array.isArray(targetTx?.items) ? targetTx.items : [],
          },
          () => (backendOnline ? backendSync.cancelPosSale(saleId) : Promise.resolve(null))
        );
      } else if (backendOnline) {
        backendSync.cancelPosSale(saleId);
      }
    }
    return ok;
  };

  const handleOpenAdminNotification = useCallback((targetLeftTab) => {
    setActiveTab('membresias');
    setRequestedMembersLeftTab({ tab: targetLeftTab, nonce: Date.now() });
  }, []);

  const handleSaveGymConfigPatch = async (patch, options = {}) => {
    const ok = applyServiceTransition(updateGymConfig, patch);
    if (!ok) {
      throw new Error('No se pudieron validar los datos de configuración.');
    }
    if (patch?.nombreGym && staffSession) {
      const updatedSess = saveStaffSession({
        ...staffSession,
        nombreGym: ok.gymConfig?.nombreGym || patch.nombreGym,
      });
      setStaffSession(updatedSess);
    }
    saveCachedGymBranding(resolveBrandingGymId(activeGymId), {
      gym_id: resolveBrandingGymId(activeGymId),
      gym_name: ok.gymConfig?.nombreGym || 'J$O',
      tagline: ok.gymConfig?.eslogan ?? 'Gestión de Gimnasios',
      logo_url: ok.gymConfig?.logoUrl || '',
      logo_mobile_url: ok.gymConfig?.logoMobileUrl || '',
      primary_color: ok.gymConfig?.brandPrimary || '#E10600',
      accent_color: ok.gymConfig?.brandAccent || '#FFFFFF',
      bg_color: ok.gymConfig?.bgColor || '#09090B',
    });
    let cloudOk = true;
    let cloudMessage = '';
    const hasBrandPatch = BRAND_CONFIG_KEYS.some((k) => patch && k in patch);
    const hasOperationalPatch = OPERATIONAL_CONFIG_KEYS.some((k) => patch && k in patch);
    if (!isOfflineEffective && isSupabaseConfigured()) {
      if (hasBrandPatch || !hasOperationalPatch) {
        const brandRes = await saveGymBrandConfigToCloud(
          activeGymId,
          ok.gymConfig,
          ok.gymConfig?.hardwareConfig
        ).catch((err) => ({ ok: false, message: err?.message || 'Error guardando marca.' }));
        if (brandRes && brandRes.ok === false) {
          cloudOk = false;
          cloudMessage = brandRes.message || 'No se pudo sincronizar la marca en Supabase.';
        }
      }
      if (hasOperationalPatch) {
        const opRes = await saveGymOperationalConfigToCloud(activeGymId, ok.gymConfig).catch(
          (err) => ({ ok: false, message: err?.message || 'Error guardando configuración operativa.' })
        );
        if (opRes && opRes.ok === false) {
          cloudOk = false;
          cloudMessage = opRes.message || 'No se pudo sincronizar en Supabase.';
        }
      }
    }
    if (backendOnline) {
      try {
        await backendSync.updateGym({
          ...patch,
          ...(patch.preciosPlanes
            ? {
                preciosPlanes: {
                  mensualidad: patch.preciosPlanes.Mensualidad,
                  semana: patch.preciosPlanes.Semana,
                  visita: patch.preciosPlanes.Visita,
                },
              }
            : {}),
        });
      } catch {
        // Offline/local fallback already persisted via applyServiceTransition
      }
    }
    if (!cloudOk) {
      showToast(`Guardado local, error al sincronizar en Supabase: ${cloudMessage}`);
    } else {
      showToast('Cambios guardados correctamente');
      if (!options?.stayOnSettings) {
        handleSelectTab('membresias');
      }
    }
    return { ok: true, cloudOk, message: cloudMessage, gymConfig: ok.gymConfig };
  };

  if (jriCommandMode) {
    const isPrivateSuperAdminPath =
      typeof window !== 'undefined' && /^\/super-admin(\/.*)?$/i.test(window.location.pathname || '');
    if (isPrivateSuperAdminPath) {
      return (
        <ErrorBoundary
          sectionName="Super Admin"
          compact={false}
          resetKey={jriCommandMode ? 'super-admin' : 'admin'}
        >
          <Suspense fallback={<ViewSuspenseFallback />}>
            <SuperAdminPage
              onEnterGymAsOwner={(gymObj) => {
            const targetId = String(gymObj?.id || gymObj?.gym_id || 'default');
            const targetSlug = String(gymObj?.slug || targetId || 'default').toLowerCase();
            const targetName = String(gymObj?.name || gymObj?.nombreGym || targetSlug);
            const impPayload = {
              gymId: targetId,
              slug: targetSlug,
              gymName: targetName,
              startedAt: Date.now(),
            };
            try {
              window.sessionStorage?.setItem(
                'bh_superadmin_impersonate',
                JSON.stringify(impPayload)
              );
            } catch {
              // ignore storage errors
            }
            setSuperAdminImpersonate(impPayload);
            const impSess = saveStaffSession({
              userId: 'super-admin-impersonate',
              email: 'superadmin@blackhorse.app',
              nombre: 'Super Admin (Dueño)',
              rol: 'Admin',
              gym_id: targetId,
              nombreGym: targetName,
            });
            setStaffSession(impSess);
            commitGymState((prev) => {
              const switched =
                prev.gymConfig?.gym_id !== targetId
                  ? switchActiveGymWorkspace(prev, targetId).state
                  : prev;
              return {
                ...switched,
                gymConfig: {
                  ...switched.gymConfig,
                  gym_id: targetId,
                  slug: targetSlug,
                  nombreGym: targetName,
                },
              };
            });
            setActiveTenantSlug(targetSlug === 'default' || targetId === 'default' ? 'default' : targetSlug);
            setLoginRouteMode(false);
            setPortalMode(false);
            setCoachMode(false);
            setMonitorMode(false);
            setJriCommandMode(false);
            if (typeof window !== 'undefined' && window.history?.pushState) {
              const targetUrl =
                targetSlug === 'default' || targetId === 'default'
                  ? '/admin'
                  : `/gym/${targetSlug}/admin`;
              window.history.pushState({}, '', targetUrl);
            }
          }}
            onExitToPublicLogin={() => {
              setJriCommandMode(false);
              if (typeof window !== 'undefined' && window.history?.pushState) {
                window.history.pushState({}, '', '/admin');
              }
            }}
          />
          </Suspense>
        </ErrorBoundary>
      );
    }
    return (
      <ErrorBoundary
        sectionName="Centro JRI"
        compact={false}
        resetKey={jriCommandMode ? 'jri' : 'admin'}
      >
        <Suspense fallback={<ViewSuspenseFallback />}>
          <JriCommandPage
            gymState={gymState}
        onCreateMasterGym={async (payload) => {
          const res = createMasterGymDatabase(gymStateRef.current, payload);
          commitGymState(res.state);
          saveScopedGymDatabase(res.gym.gym_id, {
            gymSettings: res.scopedConfig,
            staff: res.starterStaff,
            inventory: res.starterProducts,
            machines: res.starterMachines,
            members: [],
            movements: { transactions: [], expenses: [], inventoryMovements: [] },
            shifts: { currentShift: 'Matutino', cashShiftSession: null, shiftHistory: [] },
            access_logs: [],
          });
          await upsertGymMasterToCloud(res.gym).catch(() => {});
          return res;
        }}
        onToggleGymStatus={(targetGymId) => {
          const res = toggleGymAccessStatus(gymStateRef.current, targetGymId);
          commitGymState(res.state);
          return res;
        }}
        onUpdateGymStatusAndExpiry={({ gymId: targetGymId, status, vigenciaISO }) => {
          const res = updateMasterGymStatusAndExpiry(gymStateRef.current, {
            gymId: targetGymId,
            status,
            vigenciaISO,
          });
          commitGymState(res.state);
          return res;
        }}
        onResolveRequest={({ requestId, action }) => {
          const res = resolveMasterGymRequest(gymStateRef.current, { requestId, action });
          commitGymState(res.state);
          if (res.gym?.gym_id) {
            saveScopedGymDatabase(res.gym.gym_id, {
              gymSettings: res.scopedConfig,
              staff: res.starterStaff,
              inventory: res.starterProducts,
              machines: res.starterMachines,
              members: [],
              movements: { transactions: [], expenses: [], inventoryMovements: [] },
              shifts: { currentShift: 'Matutino', cashShiftSession: null, shiftHistory: [] },
              access_logs: [],
            });
            upsertGymMasterToCloud(res.gym).catch(() => {});
          }
          return res;
        }}
        onAddIncomingRequest={(newReq) => {
          commitGymState((prev) => ({
            ...prev,
            gymRequests: [newReq, ...(prev.gymRequests || [])],
          }));
        }}
        onSyncAllCloud={() => syncGymStateToCloud(gymStateRef.current, { force: true })}
        onExitToPublicLogin={() => {
          setJriCommandMode(false);
          if (typeof window !== 'undefined' && window.history?.pushState) {
            window.history.pushState({}, '', '/admin');
          }
        }}
      />
        </Suspense>
      </ErrorBoundary>
    );
  }

  if (!authReady || !tenantLookupDone) {
    return (
      <div
        style={theme?.cssVars}
        className="min-h-screen w-full bg-[#09090B] text-white flex items-center justify-center p-6"
      >
        <div className="text-center space-y-3">
          <BlackHorseLogo
            variant="horizontal"
            brandName={theme.brandName}
            slogan={theme.brandSlogan}
            logoUrl={gymState.gymConfig?.logoUrl}
            accentColor={theme.brandAccent}
            lightText
            size="lg"
          />
          <p className="text-xs text-zinc-400">
            {!authReady ? 'Verificando sesión...' : `Cargando gimnasio (${activeTenantSlug})...`}
          </p>
        </div>
      </div>
    );
  }

  if (tenantNotFound) {
    return (
      <div
        style={theme?.cssVars}
        className="min-h-screen w-full bg-[#09090B] text-white flex items-center justify-center p-6"
      >
        <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-950 p-6 text-center space-y-4">
          <BlackHorseLogo
            variant="horizontal"
            brandName={theme.brandName}
            slogan={theme.brandSlogan}
            accentColor={theme.brandAccent}
            lightText
            size="md"
          />
          <h1 className="text-xl font-black">Gimnasio no encontrado</h1>
          <p className="text-xs text-zinc-400">
            No se encontró el gimnasio <strong className="font-mono text-white">{activeTenantSlug}</strong>. Verifica el enlace enviado por el administrador.
          </p>
        </div>
      </div>
    );
  }

  const activeGymRecord = (gymState.gyms || []).find(
    (g) => g.gym_id === activeGymId || (g.slug && g.slug === activeTenantSlug)
  );
  const isActiveGymSuspended = Boolean(
    isGymSubscriptionBlocked(gymState.gymConfig) ||
      isGymSubscriptionBlocked(activeGymRecord)
  );

  if (isActiveGymSuspended && !superAdminImpersonate) {
    return (
      <div className="min-h-screen w-full bg-[#F8F9FA] text-[#0A0A0A] flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-2xl border border-red-300 bg-white p-6 sm:p-8 text-center space-y-4 shadow-lg">
          <div className="flex justify-center">
            <BlackHorseLogo
              variant="horizontal"
              brandName={theme.brandName}
              slogan={theme.brandSlogan}
              logoUrl={gymState.gymConfig?.logoUrl}
              accentColor={theme.brandAccent}
              lightText={false}
              size="md"
            />
          </div>
          <h1 className="text-xl font-extrabold text-red-700">
            Suscripción suspendida · Contacta a soporte J$O
          </h1>
          <p className="text-xs text-neutral-600 leading-relaxed">
            El acceso operativo y portal de socios para{' '}
            <strong>{activeGymRecord?.nombreGym || gymState.gymConfig?.nombreGym || activeGymId}</strong> se
            encuentra suspendido temporalmente.
          </p>
          {isStaffAuthenticated && (
            <button
              type="button"
              onClick={performStaffLogout}
              className="w-full rounded-xl bg-zinc-800 px-4 py-2.5 text-sm font-bold text-white hover:bg-zinc-700 cursor-pointer"
            >
              Cerrar sesión
            </button>
          )}
        </div>
      </div>
    );
  }

  if (registroMode) {
    return (
      <ErrorBoundary
        sectionName="Pre-registro de Socios"
        compact={false}
        resetKey={activeTenantSlug || 'registro'}
      >
        <Suspense fallback={<ViewSuspenseFallback />}>
          <MemberPreregistrationPage
            gymState={gymState}
            tenantSlug={activeTenantSlug}
            theme={theme}
          />
        </Suspense>
      </ErrorBoundary>
    );
  }

  if (portalMode) {
    return (
      <ErrorBoundary
        sectionName="Portal Móvil de Socios"
        compact={false}
        resetKey={portalSession?.id || (portalMode ? 'member-portal' : 'admin')}
      >
        <Suspense fallback={<ViewSuspenseFallback />}>
          <MemberPortalPage
            gymState={gymState}
            tenantSlug={activeTenantSlug}
            theme={theme}
            liveOccupancy={liveOccupancy}
            isOfflineEffective={isOfflineEffective}
            onSubmitPaymentNotice={handleSubmitPortalPaymentNotice}
            onCancelPaymentNotice={handleCancelPortalPaymentNotice}
            onSaveWeight={handleSavePortalWeight}
            onLogExercise={handleLogPortalExercise}
            onSubmitFrequencyRequest={handleSubmitPortalFrequencyRequest}
            onSaveManualCoachRoutine={handleSaveManualCoachRoutine}
            onSaveMemberRoutine={handleSaveMemberRoutine}
            onResolveFrequencyRequest={handleResolveFrequencyRequest}
            onRemoteSyncPatch={(pullRes) => {
              if (pullRes?.ok) mergeCloudDataIntoState(pullRes);
            }}
            onToggleRestDay={(payload) => applyServiceTransition(toggleMemberRestDay, payload)}
            onPortalSelfExit={(payload) => {
              const ok = applyServiceTransition(recordTurnstileExit, {
                ...payload,
                modeOverride: 'huella',
              });
              if (ok && backendOnline) backendSync.checkout(payload);
              return ok;
            }}
            onPortalSessionChange={(sess) => setPortalSession(sess)}
          />
        </Suspense>
      </ErrorBoundary>
    );
  }

  if (coachMode) {
    return (
      <ErrorBoundary
        sectionName="Portal del Coach"
        compact={false}
        resetKey={coachMode ? 'coach-portal' : 'admin'}
      >
        <Suspense fallback={<ViewSuspenseFallback />}>
          <CoachPortalPage
            gymState={gymState}
            tenantSlug={activeTenantSlug}
            theme={theme}
            onSaveManualCoachRoutine={handleSaveManualCoachRoutine}
            onSaveMemberRoutine={handleSaveMemberRoutine}
            onResolveFrequencyRequest={handleResolveFrequencyRequest}
            onRemoteSyncPatch={(pullRes) => {
              if (pullRes?.ok) mergeCloudDataIntoState(pullRes);
            }}
          />
        </Suspense>
      </ErrorBoundary>
    );
  }

  if (monitorMode) {
    return (
      <ErrorBoundary
        sectionName="2do Monitor"
        compact={false}
        resetKey={monitorMode ? 'second-monitor' : 'admin'}
      >
        <Suspense fallback={<ViewSuspenseFallback />}>
          <SecondMonitorView
            initialState={gymState}
            onExitMonitor={isStaffAuthenticated ? () => setMonitorMode(false) : null}
            onOpenTab={isStaffAuthenticated ? (tab) => setActiveTab(tab) : null}
            onOpenTurnstile={
              isStaffAuthenticated
                ? () => {
                    const secs = Number(gymState.gymConfig?.turnstileUsb?.ventanaSegundos) || 5;
                    const port = gymState.gymConfig?.turnstileUsb?.puerto || 'AUTO';
                    openBridgeGate({
                      port,
                      pulseMs: Math.max(350, secs * 1000),
                      reason: 'second_monitor_manual',
                    }).catch(() => {});
                    triggerTurnstileOpen(
                      'Apertura rápida desde 2do Monitor',
                      gymState.gymConfig?.hardwareConfig?.accessHardware
                    ).catch(() => {});
                    if (backendOnline) {
                      backendSync.openTurnstile('manual', 'Apertura rápida desde 2do Monitor', secs, port);
                    }
                    showToast(`Torniquete abierto por ${secs}s (${port}).`);
                  }
                : null
            }
          />
        </Suspense>
      </ErrorBoundary>
    );
  }

  if (!isStaffAuthenticated || loginRouteMode || adminMasterRouteMode) {
    return (
      <StaffLoginPage
        gymState={gymState}
        allowMasterGymRegister={adminMasterRouteMode}
        initialMode={adminMasterRouteMode ? 'register' : 'login'}
        onSelectGymWorkspace={(targetGymId, selectedGymObj = null) => {
          try {
            const res = switchActiveGymWorkspace(
              gymStateRef.current,
              targetGymId,
              selectedGymObj
            );
            commitGymState(res.state);
            const canonical = resolveCanonicalGymId(
              selectedGymObj?.gym_id || selectedGymObj?.id || targetGymId
            );
            const nextSlug =
              canonical === 'default'
                ? 'default'
                : String(selectedGymObj?.slug || canonical).trim().toLowerCase();
            setActiveTenantSlug(nextSlug);
          } catch {
            // ignore invalid selection
          }
        }}
        onAuthSuccess={handleStaffAuthSuccess}
      />
    );
  }

  const resolvedHeaderShift =
    resolveAutoShiftInfo({
      cashShiftSession: gymState.cashShiftSession,
      currentShift: gymState.currentShift,
    }).previousOpenShift ||
    gymState.currentShift ||
    detectShiftFromDate();
  const isHeaderCashOpen = gymState.cashShiftSession?.isOpen !== false;

  const handleQuickManualTurnstileOpen = () => {
    const secs = Number(gymState.gymConfig?.turnstileUsb?.ventanaSegundos) || 5;
    const rawPort = gymState.gymConfig?.turnstileUsb?.puerto || 'AUTO';
    const targetPort = rawPort || 'AUTO';
    openBridgeGate({
      port: targetPort,
      reason: 'Pulso manual desde recepción',
    }).then((res) => {
      if (res?.ok) {
        showToast(res.message || `Torniquete abierto en ${targetPort} ✓`);
      }
    });
    triggerTurnstileOpen(
      'Pulso manual desde recepción',
      gymState.gymConfig?.hardwareConfig?.accessHardware
    ).catch(() => {});
    if (backendOnline && !isOfflineEffective) {
      backendSync.openTurnstile('manual_header', 'Apertura rápida desde recepción', secs, rawPort);
    }
    showToast(`Pulso de apertura enviado a puerta / torniquete (${targetPort}).`);
  };

  return (
    <div
      style={theme?.cssVars}
      className="min-h-screen w-full max-w-full overflow-x-clip flex flex-col bg-slate-50 text-zinc-900"
    >
      {superAdminImpersonate && (
        <div className="bg-[#09090B] text-white border-b border-[#DC2626] px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 font-bold">
            <span className="rounded bg-[#DC2626] px-2 py-0.5 text-[10px] font-black uppercase">
              MODO SUPER ADMIN
            </span>
            <span>
              Viendo como dueño: <strong>{superAdminImpersonate.gymName}</strong> (
              <span className="font-mono">{activeGymId}</span>)
              {isActiveGymSuspended ? ' · ⚠️ SUSPENDIDO' : ''}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              try {
                window.sessionStorage?.removeItem('bh_superadmin_impersonate');
              } catch {
                // ignore
              }
              setSuperAdminImpersonate(null);
              setJriCommandMode(true);
              if (typeof window !== 'undefined' && window.history?.pushState) {
                window.history.pushState({}, '', '/super-admin');
              }
            }}
            className="rounded-lg bg-[#DC2626] px-3 py-1 font-black text-white hover:bg-red-700 cursor-pointer"
          >
            ← Volver a /super-admin
          </button>
        </div>
      )}
      <Navbar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        gymConfig={gymState.gymConfig}
        theme={theme}
        currentShift={resolvedHeaderShift}
        isCashOpen={isHeaderCashOpen}
        onCloseCashShift={() => {
          setInitialCajaTab('corte');
          handleSelectTab('cash');
        }}
        liveOccupancy={liveOccupancy}
        totalMembers={scopedMembers.length}
        backendOnline={backendOnline}
        localBridgeOnline={localBridgeOnline}
        canUseHardwareBridge={canUseHardwareBridge}
        connectivityMode={connectivityMode}
        isOfflineEffective={isOfflineEffective}
        isSyncing={isSyncing}
        pendingSyncCount={pendingSyncCount}
        onChangeConnectivityMode={handleChangeConnectivityMode}
        onForceSync={handleForceSyncNow}
        onSyncMembersToCloud={handleSyncMembersToCloud}
        isSyncingMembersCloud={isSyncingMembersCloud}
        hardwareStatus={nativeHardwareStatus}
        fingerprintState={fingerprintState}
        ramTemplatesCount={fingerprintState?.ramTemplatesCount || 0}
        syncingTemplates={isSyncingTemplates || Boolean(fingerprintState?.syncingTemplates)}
        onSyncFingerprints={handleManualSyncFingerprints}
        onRestartFingerprintReader={async () => {
          await fingerprintService.restartReader();
        }}
        onReleaseAndRestartReader={async () => {
          const res = await fingerprintService.releaseAndRestartReader();
          showToast({
            message: res?.message || 'Liberación de lector ejecutada.',
            variant: res?.ok ? 'default' : 'error',
            durationMs: 4500,
          });
        }}
        pendingCoachRequestsCount={
          (scopedFrequencyRequests || []).filter((r) => {
            const st = String(r?.status || r?.estado || 'pendiente').toLowerCase();
            return st === 'pendiente' || st === 'pending';
          }).length
        }
        pendingPreregistrations={pendingPreregistrations}
        pendingPaymentNotices={pendingPaymentNotices}
        pendingFeedbackItems={pendingFeedbackItems}
        onSelectNotificationSection={handleOpenAdminNotification}
        onOpenHardwareSettings={() => {
          setInitialSettingsSection('hardware');
          handleSelectTab('settings', { section: 'hardware' });
        }}
        activeUser={activeUser}
        users={scopedUsers}
        isAdmin={isAdmin}
        isManagerOrAdmin={isManagerAdmin}
        canEditCoach={canEditCoach}
        canOperateReception={canReception}
        onSwitchUser={handleSwitchStaffUser}
        onLockOrSwitchOperator={handleLockOrSwitchOperator}
        onOpenSecondMonitor={handleOpenSecondMonitor}
        onOpenSupportTicket={() => setSupportModalOpen(true)}
        onQuickOpenDoor={handleQuickManualTurnstileOpen}
        onResetDemo={handleResetDemo}
        onLogout={handleStaffLogout}
        isResetting={isResetting}
      />

      <main className="flex-1 mx-auto w-full max-w-[1440px] min-w-0 overflow-x-clip px-3 sm:px-6 lg:px-8 py-4 sm:py-6 pb-24 md:pb-8">
        {swUpdatePending && (
          <div
            role="status"
            className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-emerald-950 shadow-xs"
          >
            <div className="flex items-center gap-2 text-xs sm:text-sm font-extrabold">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
              <span>Nueva versión lista en producción</span>
            </div>
            <button
              type="button"
              onClick={() => {
                try {
                  window.navigator?.serviceWorker?.controller?.postMessage?.({ type: 'SKIP_WAITING' });
                } catch {
                  // ignore SW postMessage error
                }
                window.location.reload();
              }}
              className="rounded-xl bg-emerald-700 px-3.5 py-1.5 text-xs font-black text-white hover:bg-emerald-800 transition cursor-pointer"
            >
              Recargar
            </button>
          </div>
        )}
        {canUseHardwareBridge &&
          debouncedHardwareAlert &&
          (fingerprintState?.readerOccupiedByOtherApp || fingerprintState?.turnstileOccupied) && (
            <div
              role="alert"
              className="mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border-2 border-rose-500 bg-rose-50 px-4 py-3.5 text-rose-950 shadow-sm"
            >
              <div className="min-w-0 space-y-1">
                <div className="text-sm sm:text-base font-black text-rose-900">
                  {fingerprintState?.readerOccupiedByOtherApp
                    ? 'El lector de huella está siendo usado por otro programa'
                    : 'El puerto serial COM del torniquete está bloqueado por otro programa'}
                </div>
                <p className="text-xs font-semibold text-rose-800 break-words">
                  {fingerprintState?.occupiedDetail ||
                    fingerprintState?.turnstileOccupiedDetail ||
                    'Cierra el programa anterior o libera el dispositivo y reinicia el servicio biométrico sin reiniciar la PC.'}
                </p>
              </div>
              <button
                type="button"
                disabled={Boolean(fingerprintState?.releasePending)}
                onClick={async () => {
                  const res = await fingerprintService.releaseAndRestartReader();
                  showToast({
                    message: res?.message || 'Liberación de hardware ejecutada.',
                    variant: res?.ok ? 'default' : 'error',
                    durationMs: 4500,
                  });
                }}
                className="shrink-0 whitespace-nowrap inline-flex items-center justify-center gap-2 rounded-xl bg-[#E10600] px-4 py-2.5 text-xs sm:text-sm font-black text-white shadow-sm hover:bg-red-700 disabled:opacity-60 transition cursor-pointer"
              >
                {fingerprintState?.releasePending
                  ? 'Liberando y reiniciando...'
                  : 'Liberar y Reiniciar Lector'}
              </button>
            </div>
          )}
        {cloudSyncBanner && (
          <div
            role={cloudSyncBanner.ok ? 'status' : 'alert'}
            className={`fixed bottom-4 right-4 z-50 max-w-sm flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs font-bold shadow-lg backdrop-blur-sm ${
              cloudSyncBanner.ok
                ? 'border-emerald-200 bg-emerald-50/95 text-emerald-900'
                : cloudSyncBanner.isNetwork
                ? 'border-amber-300 bg-amber-50/95 text-amber-950'
                : 'border-red-300 bg-red-50/95 text-red-900'
            }`}
          >
            <span className="min-w-0 break-words">
              {cloudSyncBanner.ok || cloudSyncBanner.isNetwork
                ? cloudSyncBanner.message
                : `Error Supabase [${cloudSyncBanner.code || 'ERROR'}]: ${cloudSyncBanner.message}`}
            </span>
            <button
              type="button"
              onClick={() => setCloudSyncBanner(null)}
              aria-label="Cerrar aviso de nube"
              className="rounded-lg px-2 py-1 text-[11px] hover:bg-black/5 cursor-pointer shrink-0"
            >
              Cerrar
            </button>
          </div>
        )}
        {activeTab === 'membresias' && canReception && (
          <ErrorBoundary sectionName="Socios y Membresías" compact resetKey={activeTab}>
            <Suspense fallback={<ViewSuspenseFallback compact />}>
              <CashAndMembersPage
                sectionView="membresias"
            members={scopedMembers}
            machines={scopedMachines}
            generalTemplates={scopedMemberRoutines.filter((r) => Boolean(r?.is_general))}
            onSaveMachine={handleSaveMachine}
            products={gymState.products}
            timeSlot={gymState.timeSlot}
            renewals={scopedRenewals}
            transactions={scopedTransactions}
            expenses={scopedExpenses}
            shiftHistory={scopedShiftHistory}
            auditTrail={gymState.auditTrail}
            paymentNotices={scopedPaymentNotices}
            pendingPreregistrations={pendingPreregistrations}
            requestedLeftTab={requestedMembersLeftTab}
            onFeedbackResolved={(id) =>
              setPendingFeedbackItems((prev) =>
                prev.filter((f) => String(f.id) !== String(id))
              )
            }
            onUpdatePreregistrationStatus={async (preregId, nextStatus) => {
              const res = await updatePreregistrationStatusInCloud(preregId, nextStatus, activeGymId);
              if (res?.ok) {
                setPendingPreregistrations((prev) =>
                  (prev || []).filter((item) => String(item.id) !== String(preregId))
                );
              } else {
                showToast({
                  message: res?.message || 'No se pudo actualizar el pre-registro.',
                  variant: 'error',
                });
              }
              return res;
            }}
            accessLogs={scopedAccessLogs}
            frequencyRequests={scopedFrequencyRequests}
            onResolveFrequencyRequest={handleResolveFrequencyRequest}
            gymConfig={gymState.gymConfig}
            theme={theme}
            activeUser={activeUser}
            liveOccupancy={liveOccupancy}
            liveCapacity={Number(gymState.gymConfig?.capacidadMaxima) || 150}
            currentShift={resolvedHeaderShift}
            cashShiftSession={gymState.cashShiftSession}
            onOpenCashShift={handleOpenCashShift}
            isAdmin={isAdmin}
            canViewCharts={canViewCharts}
            canDeleteHistory={canDeleteHistory}
            preselectedMemberId={preselectedMemberId}
            onClearPreselectedMember={() => setPreselectedMemberId(null)}
            onRegisterPayment={(payload) => {
              const targetMember =
                gymState.members.find((m) => m.id === payload.memberId) || null;
              if (!targetMember) {
                showToast('Socio no encontrado para enviar a cobro.');
                return;
              }
              const rawTicketPlan =
                payload.feeType || targetMember.tarifaHabitual || targetMember.plan || 'Mensualidad General';
              const activePlansList = normalizeMembershipPlans(
                gymState.gymConfig?.membershipPlans,
                gymState.gymConfig?.preciosPlanes
              );
              const matchedPlan = resolveMembershipPlan(rawTicketPlan, activePlansList);
              const ticketPlan = matchedPlan?.name || rawTicketPlan;
              const planPricesMap = {
                ...(gymState.gymConfig?.preciosPlanes || {}),
                ...buildPricesMapFromPlans(activePlansList),
              };
              const configuredPrice =
                matchedPlan?.price ??
                planPricesMap[ticketPlan] ??
                planPricesMap[rawTicketPlan] ??
                targetMember.montoHabitualMXN ??
                0;
              const rawAmt = Number(payload.amount);
              const ticketAmount = Math.max(
                1,
                Number.isFinite(rawAmt) && rawAmt >= 1 ? rawAmt : Number(configuredPrice) || 1
              );
              const ticketMethod = payload.method || 'Efectivo';
              pushMembershipToTicketAndOpenCaja({
                nombre: `Membresía ${ticketPlan} - ${targetMember.nombre}`,
                precioMXN: ticketAmount,
                metodo: ticketMethod,
                memberId: targetMember.id,
                memberData: targetMember,
                planId: matchedPlan?.id || ticketPlan,
                planName: ticketPlan,
                planLabel: ticketPlan,
                durationDays: payload.durationDays || matchedPlan?.duration_days || null,
                startDate: payload.startDate || getMexicoDateString(),
              });
            }}
            onConfirmPaymentNotice={(notice) => {
              const ok = applyServiceTransition(confirmMemberPaymentNotice, {
                noticeId: notice.id,
              });
              if (ok) {
                syncOrQueueOperation(
                  'RENEW_MEMBER',
                  {
                    id: ensureValidUuid(),
                    gym_id: activeGymId,
                    memberId: notice.memberId,
                    tipo: String(notice.tarifa || 'mensualidad').toLowerCase(),
                    metodo: String(notice.metodoPago || 'efectivo').toLowerCase(),
                    montoMXN: notice.montoMXN,
                    collected_by_name: activeUser?.nombre || staffSession?.nombre || 'Admin',
                    collected_by_role: activeUser?.rol || staffSession?.rol || 'Admin',
                  },
                  () =>
                    backendSync.confirmPaymentNotice(notice.id, {
                      tarifa: notice.tarifa,
                      metodoPago: notice.metodoPago,
                      montoMXN: notice.montoMXN,
                    })
                );
              }
            }}
            onConfirmAllPaymentNotices={handleConfirmAllPaymentNotices}
            onCancelPaymentNotice={(noticeId) => {
              const ok = applyServiceTransition(cancelMemberPaymentNotice, { noticeId });
              if (ok && backendOnline && !isOfflineEffective) {
                backendSync.cancelPaymentNotice(noticeId);
              }
            }}
            onSaveMember={handleSaveMemberFromReception}
            onRegisterFingerprint={async (payload) => {
              const tpl = String(payload?.huellaTemplate || '').trim();
              if (!tpl || tpl.length <= 20) {
                const invalidMsg = 'Plantilla biométrica inválida o incompleta. Intenta capturar 3 toques nuevamente.';
                showToast({ message: invalidMsg, variant: 'error', durationMs: 4000 });
                return { ok: false, message: invalidMsg };
              }
              const prevMember = (gymStateRef.current?.members || []).find(
                (m) => m.id === payload?.memberId
              );
              const resolvedSlot = payload?.slot || 'primary';
              const ok = applyServiceTransition(registerMemberFingerprint, {
                ...payload,
                slot: resolvedSlot,
              });
              if (ok && payload?.memberId) {
                const updatedMember = (ok.members || []).find((m) => m.id === payload.memberId);
                const nextScoped = filterCollectionByGymId(ok.members || [], activeGymId);
                const nextScopedFps = filterCollectionByGymId(
                  ok.memberFingerprints || [],
                  activeGymId
                );
                scopedMembersRef.current = nextScoped;
                fingerprintService.reloadTemplates({
                  gymId: activeGymId,
                  members: nextScoped,
                  memberFingerprints: nextScopedFps,
                  graceRuleEnabled: Boolean(ok.graceRuleEnabled),
                  graceDaysLimit: Number(ok.graceDaysLimit) || 1,
                });
                const fpId = String(payload.huellaId || '').trim();
                syncNativeMemberTemplate({
                  memberId: payload.memberId,
                  memberName: updatedMember?.nombre || updatedMember?.name || 'Socio',
                  status: updatedMember?.status || 'active',
                  fingerprint_template: tpl,
                  fingerprintId: fpId,
                  slot: resolvedSlot,
                  gymId: updatedMember?.gym_id || activeGymId,
                });
                if (!isOfflineEffective && navigator.onLine !== false && isSupabaseConfigured()) {
                  const cloudRes = await saveMemberFingerprintToCloud({
                    memberId: payload.memberId,
                    gymId: updatedMember?.gym_id || activeGymId,
                    fingerprintTemplate: tpl,
                    fingerprintId: fpId,
                    existingMember: prevMember || updatedMember || null,
                    slot: resolvedSlot,
                    fingerLabel: payload?.fingerLabel || '',
                  });
                  if (!cloudRes?.ok) {
                    if (cloudRes?.isNetworkError) {
                      setCloudReachable(false);
                      syncOrQueueOperation('UPDATE_FINGERPRINT', {
                        id: payload.memberId,
                        memberId: payload.memberId,
                        gymId: updatedMember?.gym_id || activeGymId,
                        fingerprintTemplate: tpl,
                        fingerprintId: fpId || payload.memberId,
                        slot: resolvedSlot,
                        fingerLabel: payload?.fingerLabel || '',
                        memberSnapshot: prevMember || updatedMember || null,
                      });
                    } else {
                      const errMsg = cloudRes?.message || 'Error guardando huella en Supabase.';
                      setCloudSyncBanner({ ok: false, message: `Error Supabase: ${errMsg}` });
                      showToast({
                        message: `Error Supabase: ${errMsg}`,
                        variant: 'error',
                        durationMs: 5000,
                      });
                    }
                  } else {
                    setCloudSyncBanner({
                      ok: true,
                      message: `✅ Huella guardada en Supabase (${updatedMember?.nombre || payload.memberId})`,
                    });
                  }
                } else if (isSupabaseConfigured()) {
                  syncOrQueueOperation('UPDATE_FINGERPRINT', {
                    id: payload.memberId,
                    memberId: payload.memberId,
                    gymId: updatedMember?.gym_id || activeGymId,
                    fingerprintTemplate: tpl,
                    fingerprintId: fpId || payload.memberId,
                    memberSnapshot: updatedMember || null,
                  });
                }
                if (backendOnline && !payload?.savedToDb) {
                  backendSync.registerFingerprint(payload.memberId, {
                    huellaId: payload.huellaId,
                    puertoUsb: payload.puertoUsb,
                    huellaTemplate: payload.huellaTemplate,
                    huellaFpHash: payload.huellaFpHash,
                    huellaFormat: payload.huellaFormat,
                  });
                }
              }
            }}
            onProbeUsb={handleTestUsbReader}
            onDeleteMember={async (memberId) => {
              if (!memberId) return;
              if (!isOfflineEffective && isSupabaseConfigured()) {
                const cloudRes = await deleteMemberFromCloud(memberId, activeGymId);
                if (!cloudRes?.ok) {
                  setCloudSyncBanner({
                    ok: false,
                    code: cloudRes?.errorCode || 'DELETE_RLS',
                    message:
                      cloudRes?.message ||
                      'No se pudo eliminar el socio en Supabase (verifica políticas RLS).',
                  });
                  showToast({
                    message:
                      cloudRes?.message ||
                      'Error/RLS al borrar en Supabase: el socio no fue eliminado de la nube.',
                    variant: 'error',
                    durationMs: 6000,
                  });
                  return;
                }
              }
              deleteNativeMemberFingerprint(memberId);
              await removeMemberFromIndexedDB(activeGymId, memberId);
              const ok = applyServiceTransition(deleteGymMember, memberId);
              if (ok && backendOnline) backendSync.deleteMember(memberId);
            }}
            onRegisterExpense={(payload) => {
              const ok = applyServiceTransition(registerShiftExpense, payload);
              if (ok) {
                syncOrQueueOperation('REGISTER_EXPENSE', payload, () =>
                  backendSync.registerExpense(payload)
                );
              }
            }}
            onCloseShiftCut={handleCloseShiftCut}
            onUpdateClosedCut={handleUpdateClosedCut}
            onCancelPosSale={handleCancelPosSale}
            onGoToPhysicalCount={() => {
              setInitialCajaTab('inventario');
              setInitialPosTab('conteo');
              handleSelectTab('cash');
            }}
            onQuickCheckIn={(memberId) => {
              const res = handleSimulateCheckIn({
                memberId,
                method: 'Check-in Recepción',
              });
              showToast(
                res?.allowed
                  ? `Acceso concedido: ${res.member?.nombre || 'Socio'}`
                  : `Acceso denegado: ${res?.motivo || 'Membresía vencida'}`
              );
            }}
            onGoToCash={() => {
              setInitialCajaTab('inventario');
              setInitialPosTab('ventas');
              handleSelectTab('cash');
            }}
            onQuickOpenDoor={handleQuickManualTurnstileOpen}
            onOpenSecondMonitor={handleOpenSecondMonitor}
            onSimulateExit={(payload = {}) => {
              const ok = applyServiceTransition(recordTurnstileExit, payload);
              if (ok && backendOnline) backendSync.checkout(payload);
              return ok;
            }}
            onGoToPos={() => {
              setInitialCajaTab('inventario');
              setInitialPosTab('inventario');
              handleSelectTab('cash');
            }}
            onLockOrSwitchOperator={handleLockOrSwitchOperator}
            onSyncMembersToCloud={handleSyncMembersToCloud}
            onImportExcelMembers={handleImportExcelMembers}
            onQuickSaveMemberPhone={handleQuickSaveMemberPhone}
            isSyncingMembersCloud={isSyncingMembersCloud}
          />
            </Suspense>
          </ErrorBoundary>
        )}

        {activeTab === 'cash' && canReception && (
          <ErrorBoundary sectionName="Caja y Punto de Venta" compact resetKey={activeTab}>
            <Suspense fallback={<ViewSuspenseFallback compact />}>
              <CajaPage
                gymId={activeGymId}
                products={gymState.products}
                inventoryMovements={gymState.inventoryMovements}
                renewals={scopedRenewals}
                transactions={scopedTransactions}
                expenses={scopedExpenses}
                shiftHistory={scopedShiftHistory}
                gymConfig={{ ...gymState.gymConfig, apparelEnabled: gymState.apparelEnabled }}
                posCart={posCart}
                onPosCartChange={setPosCart}
                theme={theme}
                activeUser={activeUser}
                currentShift={resolvedHeaderShift}
                cashShiftSession={gymState.cashShiftSession}
                isAdmin={isAdmin}
                canViewCharts={canViewCharts}
                canDeleteHistory={canDeleteHistory}
                initialCajaTab={initialCajaTab}
                onClearInitialCajaTab={clearInitialCajaTab}
                initialPosTab={initialPosTab}
                onClearInitialPosTab={clearInitialPosTab}
                onOpenCashShift={handleOpenCashShift}
                onCloseShiftCut={handleCloseShiftCut}
                onUpdateClosedCut={handleUpdateClosedCut}
                onCancelPosSale={handleCancelPosSale}
                onSaveProduct={handleSaveProduct}
                onDeleteProduct={handleDeleteProduct}
                onCompleteSale={handleCompletePosSale}
                onSubmitPhysicalCount={(counts) => {
                  const ok = applyServiceTransition(submitPhysicalCount, counts);
                  if (ok && backendOnline) backendSync.submitPhysicalCount(counts);
                }}
                onRegisterPurchaseOrExpense={handleRegisterPurchaseOrExpense}
                onRegisterQuickExpense={handleRegisterQuickCajaExpense}
                onGoToMembers={() => handleSelectTab('membresias')}
              />
            </Suspense>
          </ErrorBoundary>
        )}

        {activeTab === 'gym' && (isAdmin || canReception || canEditCoach) && (() => {
          const maintenanceMachinesCount = (scopedMachines || []).filter(
            (m) => m && (m.is_active === false || m.estado === 'mantenimiento' || m.estado === 'baja')
          ).length;
          const totalMachinesCount = (scopedMachines || []).length;
          const activeCoachesCount = (scopedCoaches || []).filter((c) => {
            if (!c) return false;
            const rt = String(c.role_type || 'coach').trim().toLowerCase();
            const act = c.active !== undefined ? Boolean(c.active) : c.is_active !== false;
            return act && (rt === 'coach' || !c.role_type);
          }).length;
          const activeRoutinesCount = (scopedMemberRoutines || []).length;
          const effectiveGymSubTab = isAdmin ? gymSubTab : 'routines';

          return (
            <div className="space-y-4">
              {isAdmin && (
                <div
                  role="tablist"
                  aria-label="Secciones de Gimnasio"
                  className="grid grid-cols-3 gap-2 rounded-2xl border border-zinc-200 bg-white p-2 shadow-sm"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveGymSubTab === 'routines'}
                    onClick={() => setGymSubTab('routines')}
                    className={`min-w-0 inline-flex items-center justify-center gap-1.5 sm:gap-2 rounded-xl px-2.5 sm:px-4 py-2.5 text-xs sm:text-sm font-extrabold transition cursor-pointer ${
                      effectiveGymSubTab === 'routines'
                        ? 'bg-[#E10600] text-white shadow-xs'
                        : 'text-zinc-700 hover:bg-slate-100 hover:text-zinc-950'
                    }`}
                  >
                    <Dumbbell className="h-4 w-4 shrink-0" />
                    <span className="truncate">Rutinas</span>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[11px] font-black ${
                        effectiveGymSubTab === 'routines'
                          ? 'bg-white/20 text-white'
                          : 'bg-zinc-100 text-zinc-700'
                      }`}
                    >
                      {activeRoutinesCount}
                    </span>
                  </button>

                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveGymSubTab === 'machines'}
                    onClick={() => setGymSubTab('machines')}
                    className={`min-w-0 inline-flex items-center justify-center gap-1.5 sm:gap-2 rounded-xl px-2.5 sm:px-4 py-2.5 text-xs sm:text-sm font-extrabold transition cursor-pointer ${
                      effectiveGymSubTab === 'machines'
                        ? 'bg-[#E10600] text-white shadow-xs'
                        : 'text-zinc-700 hover:bg-slate-100 hover:text-zinc-950'
                    }`}
                  >
                    <Wrench className="h-4 w-4 shrink-0" />
                    <span className="truncate">Máquinas</span>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[11px] font-black ${
                        maintenanceMachinesCount > 0
                          ? effectiveGymSubTab === 'machines'
                            ? 'bg-white text-[#E10600]'
                            : 'bg-amber-100 text-amber-800 border border-amber-300'
                          : effectiveGymSubTab === 'machines'
                          ? 'bg-white/20 text-white'
                          : 'bg-zinc-100 text-zinc-700'
                      }`}
                    >
                      {maintenanceMachinesCount > 0
                        ? `${maintenanceMachinesCount} falla`
                        : totalMachinesCount}
                    </span>
                  </button>

                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveGymSubTab === 'coaches'}
                    onClick={() => setGymSubTab('coaches')}
                    className={`min-w-0 inline-flex items-center justify-center gap-1.5 sm:gap-2 rounded-xl px-2.5 sm:px-4 py-2.5 text-xs sm:text-sm font-extrabold transition cursor-pointer ${
                      effectiveGymSubTab === 'coaches'
                        ? 'bg-[#E10600] text-white shadow-xs'
                        : 'text-zinc-700 hover:bg-slate-100 hover:text-zinc-950'
                    }`}
                  >
                    <Users className="h-4 w-4 shrink-0" />
                    <span className="truncate">Coaches</span>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[11px] font-black ${
                        effectiveGymSubTab === 'coaches'
                          ? 'bg-white/20 text-white'
                          : 'bg-zinc-100 text-zinc-700'
                      }`}
                    >
                      {activeCoachesCount}
                    </span>
                  </button>
                </div>
              )}

              {effectiveGymSubTab === 'routines' && (
                <ErrorBoundary sectionName="Rutinas y Ejercicios" compact resetKey="gym-routines">
                  <Suspense fallback={<ViewSuspenseFallback compact />}>
                    <RoutinesPage
                      machines={scopedMachines}
                      gymExercises={scopedGymExercises}
                      onSaveGymExercise={async (exPayload) => {
                        const res = await upsertGymExerciseInCloud({
                          ...exPayload,
                          gym_id: exPayload?.gym_id || resolveCanonicalGymId(activeGymId),
                        });
                        if (res?.ok && res.exercise) {
                          const savedEx = res.exercise;
                          commitGymState((prev) => {
                            const prevList = Array.isArray(prev.gymExercises) ? prev.gymExercises : [];
                            const exists = prevList.some((e) => String(e?.id || '') === String(savedEx.id));
                            return {
                              ...prev,
                              gymExercises: exists
                                ? prevList.map((e) => (String(e?.id || '') === String(savedEx.id) ? savedEx : e))
                                : [savedEx, ...prevList],
                            };
                          });
                        }
                        return res;
                      }}
                      members={gymState.members}
                      coaches={scopedCoaches}
                      memberRoutines={scopedMemberRoutines}
                      accessLogs={scopedAccessLogs}
                      frequencyRequests={scopedFrequencyRequests}
                      gymConfig={gymState.gymConfig}
                      theme={theme}
                      timeSlot={gymState.timeSlot}
                      liveOccupancy={liveOccupancy}
                      canEditCoach={canEditCoach || isAdmin}
                      activeUser={activeUser}
                      onChangeTimeSlot={(slotId) =>
                        commitGymState((prev) => ({ ...prev, timeSlot: slotId }))
                      }
                      onSaveMachine={handleSaveMachine}
                      onDeleteMachine={handleDeleteMachine}
                      onUpdateMachineOccupancy={handleUpdateMachineOccupancy}
                      onSaveMember={async (payload) => {
                        if (!payload?.id) return;
                        const existing = (gymStateRef.current?.members || []).find(
                          (m) => String(m?.id || '') === String(payload.id)
                        );
                        const safePayload = {
                          ...payload,
                          nombre: payload.nombre || existing?.nombre || existing?.name || 'Socio',
                        };
                        const ok = applyServiceTransition(saveMemberProfile, safePayload);
                        if (ok && isSupabaseConfigured() && !isOfflineEffective) {
                          const client = getSupabaseClient();
                          if (client && payload.objetivo !== undefined) {
                            try {
                              await client
                                .from('members')
                                .update({
                                  objetivo: String(payload.objetivo || '').trim(),
                                  updated_at: new Date().toISOString(),
                                })
                                .eq('id', payload.id)
                                .eq('gym_id', activeGymId);
                            } catch {
                              // non-blocking goal sync
                            }
                          }
                        }
                        if (ok && backendOnline) {
                          backendSync.updateMember(payload.id, {
                            ...(payload.nombre ? { nombre: payload.nombre } : {}),
                            ...(payload.sexo ? { sexo: payload.sexo } : {}),
                            ...(payload.objetivo !== undefined ? { objetivo: payload.objetivo } : {}),
                            ...(payload.nivel ? { nivel: payload.nivel } : {}),
                            ...(payload.diasPorSemana ? { diasPorSemana: payload.diasPorSemana } : {}),
                            ...(payload.rutinaSemanal ? { rutinaSemanal: payload.rutinaSemanal } : {}),
                          });
                        }
                      }}
                      onSaveGymRoutineTemplate={(payload) => {
                        const nextState = applyServiceTransition(updateGymRoutineTemplate, payload);
                        if (nextState && backendOnline) {
                          backendSync.updateGym({
                            plantillasRutina: nextState.gymConfig.plantillasRutina,
                          });
                        }
                      }}
                      onSaveManualCoachRoutine={handleSaveManualCoachRoutine}
                      onSaveMemberRoutine={handleSaveMemberRoutine}
                      onDeleteMemberRoutine={async (tpl) => {
                        const targetId = String(tpl?.id || '').trim();
                        if (!targetId) return { ok: false, message: 'ID de plantilla requerido.' };
                        const targetGym = tpl?.gym_id || activeGymId;
                        const res = await deleteMemberRoutineInCloud(targetId, targetGym);
                        if (res?.ok) {
                          commitGymState((prev) => ({
                            ...prev,
                            memberRoutines: (prev.memberRoutines || []).filter(
                              (r) => String(r?.id || '') !== targetId
                            ),
                          }));
                          showToast(res.message || 'Plantilla eliminada ✓');
                        } else {
                          showToast({
                            message: res?.message || 'No se pudo eliminar la plantilla.',
                            variant: 'error',
                          });
                        }
                        return res;
                      }}
                      onResolveFrequencyRequest={handleResolveFrequencyRequest}
                      initialMemberId={preselectedRoutineMemberId}
                      onInitialMemberConsumed={() => setPreselectedRoutineMemberId(null)}
                    />
                  </Suspense>
                </ErrorBoundary>
              )}

              {effectiveGymSubTab === 'machines' && isAdmin && (
                <ErrorBoundary sectionName="Máquinas y Equipos" compact resetKey="gym-machines">
                  <Suspense fallback={<ViewSuspenseFallback compact />}>
                    <MachinesPage
                      machines={scopedMachines}
                      theme={theme}
                      isAdmin={isAdmin}
                      onSaveMachine={handleSaveMachine}
                      onToggleMaintenance={handleToggleMachineMaintenance}
                      onAdjustUnits={handleAdjustMachineUnits}
                      onUpdateOccupancy={handleUpdateMachineOccupancy}
                      onDeleteMachine={handleDeleteMachine}
                    />
                  </Suspense>
                </ErrorBoundary>
              )}

              {effectiveGymSubTab === 'coaches' && isAdmin && (
                <ErrorBoundary sectionName="Coaches" compact resetKey="gym-coaches">
                  <CoachesManagerSection
                    gymId={activeGymId}
                    coaches={scopedCoaches}
                    memberRoutines={scopedMemberRoutines}
                    theme={theme}
                    onSaveCoach={handleSaveCoach}
                    onToggleCoachActive={handleToggleCoachActive}
                    onRefreshCoaches={handleRefreshCoaches}
                  />
                </ErrorBoundary>
              )}
            </div>
          );
        })()}

        {activeTab === 'roulette' && isAdmin && (
          <ErrorBoundary sectionName="Portal del Socio" compact resetKey={activeTab}>
            <Suspense fallback={<ViewSuspenseFallback compact />}>
              <StreakRouletteAdminPage
                gymId={activeGymId}
                operatorName={activeUser?.nombre || staffSession?.nombre || 'Admin'}
                members={scopedMembers}
                accessLogs={scopedAccessLogs}
                diasApertura={gymState.gymConfig?.diasApertura}
                streakRoulettes={scopedStreakRoulettes}
                gymConfig={gymState.gymConfig}
                theme={theme}
                announcements={gymState.announcements || []}
                isAdmin={isAdmin}
                onSaveGymConfig={handleSaveGymConfigPatch}
                onAnnouncementsChange={(nextAnnouncements) => {
                  commitGymState((prev) => ({
                    ...prev,
                    announcements: Array.isArray(nextAnnouncements)
                      ? nextAnnouncements
                      : prev.announcements,
                  }));
                }}
                onSaveRoulette={handleSaveStreakRoulette}
                onSpinNow={handleSpinStreakRouletteNow}
                onFinalizeSpin={handleFinalizeStreakRoulette}
                onMarkDelivered={handleMarkRouletteDelivered}
                onDeleteRoulette={handleDeleteStreakRoulette}
                onRefreshRoulettes={handleRefreshStreakRoulettes}
                onResetSeasonStreaks={handleResetSeasonStreaks}
              />
            </Suspense>
          </ErrorBoundary>
        )}

        {activeTab === 'reports' && isAdmin && canViewCharts && (
          <ErrorBoundary sectionName="Reportes y Cortes" compact resetKey={activeTab}>
            <Suspense fallback={<ViewSuspenseFallback compact />}>
              <ReportsAndCutsPage
                gymId={activeGymId}
                gymConfig={gymState.gymConfig}
                transactions={gymState.transactions}
                expenses={gymState.expenses}
                gymExpenses={scopedGymExpenses}
                shiftHistory={gymState.shiftHistory}
                auditTrail={gymState.auditTrail}
                renewals={scopedRenewals}
                accessLogs={scopedAccessLogs}
                members={scopedMembers}
                theme={theme}
                activeUser={activeUser}
                isAdmin={isAdmin}
                isCashOpen={isHeaderCashOpen}
                onQuickChargeMember={(member) => {
                  if (!member?.id) return;
                  setPreselectedMemberId(member.id);
                  handleSelectTab('membresias');
                }}
                onSaveGymExpense={handleSaveGymExpense}
                onCloneRecurringExpenses={handleCloneRecurringExpenses}
                onDeleteGymExpense={handleDeleteGymExpense}
                onCancelPosSale={
                  canDeleteHistory ? handleCancelPosSale : undefined
                }
              />
            </Suspense>
          </ErrorBoundary>
        )}

        {activeTab === 'settings' && isAdmin && (
          <ErrorBoundary sectionName="Ajustes" compact resetKey={activeTab}>
            <Suspense fallback={<ViewSuspenseFallback compact />}>
              <SettingsPage
                initialSection={initialSettingsSection}
                gymState={gymState}
            gymConfig={gymState.gymConfig}
            members={scopedMembers}
            products={gymState.products}
            theme={theme}
            backendOnline={backendOnline}
            users={gymState.users}
            coaches={scopedCoaches}
            activeUser={activeUser}
            isAdmin={isAdmin}
            onSaveCoach={handleSaveCoach}
            onToggleCoachActive={handleToggleCoachActive}
            onRefreshCoaches={handleRefreshCoaches}
            onSaveGymConfig={handleSaveGymConfigPatch}
            onSaveHardwareConfig={(hwCfg) => {
              applyServiceTransition(updateGymConfig, { hardwareConfig: hwCfg });
              if (!isOfflineEffective && isSupabaseConfigured()) {
                saveGymHardwareConfigToCloud(activeGymId, hwCfg).catch(() => {});
              }
            }}
            localBridgeOnline={localBridgeOnline}
            bridgeStatus={bridgeStatus}
            hardwareStatus={nativeHardwareStatus}
            fingerprintState={fingerprintState}
            ramTemplatesCount={fingerprintState?.ramTemplatesCount || 0}
            syncingTemplates={isSyncingTemplates || Boolean(fingerprintState?.syncingTemplates)}
            onSyncFingerprints={handleManualSyncFingerprints}
            autoCheckinEnabled={autoCheckinEnabled}
            onToggleAutoCheckin={(nextVal) => {
              userOverrodeAutoRef.current = true;
              setAutoCheckinEnabled(Boolean(nextVal));
            }}
            autoListeningActive={autoListeningActive}
            autoUnrecognizedAlert={autoUnrecognizedAlert}
            onPhysicalFingerprintCheckIn={handlePhysicalFingerprintCheckIn}
            onOpenSecondMonitor={handleOpenSecondMonitor}
            onOpenSupportTicket={() => setSupportModalOpen(true)}
            onSimulateFingerprint={() => {
              setPendingUnknownFingerprint({
                template: '',
                sample: '',
                huellaId: `FP-${Date.now().toString().slice(-6)}`,
              });
              showToast('Huella nueva simulada · Selecciona al socio para vincularla.');
            }}
            onSwitchUser={handleSwitchStaffUser}
            onSaveUser={(payload) => {
              const exists = (gymState.users || []).some((u) => u.id === payload.id);
              const ok = applyServiceTransition(saveStaffUser, payload);
              if (ok && backendOnline) {
                if (exists) backendSync.updateUser(payload.id, payload);
                else backendSync.createUser(payload);
              }
            }}
            onDeleteUser={(userId) => {
              const ok = applyServiceTransition(deleteStaffUser, userId);
              if (ok && backendOnline) backendSync.deleteUser(userId);
            }}
            onRestoreBackup={(rawPayload) => {
              const ok = applyServiceTransition(restoreFullBackup, rawPayload);
              if (ok && backendOnline) backendSync.restoreBackup(rawPayload);
            }}
            onDetectUsbPorts={handleDetectUsbPorts}
            onSaveUsbPort={handleSaveUsbPort}
            onTestUsbReader={handleTestUsbReader}
            onSaveTurnstileUsbConfig={handleSaveTurnstileUsbConfig}
            onTestTurnstileUsb={handleTestTurnstileUsb}
            onImportMembersBulk={handleImportMembersBulk}
            onResetDemo={handleResetDemo}
            isResetting={isResetting}
            onResetSystemToZero={handleResetSystemToZero}
            onClearLocalCache={handleClearLocalBrowserCache}
            onResetDatabaseCloudAndLocal={handleResetDatabaseCloudAndLocal}
          />
            </Suspense>
          </ErrorBoundary>
        )}
      </main>

      <footer className="border-t border-zinc-800 bg-[#09090B] py-4 px-4 sm:px-6">
        <div className="mx-auto max-w-7xl flex flex-col sm:flex-row items-center justify-between gap-2 text-sm text-zinc-400">
          <span>
            {gymState.gymConfig?.nombreGym || 'J$O'} ·{' '}
            {backendOnline || isSupabaseConfigured() ? 'Híbrido Nube/Local' : 'Respaldo Local'}
          </span>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setSupportModalOpen(true)}
              className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1 text-xs font-bold text-zinc-200 hover:border-[#E10600] cursor-pointer"
            >
              Reportar falla / Sugerencia
            </button>
            <span className="font-mono font-bold text-zinc-300 tracking-wide">
              {`${gymState.gymConfig?.nombreGym || 'J$O'} · ${
                gymState.gymConfig?.eslogan || 'Gestión de Gimnasios'
              }`}
            </span>
          </div>
        </div>
      </footer>

      {splashDisplay && (
        <CheckinSplashModal
          display={splashDisplay}
          gymConfig={gymState.gymConfig}
          theme={theme}
          onClose={() => setSplashDisplay(null)}
        />
      )}

      {missingPhoneAlertMember && (
        <MissingPhoneAlertModal
          member={missingPhoneAlertMember}
          isSaving={isSavingMissingPhone}
          onSavePhone={handleQuickSaveMemberPhone}
          onClose={() => setMissingPhoneAlertMember(null)}
        />
      )}

      {pendingUnknownFingerprint && (
        <UnknownFingerprintEnrollModal
          isOpen={Boolean(pendingUnknownFingerprint)}
          pendingScan={pendingUnknownFingerprint}
          members={scopedMembers}
          onLinkFingerprint={async ({
            member,
            fingerprintTemplate,
            fingerprintId,
            slot = 'auto',
            fingerLabel = '',
          }) => {
            if (!member?.id) return { ok: false, message: 'Socio inválido.' };
            const resolvedFpId =
              fingerprintId && String(fingerprintId).trim().toUpperCase() !== 'ACTIVA'
                ? String(fingerprintId).trim()
                : member.id;
            const hasExistingPrimary = Boolean(
              String(member.huellaTemplate || member.fingerprint_template || '').trim()
            );
            const resolvedSlot =
              slot === 'alt' ||
              (slot !== 'primary' &&
                hasExistingPrimary &&
                String(member.huellaTemplate || member.fingerprint_template || '').trim() !==
                  String(fingerprintTemplate || '').trim())
                ? 'alt'
                : 'primary';

            const nextState = applyServiceTransition(registerMemberFingerprint, {
              memberId: member.id,
              huellaId: resolvedFpId,
              huellaTemplate: fingerprintTemplate,
              slot: resolvedSlot,
              fingerLabel: fingerLabel || (resolvedSlot === 'alt' ? 'Alternativa' : 'Principal'),
              puertoUsb: gymStateRef.current?.gymConfig?.usbReader?.puerto || 'U.are.U 4500',
            });
            if (nextState) {
              const nextScopedMembers = filterCollectionByGymId(
                nextState.members || [],
                activeGymId
              );
              const nextScopedFps = filterCollectionByGymId(
                nextState.memberFingerprints || [],
                activeGymId
              );
              scopedMembersRef.current = nextScopedMembers;
              fingerprintService.reloadTemplates({
                gymId: activeGymId,
                members: nextScopedMembers,
                memberFingerprints: nextScopedFps,
                graceRuleEnabled: Boolean(nextState.graceRuleEnabled),
                graceDaysLimit: Number(nextState.graceDaysLimit) || 1,
              });
            }
            syncNativeMemberTemplate({
              memberId: member.id,
              memberName: member.nombre || member.name || 'Socio',
              status: member.status || 'active',
              fingerprint_template: fingerprintTemplate,
              fingerprintId: resolvedFpId,
              slot: resolvedSlot,
              gymId: member.gym_id || activeGymId,
            });
            let cloudRes = { ok: true };
            if (!isOfflineEffective && navigator.onLine !== false && isSupabaseConfigured()) {
              cloudRes = await saveMemberFingerprintToCloud({
                memberId: member.id,
                gymId: member.gym_id || activeGymId,
                fingerprintTemplate,
                fingerprintId: resolvedFpId,
                existingMember: member,
                slot: resolvedSlot,
                fingerLabel: fingerLabel || (resolvedSlot === 'alt' ? 'Alternativa' : 'Principal'),
              });
              if (cloudRes?.ok) {
                setCloudSyncBanner({
                  ok: true,
                  message:
                    resolvedSlot === 'alt'
                      ? `✅ 2da huella vinculada a ${member.nombre || member.name} (alt + member_fingerprints)`
                      : `✅ Huella vinculada a ${member.nombre || member.name} en Supabase`,
                });
                showToast(
                  resolvedSlot === 'alt'
                    ? `✅ 2da huella guardada para ${member.nombre || member.name}`
                    : `✅ Huella vinculada a ${member.nombre || member.name} (${resolvedFpId})`
                );
              } else if (cloudRes?.isNetworkError) {
                setCloudReachable(false);
                syncOrQueueOperation('UPDATE_FINGERPRINT', {
                  id: member.id,
                  memberId: member.id,
                  gymId: member.gym_id || activeGymId,
                  fingerprintTemplate,
                  fingerprintId: resolvedFpId,
                  slot: resolvedSlot,
                  fingerLabel: fingerLabel || (resolvedSlot === 'alt' ? 'Alternativa' : 'Principal'),
                  memberSnapshot: member,
                });
                cloudRes = { ok: true, queuedOffline: true };
                showToast(
                  `✅ Huella vinculada localmente (${member.nombre || member.name}). Se sincronizará al volver la red.`
                );
              } else {
                const errMsg = cloudRes?.message || 'Supabase rechazó la actualización de huella.';
                setCloudSyncBanner({
                  ok: false,
                  message: `Error guardando huella en Supabase: ${errMsg}`,
                });
                showToast({
                  message: `Error Supabase: ${errMsg}`,
                  variant: 'error',
                  durationMs: 5000,
                });
              }
            } else {
              if (isSupabaseConfigured()) {
                syncOrQueueOperation('UPDATE_FINGERPRINT', {
                  id: member.id,
                  memberId: member.id,
                  gymId: member.gym_id || activeGymId,
                  fingerprintTemplate,
                  fingerprintId: resolvedFpId,
                  slot: resolvedSlot,
                  fingerLabel: fingerLabel || (resolvedSlot === 'alt' ? 'Alternativa' : 'Principal'),
                  memberSnapshot: member,
                });
              }
              showToast(
                `✅ Huella vinculada a ${member.nombre || member.name} (${resolvedFpId})`
              );
            }
            setAutoUnrecognizedAlert('');
            return cloudRes;
          }}
          onRegisterNewMember={(fpDraft) => {
            setAutoUnrecognizedAlert('');
            setPendingUnknownFingerprint(null);
            setNewMemberFingerprintDraft(fpDraft);
          }}
          onClose={() => setPendingUnknownFingerprint(null)}
        />
      )}

      {newMemberFingerprintDraft && (
        <MemberFormModal
          member={null}
          initialFingerprint={newMemberFingerprintDraft}
          planPrices={gymState.gymConfig?.preciosPlanes}
          gymConfig={gymState.gymConfig}
          usbReader={gymState.gymConfig?.usbReader}
          existingMembers={scopedMembers}
          generalTemplates={scopedMemberRoutines.filter((r) => Boolean(r?.is_general))}
          theme={theme}
          isAdmin={isAdmin}
          onClose={() => setNewMemberFingerprintDraft(null)}
          onSaveMember={handleSaveMemberFromReception}
          onProbeUsb={handleTestUsbReader}
        />
      )}

      {operatorLocked && (
        <OperatorSwitchModal
          gymConfig={gymState.gymConfig}
          users={scopedUsers}
          activeUser={activeUser}
          onUnlockOperator={handleUnlockOperatorWithPin}
          onLogoutGymAccount={performStaffLogout}
          onClose={() => {
            saveOperatorLock(false);
            setOperatorLocked(false);
          }}
        />
      )}

      {handoverConfirmIntent && (() => {
        const handoverCashSummary = computeCashSummary(scopedTransactions, scopedExpenses);
        const handoverFondoInicial = Math.max(
          0,
          Number(gymState.cashShiftSession?.fondoInicialMXN) || 0
        );
        const handoverExpectedCash = Math.max(
          0,
          handoverFondoInicial +
            (handoverCashSummary.byMethod?.Efectivo || 0) -
            (handoverCashSummary.efectivoExpensesMXN || 0)
        );
        const handoverDigitalTotal =
          (handoverCashSummary.byMethod?.Transferencia || 0) +
          (handoverCashSummary.byMethod?.Tarjeta || 0);
        return (
        <ShiftHandoverConfirmModal
          isOpen={Boolean(handoverConfirmIntent)}
          turnoActual={
            resolveAutoShiftInfo({
              cashShiftSession: gymState.cashShiftSession,
              currentShift: gymState.currentShift,
            }).previousOpenShift ||
            detectShiftFromDate()
          }
          operadorNombre={activeUser?.nombre || 'Operador'}
          operadorRol={activeUser?.rol || 'Admin'}
          totalRecaudadoMXN={handoverCashSummary.netTotal}
          fondoInicialMXN={handoverFondoInicial}
          efectivoEsperadoMXN={handoverExpectedCash}
          digitalTotalMXN={handoverDigitalTotal}
          efectivoContadoMXN={null}
          intent={handoverConfirmIntent}
          onCloseAndCut={() => {
            const activeShiftLabel =
              resolveAutoShiftInfo({
                cashShiftSession: gymState.cashShiftSession,
                currentShift: gymState.currentShift,
              }).previousOpenShift || detectShiftFromDate();
            setHandoverConfirmIntent(null);
            setInitialCajaTab('corte');
            handleSelectTab('cash');
            showToast(
              `Captura aguas restantes y cierra el corte del turno ${activeShiftLabel}.`
            );
          }}
          onKeepOpenAndSwitch={() => {
            const pendingIntent = handoverConfirmIntent;
            setHandoverConfirmIntent(null);
            if (pendingIntent === 'logout') {
              performStaffLogout();
            } else {
              performOperatorSwitchLock();
            }
          }}
          onCancel={() => setHandoverConfirmIntent(null)}
        />
        );
      })()}

      {canReception && (
        <GlobalBarcodePOSListener
          products={gymState.products}
          members={scopedMembers}
          gymConfig={gymState.gymConfig}
          theme={theme}
          activeUser={activeUser}
          currentShift={
            typeof gymState.currentShift === 'string'
              ? gymState.currentShift
              : gymState.cashShiftSession?.turno || 'Matutino'
          }
          isCashOpen={gymState.cashShiftSession?.isOpen !== false}
          isAdmin={isAdmin}
          disabled={
            operatorLocked ||
            monitorMode ||
            Boolean(barcodeDraftForNewProduct) ||
            Boolean(pendingUnknownFingerprint) ||
            Boolean(newMemberFingerprintDraft)
          }
          onMemberQrOrBarcodeCheckin={(matchedMember) => {
            const res = handleSimulateCheckIn({
              memberId: matchedMember.id,
              method: 'Escáner HID QR / Código',
            });
            showToast(
              res?.allowed
                ? `Check-in QR/HID OK: ${matchedMember.nombre || matchedMember.name}`
                : `Acceso denegado: ${res?.motivo || 'Membresía vencida'}`
            );
          }}
          onBarcodeMatchedProduct={handleBarcodeMatchedProduct}
          onCompleteSale={handleCompletePosSale}
          onOpenCashShift={handleOpenCashShift}
          onRegisterProductWithBarcode={(code) => setBarcodeDraftForNewProduct(code)}
          onNotify={showToast}
        />
      )}

      <SupportTicketModal
        isOpen={supportModalOpen}
        gymId={activeGymId}
        gymName={gymState.gymConfig?.nombreGym || 'J$O'}
        currentRoute={typeof window !== 'undefined' ? window.location.pathname : '/admin'}
        onTicketCreated={(ticket) => {
          commitGymState((prev) => ({
            ...prev,
            supportTickets: [ticket, ...(prev.supportTickets || []).filter((t) => t.id !== ticket.id)],
          }));
        }}
        onQueueOfflineTicket={(ticketPayload) => {
          enqueueSyncOperation('CREATE_SUPPORT_TICKET', ticketPayload);
          setPendingSyncCount(loadSyncQueue().length);
        }}
        onClose={() => setSupportModalOpen(false)}
      />

      {barcodeDraftForNewProduct && (
        <ProductFormModal
          products={gymState.products}
          initialBarcode={barcodeDraftForNewProduct}
          theme={theme}
          onClose={() => setBarcodeDraftForNewProduct(null)}
          onSaveProduct={async (saved) => {
            const res = await handleSaveProduct(saved);
            if (res !== false && res?.ok !== false) {
              setBarcodeDraftForNewProduct(null);
            }
            return res;
          }}
        />
      )}

      {toast && (
        <div
          role={toast.variant === 'error' ? 'alert' : 'status'}
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-3 rounded-xl border px-4 py-2.5 text-xs font-medium shadow-lg ${
            toast.variant === 'error'
              ? 'border-red-500 bg-red-600 text-white'
              : toast.variant === 'warning'
              ? 'border-amber-400 bg-neutral-950 text-white'
              : 'border-neutral-800 bg-neutral-950 text-white'
          }`}
        >
          <span>{toast.message}</span>
          {toast.actionLabel && toast.onAction && (
            <button
              type="button"
              onClick={() => {
                const fn = toast.onAction;
                setToast(null);
                fn();
              }}
              className="rounded-lg bg-amber-400 px-2.5 py-1 text-[11px] font-extrabold text-neutral-950 hover:bg-amber-300 cursor-pointer shrink-0"
            >
              {toast.actionLabel}
            </button>
          )}
        </div>
      )}

      {confirmedMembershipModal && (() => {
        const modalMemberId = String(confirmedMembershipModal.memberId || '').trim();
        const modalCurrentRoutine = modalMemberId
          ? [...scopedMemberRoutines]
              .filter((r) => !r?.is_general && String(r?.member_id || '') === modalMemberId)
              .sort(
                (a, b) =>
                  new Date(b?.updated_at || 0).getTime() - new Date(a?.updated_at || 0).getTime()
              )[0] || null
          : null;
        const modalRoutineUpdatedStr = modalCurrentRoutine?.updated_at
          ? getMexicoDateString(modalCurrentRoutine.updated_at)
          : '';
        return (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Cobro Confirmado y Socio Listo"
          onClick={() => setConfirmedMembershipModal(null)}
          className="fixed inset-0 z-[9998] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-2xl border border-[#27272A] bg-[#09090B] text-white shadow-2xl"
          >
            <div className="flex items-center justify-between gap-3 border-b border-[#27272A] bg-[#111114] px-5 py-4 sticky top-0 z-10">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#E10600]/15 border border-[#E10600]/40 text-[#E10600]">
                  <CheckCircle2 className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#E10600]">
                    {confirmedMembershipModal.isRenewal ? 'Renovación Confirmada' : 'Membresía Activada'}
                  </div>
                  <h2 className="text-base sm:text-lg font-black text-white truncate">
                    {confirmedMembershipModal.memberName}
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfirmedMembershipModal(null)}
                aria-label="Cerrar modal de cobro confirmado"
                className="rounded-lg border border-[#27272A] bg-[#18181B] p-1.5 text-zinc-400 hover:text-white hover:border-zinc-500 transition cursor-pointer shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Resumen limpio con lo esencial */}
              <div className="rounded-xl border border-[#27272A] bg-[#111114] p-4 grid grid-cols-2 gap-3 text-xs">
                <div className="min-w-0">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    Socio
                  </span>
                  <span className="block text-sm font-black text-white truncate mt-0.5">
                    {confirmedMembershipModal.memberName}
                  </span>
                </div>
                <div className="min-w-0 text-right">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    Plan
                  </span>
                  <span className="block text-sm font-bold text-white truncate mt-0.5">
                    {confirmedMembershipModal.planName || confirmedMembershipModal.planLabel}
                  </span>
                </div>

                <div>
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    Inicia
                  </span>
                  <span className="font-mono font-bold text-zinc-100 mt-0.5 block">
                    {confirmedMembershipModal.startDate || getMexicoDateString()}
                  </span>
                </div>
                <div className="text-right">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    Nuevo vencimiento
                  </span>
                  <span className="font-mono font-black text-emerald-400 mt-0.5 block">
                    {confirmedMembershipModal.validUntil || '—'}
                  </span>
                </div>

                <div className="pt-2 border-t border-[#27272A]">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    Total a cobrar
                  </span>
                  <span className="font-mono text-lg font-black text-[#E10600] mt-0.5 block">
                    {formatMXN(confirmedMembershipModal.amountPaid ?? confirmedMembershipModal.amount)}
                  </span>
                </div>
                <div className="pt-2 border-t border-[#27272A] text-right">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    Método de pago
                  </span>
                  <span className="font-bold text-white mt-0.5 block">
                    {confirmedMembershipModal.paymentMethod || confirmedMembershipModal.method}
                  </span>
                </div>

                <div className="col-span-2 pt-2 border-t border-[#27272A] flex items-center justify-between gap-2 text-[11px] text-zinc-400">
                  <span>
                    Portal: <strong className="font-mono text-zinc-200">{confirmedMembershipModal.portalUrl}</strong>
                  </span>
                  <span className="shrink-0">
                    PIN: <strong className="font-mono text-white tracking-widest">{confirmedMembershipModal.pin}</strong>
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <a
                  href={confirmedMembershipModal.waLink}
                  target="_blank"
                  rel="noreferrer"
                  className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-black text-white shadow-sm hover:bg-emerald-500 transition"
                >
                  <MessageCircle className="h-4 w-4 shrink-0" />
                  <span>Enviar comprobante por WhatsApp</span>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-85" />
                </a>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                          await navigator.clipboard.writeText(confirmedMembershipModal.plainText);
                        }
                        setCopiedWelcomeMsg(true);
                        showToast('Comprobante copiado.');
                        setTimeout(() => setCopiedWelcomeMsg(false), 2500);
                      } catch {
                        showToast('No se pudo copiar automáticamente.');
                      }
                    }}
                    className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#27272A] bg-[#111114] px-3 py-2 text-xs font-bold text-zinc-200 hover:border-zinc-500 hover:text-white transition cursor-pointer"
                  >
                    {copiedWelcomeMsg ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedWelcomeMsg ? 'Copiado ✓' : 'Copiar texto'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setConfirmedMembershipModal(null);
                      handleSelectTab('membresias');
                    }}
                    className="min-h-[40px] inline-flex items-center justify-center rounded-xl bg-[#E10600] px-3 py-2 text-xs font-black text-white hover:bg-red-700 transition cursor-pointer"
                  >
                    Listo
                  </button>
                </div>
              </div>

              {(isAdmin || canReception || canEditCoach) && (
                <div className="rounded-xl border border-[#27272A] bg-[#111114] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-zinc-300 font-semibold flex items-center gap-1.5">
                    <Dumbbell className="h-3.5 w-3.5 text-[#E10600]" />
                    {modalCurrentRoutine ? 'Rutina asignada' : 'Sin rutina personalizada'}
                  </span>
                  <div className="flex items-center gap-2">
                    {(isAdmin || canReception) && (
                      <button
                        type="button"
                        disabled={isSendingRoutineRequest || routineRequestSentDone}
                        onClick={handleRequestRoutineRenewalFromModal}
                        className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-bold text-white hover:border-[#E10600] cursor-pointer disabled:opacity-60"
                      >
                        {routineRequestSentDone
                          ? '✓ Solicitud enviada'
                          : isSendingRoutineRequest
                          ? 'Enviando...'
                          : 'Pedir rutina'}
                      </button>
                    )}
                    {(isAdmin || canEditCoach) && (
                      <button
                        type="button"
                        onClick={() => {
                          if (modalMemberId) setPreselectedRoutineMemberId(modalMemberId);
                          setConfirmedMembershipModal(null);
                          handleSelectTab('routines');
                        }}
                        className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-black text-zinc-950 hover:bg-zinc-200 cursor-pointer"
                      >
                        Editar rutina
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
        );
      })()}

      <ThermalReceiptPrintHost />
    </div>
  );
}

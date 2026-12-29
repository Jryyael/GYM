import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Cpu,
  CreditCard,
  Database,
  Palette,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Smartphone,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { MEMBERSHIP_RATES } from '../data/mockData';
import { downloadJsonBackup, parseBackupFileText } from '../utils/exportData';
import { WEEKDAY_KEYS_ORDER, normalizeOpeningDays } from '../utils/attendanceUtils';
import {
  buildPricesMapFromPlans,
  normalizeGymSchedules,
  normalizeMembershipPlans,
  schedulesToDiasApertura,
} from '../utils/memberEnrich';
import {
  deleteCommunityCommentInCloud,
  deleteCommunityPostAsSuperAdminInCloud,
  fetchAllCommunityForModerationInCloud,
  fetchGymBrandingFromCloud,
  fetchGymSchedulesFromCloud,
  fetchMembershipPlansFromCloud,
  isSupabaseConfigured,
  loadCachedGymBranding,
  resolveBrandingGymId,
  resolveCloudGymFilterId,
  upsertGymBrandingToCloud,
  upsertGymSchedulesToCloud,
  upsertMembershipPlansToCloud,
} from '../services/syncEngine';
import {
  DEFAULT_MOTIVATIONAL_QUOTES,
  normalizeMotivationalQuotes,
} from '../utils/portalRecommendations';
import {
  DEFAULT_BRAND_ACCENT,
  DEFAULT_BRAND_NAME,
  DEFAULT_BRAND_PRIMARY,
  DEFAULT_BRAND_SLOGAN,
  DEFAULT_MONITOR2_CONFIG,
  DEFAULT_ZONE_COLORS,
  isValidHex,
  normalizeHexInput,
} from '../utils/theme';
import BlackHorseLogo from '../components/BlackHorseLogo';
import AnnouncementsAdminSection from '../components/AnnouncementsAdminSection';
import DataMigrationWizard from '../components/DataMigrationWizard';
import HardwareGuidePanel from '../components/HardwareGuidePanel';
import HardwarePeripheralsPanel from '../components/HardwarePeripheralsPanel';
import ImagePickerField from '../components/ImagePickerField';
import LocalBridgeConnectorCard from '../components/LocalBridgeConnectorCard';
import RoleBadge from '../components/RoleBadge';
import TurnstileUsbPanel from '../components/TurnstileUsbPanel';
import UsbReaderPanel from '../components/UsbReaderPanel';

const OFFICIAL_ROLES = [
  { id: 'Admin', label: 'Admin' },
  { id: 'Recepcionista', label: 'Recepcionista' },
  { id: 'Coach', label: 'Coach' },
];

const SETTINGS_SECTIONS = [
  { id: 'branding', label: 'Marca y Pantallas', icon: Palette },
  { id: 'business', label: 'Negocio y Planes', icon: CreditCard },
  { id: 'portal', label: 'Portal del Socio', icon: Smartphone },
  { id: 'staff', label: 'Personal y Roles', icon: Users },
  { id: 'hardware', label: 'Hardware y Recepción', icon: Cpu },
  { id: 'system', label: 'Datos y Sistema', icon: Database },
];

function getOfficialRoleLabel(rol) {
  if (rol === 'Admin') return 'Admin';
  if (rol === 'Coach') return 'Coach';
  return 'Recepcionista';
}

export default function SettingsPage({
  gymState,
  gymConfig: rawGymConfig,
  members = [],
  products = [],
  theme,
  backendOnline,
  users = [],
  activeUser,
  isAdmin = true,
  onSaveGymConfig,
  onSaveHardwareConfig,
  onDetectUsbPorts,
  onSaveUsbPort,
  onTestUsbReader,
  onSaveTurnstileUsbConfig,
  onTestTurnstileUsb,
  onOpenSecondMonitor,
  onSimulateFingerprint,
  onSwitchUser,
  onSaveUser,
  onDeleteUser,
  onRestoreBackup,
  onImportMembersBulk,
  onResetDemo,
  isResetting = false,
  onResetSystemToZero,
  onClearLocalCache,
  onResetDatabaseCloudAndLocal,
  onAnnouncementsChange,
  initialSection = '',
}) {
  const [activeSection, setActiveSection] = useState(initialSection || 'branding');
  useEffect(() => {
    if (initialSection) {
      setActiveSection(initialSection);
    }
  }, [initialSection]);
  const [showNewUserForm, setShowNewUserForm] = useState(false);
  const [showAdvancedHardware, setShowAdvancedHardware] = useState(false);
  const [showHardwareGuide, setShowHardwareGuide] = useState(false);
  const gymConfig = rawGymConfig || gymState?.gymConfig || {};
  const initialPrices = gymConfig.preciosPlanes || MEMBERSHIP_RATES;
  const initialZones = { ...DEFAULT_ZONE_COLORS, ...(gymConfig.coloresPorZona || {}) };
  const initialM2 = { ...DEFAULT_MONITOR2_CONFIG, ...(gymConfig.monitor2Config || {}) };

  const [brandingGymId, setBrandingGymId] = useState(() =>
    resolveBrandingGymId(gymConfig?.gym_id || 'default')
  );
  const portalGymFilterId = resolveCloudGymFilterId(gymConfig?.gym_id || 'default');
  const [wallModPosts, setWallModPosts] = useState([]);
  const [wallModComments, setWallModComments] = useState([]);
  const [wallModLoading, setWallModLoading] = useState(false);
  const [wallModError, setWallModError] = useState('');
  const [wallModFilter, setWallModFilter] = useState('all'); // 'all' | 'anonymous'
  const [wallModConfirmKey, setWallModConfirmKey] = useState('');
  const [wallModBusyKey, setWallModBusyKey] = useState('');

  const loadWallModeration = useCallback(async () => {
    if (!isSupabaseConfigured()) return;
    setWallModLoading(true);
    setWallModError('');
    try {
      const res = await fetchAllCommunityForModerationInCloud({
        gymId: portalGymFilterId,
        limit: 40,
      });
      if (!res?.ok) {
        setWallModError(res?.message || 'No se pudo cargar la moderación del muro.');
        return;
      }
      setWallModPosts(Array.isArray(res.posts) ? res.posts : []);
      setWallModComments(Array.isArray(res.comments) ? res.comments : []);
    } finally {
      setWallModLoading(false);
    }
  }, [portalGymFilterId]);

  useEffect(() => {
    if (activeSection === 'portal') {
      loadWallModeration();
    }
  }, [activeSection, loadWallModeration]);

  const handleDeleteWallModItem = async (kind, item) => {
    if (!isAdmin || !item?.id) return;
    const itemKey = `${kind}:${item.id}`;
    setWallModBusyKey(itemKey);
    setWallModError('');
    try {
      const res =
        kind === 'comment'
          ? await deleteCommunityCommentInCloud(item.id)
          : await deleteCommunityPostAsSuperAdminInCloud(item.id);
      if (!res?.ok) {
        setWallModError(res?.message || 'No se pudo eliminar la publicación.');
        return;
      }
      if (kind === 'comment') {
        setWallModComments((prev) => prev.filter((c) => c.id !== item.id));
      } else {
        setWallModPosts((prev) => prev.filter((p) => p.id !== item.id));
      }
      setWallModConfirmKey('');
    } finally {
      setWallModBusyKey('');
    }
  };
  const initialCachedBrand = loadCachedGymBranding(gymConfig?.gym_id || 'default');
  const [nombreGym, setNombreGym] = useState(
    initialCachedBrand?.gym_name || gymConfig.nombreGym || DEFAULT_BRAND_NAME
  );
  const [eslogan, setEslogan] = useState(
    initialCachedBrand?.tagline ?? (gymConfig.eslogan !== undefined ? gymConfig.eslogan : DEFAULT_BRAND_SLOGAN)
  );
  const [logoUrl, setLogoUrl] = useState(initialCachedBrand?.logo_url ?? gymConfig.logoUrl ?? '');
  const [logoMobileUrl, setLogoMobileUrl] = useState(
    initialCachedBrand?.logo_mobile_url ?? gymConfig.logoMobileUrl ?? ''
  );
  const [brandPrimary, setBrandPrimary] = useState(
    initialCachedBrand?.primary_color || gymConfig.brandPrimary || initialZones.buttonBg || DEFAULT_BRAND_PRIMARY
  );
  const [brandAccent, setBrandAccent] = useState(
    initialCachedBrand?.accent_color || gymConfig.brandAccent || '#FFFFFF'
  );
  const [brandingBgColor, setBrandingBgColor] = useState(
    initialCachedBrand?.bg_color || gymConfig.bgColor || '#09090B'
  );
  const [brandingSaving, setBrandingSaving] = useState(false);
  const [brandingFeedback, setBrandingFeedback] = useState(null);
  const [coloresPorZona, setColoresPorZona] = useState(initialZones);
  const [monitor2Config, setMonitor2Config] = useState(initialM2);
  const [resetKey, setResetKey] = useState(0);

  const [modoSalida, setModoSalida] = useState(gymConfig.modoSalida || 'boton');
  const [whatsappNumero, setWhatsappNumero] = useState(gymConfig.whatsappNumero || '');
  const [ownerWhatsappNumero, setOwnerWhatsappNumero] = useState(
    gymConfig.ownerWhatsappNumero || ''
  );
  const [modoEnvioWhatsapp, setModoEnvioWhatsapp] = useState(
    gymConfig.modoEnvioWhatsapp || 'manual_link'
  );
  const [capacidadMaxima, setCapacidadMaxima] = useState(gymConfig.capacidadMaxima || 120);
  const [mostrarPantallazo, setMostrarPantallazo] = useState(
    gymConfig.mostrarPantallazo !== false
  );

  const [schedules, setSchedules] = useState(() =>
    normalizeGymSchedules(gymConfig.schedules, gymConfig.diasApertura, gymConfig.horarioOperacion)
  );
  const [schedulesSaving, setSchedulesSaving] = useState(false);
  const [schedulesFeedback, setSchedulesFeedback] = useState(null);

  const [membershipPlans, setMembershipPlans] = useState(() =>
    normalizeMembershipPlans(gymConfig.membershipPlans, initialPrices)
  );
  const [plansSaving, setPlansSaving] = useState(false);
  const [plansFeedback, setPlansFeedback] = useState(null);
  const plansDirtyRef = useRef(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [isSavingM2, setIsSavingM2] = useState(false);
  const [m2SavedMsg, setM2SavedMsg] = useState('');

  // Official 3-Role Staff Management state (Admin only)
  const [pinTargetId, setPinTargetId] = useState(null);
  const [pinInput, setPinInput] = useState('');
  const [editingUserId, setEditingUserId] = useState(null);
  const [editUserDraft, setEditUserDraft] = useState({
    nombre: '',
    telefono: '',
    rol: 'Recepcionista',
    pin: '0000',
  });
  const [newUserName, setNewUserName] = useState('');
  const [newUserPhone, setNewUserPhone] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState('Recepcionista');
  const [newUserPin, setNewUserPin] = useState('0000');
  const [newUserAlsoReception, setNewUserAlsoReception] = useState(false);

  // Motivational Quotes & Goal extra notes state
  const [frasesMotivacionales, setFrasesMotivacionales] = useState(() =>
    normalizeMotivationalQuotes(
      Array.isArray(gymConfig.frasesMotivacionales) && gymConfig.frasesMotivacionales.length > 0
        ? gymConfig.frasesMotivacionales
        : DEFAULT_MOTIVATIONAL_QUOTES
    ).map((item) => ({
      ...item,
      autor:
        String(item.autor || '').trim().toUpperCase() === 'J$O'
          ? gymConfig?.nombreGym || 'BLACK HORSE'
          : item.autor,
    }))
  );
  const [newQuoteText, setNewQuoteText] = useState('');
  const [newQuoteAuthor, setNewQuoteAuthor] = useState('');
  const [editingQuoteId, setEditingQuoteId] = useState(null);
  const [editingQuoteDraft, setEditingQuoteDraft] = useState('');
  const [recPerderGrasa, setRecPerderGrasa] = useState(
    gymConfig.recomendacionesObjetivo?.perder_grasa || ''
  );
  const [recGanarMusculo, setRecGanarMusculo] = useState(
    gymConfig.recomendacionesObjetivo?.ganar_musculo || ''
  );

  // Backup restore state
  const backupInputRef = useRef(null);
  const [backupMessage, setBackupMessage] = useState('');
  const [backupError, setBackupError] = useState('');
  const [confirmZeroStep, setConfirmZeroStep] = useState(0);
  const [confirmCloudZeroText, setConfirmCloudZeroText] = useState('');
  const [isClearingLocalCache, setIsClearingLocalCache] = useState(false);
  const [isResettingCloudDb, setIsResettingCloudDb] = useState(false);

  // Keep drafts synchronized if gymConfig is updated externally (restore, reset, session sync)
  useEffect(() => {
    const nextZones = { ...DEFAULT_ZONE_COLORS, ...(gymConfig.coloresPorZona || {}) };
    const cachedBrand = loadCachedGymBranding(brandingGymId);
    setNombreGym(cachedBrand?.gym_name || gymConfig.nombreGym || DEFAULT_BRAND_NAME);
    setEslogan(
      cachedBrand?.tagline ?? (gymConfig.eslogan !== undefined ? gymConfig.eslogan : DEFAULT_BRAND_SLOGAN)
    );
    setLogoUrl(cachedBrand?.logo_url ?? gymConfig.logoUrl ?? '');
    setLogoMobileUrl(cachedBrand?.logo_mobile_url ?? gymConfig.logoMobileUrl ?? '');
    setBrandPrimary(cachedBrand?.primary_color || gymConfig.brandPrimary || nextZones.buttonBg || DEFAULT_BRAND_PRIMARY);
    setBrandAccent(cachedBrand?.accent_color || gymConfig.brandAccent || '#FFFFFF');
    setBrandingBgColor(cachedBrand?.bg_color || gymConfig.bgColor || '#09090B');
    setColoresPorZona(nextZones);
    setMonitor2Config({ ...DEFAULT_MONITOR2_CONFIG, ...(gymConfig.monitor2Config || {}) });
    setModoSalida(gymConfig.modoSalida || 'boton');
    setWhatsappNumero(gymConfig.whatsappNumero || '');
    setOwnerWhatsappNumero(gymConfig.ownerWhatsappNumero || '');
    setModoEnvioWhatsapp(gymConfig.modoEnvioWhatsapp || 'manual_link');
    setCapacidadMaxima(gymConfig.capacidadMaxima || 120);
    setMostrarPantallazo(gymConfig.mostrarPantallazo !== false);
    const prices = gymConfig.preciosPlanes || MEMBERSHIP_RATES;
    setSchedules(
      normalizeGymSchedules(gymConfig.schedules, gymConfig.diasApertura, gymConfig.horarioOperacion)
    );
    if (!plansDirtyRef.current && !plansSaving) {
      setMembershipPlans(normalizeMembershipPlans(gymConfig.membershipPlans, prices));
    }
  }, [gymConfig, plansSaving]);

  useEffect(() => {
    let active = true;
    const cached = loadCachedGymBranding(brandingGymId);
    if (cached) {
      setNombreGym(cached.gym_name || DEFAULT_BRAND_NAME);
      setEslogan(cached.tagline ?? DEFAULT_BRAND_SLOGAN);
      setLogoUrl(cached.logo_url || '');
      setLogoMobileUrl(cached.logo_mobile_url || '');
      setBrandPrimary(cached.primary_color || DEFAULT_BRAND_PRIMARY);
      setBrandAccent(cached.accent_color || '#FFFFFF');
      setBrandingBgColor(cached.bg_color || '#09090B');
    }
    if (!isSupabaseConfigured()) return undefined;
    fetchGymBrandingFromCloud(brandingGymId).then((res) => {
      if (!active || !res?.branding) return;
      const b = res.branding;
      setNombreGym(b.gym_name || DEFAULT_BRAND_NAME);
      setEslogan(b.tagline ?? DEFAULT_BRAND_SLOGAN);
      setLogoUrl(b.logo_url || '');
      setLogoMobileUrl(b.logo_mobile_url || '');
      setBrandPrimary(b.primary_color || DEFAULT_BRAND_PRIMARY);
      setBrandAccent(b.accent_color || '#FFFFFF');
      setBrandingBgColor(b.bg_color || '#09090B');
    });
    return () => {
      active = false;
    };
  }, [brandingGymId]);

  useEffect(() => {
    if (!isSupabaseConfigured()) return undefined;
    let active = true;
    const gymIdScope = gymConfig?.gym_id || 'default';
    fetchGymSchedulesFromCloud(gymIdScope).then((res) => {
      if (active && res?.ok && Array.isArray(res.schedules)) {
        setSchedules(res.schedules);
      }
    });
    fetchMembershipPlansFromCloud(gymIdScope).then((res) => {
      if (active && res?.ok && Array.isArray(res.plans) && !plansDirtyRef.current && !plansSaving) {
        setMembershipPlans(res.plans);
      }
    });
    return () => {
      active = false;
    };
  }, [gymConfig?.gym_id]);

  const handleCopyMondayToWeekdays = () => {
    setSchedules((prev) => {
      const monday = prev.find((d) => d.day_of_week === 1) || prev[0];
      if (!monday) return prev;
      return prev.map((d) =>
        d.day_of_week >= 2 && d.day_of_week <= 5
          ? {
              ...d,
              is_open: Boolean(monday.is_open),
              open_time: monday.open_time || '06:00',
              close_time: monday.close_time || '22:00',
            }
          : d
      );
    });
    setSchedulesFeedback({ ok: true, text: 'Horario del Lunes copiado de Martes a Viernes.' });
  };

  const handleSaveSchedulesOnly = async () => {
    if (schedulesSaving || !isAdmin) return;
    setSchedulesSaving(true);
    setSchedulesFeedback(null);
    const gymIdScope = gymConfig?.gym_id || 'default';
    const normalized = normalizeGymSchedules(schedules);
    const nextDias = schedulesToDiasApertura(normalized);
    const firstOpen = normalized.find((d) => d.is_open) || normalized[0];
    try {
      await onSaveGymConfig?.(
        {
          schedules: normalized,
          diasApertura: nextDias,
          horarioOperacion: {
            apertura: firstOpen?.open_time || '06:00',
            cierre: firstOpen?.close_time || '22:00',
          },
        },
        { stayOnSettings: true }
      );
      if (isSupabaseConfigured()) {
        const res = await upsertGymSchedulesToCloud(normalized, gymIdScope);
        setSchedulesFeedback({
          ok: Boolean(res?.ok),
          text: res?.ok
            ? res.message || 'Horarios guardados en Supabase ✓'
            : `Error Supabase: ${res?.message || 'No se pudieron guardar los horarios.'}`,
        });
      } else {
        setSchedulesFeedback({ ok: true, text: 'Horarios guardados localmente ✓' });
      }
    } catch (err) {
      setSchedulesFeedback({
        ok: false,
        text: err?.message || 'No se pudieron guardar los horarios.',
      });
    } finally {
      setSchedulesSaving(false);
    }
  };

  const handleSavePlansOnly = async () => {
    if (plansSaving || !isAdmin) return;
    setPlansSaving(true);
    setPlansFeedback(null);
    const gymIdScope = gymConfig?.gym_id || 'black-horse';
    const normalizedPlans = normalizeMembershipPlans(membershipPlans);
    try {
      if (isSupabaseConfigured()) {
        const res = await upsertMembershipPlansToCloud(normalizedPlans, gymIdScope);
        if (!res?.ok) {
          setPlansFeedback({
            ok: false,
            text: `Error en la nube: ${res?.message || 'No se pudieron actualizar los precios.'}`,
          });
          return;
        }
        const confirmedPlans = Array.isArray(res.plans) && res.plans.length > 0 ? res.plans : normalizedPlans;
        const confirmedPricesMap = buildPricesMapFromPlans(confirmedPlans);
        plansDirtyRef.current = false;
        setMembershipPlans(confirmedPlans);
        await onSaveGymConfig?.(
          {
            membershipPlans: confirmedPlans,
            preciosPlanes: confirmedPricesMap,
          },
          { stayOnSettings: true }
        );
        setPlansFeedback({
          ok: true,
          text: res.message || 'Precios guardados en Supabase ✓',
        });
      } else {
        const pricesMap = buildPricesMapFromPlans(normalizedPlans);
        plansDirtyRef.current = false;
        await onSaveGymConfig?.(
          {
            membershipPlans: normalizedPlans,
            preciosPlanes: pricesMap,
          },
          { stayOnSettings: true }
        );
        setPlansFeedback({ ok: true, text: 'Precios actualizados localmente ✓' });
      }
    } catch (err) {
      setPlansFeedback({
        ok: false,
        text: err?.message || 'No se pudieron guardar los precios.',
      });
    } finally {
      setPlansSaving(false);
    }
  };

  const handleRestoreDefaultColors = () => {
    setBrandPrimary(DEFAULT_BRAND_PRIMARY);
    setBrandAccent(DEFAULT_BRAND_ACCENT);
    setColoresPorZona({ ...DEFAULT_ZONE_COLORS });
    setResetKey((k) => k + 1);
  };

  const applyBrandPreset = (preset) => {
    if (preset.gymId) setBrandingGymId(resolveBrandingGymId(preset.gymId));
    setNombreGym(preset.nombreGym);
    setEslogan(preset.eslogan);
    setLogoUrl('');
    setLogoMobileUrl('');
    setBrandPrimary(preset.brandPrimary);
    setBrandAccent(preset.brandAccent);
    setBrandingBgColor(preset.headerBg || '#09090B');
    setColoresPorZona((prev) => ({
      ...prev,
      headerBg: preset.headerBg,
      headerText: '#FFFFFF',
      buttonBg: preset.brandPrimary,
      buttonText: '#FFFFFF',
      accentColor: preset.brandPrimary,
    }));
    setResetKey((k) => k + 1);
  };

  const handleSaveBrandingOnly = async () => {
    if (brandingSaving || !isAdmin) return;
    setBrandingSaving(true);
    setBrandingFeedback(null);
    const targetGymId = resolveBrandingGymId(brandingGymId || gymConfig?.gym_id || 'default');
    const primaryHex = isValidHex(brandPrimary) ? brandPrimary.toUpperCase() : DEFAULT_BRAND_PRIMARY;
    const accentHex = isValidHex(brandAccent) ? brandAccent.toUpperCase() : '#FFFFFF';
    const bgHex = isValidHex(brandingBgColor) ? brandingBgColor.toUpperCase() : '#09090B';
    try {
      const cloudRes = await upsertGymBrandingToCloud({
        gym_id: targetGymId,
        gym_name: nombreGym.trim() || DEFAULT_BRAND_NAME,
        tagline: eslogan.trim() || DEFAULT_BRAND_SLOGAN,
        logo_url: logoUrl || '',
        logo_mobile_url: logoMobileUrl || '',
        primary_color: primaryHex,
        accent_color: accentHex,
        bg_color: bgHex,
      });

      const activeIdNorm = resolveBrandingGymId(gymConfig?.gym_id || 'default');
      if (targetGymId === activeIdNorm) {
        await onSaveGymConfig?.(
          {
            nombreGym: cloudRes.branding.gym_name,
            eslogan: cloudRes.branding.tagline,
            logoUrl: cloudRes.branding.logo_url,
            logoMobileUrl: cloudRes.branding.logo_mobile_url,
            brandPrimary: primaryHex,
            brandAccent: accentHex,
            bgColor: bgHex,
            capacidadMaxima: Math.max(10, Number(capacidadMaxima) || 120),
            coloresPorZona: {
              ...coloresPorZona,
              headerBg: bgHex,
              buttonBg: primaryHex,
              accentColor: primaryHex,
            },
          },
          { stayOnSettings: true }
        );
      }

      setBrandingFeedback({
        ok: cloudRes.ok,
        text: cloudRes.ok
          ? `✅ Marca "${cloudRes.branding.gym_name}" (${targetGymId}) guardada en la nube y caché local.`
          : cloudRes.message || 'Guardado en caché local.',
      });
    } catch (err) {
      setBrandingFeedback({
        ok: false,
        text: err?.message || 'No se pudo guardar el branding en Supabase.',
      });
    } finally {
      setBrandingSaving(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting || !isAdmin) return;
    setSaveError('');
    setIsSubmitting(true);

    try {
      const normalizedSchedules = normalizeGymSchedules(schedules);
      const nextDiasApertura = schedulesToDiasApertura(normalizedSchedules);
      const firstOpen = normalizedSchedules.find((d) => d.is_open) || normalizedSchedules[0];
      const normalizedPlans = normalizeMembershipPlans(membershipPlans);
      const nextPrecios = buildPricesMapFromPlans(normalizedPlans);
      const gymIdScope = gymConfig?.gym_id || 'default';

      if (isSupabaseConfigured()) {
        await Promise.all([
          upsertGymSchedulesToCloud(normalizedSchedules, gymIdScope),
          upsertMembershipPlansToCloud(normalizedPlans, gymIdScope),
        ]);
      }

      const primaryHex = isValidHex(brandPrimary) ? brandPrimary.toUpperCase() : DEFAULT_BRAND_PRIMARY;
      const accentHex = isValidHex(brandAccent) ? brandAccent.toUpperCase() : '#FFFFFF';
      const bgHex = isValidHex(brandingBgColor) ? brandingBgColor.toUpperCase() : '#09090B';

      await upsertGymBrandingToCloud({
        gym_id: resolveBrandingGymId(brandingGymId || gymIdScope),
        gym_name: nombreGym.trim() || DEFAULT_BRAND_NAME,
        tagline: eslogan.trim() || DEFAULT_BRAND_SLOGAN,
        logo_url: logoUrl || '',
        logo_mobile_url: logoMobileUrl || '',
        primary_color: primaryHex,
        accent_color: accentHex,
        bg_color: bgHex,
      }).catch(() => {});

      const saveRes = await onSaveGymConfig?.({
        nombreGym: nombreGym.trim() || DEFAULT_BRAND_NAME,
        eslogan: eslogan.trim() || DEFAULT_BRAND_SLOGAN,
        logoUrl,
        logoMobileUrl,
        brandPrimary: primaryHex,
        brandAccent: accentHex,
        bgColor: bgHex,
        coloresPorZona: {
          ...coloresPorZona,
          headerBg: bgHex,
          buttonBg: primaryHex,
          accentColor: primaryHex,
        },
        monitor2Config,
        modoSalida,
        whatsappNumero: whatsappNumero.trim(),
        ownerWhatsappNumero: ownerWhatsappNumero.trim(),
        modoEnvioWhatsapp,
        capacidadMaxima: Math.max(10, Number(capacidadMaxima) || 120),
        mostrarPantallazo,
        schedules: normalizedSchedules,
        horarioOperacion: {
          apertura: firstOpen?.open_time || '06:00',
          cierre: firstOpen?.close_time || '22:00',
        },
        diasApertura: nextDiasApertura,
        frasesMotivacionales,
        recomendacionesObjetivo: {
          ...(gymConfig.recomendacionesObjetivo || {}),
          perder_grasa: recPerderGrasa.trim(),
          ganar_musculo: recGanarMusculo.trim(),
        },
        membershipPlans: normalizedPlans,
        preciosPlanes: nextPrecios,
      });
      if (saveRes && saveRes.cloudOk === false) {
        setSaveError(
          `Guardado localmente, pero falló en Supabase: ${saveRes.message || 'Verifica conexión.'}`
        );
      }
    } catch (err) {
      setSaveError(err?.message || 'No se pudieron guardar los cambios. Intenta de nuevo.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSaveMonitor2 = async () => {
    if (isSavingM2 || !isAdmin) return;
    setIsSavingM2(true);
    setM2SavedMsg('');
    try {
      const saveRes = await onSaveGymConfig?.({ monitor2Config }, { stayOnSettings: true });
      if (saveRes && saveRes.cloudOk === false) {
        setM2SavedMsg(
          `⚠️ Guardado local, error en Supabase: ${saveRes.message || 'Verifica conexión.'}`
        );
      } else {
        setM2SavedMsg('✅ Pantalla de 2do Monitor guardada en Supabase.');
      }
    } catch (err) {
      setM2SavedMsg(`⚠️ ${err?.message || 'No se pudo guardar la pantalla del 2do Monitor.'}`);
    } finally {
      setIsSavingM2(false);
    }
  };

  const handleUserSelect = (u) => {
    if (!u || u.id === activeUser?.id) return;
    if (!isAdmin && u.rol === 'Admin' && u.pin) {
      setPinTargetId(u.id);
      setPinInput('');
      return;
    }
    onSwitchUser?.({ userId: u.id, pin: u.pin });
    setPinTargetId(null);
  };

  const handleConfirmAdminPin = (e) => {
    e.preventDefault();
    if (!pinTargetId) return;
    const ok = onSwitchUser?.({ userId: pinTargetId, pin: pinInput });
    if (ok) {
      setPinTargetId(null);
      setPinInput('');
    }
  };

  const handleAddUser = (e) => {
    e.preventDefault();
    if (!isAdmin || !newUserName.trim()) return;
    const normalizedPin = String(newUserPin || '0000')
      .replace(/\D/g, '')
      .slice(0, 4)
      .padStart(4, '0');
    onSaveUser?.({
      nombre: newUserName.trim(),
      telefono: newUserPhone.trim(),
      email: newUserEmail.trim(),
      password: newUserPassword.trim(),
      rol: newUserRole,
      pin: normalizedPin,
      permisos: {
        editarRutinasCoach: newUserRole === 'Coach' || newUserRole === 'Admin',
        atiendeRecepcion:
          newUserRole === 'Coach' ? Boolean(newUserAlsoReception) : true,
      },
    });
    setNewUserName('');
    setNewUserPhone('');
    setNewUserEmail('');
    setNewUserPassword('');
    setNewUserRole('Recepcionista');
    setNewUserPin('0000');
    setNewUserAlsoReception(false);
  };

  const handleSaveEditedUser = (u) => {
    if (!isAdmin || !editUserDraft.nombre.trim()) return;
    const normalizedPin = String(editUserDraft.pin || '0000')
      .replace(/\D/g, '')
      .slice(0, 4)
      .padStart(4, '0');
    onSaveUser?.({
      ...u,
      nombre: editUserDraft.nombre.trim(),
      telefono: editUserDraft.telefono.trim(),
      rol: editUserDraft.rol,
      pin: normalizedPin,
      permisos: {
        ...(u.permisos || {}),
        editarRutinasCoach:
          editUserDraft.rol === 'Admin' ||
          editUserDraft.rol === 'Coach' ||
          Boolean(u.permisos?.editarRutinasCoach),
        atiendeRecepcion:
          editUserDraft.rol === 'Admin' ||
          editUserDraft.rol === 'Recepcionista' ||
          Boolean(u.permisos?.atiendeRecepcion),
      },
    });
    setEditingUserId(null);
  };

  const handleBackupFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseBackupFileText(text);
      onRestoreBackup?.(parsed);
      setBackupMessage(`Respaldo cargado: ${file.name}`);
    } catch (err) {
      setBackupMessage(err?.message || 'No se pudo leer el archivo JSON.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-5 text-zinc-900">
      {/* Compact Header */}
      <div className="rounded-2xl border border-zinc-200 bg-white shadow-sm px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-zinc-900">Ajustes del Sistema</h1>
          <p className="text-xs sm:text-sm text-zinc-600">
            Administra marca, planes, portal del socio, personal, hardware de recepción y respaldos.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenSecondMonitor}
          className="rounded-xl border border-zinc-200 bg-white px-4 py-2 text-xs sm:text-sm font-semibold text-zinc-900 hover:border-zinc-400 hover:bg-slate-50 cursor-pointer self-start shrink-0"
        >
          Abrir 2do Monitor
        </button>
      </div>

      {!isAdmin && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm font-medium text-amber-900">
          Solo el rol <strong className="text-zinc-900">Admin</strong> puede modificar la configuración, personal, roles y respaldos del gimnasio.
        </div>
      )}

      {/* 2-Column Layout: Vertical Sticky Sidebar (Desktop) + Scrollable Pills (Mobile) */}
      <div className="lg:grid lg:grid-cols-[240px_1fr] lg:gap-6 items-start space-y-4 lg:space-y-0">
        {/* Mobile Horizontal Pills */}
        <nav
          aria-label="Secciones de ajustes"
          className="lg:hidden flex items-center gap-2 overflow-x-auto pb-1 [&::-webkit-scrollbar]:hidden"
        >
          {SETTINGS_SECTIONS.map((sec) => {
            const Icon = sec.icon;
            const isActive = activeSection === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => setActiveSection(sec.id)}
                className={`shrink-0 inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                  isActive
                    ? 'border-[#E10600] bg-[#E10600] text-white shadow-sm'
                    : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:text-zinc-900'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{sec.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Desktop Sticky Sidebar */}
        <aside className="hidden lg:block lg:sticky lg:top-24">
          <nav
            aria-label="Navegación de ajustes"
            className="rounded-2xl border border-zinc-200 bg-white shadow-sm p-2.5 space-y-1"
          >
            <div className="px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-wider text-zinc-400">
              Categorías
            </div>
            {SETTINGS_SECTIONS.map((sec) => {
              const Icon = sec.icon;
              const isActive = activeSection === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => setActiveSection(sec.id)}
                  className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-bold transition cursor-pointer ${
                    isActive
                      ? 'bg-[#E10600] text-white shadow-sm'
                      : 'text-zinc-700 hover:bg-slate-50 hover:text-zinc-900'
                  }`}
                >
                  <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-white' : 'text-zinc-500'}`} />
                  <span className="truncate">{sec.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Main Active Section Panel */}
        <div className="min-w-0 space-y-6">
          {/* SECCIÓN 1: MARCA Y PANTALLAS */}
          {activeSection === 'branding' && (
            <>
              <form
                onSubmit={handleSubmit}
                className={`rounded-2xl border border-zinc-200 bg-white shadow-sm p-5 sm:p-6 space-y-6 ${
                  !isAdmin ? 'opacity-70 pointer-events-none select-none' : ''
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-extrabold text-zinc-900">
                        Personalización de Marca y Sucursal
                      </h2>
                      <span className="rounded-md bg-slate-100 border border-zinc-200 px-2 py-0.5 font-mono text-[10px] font-bold text-zinc-700">
                        Sucursal: {gymConfig?.gym_id || 'gym-centro-01'}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-600 mt-0.5">
                      Identidad visual y colores corporativos aplicados en el panel de recepción y en el portal móvil.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        applyBrandPreset({
                          gymId: 'default',
                          nombreGym: 'BLACK HORSE',
                          eslogan: 'WE MAKE PRO ATHLETES',
                          headerBg: '#09090B',
                          brandPrimary: '#E10600',
                          brandAccent: '#FFFFFF',
                        })
                      }
                      className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-bold text-[#E10600] hover:bg-red-100 cursor-pointer"
                    >
                      Black Horse Rojo/Negro
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        applyBrandPreset({
                          gymId: 'performance',
                          nombreGym: 'Performance',
                          eslogan: 'STRENGTH & CONDITIONING',
                          headerBg: '#09090B',
                          brandPrimary: '#22C55E',
                          brandAccent: '#FFFFFF',
                        })
                      }
                      className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                    >
                      Performance Neón/Negro
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        applyBrandPreset({
                          nombreGym: nombreGym || 'BLACK HORSE',
                          eslogan: eslogan || 'WE MAKE PRO ATHLETES',
                          headerBg: '#18181B',
                          brandPrimary: '#DC2626',
                          brandAccent: '#E4E4E7',
                        })
                      }
                      className="rounded-lg border border-zinc-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-zinc-800 hover:border-[#E10600] cursor-pointer"
                    >
                      Acero/Rojo
                    </button>
                  </div>
                </div>

                {brandingFeedback && (
                  <div
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                      brandingFeedback.ok
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-amber-200 bg-amber-50 text-amber-800'
                    }`}
                  >
                    {brandingFeedback.text}
                  </div>
                )}

                <div className="space-y-4">
                  {/* Dual Vista Previa en Tiempo Real (Desktop Header + Vista Celular /mi-gym) */}
                  <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5">
                    {/* Preview Desktop */}
                    <div
                      style={{ backgroundColor: isValidHex(brandingBgColor) ? brandingBgColor : '#09090B' }}
                      className="xl:col-span-8 rounded-2xl border border-zinc-800 p-4 flex flex-col justify-between gap-3"
                    >
                      <div className="flex items-center justify-between gap-2 border-b border-zinc-800/80 pb-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                          Vista Desktop · Sucursal ({brandingGymId})
                        </span>
                        {(logoUrl || logoMobileUrl) && (
                          <button
                            type="button"
                            onClick={() => {
                              setLogoUrl('');
                              setLogoMobileUrl('');
                            }}
                            className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-zinc-800 cursor-pointer"
                          >
                            Restaurar SVG por defecto
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-4 py-1">
                        <BlackHorseLogo
                          variant="horizontal"
                          brandName={nombreGym || DEFAULT_BRAND_NAME}
                          slogan={eslogan}
                          logoUrl={logoUrl || logoMobileUrl}
                          primaryColor={brandPrimary}
                          accentColor={brandAccent}
                          lightText
                          size="md"
                        />
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-bold text-zinc-300">
                            Membresías
                          </span>
                          <span
                            style={{ backgroundColor: brandPrimary, color: '#FFFFFF' }}
                            className="rounded-lg px-3 py-1 text-[11px] font-extrabold shadow-xs"
                          >
                            Cobrar / Guardar
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-1 border-t border-zinc-800/80 text-[10px] font-mono text-zinc-400">
                        <span>Primario: <strong className="text-white">{brandPrimary}</strong></span>
                        <span>·</span>
                        <span>Acento: <strong className="text-white">{brandAccent}</strong></span>
                      </div>
                    </div>

                    {/* Preview Celular (/mi-gym) */}
                    <div className="xl:col-span-4 rounded-2xl border border-zinc-200 bg-slate-100 p-3 flex flex-col items-center justify-center">
                      <div
                        style={{ backgroundColor: isValidHex(brandingBgColor) ? brandingBgColor : '#09090B' }}
                        className="w-full max-w-[235px] rounded-2xl border-2 border-zinc-700 p-3 space-y-2.5 shadow-lg"
                      >
                        <div className="flex items-center justify-between gap-2 border-b border-zinc-800 pb-2">
                          <span className="text-[10px] font-bold text-zinc-400">Celular (/mi-gym)</span>
                          <BlackHorseLogo
                            variant="compact"
                            brandName={nombreGym || DEFAULT_BRAND_NAME}
                            slogan={eslogan}
                            logoUrl={logoMobileUrl || logoUrl}
                            primaryColor={brandPrimary}
                            accentColor={brandAccent}
                            lightText
                            size="sm"
                          />
                        </div>
                        <div className="rounded-xl border border-zinc-800 bg-[#121215] p-2.5 space-y-1.5">
                          <div className="text-[11px] font-black text-white">Hola, Socio</div>
                          <div
                            style={{ backgroundColor: brandPrimary, color: '#FFFFFF' }}
                            className="w-full rounded-lg py-1.5 text-center text-[10px] font-extrabold"
                          >
                            Ver Mi Rutina Hoy
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wide text-zinc-600 mb-1.5">
                        Código de sucursal
                      </label>
                      <input
                        type="text"
                        value={brandingGymId}
                        onChange={(e) => setBrandingGymId(e.target.value.trim().toLowerCase())}
                        placeholder="default"
                        className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm font-mono font-bold text-zinc-900 focus:border-[#E10600] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wide text-zinc-600 mb-1.5">
                        Nombre del gimnasio
                      </label>
                      <input
                        type="text"
                        value={nombreGym}
                        onChange={(e) => setNombreGym(e.target.value)}
                        placeholder="BLACK HORSE"
                        className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm font-bold text-zinc-900 focus:border-[#E10600] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wide text-zinc-600 mb-1.5">
                        Eslogan
                      </label>
                      <input
                        type="text"
                        value={eslogan}
                        onChange={(e) => setEslogan(e.target.value)}
                        placeholder="WE MAKE PRO ATHLETES"
                        className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-[#E10600] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wide text-zinc-600 mb-1.5">
                        Capacidad máxima en piso
                      </label>
                      <input
                        type="number"
                        min={10}
                        value={capacidadMaxima}
                        onChange={(e) => setCapacidadMaxima(e.target.value)}
                        className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm font-mono text-zinc-900 focus:border-[#E10600] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div key={resetKey} className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                    <div className="rounded-xl border border-zinc-200 bg-slate-50 p-3 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-zinc-900 truncate">
                          Color primario
                        </div>
                        <div className="text-[11px] text-zinc-600">
                          Botones y pestaña activa
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <input
                          type="color"
                          aria-label="Color primario de marca"
                          value={isValidHex(brandPrimary) ? brandPrimary : DEFAULT_BRAND_PRIMARY}
                          onChange={(e) => {
                            const hex = e.target.value.toUpperCase();
                            setBrandPrimary(hex);
                            setColoresPorZona((prev) => ({ ...prev, buttonBg: hex, accentColor: hex }));
                          }}
                          className="h-8 w-9 rounded-lg border border-zinc-300 bg-white p-0.5 cursor-pointer"
                        />
                        <input
                          type="text"
                          value={brandPrimary}
                          onChange={(e) => {
                            const hex = normalizeHexInput(e.target.value);
                            setBrandPrimary(hex);
                            if (isValidHex(hex)) {
                              setColoresPorZona((prev) => ({ ...prev, buttonBg: hex, accentColor: hex }));
                            }
                          }}
                          maxLength={7}
                          className="w-20 rounded-lg border border-zinc-300 bg-white px-2 py-1 font-mono text-xs font-bold uppercase text-zinc-900"
                        />
                      </div>
                    </div>

                    <div className="rounded-xl border border-zinc-200 bg-slate-50 p-3 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-zinc-900 truncate">
                          Color de acento
                        </div>
                        <div className="text-[11px] text-zinc-600">
                          Detalles y tipografía
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <input
                          type="color"
                          aria-label="Color de acento de marca"
                          value={isValidHex(brandAccent) ? brandAccent : '#FFFFFF'}
                          onChange={(e) => {
                            const hex = e.target.value.toUpperCase();
                            setBrandAccent(hex);
                          }}
                          className="h-8 w-9 rounded-lg border border-zinc-300 bg-white p-0.5 cursor-pointer"
                        />
                        <input
                          type="text"
                          value={brandAccent}
                          onChange={(e) => {
                            const hex = normalizeHexInput(e.target.value);
                            setBrandAccent(hex);
                          }}
                          maxLength={7}
                          className="w-20 rounded-lg border border-zinc-300 bg-white px-2 py-1 font-mono text-xs font-bold uppercase text-zinc-900"
                        />
                      </div>
                    </div>

                    <div className="rounded-xl border border-zinc-200 bg-slate-50 p-3 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-zinc-900 truncate">
                          Fondo Header
                        </div>
                        <div className="text-[11px] text-zinc-600">
                          Cabecera superior
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <input
                          type="color"
                          aria-label="Color de fondo de cabecera"
                          value={isValidHex(brandingBgColor) ? brandingBgColor : '#09090B'}
                          onChange={(e) => {
                            const hex = e.target.value.toUpperCase();
                            setBrandingBgColor(hex);
                            setColoresPorZona((prev) => ({ ...prev, headerBg: hex }));
                          }}
                          className="h-8 w-9 rounded-lg border border-zinc-300 bg-white p-0.5 cursor-pointer"
                        />
                        <input
                          type="text"
                          value={brandingBgColor}
                          onChange={(e) => {
                            const hex = normalizeHexInput(e.target.value);
                            setBrandingBgColor(hex);
                            if (isValidHex(hex)) {
                              setColoresPorZona((prev) => ({ ...prev, headerBg: hex }));
                            }
                          }}
                          maxLength={7}
                          className="w-20 rounded-lg border border-zinc-300 bg-white px-2 py-1 font-mono text-xs font-bold uppercase text-zinc-900"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                    <div className="rounded-xl border border-zinc-200 bg-slate-50/70 p-3 space-y-1.5">
                      <ImagePickerField
                        label="Logo Escritorio / 2do Monitor (Horizontal)"
                        value={logoUrl}
                        onChange={setLogoUrl}
                        fallbackLabel={nombreGym}
                        maxSize={520}
                        autoSquareFit={false}
                      />
                      <p className="text-[11px] text-zinc-500">
                        Recomendado: PNG horizontal transparente
                      </p>
                    </div>

                    <div className="rounded-xl border border-zinc-200 bg-slate-50/70 p-3 space-y-1.5">
                      <ImagePickerField
                        label="Logo Celular / App (Cuadrado 1:1)"
                        value={logoMobileUrl}
                        onChange={setLogoMobileUrl}
                        fallbackLabel={nombreGym}
                        maxSize={320}
                        autoSquareFit={true}
                      />
                      <p className="text-[11px] text-zinc-500">
                        Recomendado: isotipo cuadrado 1:1 para /mi-gym y /coach
                      </p>
                    </div>
                  </div>
                </div>

                {saveError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700"
                  >
                    {saveError}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-zinc-200">
                  <button
                    type="button"
                    onClick={handleRestoreDefaultColors}
                    className="rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-800 hover:border-zinc-400 hover:bg-slate-50 cursor-pointer"
                  >
                    Restaurar colores por defecto
                  </button>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={brandingSaving}
                      onClick={handleSaveBrandingOnly}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#E10600] px-4 py-2 text-xs font-extrabold text-white hover:brightness-110 disabled:opacity-50 cursor-pointer shadow-sm"
                    >
                      <Save className="h-3.5 w-3.5 shrink-0" />
                      {brandingSaving ? 'Guardando...' : 'Guardar Marca'}
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmitting || !isAdmin}
                      className="rounded-xl border border-zinc-300 bg-white px-4 py-2 text-xs font-bold text-zinc-900 hover:border-zinc-900 disabled:opacity-50 transition cursor-pointer"
                    >
                      {isSubmitting ? 'Guardando...' : 'Guardar Capacidad y Config'}
                    </button>
                  </div>
                </div>
              </form>

              {/* SEGUNDO MONITOR / PANTALLA CLIENTE */}
              <section
                className={`rounded-2xl border border-zinc-200 bg-white shadow-sm p-5 sm:p-6 space-y-4 ${
                  !isAdmin ? 'opacity-70 pointer-events-none select-none' : ''
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 pb-3">
                  <div>
                    <h2 className="text-base font-extrabold text-zinc-900">
                      Segundo Monitor / Pantalla Cliente
                    </h2>
                    <p className="text-xs text-zinc-600">
                      Textos de bienvenida, logotipo, auto-limpieza y fondo para la pantalla de socios.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenSecondMonitor}
                    className="rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-bold text-zinc-900 hover:border-zinc-400 hover:bg-slate-50 cursor-pointer"
                  >
                    Abrir 2do Monitor
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 mb-1">
                      Línea 1: Ubicación / Sucursal
                    </label>
                    <input
                      type="text"
                      value={monitor2Config.ubicacion ?? 'LA NORIA TEHUANTEPEC'}
                      onChange={(e) =>
                        setMonitor2Config((prev) => ({ ...prev, ubicacion: e.target.value }))
                      }
                      placeholder="LA NORIA TEHUANTEPEC"
                      className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:outline-none focus:border-[#E10600]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 mb-1">
                      Línea 2: Leyenda de autorización
                    </label>
                    <input
                      type="text"
                      value={monitor2Config.subtituloAutorizado ?? 'PERSONAL AUTORIZADO'}
                      onChange={(e) =>
                        setMonitor2Config((prev) => ({ ...prev, subtituloAutorizado: e.target.value }))
                      }
                      placeholder="PERSONAL AUTORIZADO"
                      className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:outline-none focus:border-[#E10600]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 mb-1">
                      Línea 3: Slogan / Bienvenida
                    </label>
                    <input
                      type="text"
                      value={monitor2Config.subtituloBienvenida ?? 'BIENVENIDOS AL GYM DEL MOMENTO'}
                      onChange={(e) =>
                        setMonitor2Config((prev) => ({ ...prev, subtituloBienvenida: e.target.value }))
                      }
                      placeholder="BIENVENIDOS AL GYM DEL MOMENTO"
                      className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:outline-none focus:border-[#E10600]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 mb-1">
                      Auto-limpiar socio tras check-in (segundos, 0 = mantener)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={120}
                      step={5}
                      value={monitor2Config.autoLimpiarSegundos ?? 0}
                      onChange={(e) =>
                        setMonitor2Config((prev) => ({
                          ...prev,
                          autoLimpiarSegundos: Math.max(0, Math.min(120, Number(e.target.value) || 0)),
                        }))
                      }
                      className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 font-mono focus:outline-none focus:border-[#E10600]"
                    />
                  </div>
                </div>

                <ImagePickerField
                  label="Imagen grande de fondo del 2do Monitor (opcional)"
                  value={monitor2Config.imagenFondo}
                  onChange={(val) =>
                    setMonitor2Config((prev) => ({ ...prev, imagenFondo: val }))
                  }
                  fallbackLabel="M2"
                  maxSize={1100}
                />

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 mb-1.5">
                      Capa sobre fondo (Overlay)
                    </label>
                    <select
                      value={monitor2Config.overlayTipo}
                      onChange={(e) =>
                        setMonitor2Config((prev) => ({ ...prev, overlayTipo: e.target.value }))
                      }
                      className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-900 focus:outline-none"
                    >
                      <option value="oscuro">Oscuro sutil (recomendado)</option>
                      <option value="claro">Claro / Blanco sutil</option>
                    </select>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs font-semibold text-zinc-700 mb-1.5">
                      <span>Intensidad overlay</span>
                      <span className="font-mono text-zinc-900">
                        {Math.round((monitor2Config.overlayOpacidad ?? 0.6) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.25}
                      max={0.85}
                      step={0.05}
                      value={monitor2Config.overlayOpacidad ?? 0.6}
                      onChange={(e) =>
                        setMonitor2Config((prev) => ({
                          ...prev,
                          overlayOpacidad: Number(e.target.value),
                        }))
                      }
                      className="w-full accent-[#E10600] cursor-pointer mt-2"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 mb-1.5">
                      Logo en 2do Monitor
                    </label>
                    <select
                      value={monitor2Config.logoPosicion}
                      onChange={(e) =>
                        setMonitor2Config((prev) => ({ ...prev, logoPosicion: e.target.value }))
                      }
                      className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-900 focus:outline-none"
                    >
                      <option value="esquina">Compacto en esquina</option>
                      <option value="grande">Grande en pantalla</option>
                    </select>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-zinc-200">
                  <span
                    className={`text-xs font-semibold ${
                      m2SavedMsg.startsWith('⚠️') ? 'text-amber-700' : 'text-emerald-700'
                    }`}
                  >
                    {m2SavedMsg}
                  </span>
                  <button
                    type="button"
                    disabled={isSavingM2 || !isAdmin}
                    onClick={handleSaveMonitor2}
                    className="rounded-xl bg-[#E10600] px-4 py-2 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50 cursor-pointer"
                  >
                    {isSavingM2 ? 'Guardando...' : 'Guardar Pantalla Cliente'}
                  </button>
                </div>
              </section>
            </>
          )}

          {/* SECCIÓN 2: NEGOCIO Y PLANES */}
          {activeSection === 'business' && (
            <div
              className={`space-y-6 ${
                !isAdmin ? 'opacity-70 pointer-events-none select-none' : ''
              }`}
            >
              {/* Precios de los 5 Planes de Membresía */}
              <section className="rounded-2xl border border-zinc-200 bg-white shadow-sm p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 pb-3">
                  <div>
                    <h2 className="text-base font-extrabold text-zinc-900">
                      Precios de Planes de Membresía (MXN)
                    </h2>
                    <p className="text-xs text-zinc-600">
                      Edita el precio de los 5 planes activos sincronizados en la nube.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={plansSaving}
                    onClick={handleSavePlansOnly}
                    className="whitespace-nowrap inline-flex items-center gap-1.5 rounded-xl bg-[#E10600] px-3.5 py-2 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50 cursor-pointer shadow-sm"
                  >
                    <Save className="h-3.5 w-3.5 shrink-0" />
                    {plansSaving ? 'Guardando...' : 'Guardar precios de planes'}
                  </button>
                </div>

                {plansFeedback && (
                  <div
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                      plansFeedback.ok
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        : 'border-red-200 bg-red-50 text-red-700'
                    }`}
                  >
                    {plansFeedback.text}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                  {membershipPlans.map((plan) => (
                    <div
                      key={plan.id || plan.name}
                      className="rounded-xl border border-zinc-200 bg-slate-50 p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <label className="text-xs font-bold text-zinc-900 leading-tight">
                          {plan.name}
                        </label>
                        <span className="rounded-md bg-white border border-zinc-200 px-1.5 py-0.5 font-mono text-[10px] font-bold text-zinc-700 shrink-0">
                          {plan.duration_days}d
                        </span>
                      </div>
                      <input
                        type="number"
                        min={1}
                        aria-label={`Precio ${plan.name}`}
                        value={plan.price}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          plansDirtyRef.current = true;
                          setMembershipPlans((prev) =>
                            prev.map((p) =>
                              (plan.id && p.id ? p.id === plan.id : p.name === plan.name)
                                ? { ...p, price: nextVal === '' ? '' : Number(nextVal) }
                                : p
                            )
                          );
                        }}
                        className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-base font-mono font-bold text-zinc-900 focus:border-[#E10600] focus:outline-none"
                      />
                    </div>
                  ))}
                </div>
              </section>

              {/* Horarios por día de la semana */}
              <section className="rounded-2xl border border-zinc-200 bg-white shadow-sm p-5 sm:p-6 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 pb-3">
                  <div>
                    <h2 className="text-base font-extrabold text-zinc-900 flex items-center gap-1.5">
                      <Clock className="h-4 w-4 shrink-0 text-[#E10600]" />
                      Horarios por día de la semana ({gymConfig?.gym_id || 'gym-centro-01'})
                    </h2>
                    <p className="text-xs text-zinc-600">
                      Configura apertura y cierre por día (Lunes a Domingo). Los días cerrados deshabilitan sus horas.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopyMondayToWeekdays}
                      className="whitespace-nowrap inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-800 hover:border-zinc-400 hover:bg-slate-50 cursor-pointer"
                    >
                      <Copy className="h-3.5 w-3.5 shrink-0" />
                      Copiar Lunes a Viernes
                    </button>
                    <button
                      type="button"
                      disabled={schedulesSaving}
                      onClick={handleSaveSchedulesOnly}
                      className="whitespace-nowrap inline-flex items-center gap-1.5 rounded-xl bg-[#E10600] px-3.5 py-1.5 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50 cursor-pointer"
                    >
                      <Save className="h-3.5 w-3.5 shrink-0" />
                      {schedulesSaving ? 'Guardando...' : 'Guardar horarios'}
                    </button>
                  </div>
                </div>

                {schedulesFeedback && (
                  <div
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                      schedulesFeedback.ok
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        : 'border-red-200 bg-red-50 text-red-700'
                    }`}
                  >
                    {schedulesFeedback.text}
                  </div>
                )}

                <div className="space-y-2">
                  {schedules.map((row) => (
                    <div
                      key={`sched-day-${row.day_of_week}`}
                      className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 transition ${
                        row.is_open
                          ? 'border-zinc-200 bg-slate-50'
                          : 'border-zinc-200 bg-slate-100 opacity-70'
                      }`}
                    >
                      <div className="flex items-center justify-between sm:justify-start gap-3 min-w-[180px]">
                        <span className="text-sm font-bold text-zinc-900 w-24">
                          {row.day_name}
                        </span>
                        <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(row.is_open)}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setSchedules((prev) =>
                                prev.map((d) =>
                                  d.day_of_week === row.day_of_week
                                    ? { ...d, is_open: checked }
                                    : d
                                )
                              );
                            }}
                            className="h-4 w-4 accent-[#E10600] cursor-pointer"
                          />
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold border ${
                              row.is_open
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                : 'border-red-200 bg-red-50 text-red-700'
                            }`}
                          >
                            {row.is_open ? 'Abierto' : 'Cerrado'}
                          </span>
                        </label>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5 sm:w-auto">
                        <label className="flex items-center gap-1.5 text-xs font-semibold text-zinc-600">
                          <span>Abre:</span>
                          <input
                            type="time"
                            disabled={!row.is_open}
                            aria-label={`Hora apertura ${row.day_name}`}
                            value={row.open_time || '06:00'}
                            onChange={(e) => {
                              const val = e.target.value;
                              setSchedules((prev) =>
                                prev.map((d) =>
                                  d.day_of_week === row.day_of_week
                                    ? { ...d, open_time: val }
                                    : d
                                )
                              );
                            }}
                            className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-mono font-bold text-zinc-900 disabled:opacity-40 disabled:cursor-not-allowed focus:border-[#E10600] focus:outline-none"
                          />
                        </label>
                        <label className="flex items-center gap-1.5 text-xs font-semibold text-zinc-600">
                          <span>Cierra:</span>
                          <input
                            type="time"
                            disabled={!row.is_open}
                            aria-label={`Hora cierre ${row.day_name}`}
                            value={row.close_time || '22:00'}
                            onChange={(e) => {
                              const val = e.target.value;
                              setSchedules((prev) =>
                                prev.map((d) =>
                                  d.day_of_week === row.day_of_week
                                    ? { ...d, close_time: val }
                                    : d
                                )
                              );
                            }}
                            className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-mono font-bold text-zinc-900 disabled:opacity-40 disabled:cursor-not-allowed focus:border-[#E10600] focus:outline-none"
                          />
                        </label>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* Control de Salida y WhatsApp */}
              <form
                onSubmit={handleSubmit}
                className="rounded-2xl border border-zinc-200 bg-white shadow-sm p-5 sm:p-6 space-y-4"
              >
                <div className="border-b border-zinc-200 pb-3">
                  <h2 className="text-base font-extrabold text-zinc-900">
                    Control de Salida y WhatsApp
                  </h2>
                  <p className="text-xs text-zinc-600">
                    Define el flujo del torniquete de salida y los números oficiales de contacto y cortes.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-semibold text-zinc-700 mb-2">
                      Control de salida
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setModoSalida('boton')}
                        className={`rounded-xl border px-3 py-2.5 text-sm font-semibold cursor-pointer ${
                          modoSalida === 'boton'
                            ? 'border-[#E10600] bg-[#E10600] text-white'
                            : 'border-zinc-200 bg-slate-50 text-zinc-700 hover:bg-white'
                        }`}
                      >
                        Salida Libre con Botón
                      </button>
                      <button
                        type="button"
                        onClick={() => setModoSalida('huella')}
                        className={`rounded-xl border px-3 py-2.5 text-sm font-semibold cursor-pointer ${
                          modoSalida === 'huella'
                            ? 'border-[#E10600] bg-[#E10600] text-white'
                            : 'border-zinc-200 bg-slate-50 text-zinc-700 hover:bg-white'
                        }`}
                      >
                        Salida con Huella
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-zinc-700 mb-2">
                      Teléfono / WhatsApp del gimnasio
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={whatsappNumero}
                        onChange={(e) => setWhatsappNumero(e.target.value)}
                        placeholder="525512345678"
                        className="flex-1 rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-sm font-mono text-zinc-900 focus:border-[#E10600] focus:outline-none"
                      />
                      <select
                        value={modoEnvioWhatsapp}
                        onChange={(e) => setModoEnvioWhatsapp(e.target.value)}
                        className="rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-900 focus:outline-none"
                      >
                        <option value="manual_link">Link manual</option>
                        <option value="auto_api">Auto API</option>
                      </select>
                    </div>
                    <div className="mt-3">
                      <label className="block text-sm font-semibold text-zinc-700 mb-1.5">
                        WhatsApp del Dueño (para recibir Cortes de Caja)
                      </label>
                      <input
                        type="text"
                        value={ownerWhatsappNumero}
                        onChange={(e) => setOwnerWhatsappNumero(e.target.value)}
                        placeholder="Ej. 9711234567"
                        className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-sm font-mono text-zinc-900 focus:border-[#E10600] focus:outline-none"
                      />
                      <p className="mt-1 text-[11px] text-zinc-500">
                        Si se deja vacío, los cortes usarán el WhatsApp del gimnasio o te dejarán elegir contacto.
                      </p>
                    </div>
                  </div>
                </div>

                {saveError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700"
                  >
                    {saveError}
                  </div>
                )}

                <div className="flex items-center justify-between pt-3 border-t border-zinc-200">
                  <span className="text-sm text-zinc-600">
                    Estado de nube:{' '}
                    <strong className="text-zinc-900">
                      {backendOnline ? 'Conectado' : 'Modo Local'}
                    </strong>
                  </span>

                  <button
                    type="submit"
                    disabled={isSubmitting || !isAdmin}
                    className="rounded-xl bg-[#E10600] px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50 hover:brightness-110 transition cursor-pointer shadow-sm"
                  >
                    {isSubmitting ? 'Guardando...' : 'Guardar Cambios'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* SECCIÓN 3: PORTAL DEL SOCIO */}
          {activeSection === 'portal' && (
            <div className="space-y-6">
              {/* Avisos, Horarios Especiales y Protección de Racha */}
              <AnnouncementsAdminSection
                gymId={gymConfig?.gym_id || 'default'}
                initialAnnouncements={gymState?.announcements || []}
                theme={theme}
                isAdmin={isAdmin}
                onAnnouncementsChange={onAnnouncementsChange}
              />

              {/* Moderación del Muro (sucursal actual, revela autor real de anónimos) */}
              <section className="rounded-2xl border border-zinc-200 bg-white text-zinc-900 p-5 sm:p-6 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-extrabold text-zinc-900 flex items-center gap-2">
                      <ShieldCheck className="h-4 w-4 text-[#E10600]" />
                      Moderación del Muro
                    </h2>
                    <p className="text-xs text-zinc-600 mt-0.5">
                      Revisa publicaciones y comentarios recientes de tu gimnasio, incluyendo la identidad real de publicaciones anónimas.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setWallModFilter('all')}
                      className={`rounded-full border px-2.5 py-1 text-xs font-bold cursor-pointer ${
                        wallModFilter === 'all'
                          ? 'border-zinc-900 bg-zinc-900 text-white'
                          : 'border-zinc-200 bg-slate-50 text-zinc-700'
                      }`}
                    >
                      Todos ({wallModPosts.length + wallModComments.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setWallModFilter('anonymous')}
                      className={`rounded-full border px-2.5 py-1 text-xs font-bold cursor-pointer ${
                        wallModFilter === 'anonymous'
                          ? 'border-amber-600 bg-amber-500 text-white'
                          : 'border-amber-200 bg-amber-50 text-amber-800'
                      }`}
                    >
                      Solo Anónimos
                    </button>
                    <button
                      type="button"
                      disabled={wallModLoading}
                      onClick={loadWallModeration}
                      className="inline-flex items-center gap-1 rounded-full border border-zinc-200 bg-white px-2.5 py-1 text-xs font-semibold text-zinc-800 hover:border-zinc-400 disabled:opacity-50 cursor-pointer"
                    >
                      <RefreshCw className={`h-3 w-3 ${wallModLoading ? 'animate-spin' : ''}`} />
                      <span>Actualizar</span>
                    </button>
                  </div>
                </div>

                {wallModError && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                    {wallModError}
                  </div>
                )}

                {(() => {
                  const combined = [
                    ...wallModPosts.map((p) => ({ ...p, _modKind: 'post' })),
                    ...wallModComments.map((c) => ({ ...c, _modKind: 'comment' })),
                  ]
                    .filter((it) => wallModFilter !== 'anonymous' || it.is_anonymous)
                    .sort((a, b) =>
                      String(b.created_at || '').localeCompare(String(a.created_at || ''))
                    )
                    .slice(0, 30);

                  if (combined.length === 0) {
                    return (
                      <div className="rounded-xl border border-dashed border-zinc-200 bg-slate-50/70 p-4 text-center text-xs text-zinc-600">
                        {wallModLoading
                          ? 'Cargando actividad del Muro...'
                          : 'No hay publicaciones o comentarios para mostrar en esta sucursal.'}
                      </div>
                    );
                  }

                  return (
                    <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                      {combined.map((item) => {
                        const isComment = item._modKind === 'comment';
                        const itemKey = `${item._modKind}:${item.id}`;
                        const isConfirming = wallModConfirmKey === itemKey;
                        const isBusy = wallModBusyKey === itemKey;
                        return (
                          <div
                            key={`admin-mod-${itemKey}`}
                            className="rounded-xl border border-zinc-200 bg-slate-50/80 p-3 flex flex-col sm:flex-row sm:items-start justify-between gap-2.5"
                          >
                            <div className="min-w-0 space-y-1 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${
                                    isComment
                                      ? 'border-sky-200 bg-sky-50 text-sky-700'
                                      : 'border-zinc-200 bg-white text-zinc-700'
                                  }`}
                                >
                                  {isComment ? 'Comentario' : 'Publicación'}
                                </span>
                                {item.is_anonymous ? (
                                  <span className="rounded-full border border-amber-300 bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                                    Anónimo · Real: {item.real_author_name}
                                  </span>
                                ) : (
                                  <span className="text-xs font-bold text-zinc-900">
                                    {item.real_author_name}
                                  </span>
                                )}
                              </div>
                              {item.content && (
                                <p className="text-xs text-zinc-700 whitespace-pre-wrap break-words">
                                  {item.content}
                                </p>
                              )}
                              {item.photo_url && (
                                <img
                                  src={item.photo_url}
                                  alt="Adjunto en Muro"
                                  className="max-h-28 rounded-lg border border-zinc-200 object-cover"
                                />
                              )}
                            </div>

                            {isAdmin && (
                              <div className="flex items-center gap-1.5 shrink-0">
                                {!isConfirming ? (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => setWallModConfirmKey(itemKey)}
                                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 cursor-pointer"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    <span>Eliminar</span>
                                  </button>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => setWallModConfirmKey('')}
                                      className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-700 cursor-pointer"
                                    >
                                      Cancelar
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => handleDeleteWallModItem(item._modKind, item)}
                                      className="rounded-lg bg-[#E10600] px-2.5 py-1.5 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
                                    >
                                      {isBusy ? 'Borrando...' : 'Confirmar'}
                                    </button>
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </section>

              {/* Frases de Motivación */}
              <section className="rounded-2xl border border-zinc-200 bg-white shadow-sm p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-extrabold text-zinc-900">
                      Frases de Motivación
                    </h2>
                    <p className="text-xs text-zinc-600">
                      Frases propias del gimnasio mostradas en el Portal de Socios. Solo editable por Admin.
                    </p>
                  </div>
                  <span className="rounded-full border border-zinc-200 bg-slate-50 px-3 py-1 text-xs font-bold text-zinc-700">
                    {frasesMotivacionales.filter((q) => q.activa !== false).length} activas
                  </span>
                </div>

                <div className="space-y-2">
                  {frasesMotivacionales.map((q) => {
                    const isEditing = editingQuoteId === q.id;
                    return (
                      <div
                        key={q.id}
                        className={`rounded-xl border p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                          q.activa !== false
                            ? 'border-zinc-200 bg-slate-50'
                            : 'border-zinc-200 bg-slate-100 opacity-65'
                        }`}
                      >
                        <div className="flex-1 min-w-0">
                          {isEditing && isAdmin ? (
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                type="text"
                                value={editingQuoteDraft}
                                onChange={(e) => setEditingQuoteDraft(e.target.value)}
                                className="flex-1 min-w-[200px] rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-900 focus:border-[#E10600] focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  if (!editingQuoteDraft.trim()) return;
                                  const next = frasesMotivacionales.map((item) =>
                                    item.id === q.id
                                      ? { ...item, texto: editingQuoteDraft.trim() }
                                      : item
                                  );
                                  setFrasesMotivacionales(next);
                                  onSaveGymConfig?.({ frasesMotivacionales: next });
                                  setEditingQuoteId(null);
                                }}
                                className="rounded-lg bg-[#E10600] px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
                              >
                                Guardar
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingQuoteId(null)}
                                className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-700 cursor-pointer"
                              >
                                Cancelar
                              </button>
                            </div>
                          ) : (
                            <>
                              <div className="text-xs sm:text-sm font-semibold text-zinc-900">
                                &ldquo;{q.texto}&rdquo;
                              </div>
                              {q.autor && (
                                <div className="text-[11px] text-zinc-500">— {q.autor}</div>
                              )}
                            </>
                          )}
                        </div>

                        {isAdmin && !isEditing && (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                const next = frasesMotivacionales.map((item) =>
                                  item.id === q.id ? { ...item, activa: item.activa === false } : item
                                );
                                setFrasesMotivacionales(next);
                                onSaveGymConfig?.({ frasesMotivacionales: next });
                              }}
                              className={`whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-bold cursor-pointer ${
                                q.activa !== false
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                  : 'border-zinc-200 bg-white text-zinc-600'
                              }`}
                            >
                              {q.activa !== false ? 'Activa ✓' : 'Pausada'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingQuoteId(q.id);
                                setEditingQuoteDraft(q.texto);
                              }}
                              className="whitespace-nowrap rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs font-semibold text-zinc-800 hover:border-zinc-400 cursor-pointer"
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const next = frasesMotivacionales.filter((item) => item.id !== q.id);
                                setFrasesMotivacionales(next);
                                onSaveGymConfig?.({ frasesMotivacionales: next });
                              }}
                              className="whitespace-nowrap rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs font-semibold text-zinc-600 hover:border-[#E10600] hover:text-[#E10600] cursor-pointer"
                            >
                              Eliminar
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {isAdmin && (
                  <div className="pt-3 border-t border-zinc-200 grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                    <div className="sm:col-span-7">
                      <label className="block text-xs font-semibold text-zinc-700 mb-1">
                        Nueva frase motivacional
                      </label>
                      <input
                        type="text"
                        value={newQuoteText}
                        onChange={(e) => setNewQuoteText(e.target.value)}
                        placeholder="Ej. Hoy es un gran día para superar tu marca..."
                        className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs sm:text-sm text-zinc-900 placeholder-zinc-400 focus:border-[#E10600] focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-xs font-semibold text-zinc-700 mb-1">
                        Autor / Firma
                      </label>
                      <input
                        type="text"
                        value={newQuoteAuthor}
                        onChange={(e) => setNewQuoteAuthor(e.target.value)}
                        placeholder="Ej. Coach"
                        className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs sm:text-sm text-zinc-900 placeholder-zinc-400 focus:border-[#E10600] focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (!newQuoteText.trim()) return;
                          const created = {
                            id: `Q-${Date.now().toString().slice(-5)}`,
                            texto: newQuoteText.trim().slice(0, 220),
                            autor: newQuoteAuthor.trim().slice(0, 60) || gymConfig?.nombreGym || 'BLACK HORSE',
                            activa: true,
                          };
                          const next = [created, ...frasesMotivacionales];
                          setFrasesMotivacionales(next);
                          onSaveGymConfig?.({ frasesMotivacionales: next });
                          setNewQuoteText('');
                          setNewQuoteAuthor('');
                        }}
                        className="w-full whitespace-nowrap rounded-xl bg-[#E10600] px-3 py-2 text-xs font-bold text-white hover:brightness-110 cursor-pointer"
                      >
                        Agregar frase
                      </button>
                    </div>
                  </div>
                )}
              </section>

              {/* Notas extra de Coach/Admin & Bienvenida */}
              <form
                onSubmit={handleSubmit}
                className={`rounded-2xl border border-zinc-200 bg-white shadow-sm p-5 sm:p-6 space-y-4 ${
                  !isAdmin ? 'opacity-70 pointer-events-none select-none' : ''
                }`}
              >
                <div className="border-b border-zinc-200 pb-3">
                  <h2 className="text-base font-extrabold text-zinc-900">
                    Notas de Objetivo y Pantalla de Bienvenida
                  </h2>
                  <p className="text-xs text-zinc-600">
                    Mensajes fijos por meta en el portal móvil y comportamiento del pantallazo al validar huella.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 mb-1">
                      Nota extra del Coach/Admin: Perder grasa (Portal)
                    </label>
                    <input
                      type="text"
                      value={recPerderGrasa}
                      onChange={(e) => setRecPerderGrasa(e.target.value)}
                      placeholder="Ej. Pide evaluación corporal quincenal en recepción."
                      className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 placeholder-zinc-400 focus:border-[#E10600] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 mb-1">
                      Nota extra del Coach/Admin: Ganar músculo (Portal)
                    </label>
                    <input
                      type="text"
                      value={recGanarMusculo}
                      onChange={(e) => setRecGanarMusculo(e.target.value)}
                      placeholder="Ej. Registra tus pesos máximos cada viernes en el portal."
                      className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 placeholder-zinc-400 focus:border-[#E10600] focus:outline-none"
                    />
                  </div>
                </div>

                <label className="flex items-center justify-between rounded-xl border border-zinc-200 bg-slate-50 px-4 py-3.5 cursor-pointer">
                  <div>
                    <div className="text-sm font-semibold text-zinc-900">
                      Mostrar pantallazo de bienvenida al validar huella
                    </div>
                    <div className="text-xs text-zinc-600">
                      Se cierra con cualquier tecla o clic y regresa a recepción.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={mostrarPantallazo}
                    onChange={(e) => setMostrarPantallazo(e.target.checked)}
                    className="h-5 w-5 accent-[#E10600] cursor-pointer"
                  />
                </label>

                {saveError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700"
                  >
                    {saveError}
                  </div>
                )}

                <div className="flex items-center justify-end pt-3 border-t border-zinc-200">
                  <button
                    type="submit"
                    disabled={isSubmitting || !isAdmin}
                    className="rounded-xl bg-[#E10600] px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50 hover:brightness-110 transition cursor-pointer shadow-sm"
                  >
                    {isSubmitting ? 'Guardando...' : 'Guardar Cambios'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* SECCIÓN 4: PERSONAL Y ROLES */}
          {activeSection === 'staff' && (
            <section className="rounded-2xl border border-zinc-200 bg-white shadow-sm p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-200 pb-3">
                <div>
                  <h2 className="text-base font-extrabold text-zinc-900">
                    Gestión de Personal y Roles
                  </h2>
                  <p className="text-sm text-zinc-600">
                    <strong className="text-zinc-900">Admin</strong>, <strong className="text-zinc-900">Recepcionista</strong> y <strong className="text-zinc-900">Coach</strong>. Teléfono y PIN sincronizados con el Cambio de Operador.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <span className="rounded-full border border-red-200 bg-red-50 px-3.5 py-1 text-xs font-bold text-[#E10600]">
                    Activo: {activeUser?.nombre} ({getOfficialRoleLabel(activeUser?.rol)})
                  </span>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => setShowNewUserForm((prev) => !prev)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#E10600] px-3.5 py-1.5 text-xs font-bold text-white hover:brightness-110 transition cursor-pointer shadow-sm"
                    >
                      <Plus className="h-3.5 w-3.5 shrink-0" />
                      {showNewUserForm ? 'Cerrar formulario' : '+ Nuevo usuario'}
                    </button>
                  )}
                </div>
              </div>

              {/* Formulario Colapsable de Nuevo Usuario */}
              {isAdmin && showNewUserForm && (
                <form
                  onSubmit={handleAddUser}
                  className="rounded-xl border border-zinc-200 bg-slate-50 p-4 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
                >
                  <div className="sm:col-span-4">
                    <label className="block text-xs font-semibold text-zinc-700 mb-1">
                      Nuevo usuario
                    </label>
                    <input
                      type="text"
                      value={newUserName}
                      onChange={(e) => setNewUserName(e.target.value)}
                      placeholder="Ej. Laura Recepción"
                      className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder-zinc-400 focus:border-[#E10600] focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <label className="block text-xs font-semibold text-zinc-700 mb-1">
                      Teléfono (cambio de operador)
                    </label>
                    <input
                      type="tel"
                      value={newUserPhone}
                      onChange={(e) => setNewUserPhone(e.target.value)}
                      placeholder="10 dígitos"
                      className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm font-mono text-zinc-900 placeholder-zinc-400 focus:border-[#E10600] focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <label className="block text-xs font-semibold text-zinc-700 mb-1">
                      Correo electrónico (opcional)
                    </label>
                    <input
                      type="email"
                      value={newUserEmail}
                      onChange={(e) => setNewUserEmail(e.target.value)}
                      placeholder="laura@tugimnasio.com"
                      className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder-zinc-400 focus:border-[#E10600] focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <label className="block text-xs font-semibold text-zinc-700 mb-1">
                      Contraseña (opcional)
                    </label>
                    <input
                      type="text"
                      value={newUserPassword}
                      onChange={(e) => setNewUserPassword(e.target.value)}
                      placeholder="Mínimo 6 caracteres"
                      className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm font-mono text-zinc-900 placeholder-zinc-400 focus:border-[#E10600] focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <label className="block text-xs font-semibold text-zinc-700 mb-1">Rol</label>
                    <select
                      value={newUserRole}
                      onChange={(e) => setNewUserRole(e.target.value)}
                      className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:outline-none"
                    >
                      {OFFICIAL_ROLES.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-zinc-700 mb-1">PIN</label>
                    <input
                      type="text"
                      value={newUserPin}
                      onChange={(e) => setNewUserPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      maxLength={4}
                      className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm font-mono text-zinc-900 focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <button
                      type="submit"
                      className="w-full rounded-xl bg-[#E10600] px-3 py-2 text-sm font-bold text-white hover:brightness-110 cursor-pointer"
                    >
                      Agregar
                    </button>
                  </div>

                  {newUserRole === 'Coach' && (
                    <label className="sm:col-span-12 flex items-center gap-2 text-xs font-semibold text-zinc-700 pt-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newUserAlsoReception}
                        onChange={(e) => setNewUserAlsoReception(e.target.checked)}
                        className="h-4 w-4 rounded border-zinc-300 accent-[#E10600]"
                      />
                      También atiende recepción (habilita Caja, Mostrador y Acceso para este Coach)
                    </label>
                  )}
                </form>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {users.map((u) => {
                  const officialRole =
                    u.rol === 'Admin' || u.rol === 'Coach' ? u.rol : 'Recepcionista';
                  const isCurrent = activeUser?.id === u.id;
                  const isEditingThis = isAdmin && editingUserId === u.id;
                  const hasCoachPerm =
                    officialRole === 'Admin' ||
                    officialRole === 'Coach' ||
                    Boolean(u.permisos?.editarRutinasCoach);
                  const hasReceptionPerm =
                    officialRole === 'Admin' ||
                    officialRole === 'Recepcionista' ||
                    (officialRole === 'Coach' && Boolean(u.permisos?.atiendeRecepcion));

                  return (
                    <div
                      key={u.id}
                      className={`rounded-xl border p-4 space-y-2.5 ${
                        isCurrent
                          ? 'border-[#E10600] bg-red-50/40'
                          : 'border-zinc-200 bg-slate-50'
                      }`}
                    >
                      {isEditingThis ? (
                        <div className="space-y-2">
                          <input
                            type="text"
                            value={editUserDraft.nombre}
                            onChange={(e) =>
                              setEditUserDraft((prev) => ({ ...prev, nombre: e.target.value }))
                            }
                            placeholder="Nombre completo"
                            className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-900"
                          />
                          <div className="grid grid-cols-3 gap-1.5">
                            <input
                              type="tel"
                              value={editUserDraft.telefono}
                              onChange={(e) =>
                                setEditUserDraft((prev) => ({ ...prev, telefono: e.target.value }))
                              }
                              placeholder="Teléfono"
                              className="rounded-lg border border-zinc-300 bg-white px-2 py-1.5 text-xs font-mono text-zinc-900"
                            />
                            <select
                              value={editUserDraft.rol}
                              onChange={(e) =>
                                setEditUserDraft((prev) => ({ ...prev, rol: e.target.value }))
                              }
                              className="rounded-lg border border-zinc-300 bg-white px-2 py-1.5 text-xs text-zinc-900"
                            >
                              {OFFICIAL_ROLES.map((r) => (
                                <option key={r.id} value={r.id}>
                                  {r.label}
                                </option>
                              ))}
                            </select>
                            <input
                              type="text"
                              maxLength={4}
                              value={editUserDraft.pin}
                              onChange={(e) =>
                                setEditUserDraft((prev) => ({
                                  ...prev,
                                  pin: e.target.value.replace(/\D/g, '').slice(0, 4),
                                }))
                              }
                              placeholder="PIN"
                              className="rounded-lg border border-zinc-300 bg-white px-2 py-1.5 text-xs font-mono text-zinc-900"
                            />
                          </div>
                          <div className="flex justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleSaveEditedUser(u)}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#E10600] px-2.5 py-1 text-xs font-bold text-white cursor-pointer"
                            >
                              <Check className="h-3 w-3" /> Guardar
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingUserId(null)}
                              className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs font-semibold text-zinc-700 cursor-pointer"
                            >
                              <X className="h-3 w-3" /> Cancelar
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-zinc-900 truncate">
                              <RoleBadge nombre={u.nombre} rol={officialRole} />
                            </div>
                            <div className="text-xs text-zinc-600 mt-0.5">
                              {u.telefono ? `${u.telefono}` : 'Sin teléfono'}
                              {isAdmin ? ` · PIN ${u.pin || '0000'}` : ''}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {isCurrent ? (
                              <span className="rounded-lg bg-[#E10600] px-2.5 py-1 text-xs font-bold text-white">
                                En turno
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleUserSelect(u)}
                                className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs font-semibold text-zinc-900 hover:border-zinc-400 cursor-pointer"
                              >
                                Activar
                              </button>
                            )}

                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingUserId(u.id);
                                  setEditUserDraft({
                                    nombre: u.nombre || '',
                                    telefono: u.telefono || '',
                                    rol: officialRole,
                                    pin: u.pin || '0000',
                                  });
                                }}
                                title="Editar usuario o PIN"
                                className="rounded-lg border border-zinc-200 bg-white p-1.5 text-zinc-600 hover:border-zinc-400 hover:text-zinc-900 cursor-pointer"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                            )}

                            {isAdmin && !isCurrent && (
                              <button
                                type="button"
                                onClick={() => onDeleteUser?.(u.id)}
                                className="rounded-lg border border-zinc-200 bg-white px-2 py-1 text-xs font-semibold text-zinc-600 hover:border-[#E10600] hover:text-[#E10600] cursor-pointer"
                              >
                                Quitar
                              </button>
                            )}
                          </div>
                        </div>
                      )}

                      {officialRole === 'Coach' && (
                        <div className="pt-2 border-t border-zinc-200 flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-zinc-700">
                            También atiende recepción (Caja / Acceso)
                          </span>
                          {isAdmin ? (
                            <button
                              type="button"
                              onClick={() =>
                                onSaveUser?.({
                                  ...u,
                                  rol: officialRole,
                                  permisos: {
                                    ...(u.permisos || {}),
                                    editarRutinasCoach: true,
                                    atiendeRecepcion: !hasReceptionPerm,
                                  },
                                })
                              }
                              className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                                hasReceptionPerm
                                  ? 'border-[#E10600] bg-[#E10600] text-white'
                                  : 'border-zinc-200 bg-white text-zinc-600 hover:border-zinc-400'
                              }`}
                            >
                              {hasReceptionPerm ? 'Atiende recepción ✓' : 'Solo Coach'}
                            </button>
                          ) : (
                            <span className="text-xs font-semibold text-zinc-700">
                              {hasReceptionPerm ? 'Atiende recepción ✓' : 'Solo Coach'}
                            </span>
                          )}
                        </div>
                      )}

                      {officialRole === 'Recepcionista' && (
                        <div className="pt-2 border-t border-zinc-200 flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-zinc-700">
                            Editar rutinas (Coach)
                          </span>
                          {isAdmin ? (
                            <button
                              type="button"
                              onClick={() =>
                                onSaveUser?.({
                                  ...u,
                                  rol: officialRole,
                                  permisos: {
                                    ...(u.permisos || {}),
                                    editarRutinasCoach: !hasCoachPerm,
                                  },
                                })
                              }
                              className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                                hasCoachPerm
                                  ? 'border-[#E10600] bg-[#E10600] text-white'
                                  : 'border-zinc-200 bg-white text-zinc-600 hover:border-zinc-400'
                              }`}
                            >
                              {hasCoachPerm ? 'Habilitado ✓' : 'Bloqueado'}
                            </button>
                          ) : (
                            <span className="text-xs font-semibold text-zinc-700">
                              {hasCoachPerm ? 'Habilitado ✓' : 'Bloqueado'}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {pinTargetId && (
                <form
                  onSubmit={handleConfirmAdminPin}
                  className="rounded-xl border border-red-200 bg-red-50 p-4 flex flex-wrap items-center gap-3"
                >
                  <div className="text-sm font-semibold text-zinc-900">
                    Ingresa PIN de Administrador (por defecto: 1010):
                  </div>
                  <input
                    type="password"
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value)}
                    placeholder="PIN"
                    maxLength={8}
                    className="w-28 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm font-mono text-zinc-900 focus:border-[#E10600] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded-xl bg-[#E10600] px-4 py-2 text-xs font-bold text-white cursor-pointer"
                  >
                    Entrar como Admin
                  </button>
                  <button
                    type="button"
                    onClick={() => setPinTargetId(null)}
                    className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 cursor-pointer"
                  >
                    Cancelar
                  </button>
                </form>
              )}
            </section>
          )}

          {/* SECCIÓN 5: HARDWARE Y RECEPCIÓN */}
          {activeSection === 'hardware' && (
            <div className="space-y-4">
              <LocalBridgeConnectorCard
                gymConfig={gymConfig}
                theme={theme}
                onSaveHardwareConfig={onSaveHardwareConfig}
              />

              {/* Acordeón cerrado por defecto para puertos/periféricos avanzados */}
              <div className="rounded-2xl border border-zinc-200 bg-white shadow-sm overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowAdvancedHardware((prev) => !prev)}
                  className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition cursor-pointer"
                >
                  <div>
                    <div className="text-sm font-extrabold text-zinc-900">
                      Configuración avanzada de puertos y periféricos (COM / USB / Impresora)
                    </div>
                    <div className="text-xs text-zinc-600 mt-0.5">
                      Ajustes directos del lector biométrico USB, relé de torniquete, escáner e impresora térmica.
                    </div>
                  </div>
                  {showAdvancedHardware ? (
                    <ChevronUp className="h-5 w-5 text-zinc-500 shrink-0" />
                  ) : (
                    <ChevronDown className="h-5 w-5 text-zinc-500 shrink-0" />
                  )}
                </button>

                {showAdvancedHardware && (
                  <div className="border-t border-zinc-200 p-4 sm:p-5 space-y-4 bg-slate-50/60">
                    <HardwarePeripheralsPanel
                      gymConfig={gymConfig}
                      products={products}
                      theme={theme}
                      onSaveHardwareConfig={onSaveHardwareConfig}
                      onSimulateFingerprint={onSimulateFingerprint}
                    />

                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                      <UsbReaderPanel
                        usbReader={gymState?.usbReader}
                        theme={theme}
                        onDetectPorts={onDetectUsbPorts}
                        onSavePort={onSaveUsbPort}
                        onTestReader={onTestUsbReader}
                      />

                      <TurnstileUsbPanel
                        turnstileUsb={gymState?.turnstileUsb}
                        theme={theme}
                        onDetectPorts={onDetectUsbPorts}
                        onSaveConfig={onSaveTurnstileUsbConfig}
                        onTestTurnstile={onTestTurnstileUsb}
                      />
                    </div>

                    <div className="rounded-2xl border border-zinc-200 bg-white shadow-sm px-5 py-3 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-zinc-600">
                        Referencia técnica de conexiones físicas Wiegand / Relay / Puerto COM
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowHardwareGuide((v) => !v)}
                        className="rounded-xl border border-zinc-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-zinc-900 hover:border-zinc-400 cursor-pointer"
                      >
                        {showHardwareGuide ? 'Ocultar guía técnica' : 'Ver guía técnica de conexiones'}
                      </button>
                    </div>

                    {showHardwareGuide && <HardwareGuidePanel />}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SECCIÓN 6: DATOS Y SISTEMA */}
          {activeSection === 'system' && (
            <div className="space-y-6">
              {/* Importación / Exportación Masiva Excel (Solo Admin) */}
              {isAdmin && typeof onImportMembersBulk === 'function' && (
                <DataMigrationWizard
                  gymConfig={gymConfig}
                  existingMembers={members}
                  theme={theme}
                  canImport={isAdmin}
                  onImportMembersBulk={onImportMembersBulk}
                />
              )}

              {/* Respaldo del Sistema (JSON) y Mantenimiento */}
              <section className="rounded-2xl border border-zinc-200 bg-white shadow-sm p-5 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h2 className="text-base font-extrabold text-zinc-900">
                      Respaldo del Sistema (JSON)
                    </h2>
                    <p className="text-sm text-zinc-600 mt-0.5">
                      Descarga una copia completa de socios, cortes, equipos y ajustes o restaura desde un archivo previo.
                    </p>
                    {backupMessage && (
                      <p className="text-xs font-semibold text-emerald-700 mt-1.5">{backupMessage}</p>
                    )}
                    {backupError && (
                      <p className="text-xs font-semibold text-red-700 mt-1.5">{backupError}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        downloadJsonBackup(gymState);
                        setBackupError('');
                        setBackupMessage('Respaldo JSON descargado.');
                      }}
                      className="rounded-xl border border-zinc-300 bg-white px-4 py-2.5 text-sm font-semibold text-zinc-900 hover:border-zinc-950 transition cursor-pointer"
                    >
                      Descargar respaldo (JSON)
                    </button>

                    {isAdmin && (
                      <>
                        <input
                          ref={backupInputRef}
                          type="file"
                          accept=".json,application/json"
                          onChange={handleBackupFileChange}
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => backupInputRef.current?.click()}
                          className="rounded-xl bg-[#E10600] px-4 py-2.5 text-sm font-bold text-white hover:brightness-110 transition cursor-pointer"
                        >
                          Restaurar respaldo
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Mantenimiento */}
                <div className="pt-4 border-t border-zinc-200 space-y-3">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-zinc-500">
                    Mantenimiento
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-slate-50 border border-zinc-200 p-4">
                    <div className="space-y-0.5">
                      <div className="text-xs font-extrabold uppercase tracking-wider text-zinc-900">
                        Limpiar caché local de este navegador
                      </div>
                      <p className="text-xs text-zinc-600">
                        Borra la copia temporal y cola offline de esta computadora/navegador y recarga los datos reales directo desde la nube sin borrar socios en el servidor.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isClearingLocalCache}
                      onClick={async () => {
                        setIsClearingLocalCache(true);
                        setBackupError('');
                        setBackupMessage('');
                        try {
                          if (onClearLocalCache) {
                            const res = await onClearLocalCache();
                            setBackupMessage(res?.message || 'Caché local limpiada y recargada desde la nube.');
                          } else {
                            onResetSystemToZero?.();
                            setBackupMessage('Caché local reiniciada.');
                          }
                        } catch (err) {
                          setBackupError(err?.message || 'No se pudo limpiar la caché local.');
                        } finally {
                          setIsClearingLocalCache(false);
                        }
                      }}
                      className="shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 rounded-xl bg-zinc-950 px-4 py-2 text-xs font-bold text-white hover:bg-zinc-800 disabled:opacity-50 transition cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      {isClearingLocalCache ? 'Limpiando...' : 'Limpiar caché local de este navegador'}
                    </button>
                  </div>

                  {isAdmin && typeof onResetDemo === 'function' && (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-slate-50 border border-zinc-200 p-4">
                      <div className="space-y-0.5">
                        <div className="text-xs font-extrabold uppercase tracking-wider text-zinc-900">
                          Restaurar datos demo
                        </div>
                        <p className="text-xs text-zinc-600">
                          Carga un conjunto inicial de demostración en el estado local del navegador para pruebas rápidas.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={isResetting}
                        onClick={onResetDemo}
                        className="shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-4 py-2 text-xs font-bold text-zinc-900 hover:border-zinc-900 disabled:opacity-50 transition cursor-pointer"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        {isResetting ? 'Restaurando...' : 'Restaurar datos demo'}
                      </button>
                    </div>
                  )}
                </div>
              </section>

              {/* Zona de Peligro (Separada visualmente con borde rojo sutil) */}
              {isAdmin && (onResetDatabaseCloudAndLocal || onResetSystemToZero) && (
                <section className="rounded-2xl border border-red-200 bg-red-50/70 shadow-sm p-5 sm:p-6 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#E10600]">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>Zona de Peligro</span>
                  </div>

                  <div className="flex flex-col gap-3 rounded-xl bg-white border border-red-200 p-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <div className="text-xs font-extrabold uppercase tracking-wider text-red-800">
                          Reiniciar base de datos en cero (Nube + Local)
                        </div>
                        <p className="text-xs text-red-700">
                          Elimina permanentemente socios, asistencias, transacciones de caja y gastos operativos en la nube y en todos los dispositivos conectados.
                        </p>
                      </div>

                      {confirmZeroStep === 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmCloudZeroText('');
                            setBackupError('');
                            setConfirmZeroStep(1);
                          }}
                          className="shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 rounded-xl border border-red-300 bg-white px-3.5 py-2 text-xs font-extrabold text-red-700 hover:bg-[#E10600] hover:text-white hover:border-[#E10600] transition cursor-pointer"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Reiniciar base de datos en cero (Nube + Local)
                        </button>
                      )}
                    </div>

                    {confirmZeroStep === 1 && (
                      <div className="rounded-xl border border-red-300 bg-red-50/60 p-3.5 space-y-2.5">
                        <p className="text-xs font-bold text-red-900">
                          Confirmación obligatoria: escribe exactamente <span className="font-mono bg-red-100 px-1.5 py-0.5 rounded text-[#E10600]">BORRAR TODO</span> para vaciar socios, accesos, cobros y gastos en Nube + Local:
                        </p>
                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                          <input
                            type="text"
                            value={confirmCloudZeroText}
                            onChange={(e) => setConfirmCloudZeroText(e.target.value)}
                            placeholder="Escribe BORRAR TODO"
                            className="flex-1 rounded-xl border border-red-300 bg-white px-3 py-2 text-xs font-mono font-bold text-zinc-900 uppercase focus:border-[#E10600] focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={isResettingCloudDb || confirmCloudZeroText.trim() !== 'BORRAR TODO'}
                            onClick={async () => {
                              if (confirmCloudZeroText.trim() !== 'BORRAR TODO') return;
                              setIsResettingCloudDb(true);
                              setBackupError('');
                              setBackupMessage('');
                              try {
                                if (onResetDatabaseCloudAndLocal) {
                                  const res = await onResetDatabaseCloudAndLocal();
                                  if (res?.ok) {
                                    setBackupMessage(res.message || 'Base de datos reiniciada en cero (Nube + Local).');
                                    setConfirmZeroStep(0);
                                    setConfirmCloudZeroText('');
                                  } else {
                                    setBackupError(res?.message || 'Error reiniciando base de datos en la nube.');
                                  }
                                } else {
                                  onResetSystemToZero?.();
                                  setConfirmZeroStep(0);
                                  setConfirmCloudZeroText('');
                                  setBackupMessage('Sistema reiniciado en ceros.');
                                }
                              } finally {
                                setIsResettingCloudDb(false);
                              }
                            }}
                            className="whitespace-nowrap inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#E10600] px-4 py-2 text-xs font-extrabold text-white hover:brightness-110 disabled:opacity-45 cursor-pointer"
                          >
                            <Check className="h-3.5 w-3.5" />
                            {isResettingCloudDb ? 'Borrando Nube + Local...' : 'Confirmar borrado total'}
                          </button>
                          <button
                            type="button"
                            disabled={isResettingCloudDb}
                            onClick={() => {
                              setConfirmZeroStep(0);
                              setConfirmCloudZeroText('');
                            }}
                            className="whitespace-nowrap rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-bold text-zinc-700 hover:bg-zinc-100 cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

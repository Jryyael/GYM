import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Check, Clock, Copy, Pencil, Pipette, RotateCcw, Save, X } from 'lucide-react';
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
  fetchGymBrandingFromCloud,
  fetchGymSchedulesFromCloud,
  fetchMembershipPlansFromCloud,
  isSupabaseConfigured,
  loadCachedGymBranding,
  resolveBrandingGymId,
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
  expandShortHex,
  getContrastText,
  isValidHex,
  normalizeHexInput,
} from '../utils/theme';
import BlackHorseLogo from '../components/BlackHorseLogo';
import AnnouncementsAdminSection from '../components/AnnouncementsAdminSection';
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

function getOfficialRoleLabel(rol) {
  if (rol === 'Admin') return 'Admin';
  if (rol === 'Coach') return 'Coach';
  return 'Recepcionista';
}

const QUICK_COLOR_SWATCHES = [
  '#0A0A0A',
  '#111827',
  '#1E293B',
  '#065F46',
  '#059669',
  '#1D4ED8',
  '#4F46E5',
  '#7C3AED',
  '#BE123C',
  '#DC2626',
  '#D97706',
  '#F8FAFC',
];

function HexZonePicker({
  label,
  description,
  hexValue,
  onChangeHex,
  textMode,
  onChangeTextMode,
}) {
  const [textDraft, setTextDraft] = useState(hexValue);
  const [invalidHex, setInvalidHex] = useState(false);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [popoverCoords, setPopoverCoords] = useState({ top: 120, left: 24 });
  const pickerTriggerRef = useRef(null);
  const popoverRef = useRef(null);

  useEffect(() => {
    setTextDraft(hexValue);
    setInvalidHex(false);
  }, [hexValue]);

  useEffect(() => {
    if (!popoverOpen || typeof window === 'undefined') return undefined;
    const handleOutside = (e) => {
      if (
        popoverRef.current &&
        !popoverRef.current.contains(e.target) &&
        pickerTriggerRef.current &&
        !pickerTriggerRef.current.contains(e.target)
      ) {
        setPopoverOpen(false);
      }
    };
    const handleKey = (e) => {
      if (e.key === 'Escape') setPopoverOpen(false);
    };
    const handleReposition = () => {
      if (!pickerTriggerRef.current) return;
      const rect = pickerTriggerRef.current.getBoundingClientRect();
      const vw = window.innerWidth || 1024;
      const vh = window.innerHeight || 768;
      const width = 264;
      const height = 235;
      const left = Math.max(12, Math.min(rect.left, vw - width - 12));
      const top =
        rect.bottom + 8 + height > vh
          ? Math.max(12, rect.top - height - 8)
          : rect.bottom + 8;
      setPopoverCoords({ top, left });
    };
    handleReposition();
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    window.addEventListener('scroll', handleReposition, true);
    window.addEventListener('resize', handleReposition);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('scroll', handleReposition, true);
      window.removeEventListener('resize', handleReposition);
    };
  }, [popoverOpen]);

  const safeColor = isValidHex(hexValue) ? hexValue : '#0A0A0A';
  const previewText = getContrastText(safeColor, textMode || 'auto');

  const handleTextChange = (raw) => {
    const normalized = normalizeHexInput(raw);
    setTextDraft(normalized);
    const expanded = expandShortHex(normalized);
    if (isValidHex(expanded)) {
      setInvalidHex(false);
      onChangeHex(expanded);
    } else {
      setInvalidHex(true);
    }
  };

  const handleColorInput = (hex) => {
    const upper = hex.toUpperCase();
    setTextDraft(upper);
    setInvalidHex(false);
    onChangeHex(upper);
  };

  const handleNativeEyeDropper = async () => {
    try {
      if (typeof window !== 'undefined' && 'EyeDropper' in window) {
        const dropper = new window.EyeDropper();
        const result = await dropper.open();
        if (result?.sRGBHex) {
          handleColorInput(result.sRGBHex);
        }
      }
    } catch {
      // User cancelled eyedropper
    }
  };

  const portalPopover =
    popoverOpen && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label={`Paleta y gotero de color: ${label}`}
            style={{ top: `${popoverCoords.top}px`, left: `${popoverCoords.left}px` }}
            className="fixed z-[9999] w-[264px] rounded-2xl border border-zinc-200 bg-white p-3.5 shadow-2xl space-y-3 text-zinc-900"
          >
            <div className="flex items-center justify-between gap-2 border-b border-zinc-200 pb-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-zinc-500">
                Selector de Color
              </span>
              <button
                type="button"
                onClick={() => setPopoverOpen(false)}
                className="rounded-lg bg-zinc-100 border border-zinc-200 px-2 py-0.5 text-[11px] font-bold text-zinc-800 hover:bg-zinc-200 cursor-pointer"
              >
                Cerrar
              </button>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="color"
                value={safeColor}
                onChange={(e) => handleColorInput(e.target.value)}
                aria-label={`Selector libre ${label}`}
                className="h-10 w-12 rounded-lg border border-zinc-300 bg-white p-0.5 cursor-pointer shrink-0"
              />
              <div className="flex-1 text-xs">
                <div className="font-mono font-bold text-zinc-900">{safeColor}</div>
                <div className="text-[11px] text-zinc-500">Elige del espectro o paleta</div>
              </div>
              {typeof window !== 'undefined' && 'EyeDropper' in window && (
                <button
                  type="button"
                  onClick={handleNativeEyeDropper}
                  title="Usar gotero de pantalla"
                  className="rounded-lg border border-zinc-200 bg-slate-50 p-2 text-zinc-700 hover:border-zinc-400 cursor-pointer shrink-0"
                >
                  <Pipette className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-6 gap-1.5">
              {QUICK_COLOR_SWATCHES.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  onClick={() => handleColorInput(swatch)}
                  aria-label={`Color ${swatch}`}
                  style={{ backgroundColor: swatch }}
                  className={`h-7 w-full rounded-lg border cursor-pointer transition hover:scale-105 ${
                    safeColor.toUpperCase() === swatch
                      ? 'border-zinc-900 ring-2 ring-[#E10600]'
                      : 'border-zinc-300'
                  }`}
                />
              ))}
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div className="rounded-xl border border-zinc-200 bg-slate-50 p-4 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-sm font-bold text-zinc-900">{label}</div>
          <div className="text-xs text-zinc-600">{description}</div>
        </div>
        <span
          style={{ backgroundColor: safeColor, color: previewText }}
          className="rounded-lg border border-zinc-300 px-3 py-1 text-xs font-semibold shrink-0"
        >
          Vista previa
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <button
          ref={pickerTriggerRef}
          type="button"
          aria-expanded={popoverOpen}
          aria-label={`Abrir paleta y gotero para ${label}`}
          onClick={() => setPopoverOpen((v) => !v)}
          className="inline-flex items-center gap-2 h-10 rounded-xl border border-zinc-300 bg-white px-2.5 text-xs font-bold text-zinc-900 hover:border-zinc-500 cursor-pointer"
        >
          <span
            style={{ backgroundColor: safeColor }}
            className="h-5 w-5 rounded-md border border-zinc-300 shrink-0"
          />
          <Pipette className="h-3.5 w-3.5 text-zinc-500 shrink-0" />
          <span>Paleta</span>
        </button>

        <input
          type="color"
          value={safeColor}
          onChange={(e) => handleColorInput(e.target.value)}
          aria-label={`Selector de color ${label}`}
          className="h-10 w-12 rounded-lg border border-zinc-300 bg-white p-0.5 cursor-pointer"
        />
        <input
          type="text"
          value={textDraft}
          onChange={(e) => handleTextChange(e.target.value)}
          onBlur={() => {
            if (!isValidHex(expandShortHex(textDraft))) {
              setTextDraft(safeColor);
              setInvalidHex(false);
            }
          }}
          maxLength={7}
          placeholder="#0A0A0A"
          className={`w-32 rounded-xl border bg-white px-3 py-2 text-sm font-mono font-semibold text-zinc-900 focus:outline-none ${
            invalidHex ? 'border-[#E10600]' : 'border-zinc-300 focus:border-[#E10600]'
          }`}
        />

        {onChangeTextMode && (
          <select
            value={textMode || 'auto'}
            onChange={(e) => onChangeTextMode(e.target.value)}
            className="rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:outline-none"
          >
            <option value="auto">Texto automático</option>
            <option value="#FFFFFF">Texto blanco</option>
            <option value="#0A0A0A">Texto negro</option>
          </select>
        )}
      </div>

      {portalPopover}

      {invalidHex && (
        <p className="text-xs text-[#E10600] font-semibold">
          Ingresa un código #HEX válido de 6 dígitos (ej. #111827).
        </p>
      )}
    </div>
  );
}

export default function SettingsPage({
  gymState,
  gymConfig: rawGymConfig,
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
  onOpenSupportTicket,
  onSimulateFingerprint,
  onSwitchUser,
  onSaveUser,
  onDeleteUser,
  onRestoreBackup,
  onResetSystemToZero,
  onClearLocalCache,
  onResetDatabaseCloudAndLocal,
  onAnnouncementsChange,
}) {
  const [showHardwareGuide, setShowHardwareGuide] = useState(false);
  const gymConfig = rawGymConfig || gymState?.gymConfig || {};
  const initialPrices = gymConfig.preciosPlanes || MEMBERSHIP_RATES;
  const initialZones = { ...DEFAULT_ZONE_COLORS, ...(gymConfig.coloresPorZona || {}) };
  const initialM2 = { ...DEFAULT_MONITOR2_CONFIG, ...(gymConfig.monitor2Config || {}) };

  const [brandingGymId, setBrandingGymId] = useState(() =>
    resolveBrandingGymId(gymConfig?.gym_id || 'default')
  );
  const initialCachedBrand = loadCachedGymBranding(gymConfig?.gym_id || 'default');
  const [nombreGym, setNombreGym] = useState(
    initialCachedBrand?.gym_name || gymConfig.nombreGym || DEFAULT_BRAND_NAME
  );
  const [eslogan, setEslogan] = useState(
    initialCachedBrand?.tagline ?? (gymConfig.eslogan !== undefined ? gymConfig.eslogan : DEFAULT_BRAND_SLOGAN)
  );
  const [logoUrl, setLogoUrl] = useState(initialCachedBrand?.logo_url ?? gymConfig.logoUrl ?? '');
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
    )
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
            brandPrimary: primaryHex,
            brandAccent: accentHex,
            bgColor: bgHex,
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
        primary_color: primaryHex,
        accent_color: accentHex,
        bg_color: bgHex,
      }).catch(() => {});

      await onSaveGymConfig?.({
        nombreGym: nombreGym.trim() || DEFAULT_BRAND_NAME,
        eslogan: eslogan.trim() || DEFAULT_BRAND_SLOGAN,
        logoUrl,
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
      await onSaveGymConfig?.({ monitor2Config });
      setM2SavedMsg('Pantalla de 2do Monitor guardada.');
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
    <div className="max-w-7xl mx-auto space-y-6 text-zinc-900">
      {/* Header */}
      <div className="rounded-2xl border border-zinc-200 bg-white shadow-sm p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-zinc-900">Ajustes del Sistema</h1>
          <p className="text-sm text-zinc-600">
            Marca y apariencia, horarios, precios de planes, hardware de recepción, 2do Monitor, personal y respaldos.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenSecondMonitor}
          className="rounded-xl border border-zinc-200 bg-white px-4 py-2.5 text-sm font-semibold text-zinc-900 hover:border-zinc-400 hover:bg-slate-50 cursor-pointer self-start"
        >
          Abrir 2do Monitor
        </button>
      </div>

      {!isAdmin && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm font-medium text-amber-900">
          Solo el rol <strong className="text-zinc-900">Admin</strong> puede modificar la configuración, personal, roles y respaldos del gimnasio.
        </div>
      )}

      {/* PRIORIDAD #1: PERSONALIZACIÓN DEL GIMNASIO */}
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
                1. Personalización de Marca y Sucursal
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
            <button
              type="button"
              disabled={brandingSaving}
              onClick={handleSaveBrandingOnly}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#E10600] px-3 py-1 text-[11px] font-extrabold text-white hover:brightness-110 disabled:opacity-50 cursor-pointer shadow-sm"
            >
              <Save className="h-3.5 w-3.5 shrink-0" />
              {brandingSaving ? 'Guardando...' : 'Guardar Marca'}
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
                {logoUrl && (
                  <button
                    type="button"
                    onClick={() => setLogoUrl('')}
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
                  logoUrl={logoUrl}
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
                    logoUrl={logoUrl}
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

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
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

          <ImagePickerField
            label="Logo Personalizado (PNG/JPG/SVG ajuste automático o URL; vacío usa el logotipo vectorial)"
            value={logoUrl}
            onChange={setLogoUrl}
            fallbackLabel={nombreGym}
            maxSize={320}
            autoSquareFit
          />

          {/* Horarios día por día */}
          <div className="pt-4 border-t border-zinc-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold uppercase tracking-wider text-zinc-900 flex items-center gap-1.5">
                  <Clock className="h-4 w-4 shrink-0 text-[#E10600]" />
                  Horarios por día de la semana ({gymConfig?.gym_id || 'gym-centro-01'})
                </h3>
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
          </div>
        </div>

        {/* Colores Exactos */}
        <div key={resetKey} className="pt-4 border-t border-zinc-200 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold uppercase tracking-wider text-zinc-900">
                Colores Exactos por Zona (#HEX)
              </h3>
              <p className="text-xs text-zinc-600">
                Contraste automático legible o selección manual de texto.
              </p>
            </div>
            <button
              type="button"
              onClick={handleRestoreDefaultColors}
              className="rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-sm font-semibold text-zinc-800 hover:border-zinc-400 hover:bg-slate-50 cursor-pointer self-start"
            >
              Restaurar colores por defecto
            </button>
          </div>

          <div className="space-y-3">
            <HexZonePicker
              label="Barra superior (Header)"
              description="Fondo de la barra de navegación superior."
              hexValue={coloresPorZona.headerBg}
              onChangeHex={(val) =>
                setColoresPorZona((prev) => ({ ...prev, headerBg: val }))
              }
              textMode={coloresPorZona.headerText}
              onChangeTextMode={(val) =>
                setColoresPorZona((prev) => ({ ...prev, headerText: val }))
              }
            />

            <HexZonePicker
              label="Botones principales de acción"
              description="Cobrar, confirmar venta, guardar y pestaña activa."
              hexValue={coloresPorZona.buttonBg}
              onChangeHex={(val) =>
                setColoresPorZona((prev) => ({ ...prev, buttonBg: val }))
              }
              textMode={coloresPorZona.buttonText}
              onChangeTextMode={(val) =>
                setColoresPorZona((prev) => ({ ...prev, buttonText: val }))
              }
            />

            <HexZonePicker
              label="Color de acento / texto destacado"
              description="Etiquetas activas, días seleccionados y resaltados."
              hexValue={coloresPorZona.accentColor}
              onChangeHex={(val) =>
                setColoresPorZona((prev) => ({ ...prev, accentColor: val }))
              }
            />
          </div>
        </div>

        {/* Precios de los 5 Planes de Membresía */}
        <div className="pt-4 border-t border-zinc-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-bold uppercase tracking-wider text-zinc-900">
                Precios de Planes de Membresía (MXN)
              </div>
              <p className="text-xs text-zinc-600">
                Edita el precio de los 5 planes activos sincronizados en la nube.
              </p>
            </div>
            <button
              type="button"
              disabled={plansSaving}
              onClick={handleSavePlansOnly}
              className="whitespace-nowrap inline-flex items-center gap-1.5 rounded-xl bg-[#E10600] px-3.5 py-1.5 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50 cursor-pointer"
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

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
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
        </div>

        {/* Teléfono / WhatsApp & Control de salida */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-zinc-200">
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

        {/* Recomendaciones extra de Coach/Admin */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-4 border-t border-zinc-200">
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

      {/* CONSOLIDADO: HARDWARE DE RECEPCIÓN (Lector U.are.U 4500, Torniquete Serial, Escáner, Impresora e Instaladores) */}
      <div className="space-y-4">
        <LocalBridgeConnectorCard
          gymConfig={gymConfig}
          theme={theme}
          onSaveHardwareConfig={onSaveHardwareConfig}
        />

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

      {onOpenSupportTicket && (
        <section className="rounded-2xl border border-zinc-200 bg-white shadow-sm p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-extrabold text-zinc-900">
              ¿Necesitas soporte técnico o quieres proponer una mejora?
            </h3>
            <p className="text-xs text-zinc-600">
              Envía un ticket directo al equipo de soporte técnico adjuntando tu gimnasio y ruta actual.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenSupportTicket}
            className="rounded-xl bg-[#E10600] px-4 py-2 text-xs font-extrabold text-white hover:brightness-110 cursor-pointer"
          >
            Reportar falla / Sugerencia
          </button>
        </section>
      )}

      {/* PRIORIDAD #2: PERSONALIZACIÓN DEL SEGUNDO MONITOR / PANTALLA CLIENTE */}
      <section
        className={`rounded-2xl border border-zinc-200 bg-white shadow-sm p-5 sm:p-6 space-y-4 ${
          !isAdmin ? 'opacity-70 pointer-events-none select-none' : ''
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 pb-3">
          <div>
            <h2 className="text-base font-extrabold text-zinc-900">
              2. Personalización del Segundo Monitor / Pantalla Cliente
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
          <span className="text-xs font-semibold text-emerald-700">{m2SavedMsg}</span>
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

      {/* PRIORIDAD #3: FRASES DE MOTIVACIÓN */}
      <section className="rounded-2xl border border-zinc-200 bg-white shadow-sm p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-extrabold text-zinc-900">
              3. Frases de Motivación ({gymConfig?.gym_id || 'gym-centro-01'})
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
                    autor: newQuoteAuthor.trim().slice(0, 60) || gymConfig?.nombreGym || 'Gym',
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

      {/* PRIORIDAD #4: GESTIÓN DE PERSONAL Y ROLES (Solo 3 Roles Oficiales) */}
      <section className="rounded-2xl border border-zinc-200 bg-white shadow-sm p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-extrabold text-zinc-900">
              4. Gestión de Personal y Roles
            </h2>
            <p className="text-sm text-zinc-600">
              <strong className="text-zinc-900">Admin</strong>, <strong className="text-zinc-900">Recepcionista</strong> y <strong className="text-zinc-900">Coach</strong>. Teléfono y PIN sincronizados con el Cambio de Operador.
            </p>
          </div>
          <span className="shrink-0 rounded-full border border-red-200 bg-red-50 px-3.5 py-1 text-xs font-bold text-[#E10600] self-start">
            Activo: {activeUser?.nombre} ({getOfficialRoleLabel(activeUser?.rol)})
          </span>
        </div>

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

        {/* Solo Admin puede crear personal y asignar roles */}
        {isAdmin && (
          <form
            onSubmit={handleAddUser}
            className="pt-4 border-t border-zinc-200 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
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
      </section>

      {/* AVISOS, HORARIOS ESPECIALES Y PROTECCIÓN DE RACHA */}
      <AnnouncementsAdminSection
        gymId={gymConfig?.gym_id || 'default'}
        initialAnnouncements={gymState?.announcements || []}
        theme={theme}
        isAdmin={isAdmin}
        onAnnouncementsChange={onAnnouncementsChange}
      />

      <section className="rounded-2xl border border-zinc-200 bg-white shadow-sm p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-extrabold text-zinc-900">
              5. Respaldo del Sistema (JSON)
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

        {/* Opción 1 Segura: Limpiar caché local de este navegador */}
        <div className="pt-4 border-t border-zinc-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-slate-50 border border-zinc-200 p-4">
          <div className="space-y-0.5">
            <div className="text-xs font-extrabold uppercase tracking-wider text-zinc-900">
              1. Limpiar caché local de este navegador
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

        {/* Opción 2 Destructiva (Solo Admin + Confirmación BORRAR TODO): Reiniciar base de datos en cero (Nube + Local) */}
        {isAdmin && (onResetDatabaseCloudAndLocal || onResetSystemToZero) && (
          <div className="flex flex-col gap-3 rounded-xl bg-red-50 border border-red-300 p-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-red-800">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-[#E10600]" />
                  <span>2. Reiniciar base de datos en cero (Nube + Local)</span>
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
              <div className="rounded-xl border border-red-300 bg-white p-3.5 space-y-2.5">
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
        )}
      </section>
    </div>
  );
}

import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Archive,
  Banknote,
  BellRing,
  Check,
  CheckCircle2,
  Clock,
  CloudUpload,
  Copy,
  CreditCard,
  DollarSign,
  DoorOpen,
  Dumbbell,
  ExternalLink,
  Landmark,
  Loader2,
  Lock,
  MessageCircle,
  MessageSquare,
  MinusCircle,
  Monitor,
  Pencil,
  Phone,
  Printer,
  QrCode,
  Search,
  Unlock,
  UserCheck,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import { MEMBERSHIP_RATES, PAYMENT_METHODS } from '../data/mockData';
import { computeCashSummary, isWithinGymHours } from '../services/gymApi';
import { loadHardwareConfig, saveHardwareConfig } from '../services/hardwareConfigStore';
import {
  fetchGymFeedbackFromCloud,
  fetchGymMachinesFromCloud,
  getSupabaseClient,
  isSupabaseConfigured,
  markMachineRepairedInCloud,
  resolveGymFeedbackInCloud,
} from '../services/syncEngine';
import { printThermalTicket } from '../services/thermalPrinterService';
import { exportCashRegisterToCSV, exportMembersToCSV } from '../utils/exportData';
import {
  buildPricesMapFromPlans,
  computeMembershipExpiryISO,
  diffCalendarDaysMX,
  enrichMember,
  getMexicoDateString,
  getMexicoDateTimeParts,
  getPlanDisciplineLabel,
  normalizeMembershipPlans,
  normalizeText,
  resolveAdminMemberCardStatus,
  resolveMembershipPlan,
  sortMembersByUrgency,
  toISODate,
} from '../utils/memberEnrich';
import {
  analyzeWorkoutProgressAndStaleSessions,
  buildRetentionFollowupMessage,
  computeRetentionRadar,
} from '../utils/attendanceUtils';
import QRCode from 'qrcode';
import {
  PUBLIC_MEMBER_PORTAL_URL,
  formatMXN,
  formatTimeNow,
  normalizarTelefono,
  normalizePhone,
} from '../utils/storage';
import { buildGymTenantLinks } from '../utils/tenantRouting';
import { buildCollectionReminderWhatsappUrl } from '../utils/whatsappUtils';
import { parseMembersExcelBuffer } from '../utils/excelMemberImporter';
import MemberFormModal from '../components/MemberFormModal';
import MemberDetailModal from '../components/MemberDetailModal';
import ExpenseModal from '../components/ExpenseModal';
import RevenueMembersChart, { computeMonthlyRevenueSeries } from '../components/RevenueMembersChart';
import SafeImage from '../components/SafeImage';
import ShiftAnimatedBadge from '../components/ShiftAnimatedBadge';
import { RoleIcon, getRoleDisplayLabel } from '../components/RoleBadge';
import { resolveAutoShiftInfo } from '../utils/shiftUtils';

const FILTER_TABS = [
  { id: 'todos', label: 'Todos' },
  { id: 'activos', label: 'Activos' },
  { id: 'vencidos', label: 'Vencidos' },
];

function urgencyLabel(member) {
  if (member.estadoVencimiento === 'vencido') {
    return `Venció hace ${member.diasVencido}d`;
  }
  if (member.diasRestantes === 0) return 'Vence hoy';
  if (member.diasRestantes === 1) return 'Vence mañana';
  return `Faltan ${member.diasRestantes}d`;
}

function formatShortSpanishDate(isoDateStr) {
  const clean = String(isoDateStr || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return '';
  try {
    const formatted = new Date(`${clean}T12:00:00`).toLocaleDateString('es-MX', {
      day: 'numeric',
      month: 'short',
    });
    return formatted.replace(/\.$/, '').trim();
  } catch {
    return clean;
  }
}

function formatPendingPaymentBadge(dateStr, diffDays, isOverdue) {
  const shortDate = formatShortSpanishDate(dateStr);
  if (isOverdue) {
    const absDays = Math.abs(Number(diffDays) || 0);
    if (absDays <= 1) return 'Venció ayer';
    return `Venció hace ${absDays} días`;
  }
  const d = Number(diffDays) || 0;
  if (d <= 0) return 'Vence hoy';
  if (d === 1) return 'Vence mañana';
  return shortDate ? `Vence ${shortDate}` : `Vence en ${d} días`;
}

function resolveDynamicMexicoShift(now = new Date()) {
  const { hora } = getMexicoDateTimeParts(now);
  const hh = Number(String(hora || '12:00').split(':')[0]);
  if (Number.isFinite(hh)) {
    if (hh >= 5 && hh <= 13) return 'Matutino';
    if (hh >= 14 && hh <= 20) return 'Vespertino';
    return 'Nocturno';
  }
  return 'Matutino';
}

export default function CashAndMembersPage({
  sectionView = 'membresias', // 'membresias' | 'cash'
  members = [],
  machines = [],
  generalTemplates = [],
  products = [],
  timeSlot = 'pico',
  renewals = [],
  transactions = [],
  expenses = [],
  shiftHistory = [],
  auditTrail = [],
  paymentNotices = [],
  pendingPreregistrations = [],
  onUpdatePreregistrationStatus,
  accessLogs = [],
  frequencyRequests = [],
  gymConfig,
  theme,
  activeUser = null,
  liveOccupancy,
  liveCapacity,
  currentShift = 'Matutino',
  cashShiftSession = null,
  onChangeShift,
  onOpenCashShift,
  onLockOrSwitchOperator,
  isAdmin = true,
  canViewCharts = isAdmin,
  canDeleteHistory = isAdmin,
  preselectedMemberId,
  onClearPreselectedMember,
  onRegisterPayment,
  onConfirmPaymentNotice,
  onConfirmAllPaymentNotices,
  onCancelPaymentNotice,
  onSaveMember,
  onDeleteMember,
  onRegisterFingerprint,
  onProbeUsb,
  onRegisterExpense,
  onCloseShiftCut,
  onUpdateClosedCut,
  onCancelPosSale,
  onGoToPhysicalCount,
  onQuickCheckIn,
  onSimulateExit,
  onGoToCash,
  onQuickOpenDoor,
  onGoToPos,
  onSyncMembersToCloud,
  onImportExcelMembers,
  onQuickSaveMemberPhone,
  onResolveFrequencyRequest,
  onSaveMachine,
  isSyncingMembersCloud = false,
  initialCashTab = 'movimientos',
  requestedLeftTab = null,
  onFeedbackResolved = null,
  onOpenSecondMonitor = null,
}) {
  const activeMembershipPlans = useMemo(
    () => normalizeMembershipPlans(gymConfig?.membershipPlans, gymConfig?.preciosPlanes || MEMBERSHIP_RATES),
    [gymConfig?.membershipPlans, gymConfig?.preciosPlanes]
  );
  const planPrices = useMemo(
    () => ({
      ...MEMBERSHIP_RATES,
      ...(gymConfig?.preciosPlanes || {}),
      ...buildPricesMapFromPlans(activeMembershipPlans),
    }),
    [activeMembershipPlans, gymConfig?.preciosPlanes]
  );
  const autoShiftInfo = resolveAutoShiftInfo({ cashShiftSession, currentShift });
  const resolvedShift =
    autoShiftInfo.previousOpenShift || currentShift || autoShiftInfo.detectedShift;
  const previousOpenShift = autoShiftInfo.previousOpenShift;
  const isCashOpen = cashShiftSession ? cashShiftSession.isOpen !== false : true;
  const horario = gymConfig?.horarioOperacion || { apertura: '06:00', cierre: '22:00' };
  const canonicalMaxCapacity = Math.max(
    1,
    Number(gymConfig?.capacidadMaxima ?? liveCapacity) || 150
  );

  const [clockNow24, setClockNow24] = useState(() => formatTimeNow());
  const [withinHours, setWithinHours] = useState(() => isWithinGymHours(horario));
  const [dynamicMxShift, setDynamicMxShift] = useState(() => resolveDynamicMexicoShift(new Date()));

  useEffect(() => {
    const tick = setInterval(() => {
      const now = new Date();
      setClockNow24(formatTimeNow());
      setWithinHours(isWithinGymHours(horario, now));
      setDynamicMxShift(resolveDynamicMexicoShift(now));
    }, 1000);
    return () => clearInterval(tick);
  }, [horario.apertura, horario.cierre]);

  const receptionBannerShift =
    cashShiftSession?.isOpen === true &&
    cashShiftSession?.cloudShiftId &&
    String(cashShiftSession?.openedDateISO || '') === getMexicoDateString() &&
    cashShiftSession?.turno
      ? cashShiftSession.turno
      : dynamicMxShift;

  const membersByIdAndFp = useMemo(() => {
    const map = new Map();
    (Array.isArray(members) ? members : []).forEach((m) => {
      if (!m) return;
      if (m.id !== undefined && m.id !== null) {
        map.set(String(m.id), m);
      }
      const fp = String(m.huellaId || m.fingerprint_id || '').trim();
      if (fp) {
        map.set(`fp:${fp}`, m);
      }
    });
    return map;
  }, [members]);

  const [openingFloatDraft, setOpeningFloatDraft] = useState(
    String(cashShiftSession?.fondoInicialMXN ?? 500)
  );

  const [search, setSearch] = useState('');
  const [listFilter, setListFilter] = useState('todos');
  const [mainLeftTab, setMainLeftTab] = useState(
    initialCashTab === 'avisos' ? 'avisos' : 'socios'
  ); // 'socios' | 'avisos' | 'coach_requests' | 'preregistros' | 'feedback'

  useEffect(() => {
    if (requestedLeftTab?.nonce && requestedLeftTab?.tab) {
      setMainLeftTab(requestedLeftTab.tab);
    }
  }, [requestedLeftTab?.nonce, requestedLeftTab?.tab]);
  const activeGymId = gymConfig?.gym_id || 'default';
  const todayISO = toISODate();
  const [collectionRadarTab, setCollectionRadarTab] = useState('expiring'); // 'expiring' | 'overdue'
  const [sentWaTodayMap, setSentWaTodayMap] = useState(() => {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return {};
      const raw = window.localStorage.getItem(`bh_wa_reminders_${activeGymId}_${todayISO}`);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  });
  const markRadarWaSent = (memberId) => {
    if (!memberId) return;
    setSentWaTodayMap((prev) => {
      const next = { ...(prev || {}), [String(memberId)]: true };
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(
            `bh_wa_reminders_${activeGymId}_${todayISO}`,
            JSON.stringify(next)
          );
        }
      } catch {
        // ignore storage failure
      }
      return next;
    });
  };

  const [chargingMemberId, setChargingMemberId] = useState(null);
  const [feeType, setFeeType] = useState(
    () => resolveMembershipPlan('Mensualidad General', activeMembershipPlans)?.name || 'Mensualidad'
  );
  const [amount, setAmount] = useState(
    () =>
      Number(
        resolveMembershipPlan('Mensualidad General', activeMembershipPlans)?.price ??
          planPrices.Mensualidad
      ) || 0
  );
  const [payMethod, setPayMethod] = useState('Efectivo');
  const [isCharging, setIsCharging] = useState(false);
  const inlineChargeLockRef = React.useRef(false);
  const openShiftLockRef = React.useRef(false);
  const closeCutLockRef = React.useRef(false);
  const noticeLockRef = React.useRef(false);
  const [isOpeningShift, setIsOpeningShift] = useState(false);
  const [confirmingNoticeId, setConfirmingNoticeId] = useState('');
  const [isConfirmingBulkNotices, setIsConfirmingBulkNotices] = useState(false);
  const [checkingInMemberId, setCheckingInMemberId] = useState(null);
  const checkingInTimerRef = React.useRef(null);
  const [preregExpiryDrafts, setPreregExpiryDrafts] = useState({});
  const [preregBusyId, setPreregBusyId] = useState('');
  const [detailAutoOpenFingerprint, setDetailAutoOpenFingerprint] = useState(false);

  useEffect(() => {
    return () => {
      if (checkingInTimerRef.current) {
        clearTimeout(checkingInTimerRef.current);
      }
    };
  }, []);

  const handleQuickCheckInClick = async (memberId) => {
    if (!onQuickCheckIn || !memberId || checkingInMemberId === memberId) return;
    if (checkingInTimerRef.current) {
      clearTimeout(checkingInTimerRef.current);
      checkingInTimerRef.current = null;
    }
    setCheckingInMemberId(memberId);
    try {
      await Promise.resolve(onQuickCheckIn(memberId));
    } finally {
      checkingInTimerRef.current = setTimeout(() => {
        setCheckingInMemberId((prev) => (prev === memberId ? null : prev));
        checkingInTimerRef.current = null;
      }, 1500);
    }
  };
  const [autoPrintMembership, setAutoPrintMembership] = useState(() =>
    Boolean(loadHardwareConfig()?.printer?.autoPrintOnCheckout)
  );
  const [lastMembershipTicket, setLastMembershipTicket] = useState(null);

  const [cashTab, setCashTab] = useState(initialCashTab);
  const pendingPaymentNotices = useMemo(
    () => (paymentNotices || []).filter((n) => n.estado === 'pendiente'),
    [paymentNotices]
  );
  const pendingCoachRequests = useMemo(
    () =>
      (frequencyRequests || []).filter((r) => {
        const st = String(r?.status || r?.estado || 'pendiente').toLowerCase();
        return st === 'pendiente' || st === 'pending';
      }),
    [frequencyRequests]
  );

  const gymId = gymConfig?.gym_id || 'default';
  const [cloudFeedbackItems, setCloudFeedbackItems] = useState([]);
  const [cloudMachinesForAlerts, setCloudMachinesForAlerts] = useState([]);
  const [resolvingFeedbackId, setResolvingFeedbackId] = useState('');

  useEffect(() => {
    if (sectionView !== 'membresias') return undefined;
    let active = true;
    const loadFeedbackAndMachines = () => {
      fetchGymFeedbackFromCloud(gymId).then((res) => {
        if (active && Array.isArray(res?.items)) {
          setCloudFeedbackItems(res.items);
        }
      });
      if (isSupabaseConfigured()) {
        fetchGymMachinesFromCloud(gymId).then((res) => {
          if (active && res?.ok && Array.isArray(res.machines)) {
            setCloudMachinesForAlerts(res.machines);
          }
        });
      }
    };
    loadFeedbackAndMachines();
    const timer = setInterval(loadFeedbackAndMachines, 30000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [sectionView, gymId]);

  const effectiveAlertMachines = useMemo(() => {
    const byId = new Map();
    (machines || []).forEach((m) => {
      if (m?.id) byId.set(m.id, m);
    });
    (cloudMachinesForAlerts || []).forEach((m) => {
      if (m?.id) byId.set(m.id, { ...(byId.get(m.id) || {}), ...m });
    });
    return Array.from(byId.values());
  }, [machines, cloudMachinesForAlerts]);

  const reportedCoachMachines = useMemo(() => {
    const list = [];
    const seenMachineIds = new Set();
    const pendingCoachFeedbacks = cloudFeedbackItems.filter(
      (f) =>
        String(f.status || 'pendiente').toLowerCase() === 'pendiente' &&
        (f.sender_role === 'coach' || /fallo/i.test(String(f.category || '')))
    );

    effectiveAlertMachines.forEach((m) => {
      const hasStatusIssue =
        m.is_active === false ||
        /mantenimiento|fuera de servicio/i.test(String(m.status || '')) ||
        Boolean(String(m.issue_note || '').trim());
      if (!hasStatusIssue) return;
      seenMachineIds.add(m.id);
      const matchingFb = pendingCoachFeedbacks.find((f) => f.machine_id === m.id) || null;
      list.push({
        key: `mac-${m.id}`,
        machine: m,
        feedbackId: matchingFb?.id || '',
        machineName: m.name || m.nombre || 'Máquina',
        severity: m.status && m.status !== 'operativa' ? m.status : 'Mantenimiento',
        issueNote: m.issue_note || matchingFb?.message || 'Equipo marcado en mantenimiento',
        reportedBy: m.reported_by || matchingFb?.sender_name || 'Coach',
      });
    });

    pendingCoachFeedbacks.forEach((f) => {
      if (f.machine_id && seenMachineIds.has(f.machine_id)) return;
      const targetMac = effectiveAlertMachines.find((m) => m.id === f.machine_id) || null;
      list.push({
        key: `fb-mac-${f.id}`,
        machine: targetMac || (f.machine_id ? { id: f.machine_id, name: f.machine_name } : null),
        feedbackId: f.id,
        machineName: f.machine_name || targetMac?.name || 'Máquina reportada',
        severity: f.severity || f.feedback_type || 'Fallo reportado',
        issueNote: f.message || '',
        reportedBy: f.sender_name || 'Coach',
      });
    });

    return list;
  }, [effectiveAlertMachines, cloudFeedbackItems]);

  const pendingMemberFeedback = useMemo(
    () =>
      cloudFeedbackItems.filter(
        (f) =>
          String(f.status || 'pendiente').toLowerCase() === 'pendiente' &&
          f.sender_role !== 'coach' &&
          !/fallo de m[aá]quina/i.test(String(f.category || '')) &&
          String(f.category || '') !== 'workout_fire'
      ),
    [cloudFeedbackItems]
  );

  // Radar de Retención y Fuga: Socios en Riesgo (7+ días sin check-in) y Por Vencer (<=3 días)
  const retentionRadar = useMemo(
    () => computeRetentionRadar(members, getMexicoDateString()),
    [members]
  );
  const [radarCopyFeedback, setRadarCopyFeedback] = useState('');
  const handleRadarAction = async (targetMember, reason, actionType = 'copy') => {
    const msg = buildRetentionFollowupMessage(
      targetMember,
      reason,
      gymConfig?.nombreGym || 'BLACK HORSE'
    );
    try {
      await navigator.clipboard?.writeText(msg);
    } catch {
      // ignore clipboard errors
    }
    if (actionType === 'push') {
      const client = getSupabaseClient();
      if (client && isSupabaseConfigured()) {
        const { data } = await client
          .from('push_subscriptions')
          .select('id')
          .eq('member_id', targetMember.id)
          .limit(1);
        if (Array.isArray(data) && data.length > 0) {
          fetch('/api/send-push', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ memberId: targetMember.id, message: msg }),
          }).catch(() => {});
          setRadarCopyFeedback(`Push disparado y mensaje copiado para ${targetMember.nombre}`);
          setTimeout(() => setRadarCopyFeedback(''), 3500);
          return;
        }
      }
      setRadarCopyFeedback(`Sin Push activo en su celular · Mensaje copiado para ${targetMember.nombre}`);
      setTimeout(() => setRadarCopyFeedback(''), 3500);
      return;
    }
    setRadarCopyFeedback(`Mensaje de seguimiento copiado para ${targetMember.nombre}`);
    setTimeout(() => setRadarCopyFeedback(''), 3000);
  };

  const handleMarkMachineRepaired = async (entry) => {
    if (resolvingFeedbackId) return;
    setResolvingFeedbackId(entry.key);
    try {
      const res = await markMachineRepairedInCloud({
        machine: entry.machine,
        feedbackId: entry.feedbackId,
        gymId,
      });
      if (res?.machine && onSaveMachine) {
        onSaveMachine(res.machine);
      }
      if (entry.machine?.id) {
        setCloudMachinesForAlerts((prev) =>
          prev.map((m) =>
            m.id === entry.machine.id
              ? { ...m, is_active: true, estado: 'activa', status: 'operativa', issue_note: '' }
              : m
          )
        );
      }
      setCloudFeedbackItems((prev) =>
        prev.map((f) =>
          f.id === entry.feedbackId || (entry.machine?.id && f.machine_id === entry.machine.id)
            ? { ...f, status: 'reparada' }
            : f
        )
      );
    } finally {
      setResolvingFeedbackId('');
    }
  };

  const handleResolveMemberFeedback = async (item) => {
    if (resolvingFeedbackId || !item?.id) return;
    setResolvingFeedbackId(item.id);
    try {
      await resolveGymFeedbackInCloud(item.id, gymId, 'resuelta');
      setCloudFeedbackItems((prev) =>
        prev.map((f) => (f.id === item.id ? { ...f, status: 'resuelta' } : f))
      );
      onFeedbackResolved?.(item.id);
    } finally {
      setResolvingFeedbackId('');
    }
  };
  const [detailMemberId, setDetailMemberId] = useState(null);
  const [editingMember, setEditingMember] = useState(null);
  const [showMemberModal, setShowMemberModal] = useState(false);
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [isClosingCut, setIsClosingCut] = useState(false);
  const [editingCutId, setEditingCutId] = useState(null);
  const [cutNoteDraft, setCutNoteDraft] = useState('');
  const [cutNetoDraft, setCutNetoDraft] = useState('');
  const [confirmVoidId, setConfirmVoidId] = useState(null);
  const [confirmBulkNotices, setConfirmBulkNotices] = useState(false);

  const excelInputRef = React.useRef(null);
  const [isImportingExcel, setIsImportingExcel] = useState(false);
  const [excelImportFeedback, setExcelImportFeedback] = useState(null);
  const [inlinePhoneMemberId, setInlinePhoneMemberId] = useState(null);
  const [inlinePhoneDraft, setInlinePhoneDraft] = useState('');
  const [inlinePhoneError, setInlinePhoneError] = useState('');
  const [isSavingInlinePhone, setIsSavingInlinePhone] = useState(false);
  const [showGymQrModal, setShowGymQrModal] = useState(false);
  const [gymPortalQrSvg, setGymPortalQrSvg] = useState('');
  const [copiedGymQrUrl, setCopiedGymQrUrl] = useState(false);
  const memberPortalQrUrl = useMemo(() => {
    const slug = gymConfig?.slug;
    if (slug && slug !== 'default' && slug !== 'jso-centro') {
      return buildGymTenantLinks(slug, typeof window !== 'undefined' ? window.location.origin : '').portalUrl;
    }
    return PUBLIC_MEMBER_PORTAL_URL;
  }, [gymConfig?.slug]);

  useEffect(() => {
    if (!showGymQrModal) return;
    let active = true;
    QRCode.toString(memberPortalQrUrl, {
      type: 'svg',
      width: 240,
      margin: 2,
      color: { dark: '#09090B', light: '#FFFFFF' },
    })
      .then((svg) => {
        if (active) setGymPortalQrSvg(svg);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [showGymQrModal]);

  const handleExcelFileSelected = async (e) => {
    const file = e.target.files?.[0];
    if (e.target) e.target.value = '';
    if (!file) return;
    setIsImportingExcel(true);
    setExcelImportFeedback(null);
    try {
      const buffer = await file.arrayBuffer();
      const parsed = parseMembersExcelBuffer(buffer);
      if (!parsed.members || parsed.members.length === 0) {
        setExcelImportFeedback({
          summary: 'No se encontraron filas de socios válidas en el archivo seleccionado.',
          isError: true,
        });
        return;
      }
      if (onImportExcelMembers) {
        const res = await onImportExcelMembers(parsed);
        setExcelImportFeedback({
          summary: res?.summary || parsed.summary,
          isError: res?.cloudOk === false && !res?.queued,
        });
      } else {
        setExcelImportFeedback({ summary: parsed.summary, isError: false });
      }
    } catch (err) {
      setExcelImportFeedback({
        summary: err?.message || 'No se pudo leer el archivo Excel (.xlsx).',
        isError: true,
      });
    } finally {
      setIsImportingExcel(false);
    }
  };

  const handleCommitInlinePhone = async (member) => {
    const cleanPhone = normalizePhone(inlinePhoneDraft);
    if (cleanPhone.length < 10) {
      setInlinePhoneError('Ingresa 10 dígitos válidos.');
      return;
    }
    setIsSavingInlinePhone(true);
    setInlinePhoneError('');
    try {
      if (onQuickSaveMemberPhone) {
        const res = await onQuickSaveMemberPhone({
          member,
          phone: cleanPhone,
          pin: member.pinPortal || member.pin || '1234',
        });
        if (res?.ok === false) {
          setInlinePhoneError(res.message || 'Error al guardar WhatsApp.');
          return;
        }
      } else if (onSaveMember) {
        onSaveMember({
          ...member,
          telefono: cleanPhone,
          phone: cleanPhone,
          pinPortal: member.pinPortal || member.pin || '1234',
        });
      }
      setInlinePhoneMemberId(null);
      setInlinePhoneDraft('');
    } finally {
      setIsSavingInlinePhone(false);
    }
  };

  const todayMX = getMexicoDateString();

  const enrichedMembers = useMemo(
    () =>
      sortMembersByUrgency(
        members.map((m) => {
          const enriched = enrichMember(m);
          const canonicalExp = String(
            m?.fechaVencimiento || m?.expiry_date || enriched?.fechaVencimiento || ''
          )
            .trim()
            .slice(0, 10);
          const exactDiff = diffCalendarDaysMX(canonicalExp, todayMX);
          if (exactDiff === null) return enriched;
          return {
            ...enriched,
            fechaVencimiento: canonicalExp,
            diasRestantes: exactDiff,
            diasVencido: exactDiff < 0 ? Math.abs(exactDiff) : 0,
            estadoVencimiento:
              exactDiff < 0 ? 'vencido' : exactDiff <= 3 ? 'por_vencer' : 'al_dia',
          };
        })
      ),
    [members, todayMX]
  );

  const detailMember = useMemo(
    () => enrichedMembers.find((m) => m.id === detailMemberId) || null,
    [enrichedMembers, detailMemberId]
  );

  const todayExpiringMembers = useMemo(
    () =>
      enrichedMembers.filter((m) => {
        const d = diffCalendarDaysMX(m.fechaVencimiento || m.expiry_date, todayMX);
        return d !== null && d <= 1;
      }),
    [enrichedMembers, todayMX]
  );

  const radarExpiringMembers = useMemo(
    () =>
      enrichedMembers
        .filter((m) => {
          if (m?.deleted_at) return false;
          const d = diffCalendarDaysMX(m.fechaVencimiento || m.expiry_date, todayMX);
          return d !== null && d >= 0 && d <= 3;
        })
        .sort((a, b) => (Number(a.diasRestantes) || 0) - (Number(b.diasRestantes) || 0)),
    [enrichedMembers, todayMX]
  );

  const radarOverdueMembers = useMemo(
    () =>
      enrichedMembers
        .filter((m) => {
          if (m?.deleted_at) return false;
          const d = diffCalendarDaysMX(m.fechaVencimiento || m.expiry_date, todayMX);
          return d !== null && d <= -1 && Math.abs(d) <= 15;
        })
        .sort((a, b) => (Number(a.diasVencido) || 0) - (Number(b.diasVencido) || 0)),
    [enrichedMembers, todayMX]
  );

  const expiringSoon1Day = radarExpiringMembers;

  const overdueOrDebtMembers = useMemo(
    () =>
      enrichedMembers.filter(
        (m) => m.estadoVencimiento === 'vencido' || Number(m.adeudoMXN || 0) > 0
      ),
    [enrichedMembers]
  );

  const lowStockProducts = useMemo(
    () =>
      (products || []).filter(
        (p) =>
          (gymConfig?.apparelEnabled !== false || p.categoria !== 'Ropa / Accesorios') &&
          Number(p.stock || 0) <= Math.max(2, Number(p.stockMinimo ?? 5))
      ),
    [products, gymConfig?.apparelEnabled]
  );

  useEffect(() => {
    if (!preselectedMemberId) return;
    const found = enrichedMembers.find((m) => m.id === preselectedMemberId);
    if (found) {
      const rawType = found.tarifaHabitual || found.plan || 'Mensualidad General';
      const matchedPlan = resolveMembershipPlan(rawType, activeMembershipPlans);
      const nextType = matchedPlan?.name || rawType;
      const nextPrice = Number(matchedPlan?.price ?? planPrices[nextType] ?? planPrices[rawType]);
      setMainLeftTab('socios');
      setChargingMemberId(found.id);
      setFeeType(nextType);
      setAmount(Number.isFinite(nextPrice) && nextPrice >= 1 ? nextPrice : Number(found.montoHabitualMXN) || 0);
      setListFilter('todos');
      setSearch(found.nombre);
    }
    onClearPreselectedMember?.();
  }, [preselectedMemberId, enrichedMembers, activeMembershipPlans, planPrices, onClearPreselectedMember]);

  const isMemberExpiredToday = (m) => {
    const expStr = String(m?.fechaVencimiento || m?.expiry_date || '').trim().slice(0, 10);
    const d = diffCalendarDaysMX(expStr, todayMX);
    if (d !== null) return d < 0;
    return m?.estadoVencimiento === 'vencido';
  };

  const counts = useMemo(
    () => ({
      todos: enrichedMembers.length,
      activos: enrichedMembers.filter((m) => !isMemberExpiredToday(m)).length,
      vencidos: enrichedMembers.filter((m) => isMemberExpiredToday(m)).length,
    }),
    [enrichedMembers, todayISO]
  );

  const filteredMembers = useMemo(() => {
    const tokens = normalizeText(search).split(/\s+/).filter(Boolean);
    const matching = enrichedMembers.filter((m) => {
      if (tokens.length > 0) {
        const haystack = normalizeText(
          `${m.nombre || ''} ${m.paterno || ''} ${m.materno || ''} ${m.id || ''} ${m.telefono || ''} ${m.huellaId || ''} ${m.email || ''}`
        );
        return tokens.every((tok) => haystack.includes(tok));
      }
      const expired = isMemberExpiredToday(m);
      if (listFilter === 'activos' && expired) return false;
      if (listFilter === 'vencidos' && !expired) return false;
      return true;
    });

    if (!search && listFilter === 'activos') {
      return [...matching].sort((a, b) => {
        const aExp = String(a.fechaVencimiento || a.expiry_date || '9999-12-31').slice(0, 10);
        const bExp = String(b.fechaVencimiento || b.expiry_date || '9999-12-31').slice(0, 10);
        return aExp.localeCompare(bExp);
      });
    }
    if (!search && listFilter === 'vencidos') {
      return [...matching].sort((a, b) => {
        const aExp = String(a.fechaVencimiento || a.expiry_date || '0000-01-01').slice(0, 10);
        const bExp = String(b.fechaVencimiento || b.expiry_date || '0000-01-01').slice(0, 10);
        return bExp.localeCompare(aExp);
      });
    }
    return matching;
  }, [enrichedMembers, listFilter, search, todayISO]);

  const isWorkerOnly = !canViewCharts && !isAdmin;

  const visibleTransactions = useMemo(
    () =>
      isWorkerOnly
        ? (transactions || []).filter((t) => (t.turno || resolvedShift) === resolvedShift)
        : transactions || [],
    [transactions, isWorkerOnly, resolvedShift]
  );

  const visibleExpenses = useMemo(
    () =>
      isWorkerOnly
        ? (expenses || []).filter((e) => (e.turno || resolvedShift) === resolvedShift)
        : expenses || [],
    [expenses, isWorkerOnly, resolvedShift]
  );

  const cashSummary = useMemo(
    () => computeCashSummary(visibleTransactions, visibleExpenses),
    [visibleTransactions, visibleExpenses]
  );

  const monthlyKpis = useMemo(
    () => computeMonthlyRevenueSeries(transactions, shiftHistory),
    [transactions, shiftHistory]
  );

  const openInlineCharge = (member) => {
    if (!isCashOpen) return;
    if (chargingMemberId === member.id) {
      setChargingMemberId(null);
      return;
    }
    const rawType = member.tarifaHabitual || member.plan || 'Mensualidad General';
    const matchedPlan = resolveMembershipPlan(rawType, activeMembershipPlans);
    const nextType = matchedPlan?.name || rawType;
    const resolvedPrice = Number(matchedPlan?.price ?? planPrices[nextType] ?? planPrices[rawType]);
    setChargingMemberId(member.id);
    setFeeType(nextType);
    setAmount(Number.isFinite(resolvedPrice) && resolvedPrice >= 1 ? resolvedPrice : Number(member.montoHabitualMXN) || 0);
  };

  const sendMemberDirectlyToCaja = (member) => {
    if (!isCashOpen || !member?.id) return;
    const rawType = member.tarifaHabitual || member.plan || 'Mensualidad General';
    const matchedPlan = resolveMembershipPlan(rawType, activeMembershipPlans);
    const nextType = matchedPlan?.name || rawType;
    const resolvedPrice = Number(
      matchedPlan?.price ?? planPrices[nextType] ?? planPrices[rawType] ?? member.montoHabitualMXN ?? 0
    );
    const resolvedAmount = Number.isFinite(resolvedPrice) && resolvedPrice >= 1 ? resolvedPrice : 1;
    onRegisterPayment?.({
      memberId: member.id,
      feeType: nextType,
      durationDays: matchedPlan?.duration_days || null,
      startDate: getMexicoDateString(),
      amount: resolvedAmount,
      method: payMethod || 'Efectivo',
    });
  };

  const buildMembershipTicketPayload = (member, planLabel, paidAmount, methodLabel) => {
    const matchedPlan = activeMembershipPlans.find(
      (p) => p.name.toLowerCase() === String(planLabel || 'Mensualidad').toLowerCase()
    );
    const baseISO = toISODate();
    const nextExpiry = computeMembershipExpiryISO(
      baseISO,
      planLabel || 'Mensualidad',
      matchedPlan?.duration_days || null,
      activeMembershipPlans
    );
    const gymTitle = gymConfig?.nombreGym || gymConfig?.nombreGimnasio || 'BLACK HORSE';
    return {
      type: 'membresia',
      gymName: gymTitle,
      subtitle: 'Renovación de Membresía',
      socioNombre: member?.nombre || 'Socio',
      fechaVencimiento: nextExpiry,
      turno: resolvedShift,
      operador: activeUser?.nombre || 'Recepción',
      metodo: methodLabel || payMethod,
      fecha: toISODate(),
      hora: new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' }),
      items: [
        {
          nombre: `Membresía ${planLabel || 'Mensualidad'} (${member?.nombre || 'Socio'})`,
          qty: 1,
          precioMXN: paidAmount,
          subtotal: paidAmount,
        },
      ],
      totalMXN: paidAmount,
    };
  };

  const toggleAutoPrintMembership = (checked) => {
    setAutoPrintMembership(checked);
    const prev = loadHardwareConfig();
    saveHardwareConfig({
      ...prev,
      printer: { ...prev.printer, autoPrintOnCheckout: checked },
    });
  };

  const handleConfirmInlineCharge = (memberId) => {
    if (inlineChargeLockRef.current || isCharging || !isCashOpen) return;
    inlineChargeLockRef.current = true;
    const matchedPlan = resolveMembershipPlan(feeType, activeMembershipPlans);
    const planPrice = Number(matchedPlan?.price ?? planPrices[feeType] ?? 0);
    const typedAmt = Number(amount);
    const finalAmt =
      Number.isFinite(typedAmt) && typedAmt >= 1
        ? typedAmt
        : Number.isFinite(planPrice) && planPrice >= 1
        ? planPrice
        : 1;
    setIsCharging(true);
    setTimeout(() => {
      try {
        onRegisterPayment({
          memberId,
          feeType,
          durationDays: matchedPlan?.duration_days || null,
          startDate: getMexicoDateString(),
          amount: finalAmt,
          method: payMethod,
        });
        setChargingMemberId(null);
      } finally {
        setTimeout(() => {
          inlineChargeLockRef.current = false;
          setIsCharging(false);
        }, 350);
      }
    }, 150);
  };

  const handleCloseCut = () => {
    if (
      closeCutLockRef.current ||
      isClosingCut ||
      !isCashOpen ||
      (visibleTransactions.length === 0 && visibleExpenses.length === 0)
    ) {
      return;
    }
    closeCutLockRef.current = true;
    setIsClosingCut(true);
    setTimeout(() => {
      try {
        onCloseShiftCut();
        setCashTab(canViewCharts ? 'cortes' : 'movimientos');
      } finally {
        setTimeout(() => {
          closeCutLockRef.current = false;
          setIsClosingCut(false);
        }, 300);
      }
    }, 180);
  };

  const handleOpenCashSubmit = (e) => {
    e.preventDefault();
    if (openShiftLockRef.current || isOpeningShift) return;
    openShiftLockRef.current = true;
    setIsOpeningShift(true);
    setTimeout(() => {
      try {
        onOpenCashShift?.({
          turno: resolvedShift,
          fondoInicialMXN: Math.max(0, Number(openingFloatDraft) || 0),
        });
      } finally {
        setTimeout(() => {
          openShiftLockRef.current = false;
          setIsOpeningShift(false);
        }, 250);
      }
    }, 100);
  };

  const renderPaymentNoticesList = () => (
    <div className="space-y-2.5">
      {pendingPaymentNotices.length > 0 && onConfirmAllPaymentNotices && (
        <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-neutral-700">
            {pendingPaymentNotices.length} aviso(s) pendiente(s) por liquidar
          </span>
          {!confirmBulkNotices ? (
            <button
              type="button"
              disabled={!isCashOpen}
              onClick={() => setConfirmBulkNotices(true)}
              style={theme?.buttonStyle}
              className="whitespace-nowrap inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold hover:opacity-90 disabled:opacity-40 cursor-pointer"
            >
              <CheckCircle2 className="h-3.5 w-3.5" /> Aprobar todos ({pendingPaymentNotices.length})
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={!isCashOpen || isConfirmingBulkNotices}
                onClick={() => {
                  if (noticeLockRef.current || isConfirmingBulkNotices) return;
                  noticeLockRef.current = true;
                  setIsConfirmingBulkNotices(true);
                  try {
                    onConfirmAllPaymentNotices();
                    setConfirmBulkNotices(false);
                  } finally {
                    setTimeout(() => {
                      noticeLockRef.current = false;
                      setIsConfirmingBulkNotices(false);
                    }, 350);
                  }
                }}
                className="whitespace-nowrap inline-flex items-center gap-1.5 rounded-lg bg-neutral-950 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-40 cursor-pointer"
              >
                {isConfirmingBulkNotices ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                    <span>Procesando...</span>
                  </>
                ) : (
                  `Confirmar aprobar todos (${pendingPaymentNotices.length})`
                )}
              </button>
              <button
                type="button"
                onClick={() => setConfirmBulkNotices(false)}
                className="whitespace-nowrap rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-neutral-700 cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          )}
        </div>
      )}

      {pendingPaymentNotices.length === 0 ? (
        <p className="text-xs text-zinc-500 py-6 text-center">
          No hay avisos de pago pendientes por confirmar.
        </p>
      ) : (
        pendingPaymentNotices.map((notice) => (
          <div
            key={notice.id}
            className="rounded-xl border border-zinc-200 bg-slate-50 p-3.5 space-y-2.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-bold text-zinc-900 truncate">
                  {notice.memberNombre}
                </div>
                <div className="text-xs text-zinc-600">
                  {notice.tarifa} · {notice.metodoPago} · Pasa: <strong className="text-zinc-900">{notice.cuandoPaga}</strong>{' '}
                  ({notice.horaLlegada})
                </div>
              </div>
              <span className="font-mono text-sm font-black text-zinc-900 shrink-0">
                {formatMXN(notice.montoMXN)}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!isCashOpen || confirmingNoticeId === notice.id}
                onClick={() => {
                  if (noticeLockRef.current || confirmingNoticeId) return;
                  noticeLockRef.current = true;
                  setConfirmingNoticeId(notice.id);
                  try {
                    onConfirmPaymentNotice?.(notice);
                  } finally {
                    setTimeout(() => {
                      noticeLockRef.current = false;
                      setConfirmingNoticeId('');
                    }, 350);
                  }
                }}
                className="whitespace-nowrap flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#E10600] px-3 py-1.5 text-xs font-black text-white hover:bg-red-700 disabled:opacity-40 cursor-pointer"
              >
                {confirmingNoticeId === notice.id ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                    <span>Procesando...</span>
                  </>
                ) : (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    <span>Confirmar pago recibido</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => onCancelPaymentNotice?.(notice.id)}
                className="whitespace-nowrap rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-700 hover:border-zinc-950 hover:text-zinc-950 cursor-pointer"
              >
                Rechazar
              </button>
            </div>
          </div>
        ))
      )}
    </div>
  );

  const renderCoachRequestsInbox = () => (
    <div className="space-y-2.5">
      {pendingCoachRequests.length === 0 ? (
        <p className="text-xs text-zinc-500 py-6 text-center">
          No hay solicitudes pendientes al coach en este momento.
        </p>
      ) : (
        pendingCoachRequests.map((req) => {
          const reqPhoneDigits = String(
            req.memberPhone ||
              req.member_phone ||
              (members || []).find((mb) => mb.id === req.memberId)?.telefono ||
              ''
          ).replace(/\D/g, '');
          const waPhone = reqPhoneDigits.length === 10 ? `52${reqPhoneDigits}` : reqPhoneDigits;
          const reqTypeLabel =
            req.request_type ||
            req.requestType ||
            `Frecuencia ${req.frequency || 2} · ${req.muscle || 'Rutina'}`;
          const memberDisplayName = req.memberNombre || req.member_name || 'Socio';
          const reqNotes = req.notes || req.nota || '';
          const waMsg = `Hola ${memberDisplayName}, recibimos tu solicitud "${reqTypeLabel}" en ${
            gymConfig?.nombreGym || 'BLACK HORSE'
          }. Ya la estamos revisando para ajustar tu rutina.`;
          const waHref = `https://wa.me/${waPhone || '5219711160394'}?text=${encodeURIComponent(waMsg)}`;

          return (
            <div
              key={req.id}
              className="rounded-xl border border-zinc-200 bg-slate-50 p-3.5 space-y-2.5"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-extrabold text-zinc-900 truncate">
                    {memberDisplayName}
                  </div>
                  <div className="text-xs font-semibold text-zinc-600">
                    <span className="font-mono font-bold text-zinc-900">{reqTypeLabel}</span>
                    {reqPhoneDigits ? ` · Tel. ${reqPhoneDigits}` : ''}
                  </div>
                  {reqNotes && (
                    <div className="text-xs text-zinc-600 mt-0.5 italic">"{reqNotes}"</div>
                  )}
                </div>
                <span className="rounded-full border border-red-300 bg-red-50 px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-red-700 shrink-0">
                  Pendiente
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={waHref}
                  target="_blank"
                  rel="noreferrer"
                  className="whitespace-nowrap inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Abrir WhatsApp
                </a>
                {req.schedulePatch && (
                  <button
                    type="button"
                    onClick={() => onResolveFrequencyRequest?.(req.id, 'aprobar')}
                    className="whitespace-nowrap inline-flex items-center gap-1.5 rounded-lg bg-[#E10600] px-3 py-1.5 text-xs font-bold text-white hover:bg-red-700 cursor-pointer"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Aprobar y aplicar
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onResolveFrequencyRequest?.(req.id, 'atendida')}
                  className="whitespace-nowrap inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-bold text-zinc-800 hover:border-zinc-950 cursor-pointer"
                >
                  <Check className="h-3.5 w-3.5" />
                  Marcar como Atendida
                </button>
              </div>
            </div>
          );
        })
      )}
    </div>
  );

  return (
    <div className="w-full max-w-full overflow-x-clip space-y-4 text-zinc-900">
      {/* Cabecera Limpia de Mostrador (4 Botones Principales) */}
      {sectionView === 'membresias' && (
        <section className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-2 text-[11px] font-black uppercase tracking-widest text-[#E10600]">
                <span className="h-2 w-2 rounded-full bg-[#E10600]" />
                <span>Mostrador de Recepción · Turno {receptionBannerShift}</span>
              </div>
              <h1 className="text-xl sm:text-2xl font-black text-zinc-900 tracking-tight mt-0.5">
                Recepción y Control de Socios
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowGymQrModal(true)}
                className="whitespace-nowrap inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-bold text-zinc-900 hover:border-zinc-950 transition cursor-pointer"
              >
                <QrCode className="h-3.5 w-3.5 text-[#E10600] shrink-0" />
                <span>QR Portal (/mi-gym)</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            <button
              type="button"
              onClick={() => {
                setEditingMember(null);
                setShowMemberModal(true);
              }}
              className="min-h-[42px] w-full flex items-center justify-center gap-2 rounded-xl bg-[var(--brand-primary,#E10600)] px-3.5 py-2 text-xs sm:text-sm font-black text-white shadow-sm hover:brightness-110 active:scale-[0.99] transition cursor-pointer"
            >
              <UserPlus className="h-4 w-4 shrink-0" />
              <span>Nuevo Socio</span>
            </button>

            <button
              type="button"
              onClick={() => onGoToCash?.()}
              className="min-h-[42px] w-full flex items-center justify-center gap-2 rounded-xl bg-zinc-950 px-3.5 py-2 text-xs sm:text-sm font-black text-white hover:bg-zinc-800 active:scale-[0.99] transition cursor-pointer"
            >
              <DollarSign className="h-4 w-4 text-zinc-300 shrink-0" />
              <span>Cobrar</span>
            </button>

            <button
              type="button"
              onClick={() => onQuickOpenDoor?.()}
              className="min-h-[42px] w-full flex items-center justify-center gap-2 rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-xs sm:text-sm font-black text-zinc-900 hover:border-zinc-950 hover:bg-slate-50 active:scale-[0.99] transition cursor-pointer"
            >
              <DoorOpen className="h-4 w-4 text-zinc-700 shrink-0" />
              <span>Abrir Puerta</span>
            </button>

            <button
              type="button"
              disabled={typeof onOpenSecondMonitor !== 'function'}
              onClick={() => onOpenSecondMonitor?.()}
              className="min-h-[42px] w-full flex items-center justify-center gap-2 rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-xs sm:text-sm font-black text-zinc-900 hover:border-zinc-950 hover:bg-slate-50 active:scale-[0.99] disabled:opacity-45 transition cursor-pointer"
            >
              <Monitor className="h-4 w-4 text-[#E10600] shrink-0" />
              <span>2do Monitor</span>
            </button>
          </div>
        </section>
      )}
      {/* Barra superior legacy solo en vista 'cash'; en 'membresias' el bloque 50/50 arranca directo arriba */}
      {sectionView !== 'membresias' && (
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Izquierda: TURNO (solo en vista legacy cash) */}
        <div className="lg:col-span-6 rounded-2xl border border-neutral-950 bg-neutral-950 text-white p-5 sm:p-6 flex flex-col items-center justify-center text-center gap-3.5">
          <div className="flex flex-wrap items-center justify-center gap-2">
            <span className="rounded-md bg-white/10 px-2.5 py-0.5 text-xs font-extrabold uppercase tracking-widest text-amber-300">
              TURNO
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-3 py-0.5 text-xs font-bold ${
                isCashOpen
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'bg-red-500/20 text-red-300 border border-red-500/40'
              }`}
            >
              {isCashOpen ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
              {isCashOpen ? 'Caja abierta' : 'Caja cerrada'}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1 text-xs sm:text-sm font-mono">
              <Clock className="h-3.5 w-3.5 text-neutral-300 shrink-0" />
              <span className="font-bold">{clockNow24}</span>
              <span className="text-neutral-500">|</span>
              <span className="text-neutral-200">{todayISO}</span>
            </span>
          </div>

          <div className="flex flex-col items-center justify-center gap-2.5 w-full">
            <div className="inline-flex flex-wrap items-center justify-center gap-2 text-xl sm:text-2xl font-black tracking-tight text-white">
              <RoleIcon rol={activeUser?.rol} className="h-5 w-5 sm:h-6 sm:w-6 shrink-0" />
              <span>{activeUser?.nombre || 'Admin'}</span>
              <span className="text-neutral-400">·</span>
              <span className="text-neutral-300 font-bold">
                {getRoleDisplayLabel(activeUser?.rol)}
              </span>
            </div>

            <div className="flex justify-center">
              <ShiftAnimatedBadge
                shift={resolvedShift}
                previousOpenShift={previousOpenShift}
                labelPrefix="Turno activo"
              />
            </div>

            <div className="text-sm text-neutral-300 flex flex-wrap items-center justify-center gap-2.5">
              <span>
                Apertura:{' '}
                <strong className="font-mono text-white">
                  {cashShiftSession?.openedHora24 || '06:00'}
                </strong>
              </span>
              <span>·</span>
              <span>
                Horario:{' '}
                <strong className="font-mono text-white">
                  {horario.apertura}–{horario.cierre}
                </strong>
              </span>
              <span
                className={
                  withinHours ? 'text-emerald-300 font-bold' : 'text-amber-300 font-bold'
                }
              >
                ({withinHours ? 'En horario' : 'Fuera de horario'})
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            {onLockOrSwitchOperator && (
              <button
                type="button"
                onClick={onLockOrSwitchOperator}
                className="whitespace-nowrap rounded-xl border border-white/25 bg-white/10 px-4 py-2 text-xs sm:text-sm font-bold text-white hover:bg-white/20 cursor-pointer"
              >
                Cambiar operador
              </button>
            )}
            {isCashOpen && (
              <button
                type="button"
                onClick={handleCloseCut}
                disabled={
                  isClosingCut || (visibleTransactions.length === 0 && visibleExpenses.length === 0)
                }
                className="whitespace-nowrap inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs sm:text-sm font-extrabold text-neutral-950 hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
              >
                {isClosingCut && <Loader2 className="h-4 w-4 animate-spin shrink-0" />}
                <span>{isClosingCut ? 'Procesando...' : 'Cerrar Caja / Corte'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Derecha: TOTAL solo cuando CashAndMembersPage renderiza vista legacy 'cash' (en Membresías no se muestra) */}
        {sectionView === 'cash' && (
        <div className="lg:col-span-6 rounded-2xl border border-neutral-200 bg-white p-4 sm:p-5 flex flex-col justify-between gap-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5 rounded-md bg-neutral-950 px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-widest text-white">
              <Wallet className="h-3.5 w-3.5 text-emerald-300 shrink-0" />
              <span>TOTAL</span>
            </div>

            <div className="flex items-center gap-2">
              {sectionView === 'membresias' && onGoToCash && (
                <button
                  type="button"
                  onClick={onGoToCash}
                  className="whitespace-nowrap rounded-xl border border-neutral-950 bg-white px-3 py-1.5 text-xs font-bold text-neutral-950 hover:bg-neutral-950 hover:text-white transition cursor-pointer"
                >
                  Ir a Caja y Cortes →
                </button>
              )}
              {canViewCharts && sectionView === 'cash' && (
                <button
                  type="button"
                  onClick={() =>
                    exportCashRegisterToCSV({
                      transactions,
                      expenses,
                      shiftHistory,
                      cashSummary,
                    })
                  }
                  className="whitespace-nowrap rounded-xl border border-neutral-300 bg-white px-3 py-1.5 text-xs font-bold text-neutral-900 hover:border-neutral-950 cursor-pointer"
                >
                  Exportar CSV
                </button>
              )}
            </div>
          </div>

          <div className="text-center py-1 space-y-1">
            <div className="inline-flex items-center justify-center gap-1.5 text-xs font-bold uppercase tracking-wider text-neutral-500">
              <Wallet className="h-4 w-4 text-emerald-600" />
              <span>Total Recaudado Neto · Turno {resolvedShift}</span>
            </div>
            <div className="font-mono text-3xl sm:text-5xl font-black text-neutral-950 tracking-tight leading-none">
              {formatMXN(cashSummary.netTotal)}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2.5 text-center flex flex-col items-center justify-center gap-0.5">
              <div className="inline-flex items-center gap-1 text-[11px] font-bold text-neutral-600">
                <Banknote className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
                <span>Efectivo</span>
              </div>
              <div className="font-mono text-sm sm:text-base font-extrabold text-neutral-950">
                {formatMXN(cashSummary.byMethod?.Efectivo || 0)}
              </div>
            </div>
            <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2.5 text-center flex flex-col items-center justify-center gap-0.5">
              <div className="inline-flex items-center gap-1 text-[11px] font-bold text-neutral-600">
                <Landmark className="h-3.5 w-3.5 text-blue-700 shrink-0" />
                <span>Transferencia</span>
              </div>
              <div className="font-mono text-sm sm:text-base font-extrabold text-neutral-950">
                {formatMXN(cashSummary.byMethod?.Transferencia || 0)}
              </div>
            </div>
            <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2.5 text-center flex flex-col items-center justify-center gap-0.5">
              <div className="inline-flex items-center gap-1 text-[11px] font-bold text-neutral-600">
                <CreditCard className="h-3.5 w-3.5 text-violet-700 shrink-0" />
                <span>Tarjeta</span>
              </div>
              <div className="font-mono text-sm sm:text-base font-extrabold text-neutral-950">
                {formatMXN(cashSummary.byMethod?.Tarjeta || 0)}
              </div>
            </div>
          </div>
        </div>
        )}
      </section>
      )}

      {/* Closed Cash Register Blocker & Open Shift Workflow */}
      {!isCashOpen && (
        <section className="rounded-2xl border border-red-300 bg-red-50 text-neutral-950 p-4 sm:p-5 space-y-3">
          <div>
            <h2 className="text-sm sm:text-base font-extrabold flex items-center gap-2 text-red-900">
              <Lock className="h-4 w-4" /> Caja Cerrada · Cobros y gastos bloqueados
            </h2>
            <p className="text-xs text-red-800 mt-0.5">
              Inicia un nuevo turno con fecha real ({todayISO}), hora exacta ({clockNow24}) y fondo inicial para habilitar cobros.
            </p>
          </div>

          <form
            onSubmit={handleOpenCashSubmit}
            className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
          >
            <div className="sm:col-span-4">
              <ShiftAnimatedBadge
                shift={resolvedShift}
                labelPrefix="Turno automático"
                compact
              />
            </div>

            <div className="sm:col-span-4">
              <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                Fondo inicial en caja ($ MXN)
              </label>
              <input
                type="number"
                min={0}
                value={openingFloatDraft}
                onChange={(e) => setOpeningFloatDraft(e.target.value)}
                className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm font-mono font-bold text-neutral-950 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-4">
              <button
                type="submit"
                disabled={isOpeningShift}
                className="w-full whitespace-nowrap inline-flex items-center justify-center gap-2 rounded-xl bg-neutral-950 text-white px-4 py-2 text-sm font-extrabold hover:opacity-90 disabled:opacity-50 transition cursor-pointer"
              >
                {isOpeningShift ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                    <span>Procesando...</span>
                  </>
                ) : (
                  <>
                    <Unlock className="h-4 w-4" /> Abrir Caja (Nuevo Turno)
                  </>
                )}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* FILA 2 — Cumpleañeros del día (si existen) */}
      {(() => {
        const todayMMDD = getMexicoDateString().slice(5, 10);
        const birthdayMembersToday = (members || []).filter((m) => {
          if (!m || m.deleted_at) return false;
          const rawB = String(m.birth_date || m.fechaNacimiento || '').trim();
          return /^\d{4}-\d{2}-\d{2}/.test(rawB) && rawB.slice(5, 10) === todayMMDD;
        });
        if (birthdayMembersToday.length === 0) return null;
        const gymLabel = String(gymConfig?.nombreGym || 'J$O').trim() || 'J$O';
        return (
          <section className="rounded-2xl border border-amber-300 bg-gradient-to-r from-amber-50 via-white to-rose-50 p-3.5 sm:p-4 shadow-2xs space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-xs sm:text-sm font-black text-zinc-900">
                <span>🎂 Cumpleañeros de hoy ({birthdayMembersToday.length})</span>
              </div>
              <span className="text-[11px] font-semibold text-zinc-600">
                Felicítalos directo por WhatsApp
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {birthdayMembersToday.map((bm) => {
                const digits = normalizarTelefono(bm.telefono || bm.phone || '');
                const waDigits = digits.length === 10 ? `52${digits}` : digits;
                const msg = `🎂 ¡Feliz cumpleaños, ${bm.nombre || 'socio'}! Todo el equipo de ${gymLabel} te desea un gran día, mucha salud y energía para seguir rompiéndola en el gym.`;
                const waUrl = waDigits
                  ? `https://wa.me/${waDigits}?text=${encodeURIComponent(msg)}`
                  : `https://wa.me/?text=${encodeURIComponent(msg)}`;
                return (
                  <div
                    key={`bday-${bm.id}`}
                    className="flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-white px-3 py-2 shadow-2xs"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-zinc-900 truncate">
                        {bm.nombre || 'Socio'}
                      </div>
                      <div className="text-[11px] text-zinc-500 font-mono">
                        {bm.telefono || bm.phone || 'Sin teléfono'}
                      </div>
                    </div>
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-[11px] font-extrabold text-white hover:bg-emerald-700 transition"
                    >
                      <span>🎂 Felicitar por WhatsApp</span>
                    </a>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })()}

      {/* FILA 2 — En Membresías: Izq Padrón de Socios | Der Atención del Turno */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Columna Izquierda: SOCIOS Y MENSUALIDADES */}
        <section className="lg:col-span-7 rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-sm space-y-4 min-w-0">
          {/* Switch: Padrón de Socios vs Avisos de pago vs Solicitudes al Coach */}
          <div className="border-b border-zinc-200 pb-3">
            <div
              style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
              className="flex items-center flex-nowrap overflow-x-auto rounded-xl border border-zinc-200 bg-slate-50 p-1 gap-1 w-full [&::-webkit-scrollbar]:hidden"
            >
              <button
                type="button"
                onClick={() => setMainLeftTab('socios')}
                className={`shrink-0 whitespace-nowrap inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] xl:text-xs font-bold transition cursor-pointer ${
                  mainLeftTab === 'socios'
                    ? 'bg-[#E10600] text-white shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                <span>Socios</span>
                <span className="font-mono text-[10px] opacity-90">({counts.todos})</span>
              </button>
              <button
                type="button"
                onClick={() => setMainLeftTab('avisos')}
                className={`shrink-0 whitespace-nowrap inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] xl:text-xs font-bold transition cursor-pointer ${
                  mainLeftTab === 'avisos'
                    ? 'bg-[#E10600] text-white shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                <BellRing className="h-3.5 w-3.5 shrink-0" />
                <span>Avisos</span>
                {pendingPaymentNotices.length > 0 ? (
                  <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-white px-1 font-mono text-[10px] font-extrabold text-[#E10600]">
                    {pendingPaymentNotices.length}
                  </span>
                ) : (
                  <span className="font-mono text-[10px] opacity-75">(0)</span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setMainLeftTab('coach_requests')}
                className={`shrink-0 whitespace-nowrap inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] xl:text-xs font-bold transition cursor-pointer ${
                  mainLeftTab === 'coach_requests'
                    ? 'bg-[#E10600] text-white shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                <Dumbbell className="h-3.5 w-3.5 shrink-0" />
                <span>Solicitudes</span>
                {pendingCoachRequests.length > 0 ? (
                  <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-white px-1 font-mono text-[10px] font-extrabold text-[#E10600]">
                    {pendingCoachRequests.length}
                  </span>
                ) : (
                  <span className="font-mono text-[10px] opacity-75">(0)</span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setMainLeftTab('preregistros')}
                className={`shrink-0 whitespace-nowrap inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] xl:text-xs font-bold transition cursor-pointer ${
                  mainLeftTab === 'preregistros'
                    ? 'bg-[#E10600] text-white shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                <UserPlus className="h-3.5 w-3.5 shrink-0" />
                <span>Pre-registros</span>
                {pendingPreregistrations.length > 0 ? (
                  <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-white px-1 font-mono text-[10px] font-extrabold text-[#E10600]">
                    {pendingPreregistrations.length}
                  </span>
                ) : (
                  <span className="font-mono text-[10px] opacity-75">(0)</span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setMainLeftTab('feedback')}
                className={`shrink-0 whitespace-nowrap inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] xl:text-xs font-bold transition cursor-pointer ${
                  mainLeftTab === 'feedback'
                    ? 'bg-[#E10600] text-white shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                <MessageSquare className="h-3.5 w-3.5 shrink-0" />
                <span>Feedback</span>
                {pendingMemberFeedback.length > 0 ? (
                  <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-white px-1 font-mono text-[10px] font-extrabold text-[#E10600]">
                    {pendingMemberFeedback.length}
                  </span>
                ) : (
                  <span className="font-mono text-[10px] opacity-75">(0)</span>
                )}
              </button>
            </div>
          </div>

          {mainLeftTab === 'avisos' ? (
            renderPaymentNoticesList()
          ) : mainLeftTab === 'coach_requests' ? (
            renderCoachRequestsInbox()
          ) : mainLeftTab === 'feedback' ? (
            <div className="space-y-2.5">
              {pendingMemberFeedback.length === 0 ? (
                <div className="rounded-xl border border-zinc-200 bg-slate-50 py-8 text-center text-xs text-zinc-500">
                  No hay quejas ni sugerencias pendientes por atender.
                </div>
              ) : (
                pendingMemberFeedback.map((item) => {
                  const isResolving = resolvingFeedbackId === item.id;
                  const dt = item.created_at ? getMexicoDateTimeParts(item.created_at) : { fecha: '', hora: '' };
                  return (
                    <div
                      key={item.id}
                      className="rounded-xl border border-zinc-200 bg-white p-3.5 shadow-xs space-y-2"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-bold text-zinc-900">
                              {item.is_anonymous ? 'Anónimo' : item.sender_name || 'Socio'}
                            </span>
                            <span className="inline-flex items-center rounded-full border border-zinc-200 bg-zinc-100 px-2 py-0.5 text-[10px] font-extrabold text-zinc-700">
                              {item.category || 'Sugerencia'}
                            </span>
                            {item.machine_name && (
                              <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                                Equipo: {item.machine_name}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-zinc-700 leading-relaxed whitespace-pre-wrap">
                            {item.message || 'Sin mensaje'}
                          </p>
                          {(dt.fecha || dt.hora) && (
                            <p className="text-[11px] font-mono text-zinc-500">
                              {dt.fecha} {dt.hora}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={isResolving}
                          onClick={() => handleResolveMemberFeedback(item)}
                          className="whitespace-nowrap inline-flex items-center gap-1.5 rounded-lg bg-[#E10600] px-3 py-1.5 text-xs font-extrabold text-white hover:bg-red-700 disabled:opacity-50 transition cursor-pointer shrink-0"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>{isResolving ? 'Atendiendo...' : 'Marcar atendida'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          ) : mainLeftTab === 'preregistros' ? (
            <div className="space-y-2.5">
              {pendingPreregistrations.length === 0 ? (
                <div className="rounded-xl border border-zinc-200 bg-slate-50 py-8 text-center text-xs text-zinc-500">
                  No hay pre-registros pendientes por aprobar.
                </div>
              ) : (
                pendingPreregistrations.map((req) => {
                  const matchedPlan =
                    activeMembershipPlans.find(
                      (p) =>
                        p.name.toLowerCase() === String(req.modalidad || '').toLowerCase() ||
                        String(p.id || '').toLowerCase() === String(req.plan_id || '').toLowerCase()
                    ) ||
                    resolveMembershipPlan(req.modalidad || req.plan_id, activeMembershipPlans) ||
                    activeMembershipPlans[0];
                  const planName = matchedPlan?.name || req.modalidad || 'Mensualidad General';
                  const planPrice =
                    Number(matchedPlan?.price ?? planPrices[planName] ?? 0) || 0;
                  const planDays = Number(matchedPlan?.duration_days) || 30;
                  const todayISO = toISODate();
                  const expiryDraft =
                    preregExpiryDrafts[req.id] !== undefined
                      ? preregExpiryDrafts[req.id]
                      : req.claimed_expiry_date || todayISO;
                  const isBusy = preregBusyId === req.id;

                  const createUuid = () => {
                    try {
                      if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
                        return crypto.randomUUID();
                      }
                    } catch {}
                    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
                      const r = Math.floor(Math.random() * 16);
                      const v = c === 'x' ? r : (r & 0x3) | 0x8;
                      return v.toString(16);
                    });
                  };

                  const handleApprovePay = async () => {
                    if (isBusy) return;
                    setPreregBusyId(req.id);
                    try {
                      const memberId = createUuid();
                      const res = await onSaveMember?.({
                        id: memberId,
                        isNewMember: true,
                        nombre: req.nombre,
                        telefono: req.telefono,
                        sexo: req.sexo === 'mujer' ? 'mujer' : 'hombre',
                        gender: req.sexo === 'mujer' ? 'mujer' : 'hombre',
                        fotoUrl: req.fotoUrl || '',
                        fechaNacimiento: req.fechaNacimiento || undefined,
                        notasRecomendacion: req.notes || '',
                        feeType: planName,
                        durationDays: planDays,
                        amount: planPrice,
                        method: 'Efectivo',
                        cobrarAhora: true,
                      });
                      if (res !== false && res?.ok !== false) {
                        await onUpdatePreregistrationStatus?.(req.id, 'approved');
                      }
                    } finally {
                      setPreregBusyId('');
                    }
                  };

                  const handleApproveNoPay = async () => {
                    if (isBusy) return;
                    const cleanDate = String(expiryDraft || '').trim().slice(0, 10);
                    if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) return;
                    setPreregBusyId(req.id);
                    try {
                      const memberId = createUuid();
                      const res = await onSaveMember?.({
                        id: memberId,
                        isNewMember: true,
                        nombre: req.nombre,
                        telefono: req.telefono,
                        sexo: req.sexo === 'mujer' ? 'mujer' : 'hombre',
                        gender: req.sexo === 'mujer' ? 'mujer' : 'hombre',
                        fotoUrl: req.fotoUrl || '',
                        fechaNacimiento: req.fechaNacimiento || undefined,
                        notasRecomendacion: req.notes || '',
                        feeType: planName,
                        durationDays: planDays,
                        amount: planPrice,
                        fechaVencimiento: cleanDate,
                        expiry_date: cleanDate,
                        cobrarAhora: false,
                      });
                      if (res !== false && res?.ok !== false) {
                        await onUpdatePreregistrationStatus?.(req.id, 'approved');
                        const createdId = res?.member?.id || memberId;
                        setMainLeftTab('socios');
                        setDetailAutoOpenFingerprint(true);
                        setDetailMemberId(createdId);
                      }
                    } finally {
                      setPreregBusyId('');
                    }
                  };

                  const handleReject = async () => {
                    if (isBusy) return;
                    setPreregBusyId(req.id);
                    try {
                      await onUpdatePreregistrationStatus?.(req.id, 'rejected');
                    } finally {
                      setPreregBusyId('');
                    }
                  };

                  return (
                    <div
                      key={req.id}
                      className="rounded-xl border border-zinc-200 bg-white p-3.5 shadow-xs space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <SafeImage
                            src={req.fotoUrl}
                            fallbackLabel={req.nombre}
                            className="h-10 w-10 rounded-full shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-bold text-sm text-zinc-900 truncate">
                                {req.nombre}
                              </span>
                              <span
                                className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                                  req.registration_type === 'migrated'
                                    ? 'bg-amber-100 text-amber-900 border border-amber-300'
                                    : 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                }`}
                              >
                                {req.registration_type === 'migrated'
                                  ? `Migración · dice vencer ${req.claimed_expiry_date || 'sin fecha'}`
                                  : 'Nuevo'}
                              </span>
                            </div>
                            <div className="text-xs text-zinc-600 flex flex-wrap items-center gap-x-2">
                              <span className="font-mono font-semibold">{req.telefono}</span>
                              <span>·</span>
                              <span className="font-semibold text-zinc-800">
                                {planName} ({formatMXN(planPrice)})
                              </span>
                              {req.notes && (
                                <>
                                  <span>·</span>
                                  <span className="italic text-zinc-500">{req.notes}</span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-end justify-between gap-2 pt-2 border-t border-zinc-100">
                        <div className="flex items-center gap-2">
                          <label className="text-[11px] font-bold text-zinc-600 whitespace-nowrap">
                            Vence real:
                          </label>
                          <input
                            type="date"
                            value={expiryDraft}
                            onChange={(e) =>
                              setPreregExpiryDrafts((prev) => ({
                                ...prev,
                                [req.id]: e.target.value,
                              }))
                            }
                            className="rounded-lg border border-zinc-300 bg-white px-2 py-1 text-xs font-mono text-zinc-900"
                          />
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={handleApprovePay}
                            className="whitespace-nowrap inline-flex items-center gap-1 rounded-lg bg-[#E10600] px-2.5 py-1.5 text-xs font-black text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                          >
                            <CreditCard className="h-3.5 w-3.5" />
                            <span>Aprobar y Cobrar</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy || !/^\d{4}-\d{2}-\d{2}$/.test(String(expiryDraft || '').slice(0, 10))}
                            onClick={handleApproveNoPay}
                            className="whitespace-nowrap inline-flex items-center gap-1 rounded-lg bg-zinc-950 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
                          >
                            <UserCheck className="h-3.5 w-3.5" />
                            <span>Aprobar sin cobrar</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={handleReject}
                            className="whitespace-nowrap inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-bold text-zinc-700 hover:border-red-500 hover:text-red-700 disabled:opacity-50 cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" />
                            <span>Rechazar</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          ) : (
            <>
              <div className="relative">
                <Search className="h-4 w-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    if (e.target.value && mainLeftTab !== 'socios') {
                      setMainLeftTab('socios');
                    }
                  }}
                  placeholder="Buscar socio por nombre, ID, teléfono o huella..."
                  className="w-full rounded-xl border border-zinc-300 bg-white pl-10 pr-9 py-2.5 text-sm text-zinc-900 placeholder-zinc-400 focus:border-[#E10600] focus:outline-none"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-900 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              {lastMembershipTicket && (
                <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-900">
                  <span className="font-semibold">
                    Recibo listo: <strong className="text-zinc-900">{lastMembershipTicket.socioNombre}</strong> ·{' '}
                    {formatMXN(lastMembershipTicket.totalMXN)} (Vence {lastMembershipTicket.fechaVencimiento})
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      printThermalTicket(lastMembershipTicket, gymConfig?.hardwareConfig?.printer)
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 cursor-pointer shrink-0"
                  >
                    <Printer className="h-3 w-3" /> Imprimir Ticket
                  </button>
                </div>
              )}

              {!search && (
                <div className="flex flex-wrap gap-1.5">
                  {FILTER_TABS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setListFilter(f.id)}
                      className={`whitespace-nowrap rounded-lg border px-3 py-1 text-xs font-bold transition cursor-pointer ${
                        listFilter === f.id
                          ? 'border-[#E10600] bg-[#E10600] text-white'
                          : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-500 hover:text-zinc-900'
                      }`}
                    >
                      {f.label} ({counts[f.id]})
                    </button>
                  ))}
                </div>
              )}

              {filteredMembers.length === 0 ? (
                <div className="rounded-xl border border-zinc-200 bg-slate-50 p-6 text-center text-sm text-zinc-500">
                  No se encontraron socios con ese criterio.
                </div>
              ) : (
                <div className="divide-y divide-zinc-200 border border-zinc-200 rounded-2xl overflow-hidden max-h-[620px] overflow-y-auto bg-white">
                  {filteredMembers.map((m) => {
                    const isChargingThis = chargingMemberId === m.id;
                    const planName = m.plan || m.tarifaHabitual || m.tipoPlan || 'Mensualidad';
                    const cardStatus = resolveAdminMemberCardStatus(m, {
                      renewals,
                      transactions,
                      plans: activeMembershipPlans,
                    });
                    const hasDebt = Number(m.adeudoMXN || 0) > 0;
                    const semaphoreState =
                      hasDebt || cardStatus.isExpired
                        ? {
                            label: hasDebt
                              ? `Adeudo ${formatMXN(m.adeudoMXN)}`
                              : cardStatus.daysLeft < 0
                              ? `Vencido · hace ${Math.abs(cardStatus.daysLeft)}d`
                              : 'Vencido',
                            pillClass:
                              'border-red-300 bg-red-50 text-red-700',
                            dotClass: 'bg-[#E10600]',
                          }
                        : cardStatus.tier === 'por_vencer'
                        ? {
                            label:
                              cardStatus.daysLeft === 0
                                ? 'Por vencer · Hoy'
                                : `Por vencer · ${cardStatus.daysLeft}d`,
                            pillClass:
                              'border-amber-300 bg-amber-50 text-amber-800',
                            dotClass: 'bg-amber-500',
                          }
                        : {
                            label: `Activo · ${cardStatus.daysLeft}d`,
                            pillClass:
                              'border-emerald-300 bg-emerald-50 text-emerald-800',
                            dotClass: 'bg-emerald-500',
                          };

                    return (
                      <div key={m.id} className="bg-white">
                        <div
                          onClick={() => setDetailMemberId(m.id)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setDetailMemberId(m.id);
                            }
                          }}
                          className="w-full flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5 hover:bg-slate-50 transition cursor-pointer"
                        >
                          <div className="flex items-center gap-3.5 min-w-0 flex-1">
                            <SafeImage
                              src={m.fotoUrl}
                              fallbackLabel={m.nombre}
                              className="h-11 w-11 rounded-xl shrink-0 border border-zinc-200"
                            />
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-base font-black text-zinc-900 truncate">
                                  {m.nombre}
                                </span>
                                <span
                                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold ${semaphoreState.pillClass}`}
                                >
                                  <span className={`h-1.5 w-1.5 rounded-full ${semaphoreState.dotClass}`} />
                                  {semaphoreState.label}
                                </span>
                              </div>
                              <div className="text-xs text-zinc-600 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-semibold">
                                <span className="text-zinc-900 font-bold">{planName}</span>
                                <span className="text-zinc-400">·</span>
                                <span>
                                  Vence:{' '}
                                  <strong className="font-mono text-zinc-900">
                                    {cardStatus.expiryISO || m.fechaVencimiento || 'Sin fecha'}
                                  </strong>
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
                            {onQuickCheckIn && (
                              <button
                                type="button"
                                disabled={checkingInMemberId === m.id}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleQuickCheckInClick(m.id);
                                }}
                                title="Dar entrada manual y abrir puerta"
                                className="flex-1 sm:flex-initial min-h-[40px] whitespace-nowrap inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-xs font-bold text-zinc-900 hover:border-zinc-950 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                              >
                                <UserCheck className="h-3.5 w-3.5 text-zinc-700" />
                                <span>{checkingInMemberId === m.id ? 'Registrando...' : 'Dar entrada'}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={!isCashOpen}
                              onClick={(e) => {
                                e.stopPropagation();
                                sendMemberDirectlyToCaja(m);
                              }}
                              className="flex-1 sm:flex-initial min-h-[40px] whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-xs font-bold text-zinc-900 hover:bg-zinc-900 hover:text-white hover:border-zinc-900 transition cursor-pointer disabled:opacity-40"
                            >
                              <CreditCard className="h-3.5 w-3.5" />
                              <span>{!isCashOpen ? 'Caja cerrada' : 'Cobrar'}</span>
                            </button>
                          </div>
                        </div>

                        {isChargingThis && isCashOpen && (
                          <div className="border-t border-zinc-200 bg-slate-50 px-4 py-3 space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap gap-1.5">
                                {activeMembershipPlans.map((plan) => (
                                  <button
                                    key={plan.id || plan.name}
                                    type="button"
                                    onClick={() => {
                                      setFeeType(plan.name);
                                      setAmount(plan.price);
                                    }}
                                    className={`whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-bold cursor-pointer ${
                                      feeType === plan.name
                                        ? 'border-[#E10600] bg-[#E10600] text-white'
                                        : 'border-zinc-300 bg-white text-zinc-700 hover:text-zinc-900'
                                    }`}
                                  >
                                    {plan.name} · {getPlanDisciplineLabel(plan.discipline, plan.name)} ·{' '}
                                    {plan.duration_days}d ({formatMXN(plan.price)})
                                  </button>
                                ))}
                              </div>

                              <div className="flex items-center gap-1.5">
                                <span className="text-xs text-zinc-600">Monto:</span>
                                <input
                                  type="number"
                                  min={1}
                                  disabled={!isAdmin}
                                  value={amount}
                                  onChange={(e) => setAmount(e.target.value)}
                                  className="w-20 rounded-lg border border-zinc-300 bg-white px-2 py-1 text-xs font-mono font-bold text-zinc-900 disabled:opacity-60"
                                />
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap gap-1.5">
                                {PAYMENT_METHODS.map((pm) => (
                                  <button
                                    key={pm}
                                    type="button"
                                    onClick={() => setPayMethod(pm)}
                                    className={`whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-bold cursor-pointer ${
                                      payMethod === pm
                                        ? 'border-zinc-950 bg-zinc-950 text-white'
                                        : 'border-zinc-300 bg-white text-zinc-700 hover:text-zinc-900'
                                    }`}
                                  >
                                    {pm}
                                  </button>
                                ))}
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                <label className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-700 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={autoPrintMembership}
                                    onChange={(e) => toggleAutoPrintMembership(e.target.checked)}
                                    className="h-3.5 w-3.5 accent-[#E10600] cursor-pointer"
                                  />
                                  Auto-imprimir
                                </label>

                                <button
                                  type="button"
                                  onClick={() => {
                                    const previewTicket = buildMembershipTicketPayload(
                                      m,
                                      feeType,
                                      Math.max(1, Number(amount) || Number(planPrices[feeType]) || 1),
                                      payMethod
                                    );
                                    setLastMembershipTicket(previewTicket);
                                    printThermalTicket(previewTicket, gymConfig?.hardwareConfig?.printer);
                                  }}
                                  className="whitespace-nowrap inline-flex items-center gap-1 rounded-xl border border-zinc-300 bg-white px-3 py-1.5 text-xs font-bold text-zinc-800 hover:border-zinc-950 cursor-pointer"
                                >
                                  <Printer className="h-3.5 w-3.5" />
                                  Imprimir
                                </button>

                                <button
                                  type="button"
                                  disabled={isCharging}
                                  onClick={() => handleConfirmInlineCharge(m.id)}
                                  className="whitespace-nowrap inline-flex items-center gap-1.5 rounded-xl bg-[#E10600] text-white px-3.5 py-1.5 text-xs font-black disabled:opacity-50 hover:bg-red-700 cursor-pointer"
                                >
                                  {isCharging ? (
                                    <>
                                      <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                                      <span>Procesando...</span>
                                    </>
                                  ) : (
                                    <>
                                      <Check className="h-3.5 w-3.5 shrink-0" />
                                      <span>Enviar a Cobro en Caja ({formatMXN(amount)})</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </section>

        {/* Columna Derecha: ATENCIÓN DEL TURNO (Vencen Hoy / Mañana + Últimos Accesos en Puerta en vivo) */}
        {sectionView === 'membresias' ? (
          <aside className="lg:col-span-5 rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-sm space-y-4 min-w-0">
            <div className="flex items-center justify-between gap-2 border-b border-zinc-200 pb-3">
              <div>
                <div className="text-[10px] font-black uppercase tracking-widest text-[#E10600]">
                  Atención del Turno
                </div>
                <h2 className="text-base font-black text-zinc-900 mt-0.5">
                  Vencimientos y Puerta en Vivo
                </h2>
              </div>
              <div className="rounded-xl border border-zinc-200 bg-slate-50 px-3 py-1.5 flex items-center gap-2.5 shrink-0">
                <div className="text-right">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-600">
                    Aforo actual
                  </div>
                  <div className="font-mono text-sm font-black text-zinc-900">
                    {liveOccupancy ?? 0} <span className="text-zinc-500 font-bold">/ {canonicalMaxCapacity}</span>
                  </div>
                </div>
                {typeof onSimulateExit === 'function' && (
                  <button
                    type="button"
                    disabled={(liveOccupancy ?? 0) <= 0}
                    onClick={() =>
                      onSimulateExit({
                        modeOverride: 'boton',
                        method: 'Salida manual (-1) recepción',
                      })
                    }
                    title="Registrar salida manual (-1)"
                    className="rounded-lg border border-zinc-300 bg-white px-2 py-1 text-[11px] font-black text-zinc-700 hover:border-zinc-950 hover:text-zinc-950 disabled:opacity-40 cursor-pointer"
                  >
                    -1
                  </button>
                )}
              </div>
            </div>

            {/* Bloque 1: Pagos pendientes (Vencen pronto / Ya vencidos) */}
            {(() => {
              const radarList =
                collectionRadarTab === 'overdue' ? radarOverdueMembers : radarExpiringMembers;
              return (
                <div className="space-y-2.5">
                  <div className="space-y-2">
                    <span className="block text-xs font-extrabold uppercase tracking-wider text-zinc-700">
                      Pagos pendientes
                    </span>
                    <div className="grid grid-cols-2 gap-1.5 w-full rounded-xl border border-zinc-200 bg-slate-100 p-1">
                      <button
                        type="button"
                        onClick={() => setCollectionRadarTab('expiring')}
                        className={`min-w-0 inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-extrabold transition cursor-pointer ${
                          collectionRadarTab === 'expiring'
                            ? 'bg-[#E10600] text-white shadow-xs'
                            : 'text-zinc-600 hover:text-zinc-900'
                        }`}
                      >
                        <span className="truncate">Vencen pronto</span>
                        <span
                          className={`shrink-0 rounded-full px-1.5 py-0.2 font-mono text-[10px] ${
                            collectionRadarTab === 'expiring'
                              ? 'bg-white text-[#E10600]'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {radarExpiringMembers.length}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setCollectionRadarTab('overdue')}
                        className={`min-w-0 inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-extrabold transition cursor-pointer ${
                          collectionRadarTab === 'overdue'
                            ? 'bg-[#E10600] text-white shadow-xs'
                            : 'text-zinc-600 hover:text-zinc-900'
                        }`}
                      >
                        <span className="truncate">Ya vencidos</span>
                        <span
                          className={`shrink-0 rounded-full px-1.5 py-0.2 font-mono text-[10px] ${
                            collectionRadarTab === 'overdue'
                              ? 'bg-white text-[#E10600]'
                              : 'bg-red-100 text-red-700'
                          }`}
                        >
                          {radarOverdueMembers.length}
                        </span>
                      </button>
                    </div>
                  </div>

                  {radarList.length === 0 ? (
                    <div className="rounded-xl border border-zinc-200 bg-slate-50 px-3.5 py-4 text-center text-xs text-zinc-500">
                      {collectionRadarTab === 'overdue'
                        ? 'Sin socios vencidos recientemente.'
                        : 'Ningún socio vence en los próximos días.'}
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                      {radarList.slice(0, 12).map((m) => {
                        const waUrl = buildCollectionReminderWhatsappUrl(
                          m,
                          gymConfig,
                          collectionRadarTab
                        );
                        const sentToday = Boolean(sentWaTodayMap?.[String(m.id)]);
                        const exactRadarDiff = diffCalendarDaysMX(
                          m.fechaVencimiento || m.expiry_date,
                          todayMX
                        );
                        const safeDiff =
                          exactRadarDiff !== null ? exactRadarDiff : Number(m.diasRestantes) || 0;
                        const isOverdueRow = collectionRadarTab === 'overdue';
                        const badgeText = formatPendingPaymentBadge(
                          m.fechaVencimiento || m.expiry_date,
                          safeDiff,
                          isOverdueRow
                        );
                        const shortCalendar = formatShortSpanishDate(
                          m.fechaVencimiento || m.expiry_date
                        );
                        const radarMeta = [
                          m.plan || m.tarifaHabitual || m.tipoPlan,
                          m.telefono || m.phone,
                        ]
                          .filter(Boolean)
                          .join(' · ');
                        return (
                          <div
                            key={`radar-${collectionRadarTab}-${m.id}`}
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-slate-50 px-3 py-2.5"
                          >
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="text-xs sm:text-sm font-black text-zinc-900 leading-snug break-words">
                                {m.nombre}
                              </div>
                              {radarMeta && (
                                <div className="text-[11px] font-medium text-zinc-500 break-words">
                                  {radarMeta}
                                </div>
                              )}
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-extrabold ${
                                    isOverdueRow
                                      ? 'bg-red-100 text-red-700'
                                      : safeDiff === 0
                                      ? 'bg-red-100 text-[#E10600]'
                                      : 'bg-amber-100 text-amber-800'
                                  }`}
                                >
                                  {badgeText}
                                </span>
                                {shortCalendar && (
                                  <span className="text-[11px] font-medium text-zinc-500">
                                    · {shortCalendar}
                                  </span>
                                )}
                                {sentToday && (
                                  <span className="rounded-full border border-emerald-300 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-700">
                                    Enviado hoy ✓
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                              {waUrl ? (
                                <a
                                  href={waUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={() => markRadarWaSent(m.id)}
                                  title="Enviar recordatorio por WhatsApp"
                                  className="whitespace-nowrap inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-black text-white hover:bg-emerald-500 transition"
                                >
                                  <MessageCircle className="h-3.5 w-3.5 shrink-0" />
                                  <span>WhatsApp</span>
                                </a>
                              ) : (
                                <span
                                  title="El socio no tiene teléfono válido de 10 dígitos"
                                  className="whitespace-nowrap inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-100 px-2 py-1.5 text-[11px] font-bold text-zinc-400 cursor-not-allowed"
                                >
                                  Sin tel.
                                </span>
                              )}
                              <button
                                type="button"
                                disabled={!isCashOpen}
                                onClick={() => sendMemberDirectlyToCaja(m)}
                                className="whitespace-nowrap rounded-lg bg-zinc-950 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-zinc-800 disabled:opacity-40 cursor-pointer"
                              >
                                Cobrar
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Bloque 2: Últimos Accesos en Puerta (en vivo) */}
            <div className="space-y-2 pt-3 border-t border-zinc-200">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-zinc-700">
                  <Activity className="h-3.5 w-3.5 text-[#E10600]" />
                  <span>Últimos Accesos en Puerta (en vivo)</span>
                </span>
                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-emerald-700">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  En vivo
                </span>
              </div>

              {!Array.isArray(accessLogs) || accessLogs.length === 0 ? (
                <div className="rounded-xl border border-zinc-200 bg-slate-50 px-3.5 py-5 text-center text-xs text-zinc-500">
                  Aún no hay lecturas recientes en puerta en esta sesión.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                  {accessLogs.slice(0, 10).map((log, idx) => {
                    const isAllowed = log?.permitido !== false && log?.allowed !== false;
                    const logMemberKey = String(
                      log?.memberId || log?.member_id || log?.socioId || ''
                    ).trim();
                    const logFpKey = String(log?.huellaId || log?.fingerprint_id || '').trim();
                    const matchedMember =
                      (logMemberKey ? membersByIdAndFp.get(logMemberKey) : null) ||
                      (logFpKey ? membersByIdAndFp.get(`fp:${logFpKey}`) : null) ||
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
                      log?.hora ||
                      (log?.timestamp ? getMexicoDateTimeParts(log.timestamp).hora : '');
                    const rawMethod = String(log?.metodo || log?.method || 'Puerta');
                    const methodStr = /DigitalPersona|U\.are\.U|4500/i.test(rawMethod)
                      ? 'Huella · Biométrico'
                      : rawMethod;
                    return (
                      <div
                        key={log?.id || `live-acc-${idx}`}
                        className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-slate-50 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-zinc-900 truncate">{who}</div>
                          <div className="text-[11px] text-zinc-600 truncate">
                            {timeStr ? `${timeStr} · ` : ''}
                            {methodStr}
                          </div>
                        </div>
                        <span
                          className={`whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-extrabold shrink-0 ${
                            isAllowed
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                              : 'border-red-300 bg-red-50 text-red-700'
                          }`}
                        >
                          {isAllowed ? 'Permitido' : 'Denegado'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </aside>
        ) : (
        <div className="lg:col-span-5 min-w-0 space-y-4">
          {/* Card A: Corte de Caja (Top visible operational zone) */}
          <section className="rounded-2xl border border-neutral-200 bg-white p-4 sm:p-5 space-y-3 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-neutral-950">Corte de Caja</h2>
                <p className="text-xs text-neutral-500">
                  Turno {resolvedShift} {activeUser?.nombre ? `· ${activeUser.nombre}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {canViewCharts && (
                  <button
                    type="button"
                    onClick={() =>
                      exportCashRegisterToCSV({
                        transactions,
                        expenses,
                        shiftHistory,
                        cashSummary,
                      })
                    }
                    className="whitespace-nowrap rounded-lg border border-neutral-300 bg-white px-2.5 py-1 text-xs font-semibold text-neutral-900 hover:border-neutral-950 cursor-pointer"
                  >
                    Exportar a Excel (CSV)
                  </button>
                )}
                <span className="font-mono text-xl font-extrabold text-neutral-950 whitespace-nowrap">
                  {formatMXN(cashSummary.netTotal)}
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2">
              <ShiftAnimatedBadge
                shift={resolvedShift}
                previousOpenShift={previousOpenShift}
                labelPrefix="Turno activo"
                compact
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              {Object.entries(cashSummary.byMethod).map(([method, total]) => (
                <div
                  key={method}
                  className="rounded-xl border border-neutral-200 bg-neutral-50 px-2.5 py-2 text-center"
                >
                  <div className="text-[11px] text-neutral-500">{method}</div>
                  <div className="font-mono text-sm font-bold text-neutral-950">
                    {formatMXN(total)}
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!isCashOpen}
                onClick={() => setShowExpenseModal(true)}
                className="whitespace-nowrap inline-flex items-center justify-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs font-bold text-neutral-900 hover:border-neutral-950 disabled:opacity-40 cursor-pointer"
              >
                <MinusCircle className="h-3.5 w-3.5 shrink-0" />
                Gasto / Retiro
              </button>
              <button
                type="button"
                onClick={handleCloseCut}
                disabled={
                  !isCashOpen ||
                  isClosingCut ||
                  (visibleTransactions.length === 0 && visibleExpenses.length === 0)
                }
                style={theme?.buttonStyle}
                className="whitespace-nowrap inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold disabled:opacity-40 hover:opacity-90 cursor-pointer"
              >
                <Archive className="h-3.5 w-3.5 shrink-0" />
                {isClosingCut ? 'Cerrando...' : 'Cerrar corte'}
              </button>
            </div>

            {onGoToPhysicalCount && (
              <button
                type="button"
                onClick={onGoToPhysicalCount}
                className="whitespace-nowrap w-full rounded-xl border border-neutral-200 bg-neutral-50 py-2 px-3 text-xs font-semibold text-neutral-800 hover:border-neutral-950 hover:bg-white transition cursor-pointer"
              >
                Conteo de cierre (¿Cuántas quedaron?)
              </button>
            )}
          </section>

          {/* Card B: Movimientos del día + Vencimientos de hoy + Avisos (Top visible zone) */}
          <section className="rounded-2xl border border-neutral-200 bg-white p-4 sm:p-5 space-y-3 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold text-neutral-950">
                Movimientos del día y Vencimientos
              </h2>
              <span className="font-mono text-[11px] font-bold text-neutral-500">
                {visibleTransactions.length} ing. · {visibleExpenses.length} gas.
              </span>
            </div>

            <div
              className={`grid gap-1 rounded-xl border border-neutral-200 bg-neutral-100 p-1 ${
                canViewCharts ? 'grid-cols-3 sm:grid-cols-5' : 'grid-cols-3'
              }`}
            >
              {(canViewCharts
                ? [
                    { id: 'movimientos', label: `Movs. (${visibleTransactions.length + visibleExpenses.length})` },
                    { id: 'vencimientos', label: `Venc. (${todayExpiringMembers.length})` },
                    { id: 'avisos', label: `Avisos (${pendingPaymentNotices.length})` },
                    { id: 'cortes', label: `Cortes (${shiftHistory.length})` },
                    { id: 'auditoria', label: 'Auditoría' },
                  ]
                : [
                    { id: 'movimientos', label: `Turno (${visibleTransactions.length + visibleExpenses.length})` },
                    { id: 'vencimientos', label: `Venc. (${todayExpiringMembers.length})` },
                    { id: 'avisos', label: `Avisos (${pendingPaymentNotices.length})` },
                  ]
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setCashTab(t.id)}
                  className={`whitespace-nowrap rounded-lg py-1.5 px-1.5 text-[11px] font-bold transition cursor-pointer ${
                    cashTab === t.id ? 'bg-white text-neutral-950 shadow-xs' : 'text-neutral-600'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {cashTab === 'movimientos' && (
              <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                {visibleTransactions.length === 0 && visibleExpenses.length === 0 ? (
                  <p className="text-xs text-neutral-400 py-5 text-center">
                    Turno {resolvedShift} sin movimientos aún.
                  </p>
                ) : (
                  <>
                    {visibleTransactions.map((t) => {
                      const canVoid =
                        canDeleteHistory &&
                        t.origen === 'Mostrador' &&
                        !t.anulada &&
                        Array.isArray(t.items) &&
                        t.items.length > 0 &&
                        onCancelPosSale;
                      const isConfirmingVoid = confirmVoidId === t.id;
                      return (
                        <div
                          key={t.id}
                          className={`rounded-xl border px-3 py-2 text-xs space-y-1.5 ${
                            t.anulada
                              ? 'border-neutral-200 bg-neutral-100/70 opacity-75'
                              : 'border-neutral-100 bg-neutral-50'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div
                                className={`font-semibold truncate ${
                                  t.anulada ? 'line-through text-neutral-500' : 'text-neutral-950'
                                }`}
                              >
                                {t.concepto}
                              </div>
                              <div className="text-[11px] text-neutral-500">
                                {t.hora} · {t.origen} · {t.metodo} · {t.turno || resolvedShift}
                                {t.trabajadorNombre ? ` · ${t.trabajadorNombre}` : ''}
                              </div>
                            </div>
                            <span
                              className={`font-mono font-bold shrink-0 ${
                                t.anulada ? 'line-through text-neutral-500' : 'text-neutral-950'
                              }`}
                            >
                              +{formatMXN(t.montoMXN)}
                            </span>
                          </div>

                          {canVoid && (
                            <div className="flex justify-end">
                              {!isConfirmingVoid ? (
                                <button
                                  type="button"
                                  onClick={() => setConfirmVoidId(t.id)}
                                  className="whitespace-nowrap rounded-lg border border-neutral-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-neutral-800 hover:border-neutral-950 cursor-pointer"
                                >
                                  Cancelar / Anular venta
                                </button>
                              ) : (
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onCancelPosSale(t.id);
                                      setConfirmVoidId(null);
                                    }}
                                    className="whitespace-nowrap rounded-lg bg-neutral-950 px-2 py-0.5 text-[11px] font-bold text-white cursor-pointer"
                                  >
                                    Confirmar anulación
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmVoidId(null)}
                                    className="whitespace-nowrap rounded-lg border border-neutral-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-neutral-700 cursor-pointer"
                                  >
                                    No
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                    {visibleExpenses.map((e) => (
                      <div
                        key={e.id}
                        className="flex items-start justify-between gap-2 rounded-xl border border-dashed border-neutral-300 bg-white px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-neutral-900 truncate">{e.concepto}</div>
                          <div className="text-[11px] text-neutral-500">
                            {e.hora} · Gasto · {e.metodo} · {e.turno || resolvedShift}
                          </div>
                        </div>
                        <span className="font-mono font-bold text-neutral-700 shrink-0">
                          -{formatMXN(e.montoMXN)}
                        </span>
                      </div>
                    ))}
                  </>
                )}
              </div>
            )}

            {cashTab === 'vencimientos' && (
              <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                {todayExpiringMembers.length === 0 ? (
                  <p className="text-xs text-neutral-400 py-5 text-center">
                    Sin vencimientos urgentes hoy.
                  </p>
                ) : (
                  todayExpiringMembers.slice(0, 12).map((m) => (
                    <div
                      key={`exp-${m.id}`}
                      className="flex items-center justify-between gap-2 rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        <span
                          className={`h-2 w-2 rounded-full shrink-0 ${
                            m.estadoVencimiento === 'vencido' ? 'bg-red-500' : 'bg-amber-500'
                          }`}
                        />
                        <div className="min-w-0">
                          <div className="font-bold text-neutral-950 truncate">{m.nombre}</div>
                          <div className="text-[11px] text-neutral-500">
                            {urgencyLabel(m)} · Vence {m.fechaVencimiento}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!isCashOpen}
                        onClick={() => sendMemberDirectlyToCaja(m)}
                        className="whitespace-nowrap rounded-lg border border-neutral-950 bg-white px-2.5 py-1 text-[11px] font-bold text-neutral-950 hover:bg-neutral-950 hover:text-white disabled:opacity-40 cursor-pointer shrink-0"
                      >
                        Renovar
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}

            {cashTab === 'avisos' && (
              <div className="max-h-72 overflow-y-auto pr-1">{renderPaymentNoticesList()}</div>
            )}

            {cashTab === 'cortes' && canViewCharts && (
              <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                {!canDeleteHistory && (
                  <div className="rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-1.5 text-[11px] text-neutral-600">
                    Cortes protegidos: solo Admin puede ajustar historial financiero.
                  </div>
                )}
                {shiftHistory.length === 0 ? (
                  <p className="text-xs text-neutral-400 py-5 text-center">Sin cortes cerrados todavía.</p>
                ) : (
                  shiftHistory.map((cut) => {
                    const isEditingThisCut = editingCutId === cut.id;
                    return (
                      <div
                        key={cut.id}
                        className="rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2.5 text-xs space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-bold text-neutral-950 flex items-center gap-1 truncate">
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                              <span className="truncate">{cut.fecha}</span>
                            </div>
                            <div className="text-[11px] text-neutral-500">
                              Memb. {formatMXN(cut.membresiasMXN)} · Mostr. {formatMXN(cut.mostradorMXN)} · Gastos {formatMXN(cut.gastosMXN)}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="font-mono font-bold text-neutral-950">
                              {formatMXN(cut.netoMXN)}
                            </span>
                            {canDeleteHistory && onUpdateClosedCut && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (isEditingThisCut) {
                                    setEditingCutId(null);
                                  } else {
                                    setEditingCutId(cut.id);
                                    setCutNetoDraft(String(cut.netoMXN ?? 0));
                                    setCutNoteDraft(cut.notaAjuste || '');
                                  }
                                }}
                                className="whitespace-nowrap rounded-lg border border-neutral-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-neutral-800 hover:border-neutral-950 cursor-pointer"
                              >
                                {isEditingThisCut ? 'Cerrar' : 'Ajustar'}
                              </button>
                            )}
                          </div>
                        </div>

                        {isEditingThisCut && canDeleteHistory && (
                          <div className="pt-2 border-t border-neutral-200 flex flex-wrap items-center gap-1.5">
                            <input
                              type="number"
                              value={cutNetoDraft}
                              onChange={(e) => setCutNetoDraft(e.target.value)}
                              className="w-24 rounded-lg border border-neutral-300 bg-white px-2 py-1 text-xs font-mono font-bold text-neutral-950"
                            />
                            <input
                              type="text"
                              value={cutNoteDraft}
                              onChange={(e) => setCutNoteDraft(e.target.value)}
                              placeholder="Motivo del ajuste..."
                              className="flex-1 min-w-[120px] rounded-lg border border-neutral-300 bg-white px-2 py-1 text-xs text-neutral-950"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                onUpdateClosedCut({
                                  cutId: cut.id,
                                  netoMXN: Number(cutNetoDraft),
                                  notaAjuste: cutNoteDraft,
                                });
                                setEditingCutId(null);
                              }}
                              style={theme?.buttonStyle}
                              className="whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-bold cursor-pointer"
                            >
                              Guardar
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {cashTab === 'auditoria' && canViewCharts && (
              <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                {auditTrail.length === 0 ? (
                  <p className="text-xs text-neutral-400 py-5 text-center">Sin registros aún.</p>
                ) : (
                  auditTrail.map((a) => (
                    <div
                      key={a.id}
                      className="rounded-xl border border-neutral-100 bg-neutral-50 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center justify-between text-[11px] text-neutral-500">
                        <span className="font-mono font-semibold text-neutral-900">{a.accion}</span>
                        <span className="font-mono">
                          {a.hora} · {a.actor}
                        </span>
                      </div>
                      <div className="text-neutral-700 mt-0.5">{a.detalle}</div>
                    </div>
                  ))
                )}
              </div>
            )}
          </section>
        </div>
        )}
      </div>

      {sectionView === 'cash' && canViewCharts && (
        <RevenueMembersChart
          compact
          transactions={transactions}
          shiftHistory={shiftHistory}
          theme={theme}
        />
      )}

      {detailMember && (
        <MemberDetailModal
          member={detailMember}
          renewals={renewals}
          accessLogs={accessLogs}
          machines={machines}
          generalTemplates={generalTemplates}
          timeSlot={timeSlot}
          gymConfig={gymConfig}
          existingMembers={members}
          theme={theme}
          isAdmin={isAdmin}
          autoOpenFingerprint={detailAutoOpenFingerprint}
          onClose={() => {
            setDetailAutoOpenFingerprint(false);
            setDetailMemberId(null);
          }}
          onSavePlanOrGoal={(patch) => onSaveMember(patch)}
          onRegisterFingerprint={onRegisterFingerprint}
          onProbeUsb={onProbeUsb}
          onEditFullProfile={(m) => {
            setDetailAutoOpenFingerprint(false);
            setDetailMemberId(null);
            setEditingMember(m);
            setShowMemberModal(true);
          }}
          onQuickCharge={(m) => {
            setDetailAutoOpenFingerprint(false);
            setDetailMemberId(null);
            sendMemberDirectlyToCaja(m);
          }}
          onDeleteMember={(id) => {
            onDeleteMember?.(id);
            setDetailAutoOpenFingerprint(false);
            setDetailMemberId(null);
          }}
        />
      )}

      {showMemberModal && (
        <MemberFormModal
          member={editingMember}
          planPrices={planPrices}
          gymConfig={gymConfig}
          usbReader={gymConfig?.usbReader}
          existingMembers={members}
          generalTemplates={generalTemplates}
          theme={theme}
          isAdmin={isAdmin}
          onProbeUsb={onProbeUsb}
          onClose={() => {
            setShowMemberModal(false);
            setEditingMember(null);
          }}
          onSaveMember={(payload) => onSaveMember(payload)}
        />
      )}

      {showExpenseModal && (
        <ExpenseModal
          onClose={() => setShowExpenseModal(false)}
          onConfirmExpense={(payload) => {
            onRegisterExpense(payload);
            setShowExpenseModal(false);
          }}
        />
      )}

      {showGymQrModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Código QR del Portal de Socios"
          onClick={() => setShowGymQrModal(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[2px] p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-neutral-200 bg-white p-5 shadow-2xl space-y-4 text-center"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-left">
                <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                  Portal Móvil Exclusivo de Socios
                </div>
                <h3 className="text-base font-extrabold text-neutral-950">
                  {gymConfig?.nombreGym || 'BLACK HORSE'} · /mi-gym
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGymQrModal(false)}
                className="rounded-lg p-1.5 text-neutral-500 hover:bg-neutral-100 cursor-pointer"
                aria-label="Cerrar modal QR"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mx-auto w-60 h-60 rounded-2xl border border-neutral-200 bg-white p-2 flex items-center justify-center shadow-inner">
              {gymPortalQrSvg ? (
                <div
                  className="w-full h-full [&>svg]:w-full [&>svg]:h-full"
                  dangerouslySetInnerHTML={{ __html: gymPortalQrSvg }}
                />
              ) : (
                <span className="text-xs text-neutral-400">Generando QR...</span>
              )}
            </div>

            <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 font-mono text-[11px] font-bold text-neutral-800 break-all">
              {memberPortalQrUrl}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(memberPortalQrUrl);
                    setCopiedGymQrUrl(true);
                    setTimeout(() => setCopiedGymQrUrl(false), 1800);
                  } catch {
                    // ignore
                  }
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs font-bold text-neutral-900 hover:border-neutral-950 cursor-pointer"
              >
                {copiedGymQrUrl ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedGymQrUrl ? 'Enlace copiado' : 'Copiar enlace'}
              </button>
              <button
                type="button"
                onClick={() => window.print?.()}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-neutral-950 px-3.5 py-2 text-xs font-bold text-white hover:bg-neutral-800 cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5" />
                Imprimir
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

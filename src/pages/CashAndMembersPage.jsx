import React, { useEffect, useMemo, useState } from 'react';
import {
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
  Dumbbell,
  ExternalLink,
  FileSpreadsheet,
  Landmark,
  Loader2,
  Lock,
  MessageSquare,
  MinusCircle,
  Package,
  Pencil,
  Phone,
  Printer,
  QrCode,
  Search,
  Unlock,
  UserCheck,
  UserPlus,
  Wallet,
  Wrench,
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
  enrichMember,
  getMexicoDateString,
  normalizeMembershipPlans,
  normalizeText,
  resolveAdminMemberCardStatus,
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
  normalizePhone,
} from '../utils/storage';
import { buildGymTenantLinks } from '../utils/tenantRouting';
import { parseMembersExcelBuffer } from '../utils/excelMemberImporter';
import MembershipCalendar from '../components/MembershipCalendar';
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

export default function CashAndMembersPage({
  sectionView = 'membresias', // 'membresias' | 'cash'
  members = [],
  machines = [],
  products = [],
  timeSlot = 'pico',
  renewals = [],
  transactions = [],
  expenses = [],
  shiftHistory = [],
  auditTrail = [],
  paymentNotices = [],
  accessLogs = [],
  frequencyRequests = [],
  gymConfig,
  theme,
  activeUser = null,
  liveOccupancy,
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
  onGoToCash,
  onGoToPos,
  onSyncMembersToCloud,
  onImportExcelMembers,
  onQuickSaveMemberPhone,
  onResolveFrequencyRequest,
  onSaveMachine,
  isSyncingMembersCloud = false,
  initialCashTab = 'movimientos',
}) {
  const activeMembershipPlans = useMemo(
    () => normalizeMembershipPlans(gymConfig?.membershipPlans, gymConfig?.preciosPlanes || MEMBERSHIP_RATES),
    [gymConfig?.membershipPlans, gymConfig?.preciosPlanes]
  );
  const planPrices = useMemo(
    () => ({ ...MEMBERSHIP_RATES, ...buildPricesMapFromPlans(activeMembershipPlans), ...(gymConfig?.preciosPlanes || {}) }),
    [activeMembershipPlans, gymConfig?.preciosPlanes]
  );
  const autoShiftInfo = resolveAutoShiftInfo({ cashShiftSession, currentShift });
  const resolvedShift = autoShiftInfo.detectedShift;
  const previousOpenShift = autoShiftInfo.previousOpenShift;
  const isCashOpen = cashShiftSession ? cashShiftSession.isOpen !== false : true;
  const horario = gymConfig?.horarioOperacion || { apertura: '06:00', cierre: '22:00' };

  const [clockNow24, setClockNow24] = useState(() => formatTimeNow());
  const [withinHours, setWithinHours] = useState(() => isWithinGymHours(horario));

  useEffect(() => {
    const tick = setInterval(() => {
      const now = new Date();
      setClockNow24(formatTimeNow());
      setWithinHours(isWithinGymHours(horario, now));
    }, 1000);
    return () => clearInterval(tick);
  }, [horario.apertura, horario.cierre]);

  const [openingFloatDraft, setOpeningFloatDraft] = useState(
    String(cashShiftSession?.fondoInicialMXN ?? 500)
  );

  const [search, setSearch] = useState('');
  const [listFilter, setListFilter] = useState('todos');
  const [mainLeftTab, setMainLeftTab] = useState(
    initialCashTab === 'avisos' ? 'avisos' : 'socios'
  ); // 'socios' | 'avisos'

  const [chargingMemberId, setChargingMemberId] = useState(null);
  const [feeType, setFeeType] = useState('Mensualidad');
  const [amount, setAmount] = useState(planPrices.Mensualidad || 750);
  const [payMethod, setPayMethod] = useState('Efectivo');
  const [isCharging, setIsCharging] = useState(false);
  const inlineChargeLockRef = React.useRef(false);
  const openShiftLockRef = React.useRef(false);
  const closeCutLockRef = React.useRef(false);
  const noticeLockRef = React.useRef(false);
  const [isOpeningShift, setIsOpeningShift] = useState(false);
  const [confirmingNoticeId, setConfirmingNoticeId] = useState('');
  const [isConfirmingBulkNotices, setIsConfirmingBulkNotices] = useState(false);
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
      (frequencyRequests || []).filter(
        (r) => String(r?.status || r?.estado || 'pendiente').toLowerCase() === 'pendiente'
      ),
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

  const todayISO = toISODate();

  const enrichedMembers = useMemo(
    () => sortMembersByUrgency(members.map((m) => enrichMember(m))),
    [members]
  );

  const detailMember = useMemo(
    () => enrichedMembers.find((m) => m.id === detailMemberId) || null,
    [enrichedMembers, detailMemberId]
  );

  const todayExpiringMembers = useMemo(
    () =>
      enrichedMembers.filter(
        (m) =>
          m.fechaVencimiento === todayISO ||
          m.estadoVencimiento === 'vencido' ||
          m.diasRestantes <= 1
      ),
    [enrichedMembers, todayISO]
  );

  const expiringSoon1Day = useMemo(
    () =>
      enrichedMembers.filter(
        (m) => m.estadoVencimiento !== 'vencido' && m.diasRestantes >= 0 && m.diasRestantes <= 1
      ),
    [enrichedMembers]
  );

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
      const nextType = found.tarifaHabitual || 'Mensualidad';
      setMainLeftTab('socios');
      setChargingMemberId(found.id);
      setFeeType(nextType);
      setAmount(planPrices[nextType] || found.montoHabitualMXN || 750);
      setListFilter('todos');
      setSearch(found.nombre);
    }
    onClearPreselectedMember?.();
  }, [preselectedMemberId, enrichedMembers, planPrices, onClearPreselectedMember]);

  const isMemberExpiredToday = (m) => {
    const expStr = String(m?.expiry_date || m?.fechaVencimiento || '').trim().slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(expStr)) return expStr < todayISO;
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
    const nextType = member.tarifaHabitual || 'Mensualidad';
    setChargingMemberId(member.id);
    setFeeType(nextType);
    setAmount(planPrices[nextType] || member.montoHabitualMXN || 750);
  };

  const buildMembershipTicketPayload = (member, planLabel, paidAmount, methodLabel) => {
    const matchedPlan = activeMembershipPlans.find(
      (p) => p.name.toLowerCase() === String(planLabel || 'Mensualidad').toLowerCase()
    );
    const baseISO =
      member?.fechaVencimiento && member.fechaVencimiento >= toISODate()
        ? member.fechaVencimiento
        : toISODate();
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
    const memberObj = enrichedMembers.find((m) => m.id === memberId) || members.find((m) => m.id === memberId);
    const matchedPlan = activeMembershipPlans.find(
      (p) => p.name.toLowerCase() === String(feeType || 'Mensualidad').toLowerCase()
    );
    const finalAmt = Math.max(10, Number(amount) || planPrices[feeType]);
    const ticketSnapshot = buildMembershipTicketPayload(memberObj, feeType, finalAmt, payMethod);
    setIsCharging(true);
    setTimeout(() => {
      try {
        onRegisterPayment({
          memberId,
          feeType,
          durationDays: matchedPlan?.duration_days || null,
          amount: finalAmt,
          method: payMethod,
        });
        setLastMembershipTicket(ticketSnapshot);
        if (autoPrintMembership) {
          printThermalTicket(ticketSnapshot, gymConfig?.hardwareConfig?.printer);
        }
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
        <p className="text-xs text-neutral-400 py-6 text-center">
          No hay avisos de pago pendientes por confirmar.
        </p>
      ) : (
        pendingPaymentNotices.map((notice) => (
          <div
            key={notice.id}
            className="rounded-xl border border-neutral-200 bg-neutral-50 p-3 space-y-2"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-bold text-neutral-950 truncate">
                  {notice.memberNombre}
                </div>
                <div className="text-xs text-neutral-600">
                  {notice.tarifa} · {notice.metodoPago} · Pasa: <strong>{notice.cuandoPaga}</strong>{' '}
                  ({notice.horaLlegada})
                </div>
              </div>
              <span className="font-mono text-sm font-extrabold text-neutral-950 shrink-0">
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
                style={theme?.buttonStyle}
                className="whitespace-nowrap flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold hover:opacity-90 disabled:opacity-40 cursor-pointer"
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
                className="whitespace-nowrap rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-neutral-700 hover:border-neutral-950 cursor-pointer"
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
        <p className="text-xs text-neutral-400 py-6 text-center">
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
          const waHref = waPhone
            ? `https://wa.me/${waPhone}?text=${encodeURIComponent(waMsg)}`
            : `https://wa.me/?text=${encodeURIComponent(waMsg)}`;

          return (
            <div
              key={req.id}
              className="rounded-xl border border-amber-200 bg-amber-50/40 p-3.5 space-y-2.5"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-extrabold text-neutral-950 truncate">
                    {memberDisplayName}
                  </div>
                  <div className="text-xs font-semibold text-neutral-700">
                    <span className="font-mono font-bold text-neutral-950">{reqTypeLabel}</span>
                    {reqPhoneDigits ? ` · Tel. ${reqPhoneDigits}` : ''}
                  </div>
                  {reqNotes && (
                    <div className="text-xs text-neutral-600 mt-0.5 italic">"{reqNotes}"</div>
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
                  className="whitespace-nowrap inline-flex items-center gap-1.5 rounded-lg border border-emerald-700 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Abrir WhatsApp
                </a>
                {req.schedulePatch && (
                  <button
                    type="button"
                    onClick={() => onResolveFrequencyRequest?.(req.id, 'aprobar')}
                    style={theme?.buttonStyle}
                    className="whitespace-nowrap inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold hover:opacity-90 cursor-pointer"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Aprobar y aplicar
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onResolveFrequencyRequest?.(req.id, 'atendida')}
                  className="whitespace-nowrap inline-flex items-center gap-1.5 rounded-lg border border-neutral-950 bg-white px-3 py-1.5 text-xs font-bold text-neutral-950 hover:bg-neutral-950 hover:text-white cursor-pointer"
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
    <div className="w-full max-w-full overflow-x-hidden space-y-4">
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

      {/* FILA 2 — En Membresías: 50/50 (Izq Membresías | Der Atención Inmediata) */}
      <div
        className={
          sectionView === 'membresias'
            ? 'grid grid-cols-1 lg:grid-cols-2 gap-4 items-start'
            : 'grid grid-cols-1 lg:grid-cols-12 gap-4 items-start'
        }
      >
        {/* Columna Izquierda: SOCIOS Y MENSUALIDADES */}
        <section
          className={`${
            sectionView === 'membresias' ? 'lg:col-span-1' : 'lg:col-span-7'
          } rounded-2xl border border-neutral-200 bg-white p-4 sm:p-5 space-y-4 min-w-0`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="rounded bg-neutral-950 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white">
                  SOCIOS Y MENSUALIDADES
                </span>
              </div>
              <h1 className="text-lg font-extrabold text-neutral-950 mt-1">
                {sectionView === 'membresias' ? 'Membresías' : 'Cobro Rápido de Membresías'}
              </h1>
              <p className="text-xs text-neutral-500">
                Búsqueda instantánea, cobro/renovación, check-in rápido y avisos del portal.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {sectionView === 'membresias' && (
                <>
                  <input
                    ref={excelInputRef}
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    onChange={handleExcelFileSelected}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => excelInputRef.current?.click()}
                    disabled={isImportingExcel}
                    className="whitespace-nowrap inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs font-semibold text-neutral-900 hover:border-neutral-950 disabled:opacity-50 cursor-pointer"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                    {isImportingExcel ? 'Importando...' : 'Importar Excel (.xlsx)'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowGymQrModal(true)}
                    className="whitespace-nowrap inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs font-semibold text-neutral-900 hover:border-neutral-950 cursor-pointer"
                  >
                    <QrCode className="h-3.5 w-3.5 shrink-0" />
                    QR Portal (/mi-gym)
                  </button>
                </>
              )}
              {canViewCharts && (
                <button
                  type="button"
                  onClick={() => exportMembersToCSV(enrichedMembers)}
                  className="whitespace-nowrap rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs font-semibold text-neutral-900 hover:border-neutral-950 cursor-pointer"
                >
                  Exportar a Excel (CSV)
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setEditingMember(null);
                  setShowMemberModal(true);
                }}
                style={theme?.buttonStyle}
                className="whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold hover:opacity-90 cursor-pointer"
              >
                <UserPlus className="h-3.5 w-3.5 shrink-0" />
                <span>Nuevo socio</span>
              </button>
            </div>
          </div>

          {excelImportFeedback && (
            <div
              className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
                excelImportFeedback.isError
                  ? 'border-red-200 bg-red-50 text-red-800'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-900'
              }`}
            >
              <span>{excelImportFeedback.summary}</span>
              <button
                type="button"
                onClick={() => setExcelImportFeedback(null)}
                className="rounded p-1 hover:bg-black/5 cursor-pointer"
                aria-label="Cerrar resumen de importación"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Protagonist Switch: Padrón de Socios vs Avisos de pago vs Solicitudes al Coach */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 pb-3">
            <div className="inline-flex flex-wrap rounded-xl border border-neutral-200 bg-neutral-100 p-1 gap-1">
              <button
                type="button"
                onClick={() => setMainLeftTab('socios')}
                className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  mainLeftTab === 'socios' ? 'bg-white text-neutral-950 shadow-xs' : 'text-neutral-600'
                }`}
              >
                Socios ({counts.todos})
              </button>
              <button
                type="button"
                onClick={() => setMainLeftTab('avisos')}
                className={`whitespace-nowrap inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  mainLeftTab === 'avisos' ? 'bg-white text-neutral-950 shadow-xs' : 'text-neutral-600'
                }`}
              >
                <BellRing className="h-3.5 w-3.5" />
                Avisos de pago por confirmar ({pendingPaymentNotices.length})
              </button>
              <button
                type="button"
                onClick={() => setMainLeftTab('coach_requests')}
                className={`whitespace-nowrap inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  mainLeftTab === 'coach_requests'
                    ? 'bg-white text-neutral-950 shadow-xs'
                    : 'text-neutral-600'
                }`}
              >
                <Dumbbell className="h-3.5 w-3.5" />
                <span>Solicitudes al Coach</span>
                {pendingCoachRequests.length > 0 ? (
                  <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 font-mono text-[10px] font-extrabold text-white">
                    {pendingCoachRequests.length}
                  </span>
                ) : (
                  <span>(0)</span>
                )}
              </button>
            </div>
          </div>

          {mainLeftTab === 'avisos' ? (
            renderPaymentNoticesList()
          ) : mainLeftTab === 'coach_requests' ? (
            renderCoachRequestsInbox()
          ) : (
            <>
              <div className="relative">
                <Search className="h-4 w-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    if (e.target.value && mainLeftTab !== 'socios') {
                      setMainLeftTab('socios');
                    }
                  }}
                  placeholder='Buscar socio por nombre (ej. Joel, Dorian), ID, teléfono o huella...'
                  className="w-full rounded-xl border border-neutral-300 bg-white pl-10 pr-9 py-2.5 text-sm text-neutral-950 placeholder-neutral-400 focus:border-neutral-950 focus:outline-none"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-900 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              {lastMembershipTicket && (
                <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-950">
                  <span className="font-semibold">
                    Recibo listo: <strong>{lastMembershipTicket.socioNombre}</strong> ·{' '}
                    {formatMXN(lastMembershipTicket.totalMXN)} (Vence {lastMembershipTicket.fechaVencimiento})
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      printThermalTicket(lastMembershipTicket, gymConfig?.hardwareConfig?.printer)
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-700 bg-white px-2.5 py-1 text-[11px] font-bold text-emerald-900 hover:bg-emerald-100 cursor-pointer shrink-0"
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
                      style={listFilter === f.id ? theme?.accentSolidStyle : undefined}
                      className={`whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                        listFilter === f.id
                          ? 'border-transparent'
                          : 'border-neutral-200 bg-white text-neutral-700 hover:text-neutral-950'
                      }`}
                    >
                      {f.label} ({counts[f.id]})
                    </button>
                  ))}
                </div>
              )}

              {filteredMembers.length === 0 ? (
                <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-6 text-center text-sm text-neutral-500">
                  No se encontraron socios con ese criterio.
                </div>
              ) : (
                <div className="divide-y divide-neutral-200 border border-neutral-200 rounded-2xl overflow-hidden max-h-[600px] overflow-y-auto">
                  {filteredMembers.map((m) => {
                    const isChargingThis = chargingMemberId === m.id;
                    const rawDigits = String(m.telefono || m.phone || '').replace(/\D/g, '');
                    const hasValidPhone = rawDigits.length >= 10;
                    const isEditingPhoneThis = inlinePhoneMemberId === m.id;
                    const planName = m.plan || m.tarifaHabitual || m.tipoPlan || 'Mensualidad';
                    const cardStatus = resolveAdminMemberCardStatus(m, {
                      renewals,
                      transactions,
                      plans: activeMembershipPlans,
                    });
                    const memberProgress = analyzeWorkoutProgressAndStaleSessions({
                      member: m,
                      accessLogs,
                    });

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
                          className="w-full flex flex-col md:flex-row md:items-center justify-between gap-4 px-5 py-4 hover:bg-neutral-50/90 transition cursor-pointer"
                        >
                          <div className="flex items-center gap-4 min-w-0 flex-1">
                            <SafeImage
                              src={m.fotoUrl}
                              fallbackLabel={m.nombre}
                              className="h-12 w-12 rounded-xl shrink-0"
                            />
                            <div className="min-w-0 flex-1 space-y-1.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-base sm:text-lg font-extrabold text-neutral-950 truncate">
                                  {m.nombre}
                                </span>
                                <span
                                  className={`rounded-full border px-3 py-0.5 text-xs sm:text-sm font-extrabold ${cardStatus.badgeClass}`}
                                >
                                  {cardStatus.badgeText}
                                </span>
                                <span
                                  className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                                    m.huellaId
                                      ? 'border border-neutral-300 bg-neutral-100 text-neutral-800'
                                      : 'border border-neutral-200 bg-white text-neutral-400'
                                  }`}
                                >
                                  {m.huellaId ? 'Huella ✓' : 'Sin huella'}
                                </span>
                                {!hasValidPhone && (
                                  <span className="rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                                    Sin WhatsApp
                                  </span>
                                )}
                                {memberProgress.daysWithoutProgress >= 1 && (
                                  <span className="rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                                    {memberProgress.daysWithoutProgress}{' '}
                                    {memberProgress.daysWithoutProgress === 1 ? 'día' : 'días'} sin registrar progreso
                                  </span>
                                )}
                              </div>
                              <div className="text-sm text-neutral-600 flex flex-wrap items-center gap-x-3 gap-y-1 font-semibold">
                                <span className="rounded-md bg-neutral-100 px-2 py-0.5 text-xs font-bold text-neutral-900">
                                  {planName}
                                </span>
                                <span className="font-mono text-xs text-neutral-600">{m.id}</span>
                                {hasValidPhone ? (
                                  <span className="inline-flex items-center gap-1">
                                    · {m.telefono || m.phone}
                                    <button
                                      type="button"
                                      title="Editar teléfono en línea"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setInlinePhoneMemberId(m.id);
                                        setInlinePhoneDraft(rawDigits.slice(-10));
                                        setInlinePhoneError('');
                                      }}
                                      className="rounded p-0.5 text-neutral-400 hover:text-neutral-900 hover:bg-neutral-100 cursor-pointer"
                                    >
                                      <Pencil className="h-3 w-3" />
                                    </button>
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setInlinePhoneMemberId(m.id);
                                      setInlinePhoneDraft('');
                                      setInlinePhoneError('');
                                    }}
                                    className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50/70 px-2 py-0.5 text-[11px] font-bold text-amber-900 hover:bg-amber-100 cursor-pointer"
                                  >
                                    <Pencil className="h-3 w-3" />
                                    Agregar WhatsApp
                                  </button>
                                )}
                                <span className="inline-flex flex-wrap items-center gap-1">
                                  · Vence:{' '}
                                  <strong className="font-mono text-neutral-950">
                                    {cardStatus.expiryISO || m.fechaVencimiento || 'Sin fecha'}
                                  </strong>
                                  <span className={cardStatus.dateSuffixClass}>
                                    {cardStatus.dateSuffixText}
                                  </span>
                                </span>
                              </div>
                              {isEditingPhoneThis && (
                                <div
                                  onClick={(e) => e.stopPropagation()}
                                  className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-amber-300 bg-amber-50/60 p-2"
                                >
                                  <div className="relative flex-1 min-w-[170px]">
                                    <Phone className="h-3.5 w-3.5 text-neutral-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                                    <input
                                      type="tel"
                                      inputMode="numeric"
                                      autoFocus
                                      maxLength={14}
                                      value={inlinePhoneDraft}
                                      onChange={(e) => {
                                        setInlinePhoneDraft(e.target.value.replace(/[^\d\s+-]/g, ''));
                                        if (inlinePhoneError) setInlinePhoneError('');
                                      }}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          e.preventDefault();
                                          handleCommitInlinePhone(m);
                                        } else if (e.key === 'Escape') {
                                          setInlinePhoneMemberId(null);
                                        }
                                      }}
                                      placeholder="WhatsApp 10 dígitos"
                                      className="w-full rounded-lg border border-neutral-300 bg-white pl-8 pr-2.5 py-1.5 font-mono text-xs font-bold text-neutral-950 focus:border-neutral-950 focus:outline-none"
                                    />
                                  </div>
                                  <button
                                    type="button"
                                    disabled={isSavingInlinePhone}
                                    onClick={() => handleCommitInlinePhone(m)}
                                    className="inline-flex items-center gap-1 rounded-lg bg-neutral-950 px-3 py-1.5 text-xs font-bold text-white hover:bg-neutral-800 disabled:opacity-50 cursor-pointer"
                                  >
                                    <Check className="h-3.5 w-3.5" />
                                    {isSavingInlinePhone ? 'Guardando...' : 'Guardar'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setInlinePhoneMemberId(null);
                                      setInlinePhoneError('');
                                    }}
                                    className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-neutral-700 hover:border-neutral-950 cursor-pointer"
                                  >
                                    Cancelar
                                  </button>
                                  {inlinePhoneError && (
                                    <span className="w-full text-[11px] font-semibold text-red-700">
                                      {inlinePhoneError}
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full md:w-auto shrink-0">
                            {onQuickCheckIn && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onQuickCheckIn(m.id);
                                }}
                                title="Registrar entrada / Check-in rápido"
                                className="flex-1 sm:flex-initial min-h-[44px] sm:min-h-0 whitespace-nowrap inline-flex items-center justify-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-4 py-2.5 text-sm font-bold text-neutral-900 hover:border-neutral-950 cursor-pointer"
                              >
                                <UserCheck className="h-4 w-4" />
                                <span>Check-in</span>
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={!isCashOpen}
                              onClick={(e) => {
                                e.stopPropagation();
                                openInlineCharge(m);
                              }}
                              style={isChargingThis ? theme?.buttonStyle : undefined}
                              className={`flex-1 sm:flex-initial min-h-[44px] sm:min-h-0 whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-1.5 rounded-xl border px-4 py-2.5 text-sm font-extrabold transition cursor-pointer disabled:opacity-40 ${
                                isChargingThis
                                  ? 'border-transparent'
                                  : 'border-neutral-950 bg-white text-neutral-950 hover:bg-neutral-950 hover:text-white'
                              }`}
                            >
                              <CreditCard className="h-4 w-4" />
                              {!isCashOpen ? 'Caja cerrada' : isChargingThis ? 'Cerrar' : 'Cobrar'}
                            </button>
                          </div>
                        </div>

                        {isChargingThis && isCashOpen && (
                          <div className="border-t border-neutral-200 bg-neutral-50 px-3.5 py-3 space-y-2.5">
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
                                    style={feeType === plan.name ? theme?.buttonStyle : undefined}
                                    className={`whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                                      feeType === plan.name
                                        ? 'border-transparent'
                                        : 'border-neutral-300 bg-white text-neutral-700'
                                    }`}
                                  >
                                    {plan.name} · {plan.duration_days}d ({formatMXN(plan.price)})
                                  </button>
                                ))}
                              </div>

                              <div className="flex items-center gap-1.5">
                                <span className="text-xs text-neutral-500">Monto:</span>
                                <input
                                  type="number"
                                  min={10}
                                  disabled={!isAdmin}
                                  value={amount}
                                  onChange={(e) => setAmount(e.target.value)}
                                  className="w-20 rounded-lg border border-neutral-300 bg-white px-2 py-1 text-xs font-mono font-bold text-neutral-950 disabled:bg-neutral-100"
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
                                    className={`whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                                      payMethod === pm
                                        ? 'border-neutral-950 bg-white text-neutral-950 font-semibold'
                                        : 'border-neutral-200 bg-neutral-100 text-neutral-600'
                                    }`}
                                  >
                                    {pm}
                                  </button>
                                ))}
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                <label className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-neutral-800 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={autoPrintMembership}
                                    onChange={(e) => toggleAutoPrintMembership(e.target.checked)}
                                    className="h-3.5 w-3.5 accent-neutral-950 cursor-pointer"
                                  />
                                  Auto-imprimir al cobrar
                                </label>

                                <button
                                  type="button"
                                  onClick={() => {
                                    const previewTicket = buildMembershipTicketPayload(
                                      m,
                                      feeType,
                                      Math.max(10, Number(amount) || planPrices[feeType]),
                                      payMethod
                                    );
                                    setLastMembershipTicket(previewTicket);
                                    printThermalTicket(previewTicket, gymConfig?.hardwareConfig?.printer);
                                  }}
                                  className="whitespace-nowrap inline-flex items-center gap-1 rounded-xl border border-neutral-300 bg-white px-3 py-1.5 text-xs font-bold text-neutral-900 hover:border-neutral-950 cursor-pointer"
                                >
                                  <Printer className="h-3.5 w-3.5" />
                                  Imprimir Ticket
                                </button>

                                <button
                                  type="button"
                                  disabled={isCharging}
                                  onClick={() => handleConfirmInlineCharge(m.id)}
                                  className="whitespace-nowrap inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 text-white px-3.5 py-1.5 text-xs font-bold disabled:opacity-50 hover:bg-emerald-700 cursor-pointer"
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

        {/* Columna Derecha 50%: ATENCIÓN INMEDIATA (en Membresías) o Caja & Corte (en Caja legacy) */}
        {sectionView === 'membresias' ? (
          <aside className="lg:col-span-1 rounded-2xl border-2 border-red-200 bg-white p-4 sm:p-5 space-y-3.5 min-w-0 shadow-xs">
            <div className="flex items-center justify-between gap-2 border-b border-red-100 pb-3">
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 rounded-md bg-red-600 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-white">
                    <span className="h-1.5 w-1.5 rounded-full bg-white" />
                    ALERTA
                  </span>
                  <span className="rounded bg-red-50 border border-red-200 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-red-800">
                    Prioridad del día
                  </span>
                </div>
                <h2 className="text-base font-extrabold text-red-950 mt-1">
                  Atención Inmediata
                </h2>
              </div>
              <div className="rounded-xl bg-red-100 p-2 text-red-600 shrink-0">
                <AlertTriangle className="h-4 w-4" />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2">
                <div className="text-[11px] font-bold text-amber-900">Por vencer (≤1d)</div>
                <div className="font-mono text-lg font-extrabold text-amber-950">
                  {expiringSoon1Day.length}
                </div>
              </div>
              <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2">
                <div className="text-[11px] font-bold text-red-900">Vencidos / Adeudo</div>
                <div className="font-mono text-lg font-extrabold text-red-950">
                  {overdueOrDebtMembers.length}
                </div>
              </div>
              <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2">
                <div className="text-[11px] font-bold text-neutral-700">Stock bajo</div>
                <div className="font-mono text-lg font-extrabold text-neutral-950">
                  {lowStockProducts.length}
                </div>
              </div>
              <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2">
                <div className="text-[11px] font-bold text-neutral-700">Avisos portal</div>
                <div className="font-mono text-lg font-extrabold text-neutral-950">
                  {pendingPaymentNotices.length}
                </div>
              </div>
            </div>

            <div className="space-y-3 max-h-[500px] overflow-y-auto pr-1">
              {/* Expiring Today or Next 1 Day */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                  Vencen hoy o en 1 día ({expiringSoon1Day.length})
                </div>
                {expiringSoon1Day.length === 0 ? (
                  <p className="text-xs text-neutral-400 py-1.5">Sin vencimientos en el próximo día.</p>
                ) : (
                  expiringSoon1Day.slice(0, 6).map((m) => (
                    <div
                      key={`soon-${m.id}`}
                      className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/50 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-neutral-950 truncate">{m.nombre}</div>
                        <div className="text-[11px] text-amber-900">
                          {urgencyLabel(m)} · {m.fechaVencimiento}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!isCashOpen}
                        onClick={() => {
                          setMainLeftTab('socios');
                          setSearch(m.nombre);
                          openInlineCharge(m);
                        }}
                        className="whitespace-nowrap rounded-lg border border-neutral-950 bg-white px-2.5 py-1 text-[11px] font-bold text-neutral-950 hover:bg-neutral-950 hover:text-white disabled:opacity-40 cursor-pointer shrink-0"
                      >
                        Renovar
                      </button>
                    </div>
                  ))
                )}
              </div>

              {/* Overdue / Debt */}
              <div className="space-y-1.5 pt-2 border-t border-neutral-100">
                <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                  Vencidos o con adeudo ({overdueOrDebtMembers.length})
                </div>
                {overdueOrDebtMembers.length === 0 ? (
                  <p className="text-xs text-neutral-400 py-1.5">Todos los socios están al corriente.</p>
                ) : (
                  overdueOrDebtMembers.slice(0, 6).map((m) => (
                    <div
                      key={`debt-${m.id}`}
                      className="flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50/40 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-neutral-950 truncate">{m.nombre}</div>
                        <div className="text-[11px] text-red-700">
                          {Number(m.adeudoMXN) > 0
                            ? `Adeudo ${formatMXN(m.adeudoMXN)}`
                            : urgencyLabel(m)}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!isCashOpen}
                        onClick={() => {
                          setMainLeftTab('socios');
                          setSearch(m.nombre);
                          openInlineCharge(m);
                        }}
                        className="whitespace-nowrap rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-40 cursor-pointer shrink-0"
                      >
                        Cobrar
                      </button>
                    </div>
                  ))
                )}
              </div>

              {/* Low Stock Products / Supplements */}
              <div className="space-y-1.5 pt-2 border-t border-neutral-100">
                <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                  Stock bajo en Inventario ({lowStockProducts.length})
                </div>
                {lowStockProducts.length === 0 ? (
                  <p className="text-xs text-neutral-400 py-1.5">Inventario de productos saludable.</p>
                ) : (
                  lowStockProducts.slice(0, 5).map((p) => (
                    <div
                      key={`low-${p.id}`}
                      className="flex items-center justify-between gap-2 rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        <Package className="h-3.5 w-3.5 text-neutral-600 shrink-0" />
                        <div className="min-w-0">
                          <div className="font-bold text-neutral-950 truncate">{p.nombre}</div>
                          <div className="text-[11px] text-neutral-500">
                            Quedan <strong className="font-mono text-red-700">{p.stock}</strong> u.
                          </div>
                        </div>
                      </div>
                      {onGoToPos && (
                        <button
                          type="button"
                          onClick={onGoToPos}
                          className="whitespace-nowrap rounded-lg border border-neutral-300 bg-white px-2.5 py-1 text-[11px] font-bold text-neutral-800 hover:border-neutral-950 cursor-pointer shrink-0"
                        >
                          Resurtir
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>

              {/* Radar de Retención y Fuga (7+ días sin check-in & <=3 días por vencer) */}
              <div className="space-y-2 pt-2 border-t border-neutral-100">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-700">
                    Radar de Retención y Fuga
                  </div>
                  <div className="flex items-center gap-1.5 text-[10px] font-mono font-bold">
                    <span className="rounded bg-rose-100 text-rose-800 px-1.5 py-0.5">
                      Riesgo 7+d: {retentionRadar.atRisk.length}
                    </span>
                    <span className="rounded bg-amber-100 text-amber-800 px-1.5 py-0.5">
                      Vencen ≤3d: {retentionRadar.expiringSoon.length}
                    </span>
                  </div>
                </div>
                {radarCopyFeedback && (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-900">
                    {radarCopyFeedback}
                  </div>
                )}
                {retentionRadar.atRisk.slice(0, 5).map((m) => (
                  <div
                    key={`risk-${m.id}`}
                    className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50/40 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-neutral-950 truncate">{m.nombre}</div>
                      <div className="text-[11px] text-rose-700 font-semibold">
                        {m.daysSinceCheckin}d sin check-in · Racha {m.streak || 0}d
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleRadarAction(m, 'at_risk', 'copy')}
                        className="rounded-lg border border-neutral-300 bg-white px-2 py-1 text-[10px] font-bold text-neutral-800 hover:border-neutral-950 cursor-pointer"
                      >
                        Copiar msg
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRadarAction(m, 'at_risk', 'push')}
                        className="rounded-lg bg-[#E10600] px-2 py-1 text-[10px] font-bold text-white hover:bg-red-700 cursor-pointer"
                      >
                        Push
                      </button>
                    </div>
                  </div>
                ))}
                {retentionRadar.expiringSoon.slice(0, 4).map((m) => (
                  <div
                    key={`radar-exp-${m.id}`}
                    className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/40 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-neutral-950 truncate">{m.nombre}</div>
                      <div className="text-[11px] text-amber-800 font-semibold">
                        Por vencer en {m.daysLeft}d ({m.expiryISO})
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleRadarAction(m, 'expiring_soon', 'copy')}
                        className="rounded-lg border border-neutral-300 bg-white px-2 py-1 text-[10px] font-bold text-neutral-800 hover:border-neutral-950 cursor-pointer"
                      >
                        Copiar msg
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRadarAction(m, 'expiring_soon', 'push')}
                        className="rounded-lg bg-[#E10600] px-2 py-1 text-[10px] font-bold text-white hover:bg-red-700 cursor-pointer"
                      >
                        Push
                      </button>
                    </div>
                  </div>
                ))}
                {retentionRadar.atRisk.length === 0 && retentionRadar.expiringSoon.length === 0 && (
                  <p className="text-xs text-neutral-400 py-1">
                    Sin socios en riesgo ni por vencer en los próximos 3 días.
                  </p>
                )}
              </div>

              {/* Máquinas reportadas por Coaches */}
              <div className="space-y-1.5 pt-2 border-t border-neutral-100">
                <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 flex items-center gap-1.5">
                  <Wrench className="h-3.5 w-3.5 text-[#E10600]" />
                  Máquinas reportadas por Coaches ({reportedCoachMachines.length})
                </div>
                {reportedCoachMachines.length === 0 ? (
                  <p className="text-xs text-neutral-400 py-1.5">
                    Sin fallos de máquinas reportados por Coaches.
                  </p>
                ) : (
                  reportedCoachMachines.map((entry) => (
                    <div
                      key={entry.key}
                      className="rounded-xl border border-amber-300 bg-amber-50/70 px-3 py-2.5 text-xs space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-extrabold text-neutral-950 truncate">
                            {entry.machineName}
                          </div>
                          <div className="text-[11px] font-bold text-amber-900">
                            Reportó: {entry.reportedBy} ·{' '}
                            <span className="text-[#E10600]">{entry.severity}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={resolvingFeedbackId === entry.key}
                          onClick={() => handleMarkMachineRepaired(entry)}
                          className="whitespace-nowrap rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer shrink-0"
                        >
                          {resolvingFeedbackId === entry.key ? '...' : 'Marcar reparada'}
                        </button>
                      </div>
                      {entry.issueNote && (
                        <p className="text-[11px] text-neutral-700 bg-white/80 rounded-lg px-2.5 py-1.5 border border-amber-200">
                          {entry.issueNote}
                        </p>
                      )}
                    </div>
                  ))
                )}
              </div>

              {/* Quejas y Sugerencias de Socios */}
              <div className="space-y-1.5 pt-2 border-t border-neutral-100">
                <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 flex items-center gap-1.5">
                  <MessageSquare className="h-3.5 w-3.5 text-[#E10600]" />
                  Quejas y Sugerencias de Socios ({pendingMemberFeedback.length})
                </div>
                {pendingMemberFeedback.length === 0 ? (
                  <p className="text-xs text-neutral-400 py-1.5">
                    Sin quejas ni sugerencias pendientes de socios.
                  </p>
                ) : (
                  pendingMemberFeedback.map((fb) => {
                    const isQueja = /queja/i.test(String(fb.category || fb.feedback_type || ''));
                    const senderLabel = fb.is_anonymous ? 'Anónimo' : fb.sender_name || 'Socio';
                    return (
                      <div
                        key={fb.id}
                        className="rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2.5 text-xs space-y-1.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex flex-wrap items-center gap-1.5">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${
                                isQueja
                                  ? 'bg-red-100 text-red-800 border border-red-200'
                                  : 'bg-sky-100 text-sky-900 border border-sky-200'
                              }`}
                            >
                              {isQueja ? 'Queja' : 'Sugerencia'}
                            </span>
                            <span className="font-bold text-neutral-950 truncate">
                              {senderLabel}
                            </span>
                          </div>
                          <button
                            type="button"
                            disabled={resolvingFeedbackId === fb.id}
                            onClick={() => handleResolveMemberFeedback(fb)}
                            className="whitespace-nowrap rounded-lg bg-[#09090B] px-2.5 py-1 text-[11px] font-bold text-white hover:opacity-90 disabled:opacity-50 cursor-pointer shrink-0"
                          >
                            {resolvingFeedbackId === fb.id ? '...' : 'Marcar resuelta'}
                          </button>
                        </div>
                        <p className="text-[11px] text-neutral-700 bg-white rounded-lg px-2.5 py-1.5 border border-neutral-200">
                          {fb.message}
                        </p>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Portal Payment Notices */}
              {pendingPaymentNotices.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-neutral-100">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                    Avisos de pago por confirmar ({pendingPaymentNotices.length})
                  </div>
                  {pendingPaymentNotices.slice(0, 4).map((n) => (
                    <div
                      key={`al-not-${n.id}`}
                      className="flex items-center justify-between gap-2 rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-neutral-950 truncate">{n.memberNombre}</div>
                        <div className="text-[11px] text-neutral-500">
                          {n.tarifa} · {formatMXN(n.montoMXN)}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!isCashOpen || confirmingNoticeId === n.id}
                        onClick={() => {
                          if (noticeLockRef.current || confirmingNoticeId) return;
                          noticeLockRef.current = true;
                          setConfirmingNoticeId(n.id);
                          try {
                            onConfirmPaymentNotice?.(n);
                          } finally {
                            setTimeout(() => {
                              noticeLockRef.current = false;
                              setConfirmingNoticeId('');
                            }, 350);
                          }
                        }}
                        style={theme?.buttonStyle}
                        className="whitespace-nowrap inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold disabled:opacity-40 cursor-pointer shrink-0"
                      >
                        {confirmingNoticeId === n.id ? (
                          <>
                            <Loader2 className="h-3 w-3 animate-spin shrink-0" />
                            <span>Procesando...</span>
                          </>
                        ) : (
                          'Confirmar'
                        )}
                      </button>
                    </div>
                  ))}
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
                        onClick={() => openInlineCharge(m)}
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

      {/* FILA 3 — Bloque Inferior de Ancho Completo (CALENDARIO) */}
      <div className="w-full">
        <MembershipCalendar
          members={enrichedMembers}
          renewals={renewals}
          transactions={transactions}
          theme={theme}
          isAdmin={isAdmin}
          isCashOpen={isCashOpen}
          onQuickChargeMember={(member) => {
            setMainLeftTab('socios');
            setSearch(member.nombre);
            setListFilter('todos');
            openInlineCharge(member);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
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
          timeSlot={timeSlot}
          gymConfig={gymConfig}
          existingMembers={members}
          theme={theme}
          isAdmin={isAdmin}
          onClose={() => setDetailMemberId(null)}
          onSavePlanOrGoal={(patch) => onSaveMember(patch)}
          onRegisterFingerprint={onRegisterFingerprint}
          onProbeUsb={onProbeUsb}
          onEditFullProfile={(m) => {
            setDetailMemberId(null);
            setEditingMember(m);
            setShowMemberModal(true);
          }}
          onQuickCharge={(m) => {
            setDetailMemberId(null);
            openInlineCharge(m);
          }}
          onDeleteMember={(id) => {
            onDeleteMember?.(id);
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

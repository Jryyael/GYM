import {
  DEFAULT_MACHINES,
  DEFAULT_PRODUCTS,
  DEFAULT_STAFF_USERS,
  GYM_CAPACITY,
  MEMBERSHIP_RATES,
  createDefaultGymConfig,
} from '../data/mockData.js';
import {
  addDaysISO,
  appendRoutineHistoryEntry,
  buildCheckinWhatsApp,
  buildPricesMapFromPlans,
  computeMembershipExpiryISO,
  enrichMember,
  normalizeGymSchedules,
  normalizeMembershipPlans,
  resolveMembershipPlan,
  resolvePlanDurationDays,
  schedulesToDiasApertura,
  toISODate,
} from '../utils/memberEnrich.js';
import { BLOCK_TYPE_LABELS, generateSmartRoutine, resolveManualCoachRoutine } from '../utils/routineEngine.js';
import { normalizeCanonicalMuscleGroup, normalizeOpeningDays } from '../utils/attendanceUtils.js';
import { evaluateFrequencyAdjustment } from '../utils/frequencyPlanner.js';
import { normalizeMotivationalQuotes } from '../utils/portalRecommendations.js';
import { detectShiftFromDate, normalizeShiftLabel } from '../utils/shiftUtils.ts';
import {
  DEFAULT_GYM_ID,
  dedupeStaffUsers,
  deriveMachineStatus,
  formatMXN,
  formatShortTimeNow,
  formatTimeNow,
  generateRandomPortalPin,
  isLegacyDemoStaffUser,
  isValidEmail,
  loadStaffSession,
  normalizeEmail,
  normalizeLoadedState,
  normalizeMachineRecord,
  normalizeStaffNameKey,
  normalizarTelefono,
  resolveMemberPortalPin,
  roundMoney,
} from '../utils/storage.js';
import {
  getCachedSessionPublicIp,
  getClientDeviceSummary,
  persistAuditEventBackup,
} from '../utils/auditClient.js';
import { ensureValidUuid } from './syncEngine';

const FEE_DAYS = {
  Mensualidad: 30,
  Semana: 7,
  Visita: 1,
};

export function getActiveUser(state) {
  const users = Array.isArray(state?.users) && state.users.length > 0 ? state.users : DEFAULT_STAFF_USERS;
  return (
    users.find((u) => u.id === state?.activeUserId && u.activo !== false) ||
    users.find((u) => u.activo !== false) ||
    DEFAULT_STAFF_USERS[0]
  );
}

export function isAdminUser(state) {
  return normalizeOfficialRole(getActiveUser(state)?.rol) === 'Admin';
}

export function isManagerOrAdmin(state) {
  const rawRol = getActiveUser(state)?.rol;
  return normalizeOfficialRole(rawRol) === 'Admin' || rawRol === 'Encargado';
}

export function canEditCoachRoutines(state) {
  const user = getActiveUser(state);
  const norm = normalizeOfficialRole(user?.rol);
  return (
    norm === 'Admin' ||
    user?.rol === 'Encargado' ||
    norm === 'Coach' ||
    Boolean(user?.permisos?.editarRutinasCoach)
  );
}

export function canOperateReception(state) {
  const user = getActiveUser(state);
  const norm = normalizeOfficialRole(user?.rol);
  return (
    norm === 'Admin' ||
    user?.rol === 'Encargado' ||
    norm === 'Recepcionista' ||
    user?.rol === 'Trabajador' ||
    (norm === 'Coach' && Boolean(user?.permisos?.atiendeRecepcion))
  );
}

/**
 * Local bridge (`VITE_LOCAL_BRIDGE_URL`, e.g. http://localhost:4000) should ONLY be probed
 * when the signed-in user has a reception/management role (`Admin`, `Encargado`, `Recepcionista`, `Trabajador`).
 */
export function normalizeOfficialRole(rawRole) {
  const low = String(rawRole || '').trim().toLowerCase();
  if (low === 'admin' || low === 'dueño / admin' || low === 'dueno / admin') return 'Admin';
  if (low === 'coach' || low === 'entrenador') return 'Coach';
  return 'Recepcionista';
}

export function canUseLocalHardwareBridge(roleOrState) {
  const rol =
    typeof roleOrState === 'string'
      ? roleOrState
      : getActiveUser(roleOrState)?.rol || '';
  return ['Admin', 'Encargado', 'Recepcionista', 'Trabajador'].includes(rol);
}

export function canViewGlobalCharts(state) {
  return isAdminUser(state);
}

export function canDeleteFinancialHistory(state) {
  return isAdminUser(state);
}

export function getActiveShiftName(state) {
  const raw =
    typeof state?.currentShift === 'string'
      ? state.currentShift
      : state?.currentShift?.turno || state?.cashShiftSession?.turno || '';
  return normalizeShiftLabel(raw) || detectShiftFromDate();
}

export function isCashRegisterOpen(state) {
  if (!state?.cashShiftSession) return true;
  return state.cashShiftSession.isOpen !== false;
}

function assertCashRegisterOpen(state) {
  if (!isCashRegisterOpen(state)) {
    throw new Error(
      'La caja está cerrada. Presiona "Abrir Caja (Nuevo Turno)" para registrar cobros o gastos.'
    );
  }
}

export function isWithinGymHours(horarioOperacion, now = new Date()) {
  const apertura = /^\d{2}:\d{2}$/.test(horarioOperacion?.apertura || '')
    ? horarioOperacion.apertura
    : '06:00';
  const cierre = /^\d{2}:\d{2}$/.test(horarioOperacion?.cierre || '')
    ? horarioOperacion.cierre
    : '22:00';
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const cur = `${hh}:${mm}`;
  if (apertura <= cierre) {
    return cur >= apertura && cur <= cierre;
  }
  return cur >= apertura || cur <= cierre;
}

function assertAdmin(state, actionDescription) {
  if (!isAdminUser(state)) {
    throw new Error(`Permiso denegado: solo Admin puede ${actionDescription}.`);
  }
}

function assertCoachOrAdmin(state, actionDescription) {
  if (!canEditCoachRoutines(state)) {
    throw new Error(`Permiso denegado: solo Coach o Admin puede ${actionDescription}.`);
  }
}

function generateAuditUuid() {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // fallback below
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function appendAudit(auditTrail = [], { actor = 'Recepción', role = '', accion, detalle, gymId = '', shift = '' }) {
  const sess = loadStaffSession();
  const resolvedRole = String(role || sess?.rol || '').trim() || 'Recepción';
  const resolvedGymId = String(gymId || sess?.gym_id || DEFAULT_GYM_ID).trim() || DEFAULT_GYM_ID;
  const createdAt = new Date().toISOString();
  const entry = {
    id: generateAuditUuid(),
    hora: formatShortTimeNow(),
    actor: String(actor || sess?.nombre || 'Recepción').trim(),
    role: resolvedRole,
    accion: String(accion || 'MOVIMIENTO').trim(),
    detalle: String(detalle || '').trim(),
    device: getClientDeviceSummary(),
    ip: getCachedSessionPublicIp(),
    gym_id: resolvedGymId,
    shift: String(shift || '').trim(),
    created_at: createdAt,
  };
  persistAuditEventBackup(entry);
  return [entry, ...(auditTrail || [])].slice(0, 80);
}

function appendInventoryMovements(existing = [], entries = [], gymId = DEFAULT_GYM_ID) {
  const today = toISODate();
  const hora = formatTimeNow();
  const built = entries.map((e, i) => ({
    id: `INV-${Date.now().toString().slice(-5)}-${i}-${Math.floor(Math.random() * 90 + 10)}`,
    gym_id: e.gym_id || gymId,
    fecha: today,
    hora,
    ...e,
  }));
  return [...built, ...(existing || [])].slice(0, 200);
}

export function computeCashSummary(transactions = [], expenses = []) {
  let membershipsMXN = 0;
  let counterMXN = 0;
  let efectivoMembershipsMXN = 0;
  let efectivoCounterMXN = 0;
  const byMethod = { Efectivo: 0, Transferencia: 0, Tarjeta: 0 };

  transactions.forEach((t) => {
    if (t.anulada) return;
    const amt = Number(t.montoMXN) || 0;
    const metodo = t.metodo || 'Efectivo';
    if (t.origen === 'Mostrador') {
      counterMXN += amt;
      if (metodo === 'Efectivo') efectivoCounterMXN += amt;
    } else {
      membershipsMXN += amt;
      if (metodo === 'Efectivo') efectivoMembershipsMXN += amt;
    }
    if (byMethod[metodo] !== undefined) {
      byMethod[metodo] += amt;
    }
  });

  const totalExpenses = roundMoney(
    expenses.reduce((sum, e) => sum + (Number(e.montoMXN) || 0), 0)
  );
  const efectivoExpensesMXN = roundMoney(
    expenses
      .filter((e) => (e.metodo || 'Efectivo') === 'Efectivo')
      .reduce((sum, e) => sum + (Number(e.montoMXN) || 0), 0)
  );
  const roundedMembershipsMXN = roundMoney(membershipsMXN);
  const roundedCounterMXN = roundMoney(counterMXN);
  const roundedEfectivoMembershipsMXN = roundMoney(efectivoMembershipsMXN);
  const roundedEfectivoCounterMXN = roundMoney(efectivoCounterMXN);
  const roundedByMethod = {
    Efectivo: roundMoney(byMethod.Efectivo),
    Transferencia: roundMoney(byMethod.Transferencia),
    Tarjeta: roundMoney(byMethod.Tarjeta),
  };
  const grossTotal = roundMoney(roundedMembershipsMXN + roundedCounterMXN);
  const netTotal = roundMoney(grossTotal - totalExpenses);

  return {
    membershipsMXN: roundedMembershipsMXN,
    counterMXN: roundedCounterMXN,
    efectivoMembershipsMXN: roundedEfectivoMembershipsMXN,
    efectivoCounterMXN: roundedEfectivoCounterMXN,
    totalExpenses,
    efectivoExpensesMXN,
    grossTotal,
    netTotal,
    byMethod: roundedByMethod,
  };
}

export function updateGymConfig(state, patch) {
  assertAdmin(state, 'cambiar precios o configuración');
  const nextPlans = patch.membershipPlans
    ? normalizeMembershipPlans(patch.membershipPlans, patch.preciosPlanes)
    : patch.preciosPlanes
    ? normalizeMembershipPlans(state.gymConfig?.membershipPlans, patch.preciosPlanes)
    : normalizeMembershipPlans(state.gymConfig?.membershipPlans, state.gymConfig?.preciosPlanes);

  const nextPrices = {
    ...buildPricesMapFromPlans(nextPlans),
    ...(patch.preciosPlanes || {}),
  };

  const nextSchedules = patch.schedules
    ? normalizeGymSchedules(patch.schedules, patch.diasApertura, patch.horarioOperacion)
    : patch.diasApertura || patch.horarioOperacion
    ? normalizeGymSchedules(state.gymConfig?.schedules, patch.diasApertura, patch.horarioOperacion)
    : normalizeGymSchedules(state.gymConfig?.schedules, state.gymConfig?.diasApertura, state.gymConfig?.horarioOperacion);

  const firstOpenDay = nextSchedules.find((d) => d.is_open) || nextSchedules[0];
  const nextDiasApertura = patch.diasApertura
    ? normalizeOpeningDays({
        ...schedulesToDiasApertura(nextSchedules),
        ...patch.diasApertura,
      })
    : schedulesToDiasApertura(nextSchedules);

  const nextHorario = patch.horarioOperacion
    ? {
        apertura: /^\d{2}:\d{2}$/.test(patch.horarioOperacion.apertura || '')
          ? patch.horarioOperacion.apertura
          : firstOpenDay?.open_time || state.gymConfig?.horarioOperacion?.apertura || '06:00',
        cierre: /^\d{2}:\d{2}$/.test(patch.horarioOperacion.cierre || '')
          ? patch.horarioOperacion.cierre
          : firstOpenDay?.close_time || state.gymConfig?.horarioOperacion?.cierre || '22:00',
      }
    : {
        apertura: firstOpenDay?.open_time || state.gymConfig?.horarioOperacion?.apertura || '06:00',
        cierre: firstOpenDay?.close_time || state.gymConfig?.horarioOperacion?.cierre || '22:00',
      };

  const nextConfig = {
    ...state.gymConfig,
    ...patch,
    schedules: nextSchedules,
    membershipPlans: nextPlans,
    coloresPorZona: patch.coloresPorZona
      ? {
          ...(state.gymConfig?.coloresPorZona || {}),
          ...patch.coloresPorZona,
        }
      : state.gymConfig?.coloresPorZona,
    monitor2Config: patch.monitor2Config
      ? {
          ...(state.gymConfig?.monitor2Config || {}),
          ...patch.monitor2Config,
        }
      : state.gymConfig?.monitor2Config,
    usbReader: patch.usbReader
      ? {
          ...(state.gymConfig?.usbReader || {}),
          ...patch.usbReader,
        }
      : state.gymConfig?.usbReader,
    turnstileUsb: patch.turnstileUsb
      ? {
          ...(state.gymConfig?.turnstileUsb || {}),
          ...patch.turnstileUsb,
        }
      : state.gymConfig?.turnstileUsb,
    diasApertura: nextDiasApertura,
    horarioOperacion: nextHorario,
    plantillasManualesCoach: Array.isArray(patch.plantillasManualesCoach)
      ? patch.plantillasManualesCoach
      : state.gymConfig?.plantillasManualesCoach || [],
    coachPrincipal:
      typeof patch.coachPrincipal === 'string' && patch.coachPrincipal.trim()
        ? patch.coachPrincipal.trim()
        : state.gymConfig?.coachPrincipal || 'Coach Principal',
    frasesMotivacionales: Array.isArray(patch.frasesMotivacionales)
      ? normalizeMotivationalQuotes(patch.frasesMotivacionales)
      : state.gymConfig?.frasesMotivacionales || normalizeMotivationalQuotes(),
    recomendacionesObjetivo: patch.recomendacionesObjetivo
      ? {
          ...(state.gymConfig?.recomendacionesObjetivo || {}),
          ...patch.recomendacionesObjetivo,
        }
      : state.gymConfig?.recomendacionesObjetivo || {
          perder_grasa: '',
          ganar_musculo: '',
          mantenimiento: '',
        },
    hardwareConfig: patch.hardwareConfig
      ? {
          ...(state.gymConfig?.hardwareConfig || {}),
          ...patch.hardwareConfig,
          barcode: {
            ...(state.gymConfig?.hardwareConfig?.barcode || {}),
            ...(patch.hardwareConfig.barcode || {}),
          },
          printer: {
            ...(state.gymConfig?.hardwareConfig?.printer || {}),
            ...(patch.hardwareConfig.printer || {}),
          },
          accessHardware: {
            ...(state.gymConfig?.hardwareConfig?.accessHardware || {}),
            ...(patch.hardwareConfig.accessHardware || {}),
          },
        }
      : state.gymConfig?.hardwareConfig,
    preciosPlanes: nextPrices,
    nombreGym:
      typeof patch.nombreGym === 'string' && patch.nombreGym.trim()
        ? patch.nombreGym.trim()
        : state.gymConfig.nombreGym,
    eslogan:
      typeof patch.eslogan === 'string'
        ? patch.eslogan.trim()
        : state.gymConfig.eslogan ?? 'Gestión de Gimnasios',
    brandPrimary:
      typeof patch.brandPrimary === 'string' && patch.brandPrimary.trim()
        ? patch.brandPrimary.trim().toUpperCase()
        : state.gymConfig.brandPrimary || patch.coloresPorZona?.buttonBg || '#E10600',
    brandAccent:
      typeof patch.brandAccent === 'string' && patch.brandAccent.trim()
        ? patch.brandAccent.trim().toUpperCase()
        : state.gymConfig.brandAccent || patch.coloresPorZona?.accentColor || '#E10600',
    logoUrl:
      typeof patch.logoUrl === 'string'
        ? patch.logoUrl
        : state.gymConfig.logoUrl || '',
    logoMobileUrl:
      typeof patch.logoMobileUrl === 'string'
        ? patch.logoMobileUrl
        : state.gymConfig.logoMobileUrl || '',
    coloresPorZona: patch.coloresPorZona
      ? {
          ...(state.gymConfig?.coloresPorZona || {}),
          ...patch.coloresPorZona,
        }
      : state.gymConfig?.coloresPorZona,
    capacidadMaxima:
      patch.capacidadMaxima !== undefined
        ? Math.max(10, Number(patch.capacidadMaxima) || GYM_CAPACITY)
        : state.gymConfig.capacidadMaxima,
  };

  return {
    state: {
      ...state,
      gymConfig: nextConfig,
      auditTrail: appendAudit(state.auditTrail, {
        accion: 'CONFIG_GYM',
        detalle: `${nextConfig.nombreGym} · Salida ${nextConfig.modoSalida}`,
      }),
    },
    message: 'Configuración del gimnasio guardada.',
  };
}

export function registerMemberPayment(
  state,
  { memberId, feeType = 'Mensualidad', durationDays = null, startDate = null, amount, method = 'Efectivo' }
) {
  assertCashRegisterOpen(state);
  const member = state.members.find((m) => m.id === memberId);
  if (!member) {
    throw new Error('Socio no encontrado para registrar pago.');
  }

  const today = toISODate();
  const activePlans =
    (Array.isArray(state.membershipPlans) && state.membershipPlans.length > 0
      ? state.membershipPlans
      : state.gymConfig?.membershipPlans) || [];
  const matchedPlan = resolveMembershipPlan(feeType, activePlans);
  const resolvedFeeType = matchedPlan?.name || feeType || 'Mensualidad General';
  const configuredPrices = {
    ...(state.gymConfig?.preciosPlanes || MEMBERSHIP_RATES),
    ...buildPricesMapFromPlans(activePlans),
  };
  const basePrice = Number(
    matchedPlan?.price ?? configuredPrices[resolvedFeeType] ?? configuredPrices[feeType] ?? 0
  );
  const requestedAmount = Number(amount);
  const finalAmount = isManagerOrAdmin(state)
    ? Number.isFinite(requestedAmount) && requestedAmount >= 1
      ? Math.round(requestedAmount * 100) / 100
      : basePrice
    : basePrice;
  if (!Number.isFinite(finalAmount) || finalAmount < 1) {
    throw new Error(`Monto inválido para cobrar el plan "${resolvedFeeType}".`);
  }

  const resolvedDays = resolvePlanDurationDays(resolvedFeeType, activePlans);
  const finalDays =
    Number.isFinite(Number(durationDays)) && Number(durationDays) > 0
      ? Math.round(Number(durationDays))
      : matchedPlan?.duration_days || resolvedDays;

  const cleanStartDate = String(startDate || '').trim().slice(0, 10);
  const baseDate = /^\d{4}-\d{2}-\d{2}$/.test(cleanStartDate) ? cleanStartDate : today;
  const expiryStr = computeMembershipExpiryISO(baseDate, resolvedFeeType, finalDays, activePlans);
  const activeUser = getActiveUser(state);
  const turno = getActiveShiftName(state);
  const gymId = state.gymConfig?.gym_id || DEFAULT_GYM_ID;

  const trx = {
    id: `TRX-${Date.now().toString().slice(-5)}`,
    gym_id: gymId,
    fecha: today,
    hora: formatShortTimeNow(),
    origen: 'Membresía',
    concepto: `${resolvedFeeType} — ${member.nombre}`,
    metodo: method,
    montoMXN: finalAmount,
    turno,
    trabajadorId: activeUser.id,
    trabajadorNombre: activeUser.nombre,
    trabajadorRol: activeUser.rol,
  };

  const renewal = {
    id: `REN-${Date.now().toString().slice(-5)}`,
    gym_id: gymId,
    fecha: today,
    hora: formatShortTimeNow(),
    memberId: member.id,
    memberNombre: member.nombre,
    tipo: resolvedFeeType,
    metodo: method,
    montoMXN: finalAmount,
  };

  return {
    state: {
      ...state,
      members: state.members.map((m) =>
        m.id === memberId
          ? {
              ...m,
              plan: resolvedFeeType,
              tarifaHabitual: resolvedFeeType,
              montoHabitualMXN: finalAmount,
              fechaVencimiento: expiryStr,
              expiry_date: expiryStr,
              ultimoPagoFecha: today,
              renovacionesTotales: (m.renovacionesTotales || 0) + 1,
            }
          : m
      ),
      renewals: [renewal, ...(state.renewals || [])],
      transactions: [trx, ...state.transactions],
      auditTrail: appendAudit(state.auditTrail, {
        accion: 'COBRO_MEMBRESIA',
        detalle: `${member.nombre} · ${resolvedFeeType} ${formatMXN(finalAmount)} (${method})`,
      }),
    },
    message: `Cobro de ${formatMXN(finalAmount)} registrado para ${member.nombre}.`,
  };
}

export function saveMemberProfile(state, payload) {
  const cleanName = (payload.nombre || '').trim();
  if (!cleanName) {
    throw new Error('El nombre del socio es obligatorio.');
  }

  const today = toISODate();
  const nowIso = payload.updated_at || new Date().toISOString();
  const gymId = state.gymConfig?.gym_id || DEFAULT_GYM_ID;
  const targetPayloadId = payload.id ? String(payload.id).trim() : '';
  const exists = Boolean(
    payload.isNewMember !== true &&
      targetPayloadId &&
      state.members.some((m) => m && String(m.id) === targetPayloadId)
  );

  if (exists) {
    const activePlans =
      (Array.isArray(state.membershipPlans) && state.membershipPlans.length > 0
        ? state.membershipPlans
        : state.gymConfig?.membershipPlans) || [];
    const configuredPrices = {
      ...(state.gymConfig?.preciosPlanes || MEMBERSHIP_RATES),
      ...buildPricesMapFromPlans(activePlans),
    };
    const rawIncomingPin = payload.pinPortal !== undefined ? payload.pinPortal : payload.pin;
    const cleanIncomingPin =
      typeof rawIncomingPin === 'string' && /^\d{4}$/.test(rawIncomingPin.replace(/\D/g, '').trim())
        ? rawIncomingPin.replace(/\D/g, '').trim()
        : null;
    if (rawIncomingPin !== undefined && !cleanIncomingPin) {
      throw new Error('El PIN del portal debe tener exactamente 4 dígitos numéricos.');
    }

    let nextPhoneValue;
    if (payload.telefono !== undefined) {
      const cleanPhone = normalizarTelefono(payload.telefono);
      if (cleanPhone && cleanPhone.length < 10) {
        throw new Error('El teléfono debe contener al menos 10 dígitos válidos.');
      }
      if (cleanPhone) {
        const dupPhone = state.members.find(
          (m) =>
            m &&
            String(m.id) !== targetPayloadId &&
            normalizarTelefono(m.telefono) === cleanPhone &&
            filterCollectionByGymId([m], gymId).length > 0
        );
        if (dupPhone) {
          throw new Error(
            `El teléfono ${cleanPhone} ya pertenece al socio ${dupPhone.nombre} en este gimnasio.`
          );
        }
      }
      nextPhoneValue = cleanPhone || '';
    }

    let updatedMemberRecord = null;
    const seenUpdatedIds = new Set();
    const nextMembers = [];
    for (const m of state.members) {
      if (!m?.id) continue;
      const mId = String(m.id);
      if (seenUpdatedIds.has(mId)) continue;
      seenUpdatedIds.add(mId);
      if (mId !== targetPayloadId) {
        nextMembers.push(m);
        continue;
      }
      updatedMemberRecord = {
        ...m,
        nombre: cleanName,
        name: cleanName,
        telefono: nextPhoneValue !== undefined ? nextPhoneValue : m.telefono,
        phone: nextPhoneValue !== undefined ? nextPhoneValue : (m.phone ?? m.telefono),
        updated_at: nowIso,
        fotoUrl: payload.fotoUrl !== undefined ? payload.fotoUrl : m.fotoUrl,
        ...(cleanIncomingPin ? { pinPortal: cleanIncomingPin, pin: cleanIncomingPin } : {}),
        tarifaHabitual: payload.tarifaHabitual || m.tarifaHabitual,
        plan: payload.tarifaHabitual || payload.plan || m.plan || m.tarifaHabitual,
        montoHabitualMXN:
          payload.tarifaHabitual && configuredPrices[payload.tarifaHabitual]
            ? configuredPrices[payload.tarifaHabitual]
            : m.montoHabitualMXN,
        objetivo: payload.objetivo || m.objetivo,
        ...(payload.discipline !== undefined ? { discipline: payload.discipline } : {}),
        ...(payload.sub_goal !== undefined ? { sub_goal: payload.sub_goal } : {}),
        ...(payload.assignedTemplateId !== undefined
          ? {
              routine: {
                ...(m.routine && typeof m.routine === 'object' ? m.routine : {}),
                assignedTemplateId: payload.assignedTemplateId
                  ? String(payload.assignedTemplateId).trim()
                  : null,
              },
            }
          : {}),
        ...(payload.injury_zone !== undefined ? { injury_zone: payload.injury_zone || 'none' } : {}),
        ...(payload.injury_severity !== undefined
          ? { injury_severity: payload.injury_severity || 'none' }
          : {}),
        notasRecomendacion:
          typeof payload.notasRecomendacion === 'string'
            ? payload.notasRecomendacion.trim().slice(0, 300)
            : m.notasRecomendacion || '',
        sexo:
          payload.sexo === 'mujer' || payload.sexo === 'hombre'
            ? payload.sexo
            : m.sexo || 'hombre',
        gender:
          payload.gender === 'mujer' || payload.gender === 'hombre'
            ? payload.gender
            : payload.sexo === 'mujer' || payload.sexo === 'hombre'
            ? payload.sexo
            : m.gender || m.sexo || 'hombre',
        birth_date: (() => {
          const raw =
            payload.birth_date !== undefined
              ? payload.birth_date
              : payload.fechaNacimiento !== undefined
              ? payload.fechaNacimiento
              : m.birth_date ?? m.fechaNacimiento ?? null;
          const clean = String(raw || '').trim().slice(0, 10);
          return /^\d{4}-\d{2}-\d{2}$/.test(clean) ? clean : null;
        })(),
        fechaNacimiento: (() => {
          const raw =
            payload.fechaNacimiento !== undefined
              ? payload.fechaNacimiento
              : payload.birth_date !== undefined
              ? payload.birth_date
              : m.fechaNacimiento ?? m.birth_date ?? null;
          const clean = String(raw || '').trim().slice(0, 10);
          return /^\d{4}-\d{2}-\d{2}$/.test(clean) ? clean : null;
        })(),
        rutinaSemanal:
          payload.rutinaSemanal === null
            ? undefined
            : payload.rutinaSemanal !== undefined
            ? payload.rutinaSemanal
            : m.rutinaSemanal,
        rutinaManual:
          payload.rutinaManual === null
            ? undefined
            : payload.rutinaManual !== undefined
            ? payload.rutinaManual
            : m.rutinaManual,
        coachAsignado:
          typeof payload.coachAsignado === 'string' && payload.coachAsignado.trim()
            ? payload.coachAsignado.trim()
            : m.coachAsignado,
        historialRutinas: payload.objetivo
          ? appendRoutineHistoryEntry(m, payload.objetivo)
          : m.historialRutinas,
        nivel: payload.nivel || m.nivel,
        ...(payload.experience_level !== undefined
          ? { experience_level: payload.experience_level }
          : {}),
        diasPorSemana:
          payload.diasPorSemana !== undefined
            ? Math.min(7, Math.max(1, Number(payload.diasPorSemana) || 5))
            : m.diasPorSemana || 5,
        estaturaCm:
          payload.estaturaCm !== undefined && payload.estaturaCm !== '' && payload.estaturaCm !== null
            ? Math.min(250, Math.max(100, Math.round(Number(payload.estaturaCm))))
            : payload.estaturaCm === '' || payload.estaturaCm === null
            ? null
            : m.estaturaCm ?? null,
        huellaId: (() => {
          const tpl =
            payload.huellaTemplate !== undefined
              ? String(payload.huellaTemplate || '').trim()
              : String(m.huellaTemplate || m.fingerprint_template || '').trim();
          const rawFp =
            payload.huellaId !== undefined
              ? String(payload.huellaId || '').trim()
              : String(m.fingerprint_id || m.huellaId || '').trim();
          return rawFp && rawFp.toUpperCase() !== 'ACTIVA' ? rawFp : tpl ? m.id : '';
        })(),
        fingerprint_id: (() => {
          const tpl =
            payload.huellaTemplate !== undefined
              ? String(payload.huellaTemplate || '').trim()
              : String(m.huellaTemplate || m.fingerprint_template || '').trim();
          const rawFp =
            payload.huellaId !== undefined
              ? String(payload.huellaId || '').trim()
              : String(m.fingerprint_id || m.huellaId || '').trim();
          return rawFp && rawFp.toUpperCase() !== 'ACTIVA' ? rawFp : tpl ? m.id : '';
        })(),
        huellaTemplate:
          payload.huellaTemplate !== undefined ? payload.huellaTemplate : m.huellaTemplate,
        fingerprint_template:
          payload.huellaTemplate !== undefined
            ? payload.huellaTemplate
            : (m.fingerprint_template || m.huellaTemplate || ''),
        huellaTemplateAlt:
          payload.huellaTemplateAlt !== undefined
            ? payload.huellaTemplateAlt
            : m.huellaTemplateAlt || m.fingerprint_template_alt || '',
        fingerprint_template_alt:
          payload.fingerprint_template_alt !== undefined
            ? payload.fingerprint_template_alt
            : payload.huellaTemplateAlt !== undefined
            ? payload.huellaTemplateAlt
            : m.fingerprint_template_alt || m.huellaTemplateAlt || '',
        huellaFpHash:
          payload.huellaFpHash !== undefined ? payload.huellaFpHash : m.huellaFpHash,
        huellaFormat:
          payload.huellaFormat !== undefined ? payload.huellaFormat : m.huellaFormat,
        fechaVencimiento: (() => {
          const raw =
            payload.fechaVencimiento !== undefined
              ? String(payload.fechaVencimiento || '').trim()
              : payload.expiry_date !== undefined
              ? String(payload.expiry_date || '').trim()
              : String(m.fechaVencimiento || m.expiry_date || '').trim();
          return /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : '';
        })(),
        expiry_date: (() => {
          const raw =
            payload.expiry_date !== undefined
              ? String(payload.expiry_date || '').trim()
              : payload.fechaVencimiento !== undefined
              ? String(payload.fechaVencimiento || '').trim()
              : String(m.expiry_date || m.fechaVencimiento || '').trim();
          return /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : null;
        })(),
        status:
          payload.status === 'inactive' || payload.status === 'inactivo'
            ? 'inactive'
            : payload.status === 'active' || payload.status === 'activo'
            ? 'active'
            : m.status || 'active',
        estado:
          payload.status === 'inactive' || payload.status === 'inactivo'
            ? 'Inactivo'
            : payload.status === 'active' || payload.status === 'activo'
            ? 'Activo'
            : m.estado || 'Activo',
      };
      nextMembers.push(updatedMemberRecord);
    }

    return {
      state: {
        ...state,
        members: nextMembers,
        auditTrail: appendAudit(state.auditTrail, {
          accion: cleanIncomingPin ? 'ACTUALIZAR_PIN_SOCIO' : 'EDITAR_SOCIO',
          detalle: cleanIncomingPin
            ? `PIN / perfil actualizado para ${cleanName}`
            : `Perfil/objetivo actualizado: ${cleanName}`,
        }),
      },
      member: updatedMemberRecord,
      message: cleanIncomingPin
        ? `PIN del portal y datos de ${cleanName} actualizados.`
        : `Datos de ${cleanName} actualizados.`,
    };
  }

  const rawFeeType = payload.feeType || 'Mensualidad General';
  const activePlans =
    (Array.isArray(state.membershipPlans) && state.membershipPlans.length > 0
      ? state.membershipPlans
      : state.gymConfig?.membershipPlans) || [];
  const matchedPlan = resolveMembershipPlan(rawFeeType, activePlans);
  const feeType = matchedPlan?.name || rawFeeType;
  const configuredPrices = {
    ...(state.gymConfig?.preciosPlanes || MEMBERSHIP_RATES),
    ...buildPricesMapFromPlans(activePlans),
  };
  const basePrice = Number(
    matchedPlan?.price ?? configuredPrices[feeType] ?? configuredPrices[rawFeeType] ?? 0
  );
  const requestedAmount = Number(payload.amount);
  const finalAmount = isAdminUser(state)
    ? Number.isFinite(requestedAmount) && requestedAmount >= 1
      ? Math.round(requestedAmount * 100) / 100
      : basePrice
    : basePrice;
  const method = payload.method || 'Efectivo';
  const cobrarAhora = payload.cobrarAhora !== false;
  if (cobrarAhora && (!Number.isFinite(finalAmount) || finalAmount < 1)) {
    throw new Error(`Monto inválido para cobrar el plan "${feeType}".`);
  }
  const newId =
    payload.id && String(payload.id).trim()
      ? String(payload.id).trim()
      : `SOC-${Math.floor(111 + Math.random() * 888)}`;
  const rawHuella = typeof payload.huellaId === 'string' ? payload.huellaId.trim() : '';
  const cleanHuella =
    rawHuella && rawHuella.toUpperCase() !== 'ACTIVA'
      ? rawHuella
      : payload.huellaTemplate
      ? newId
      : '';

  const rawPhoneInput = (payload.telefono || '').trim();
  const cleanNewPhone = normalizarTelefono(rawPhoneInput);
  if (rawPhoneInput && cleanNewPhone.length < 10) {
    throw new Error('El teléfono debe contener al menos 10 dígitos válidos.');
  }
  if (cleanNewPhone) {
    const dupPhone = state.members.find(
      (m) => (m.gym_id || DEFAULT_GYM_ID) === gymId && normalizarTelefono(m.telefono) === cleanNewPhone
    );
    if (dupPhone) {
      throw new Error(
        `El teléfono ${cleanNewPhone} ya pertenece al socio ${dupPhone.nombre} en este gimnasio.`
      );
    }
  }

  const rawCustomExpiry = String(payload.fechaVencimiento || payload.expiry_date || '')
    .trim()
    .slice(0, 10);
  const customExpiryISO = /^\d{4}-\d{2}-\d{2}$/.test(rawCustomExpiry) ? rawCustomExpiry : '';

  const newMember = {
    id: newId,
    gym_id: gymId,
    updated_at: nowIso,
    huellaId: cleanHuella,
    fingerprint_id: cleanHuella,
    pinPortal: resolveMemberPortalPin({
      telefono: cleanNewPhone || rawPhoneInput,
      pinPortal: payload.pinPortal ?? payload.pin,
    }),
    huellaTemplate:
      typeof payload.huellaTemplate === 'string' ? payload.huellaTemplate : '',
    fingerprint_template:
      typeof payload.huellaTemplate === 'string' ? payload.huellaTemplate : '',
    huellaFpHash:
      typeof payload.huellaFpHash === 'string' ? payload.huellaFpHash : '',
    huellaFormat:
      typeof payload.huellaFormat === 'string' ? payload.huellaFormat : '',
    huellaRegistradaAt: cleanHuella ? new Date().toISOString() : null,
    huellaPuertoUsb:
      cleanHuella && payload.huellaPuertoUsb
        ? payload.huellaPuertoUsb
        : cleanHuella
        ? state.gymConfig?.usbReader?.puerto || 'AUTO'
        : null,
    nombre: cleanName,
    telefono: cleanNewPhone || rawPhoneInput,
    fotoUrl: payload.fotoUrl || '',
    tarifaHabitual: feeType,
    plan: feeType,
    montoHabitualMXN: finalAmount,
    fechaInicioGym:
      /^\d{4}-\d{2}-\d{2}$/.test(String(payload.fechaInicioGym || payload.startDate || '').trim())
        ? String(payload.fechaInicioGym || payload.startDate).trim().slice(0, 10)
        : today,
    fechaVencimiento: (() => {
      const startISO = /^\d{4}-\d{2}-\d{2}$/.test(
        String(payload.fechaInicioGym || payload.startDate || '').trim()
      )
        ? String(payload.fechaInicioGym || payload.startDate).trim().slice(0, 10)
        : today;
      const calcExpiry = computeMembershipExpiryISO(
        startISO,
        feeType,
        payload.durationDays || null,
        state.gymConfig?.membershipPlans
      );
      return cobrarAhora ? calcExpiry : customExpiryISO || calcExpiry;
    })(),
    ...(customExpiryISO && !cobrarAhora
      ? { expiry_date: customExpiryISO }
      : {}),
    ultimoPagoFecha: cobrarAhora ? today : null,
    renovacionesTotales: cobrarAhora ? 1 : 0,
    ultimaVisita: 'Recién registrado',
    enPiso: false,
    objetivo: payload.objetivo || 'Ganar masa muscular',
    ...(payload.discipline !== undefined ? { discipline: payload.discipline } : {}),
    ...(payload.sub_goal !== undefined ? { sub_goal: payload.sub_goal } : {}),
    ...(payload.assignedTemplateId
      ? { routine: { assignedTemplateId: String(payload.assignedTemplateId).trim() } }
      : {}),
    ...(payload.injury_zone !== undefined ? { injury_zone: payload.injury_zone || 'none' } : {}),
    ...(payload.injury_severity !== undefined
      ? { injury_severity: payload.injury_severity || 'none' }
      : {}),
    sexo: payload.sexo === 'mujer' ? 'mujer' : 'hombre',
    gender: payload.sexo === 'mujer' ? 'mujer' : 'hombre',
    birth_date: (() => {
      const clean = String(payload.birth_date || payload.fechaNacimiento || '').trim().slice(0, 10);
      return /^\d{4}-\d{2}-\d{2}$/.test(clean) ? clean : null;
    })(),
    fechaNacimiento: (() => {
      const clean = String(payload.fechaNacimiento || payload.birth_date || '').trim().slice(0, 10);
      return /^\d{4}-\d{2}-\d{2}$/.test(clean) ? clean : null;
    })(),
    historialRutinas: [
      {
        mesNumero: 1,
        fecha: today,
        objetivo: payload.objetivo || 'Ganar masa muscular',
      },
    ],
    nivel: payload.nivel || 'Intermedio',
    ...(payload.experience_level !== undefined
      ? { experience_level: payload.experience_level }
      : {}),
    estaturaCm:
      payload.estaturaCm !== undefined && payload.estaturaCm !== '' && payload.estaturaCm !== null
        ? Math.min(250, Math.max(100, Math.round(Number(payload.estaturaCm))))
        : null,
    notasRecomendacion:
      typeof payload.notasRecomendacion === 'string'
        ? payload.notasRecomendacion.trim().slice(0, 300)
        : '',
    pesoHistorial: Array.isArray(payload.pesoHistorial) ? payload.pesoHistorial : [],
  };

  const activeUser = getActiveUser(state);
  const turno = getActiveShiftName(state);

  const nextTransactions = cobrarAhora
    ? [
        {
          id: `TRX-${Date.now().toString().slice(-5)}`,
          gym_id: gymId,
          fecha: today,
          hora: formatShortTimeNow(),
          origen: 'Membresía',
          concepto: `Alta ${feeType} — ${cleanName}`,
          metodo: method,
          montoMXN: finalAmount,
          turno,
          trabajadorId: activeUser.id,
          trabajadorNombre: activeUser.nombre,
          trabajadorRol: activeUser.rol,
        },
        ...state.transactions,
      ]
    : state.transactions;

  const nextRenewals = cobrarAhora
    ? [
        {
          id: `REN-${Date.now().toString().slice(-5)}`,
          gym_id: gymId,
          fecha: today,
          hora: formatShortTimeNow(),
          memberId: newId,
          memberNombre: cleanName,
          tipo: feeType,
          metodo: method,
          montoMXN: finalAmount,
        },
        ...(state.renewals || []),
      ]
    : state.renewals || [];

  return {
    state: {
      ...state,
      members: [
        newMember,
        ...state.members.filter((m) => m && String(m.id) !== String(newId)),
      ],
      renewals: nextRenewals,
      transactions: nextTransactions,
      auditTrail: appendAudit(state.auditTrail, {
        accion: 'ALTA_SOCIO',
        detalle: `${cleanName} (${newId})${cobrarAhora ? ` · ${formatMXN(finalAmount)}` : ' · sin pago inicial'}`,
      }),
    },
    member: newMember,
    message: cobrarAhora
      ? `Socio ${cleanName} registrado y cobrado (${formatMXN(finalAmount)}).`
      : `Socio ${cleanName} registrado.`,
  };
}

export function registerShiftExpense(
  state,
  { id = '', concepto, montoMXN, metodo = 'Efectivo', category = 'otros', payment_method = '' }
) {
  assertCashRegisterOpen(state);
  const clean = (concepto || '').trim();
  const amount = Math.round((Number(montoMXN) || 0) * 100) / 100;
  if (!clean) {
    throw new Error('Describe el concepto del gasto.');
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Ingresa un monto válido mayor a $0 MXN.');
  }

  const activeUser = getActiveUser(state);
  const turno = getActiveShiftName(state);
  const gymId = state.gymConfig?.gym_id || DEFAULT_GYM_ID;
  const normalizedPm =
    payment_method ||
    (String(metodo || '').toLowerCase().includes('transf') ? 'transferencia' : 'efectivo_caja');
  const displayMetodo = normalizedPm === 'transferencia' ? 'Transferencia' : 'Efectivo';

  const expense = {
    id: ensureValidUuid(id),
    gym_id: gymId,
    fecha: toISODate(),
    hora: formatShortTimeNow(),
    concepto: clean,
    category,
    metodo: displayMetodo,
    payment_method: normalizedPm,
    montoMXN: amount,
    turno,
    trabajadorId: activeUser.id,
    trabajadorNombre: activeUser.nombre,
    trabajadorRol: activeUser.rol,
  };

  return {
    state: {
      ...state,
      expenses: [expense, ...(state.expenses || [])],
      auditTrail: appendAudit(state.auditTrail, {
        accion: 'GASTO_CAJA',
        detalle: `${clean} · -${formatMXN(amount)} (${displayMetodo})`,
      }),
    },
    expense,
    message: `Gasto registrado: -${formatMXN(amount)}.`,
  };
}

export function registerCajaPurchaseOrExpense(
  state,
  {
    productId = '',
    concepto = '',
    cantidad = 1,
    costoUnitarioMXN = 0,
    montoMXN = 0,
    metodo = 'Efectivo',
  }
) {
  assertCashRegisterOpen(state);
  const activeUser = getActiveUser(state);
  const actorLabel = `${activeUser.nombre} (${activeUser.rol})`;
  const turno = getActiveShiftName(state);
  const nowDate = toISODate();
  const nowHour = formatShortTimeNow();

  const cleanProductId = String(productId || '').trim();
  if (cleanProductId) {
    const targetProduct = (state.products || []).find((p) => p.id === cleanProductId);
    if (!targetProduct) {
      throw new Error('El producto seleccionado no existe en el catálogo.');
    }
    const qty = Math.max(1, Math.round(Number(cantidad) || 0));
    const unitCost = Math.max(0, Number(costoUnitarioMXN) || 0);
    const totalOutflow =
      Math.round((Number(montoMXN) > 0 ? Number(montoMXN) : qty * unitCost) * 100) / 100;
    if (totalOutflow <= 0) {
      throw new Error('Ingresa un costo o monto total válido mayor a $0.');
    }

    const prevStock = Number(targetProduct.stock) || 0;
    const nextStock = prevStock + qty;
    const expenseLabel =
      (concepto && String(concepto).trim()) ||
      `Compra / Surtido: ${targetProduct.nombre} (+${qty})`;

    const gymId = state.gymConfig?.gym_id || DEFAULT_GYM_ID;
    const expenseEntry = {
      id: `CMP-${Date.now().toString().slice(-5)}`,
      gym_id: gymId,
      fecha: nowDate,
      hora: nowHour,
      tipo: 'compra',
      concepto: expenseLabel,
      productId: targetProduct.id,
      productoNombre: targetProduct.nombre,
      cantidad: qty,
      costoUnitarioMXN: unitCost > 0 ? unitCost : Math.round((totalOutflow / qty) * 100) / 100,
      metodo,
      montoMXN: totalOutflow,
      turno,
      trabajadorId: activeUser.id,
      trabajadorNombre: activeUser.nombre,
      trabajadorRol: activeUser.rol,
    };

    const invEntry = {
      gym_id: gymId,
      tipo: 'Entrada por compra',
      productId: targetProduct.id,
      productoNombre: targetProduct.nombre,
      cantidad: qty,
      stockAnterior: prevStock,
      stockNuevo: nextStock,
      usuario: actorLabel,
      referenciaId: expenseEntry.id,
      detalle: `${expenseLabel} · -${formatMXN(totalOutflow)} (${metodo})`,
    };

    return {
      state: {
        ...state,
        products: state.products.map((p) =>
          p.id === targetProduct.id
            ? {
                ...p,
                stock: nextStock,
                ...(unitCost > 0 ? { costoMXN: unitCost } : {}),
              }
            : p
        ),
        expenses: [expenseEntry, ...(state.expenses || [])],
        inventoryMovements: appendInventoryMovements(state.inventoryMovements, [invEntry], gymId),
        auditTrail: appendAudit(state.auditTrail, {
          actor: activeUser.nombre,
          accion: 'COMPRA_SURTIDO',
          detalle: `${expenseLabel} · -${formatMXN(totalOutflow)} (${metodo})`,
        }),
      },
      message: `Compra registrada: +${qty} ${targetProduct.nombre} · -${formatMXN(totalOutflow)}.`,
    };
  }

  return registerShiftExpense(state, {
    concepto,
    montoMXN,
    metodo,
  });
}

export function closeShiftCut(state, options = {}) {
  assertCashRegisterOpen(state);
  const {
    closedWithoutCount = false,
    cashCounted = null,
    waterCounted = null,
    initialFloatOverride = null,
    nextShiftFloat = null,
  } = options || {};
  const hasCountsDeclared =
    cashCounted !== null &&
    cashCounted !== undefined &&
    cashCounted !== '' &&
    waterCounted !== null &&
    waterCounted !== undefined &&
    waterCounted !== '';
  const skipCountAsAdmin = Boolean(closedWithoutCount);

  if (skipCountAsAdmin && !isAdminUser(state)) {
    throw new Error('Permiso denegado: solo Admin puede cerrar turno sin conteo final.');
  }
  if (!hasCountsDeclared && !skipCountAsAdmin && options && Object.keys(options).length > 0) {
    throw new Error(
      'Debes declarar el conteo final (efectivo contado y aguas restantes) antes de cerrar el turno.'
    );
  }

  const summary = computeCashSummary(state.transactions, state.expenses);
  const dateStr = toISODate();
  const timeStr = formatShortTimeNow();
  const activeUser = getActiveUser(state);
  const turno = getActiveShiftName(state);
  const gymId = state.gymConfig?.gym_id || DEFAULT_GYM_ID;
  const fondoInicialMXN =
    initialFloatOverride !== null &&
    initialFloatOverride !== undefined &&
    initialFloatOverride !== ''
      ? Math.max(0, Number(initialFloatOverride) || 0)
      : Math.max(0, Number(state.cashShiftSession?.fondoInicialMXN) || 0);
  const efectivoIngresosMXN = summary.byMethod?.Efectivo || 0;
  const efectivoEgresosMXN = summary.efectivoExpensesMXN || 0;
  const efectivoEsperadoMXN = Math.max(
    0,
    fondoInicialMXN + efectivoIngresosMXN - efectivoEgresosMXN
  );
  const efectivoContadoVal =
    cashCounted !== null && cashCounted !== undefined && cashCounted !== ''
      ? Math.max(0, Number(cashCounted) || 0)
      : null;
  const diferenciaEfectivoMXN =
    efectivoContadoVal === null ? null : efectivoContadoVal - efectivoEsperadoMXN;
  const fondoSiguienteTurnoMXN =
    nextShiftFloat !== null && nextShiftFloat !== undefined && nextShiftFloat !== ''
      ? Math.max(0, Number(nextShiftFloat) || 0)
      : fondoInicialMXN;
  const efectivoBaseRetiro =
    efectivoContadoVal !== null ? efectivoContadoVal : efectivoEsperadoMXN;
  const efectivoRetirarMXN = Math.max(0, efectivoBaseRetiro - fondoSiguienteTurnoMXN);

  const activeTrx = (state.transactions || []).filter((t) => !t.anulada);
  const voidedTrx = (state.transactions || []).filter((t) => Boolean(t?.anulada));
  const ventasAnuladasCount = voidedTrx.length;
  const ventasAnuladasMXN =
    Math.round(voidedTrx.reduce((sum, t) => sum + (Number(t?.montoMXN) || 0), 0) * 100) / 100;
  const detalles = [
    ...activeTrx.map((t) => ({
      id: t.id,
      gym_id: t.gym_id || gymId,
      hora: t.hora || timeStr,
      origen: t.origen || 'Membresía',
      concepto: t.concepto,
      metodo: t.metodo || 'Efectivo',
      montoMXN: t.montoMXN,
      turno: t.turno || turno,
      trabajadorNombre: t.trabajadorNombre || activeUser.nombre,
      trabajadorRol: t.trabajadorRol || activeUser.rol,
      tipo: 'ingreso',
    })),
    ...(state.expenses || []).map((e) => ({
      id: e.id,
      gym_id: e.gym_id || gymId,
      hora: e.hora || timeStr,
      origen: 'Gasto',
      concepto: e.concepto,
      metodo: e.metodo || 'Efectivo',
      montoMXN: e.montoMXN,
      turno: e.turno || turno,
      trabajadorNombre: e.trabajadorNombre || activeUser.nombre,
      trabajadorRol: e.trabajadorRol || activeUser.rol,
      tipo: 'gasto',
    })),
  ];

  const isClosedWithoutCount = skipCountAsAdmin && !hasCountsDeclared;
  const cutNote = isClosedWithoutCount ? 'Cierre realizado por Admin sin conteo final' : '';

  const cut = {
    id: `COR-${Date.now().toString().slice(-4)}`,
    cloudShiftId: state.cashShiftSession?.cloudShiftId || null,
    gym_id: gymId,
    fechaISO: dateStr,
    fecha: `${dateStr} · Cierre ${timeStr} · ${turno}`,
    horaCierre: timeStr,
    turno,
    fondoInicialMXN,
    trabajadorId: activeUser.id,
    trabajadorNombre: activeUser.nombre,
    trabajadorRol: activeUser.rol,
    membresiasMXN: summary.membershipsMXN,
    mostradorMXN: summary.counterMXN,
    gastosMXN: summary.totalExpenses,
    netoMXN: summary.netTotal,
    porMetodo: summary.byMethod,
    movimientos: detalles.length,
    detalles,
    efectivoMembresiasMXN: summary.efectivoMembershipsMXN,
    efectivoMostradorMXN: summary.efectivoCounterMXN,
    efectivoIngresosMXN,
    efectivoEgresosMXN,
    efectivoEsperadoMXN,
    efectivoContadoMXN: efectivoContadoVal,
    diferenciaEfectivoMXN,
    fondoSiguienteTurnoMXN,
    efectivoRetirarMXN,
    aguasFisicasCierre:
      waterCounted !== null && waterCounted !== undefined && waterCounted !== ''
        ? Math.max(0, Number(waterCounted) || 0)
        : null,
    ventasAnuladasCount,
    ventasAnuladasMXN,
    cierreSinConteoFinal: isClosedWithoutCount,
    ...(cutNote ? { notaAjuste: cutNote } : {}),
  };

  const nowIso = new Date().toISOString();
  const nextMembers = (state.members || []).map((m) => {
    const memberGym = m?.gym_id || DEFAULT_GYM_ID;
    const belongs = memberGym === gymId || (gymId === DEFAULT_GYM_ID && memberGym === 'default');
    if (!belongs) return m;
    const prevRoutine = m.routine && typeof m.routine === 'object' ? m.routine : null;
    const prevCompleted =
      prevRoutine?.completedDays && typeof prevRoutine.completedDays === 'object'
        ? { ...prevRoutine.completedDays }
        : {};
    if (!prevCompleted[dateStr] && (m.enPiso || prevRoutine?.activeSessionDate === dateStr)) {
      prevCompleted[dateStr] = { status: 'closed_at_shift_cut', completedAt: nowIso };
    }
    return {
      ...m,
      enPiso: false,
      ...(prevRoutine
        ? {
            routine: {
              ...prevRoutine,
              activeSessionDate: null,
              completedDays: prevCompleted,
            },
          }
        : {}),
    };
  });

  return {
    state: {
      ...state,
      members: nextMembers,
      gymConfig: {
        ...(state.gymConfig || {}),
        enGymAhora: 0,
      },
      shiftHistory: [cut, ...state.shiftHistory],
      transactions: [],
      expenses: [],
      cashShiftSession: {
        ...(state.cashShiftSession || {}),
        isOpen: false,
        turno,
        closedAt: nowIso,
        closedHora24: timeStr,
      },
      auditTrail: appendAudit(state.auditTrail, {
        actor: activeUser.nombre,
        accion: isClosedWithoutCount ? 'CIERRE_ADMIN_SIN_CONTEO' : 'CIERRE_CORTE',
        detalle: isClosedWithoutCount
          ? `Cierre realizado por Admin sin conteo final (${cut.id} · Neto ${formatMXN(summary.netTotal)})`
          : `Corte ${cut.id} (${turno}) cerrado · Neto ${formatMXN(summary.netTotal)} · Aforo y rutinas cerradas en 0`,
      }),
    },
    message: isClosedWithoutCount
      ? 'Cierre realizado por Admin sin conteo final · Aforo reiniciado a 0'
      : `Corte (${turno}) cerrado por ${formatMXN(summary.netTotal)}. Aforo en 0 y rutinas cerradas.`,
  };
}

export function openCashRegisterShift(
  state,
  { turno = detectShiftFromDate(), fondoInicialMXN = 500, cloudShiftId = null } = {}
) {
  const cleanShift = normalizeShiftLabel(turno) || detectShiftFromDate();
  const fondo = Math.max(0, Math.round(Number(fondoInicialMXN) || 0));
  const activeUser = getActiveUser(state);
  const nowIso = new Date().toISOString();
  const todayStr = toISODate();
  const hora24 = formatShortTimeNow();
  const resolvedShiftId = cloudShiftId || ensureValidUuid();

  return {
    state: {
      ...state,
      currentShift: cleanShift,
      cashShiftSession: {
        isOpen: true,
        cloudShiftId: resolvedShiftId,
        turno: cleanShift,
        fondoInicialMXN: fondo,
        trabajadorId: activeUser.id,
        trabajadorNombre: activeUser.nombre,
        openedAt: nowIso,
        openedDateISO: todayStr,
        openedHora24: hora24,
        closedAt: null,
      },
      auditTrail: appendAudit(state.auditTrail, {
        actor: activeUser.nombre,
        accion: 'APERTURA_CAJA',
        detalle: `Turno ${cleanShift} abierto a las ${hora24} · Fondo inicial ${formatMXN(fondo)}`,
      }),
    },
    message: `Caja abierta (${cleanShift}) a las ${hora24} · Fondo ${formatMXN(fondo)}.`,
  };
}

export function completePosSale(state, { items, method = 'Efectivo', txId = null }) {
  assertCashRegisterOpen(state);
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('El ticket está vacío.');
  }

  const productMap = new Map(state.products.map((p) => [p.id, p]));
  const today = toISODate();
  const timeNow = formatShortTimeNow();
  const activeUser = getActiveUser(state);
  const actorLabel = `${activeUser.nombre} (${activeUser.rol})`;
  const turno = getActiveShiftName(state);
  const gymId = state.gymConfig?.gym_id || DEFAULT_GYM_ID;
  const activePlans =
    (Array.isArray(state.membershipPlans) && state.membershipPlans.length > 0
      ? state.membershipPlans
      : state.gymConfig?.membershipPlans) || [];
  const configuredPrices = {
    ...(state.gymConfig?.preciosPlanes || {}),
    ...buildPricesMapFromPlans(activePlans),
  };
  const canAdjustAmount = isManagerOrAdmin(state);

  let catalogTotalMXN = 0;
  const qtyMap = new Map();
  const normalizedCatalogItems = [];
  const processedMembershipItems = [];

  for (const item of items) {
    if (item?.type === 'membership' || item?.isMembership) {
      const rawPlanName = item.planName || item.planId || 'Mensualidad General';
      const matchedPlan = resolveMembershipPlan(rawPlanName, activePlans);
      const planName = matchedPlan?.name || rawPlanName;
      const basePrice = Number(
        matchedPlan?.price ?? configuredPrices[planName] ?? configuredPrices[rawPlanName] ?? 0
      );
      const requestedUnit = Number(item.amount ?? item.precioMXN);
      const unitAmt = canAdjustAmount
        ? Number.isFinite(requestedUnit) && requestedUnit >= 1
          ? Math.round(requestedUnit * 100) / 100
          : basePrice
        : basePrice;
      if (!Number.isFinite(unitAmt) || unitAmt < 1) {
        throw new Error(`Monto inválido para el plan "${planName}".`);
      }
      const qty = 1;
      const lineAmount = Math.round(unitAmt * qty * 100) / 100;
      const durationDays =
        Number(item.durationDays) > 0
          ? Math.round(Number(item.durationDays))
          : Number(matchedPlan?.duration_days) || resolvePlanDurationDays(planName, activePlans);
      processedMembershipItems.push({
        memberId: item.memberId || item.memberData?.id || null,
        memberData: item.memberData || null,
        planName,
        durationDays,
        startDate: /^\d{4}-\d{2}-\d{2}$/.test(String(item.startDate || '').trim())
          ? String(item.startDate).trim().slice(0, 10)
          : '',
        amount: lineAmount,
        qty,
        nombre: item.nombre || `Membresía ${planName}`,
      });
      continue;
    }

    const product = productMap.get(item.productId);
    if (!product || product.stock < item.qty) {
      throw new Error(`Stock insuficiente para ${item.nombre || 'producto'}.`);
    }
    qtyMap.set(item.productId, item.qty);
    catalogTotalMXN += product.precioMXN * item.qty;
    normalizedCatalogItems.push({
      productId: product.id,
      nombre: product.nombre,
      qty: item.qty,
      stockAnterior: product.stock,
      stockNuevo: Math.max(0, product.stock - item.qty),
    });
  }

  const newTransactions = [];
  const newRenewals = [];
  let nextAuditTrail = state.auditTrail;
  let nextMembers = [...(state.members || [])];
  let membershipTotalMXN = 0;
  const stampBase = Date.now().toString().slice(-5);

  if (normalizedCatalogItems.length > 0) {
    const summaryText = normalizedCatalogItems.map((i) => `${i.qty}× ${i.nombre}`).join(', ');
    const resolvedPosTxId = txId ? String(txId) : `TRX-${stampBase}P`;
    const posTrx = {
      id: resolvedPosTxId,
      ...(txId ? { cloudId: resolvedPosTxId } : {}),
      gym_id: gymId,
      fecha: today,
      hora: timeNow,
      origen: 'Mostrador',
      concepto: summaryText,
      metodo: method,
      montoMXN: catalogTotalMXN,
      turno,
      trabajadorId: activeUser.id,
      trabajadorNombre: activeUser.nombre,
      trabajadorRol: activeUser.rol,
      anulada: false,
      items: normalizedCatalogItems.map(({ productId, nombre, qty }) => ({
        productId,
        nombre,
        qty,
      })),
    };
    newTransactions.push(posTrx);
    nextAuditTrail = appendAudit(nextAuditTrail, {
      actor: activeUser.nombre,
      accion: 'VENTA_MOSTRADOR',
      detalle: `${summaryText} · ${formatMXN(catalogTotalMXN)} (${method})`,
    });
  }

  processedMembershipItems.forEach((mItem, idx) => {
    let targetMember =
      (mItem.memberId && nextMembers.find((m) => m.id === mItem.memberId)) || null;
    if (!targetMember && mItem.memberData) {
      const candidateId = mItem.memberData.id || `SOC-${Math.floor(111 + Math.random() * 888)}`;
      targetMember = {
        ...mItem.memberData,
        id: candidateId,
        gym_id: mItem.memberData.gym_id || gymId,
      };
      nextMembers = [targetMember, ...nextMembers];
    }
    if (!targetMember) {
      throw new Error(`Socio no encontrado para aplicar mensualidad (${mItem.nombre}).`);
    }

    const baseDate =
      mItem.startDate && /^\d{4}-\d{2}-\d{2}$/.test(mItem.startDate)
        ? mItem.startDate
        : today;
    const expiryStr = computeMembershipExpiryISO(
      baseDate,
      mItem.planName,
      mItem.durationDays || null,
      state.gymConfig?.membershipPlans
    );
    membershipTotalMXN += mItem.amount;

    nextMembers = nextMembers.map((m) =>
      m.id === targetMember.id
        ? {
            ...m,
            plan: mItem.planName,
            tarifaHabitual: mItem.planName,
            montoHabitualMXN: mItem.amount,
            fechaInicioGym: m.fechaInicioGym || baseDate,
            fechaVencimiento: expiryStr,
            expiry_date: expiryStr,
            ultimoPagoFecha: today,
            renovacionesTotales: (m.renovacionesTotales || 0) + 1,
          }
        : m
    );

    newTransactions.push({
      id: `TRX-${stampBase}M${idx}`,
      gym_id: gymId,
      fecha: today,
      hora: timeNow,
      origen: 'Membresía',
      concepto: `${mItem.planName} — ${targetMember.nombre}`,
      metodo: method,
      montoMXN: mItem.amount,
      turno,
      trabajadorId: activeUser.id,
      trabajadorNombre: activeUser.nombre,
      trabajadorRol: activeUser.rol,
      anulada: false,
    });

    newRenewals.push({
      id: `REN-${stampBase}M${idx}`,
      gym_id: gymId,
      fecha: today,
      hora: timeNow,
      memberId: targetMember.id,
      memberNombre: targetMember.nombre,
      tipo: mItem.planName,
      metodo: method,
      montoMXN: mItem.amount,
    });

    nextAuditTrail = appendAudit(nextAuditTrail, {
      actor: activeUser.nombre,
      accion: 'COBRO_MEMBRESIA',
      detalle: `${targetMember.nombre} · ${mItem.planName} ${formatMXN(mItem.amount)} (${method})`,
    });
  });

  const grandTotal = catalogTotalMXN + membershipTotalMXN;
  const invEntries = normalizedCatalogItems.map((it) => ({
    gym_id: gymId,
    tipo: 'Salida por venta',
    productId: it.productId,
    productoNombre: it.nombre,
    cantidad: -it.qty,
    stockAnterior: it.stockAnterior,
    stockNuevo: it.stockNuevo,
    usuario: actorLabel,
    referenciaId: newTransactions[0]?.id || `TRX-${stampBase}`,
    detalle: `Venta mostrador (${method})`,
  }));

  return {
    state: {
      ...state,
      members: nextMembers,
      products: state.products.map((p) =>
        qtyMap.has(p.id) ? { ...p, stock: Math.max(0, p.stock - qtyMap.get(p.id)) } : p
      ),
      renewals: [...newRenewals, ...(state.renewals || [])],
      transactions: [...newTransactions, ...state.transactions],
      inventoryMovements:
        invEntries.length > 0
          ? appendInventoryMovements(state.inventoryMovements, invEntries, gymId)
          : state.inventoryMovements || [],
      auditTrail: nextAuditTrail,
    },
    message: `Cobro confirmado: ${formatMXN(grandTotal)} (${method}).`,
  };
}

export function cancelPosSale(state, transactionId) {
  assertAdmin(state, 'anular ventas y recuperar stock');
  const target = state.transactions.find((t) => t.id === transactionId);
  if (!target) {
    throw new Error('Venta no encontrada en el turno abierto.');
  }
  if (target.origen !== 'Mostrador') {
    throw new Error('Solo se pueden cancelar ventas de mostrador.');
  }
  if (target.anulada) {
    throw new Error('Esta venta ya fue anulada.');
  }

  const items = Array.isArray(target.items) ? target.items : [];
  const restoreMap = new Map();
  items.forEach((it) => {
    const qty = Math.max(0, Number(it.qty ?? it.cantidad ?? 0));
    if (it.productId && qty > 0) {
      restoreMap.set(it.productId, (restoreMap.get(it.productId) || 0) + qty);
    }
  });

  const activeUser = getActiveUser(state);
  const actorLabel = `${activeUser.nombre} (${activeUser.rol})`;
  const invEntries = [];

  const nextProducts = state.products.map((p) => {
    const qty = restoreMap.get(p.id);
    if (!qty) return p;
    const prevStock = Number(p.stock) || 0;
    const nextStock = prevStock + qty;
    invEntries.push({
      tipo: 'Recuperación de stock',
      productId: p.id,
      productoNombre: p.nombre,
      cantidad: qty,
      stockAnterior: prevStock,
      stockNuevo: nextStock,
      usuario: actorLabel,
      referenciaId: target.id,
      detalle: `Venta anulada ${target.id} (+${qty} ${p.unidad || 'u.'})`,
    });
    return { ...p, stock: nextStock };
  });

  return {
    state: {
      ...state,
      products: nextProducts,
      transactions: state.transactions.map((t) =>
        t.id === transactionId ? { ...t, anulada: true } : t
      ),
      inventoryMovements: appendInventoryMovements(state.inventoryMovements, invEntries),
      auditTrail: appendAudit(state.auditTrail, {
        actor: activeUser.nombre,
        accion: 'ANULACION_VENTA',
        detalle: `Venta ${target.id} anulada (-${formatMXN(target.montoMXN)}) · Stock devuelto`,
      }),
    },
    message: `Venta ${target.id} anulada: ${formatMXN(target.montoMXN)} descontado de caja y stock recuperado.`,
  };
}

export function saveCatalogProduct(state, productPayload) {
  assertAdmin(state, 'modificar productos o precios');
  const { _movementType, _addedUnits, ...cleanProduct } = productPayload;
  const prevProduct = state.products.find((p) => p.id === cleanProduct.id);
  const exists = Boolean(prevProduct);
  const updated = exists
    ? state.products.map((p) => (p.id === cleanProduct.id ? cleanProduct : p))
    : [cleanProduct, ...state.products];

  const activeUser = getActiveUser(state);
  const actorLabel = `${activeUser.nombre} (${activeUser.rol})`;
  const prevStock = exists ? Number(prevProduct.stock) || 0 : 0;
  const nextStock = Number(cleanProduct.stock) || 0;

  let invEntries = [];
  if (!exists) {
    invEntries = [
      {
        tipo: 'Entrada de producto',
        productId: cleanProduct.id,
        productoNombre: cleanProduct.nombre,
        cantidad: nextStock,
        stockAnterior: 0,
        stockNuevo: nextStock,
        usuario: actorLabel,
        referenciaId: cleanProduct.id,
        detalle: `Alta de producto (${nextStock} ${cleanProduct.unidad || 'u.'})`,
      },
    ];
  } else if (_movementType === 'Entrada de producto' && Number(_addedUnits) > 0) {
    invEntries = [
      {
        tipo: 'Entrada de producto',
        productId: cleanProduct.id,
        productoNombre: cleanProduct.nombre,
        cantidad: Number(_addedUnits),
        stockAnterior: prevStock,
        stockNuevo: nextStock,
        usuario: actorLabel,
        referenciaId: cleanProduct.id,
        detalle: `Sumar stock en mostrador (+${_addedUnits})`,
      },
    ];
  } else if (nextStock !== prevStock) {
    invEntries = [
      {
        tipo: 'Ajuste por modificación',
        productId: cleanProduct.id,
        productoNombre: cleanProduct.nombre,
        cantidad: nextStock - prevStock,
        stockAnterior: prevStock,
        stockNuevo: nextStock,
        usuario: actorLabel,
        referenciaId: cleanProduct.id,
        detalle: `Ajuste manual (${prevStock} → ${nextStock})`,
      },
    ];
  }

  return {
    state: {
      ...state,
      products: updated,
      inventoryMovements:
        invEntries.length > 0
          ? appendInventoryMovements(state.inventoryMovements, invEntries)
          : state.inventoryMovements || [],
      auditTrail: appendAudit(state.auditTrail, {
        actor: activeUser.nombre,
        accion: exists ? 'EDITAR_PRODUCTO' : 'ALTA_PRODUCTO',
        detalle: `${cleanProduct.nombre} · ${formatMXN(cleanProduct.precioMXN)} · Stock ${nextStock}`,
      }),
    },
    message: `Producto "${cleanProduct.nombre}" guardado.`,
  };
}

export function deleteCatalogProduct(state, productId, { softDelete = false } = {}) {
  assertAdmin(state, 'eliminar productos de tienda');
  const cleanId = String(productId || '').trim();
  const target = (state.products || []).find((p) => String(p.id) === cleanId);
  if (!target) {
    return { state, message: 'Producto no encontrado.' };
  }
  const activeUser = getActiveUser(state);
  const nextProducts = softDelete
    ? (state.products || []).map((p) =>
        String(p.id) === cleanId ? { ...p, is_active: false, activo: false } : p
      )
    : (state.products || []).filter((p) => String(p.id) !== cleanId);

  return {
    state: {
      ...state,
      products: nextProducts,
      auditTrail: appendAudit(state.auditTrail, {
        actor: activeUser.nombre,
        accion: softDelete ? 'ARCHIVAR_PRODUCTO' : 'ELIMINAR_PRODUCTO',
        detalle: `${target.nombre} (${cleanId})`,
      }),
    },
    message: softDelete
      ? `Producto "${target.nombre}" archivado (borrado lógico) manteniendo historial de ventas.`
      : `Producto "${target.nombre}" eliminado de la tienda.`,
  };
}

export function restockCatalogProduct(state, productId, addUnits = 10) {
  assertAdmin(state, 'modificar inventario o precios');
  const target = state.products.find((p) => p.id === productId);
  if (!target) return { state, message: '' };

  const activeUser = getActiveUser(state);
  const actorLabel = `${activeUser.nombre} (${activeUser.rol})`;
  const prevStock = Number(target.stock) || 0;
  const nextStock = prevStock + addUnits;

  return {
    state: {
      ...state,
      products: state.products.map((p) =>
        p.id === productId ? { ...p, stock: nextStock } : p
      ),
      inventoryMovements: appendInventoryMovements(state.inventoryMovements, [
        {
          tipo: 'Entrada de producto',
          productId: target.id,
          productoNombre: target.nombre,
          cantidad: addUnits,
          stockAnterior: prevStock,
          stockNuevo: nextStock,
          usuario: actorLabel,
          referenciaId: target.id,
          detalle: `Resurtido rápido (+${addUnits} ${target.unidad || 'u.'})`,
        },
      ]),
      auditTrail: appendAudit(state.auditTrail, {
        actor: activeUser.nombre,
        accion: 'RESURTIDO_STOCK',
        detalle: `+${addUnits} ${target.unidad}(s) en ${target.nombre}`,
      }),
    },
    message: `+${addUnits} unidades agregadas a ${target.nombre}.`,
  };
}

function generateAccessLogUuid() {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.crypto?.randomUUID) {
      return globalThis.crypto.randomUUID();
    }
  } catch {
    // ignore crypto fallback
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function validateTurnstileAccess(
  state,
  { memberId, huellaId, method = 'Huella Biométrica', direction = 'auto', checkinId = '' }
) {
  const cleanMemberId = String(memberId || '').trim().toUpperCase();
  const cleanHuellaToken = String(huellaId || '').trim().toUpperCase();
  const member = state.members.find((m) => {
    if (!m) return false;
    const mId = String(m.id || '').trim().toUpperCase();
    const mFpId = String(m.fingerprint_id || m.huellaId || '').trim().toUpperCase();
    if (cleanMemberId && (mId === cleanMemberId || (mFpId && mFpId !== 'ACTIVA' && mFpId === cleanMemberId))) {
      return true;
    }
    if (cleanHuellaToken && cleanHuellaToken !== 'ACTIVA' && (mFpId === cleanHuellaToken || mId === cleanHuellaToken)) {
      return true;
    }
    return false;
  });

  if (!member) {
    return {
      state,
      result: { allowed: false, message: 'Socio o huella no encontrada.', memberId: null },
    };
  }

  const exitMode = state.gymConfig?.modoSalida || 'boton';
  if (
    direction === 'exit' ||
    (direction === 'auto' && exitMode === 'huella' && member.enPiso === true)
  ) {
    const exitRes = recordTurnstileExit(state, {
      memberId: member.id,
      huellaId: member.huellaId,
      method: method === 'Huella Biométrica' ? 'Huella Salida (Automática)' : method,
      modeOverride: 'huella',
    });
    return {
      state: exitRes.state,
      result: {
        allowed: true,
        isExit: true,
        message: exitRes.message,
        memberId: member.id,
        checkinDisplay: null,
      },
    };
  }

  const enriched = enrichMember(member);
  const maxCap = Number(state.gymConfig?.capacidadMaxima) || GYM_CAPACITY;

  const turnstileSeconds = Math.min(
    30,
    Math.max(1, Math.round(Number(state.gymConfig?.turnstileUsb?.ventanaSegundos) || 5))
  );
  const turnstilePuerto = state.gymConfig?.turnstileUsb?.puerto || 'AUTO';

  let allowed = false;
  let resultado = 'Acceso Denegado';
  let detalle = '';

  const maxGraceDays = Number(state.graceDaysLimit) || 1;
  if (enriched.estadoVencimiento === 'al_dia') {
    allowed = true;
    resultado = 'Acceso Concedido';
    detalle = `Al día · Vence ${member.fechaVencimiento} · Torniquete abierto ${turnstileSeconds}s (${turnstilePuerto})`;
  } else if (enriched.estadoVencimiento === 'por_vencer') {
    allowed = true;
    resultado = 'Acceso Concedido (Por vencer)';
    detalle = `Vence en ${enriched.diasRestantes} día(s) (${member.fechaVencimiento}) · Torniquete abierto ${turnstileSeconds}s (${turnstilePuerto})`;
  } else if (state.graceRuleEnabled && enriched.diasVencido <= maxGraceDays) {
    allowed = true;
    resultado = 'Acceso Concedido (Tolerancia)';
    detalle = `Membresía vencida hace ${enriched.diasVencido} día(s) · Tolerancia ${maxGraceDays}d (${turnstileSeconds}s)`;
  } else {
    allowed = false;
    detalle =
      state.graceRuleEnabled && enriched.diasVencido > maxGraceDays
        ? `Tolerancia de ${maxGraceDays} día superada (vencida hace ${enriched.diasVencido}d) · Cobrar en Caja`
        : `Membresía vencida hace ${enriched.diasVencido} día(s) · Cobrar en Caja`;
  }

  const logEntry = {
    id: checkinId ? String(checkinId).trim() : generateAccessLogUuid(),
    gym_id: state.gymConfig?.gym_id || DEFAULT_GYM_ID,
    fecha: toISODate(),
    timestamp: new Date().toISOString(),
    hora: formatTimeNow(),
    memberId: member.id,
    socioId: member.id,
    socioNombre: member.nombre,
    permitido: allowed,
    metodo: method,
    estadoMembresia: enriched.estadoEtiqueta,
    resultado,
    detalle,
  };

  const fallbackCoach =
    member.coachAsignado || state.gymConfig?.coachPrincipal || 'Coach Principal';
  const manualResolved = member.rutinaManual
    ? resolveManualCoachRoutine({
        manualRoutine: member.rutinaManual,
        machines: state.machines,
        timeSlot: state.timeSlot,
        memberName: member.nombre,
        fallbackCoachNombre: fallbackCoach,
      })
    : null;

  const routine =
    manualResolved ||
    generateSmartRoutine({
      machines: state.machines,
      timeSlot: state.timeSlot,
      goal: member.objetivo || 'Hipertrofia',
      level: member.nivel || 'Intermedio',
      daysPerWeek: 5,
      memberName: member.nombre,
      sexo: member.sexo || 'hombre',
      plantillasRutina: state.gymConfig?.plantillasRutina,
      memberSchedule: member.rutinaSemanal,
      coachNombre: fallbackCoach,
    });
  const whatsapp = buildCheckinWhatsApp({
    gymConfig: state.gymConfig,
    member,
    enriched,
    routine,
  });

  const checkinDisplay = {
    timestamp: Date.now(),
    hora: formatTimeNow(),
    allowed,
    resultado,
    detalle,
    member: {
      id: member.id,
      nombre: member.nombre,
      fotoUrl: member.fotoUrl || '',
      sexo: member.sexo || 'hombre',
      estadoEtiqueta: enriched.estadoEtiqueta,
      estadoVencimiento: enriched.estadoVencimiento,
      diasRestantes: enriched.diasRestantes,
      diasVencido: enriched.diasVencido,
      mesesEnGym: enriched.mesesEnGym,
      fechaVencimiento: member.fechaVencimiento,
      objetivo: member.objetivo || 'Hipertrofia',
      adeudoMXN: enriched.adeudoMXN,
      adeudoEtiqueta: enriched.adeudoEtiqueta,
    },
    routine,
    whatsapp,
    turnstileSeconds,
    turnstilePuerto,
  };

  const nextState = {
    ...state,
    accessLogs: [logEntry, ...state.accessLogs].slice(0, 30),
    lastCheckinDisplay: checkinDisplay,
    members: state.members.map((m) => {
      if (m.id !== member.id || !allowed) return m;
      return {
        ...m,
        enPiso: true,
        ultimaEntradaAt: Date.now(),
        ultimaEntradaHora: formatTimeNow(),
        ultimaVisita: `Hoy · ${formatShortTimeNow()}`,
      };
    }),
    baseOccupancy:
      allowed && !member.enPiso ? Math.min(maxCap, state.baseOccupancy + 1) : state.baseOccupancy,
    auditTrail: appendAudit(state.auditTrail, {
      actor: 'Torniquete',
      accion: allowed ? 'ACCESO_PERMITIDO' : 'ACCESO_DENEGADO',
      detalle: `${member.nombre} (${method}) · ${resultado}`,
    }),
  };

  return {
    state: nextState,
    result: {
      allowed,
      message: detalle,
      memberId: member.id,
      checkinDisplay: allowed ? checkinDisplay : null,
    },
  };
}

export function recordTurnstileExit(
  state,
  { memberId, huellaId, method, modeOverride } = {}
) {
  const mode = modeOverride || state.gymConfig?.modoSalida || 'boton';
  const gymId = state.gymConfig?.gym_id || DEFAULT_GYM_ID;
  const horaSalida = formatTimeNow();
  const hasSpecificTarget = Boolean(memberId || huellaId);

  if (mode === 'huella' || hasSpecificTarget) {
    const member = state.members.find((m) => {
      if (memberId && m.id === memberId) return true;
      if (huellaId && String(m.huellaId || '').toLowerCase() === String(huellaId).toLowerCase()) {
        return true;
      }
      return false;
    });

    if (!member) {
      throw new Error('Selecciona o valida la huella del socio que sale.');
    }

    const stayMins = member.ultimaEntradaAt
      ? Math.max(1, Math.round((Date.now() - Number(member.ultimaEntradaAt)) / 60000))
      : null;
    const stayLabel = stayMins
      ? stayMins >= 60
        ? `${Math.floor(stayMins / 60)}h ${stayMins % 60}m`
        : `${stayMins} min`
      : '';

    const logEntry = {
      id: generateAccessLogUuid(),
      gym_id: gymId,
      fecha: toISODate(),
      timestamp: new Date().toISOString(),
      hora: horaSalida,
      tipoEvento: 'salida',
      tiempoEstancia: stayLabel,
      permitido: true,
      socioId: member.id,
      memberId: member.id,
      socioNombre: member.nombre,
      metodo: method || (mode === 'huella' ? 'Huella Salida (Automática)' : 'Salida manual recepción'),
      estadoMembresia: 'Salida',
      resultado: 'Salida Registrada',
      detalle: `${member.nombre} salió a las ${horaSalida}${stayLabel ? ` · Estancia ${stayLabel}` : ''} (-1 aforo)`,
    };

    return {
      state: {
        ...state,
        members: state.members.map((m) =>
          m.id === member.id
            ? { ...m, enPiso: false, ultimaSalidaHora: horaSalida }
            : m
        ),
        baseOccupancy: member.enPiso
          ? Math.max(0, (Number(state.baseOccupancy) || 0) - 1)
          : state.baseOccupancy,
        accessLogs: [logEntry, ...(state.accessLogs || [])].slice(0, 30),
        auditTrail: appendAudit(state.auditTrail, {
          actor: 'Torniquete',
          accion: 'SALIDA_SOCIO',
          detalle: `${member.nombre} · ${horaSalida}${stayLabel ? ` (${stayLabel})` : ''}`,
        }),
      },
      message: `Salida automática registrada: ${member.nombre}${stayLabel ? ` · Estancia ${stayLabel}` : ''} (-1 aforo).`,
    };
  }

  // Modo 2: Salida Libre con Botón (Anónimo)
  const floorMember = (state.members || []).find((m) => m.enPiso);
  const nextMembers = floorMember
    ? state.members.map((m) =>
        m.id === floorMember.id
          ? { ...m, enPiso: false, ultimaSalidaHora: horaSalida }
          : m
      )
    : state.members;
  const nextBase = Math.max(0, (Number(state.baseOccupancy) || 0) - 1);

  const anonExitLog = {
    id: generateAccessLogUuid(),
    gym_id: gymId,
    fecha: toISODate(),
    timestamp: new Date().toISOString(),
    hora: horaSalida,
    tipoEvento: 'salida',
    permitido: true,
    socioId: null,
    socioNombre: 'Salida anónima por botón',
    metodo: method || 'Botón Torniquete',
    estadoMembresia: 'Salida libre',
    resultado: 'Salida Registrada',
    detalle: `Salida anónima por botón a las ${horaSalida} (-1 aforo)`,
  };

  return {
    state: {
      ...state,
      members: nextMembers,
      baseOccupancy: nextBase,
      accessLogs: [anonExitLog, ...(state.accessLogs || [])].slice(0, 30),
      auditTrail: appendAudit(state.auditTrail, {
        actor: 'Torniquete',
        accion: 'SALIDA_BOTON_ANONIMA',
        detalle: `Salida anónima por botón (${horaSalida}) · -1 aforo`,
      }),
    },
    message: 'Salida anónima por botón registrada (-1 aforo).',
  };
}

export function refreshLastCheckinRoutine(state, nextMachines) {
  if (!state.lastCheckinDisplay || !state.lastCheckinDisplay.member) {
    return state.lastCheckinDisplay;
  }
  const displayMember = state.lastCheckinDisplay.member;
  const fullMember = state.members.find((m) => m.id === displayMember.id) || displayMember;
  const enriched = enrichMember(fullMember);
  const fallbackCoach =
    fullMember.coachAsignado || state.gymConfig?.coachPrincipal || 'Coach Principal';
  const manualResolved = fullMember.rutinaManual
    ? resolveManualCoachRoutine({
        manualRoutine: fullMember.rutinaManual,
        machines: nextMachines,
        timeSlot: state.timeSlot || 'pico',
        memberName: fullMember.nombre,
        fallbackCoachNombre: fallbackCoach,
      })
    : null;

  const nextRoutine =
    manualResolved ||
    generateSmartRoutine({
      machines: nextMachines,
      timeSlot: state.timeSlot || 'pico',
      goal: fullMember.objetivo || 'Hipertrofia',
      level: fullMember.nivel || 'Intermedio',
      daysPerWeek: 5,
      memberName: fullMember.nombre,
      sexo: fullMember.sexo || displayMember.sexo || 'hombre',
      plantillasRutina: state.gymConfig?.plantillasRutina,
      memberSchedule: fullMember.rutinaSemanal,
      coachNombre: fallbackCoach,
    });
  const nextWhatsapp = buildCheckinWhatsApp({
    gymConfig: state.gymConfig,
    member: fullMember,
    enriched,
    routine: nextRoutine,
  });
  return {
    ...state.lastCheckinDisplay,
    routine: nextRoutine,
    whatsapp: nextWhatsapp,
  };
}

export function updateGymRoutineTemplate(state, { sexo, dayKey, grupos, label }) {
  assertCoachOrAdmin(state, 'editar plantilla semanal de rutinas');
  const cleanSexo = sexo === 'mujer' ? 'mujer' : 'hombre';
  const prevTemplates = state.gymConfig?.plantillasRutina || { hombre: {}, mujer: {} };
  const cleanGroups = Array.isArray(grupos) ? grupos.filter(Boolean) : [];
  if (cleanGroups.length === 0) {
    throw new Error('Selecciona al menos un grupo muscular para el día.');
  }
  const nextLabel = label || cleanGroups.join(' y ');
  const nextTemplates = {
    ...prevTemplates,
    [cleanSexo]: {
      ...(prevTemplates[cleanSexo] || {}),
      [dayKey]: { label: nextLabel, grupos: cleanGroups },
    },
  };

  return {
    state: {
      ...state,
      gymConfig: {
        ...state.gymConfig,
        plantillasRutina: nextTemplates,
      },
      auditTrail: appendAudit(state.auditTrail, {
        actor: getActiveUser(state).nombre,
        accion: 'PLANTILLA_RUTINA',
        detalle: `${cleanSexo.toUpperCase()} · ${dayKey}: ${nextLabel}`,
      }),
    },
    message: `Plantilla del gym (${cleanSexo}) actualizada para ${dayKey}: ${nextLabel}.`,
    plantillasRutina: nextTemplates,
  };
}

export function saveGymMachine(state, machinePayload) {
  const normalized = normalizeMachineRecord(machinePayload);
  const exists = state.machines.some((m) => m.id === normalized.id);
  const updated = exists
    ? state.machines.map((m) => (m.id === normalized.id ? normalized : m))
    : [normalized, ...state.machines];

  const auditAction = exists ? 'EDITAR_EQUIPO' : 'ALTA_EQUIPO';
  return {
    state: {
      ...state,
      machines: updated,
      lastCheckinDisplay: refreshLastCheckinRoutine(state, updated),
      auditTrail: appendAudit(state.auditTrail, {
        accion: auditAction,
        detalle: `${normalized.nombre} (${normalized.unidadesDisponibles}/${normalized.unidadesTotales} u. · ${normalized.estado})`,
      }),
    },
    message: `Equipo "${normalized.nombre}" guardado.`,
  };
}

export function toggleMachineMaintenance(state, machineId) {
  const target = state.machines.find((m) => m.id === machineId);
  if (!target) {
    return { state, message: 'Equipo no encontrado.' };
  }

  const nextEstado = target.estado === 'mantenimiento' ? 'activa' : 'mantenimiento';
  const nextDisponibles =
    nextEstado === 'activa' && Number(target.unidadesDisponibles) === 0
      ? Math.max(1, Number(target.unidadesTotales) || 1)
      : target.unidadesDisponibles;

  const updated = state.machines.map((m) =>
    m.id === machineId
      ? normalizeMachineRecord({
          ...m,
          estado: nextEstado,
          unidadesDisponibles: nextDisponibles,
        })
      : m
  );

  return {
    state: {
      ...state,
      machines: updated,
      lastCheckinDisplay: refreshLastCheckinRoutine(state, updated),
      auditTrail: appendAudit(state.auditTrail, {
        accion: nextEstado === 'mantenimiento' ? 'MANTENIMIENTO_EQUIPO' : 'ACTIVAR_EQUIPO',
        detalle: `${target.nombre} marcado como ${
          nextEstado === 'mantenimiento' ? 'En mantenimiento (excluido de rutinas)' : 'Activo'
        }.`,
      }),
    },
    message:
      nextEstado === 'mantenimiento'
        ? `"${target.nombre}" marcado en mantenimiento. Rutinas recalculadas sin este equipo.`
        : `"${target.nombre}" reactivado y disponible para rutinas.`,
  };
}

export function adjustMachineAvailableUnits(state, machineId, delta) {
  const target = state.machines.find((m) => m.id === machineId);
  if (!target) {
    return { state, message: 'Equipo no encontrado.' };
  }

  const totales = Math.max(1, Number(target.unidadesTotales ?? target.unidadesDisponibles ?? 1));
  const current = Math.max(0, Number(target.unidadesDisponibles) || 0);
  const nextUnits = Math.min(totales, Math.max(0, current + Number(delta || 0)));

  const updated = state.machines.map((m) =>
    m.id === machineId
      ? normalizeMachineRecord({
          ...m,
          unidadesTotales: totales,
          unidadesDisponibles: nextUnits,
          estado: nextUnits === 0 && m.estado === 'activa' ? 'mantenimiento' : m.estado,
        })
      : m
  );

  return {
    state: {
      ...state,
      machines: updated,
      lastCheckinDisplay: refreshLastCheckinRoutine(state, updated),
      auditTrail: appendAudit(state.auditTrail, {
        accion: 'UNIDADES_EQUIPO',
        detalle: `${target.nombre}: ${nextUnits}/${totales} unidades disponibles.`,
      }),
    },
    message: `${target.nombre}: ${nextUnits}/${totales} unidades disponibles.`,
  };
}

export function deleteGymMachine(state, machineId) {
  const target = state.machines.find((m) => m.id === machineId);
  if (!target) {
    return { state, message: 'Equipo no encontrado.' };
  }

  // Protección de rutinas existentes: desactivar / marcar en mantenimiento (is_active = false) sin borrar de BD
  const nowIso = new Date().toISOString();
  const updated = state.machines.map((m) =>
    m.id === machineId
      ? normalizeMachineRecord({
          ...m,
          estado: 'mantenimiento',
          is_active: false,
          unidadesDisponibles: 0,
          updated_at: nowIso,
        })
      : m
  );

  return {
    state: {
      ...state,
      machines: updated,
      lastCheckinDisplay: refreshLastCheckinRoutine(state, updated),
      auditTrail: appendAudit(state.auditTrail, {
        accion: 'DESACTIVAR_EQUIPO',
        detalle: `${target.nombre} marcado en mantenimiento / inactivo (is_active = false) conservando rutinas.`,
      }),
    },
    message: `Equipo "${target.nombre}" marcado en mantenimiento (rutinas existentes conservadas).`,
  };
}

export function updateMachineBaseOccupancy(state, machineId, newBasePct) {
  const clamped = Math.min(100, Math.max(0, Number(newBasePct) || 0));
  const updated = state.machines.map((m) =>
    m.id === machineId
      ? {
          ...m,
          ocupacionActual: clamped,
          ocupacionEstimada: clamped,
          estadoOcupacion: deriveMachineStatus(clamped),
        }
      : m
  );
  return {
    state: {
      ...state,
      machines: updated,
      lastCheckinDisplay: refreshLastCheckinRoutine(state, updated),
    },
  };
}

export function deleteGymMember(state, memberId) {
  assertAdmin(state, 'borrar socios');
  const target = state.members.find((m) => m.id === memberId);
  if (!target) {
    throw new Error('Socio no encontrado.');
  }

  return {
    state: {
      ...state,
      members: state.members.filter((m) => m.id !== memberId),
      auditTrail: appendAudit(state.auditTrail, {
        actor: getActiveUser(state).nombre,
        accion: 'BAJA_SOCIO',
        detalle: `Socio eliminado: ${target.nombre} (${target.id})`,
      }),
    },
    message: `Socio "${target.nombre}" eliminado del padrón.`,
  };
}

export function updateClosedShiftCut(state, { cutId, notaAjuste, netoMXN }) {
  assertAdmin(state, 'alterar cortes cerrados');
  const target = state.shiftHistory.find((c) => c.id === cutId);
  if (!target) {
    throw new Error('Corte cerrado no encontrado.');
  }

  const nextNeto =
    netoMXN !== undefined && Number.isFinite(Number(netoMXN))
      ? Math.round(Number(netoMXN))
      : target.netoMXN;

  return {
    state: {
      ...state,
      shiftHistory: state.shiftHistory.map((c) =>
        c.id === cutId
          ? {
              ...c,
              notaAjuste: typeof notaAjuste === 'string' ? notaAjuste.trim() : c.notaAjuste,
              netoMXN: nextNeto,
            }
          : c
      ),
      auditTrail: appendAudit(state.auditTrail, {
        actor: getActiveUser(state).nombre,
        accion: 'AJUSTE_CORTE_CERRADO',
        detalle: `Corte ${cutId} revisado (${formatMXN(nextNeto)})`,
      }),
    },
    message: `Corte ${cutId} actualizado por Admin.`,
  };
}

export function switchActiveUser(state, { userId, pin }) {
  const users = Array.isArray(state.users) ? state.users : DEFAULT_STAFF_USERS;
  const target = users.find((u) => u.id === userId && u.activo !== false);
  if (!target) {
    throw new Error('Usuario no encontrado o inactivo.');
  }

  const current = getActiveUser(state);
  if (current.rol !== 'Admin' && target.rol === 'Admin' && target.pin) {
    if (String(pin || '').trim() !== String(target.pin).trim()) {
      throw new Error('PIN incorrecto para cambiar a rol Admin.');
    }
  }

  return {
    state: {
      ...state,
      activeUserId: target.id,
      ...(state.cashShiftSession
        ? {
            cashShiftSession: {
              ...state.cashShiftSession,
              trabajadorId: target.id,
              trabajadorNombre: target.nombre,
            },
          }
        : {}),
      auditTrail: appendAudit(state.auditTrail, {
        actor: target.nombre,
        accion: 'CAMBIO_OPERADOR',
        detalle: `Sesión activa: ${target.nombre} (${target.rol})`,
      }),
    },
    message: `Operador activo: ${target.nombre} (${target.rol}).`,
  };
}

/**
 * Internal operator handover / turn unlock using phone (10 digits), username or email + 4-digit PIN.
 * Updates activeUserId, cashShiftSession responsible worker, and auditTrail.
 */
export function switchOperatorWithPin(state, { identifier, pin, verifiedRemotely = false }) {
  const rawIdentifier = String(identifier || '').trim();
  if (!rawIdentifier) {
    throw new Error('Ingresa tu número de teléfono o usuario.');
  }
  const cleanPin = String(pin || '').replace(/\D/g, '').trim();
  if (!/^\d{4}$/.test(cleanPin)) {
    throw new Error('El PIN del operador debe tener exactamente 4 dígitos numéricos.');
  }

  const users = Array.isArray(state?.users) ? state.users : DEFAULT_STAFF_USERS;
  const cleanPhone = normalizarTelefono(rawIdentifier);
  const cleanEmailOrName = rawIdentifier.toLowerCase();

  const target = users.find((u) => {
    if (u.activo === false) return false;
    const uPhone = normalizarTelefono(u.telefono || '');
    const uEmail = normalizeEmail(u.email || '');
    const uName = String(u.nombre || '').trim().toLowerCase();
    const uId = String(u.id || '').trim().toLowerCase();
    return (
      (cleanPhone.length === 10 && uPhone === cleanPhone) ||
      (uEmail && uEmail === cleanEmailOrName) ||
      uName === cleanEmailOrName ||
      uId === cleanEmailOrName
    );
  });

  if (!target) {
    throw new Error('Operador no encontrado en este gimnasio o usuario inactivo.');
  }

  if (!verifiedRemotely) {
    const expectedPin = String(target.pin || '').replace(/\D/g, '').slice(0, 4);
    if (!expectedPin || expectedPin !== cleanPin) {
      throw new Error('PIN de 4 dígitos incorrecto para este operador.');
    }
  }

  const previous = getActiveUser(state);
  const nowIso = new Date().toISOString();
  const todayStr = toISODate();
  const currentTime24 = new Date().toTimeString().slice(0, 5);
  const currentShiftName = getActiveShiftName(state);

  const nextCashShiftSession = state?.cashShiftSession
    ? {
        ...state.cashShiftSession,
        isOpen:
          state.cashShiftSession.isOpen === false &&
          ['Admin', 'Encargado', 'Recepcionista', 'Trabajador'].includes(target.rol)
            ? true
            : state.cashShiftSession.isOpen !== false,
        trabajadorId: target.id,
        trabajadorNombre: target.nombre,
        ...(state.cashShiftSession.isOpen === false
          ? {
              openedAt: nowIso,
              openedDateISO: todayStr,
              openedHora24: currentTime24,
              closedAt: null,
            }
          : {}),
      }
    : {
        isOpen: true,
        turno: currentShiftName,
        fondoInicialMXN: 500,
        trabajadorId: target.id,
        trabajadorNombre: target.nombre,
        openedAt: nowIso,
        openedDateISO: todayStr,
        openedHora24: currentTime24,
        closedAt: null,
      };

  return {
    state: {
      ...state,
      activeUserId: target.id,
      cashShiftSession: nextCashShiftSession,
      auditTrail: appendAudit(state.auditTrail, {
        actor: target.nombre,
        accion: 'CAMBIO_OPERADOR_TURNO',
        detalle: `Turno recibido por ${target.nombre} (${target.rol}) · relevo de ${previous.nombre} (${previous.rol})`,
      }),
    },
    user: target,
    message: `Turno iniciado: ${target.nombre} (${target.rol}).`,
  };
}

export function closeOperatorTurnAudit(state) {
  const current = getActiveUser(state);
  return {
    state: {
      ...state,
      auditTrail: appendAudit(state.auditTrail, {
        actor: current.nombre,
        accion: 'CIERRE_TURNO_OPERADOR',
        detalle: `Operador ${current.nombre} (${current.rol}) cerró/bloqueó turno en terminal.`,
      }),
    },
    message: `Turno de ${current.nombre} bloqueado. Esperando relevo de operador.`,
  };
}

export function saveStaffUser(state, payload) {
  assertAdmin(state, 'gestionar usuarios y roles');
  const cleanName = String(payload?.nombre || '').trim();
  if (!cleanName) {
    throw new Error('El nombre del usuario es obligatorio.');
  }
  const rol = normalizeOfficialRole(payload?.rol);
  const cleanEmail = payload?.email ? normalizeEmail(payload.email) : '';
  if (cleanEmail && !isValidEmail(cleanEmail)) {
    throw new Error('Correo electrónico inválido para el usuario.');
  }
  const cleanPhone = payload?.telefono ? normalizarTelefono(payload.telefono) : '';
  const cleanPassword = typeof payload?.password === 'string' ? payload.password.trim() : '';
  const pin = String(payload?.pin || '0000').replace(/\D/g, '').slice(0, 4).padStart(4, '0');
  const permisos = {
    editarRutinasCoach:
      rol === 'Admin' ||
      rol === 'Coach' ||
      Boolean(payload?.permisos?.editarRutinasCoach),
    atiendeRecepcion:
      rol === 'Admin' ||
      rol === 'Recepcionista' ||
      (rol === 'Coach' && Boolean(payload?.permisos?.atiendeRecepcion)),
    supervisarTurnos: rol === 'Admin',
    eliminarHistorial: rol === 'Admin',
  };
  const users = Array.isArray(state.users) ? state.users : DEFAULT_STAFF_USERS;
  const existingTarget = payload?.id ? users.find((u) => u.id === payload.id) : null;
  const exists = Boolean(existingTarget);
  const activeGymId = state?.gymConfig?.gym_id || DEFAULT_GYM_ID;

  let updatedUsers;
  if (exists) {
    updatedUsers = users.map((u) =>
      u.id === payload.id
        ? {
            ...u,
            nombre: cleanName,
            ...(cleanEmail ? { email: cleanEmail } : {}),
            ...(cleanPhone ? { telefono: cleanPhone } : {}),
            ...(cleanPassword ? { password: cleanPassword } : {}),
            rol,
            pin,
            activo: payload.activo !== false,
            permisos,
          }
        : u
    );
  } else {
    const newUser = {
      id:
        payload?.id ||
        `USR-${Date.now().toString().slice(-4)}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
      gym_id: payload?.gym_id || activeGymId,
      nombre: cleanName,
      ...(cleanEmail ? { email: cleanEmail } : {}),
      ...(cleanPhone ? { telefono: cleanPhone } : {}),
      ...(cleanPassword ? { password: cleanPassword } : {}),
      rol,
      pin,
      activo: payload?.activo !== false,
      permisos,
    };
    updatedUsers = [...users, newUser];
  }

  const activeAdmins = updatedUsers.filter((u) => u.rol === 'Admin' && u.activo !== false);
  if (activeAdmins.length === 0) {
    throw new Error('Debe quedar al menos un Admin activo en el sistema.');
  }

  return {
    state: {
      ...state,
      users: updatedUsers,
      auditTrail: appendAudit(state.auditTrail, {
        actor: getActiveUser(state).nombre,
        accion: exists ? 'EDITAR_USUARIO' : 'ALTA_USUARIO',
        detalle: `${cleanName} · Rol ${rol}`,
      }),
    },
    message: `Usuario "${cleanName}" (${rol}) guardado.`,
  };
}

export function deleteStaffUser(state, userId) {
  assertAdmin(state, 'eliminar usuarios');
  const users = Array.isArray(state.users) ? state.users : DEFAULT_STAFF_USERS;
  const target = users.find((u) => u.id === userId);
  if (!target) {
    throw new Error('Usuario no encontrado.');
  }
  if (target.id === state.activeUserId) {
    throw new Error('No puedes eliminar al usuario actualmente conectado.');
  }
  const remaining = users.filter((u) => u.id !== userId);
  if (!remaining.some((u) => u.rol === 'Admin' && u.activo !== false)) {
    throw new Error('Debe quedar al menos un Admin activo.');
  }
  return {
    state: {
      ...state,
      users: remaining,
      auditTrail: appendAudit(state.auditTrail, {
        actor: getActiveUser(state).nombre,
        accion: 'ELIMINAR_USUARIO',
        detalle: target.nombre,
      }),
    },
    message: `Usuario "${target.nombre}" eliminado.`,
  };
}

export function authenticateStaffLocal(state, { email, password }) {
  const cleanEmail = normalizeEmail(email);
  if (!isValidEmail(cleanEmail)) {
    throw new Error('Ingresa un correo electrónico válido.');
  }
  const cleanPass = String(password || '').trim();
  if (!cleanPass) {
    throw new Error('Ingresa tu contraseña.');
  }
  const users = Array.isArray(state?.users) ? state.users : DEFAULT_STAFF_USERS;
  const matched = users.find(
    (u) => normalizeEmail(u.email) === cleanEmail && u.activo !== false
  );
  if (!matched) {
    throw new Error('No encontramos una cuenta activa con ese correo electrónico.');
  }
  const expected = String(matched.password || matched.pin || '').trim();
  if (!expected || expected !== cleanPass) {
    throw new Error('Contraseña incorrecta. Verifica tus datos o solicita recuperación.');
  }
  const targetGymId = matched.gym_id || state?.gymConfig?.gym_id || DEFAULT_GYM_ID;
  const matchedGym =
    (state?.gyms || []).find((g) => g.gym_id === targetGymId) || state?.gymConfig;
  const nextState = applyAuthenticatedStaffSession(state, {
    user: matched,
    gym: matchedGym,
  }).state;
  return {
    state: nextState,
    user: matched,
    gym: matchedGym,
    message: `Bienvenido, ${matched.nombre} (${matched.rol}).`,
  };
}

export function applyAuthenticatedStaffSession(state, { user, gym }) {
  if (!user) return { state, message: '' };
  const targetGymId = user.gym_id || gym?.gym_id || state?.gymConfig?.gym_id || DEFAULT_GYM_ID;
  const rawExistingUsers = Array.isArray(state?.users) ? state.users : [];
  const stripDemos = !isLegacyDemoStaffUser(user);
  const existingUsers = dedupeStaffUsers(
    rawExistingUsers.filter(
      (u) =>
        u &&
        u.id !== 'super-admin-impersonate' &&
        !/super\s*admin\s*\(due[ñn]o\)/i.test(String(u.nombre || ''))
    ),
    { stripLegacyDemos: stripDemos }
  );
  const isSuperAdminImpersonation =
    user.id === 'super-admin-impersonate' ||
    /super\s*admin\s*\(due[ñn]o\)/i.test(String(user.nombre || ''));

  const incomingRole = normalizeOfficialRole(user.rol || 'Admin');
  const incomingPhone = normalizarTelefono(user.telefono || '');
  const incomingNameKey = normalizeStaffNameKey(user.nombre || user.email || '');

  let matchedIdx = existingUsers.findIndex((u) => String(u.id || '') === String(user.id || ''));
  if (matchedIdx === -1 && incomingPhone.length >= 10) {
    matchedIdx = existingUsers.findIndex((u) => normalizarTelefono(u.telefono || '') === incomingPhone);
  }
  if (matchedIdx === -1 && incomingRole === 'Admin' && incomingNameKey) {
    matchedIdx = existingUsers.findIndex(
      (u) =>
        normalizeOfficialRole(u.rol) === 'Admin' &&
        normalizeStaffNameKey(u.nombre || '') === incomingNameKey
    );
  }
  const existingUser = matchedIdx >= 0 ? existingUsers[matchedIdx] : null;
  const sanitizedUser = {
    id: user.id || existingUser?.id,
    gym_id: targetGymId,
    nombre: user.nombre || existingUser?.nombre || user.email || 'Usuario',
    email: normalizeEmail(user.email || existingUser?.email || ''),
    ...(user.telefono || existingUser?.telefono
      ? { telefono: user.telefono || existingUser?.telefono }
      : {}),
    ...(user.password || existingUser?.password
      ? { password: user.password || existingUser?.password }
      : {}),
    rol: user.rol || existingUser?.rol || 'Admin',
    pin: user.pin || existingUser?.pin || '1234',
    activo: true,
    permisos: user.permisos || existingUser?.permisos || {
      editarRutinasCoach: ['Admin', 'Encargado', 'Coach'].includes(user.rol || 'Admin'),
      atiendeRecepcion: ['Admin', 'Encargado', 'Recepcionista', 'Trabajador'].includes(
        user.rol || 'Admin'
      ),
    },
  };
  const nextUsers = isSuperAdminImpersonation
    ? existingUsers
    : dedupeStaffUsers(
        matchedIdx >= 0
          ? existingUsers.map((u, idx) => (idx === matchedIdx ? { ...u, ...sanitizedUser } : u))
          : [...existingUsers, sanitizedUser],
        { stripLegacyDemos: stripDemos }
      );

  const existingGyms = Array.isArray(state?.gyms) ? state.gyms : [];
  const currentNombre = String(state?.gymConfig?.nombreGym || '').trim();
  const shouldAdoptGymName =
    Boolean(gym?.forceNombreGym) ||
    !currentNombre ||
    currentNombre === 'GymFlow Centro' ||
    currentNombre === 'J$O Centro' ||
    currentNombre === 'J$O';
  const nextGymConfig = {
    ...(state?.gymConfig || {}),
    gym_id: targetGymId,
    ...(gym?.nombreGym && shouldAdoptGymName ? { nombreGym: gym.nombreGym } : {}),
    ...(gym?.whatsappNumero && !state?.gymConfig?.whatsappNumero
      ? { whatsappNumero: gym.whatsappNumero }
      : {}),
  };
  const nextGyms = existingGyms.some((g) => g.gym_id === targetGymId)
    ? existingGyms.map((g) =>
        g.gym_id === targetGymId ? { ...g, ...nextGymConfig } : g
      )
    : [...existingGyms, { gym_id: targetGymId, nombreGym: nextGymConfig.nombreGym }];

  return {
    state: {
      ...state,
      gymConfig: nextGymConfig,
      gyms: nextGyms,
      users: nextUsers,
      activeUserId: sanitizedUser.id,
    },
    message: `Sesión iniciada como ${sanitizedUser.nombre} (${sanitizedUser.rol}).`,
  };
}

export function registerGymOwnerLocal(
  state,
  { nombreGym, email, password, telefono, nombreAdmin, gymIdOverride, userIdOverride }
) {
  const cleanGymName = String(nombreGym || '').trim();
  if (cleanGymName.length < 2) {
    throw new Error('Ingresa el nombre del gimnasio.');
  }
  const cleanEmail = normalizeEmail(email);
  if (!isValidEmail(cleanEmail)) {
    throw new Error('Ingresa un correo electrónico real válido.');
  }
  const cleanPassword = String(password || '').trim();
  if (cleanPassword.length < 6) {
    throw new Error('La contraseña debe tener mínimo 6 caracteres.');
  }
  const cleanPhone = normalizarTelefono(telefono || '');
  if (cleanPhone.length !== 10) {
    throw new Error('Ingresa un teléfono válido de 10 dígitos.');
  }

  const users = Array.isArray(state?.users) ? state.users : DEFAULT_STAFF_USERS;
  if (users.some((u) => normalizeEmail(u.email) === cleanEmail)) {
    throw new Error('Ya existe una cuenta registrada con ese correo electrónico.');
  }

  const slug = cleanGymName
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 20);
  const gymId = gymIdOverride || `gym-${slug || 'nuevo'}-${Math.floor(10 + Math.random() * 89)}`;
  const adminUser = {
    id: userIdOverride || `USR-${Date.now().toString().slice(-5)}`,
    gym_id: gymId,
    nombre: (nombreAdmin && String(nombreAdmin).trim()) || `Admin ${cleanGymName}`,
    email: cleanEmail,
    password: cleanPassword,
    telefono: cleanPhone,
    rol: 'Admin',
    pin: '1234',
    activo: true,
    permisos: {
      editarRutinasCoach: true,
      atiendeRecepcion: true,
      supervisarTurnos: true,
      eliminarHistorial: true,
    },
  };
  const newGymRecord = {
    ...(state?.gymConfig || {}),
    gym_id: gymId,
    nombreGym: cleanGymName,
    eslogan: 'Gestión de Gimnasios',
    whatsappNumero: cleanPhone,
    ownerEmail: cleanEmail,
  };

  const nextState = applyAuthenticatedStaffSession(state, {
    user: adminUser,
    gym: newGymRecord,
  }).state;

  return {
    state: nextState,
    user: adminUser,
    gym: newGymRecord,
    message: `Gimnasio "${cleanGymName}" registrado (${gymId}).`,
  };
}

export function restoreFullBackup(state, rawBackupPayload) {
  assertAdmin(state, 'restaurar respaldos');
  const candidate =
    rawBackupPayload?.data && typeof rawBackupPayload.data === 'object'
      ? rawBackupPayload.data
      : rawBackupPayload;

  if (!candidate || typeof candidate !== 'object' || !Array.isArray(candidate.members)) {
    throw new Error('El respaldo JSON no es válido.');
  }

  const normalized = normalizeLoadedState(candidate);
  return {
    state: {
      ...normalized,
      auditTrail: appendAudit(normalized.auditTrail, {
        actor: getActiveUser(state).nombre,
        accion: 'RESPALDO_RESTAURADO',
        detalle: `Respaldo restaurado (${normalized.members.length} socios, ${normalized.machines.length} equipos)`,
      }),
    },
    message: `Respaldo restaurado (${normalized.members.length} socios).`,
  };
}

export function submitPhysicalCount(state, counts = []) {
  assertAdmin(state, 'registrar conteo físico de cierre');
  if (!Array.isArray(counts) || counts.length === 0) {
    throw new Error('No hay productos para contar.');
  }

  const productMap = new Map(state.products.map((p) => [p.id, p]));
  const soldItems = [];
  let totalUnitsMissing = 0;
  let totalMXN = 0;

  for (const row of counts) {
    const prod = productMap.get(row?.productId);
    if (!prod) continue;
    const expected = Number(prod.stock) || 0;
    const rawPhysical = Number(row?.cantidadFisica);
    if (!Number.isFinite(rawPhysical) || rawPhysical < 0) {
      throw new Error(`Cantidad física inválida para ${prod.nombre}.`);
    }
    const cleanPhysical = Math.round(rawPhysical);
    if (cleanPhysical > expected) {
      throw new Error(
        `En ${prod.nombre}, la cantidad física (${cleanPhysical}) supera al stock esperado (${expected}). Registra entradas desde Compras.`
      );
    }

    const diff = expected - cleanPhysical;
    if (diff === 0) continue;

    const subtotalMXN = diff * prod.precioMXN;
    totalUnitsMissing += diff;
    totalMXN += subtotalMXN;
    soldItems.push({
      productId: prod.id,
      nombre: prod.nombre,
      unidad: prod.unidad || 'u.',
      qty: diff,
      precioUnitarioMXN: prod.precioMXN,
      subtotalMXN,
      stockAnterior: expected,
      stockNuevo: cleanPhysical,
    });
  }

  if (soldItems.length === 0) {
    return {
      state,
      message: 'Conteo cuadrado: el inventario físico coincide con el sistema, sin cambios.',
      changed: false,
    };
  }

  const activeUser = getActiveUser(state);
  const actorLabel = `${activeUser.nombre} (${activeUser.rol})`;
  const summary = soldItems.map((i) => `${i.qty}× ${i.nombre}`).join(', ');
  const trx = {
    id: `TRX-${Date.now().toString().slice(-5)}`,
    fecha: toISODate(),
    hora: formatShortTimeNow(),
    origen: 'Mostrador',
    concepto: `Venta por conteo de cierre — ${summary}`,
    metodo: 'Efectivo',
    montoMXN: totalMXN,
    anulada: false,
    origenEspecial: 'conteo_cierre',
    items: soldItems.map(({ productId, nombre, qty }) => ({ productId, nombre, qty })),
  };

  const soldMap = new Map(soldItems.map((s) => [s.productId, s.stockNuevo]));
  const invEntries = soldItems.map((it) => ({
    tipo: 'Venta por conteo de cierre',
    productId: it.productId,
    productoNombre: it.nombre,
    cantidad: -it.qty,
    stockAnterior: it.stockAnterior,
    stockNuevo: it.stockNuevo,
    usuario: actorLabel,
    referenciaId: trx.id,
    detalle: `Cuadre físico al cierre (+${formatMXN(it.subtotalMXN)} efectivo)`,
  }));

  return {
    state: {
      ...state,
      products: state.products.map((p) =>
        soldMap.has(p.id) ? { ...p, stock: soldMap.get(p.id) } : p
      ),
      transactions: [trx, ...state.transactions],
      inventoryMovements: appendInventoryMovements(state.inventoryMovements, invEntries),
      auditTrail: appendAudit(state.auditTrail, {
        actor: activeUser.nombre,
        accion: 'CONTEO_CIERRE',
        detalle: `Conteo físico: ${summary} · +${formatMXN(totalMXN)} en Efectivo`,
      }),
    },
    message: `Conteo guardado: ${totalUnitsMissing} unidad(es) faltante(s) sumada(s) al corte (+${formatMXN(totalMXN)}).`,
    changed: true,
    totalUnitsMissing,
    totalMXN,
  };
}

export function buildDailySalesHistory({ transactions = [], shiftHistory = [] }) {
  const today = toISODate();
  const byDay = new Map();

  const ensureDay = (fechaISO, isOpen = false) => {
    if (!byDay.has(fechaISO)) {
      byDay.set(fechaISO, {
        fechaISO,
        isOpen,
        productosMap: new Map(),
        productosTotalMXN: 0,
        passesCount: 0,
        passesTotalMXN: 0,
        detalles: [],
      });
    }
    return byDay.get(fechaISO);
  };

  const ingestConceptItems = (bucket, concept, itemsList) => {
    if (Array.isArray(itemsList) && itemsList.length > 0) {
      itemsList.forEach((it) => {
        const name = it.nombre || 'Producto';
        const qty = Number(it.qty ?? it.cantidad ?? 1) || 1;
        bucket.productosMap.set(name, (bucket.productosMap.get(name) || 0) + qty);
      });
      return;
    }
    const clean = String(concept || '').replace(/^Venta por conteo de cierre\s*—\s*/i, '');
    clean.split(',').forEach((part) => {
      const m = part.trim().match(/^(\d+)\s*[×x]\s*(.+)$/i);
      if (m) {
        const qty = Number(m[1]) || 1;
        const name = m[2].trim();
        bucket.productosMap.set(name, (bucket.productosMap.get(name) || 0) + qty);
      } else if (part.trim()) {
        bucket.productosMap.set(part.trim(), (bucket.productosMap.get(part.trim()) || 0) + 1);
      }
    });
  };

  transactions.forEach((t) => {
    if (t.anulada) return;
    const bucket = ensureDay(t.fecha || today, true);
    if (t.origen === 'Mostrador') {
      bucket.productosTotalMXN += Number(t.montoMXN) || 0;
      ingestConceptItems(bucket, t.concepto, t.items);
      bucket.detalles.push(t);
    } else if (/visita|gu[ií]a|pase/i.test(t.concepto || '')) {
      bucket.passesCount += 1;
      bucket.passesTotalMXN += Number(t.montoMXN) || 0;
      bucket.detalles.push(t);
    }
  });

  shiftHistory.forEach((cut) => {
    const fechaISO =
      cut.fechaISO || String(cut.fecha || '').match(/(\d{4}-\d{2}-\d{2})/)?.[1] || '';
    if (!fechaISO) return;
    const bucket = ensureDay(fechaISO, false);
    (cut.detalles || []).forEach((d) => {
      if (d.tipo === 'gasto' || d.anulada) return;
      if (d.origen === 'Mostrador') {
        bucket.productosTotalMXN += Number(d.montoMXN) || 0;
        ingestConceptItems(bucket, d.concepto);
        bucket.detalles.push(d);
      } else if (/visita|gu[ií]a|pase/i.test(d.concepto || '')) {
        bucket.passesCount += 1;
        bucket.passesTotalMXN += Number(d.montoMXN) || 0;
        bucket.detalles.push(d);
      }
    });
  });

  return [...byDay.values()]
    .filter((d) => d.productosTotalMXN > 0 || d.passesTotalMXN > 0 || d.detalles.length > 0)
    .sort((a, b) => b.fechaISO.localeCompare(a.fechaISO))
    .map((d) => ({
      fechaISO: d.fechaISO,
      isOpen: d.isOpen,
      productosResumen:
        d.productosMap.size > 0
          ? [...d.productosMap.entries()].map(([name, qty]) => `${qty}× ${name}`).join(', ')
          : 'Sin ventas de mostrador',
      productosTotalMXN: d.productosTotalMXN,
      passesCount: d.passesCount,
      passesTotalMXN: d.passesTotalMXN,
      detalles: d.detalles,
    }));
}

export const DEFAULT_USB_PORTS = [
  { port: 'AUTO', hardwareDetected: true, label: 'AUTO (Detección automática USB)' },
  { port: 'COM1', hardwareDetected: false, label: 'COM1' },
  { port: 'COM2', hardwareDetected: false, label: 'COM2' },
  { port: 'COM3', hardwareDetected: true, label: 'COM3' },
  { port: 'COM4', hardwareDetected: false, label: 'COM4' },
  { port: 'COM5', hardwareDetected: false, label: 'COM5' },
  { port: 'COM6', hardwareDetected: false, label: 'COM6' },
  { port: 'COM7', hardwareDetected: false, label: 'COM7' },
  { port: 'COM8', hardwareDetected: false, label: 'COM8' },
  { port: 'COM9', hardwareDetected: false, label: 'COM9' },
  { port: 'COM10', hardwareDetected: false, label: 'COM10' },
];

export function saveUsbReaderPort(state, { puerto, conectado, estado, ultimaPruebaAt, mensaje }) {
  const cleanPort = String(puerto || '').trim().slice(0, 40) || 'AUTO';
  const prevUsb = state.gymConfig?.usbReader || {};
  const nextUsb = {
    puerto: cleanPort,
    conectado: conectado !== undefined ? Boolean(conectado) : prevUsb.conectado !== false,
    estado: estado || (conectado === false ? 'sin_respuesta' : prevUsb.estado || 'conectado'),
    ultimaPruebaAt: ultimaPruebaAt !== undefined ? ultimaPruebaAt : prevUsb.ultimaPruebaAt || null,
    mensaje:
      typeof mensaje === 'string'
        ? mensaje
        : `Puerto guardado: ${cleanPort}. Presiona "Probar lector" para verificar respuesta.`,
  };

  return {
    state: {
      ...state,
      gymConfig: {
        ...state.gymConfig,
        usbReader: nextUsb,
      },
      auditTrail: appendAudit(state.auditTrail, {
        actor: getActiveUser(state).nombre,
        accion: 'CONFIG_USB_HUELLA',
        detalle: `Puerto USB lector huella: ${cleanPort}`,
      }),
    },
    message: `Puerto USB guardado: ${cleanPort}.`,
    usbReader: nextUsb,
  };
}

export function testUsbReaderConnection(state, { puerto, backendResult } = {}) {
  const cleanPort =
    String(puerto || state.gymConfig?.usbReader?.puerto || 'DigitalPersona U.are.U 4500')
      .trim()
      .slice(0, 40) || 'DigitalPersona U.are.U 4500';

  const conectado = Boolean(backendResult?.ok && backendResult?.conectado);
  const estado = conectado ? 'conectado' : 'sin_respuesta';
  const resolvedPort = conectado ? backendResult.puerto || cleanPort : cleanPort;
  const mensaje = conectado
    ? backendResult.mensaje || `Lector DigitalPersona conectado (${resolvedPort}) ✓.`
    : backendResult?.error?.message ||
      backendResult?.mensaje ||
      'No se pudo conectar con el lector DigitalPersona.';

  const nextUsb = {
    puerto: resolvedPort,
    conectado,
    estado,
    modoSimulacion: false,
    ultimaPruebaAt: new Date().toISOString(),
    mensaje,
  };

  return {
    state: {
      ...state,
      gymConfig: {
        ...state.gymConfig,
        usbReader: nextUsb,
      },
      auditTrail: appendAudit(state.auditTrail, {
        actor: getActiveUser(state).nombre,
        accion: conectado ? 'TEST_USB_OK' : 'TEST_USB_FAIL',
        detalle: `${resolvedPort} — ${mensaje}`,
      }),
    },
    message: mensaje,
    usbReader: nextUsb,
  };
}

export function saveManualCoachRoutine(
  state,
  { id, memberId, titulo, dayKey, coachNombre, bloques = [], guardarComoPlantilla = false, authorizedCoachSession = null }
) {
  if (!authorizedCoachSession?.id) {
    assertCoachOrAdmin(state, 'armar rutinas manuales del Coach');
  }
  if (!Array.isArray(bloques) || bloques.length === 0) {
    throw new Error('Agrega al menos un bloque de ejercicios.');
  }

  const activeUser = getActiveUser(state);
  const cleanCoach =
    String(coachNombre || '').trim() ||
    (activeUser.rol === 'Coach' ? activeUser.nombre : state.gymConfig?.coachPrincipal || activeUser.nombre);
  const cleanTitle = String(titulo || '').trim() || 'Rutina personalizada del Coach';
  const machineById = new Map((state.machines || []).map((m) => [m.id, m]));

  const cleanBlocks = bloques.map((blk, idx) => {
    const tipo = BLOCK_TYPE_LABELS[blk.tipo] ? blk.tipo : 'individual';
    const items = Array.isArray(blk.ejercicios) ? blk.ejercicios : [];

    if (tipo === 'individual' && items.length < 1) {
      throw new Error('Cada ejercicio individual requiere 1 máquina activa.');
    }
    if (tipo === 'biserie' && items.length !== 2) {
      throw new Error('Cada Biserie debe tener exactamente 2 ejercicios.');
    }
    if (tipo === 'triserie' && items.length !== 3) {
      throw new Error('Cada Triserie debe tener exactamente 3 ejercicios.');
    }
    if (tipo === 'circuito' && items.length < 4) {
      throw new Error('Cada Circuito debe tener 4 o más ejercicios.');
    }

    const cleanEjercicios = items.map((item) => {
      const mId = item.machineId || item.id;
      const machine = machineById.get(mId);
      if (!machine) {
        throw new Error(`La máquina seleccionada (${mId}) no existe en el inventario.`);
      }
      const disp = machine.unidadesDisponibles ?? machine.unidadesTotales ?? 1;
      if (machine.estado !== 'activa' || Number(disp) <= 0) {
        throw new Error(
          `La máquina "${machine.nombre}" está inactiva o sin unidades disponibles.`
        );
      }
      return {
        machineId: machine.id,
        machineNombre: machine.nombre,
        grupoMuscular: machine.grupoMuscular,
      };
    });

    return {
      id: blk.id || `BLK-${Date.now().toString().slice(-4)}-${idx + 1}`,
      tipo,
      series: Math.max(1, Number(blk.series) || 3),
      reps: String(blk.reps || '10–12 reps').trim() || '10–12 reps',
      descansoSeg: Math.max(0, Number(blk.descansoSeg) || 60),
      ejercicios: cleanEjercicios,
    };
  });

  const manualObj = {
    id: id || `RUT-MAN-${Date.now().toString().slice(-6)}`,
    titulo: cleanTitle,
    dayKey: dayKey || null,
    coachNombre: cleanCoach,
    updatedAt: new Date().toISOString(),
    bloques: cleanBlocks,
  };

  let nextMembers = state.members;
  let targetMemberName = '';
  if (memberId) {
    const found = state.members.find((m) => m.id === memberId);
    if (!found) throw new Error('Socio no encontrado.');
    targetMemberName = found.nombre;
    nextMembers = state.members.map((m) =>
      m.id === memberId
        ? { ...m, rutinaManual: manualObj, coachAsignado: cleanCoach }
        : m
    );
  }

  let nextTemplates = Array.isArray(state.gymConfig?.plantillasManualesCoach)
    ? [...state.gymConfig.plantillasManualesCoach]
    : [];
  if (guardarComoPlantilla || !memberId) {
    const idx = nextTemplates.findIndex((p) => p.id === manualObj.id);
    if (idx >= 0) nextTemplates[idx] = manualObj;
    else nextTemplates.unshift(manualObj);
    nextTemplates = nextTemplates.slice(0, 30);
  }

  const nextState = {
    ...state,
    members: nextMembers,
    gymConfig: {
      ...state.gymConfig,
      plantillasManualesCoach: nextTemplates,
    },
    auditTrail: appendAudit(state.auditTrail, {
      actor: cleanCoach,
      accion: 'RUTINA_COACH_MANUAL',
      detalle: `${cleanTitle} (${cleanBlocks.length} bloques)${
        targetMemberName ? ` → ${targetMemberName}` : ' (Plantilla Coach)'
      }`,
    }),
  };

  return {
    state: {
      ...nextState,
      lastCheckinDisplay: refreshLastCheckinRoutine(nextState, nextState.machines),
    },
    message: targetMemberName
      ? `Rutina del Coach "${cleanTitle}" guardada para ${targetMemberName}.`
      : `Plantilla del Coach "${cleanTitle}" guardada.`,
    rutinaManual: manualObj,
  };
}

export function generateUniqueHuellaId(members = []) {
  const used = new Set(
    (members || [])
      .filter((m) => m.huellaId)
      .map((m) => String(m.huellaId).trim().toLowerCase())
  );
  let candidate = `FP-${Math.floor(100 + Math.random() * 899)}`;
  while (used.has(candidate.toLowerCase())) {
    candidate = `FP-${Math.floor(1000 + Math.random() * 8999)}`;
  }
  return candidate;
}

export function registerMemberFingerprint(
  state,
  {
    memberId,
    huellaId,
    puertoUsb,
    huellaTemplate,
    huellaFpHash,
    huellaFormat,
    slot = 'auto',
    fingerLabel = '',
  }
) {
  const member = state.members.find((m) => m.id === memberId);
  if (!member) {
    throw new Error('Socio no encontrado para registrar huella.');
  }

  const others = state.members.filter((m) => m.id !== memberId);
  const rawHuella = typeof huellaId === 'string' && huellaId.trim() ? huellaId.trim() : '';
  const cleanHuella =
    rawHuella && rawHuella.toUpperCase() !== 'ACTIVA' ? rawHuella : memberId;
  if (!cleanHuella) {
    throw new Error('No se recibió una huella válida desde el lector DigitalPersona.');
  }

  const dup = others.find(
    (m) =>
      String(m.huellaId || '').toLowerCase() === cleanHuella.toLowerCase() &&
      String(m.huellaId || '').toUpperCase() !== 'ACTIVA'
  );
  if (dup) {
    throw new Error(`La huella "${cleanHuella}" ya está registrada en ${dup.nombre}.`);
  }

  const existingPrimaryTpl = String(member.huellaTemplate || member.fingerprint_template || '').trim();
  const useAltSlot =
    slot === 'alt' ||
    (slot !== 'primary' &&
      Boolean(existingPrimaryTpl) &&
      Boolean(huellaTemplate) &&
      existingPrimaryTpl !== String(huellaTemplate).trim());

  const resolvedLabel =
    String(fingerLabel || '').trim() || (useAltSlot ? 'Alternativa' : 'Principal');
  const nowIso = new Date().toISOString();
  const fpRecord = huellaTemplate
    ? {
        id: `fp-${memberId}-${Date.now()}`,
        gym_id: member.gym_id || state.gymConfig?.gym_id || DEFAULT_GYM_ID,
        member_id: String(memberId),
        fingerprint_id: useAltSlot ? member.fingerprint_id || member.huellaId || cleanHuella : cleanHuella,
        fingerprint_template: String(huellaTemplate).trim(),
        finger_label: resolvedLabel,
        created_at: nowIso,
        updated_at: nowIso,
      }
    : null;

  const portUsed =
    typeof puertoUsb === 'string' && puertoUsb.trim()
      ? puertoUsb.trim()
      : state.gymConfig?.usbReader?.puerto || 'DigitalPersona U.are.U 4500';

  const prevGlobalFps = Array.isArray(state.memberFingerprints) ? state.memberFingerprints : [];
  const nextGlobalFps = fpRecord
    ? [
        ...prevGlobalFps.filter(
          (f) => !(String(f.member_id) === String(memberId) && f.fingerprint_template === fpRecord.fingerprint_template)
        ),
        fpRecord,
      ]
    : prevGlobalFps;

  return {
    state: {
      ...state,
      memberFingerprints: nextGlobalFps,
      members: state.members.map((m) => {
        if (m.id !== memberId) return m;
        const prevMemberFps = Array.isArray(m.memberFingerprints) ? m.memberFingerprints : [];
        const nextMemberFps = fpRecord
          ? [
              ...prevMemberFps.filter((f) => f.fingerprint_template !== fpRecord.fingerprint_template),
              fpRecord,
            ]
          : prevMemberFps;
        return {
          ...m,
          huellaId: useAltSlot ? (m.huellaId || m.fingerprint_id || cleanHuella) : cleanHuella,
          fingerprint_id: useAltSlot ? (m.fingerprint_id || m.huellaId || cleanHuella) : cleanHuella,
          ...(huellaTemplate
            ? useAltSlot
              ? {
                  huellaTemplateAlt: huellaTemplate,
                  fingerprint_template_alt: huellaTemplate,
                }
              : {
                  huellaTemplate,
                  fingerprint_template: huellaTemplate,
                }
            : {}),
          memberFingerprints: nextMemberFps,
          ...(huellaFpHash ? { huellaFpHash } : {}),
          ...(huellaFormat ? { huellaFormat } : {}),
          updated_at: nowIso,
          huellaRegistradaAt: nowIso,
          huellaPuertoUsb: portUsed,
        };
      }),
      auditTrail: appendAudit(state.auditTrail, {
        actor: getActiveUser(state).nombre,
        accion: 'HUELLA_REGISTRADA',
        detalle: `${member.nombre} (${member.id}) · Huella ${cleanHuella} [${resolvedLabel}] (${portUsed})`,
      }),
    },
    message: useAltSlot
      ? `2da huella alternativa registrada para ${member.nombre}.`
      : `Huella ${cleanHuella} registrada para ${member.nombre}.`,
    huellaId: cleanHuella,
    slotUsed: useAltSlot ? 'alt' : 'primary',
    fpRecord,
  };
}

export function saveTurnstileUsbConfig(state, { puerto, baudRate, ventanaSegundos }) {
  const cleanPort = String(puerto || '').trim().slice(0, 40) || 'AUTO';
  const cleanBaud = Math.max(
    300,
    Math.round(Number(baudRate ?? state.gymConfig?.turnstileUsb?.baudRate) || 9600)
  );
  const cleanSeconds = Math.min(30, Math.max(1, Math.round(Number(ventanaSegundos) || 5)));

  const nextTurn = {
    ...(state.gymConfig?.turnstileUsb || {}),
    puerto: cleanPort,
    baudRate: cleanBaud,
    ventanaSegundos: cleanSeconds,
    conectado: false,
    estado: 'sin_probar',
    modoSimulacion: false,
    mensaje: `Puerto ${cleanPort} (${cleanBaud} baud · ${cleanSeconds}s) guardado. Presiona Probar apertura para verificar hardware.`,
  };

  return {
    state: {
      ...state,
      gymConfig: {
        ...state.gymConfig,
        turnstileUsb: nextTurn,
      },
      auditTrail: appendAudit(state.auditTrail, {
        actor: getActiveUser(state).nombre,
        accion: 'CONFIG_TORNIQUETE_USB',
        detalle: `Torniquete USB: ${cleanPort} @ ${cleanBaud} baud · Apertura ${cleanSeconds}s`,
      }),
    },
    message: `Configuración del torniquete guardada (${cleanPort} · ${cleanBaud} baud · ${cleanSeconds}s).`,
    turnstileUsb: nextTurn,
  };
}

export function testTurnstileUsbConnection(
  state,
  { puerto, baudRate, ventanaSegundos, backendResult } = {}
) {
  const cleanPort =
    String(puerto || state.gymConfig?.turnstileUsb?.puerto || 'AUTO')
      .trim()
      .slice(0, 40) || 'AUTO';
  const cleanBaud = Math.max(
    300,
    Math.round(Number(baudRate ?? state.gymConfig?.turnstileUsb?.baudRate) || 9600)
  );
  const cleanSeconds = Math.min(
    30,
    Math.max(
      1,
      Math.round(
        Number(ventanaSegundos ?? state.gymConfig?.turnstileUsb?.ventanaSegundos) || 5
      )
    )
  );

  let conectado = false;
  let estado = 'sin_respuesta';
  let mensaje = '';
  let resolvedPort = cleanPort;

  if (backendResult && backendResult.ok) {
    conectado = true;
    estado = 'conectado';
    resolvedPort = backendResult.puerto || cleanPort;
    mensaje = backendResult.mensaje || `Torniquete abierto en ${resolvedPort} ✓`;
  } else if (backendResult && backendResult.ok === false) {
    conectado = false;
    estado = 'sin_respuesta';
    mensaje =
      backendResult.error?.message ||
      backendResult.mensaje ||
      `No se pudo abrir el puerto ${cleanPort}.`;
  } else {
    conectado = false;
    estado = 'sin_respuesta';
    mensaje = `Servidor local (server/) desconectado: no se puede abrir el puerto COM físico (${cleanPort}).`;
  }

  const nextTurn = {
    puerto: resolvedPort,
    baudRate: cleanBaud,
    ventanaSegundos: cleanSeconds,
    conectado,
    estado,
    modoSimulacion: false,
    ultimaPruebaAt: new Date().toISOString(),
    mensaje,
  };

  return {
    state: {
      ...state,
      gymConfig: {
        ...state.gymConfig,
        turnstileUsb: nextTurn,
      },
      auditTrail: appendAudit(state.auditTrail, {
        actor: getActiveUser(state).nombre,
        accion: conectado ? 'TEST_TORNIQUETE_OK' : 'TEST_TORNIQUETE_FAIL',
        detalle: `${resolvedPort} @ ${cleanBaud} (${cleanSeconds}s) — ${mensaje}`,
      }),
    },
    message: mensaje,
    turnstileUsb: nextTurn,
  };
}

export function getTurnstileBadgeInfo(turnstileUsb = {}) {
  const port = turnstileUsb?.puerto || 'AUTO';
  const connected = turnstileUsb?.estado === 'conectado' && turnstileUsb?.conectado === true;
  const isError = turnstileUsb?.estado === 'sin_respuesta';

  return {
    connected,
    isError,
    port,
    label: connected
      ? `Torniquete: ${port} ✓`
      : isError
      ? 'Torniquete: Sin respuesta'
      : 'Torniquete: Sin probar',
  };
}

export function filterCollectionByGymId(list = [], gymId = DEFAULT_GYM_ID) {
  if (!Array.isArray(list)) return [];
  const isRootDefault =
    gymId === DEFAULT_GYM_ID || gymId === 'default' || gymId === 'black-horse';
  return list.filter((item) => {
    const itemGym = item?.gym_id || DEFAULT_GYM_ID;
    if (itemGym === gymId) return true;
    return isRootDefault && (itemGym === 'default' || itemGym === 'black-horse' || itemGym === DEFAULT_GYM_ID);
  });
}

export function createMemberPaymentNotice(
  state,
  {
    memberId,
    memberNombre = '',
    telefono = '',
    cuandoPaga = 'Hoy',
    horaLlegada = '18:00',
    metodoPago = 'Efectivo',
    tarifa = 'Mensualidad',
    id,
    createdAt,
  }
) {
  const gymId = state.gymConfig?.gym_id || DEFAULT_GYM_ID;
  const member = (state.members || []).find(
    (m) => m.id === memberId && (m.gym_id || DEFAULT_GYM_ID) === gymId
  );
  if (!member && !memberId) {
    throw new Error('Socio no encontrado en este gimnasio para registrar aviso de pago.');
  }

  const alreadyPending = (state.paymentNotices || []).some(
    (n) =>
      (n.gym_id || DEFAULT_GYM_ID) === gymId &&
      n.memberId === (member?.id || memberId) &&
      n.estado === 'pendiente'
  );
  if (alreadyPending) {
    throw new Error('Ya tienes un aviso pendiente de confirmación en recepción.');
  }

  const activePlans =
    (Array.isArray(state.membershipPlans) && state.membershipPlans.length > 0
      ? state.membershipPlans
      : state.gymConfig?.membershipPlans) || [];
  const matchedPlan = resolveMembershipPlan(tarifa || 'Mensualidad General', activePlans);
  const cleanTarifa = matchedPlan?.name || (tarifa === 'Semana' ? 'Semana' : 'Mensualidad General');
  const cleanMethod = metodoPago === 'Transferencia' ? 'Transferencia' : 'Efectivo';
  const prices = {
    ...(state.gymConfig?.preciosPlanes || MEMBERSHIP_RATES),
    ...buildPricesMapFromPlans(activePlans),
  };
  const montoMXN =
    Number(matchedPlan?.price ?? prices[cleanTarifa] ?? prices[tarifa]) ||
    (cleanTarifa === 'Semana' ? 260 : 0);
  const nowIso = createdAt || new Date().toISOString();
  const displayNombre = member?.nombre || memberNombre || 'Socio';

  const notice = {
    id: id || `AVP-${Date.now().toString().slice(-6)}`,
    gym_id: gymId,
    memberId: member?.id || memberId,
    memberNombre: displayNombre,
    telefono: member?.telefono || telefono || '',
    cuandoPaga: String(cuandoPaga || 'Hoy').trim().slice(0, 40) || 'Hoy',
    horaLlegada: String(horaLlegada || '18:00').trim().slice(0, 20) || '18:00',
    metodoPago: cleanMethod,
    tarifa: cleanTarifa,
    montoMXN,
    estado: 'pendiente',
    createdAt: nowIso,
    updated_at: nowIso,
  };

  return {
    state: {
      ...state,
      paymentNotices: [notice, ...(state.paymentNotices || [])],
      auditTrail: appendAudit(state.auditTrail, {
        actor: `${displayNombre} (Portal)`,
        accion: 'AVISO_PAGO_PENDIENTE',
        detalle: `${cleanTarifa} ${formatMXN(montoMXN)} (${cleanMethod}) · ${notice.cuandoPaga} ${notice.horaLlegada}`,
      }),
    },
    message: `Aviso enviado a recepción: pasarás ${notice.cuandoPaga} a las ${notice.horaLlegada} (${cleanMethod}).`,
    notice,
  };
}

export function confirmMemberPaymentNotice(state, { noticeId }) {
  const gymId = state.gymConfig?.gym_id || DEFAULT_GYM_ID;
  const notice = (state.paymentNotices || []).find(
    (n) => n.id === noticeId && (n.gym_id || DEFAULT_GYM_ID) === gymId
  );
  if (!notice) {
    throw new Error('Aviso de pago no encontrado.');
  }
  if (notice.estado === 'confirmado') {
    throw new Error('Este aviso ya fue confirmado.');
  }

  const paid = registerMemberPayment(state, {
    memberId: notice.memberId,
    feeType: notice.tarifa || 'Mensualidad',
    amount: notice.montoMXN,
    method: notice.metodoPago || 'Efectivo',
  });

  const actor = getActiveUser(state).nombre;
  const nowIso = new Date().toISOString();
  const nextNotices = (paid.state.paymentNotices || []).map((n) =>
    n.id === noticeId
      ? { ...n, estado: 'confirmado', confirmedAt: nowIso, confirmedBy: actor }
      : n
  );

  return {
    state: {
      ...paid.state,
      paymentNotices: nextNotices,
    },
    message: `Pago confirmado (${formatMXN(notice.montoMXN)}) y membresía renovada para ${notice.memberNombre}.`,
    notice: nextNotices.find((n) => n.id === noticeId),
  };
}

export function cancelMemberPaymentNotice(state, { noticeId }) {
  const gymId = state.gymConfig?.gym_id || DEFAULT_GYM_ID;
  const exists = (state.paymentNotices || []).some(
    (n) => n.id === noticeId && (n.gym_id || DEFAULT_GYM_ID) === gymId
  );
  if (!exists) {
    throw new Error('Aviso de pago no encontrado.');
  }
  return {
    state: {
      ...state,
      paymentNotices: (state.paymentNotices || []).map((n) =>
        n.id === noticeId
          ? { ...n, estado: 'cancelado', cancelledAt: new Date().toISOString() }
          : n
      ),
    },
    message: 'Aviso de pago rechazado.',
  };
}

export function confirmAllMemberPaymentNotices(state) {
  const gymId = state.gymConfig?.gym_id || DEFAULT_GYM_ID;
  const pendingList = (state.paymentNotices || []).filter(
    (n) => (n.gym_id || DEFAULT_GYM_ID) === gymId && n.estado === 'pendiente'
  );
  if (pendingList.length === 0) {
    throw new Error('No hay avisos pendientes por confirmar.');
  }

  let workingState = state;
  const confirmedNotices = [];
  for (const notice of pendingList) {
    try {
      const res = confirmMemberPaymentNotice(workingState, { noticeId: notice.id });
      workingState = res.state;
      if (res.notice) confirmedNotices.push(res.notice);
    } catch {
      // Skip invalid/missing member notice cleanly without aborting remaining valid ones
    }
  }

  return {
    state: workingState,
    confirmedNotices,
    message: `${confirmedNotices.length} aviso(s) aprobados y cobrados en Caja.`,
  };
}

export function recordMemberDailyWeight(
  state,
  { memberId, pesoKg, estaturaCm, fecha = toISODate() }
) {
  const gymId = state.gymConfig?.gym_id || DEFAULT_GYM_ID;
  const weightVal = Number(pesoKg);
  if (!Number.isFinite(weightVal) || weightVal < 25 || weightVal > 350) {
    throw new Error('Ingresa un peso válido entre 25 kg y 350 kg.');
  }
  const roundedKg = Math.round(weightVal * 10) / 10;
  const heightVal =
    estaturaCm !== undefined && estaturaCm !== '' && estaturaCm !== null
      ? Number(estaturaCm)
      : null;
  if (heightVal !== null && (!Number.isFinite(heightVal) || heightVal < 100 || heightVal > 250)) {
    throw new Error('Ingresa una estatura válida entre 100 cm y 250 cm.');
  }

  const nowIso = new Date().toISOString();
  const entry = { fecha, pesoKg: roundedKg, updated_at: nowIso };
  let updatedMember = null;

  const nextMembers = (state.members || []).map((m) => {
    if (m.id !== memberId || (m.gym_id || DEFAULT_GYM_ID) !== gymId) return m;
    const prevHist = Array.isArray(m.pesoHistorial) ? m.pesoHistorial : [];
    const nextHist = [
      ...prevHist.filter((item) => item.fecha !== fecha),
      entry,
    ]
      .sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)))
      .slice(-180);
    updatedMember = {
      ...m,
      ...(heightVal !== null ? { estaturaCm: Math.round(heightVal) } : {}),
      pesoHistorial: nextHist,
      updated_at: nowIso,
    };
    return updatedMember;
  });

  return {
    state: {
      ...state,
      members: nextMembers,
    },
    member: updatedMember,
    entry,
    message: `Peso de hoy (${roundedKg} kg) guardado.`,
  };
}

export function toggleMemberRestDay(state, { memberId, fecha = toISODate() }) {
  if (!memberId || !/^\d{4}-\d{2}-\d{2}$/.test(String(fecha || ''))) {
    throw new Error('Selecciona un socio y fecha válidos para el día de descanso.');
  }
  const gymId = state.gymConfig?.gym_id || DEFAULT_GYM_ID;
  let updatedMember = null;
  let isRestDay = false;
  const nowIso = new Date().toISOString();

  const nextMembers = (state.members || []).map((m) => {
    if (m.id !== memberId || (m.gym_id || DEFAULT_GYM_ID) !== gymId) return m;
    const prevRest = Array.isArray(m.diasDescanso) ? m.diasDescanso : [];
    const exists = prevRest.includes(fecha);
    const nextRest = exists
      ? prevRest.filter((d) => d !== fecha)
      : [...prevRest, fecha].sort().slice(-90);
    isRestDay = !exists;
    updatedMember = {
      ...m,
      diasDescanso: nextRest,
      updated_at: nowIso,
    };
    return updatedMember;
  });

  if (!updatedMember) {
    throw new Error('Socio no encontrado para actualizar descanso.');
  }

  return {
    state: {
      ...state,
      members: nextMembers,
    },
    member: updatedMember,
    isRestDay,
    message: isRestDay
      ? `Día de descanso marcado (${fecha}). No contará como falta.`
      : `Día de descanso removido (${fecha}).`,
  };
}

export function setCashRegisterShift(state, turno) {
  const cleanShift = normalizeShiftLabel(turno) || detectShiftFromDate();
  return {
    state: {
      ...state,
      currentShift: cleanShift,
    },
    turno: cleanShift,
    message: `Turno activo en Caja: ${cleanShift}.`,
  };
}

export function recordMemberExerciseLog(
  state,
  { memberId, fecha = toISODate(), diaKey = 'lunes', ejercicio, grupoMuscular = '', status = 'hecho' }
) {
  const cleanEx = String(ejercicio || '').trim();
  if (!cleanEx) {
    throw new Error('Nombre del ejercicio obligatorio.');
  }
  const cleanStatus = ['hecho', 'saltado', 'pendiente'].includes(status) ? status : 'hecho';
  const gymId = state.gymConfig?.gym_id || DEFAULT_GYM_ID;
  const nowIso = new Date().toISOString();
  const canonicalMuscle = normalizeCanonicalMuscleGroup(grupoMuscular, cleanEx);

  let updatedMember = null;
  const nextMembers = (state.members || []).map((m) => {
    if (m.id !== memberId || (m.gym_id || DEFAULT_GYM_ID) !== gymId) return m;
    const prevLogs = Array.isArray(m.exerciseLogs) ? [...m.exerciseLogs] : [];
    const filtered = prevLogs.filter(
      (item) => !(item.fecha === fecha && item.diaKey === diaKey && item.ejercicio === cleanEx)
    );
    if (cleanStatus !== 'pendiente') {
      filtered.unshift({
        uuid: `exlog-${Date.now().toString().slice(-6)}`,
        fecha,
        diaKey,
        ejercicio: cleanEx,
        grupoMuscular: canonicalMuscle,
        status: cleanStatus,
        updated_at: nowIso,
      });
    }
    const baseRoutine = m.routine && typeof m.routine === 'object' ? m.routine : {};
    const prevDayEntry = baseRoutine.completedDays?.[fecha];
    const nextCompletedDays = {
      ...(baseRoutine.completedDays && typeof baseRoutine.completedDays === 'object'
        ? baseRoutine.completedDays
        : {}),
      [fecha]:
        prevDayEntry?.status === 'completed'
          ? prevDayEntry
          : {
              dayKey: diaKey,
              status: 'in_progress',
              updatedAt: nowIso,
            },
    };
    const nextRoutine = {
      ...baseRoutine,
      ...(cleanStatus === 'hecho' ? { lastWorkoutCompletedAt: nowIso } : {}),
      activeSessionDate: prevDayEntry?.status === 'completed' ? null : fecha,
      completedDays: nextCompletedDays,
    };

    updatedMember = {
      ...m,
      exerciseLogs: filtered.slice(0, 300),
      routine: nextRoutine,
      ...(cleanStatus === 'hecho'
        ? {
            last_workout_completed_at: nowIso,
            lastWorkoutCompletedAt: nowIso,
          }
        : {}),
      updated_at: nowIso,
    };
    return updatedMember;
  });

  return {
    state: {
      ...state,
      members: nextMembers,
    },
    member: updatedMember,
    message:
      cleanStatus === 'hecho'
        ? `${cleanEx} marcado como Hecho ✓`
        : cleanStatus === 'saltado'
        ? `${cleanEx} marcado como Saltado ✕`
        : `${cleanEx} restaurado`,
  };
}

export function submitMemberFrequencyRequest(
  state,
  {
    memberId,
    muscle,
    frequency = 2,
    autoApply = false,
    nota = '',
    coachId = '',
    coach_id = '',
    coachName = '',
    coach_name = '',
  }
) {
  const gymId = state.gymConfig?.gym_id || DEFAULT_GYM_ID;
  const member = (state.members || []).find(
    (m) => m.id === memberId && (m.gym_id || DEFAULT_GYM_ID) === gymId
  );
  if (!member) {
    throw new Error('Socio no encontrado.');
  }
  const evaluation = evaluateFrequencyAdjustment({
    muscle,
    targetFrequency: frequency,
    daysPerWeek: member.diasPorSemana || 5,
    existingSchedule: member.rutinaSemanal || {},
    sexo: member.sexo || 'hombre',
  });

  if (autoApply && !evaluation.canAutoApply) {
    throw new Error(evaluation.warning);
  }

  const nowIso = new Date().toISOString();
  if (autoApply) {
    const nextMembers = (state.members || []).map((m) =>
      m.id === member.id
        ? {
            ...m,
            rutinaSemanal: {
              ...(m.rutinaSemanal || {}),
              ...evaluation.schedulePatch,
            },
            frequencyPlan: {
              muscle: evaluation.muscle,
              frequency: evaluation.frequency,
              appliedAt: nowIso,
              approvedBy: 'Auto-ajuste Portal',
            },
            updated_at: nowIso,
          }
        : m
    );
    return {
      state: {
        ...state,
        members: nextMembers,
        auditTrail: appendAudit(state.auditTrail, {
          actor: member.nombre,
          accion: 'FRECUENCIA_AUTO_APLICADA',
          detalle: `${member.nombre} ajustó ${evaluation.muscle} a F${evaluation.frequency}`,
        }),
      },
      autoApplied: true,
      evaluation,
      member: nextMembers.find((m) => m.id === member.id),
      message: `Frecuencia F${evaluation.frequency} en ${evaluation.muscle} aplicada a tu rutina.`,
    };
  }

  const duplicate = (state.frequencyRequests || []).find(
    (r) =>
      (r.gym_id || DEFAULT_GYM_ID) === gymId &&
      r.memberId === member.id &&
      r.muscle === evaluation.muscle &&
      r.estado === 'pendiente'
  );
  if (duplicate) {
    throw new Error(`Ya enviaste una solicitud pendiente para ${evaluation.muscle}.`);
  }

  const memberPhone = String(member.telefono || member.phone || '').trim();
  const requestType = `Frecuencia ${evaluation.frequency} · ${evaluation.muscle}`;
  const cleanNotes = String(nota || '').trim();
  const coachIdVal = String(coachId || coach_id || '').trim();
  const coachNameVal = String(
    coachName || coach_name || member.coachAsignado || 'Coach General'
  ).trim();
  const requestRecord = {
    id: `FREQ-${Date.now().toString().slice(-5)}`,
    uuid: `freq-${Date.now().toString().slice(-6)}`,
    gym_id: gymId,
    memberId: member.id,
    member_id: member.id,
    memberNombre: member.nombre,
    member_name: member.nombre,
    memberPhone,
    member_phone: memberPhone,
    coachId: coachIdVal,
    coach_id: coachIdVal,
    coachName: coachNameVal,
    coach_name: coachNameVal,
    request_type: requestType,
    requestType,
    coachAsignado: coachNameVal,
    muscle: evaluation.muscle,
    frequency: evaluation.frequency,
    isLargeMuscle: evaluation.isLargeMuscle,
    warning: evaluation.warning || '',
    nota: cleanNotes,
    notes: cleanNotes,
    schedulePatch: evaluation.schedulePatch,
    estado: 'pendiente',
    status: 'pendiente',
    createdAt: nowIso,
    created_at: nowIso,
    updated_at: nowIso,
  };

  return {
    state: {
      ...state,
      frequencyRequests: [requestRecord, ...(state.frequencyRequests || [])],
      auditTrail: appendAudit(state.auditTrail, {
        actor: `${member.nombre} (Portal)`,
        accion: 'SOLICITUD_FRECUENCIA',
        detalle: `${evaluation.muscle} F${evaluation.frequency} · Coach ${requestRecord.coachAsignado}`,
      }),
    },
    autoApplied: false,
    evaluation,
    request: requestRecord,
    message: `Solicitud enviada a ${requestRecord.coachAsignado} para ${evaluation.muscle} (F${evaluation.frequency}).`,
  };
}

export function resolveMemberFrequencyRequest(
  state,
  { requestId, accion = 'aprobar', respuestaCoach = '', authorizedCoachSession = null }
) {
  if (!authorizedCoachSession?.id) {
    assertCoachOrAdmin(state, 'aprobar o rechazar ajustes de frecuencia');
  }
  const gymId = state.gymConfig?.gym_id || DEFAULT_GYM_ID;
  const target = (state.frequencyRequests || []).find(
    (r) => r.id === requestId && (r.gym_id || DEFAULT_GYM_ID) === gymId
  );
  if (!target) {
    throw new Error('Solicitud de frecuencia no encontrada.');
  }
  const cleanAccion = String(accion || 'aprobar').toLowerCase();
  const approve = cleanAccion === 'aprobar';
  const markEnProceso = cleanAccion === 'en_proceso' || cleanAccion === 'en proceso';
  const markAtendida = cleanAccion === 'atendida' || cleanAccion === 'atender';
  const nextStatus = approve
    ? 'aprobada'
    : markEnProceso
    ? 'en_proceso'
    : markAtendida
    ? 'atendida'
    : 'rechazada';
  const nowIso = new Date().toISOString();
  const actor = getActiveUser(state).nombre;

  const nextRequests = (state.frequencyRequests || []).map((r) =>
    r.id === requestId
      ? {
          ...r,
          estado: nextStatus,
          status: nextStatus,
          respuestaCoach: String(respuestaCoach || '').trim(),
          resolvedAt: nowIso,
          resolvedBy: actor,
          updated_at: nowIso,
        }
      : r
  );

  const nextMembers = approve
    ? (state.members || []).map((m) =>
        m.id === target.memberId
          ? {
              ...m,
              rutinaSemanal:
                target.schedulePatch && typeof target.schedulePatch === 'object'
                  ? { ...(m.rutinaSemanal || {}), ...target.schedulePatch }
                  : m.rutinaSemanal,
              frequencyPlan: {
                muscle: target.muscle,
                frequency: target.frequency,
                appliedAt: nowIso,
                approvedBy: actor,
              },
              updated_at: nowIso,
            }
          : m
      )
    : state.members;

  return {
    state: {
      ...state,
      members: nextMembers,
      frequencyRequests: nextRequests,
      auditTrail: appendAudit(state.auditTrail, {
        actor,
        accion: approve
          ? 'FRECUENCIA_APROBADA_COACH'
          : markAtendida
          ? 'SOLICITUD_COACH_ATENDIDA'
          : 'FRECUENCIA_RECHAZADA_COACH',
        detalle: `${target.memberNombre} · ${target.request_type || `${target.muscle} F${target.frequency}`}`,
      }),
    },
    request: nextRequests.find((r) => r.id === requestId),
    message: approve
      ? `Frecuencia F${target.frequency} en ${target.muscle} aprobada y aplicada para ${target.memberNombre}.`
      : markAtendida
      ? `Solicitud de ${target.memberNombre} marcada como Atendida.`
      : `Solicitud de ${target.memberNombre} rechazada.`,
  };
}

export function importBulkMembers(state, candidateRows = []) {
  if (!isManagerOrAdmin(state)) {
    throw new Error('Permiso denegado: solo Admin o Encargado puede importar socios masivamente.');
  }
  const gymId = state.gymConfig?.gym_id || DEFAULT_GYM_ID;
  const activePlans =
    (Array.isArray(state.membershipPlans) && state.membershipPlans.length > 0
      ? state.membershipPlans
      : state.gymConfig?.membershipPlans) || [];
  const configuredPrices = {
    ...(state.gymConfig?.preciosPlanes || MEMBERSHIP_RATES),
    ...buildPricesMapFromPlans(activePlans),
  };
  const today = toISODate();
  const nowIso = new Date().toISOString();
  const actor = getActiveUser(state).nombre;

  const existingPhones = new Set(
    (state.members || [])
      .filter((m) => (m.gym_id || DEFAULT_GYM_ID) === gymId)
      .map((m) => normalizarTelefono(m.telefono || ''))
      .filter(Boolean)
  );
  const existingNames = new Set(
    (state.members || [])
      .filter((m) => (m.gym_id || DEFAULT_GYM_ID) === gymId)
      .map((m) => String(m.nombre || '').trim().toLowerCase())
      .filter(Boolean)
  );
  const existingIds = new Set((state.members || []).map((m) => m.id));

  let seq = 100 + (state.members || []).length;
  const nextUniqueId = () => {
    seq += 1;
    while (existingIds.has(`SOC-${seq}`)) {
      seq += 1;
    }
    existingIds.add(`SOC-${seq}`);
    return `SOC-${seq}`;
  };

  const importedMembers = [];
  let skippedCount = 0;

  for (const item of candidateRows || []) {
    const raw = item?.memberPayload ? item.memberPayload : item;
    if (!raw || item?.valid === false) {
      skippedCount += 1;
      continue;
    }
    const cleanName = String(raw.nombre || '').trim();
    if (!cleanName || cleanName.length < 2) {
      skippedCount += 1;
      continue;
    }
    const cleanPhone = normalizarTelefono(raw.telefono || '');
    if (cleanPhone && existingPhones.has(cleanPhone)) {
      skippedCount += 1;
      continue;
    }
    if (!cleanPhone && existingNames.has(cleanName.toLowerCase())) {
      skippedCount += 1;
      continue;
    }

    const rawPlan = raw.tarifaHabitual || 'Mensualidad General';
    const matchedPlan = resolveMembershipPlan(rawPlan, activePlans);
    const plan = matchedPlan?.name || rawPlan;
    const resolvedBulkPrice = Number(
      matchedPlan?.price ?? configuredPrices[plan] ?? configuredPrices[rawPlan] ?? 0
    );
    const pin =
      typeof raw.pinPortal === 'string' && /^\d{4}$/.test(raw.pinPortal.trim())
        ? raw.pinPortal.trim()
        : cleanPhone.length >= 4
        ? cleanPhone.slice(-4)
        : generateRandomPortalPin();

    const expiry =
      typeof raw.fechaVencimiento === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.fechaVencimiento)
        ? raw.fechaVencimiento
        : computeMembershipExpiryISO(today, plan, matchedPlan?.duration_days || null, activePlans);

    const newMember = {
      id: raw.id && !existingIds.has(raw.id) ? raw.id : nextUniqueId(),
      gym_id: gymId,
      updated_at: nowIso,
      huellaId: String(raw.huellaId || '').trim(),
      pinPortal: pin,
      huellaTemplate: '',
      huellaFpHash: '',
      huellaFormat: '',
      huellaRegistradaAt: null,
      huellaPuertoUsb: null,
      nombre: cleanName,
      telefono: cleanPhone || '',
      fotoUrl: '',
      tarifaHabitual: plan,
      montoHabitualMXN:
        Number(raw.montoHabitualMXN) ||
        (Number.isFinite(resolvedBulkPrice) && resolvedBulkPrice > 0 ? resolvedBulkPrice : null),
      fechaInicioGym: today,
      fechaVencimiento: expiry,
      ultimoPagoFecha: today,
      renovacionesTotales: 1,
      ultimaVisita: 'Importado (Migración)',
      enPiso: false,
      objetivo: String(raw.objetivo || 'Ganar masa muscular').trim(),
      notasRecomendacion: String(raw.notasRecomendacion || '').trim().slice(0, 300),
      sexo: raw.sexo === 'mujer' ? 'mujer' : 'hombre',
      historialRutinas: [
        {
          mesNumero: 1,
          fecha: today,
          objetivo: String(raw.objetivo || 'Ganar masa muscular').trim(),
        },
      ],
      nivel: 'Intermedio',
      estaturaCm:
        Number(raw.estaturaCm) >= 100 && Number(raw.estaturaCm) <= 250
          ? Math.round(Number(raw.estaturaCm))
          : null,
      pesoHistorial: [],
      exerciseLogs: [],
    };

    if (cleanPhone) existingPhones.add(cleanPhone);
    existingNames.add(cleanName.toLowerCase());
    importedMembers.push(newMember);
  }

  return {
    state: {
      ...state,
      members: [...importedMembers, ...(state.members || [])],
      auditTrail: appendAudit(state.auditTrail, {
        actor,
        accion: 'IMPORTACION_MASIVA',
        detalle: `${importedMembers.length} socios importados, ${skippedCount} omitidos por duplicado/error.`,
      }),
    },
    importedCount: importedMembers.length,
    skippedCount,
    importedMembers,
    message: `${importedMembers.length} socios importados, ${skippedCount} omitidos por duplicado/error.`,
  };
}

/**
 * Crea una base de datos aislada por `gym_id` desde /jri-command (Consola del Fundador).
 */
export function createMasterGymDatabase(
  state,
  {
    nombreGym,
    ciudad = '',
    estadoRep = '',
    duenoNombre = '',
    telefono = '',
    email = '',
    plan = 'Pro Mensual',
    status = 'active',
    vigenciaISO = '',
  } = {}
) {
  const cleanName = String(nombreGym || '').trim();
  if (cleanName.length < 2) {
    throw new Error('Ingresa el nombre del gimnasio (mínimo 2 caracteres).');
  }

  const cleanPhone = normalizarTelefono(telefono || '') || '9710000000';
  const cleanEmail =
    normalizeEmail(email || '') ||
    `${cleanName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12) || 'gym'}@jso.mx`;
  const baseSlug = cleanName
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 22);
  const existingGyms = Array.isArray(state?.gyms) ? state.gyms : [];
  let candidateSlug = baseSlug || 'nuevo-gym';
  while (existingGyms.some((g) => (g.slug || '').toLowerCase() === candidateSlug)) {
    candidateSlug = `${baseSlug || 'gym'}-${Math.floor(10 + Math.random() * 89)}`;
  }
  let candidateId = `gym-${baseSlug || 'nuevo'}-${Math.floor(10 + Math.random() * 89)}`;
  while (existingGyms.some((g) => g.gym_id === candidateId)) {
    candidateId = `gym-${baseSlug || 'nuevo'}-${Math.floor(100 + Math.random() * 899)}`;
  }

  const today = toISODate();
  const cleanVigencia =
    /^\d{4}-\d{2}-\d{2}$/.test(String(vigenciaISO || ''))
      ? vigenciaISO
      : addDaysISO(today, 30);

  const normalizedStatus =
    status === 'suspended' ? 'suspended' : status === 'trial' ? 'trial' : 'active';

  const newGym = {
    gym_id: candidateId,
    id: candidateId,
    slug: candidateSlug,
    nombreGym: cleanName,
    ciudad: String(ciudad || '').trim(),
    estadoRep: String(estadoRep || '').trim(),
    duenoNombre: String(duenoNombre || cleanName).trim(),
    telefono: cleanPhone,
    email: cleanEmail,
    whatsappNumero: cleanPhone,
    plan: String(plan || 'Pro Mensual').trim(),
    vigenciaISO: cleanVigencia,
    status: normalizedStatus,
    activo: normalizedStatus !== 'suspended',
    suspended: normalizedStatus === 'suspended',
    hardwareConfig: createDefaultGymConfig().hardwareConfig,
    createdAt: today,
  };

  const baseCfg = createDefaultGymConfig();
  const scopedConfig = {
    ...baseCfg,
    gym_id: candidateId,
    slug: candidateSlug,
    nombreGym: cleanName,
    whatsappNumero: cleanPhone,
  };

  const starterStaff = DEFAULT_STAFF_USERS.map((u, idx) => ({
    ...u,
    id: `${u.id}-${candidateId.slice(-4)}-${idx}`,
    gym_id: candidateId,
    ...(u.rol === 'Admin'
      ? {
          nombre: newGym.duenoNombre || u.nombre,
          email: cleanEmail,
          telefono: cleanPhone,
          pin: '1010',
        }
      : {}),
  }));
  const starterProducts = DEFAULT_PRODUCTS.map((p) => ({ ...p, gym_id: candidateId }));
  const starterMachines = [];

  return {
    state: {
      ...state,
      gyms: [newGym, ...existingGyms],
      users: [...(state.users || []), ...starterStaff],
      products: [...(state.products || []), ...starterProducts],
      machines: [...(state.machines || []), ...starterMachines],
      auditTrail: appendAudit(state.auditTrail, {
        actor: 'JRI Command',
        accion: 'ALTA_GIMNASIO_MAESTRA',
        detalle: `Gimnasio "${cleanName}" (${candidateId}) provisionado con base aislada.`,
      }),
    },
    gym: newGym,
    scopedConfig,
    starterStaff,
    starterProducts,
    starterMachines,
    message: `Gimnasio "${cleanName}" (${candidateId}) creado correctamente.`,
  };
}

/** Activa o suspende en vivo el acceso de un gimnasio por su `gym_id`. */
export function toggleGymAccessStatus(state, gymId) {
  const existingGyms = Array.isArray(state?.gyms) ? state.gyms : [];
  const target = existingGyms.find((g) => g.gym_id === gymId);
  if (!target) {
    throw new Error('Gimnasio no encontrado.');
  }
  const nextActive = target.activo === false || Boolean(target.suspended) || target.status === 'suspended';
  const nextStatus = nextActive ? 'active' : 'suspended';
  const updatedGym = {
    ...target,
    status: nextStatus,
    activo: nextActive,
    suspended: !nextActive,
  };
  return {
    state: {
      ...state,
      gyms: existingGyms.map((g) => (g.gym_id === gymId ? updatedGym : g)),
      auditTrail: appendAudit(state.auditTrail, {
        actor: 'Admin Supremo',
        accion: nextActive ? 'ACTIVAR_GIMNASIO' : 'SUSPENDER_GIMNASIO',
        detalle: `${target.nombreGym} (${gymId}): ${nextActive ? 'ACTIVO' : 'SUSPENDIDO'}`,
      }),
    },
    gym: updatedGym,
    message: `${target.nombreGym} ahora está ${nextActive ? 'ACTIVO' : 'SUSPENDIDO'}.`,
  };
}

/** Actualiza estado (Activo / Prueba / Suspendido) y fecha de corte de un gimnasio. */
export function updateMasterGymStatusAndExpiry(state, { gymId, status, vigenciaISO } = {}) {
  const existingGyms = Array.isArray(state?.gyms) ? state.gyms : [];
  const target = existingGyms.find((g) => g.gym_id === gymId);
  const nextStatus =
    status === 'suspended' ? 'suspended' : status === 'trial' ? 'trial' : 'active';
  if (!target) {
    return { state, gym: null, message: 'Gimnasio no encontrado.' };
  }
  const updatedGym = {
    ...target,
    status: nextStatus,
    activo: nextStatus !== 'suspended',
    suspended: nextStatus === 'suspended',
    ...(vigenciaISO !== undefined ? { vigenciaISO } : {}),
  };
  return {
    state: {
      ...state,
      gyms: existingGyms.map((g) => (g.gym_id === gymId ? updatedGym : g)),
      auditTrail: appendAudit(state.auditTrail, {
        actor: 'Admin Supremo',
        accion: 'ACTUALIZAR_GIMNASIO_SAAS',
        detalle: `${target.nombreGym} (${gymId}) -> estado: ${nextStatus}${vigenciaISO ? `, corte: ${vigenciaISO}` : ''}`,
      }),
    },
    gym: updatedGym,
    message: `${target.nombreGym} actualizado (${nextStatus === 'trial' ? 'Prueba' : nextStatus === 'suspended' ? 'Suspendido' : 'Activo'}).`,
  };
}

/** Aprueba (creando su BD aislada) o rechaza una solicitud de ingreso en /jri-command. */
export function resolveMasterGymRequest(state, { requestId, action = 'approve' }) {
  const requests = Array.isArray(state?.gymRequests) ? state.gymRequests : [];
  const req = requests.find((r) => r.id === requestId);
  if (!req) {
    throw new Error('Solicitud no encontrada.');
  }

  if (action === 'reject') {
    return {
      state: {
        ...state,
        gymRequests: requests.map((r) =>
          r.id === requestId ? { ...r, estado: 'rechazada' } : r
        ),
        auditTrail: appendAudit(state.auditTrail, {
          actor: 'JRI Command',
          accion: 'SOLICITUD_RECHAZADA',
          detalle: `Solicitud ${req.id} (${req.nombreGym}) rechazada.`,
        }),
      },
      message: `Solicitud de "${req.nombreGym}" rechazada.`,
    };
  }

  const created = createMasterGymDatabase(state, {
    nombreGym: req.nombreGym,
    ciudad: req.ciudad,
    duenoNombre: req.duenoNombre,
    telefono: req.telefono,
    email: req.email,
    plan: req.plan,
  });

  return {
    ...created,
    state: {
      ...created.state,
      gymRequests: requests.map((r) =>
        r.id === requestId
          ? { ...r, estado: 'aprobada', gymIdAsignado: created.gym.gym_id }
          : r
      ),
    },
    message: `Solicitud aprobada y base aislada ${created.gym.gym_id} creada.`,
  };
}

/** Calcula métricas en vivo y auditoría estrictamente filtradas por `gym_id`. */
export function auditGymScopedMetrics(state, targetGymId) {
  const gymId = targetGymId || state?.gymConfig?.gym_id || DEFAULT_GYM_ID;
  const todayISO = toISODate();
  const monthPrefix = todayISO.slice(0, 7);

  const gym = (state?.gyms || []).find((g) => g.gym_id === gymId) || {
    gym_id: gymId,
    nombreGym: state?.gymConfig?.nombreGym || 'J$O Centro',
    activo: true,
    suspended: false,
  };
  const members = filterCollectionByGymId(state?.members || [], gymId);
  const products = filterCollectionByGymId(state?.products || [], gymId);
  const transactions = filterCollectionByGymId(state?.transactions || [], gymId);
  const expenses = filterCollectionByGymId(state?.expenses || [], gymId);
  const shiftHistory = filterCollectionByGymId(state?.shiftHistory || [], gymId);
  const accessLogs = filterCollectionByGymId(state?.accessLogs || [], gymId);

  const activeTrx = transactions.filter((t) => !t.anulada);
  const openSalesTotal = activeTrx.reduce((s, t) => s + (Number(t.montoMXN) || 0), 0);
  const openTodaySales = activeTrx
    .filter((t) => (t.fecha || todayISO) === todayISO)
    .reduce((s, t) => s + (Number(t.montoMXN) || 0), 0);

  const cutsMonthTotal = shiftHistory
    .filter((c) => String(c.fechaISO || c.fecha || '').startsWith(monthPrefix))
    .reduce((s, c) => s + (Number(c.membresiasMXN) || 0) + (Number(c.mostradorMXN) || 0), 0);
  const cutsTodayTotal = shiftHistory
    .filter((c) => (c.fechaISO || String(c.fecha || '').slice(0, 10)) === todayISO)
    .reduce((s, c) => s + (Number(c.membresiasMXN) || 0) + (Number(c.mostradorMXN) || 0), 0);
  const allCutsGross = shiftHistory.reduce(
    (s, c) => s + (Number(c.membresiasMXN) || 0) + (Number(c.mostradorMXN) || 0),
    0
  );

  const todaySalesMXN = openTodaySales + cutsTodayTotal;
  const monthSalesMXN =
    activeTrx
      .filter((t) => String(t.fecha || todayISO).startsWith(monthPrefix))
      .reduce((s, t) => s + (Number(t.montoMXN) || 0), 0) + cutsMonthTotal;
  const totalRevenueMXN = openSalesTotal + allCutsGross;

  const activeMembersCount = members.filter((m) => (m.fechaVencimiento || '') >= todayISO).length;
  const expiredMembersCount = members.length - activeMembersCount;

  return {
    gym,
    members,
    products,
    transactions,
    expenses,
    shiftHistory,
    accessLogs,
    todaySalesMXN,
    monthSalesMXN,
    totalRevenueMXN,
    activeMembersCount,
    expiredMembersCount,
  };
}

/** Cambia el gimnasio activo del terminal garantizando aislamiento de configuración y catálogo. */
export function switchActiveGymWorkspace(state, targetGymOrId, overrideGymObj = null) {
  const targetGymId =
    typeof targetGymOrId === 'object' && targetGymOrId
      ? targetGymOrId.gym_id || targetGymOrId.id || DEFAULT_GYM_ID
      : String(targetGymOrId || DEFAULT_GYM_ID);
  const gyms = Array.isArray(state?.gyms) ? state.gyms : [];
  const matched =
    gyms.find((g) => g.gym_id === targetGymId || g.id === targetGymId || g.slug === targetGymId) ||
    (typeof targetGymOrId === 'object' && targetGymOrId ? targetGymOrId : overrideGymObj);
  if (!matched) {
    throw new Error('Gimnasio no encontrado.');
  }
  const target = {
    ...matched,
    gym_id: matched.gym_id || matched.id || targetGymId,
    nombreGym: matched.nombreGym || matched.name || targetGymId,
  };
  const nextGyms = gyms.some((g) => g.gym_id === target.gym_id || g.id === target.gym_id)
    ? gyms.map((g) => (g.gym_id === target.gym_id || g.id === target.gym_id ? { ...g, ...target } : g))
    : [target, ...gyms];
  const gymStaff = filterCollectionByGymId(state?.users || [], target.gym_id);
  const firstStaff = gymStaff.find((u) => u.activo !== false) || gymStaff[0];
  return {
    state: {
      ...state,
      gyms: nextGyms,
      gymConfig: {
        ...(state?.gymConfig || {}),
        gym_id: target.gym_id,
        ...(target.slug ? { slug: target.slug } : {}),
        nombreGym: target.nombreGym,
        ...(target.logoUrl ? { logoUrl: target.logoUrl } : {}),
        ...(typeof target.eslogan === 'string' ? { eslogan: target.eslogan } : {}),
        ...(target.whatsappNumero ? { whatsappNumero: target.whatsappNumero } : {}),
      },
      ...(firstStaff ? { activeUserId: firstStaff.id } : {}),
    },
    gym: target,
    message: `Terminal conectada a ${target.nombreGym}.`,
  };
}

export function saveCoachProfile(state, payload = {}) {
  if (!isAdminUser(state) && !isManagerOrAdmin(state)) {
    throw new Error('Permiso denegado: solo Admin puede gestionar coaches.');
  }
  const gymId = state.gymConfig?.gym_id || DEFAULT_GYM_ID;
  const cleanName = String(payload.name || payload.nombre || '').trim();
  if (!cleanName) {
    throw new Error('Ingresa el nombre del coach.');
  }
  const cleanPhone = normalizarTelefono(payload.phone || payload.telefono || '');
  if (!cleanPhone || cleanPhone.length < 10) {
    throw new Error('Ingresa un WhatsApp válido a 10 dígitos.');
  }
  const cleanPin = cleanPhone.slice(-4);
  const cleanSpecialty = String(payload.specialty || payload.especialidad || 'General').trim();
  const nowIso = new Date().toISOString();
  const existingList = Array.isArray(state.coaches) ? state.coaches : [];
  const existing = payload.id ? existingList.find((c) => c.id === payload.id) : null;

  const resolvedActive =
    payload.active !== undefined
      ? Boolean(payload.active)
      : payload.is_active !== undefined
      ? Boolean(payload.is_active)
      : true;

  const record = {
    id: existing?.id || payload.id || `COACH-${Date.now().toString().slice(-5)}`,
    gym_id: gymId,
    name: cleanName,
    phone: cleanPhone,
    pin: cleanPin,
    specialty: cleanSpecialty || 'General',
    active: resolvedActive,
    is_active: resolvedActive,
    created_at: existing?.created_at || nowIso,
    updated_at: nowIso,
  };

  const nextCoaches = existing
    ? existingList.map((c) => (c.id === record.id ? record : c))
    : [record, ...existingList];

  return {
    state: {
      ...state,
      coaches: nextCoaches,
      auditTrail: appendAudit(state.auditTrail, {
        accion: existing ? 'EDITAR_COACH' : 'ALTA_COACH',
        detalle: `${record.name} · Tel. ${record.phone} · ${record.specialty}`,
      }),
    },
    coach: record,
    message: existing ? `Coach ${record.name} actualizado.` : `Coach ${record.name} agregado (PIN ${record.pin}).`,
  };
}

export function toggleCoachActiveStatus(state, coachId) {
  if (!isAdminUser(state) && !isManagerOrAdmin(state)) {
    throw new Error('Permiso denegado: solo Admin puede cambiar estado de coaches.');
  }
  const existingList = Array.isArray(state.coaches) ? state.coaches : [];
  const target = existingList.find((c) => c.id === coachId);
  if (!target) {
    throw new Error('Coach no encontrado.');
  }
  const nextActive = !(target.active !== undefined ? Boolean(target.active) : target.is_active !== false);
  const nowIso = new Date().toISOString();
  const updated = { ...target, active: nextActive, is_active: nextActive, updated_at: nowIso };
  return {
    state: {
      ...state,
      coaches: existingList.map((c) => (c.id === coachId ? updated : c)),
      auditTrail: appendAudit(state.auditTrail, {
        accion: nextActive ? 'ACTIVAR_COACH' : 'DESACTIVAR_COACH',
        detalle: `${target.name} ${nextActive ? 'activado' : 'desactivado'}.`,
      }),
    },
    coach: updated,
    message: `${target.name} marcado como ${nextActive ? 'Activo' : 'Inactivo'}.`,
  };
}

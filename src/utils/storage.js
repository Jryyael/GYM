import {
  DEFAULT_ACCESS_LOGS,
  DEFAULT_COACHES,
  DEFAULT_PRODUCTS,
  DEFAULT_STAFF_USERS,
  GYM_MACHINE_CATEGORIES,
  INITIAL_LIVE_OCCUPANCY_BASE,
  createDefaultExpenses,
  createDefaultGymConfig,
  createDefaultGymRequests,
  createDefaultInventoryMovements,
  createDefaultMembers,
  createDefaultRenewals,
  createDefaultShiftHistory,
  createDefaultTransactions,
} from '../data/mockData.js';
import { mirrorStateToIndexedDB, purgeAllIndexedDBData } from './syncQueue.js';
import { clearLocalAuditBackup } from './auditClient.js';
import { getLocalDateString } from './memberEnrich.js';

const STORAGE_KEY = 'gymflow_os_unified_v3';
const RESET_EPOCH_STORAGE_KEY = 'jso_reset_epoch_map_v1';
export const BLACKHORSE_CACHE_VERSION = 'v3-cloud-only';
export const MOBILE_CACHE_VERSION_KEY = 'blackhorse_mobile_cache_version';
export const JSO_MASTER_GYMS_KEY = 'jso_master_gyms_v1';
export const JSO_MASTER_REQUESTS_KEY = 'jso_master_requests_v1';
export const POS_CART_STORAGE_KEY = 'gymflow_pos_cart_v1';
export const PORTAL_SESSION_KEY = 'jso_member_session';
export const STAFF_SESSION_KEY = 'jso_staff_session';
export const COACH_SESSION_KEY = 'gym_coach_session';
const LEGACY_PORTAL_SESSION_KEY = 'gymflow_member_portal_session_v1';
const LEGACY_STAFF_SESSION_KEY = 'gymflow_staff_auth_session_v1';
export const PUBLIC_MEMBER_PORTAL_URL = 'https://gym-tau-puce.vercel.app/mi-gym';
export const OPERATOR_LOCK_KEY = 'gymflow_operator_shift_locked_v1';
const PORTAL_LOCKOUT_KEY = 'gymflow_portal_lockout_v1';
export const DEFAULT_GYM_ID = 'gym-centro-01';
const EMAIL_RE = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/;

export function isValidEmail(email = '') {
  return EMAIL_RE.test(String(email || '').trim().toLowerCase());
}

export function normalizeEmail(email = '') {
  return String(email || '').trim().toLowerCase();
}
const PORTAL_MAX_ATTEMPTS = 5;
const PORTAL_LOCKOUT_MS = 5 * 60 * 1000;

export function normalizePhone(val = '') {
  const digits = String(val || '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.slice(-10);
}

export const normalizarTelefono = normalizePhone;

export function generateRandomPortalPin(excludePin = '') {
  const cleanExclude = String(excludePin || '').trim();
  for (let i = 0; i < 12; i += 1) {
    const candidate = String(Math.floor(1000 + Math.random() * 9000));
    if (candidate !== cleanExclude) return candidate;
  }
  return String(Math.floor(1000 + Math.random() * 9000));
}

export function resolveMemberPortalPin(member = {}) {
  const raw = member?.pinPortal ?? member?.pin ?? '';
  const strPin = String(raw).trim();
  if (/^\d{4}$/.test(strPin)) {
    return strPin;
  }
  const cleanDigits = strPin.replace(/\D/g, '');
  if (/^\d{4}$/.test(cleanDigits)) {
    return cleanDigits;
  }
  const cleanPhone = normalizePhone(member.telefono || '');
  return cleanPhone.length >= 4 ? cleanPhone.slice(-4) : '1234';
}

export function computePortalSessionProof({ gym_id = DEFAULT_GYM_ID, memberId = '', telefono = '', pin = '' } = {}) {
  const raw = `${gym_id}|${memberId}|${normalizarTelefono(telefono)}|${String(pin || '').trim()}|gf_portal_v1`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function verifyPortalSessionProof(session, member) {
  if (!session || !member) return false;
  if (session.memberId !== member.id) return false;
  const sessionGym = session.gym_id || DEFAULT_GYM_ID;
  const memberGym = member.gym_id || DEFAULT_GYM_ID;
  if (sessionGym !== memberGym) return false;
  if (!session.sessionProof) return Boolean(session.portalToken);
  const expected = computePortalSessionProof({
    gym_id: memberGym,
    memberId: member.id,
    telefono: member.telefono,
    pin: resolveMemberPortalPin(member),
  });
  return session.sessionProof === expected;
}

export function sanitizeMemberForClientPortal(member = {}) {
  if (!member || typeof member !== 'object') return null;
  return {
    id: member.id,
    gym_id: member.gym_id || DEFAULT_GYM_ID,
    nombre: member.nombre || '',
    telefono: member.telefono || '',
    fotoUrl: member.fotoUrl || '',
    objetivo: member.objetivo || 'Hipertrofia',
    nivel: member.nivel || 'Intermedio',
    sexo: member.sexo === 'mujer' ? 'mujer' : 'hombre',
    diasPorSemana: Number(member.diasPorSemana) || 5,
    estaturaCm: Number(member.estaturaCm) > 0 ? Number(member.estaturaCm) : null,
    pesoHistorial: Array.isArray(member.pesoHistorial) ? member.pesoHistorial : [],
    exerciseLogs: Array.isArray(member.exerciseLogs) ? member.exerciseLogs : [],
    notasRecomendacion:
      typeof member.notasRecomendacion === 'string' ? member.notasRecomendacion : '',
    coachAsignado: member.coachAsignado || '',
    tarifaHabitual: member.tarifaHabitual || 'Mensualidad',
    fechaInicioGym: member.fechaInicioGym || '',
    fechaVencimiento: member.fechaVencimiento || '',
    diasRestantes: member.diasRestantes,
    diasVencido: member.diasVencido,
    estadoVencimiento: member.estadoVencimiento,
    estadoEtiqueta: member.estadoEtiqueta,
    mesesEnGym: member.mesesEnGym || 1,
    adeudoMXN: member.adeudoMXN || 0,
    enPiso: Boolean(member.enPiso),
    ultimaVisita: member.ultimaVisita || '',
    ultimaEntradaAt: member.ultimaEntradaAt || null,
    ultimaEntradaHora: member.ultimaEntradaHora || '',
    ultimaSalidaHora: member.ultimaSalidaHora || '',
    diasDescanso: Array.isArray(member.diasDescanso) ? member.diasDescanso : [],
    rutinaSemanal: member.rutinaSemanal,
    rutinaManual: member.rutinaManual,
    rutinasAgrupadas: member.rutinasAgrupadas,
    routine: member.routine ?? undefined,
    weight_history: Array.isArray(member.weight_history)
      ? member.weight_history
      : Array.isArray(member.pesoHistorial)
      ? member.pesoHistorial
      : [],
    streak: Number(member.streak ?? member.rachaActual ?? 0) || 0,
    last_checkin: member.last_checkin || '',
    last_workout_completed_at:
      member.last_workout_completed_at || member.lastWorkoutCompletedAt || '',
    lastWorkoutCompletedAt:
      member.last_workout_completed_at || member.lastWorkoutCompletedAt || '',
    exerciseLogs: Array.isArray(member.exerciseLogs) ? member.exerciseLogs : [],
    birth_date: member.birth_date || null,
    experience_level: member.experience_level || null,
    discipline: member.discipline || null,
    sub_goal: member.sub_goal || null,
    injury_zone: member.injury_zone || null,
    injury_severity: member.injury_severity || null,
    coach_id: member.coach_id || null,
    member_role: member.member_role || 'member',
    unlocked_skins: Array.isArray(member.unlocked_skins) ? member.unlocked_skins : [],
    active_skin: member.active_skin || null,
    exclude_from_streak_ranking: Boolean(member.exclude_from_streak_ranking),
    max_routines: Number.isFinite(Number(member.max_routines)) ? Number(member.max_routines) : 1,
    champion_seasons: Array.isArray(member.champion_seasons) ? member.champion_seasons : [],
    updated_at: member.updated_at || '',
  };
}

function readLockoutMap() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    const parsed = JSON.parse(window.localStorage.getItem(PORTAL_LOCKOUT_KEY) || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeLockoutMap(map) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(PORTAL_LOCKOUT_KEY, JSON.stringify(map));
    }
  } catch {
    // ignore
  }
}

export function checkPortalLoginLockout(gymId = DEFAULT_GYM_ID, telefono = '') {
  const key = `${gymId}:${normalizarTelefono(telefono) || 'unknown'}`;
  const map = readLockoutMap();
  const entry = map[key];
  if (!entry) return { locked: false, remainingMs: 0, attempts: 0, remainingAttempts: PORTAL_MAX_ATTEMPTS };
  const now = Date.now();
  if (entry.lockedUntil && entry.lockedUntil > now) {
    return {
      locked: true,
      remainingMs: entry.lockedUntil - now,
      attempts: entry.attempts || PORTAL_MAX_ATTEMPTS,
      remainingAttempts: 0,
    };
  }
  if (entry.lockedUntil && entry.lockedUntil <= now) {
    delete map[key];
    writeLockoutMap(map);
    return { locked: false, remainingMs: 0, attempts: 0, remainingAttempts: PORTAL_MAX_ATTEMPTS };
  }
  const attempts = Number(entry.attempts) || 0;
  return {
    locked: false,
    remainingMs: 0,
    attempts,
    remainingAttempts: Math.max(0, PORTAL_MAX_ATTEMPTS - attempts),
  };
}

export function recordPortalLoginFailure(gymId = DEFAULT_GYM_ID, telefono = '', forcedLockedUntilMs = 0) {
  const key = `${gymId}:${normalizarTelefono(telefono) || 'unknown'}`;
  const map = readLockoutMap();
  const now = Date.now();
  const prev = map[key] || { attempts: 0, lockedUntil: 0 };
  const nextAttempts = (Number(prev.attempts) || 0) + 1;
  const lockedUntil =
    forcedLockedUntilMs > now
      ? forcedLockedUntilMs
      : nextAttempts >= PORTAL_MAX_ATTEMPTS
      ? now + PORTAL_LOCKOUT_MS
      : 0;
  map[key] = { attempts: nextAttempts, lockedUntil, lastAttemptAt: now };
  writeLockoutMap(map);
  return checkPortalLoginLockout(gymId, telefono);
}

export function clearPortalLoginFailures(gymId = DEFAULT_GYM_ID, telefono = '') {
  const cleanPhone = normalizePhone(telefono) || 'unknown';
  const targetKey = `${gymId}:${cleanPhone}`;
  const map = readLockoutMap();
  const now = Date.now();
  let changed = false;

  for (const k of Object.keys(map)) {
    const entry = map[k];
    const isMatch = k === targetKey || (cleanPhone !== 'unknown' && k.endsWith(`:${cleanPhone}`));
    const isExpired = Boolean(entry?.lockedUntil && entry.lockedUntil <= now);
    const isStale = Boolean(entry?.lastAttemptAt && now - entry.lastAttemptAt > PORTAL_LOCKOUT_MS);
    if (isMatch || isExpired || isStale) {
      delete map[k];
      changed = true;
    }
  }

  if (changed) {
    if (Object.keys(map).length === 0) {
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.removeItem(PORTAL_LOCKOUT_KEY);
        }
      } catch {
        // ignore
      }
    } else {
      writeLockoutMap(map);
    }
  }
}

function formatMxReceiptDate(isoStr) {
  const clean = String(isoStr || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return String(isoStr || '').trim();
  const d = new Date(`${clean}T12:00:00`);
  if (Number.isNaN(d.getTime())) return clean;
  try {
    return new Intl.DateTimeFormat('es-MX', {
      timeZone: 'America/Mexico_City',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(d);
  } catch {
    return clean;
  }
}

export function buildPortalAccessWhatsApp({
  member = {},
  pin = '',
  gymConfig = {},
  portalUrl = '',
  planName = '',
  amountPaid = null,
  paymentMethod = '',
  startDate = '',
  validUntil = '',
  isRenewal = false,
} = {}) {
  const cleanPin = resolveMemberPortalPin({ ...member, pinPortal: pin || member.pinPortal || member.pin });
  const gymName = gymConfig?.nombreGym || 'BLACK HORSE';
  const resolvedPortalUrl = portalUrl || PUBLIC_MEMBER_PORTAL_URL;
  const rawPhone = String(member?.telefono || '').trim();
  const clean10 = normalizarTelefono(rawPhone);
  const waDigits = clean10.length === 10 ? `52${clean10}` : rawPhone.replace(/\D/g, '');
  const memberName = member?.nombre || 'Socio';

  const numericPaid = Number(amountPaid);
  const hasPaymentDetails = Boolean(
    planName ||
      (amountPaid !== null && amountPaid !== undefined && Number.isFinite(numericPaid) && numericPaid > 0) ||
      paymentMethod ||
      validUntil
  );
  const formattedAmount =
    amountPaid !== null && amountPaid !== undefined && Number.isFinite(numericPaid)
      ? formatMXN(numericPaid)
      : '';
  const formattedStartDate = startDate ? formatMxReceiptDate(startDate) : '';
  const formattedValidUntil = validUntil ? formatMxReceiptDate(validUntil) : '';

  const message = hasPaymentDetails
    ? [
        `🧾 *${isRenewal ? 'Renovación de Membresía' : 'Membresía Activada'} — ${gymName}*`,
        `👤 Socio: ${memberName}`,
        planName ? `🏋️ Plan: ${planName}` : null,
        formattedStartDate ? `📆 Inicia: ${formattedStartDate}` : null,
        formattedValidUntil ? `📅 Nuevo vencimiento: ${formattedValidUntil}` : null,
        formattedAmount ? `💵 Total a cobrar: ${formattedAmount} MXN` : null,
        paymentMethod ? `💳 Método de pago: ${paymentMethod}` : null,
        '',
        `🔗 Portal /mi-gym: ${resolvedPortalUrl}`,
        `📱 Teléfono: ${clean10 || rawPhone || 'Tu número registrado'} · 🔐 PIN: ${cleanPin}`,
      ]
        .filter((line) => line !== null)
        .join('\n')
    : [
        `Hola ${memberName}, ¡bienvenido a ${gymName}!`,
        `Ya puedes consultar tu membresía, tu rutina del mes y avisar tus renovaciones desde nuestro Portal de Socios:`,
        `🔗 Enlace: ${resolvedPortalUrl}`,
        `📱 Teléfono: ${clean10 || rawPhone || 'Tu número registrado'}`,
        `🔐 PIN de acceso (4 dígitos): ${cleanPin}`,
      ].join('\n');

  const waLink = waDigits
    ? `https://wa.me/${waDigits}?text=${encodeURIComponent(message)}`
    : `https://wa.me/?text=${encodeURIComponent(message)}`;

  return {
    pin: cleanPin,
    portalUrl: resolvedPortalUrl,
    plainText: message,
    waLink,
  };
}

export function loadPortalSession(expectedGymId = '') {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    let raw = window.localStorage.getItem(PORTAL_SESSION_KEY);
    if (!raw) {
      const legacy = window.localStorage.getItem(LEGACY_PORTAL_SESSION_KEY);
      if (legacy) {
        window.localStorage.setItem(PORTAL_SESSION_KEY, legacy);
        window.localStorage.removeItem(LEGACY_PORTAL_SESSION_KEY);
        raw = legacy;
      }
    }
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.memberId) return null;
    if (
      expectedGymId &&
      expectedGymId !== 'default' &&
      parsed.gym_id &&
      parsed.gym_id !== 'default' &&
      parsed.gym_id !== expectedGymId
    ) {
      return null;
    }
    const role = String(parsed.role || '').toLowerCase();
    if (role !== 'socio' && role !== 'cliente') return null;
    if (!parsed.portalToken && !parsed.sessionProof) return null;
    return {
      ...parsed,
      gym_id: parsed.gym_id || DEFAULT_GYM_ID,
      role: 'socio',
      tipo: 'cliente',
    };
  } catch {
    return null;
  }
}

export function savePortalSession(session = {}) {
  const gymId = session.gym_id || DEFAULT_GYM_ID;
  const cleanPhone = normalizarTelefono(session.telefono || '');
  const clean = {
    gym_id: gymId,
    memberId: session.memberId,
    nombre: session.nombre || '',
    telefono: cleanPhone,
    portalToken: typeof session.portalToken === 'string' ? session.portalToken : '',
    sessionProof:
      session.sessionProof ||
      computePortalSessionProof({
        gym_id: gymId,
        memberId: session.memberId,
        telefono: cleanPhone,
        pin: session.pin || '',
      }),
    role: 'socio',
    tipo: 'cliente',
    loggedInAt: session.loggedInAt || new Date().toISOString(),
  };
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(PORTAL_SESSION_KEY, JSON.stringify(clean));
    }
  } catch {
    // Ignore storage quota errors
  }
  return clean;
}

export function createEmptyMobilePortalState(gymId = DEFAULT_GYM_ID) {
  return {
    gymConfig: {
      gym_id: gymId || DEFAULT_GYM_ID,
      nombreGym: 'J$O',
      eslogan: 'Gestión de Gimnasios',
    },
    gyms: [],
    members: [],
    accessLogs: [],
    coaches: [],
    machines: [],
    streakRoulettes: [],
    frequencyRequests: [],
    paymentNotices: [],
    memberRoutines: [],
    announcements: [],
    products: [],
    sales: [],
    renewals: [],
    expenses: [],
    shiftHistory: [],
    occupancyBase: {},
  };
}

export function clearPortalSession() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(PORTAL_SESSION_KEY);
    }
  } catch {
    // Ignore
  }
}

/**
 * Purga caché vieja acumulada en el navegador móvil (`/mi-gym`) cuando la versión
 * no coincide con `BLACKHORSE_CACHE_VERSION` (`'v3-cloud-only'`), desregistra Service Workers,
 * limpia IndexedDB/CacheStorage y conserva únicamente las credenciales mínimas de sesión.
 */
export function purgeLegacyMobilePortalCache() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { purged: false };
    }
    const currentVersion = window.localStorage.getItem(MOBILE_CACHE_VERSION_KEY);
    const alreadyPurgedVersion = currentVersion === BLACKHORSE_CACHE_VERSION;

    if (!alreadyPurgedVersion) {
      // 1. Limpiar blobs legacy locales de socios/asistencias en navegador móvil
      [
        STORAGE_KEY,
        'gymflow_os_unified_v2',
        'gymflow_os_unified_v1',
        LEGACY_PORTAL_SESSION_KEY,
      ].forEach((legacyKey) => {
        try {
          window.localStorage.removeItem(legacyKey);
        } catch {
          // ignore storage removal errors
        }
      });

      // 2. Sanitizar `jso_member_session` dejando solo identidad mínima sin snapshots cacheados
      try {
        const rawSess = window.localStorage.getItem(PORTAL_SESSION_KEY);
        if (rawSess) {
          const parsed = JSON.parse(rawSess);
          if (parsed && typeof parsed === 'object' && parsed.memberId) {
            const minimalSession = {
              gym_id: parsed.gym_id || DEFAULT_GYM_ID,
              memberId: parsed.memberId,
              nombre: parsed.nombre || '',
              telefono: parsed.telefono || '',
              portalToken: parsed.portalToken || '',
              sessionProof: parsed.sessionProof || '',
              role: 'socio',
              tipo: 'cliente',
              loggedInAt: parsed.loggedInAt || new Date().toISOString(),
            };
            window.localStorage.setItem(PORTAL_SESSION_KEY, JSON.stringify(minimalSession));
          } else {
            window.localStorage.removeItem(PORTAL_SESSION_KEY);
          }
        }
      } catch {
        try {
          window.localStorage.removeItem(PORTAL_SESSION_KEY);
        } catch {
          // ignore
        }
      }

      // 3. Borrar IndexedDB móvil previa (`gymflow_os_db`) si existía copia vieja
      try {
        if (typeof window.indexedDB !== 'undefined' && typeof window.indexedDB.deleteDatabase === 'function') {
          window.indexedDB.deleteDatabase('gymflow_os_db');
        }
      } catch {
        // ignore IndexedDB deletion errors on restricted mobile browsers
      }

      // 4. Desregistrar Service Workers legacy (conservando /sw.js dedicado a Web Push sin caché de datos)
      const isPushOnlyServiceWorker = (reg) => {
        const scriptUrl =
          reg?.active?.scriptURL || reg?.installing?.scriptURL || reg?.waiting?.scriptURL || '';
        return /\/sw\.js(\?|$)/i.test(String(scriptUrl));
      };
      try {
        if (window.navigator?.serviceWorker?.getRegistrations) {
          window.navigator.serviceWorker
            .getRegistrations()
            .then((regs) =>
              Promise.all(
                (regs || [])
                  .filter((reg) => !isPushOnlyServiceWorker(reg))
                  .map((reg) => reg.unregister())
              )
            )
            .catch(() => {});
        }
        if (typeof window.caches !== 'undefined' && typeof window.caches.keys === 'function') {
          window.caches
            .keys()
            .then((keys) => Promise.all((keys || []).map((k) => window.caches.delete(k))))
            .catch(() => {});
        }
      } catch {
        // ignore SW / caches cleanup errors
      }

      window.localStorage.setItem(MOBILE_CACHE_VERSION_KEY, BLACKHORSE_CACHE_VERSION);
      return { purged: true, version: BLACKHORSE_CACHE_VERSION };
    }

    // Siempre desregistrar cualquier SW legacy residual (respetando /sw.js de Web Push)
    try {
      if (window.navigator?.serviceWorker?.getRegistrations) {
        window.navigator.serviceWorker
          .getRegistrations()
          .then((regs) => {
            if (Array.isArray(regs) && regs.length > 0) {
              regs
                .filter((reg) => {
                  const scriptUrl =
                    reg?.active?.scriptURL ||
                    reg?.installing?.scriptURL ||
                    reg?.waiting?.scriptURL ||
                    '';
                  return !/\/sw\.js(\?|$)/i.test(String(scriptUrl));
                })
                .forEach((reg) => reg.unregister().catch(() => {}));
            }
          })
          .catch(() => {});
      }
    } catch {
      // ignore
    }

    return { purged: false, version: currentVersion };
  } catch {
    return { purged: false };
  }
}

export function loadCoachSession() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(COACH_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.id) return null;
    return {
      id: String(parsed.id),
      gym_id: parsed.gym_id || DEFAULT_GYM_ID,
      name: String(parsed.name || parsed.nombre || 'Coach'),
      phone: normalizarTelefono(parsed.phone || parsed.telefono || ''),
      specialty: String(parsed.specialty || 'General'),
      photo_url: String(parsed.photo_url || parsed.avatar_url || '').trim(),
      avatar_url: String(parsed.photo_url || parsed.avatar_url || '').trim(),
      role_type:
        String(parsed.role_type || 'coach').trim().toLowerCase() === 'receptionist'
          ? 'receptionist'
          : 'coach',
      can_sell_pos: Boolean(parsed.can_sell_pos),
      can_manage_stock: Boolean(parsed.can_manage_stock),
      is_active: parsed.is_active !== false,
      first_login_at: parsed.first_login_at || null,
      role: 'coach',
      loggedInAt: parsed.loggedInAt || new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function saveCoachSession(coach = {}) {
  const clean = {
    id: String(coach.id || ''),
    gym_id: coach.gym_id || DEFAULT_GYM_ID,
    name: String(coach.name || coach.nombre || 'Coach'),
    phone: normalizarTelefono(coach.phone || coach.telefono || ''),
    specialty: String(coach.specialty || 'General'),
    photo_url: String(coach.photo_url || coach.avatar_url || '').trim(),
    avatar_url: String(coach.photo_url || coach.avatar_url || '').trim(),
    role_type:
      String(coach.role_type || 'coach').trim().toLowerCase() === 'receptionist'
        ? 'receptionist'
        : 'coach',
    can_sell_pos: Boolean(coach.can_sell_pos),
    can_manage_stock: Boolean(coach.can_manage_stock),
    is_active: coach.is_active !== false,
    first_login_at: coach.first_login_at || null,
    role: 'coach',
    loggedInAt: coach.loggedInAt || new Date().toISOString(),
  };
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(COACH_SESSION_KEY, JSON.stringify(clean));
    }
  } catch {
    // Ignore
  }
  return clean;
}

export function clearCoachSession() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(COACH_SESSION_KEY);
    }
  } catch {
    // Ignore
  }
}

export function loadStaffSession() {
  try {
    if (typeof window === 'undefined') return null;
    try {
      if (window.localStorage) {
        window.localStorage.removeItem(STAFF_SESSION_KEY);
        window.localStorage.removeItem(LEGACY_STAFF_SESSION_KEY);
      }
    } catch {
      // Ignore cleanup errors
    }
    if (!window.sessionStorage) return null;
    const raw = window.sessionStorage.getItem(STAFF_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.userId || !parsed.rol) return null;
    return {
      userId: parsed.userId,
      email: normalizeEmail(parsed.email || ''),
      nombre: parsed.nombre || 'Staff',
      rol: parsed.rol,
      gym_id: parsed.gym_id || DEFAULT_GYM_ID,
      nombreGym: parsed.nombreGym || '',
      token: typeof parsed.token === 'string' ? parsed.token : '',
      authProvider: parsed.authProvider || 'local',
      loggedInAt: parsed.loggedInAt || '',
    };
  } catch {
    return null;
  }
}

export function saveStaffSession(session = {}) {
  const clean = {
    userId: session.userId,
    email: normalizeEmail(session.email || ''),
    nombre: session.nombre || 'Administrador',
    rol: session.rol || 'Admin',
    gym_id: session.gym_id || DEFAULT_GYM_ID,
    nombreGym: session.nombreGym || '',
    token: typeof session.token === 'string' ? session.token : '',
    authProvider: session.authProvider || 'local',
    loggedInAt: session.loggedInAt || new Date().toISOString(),
  };
  try {
    if (typeof window !== 'undefined') {
      try {
        if (window.localStorage) {
          window.localStorage.removeItem(STAFF_SESSION_KEY);
          window.localStorage.removeItem(LEGACY_STAFF_SESSION_KEY);
        }
      } catch {
        // Ignore
      }
      if (window.sessionStorage) {
        window.sessionStorage.setItem(STAFF_SESSION_KEY, JSON.stringify(clean));
      }
    }
  } catch {
    // Ignore storage quota errors
  }
  return clean;
}

export function clearStaffSession() {
  try {
    if (typeof window !== 'undefined') {
      if (window.sessionStorage) {
        window.sessionStorage.removeItem(STAFF_SESSION_KEY);
      }
      if (window.localStorage) {
        window.localStorage.removeItem(STAFF_SESSION_KEY);
        window.localStorage.removeItem(LEGACY_STAFF_SESSION_KEY);
      }
    }
  } catch {
    // Ignore
  }
}

export function loadOperatorLock() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    return window.localStorage.getItem(OPERATOR_LOCK_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveOperatorLock(locked) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      if (locked) {
        window.localStorage.setItem(OPERATOR_LOCK_KEY, '1');
      } else {
        window.localStorage.removeItem(OPERATOR_LOCK_KEY);
      }
    }
  } catch {
    // Ignore
  }
}

function stampCollectionGymId(list, gymId = DEFAULT_GYM_ID) {
  return Array.isArray(list)
    ? list.map((item) => (item && typeof item === 'object' ? { ...item, gym_id: item.gym_id || gymId } : item))
    : [];
}

export function deriveMachineStatus(ocupacionActual) {
  const pct = Number(ocupacionActual) || 0;
  if (pct >= 75) return 'Saturada';
  if (pct >= 50) return 'Alta demanda';
  return 'Disponible';
}

export function deriveMuscleGroupAndZoneFromCategory(category = '', name = '', existingGroup = '') {
  const cat = String(category || '').toLowerCase();
  const n = String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  if (existingGroup) {
    const cleanZone = cat.includes('cardio')
      ? 'Cardio'
      : cat.includes('peso libre') || cat.includes('bancos')
      ? 'Peso Libre'
      : 'Máquinas Guiadas';
    return { grupoMuscular: existingGroup, zona: cleanZone };
  }

  if (cat.includes('cardio') || /caminadora|eliptica|bici|remadora|escaladora/.test(n)) {
    return { grupoMuscular: 'Cardio', zona: 'Cardio', patron: 'Cardio / Metabólico' };
  }
  if (cat.includes('pierna') || cat.includes('gluteo') || cat.includes('glúteo')) {
    if (/gluteo|glúteo|hip thrust|abductor|patada/.test(n)) {
      return { grupoMuscular: 'Glúteos', zona: 'Máquinas Guiadas', patron: 'Dominante Cadera' };
    }
    if (/femoral|peso muerto|isquio/.test(n)) {
      return { grupoMuscular: 'Femoral', zona: 'Máquinas Guiadas', patron: 'Dominante Cadera' };
    }
    return { grupoMuscular: 'Pierna', zona: 'Máquinas Guiadas', patron: 'Dominante Rodilla' };
  }
  if (cat.includes('hombro') || cat.includes('brazos')) {
    if (/tricep|trícep|fondo/.test(n)) {
      return { grupoMuscular: 'Brazos', zona: 'Máquinas Guiadas', patron: 'Aislamiento / Polea' };
    }
    if (/bicep|bícep|scott|curl|brazo/.test(n)) {
      return { grupoMuscular: 'Brazos', zona: 'Peso Libre', patron: 'Aislamiento / Polea' };
    }
    return { grupoMuscular: 'Hombro', zona: 'Máquinas Guiadas', patron: 'Empuje Vertical' };
  }
  if (cat.includes('torso') || cat.includes('espalda') || cat.includes('abdomen')) {
    if (/espalda|jalon|remo|dorsal|dominada/.test(n)) {
      return { grupoMuscular: 'Espalda', zona: 'Máquinas Guiadas', patron: 'Tracción Vertical' };
    }
    return { grupoMuscular: 'Pecho', zona: 'Máquinas Guiadas', patron: 'Empuje Horizontal' };
  }
  if (cat.includes('bancos') || cat.includes('racks') || cat.includes('peso libre')) {
    if (/sentadilla|rack|pierna|jaula/.test(n)) {
      return { grupoMuscular: 'Pierna', zona: 'Peso Libre', patron: 'Dominante Rodilla' };
    }
    if (/bicep|curl|mancuerna/.test(n)) {
      return { grupoMuscular: 'Full Body', zona: 'Peso Libre', patron: 'Peso Libre Multiplanar' };
    }
    return { grupoMuscular: 'Pecho', zona: 'Peso Libre', patron: 'Empuje Horizontal' };
  }
  return { grupoMuscular: 'Full Body', zona: 'Máquinas Guiadas', patron: 'Peso Libre Multiplanar' };
}

export function normalizeMachineRecord(m = {}) {
  const validStates = new Set(['activa', 'mantenimiento', 'baja']);
  const cleanName = String(m.name || m.nombre || 'Equipo').trim();
  const cleanCategory = String(
    m.category ||
      (m.grupoMuscular === 'Cardio'
        ? 'Cardio'
        : m.grupoMuscular === 'Pierna' || m.grupoMuscular === 'Glúteos' || m.grupoMuscular === 'Femoral'
        ? 'Pierna y glúteo'
        : m.grupoMuscular === 'Hombro' || m.grupoMuscular === 'Brazos'
        ? 'Hombro y brazos'
        : m.zona === 'Peso Libre'
        ? 'Bancos, racks y peso libre'
        : 'Torso, espalda y abdomen')
  ).trim();
  const derived = deriveMuscleGroupAndZoneFromCategory(cleanCategory, cleanName, m.grupoMuscular);
  const ocupacion = Math.min(
    100,
    Math.max(0, Number(m.ocupacionActual ?? m.ocupacionEstimada ?? 35) || 0)
  );
  const totales = Math.max(
    1,
    Number(m.quantity ?? m.unidadesTotales ?? m.unidadesDisponibles ?? 1) || 1
  );
  const rawDisp =
    m.unidadesDisponibles === undefined || m.unidadesDisponibles === null
      ? totales
      : Number(m.unidadesDisponibles);
  const disponibles = Math.min(totales, Math.max(0, Number.isFinite(rawDisp) ? rawDisp : totales));
  const rawEstado =
    m.is_active === false && (!m.estado || m.estado === 'activa')
      ? 'mantenimiento'
      : m.estado;
  const estado = validStates.has(rawEstado) ? rawEstado : 'activa';
  const isActive = m.is_active === false ? false : estado === 'activa';
  const cleanNotes = String(m.notes ?? m.notas ?? '').trim();

  return {
    ...m,
    id: String(m.id || ''),
    name: cleanName,
    nombre: cleanName,
    category: GYM_MACHINE_CATEGORIES.includes(cleanCategory)
      ? cleanCategory
      : cleanCategory || 'Torso, espalda y abdomen',
    quantity: totales,
    unidadesTotales: totales,
    unidadesDisponibles: estado === 'baja' || !isActive ? 0 : disponibles,
    notes: cleanNotes,
    notas: cleanNotes,
    sort_order: Number(m.sort_order ?? 0) || 0,
    grupoMuscular: m.grupoMuscular || derived.grupoMuscular,
    patronMovimiento: m.patronMovimiento || derived.patron || 'Empuje Horizontal',
    ocupacionActual: ocupacion,
    ocupacionEstimada: ocupacion,
    estado,
    is_active: isActive,
    equipment_type: String(m.equipment_type || m.equipmentType || '').trim(),
    status: String(m.status || (isActive ? 'operativa' : 'mantenimiento')).trim(),
    issue_note: String(m.issue_note || m.issueNote || '').trim(),
    reported_by: String(m.reported_by || m.reportedBy || '').trim(),
    reported_at: m.reported_at || m.reportedAt || null,
    estadoOcupacion: deriveMachineStatus(ocupacion),
    alternativaId: typeof m.alternativaId === 'string' ? m.alternativaId : '',
    tiempoPromedioMin: Math.max(3, Number(m.tiempoPromedioMin) || 12),
    zona: m.zona || derived.zona || 'Máquinas Guiadas',
  };
}

export function syncScopedGymStorage(state) {
  try {
    if (typeof window === 'undefined' || !window.localStorage || !state) return;
    const gymId = state.gymConfig?.gym_id || DEFAULT_GYM_ID;
    const prefix = `jso_${gymId}_`;
    const byGym = (arr) =>
      Array.isArray(arr)
        ? arr.filter((item) => (item?.gym_id || DEFAULT_GYM_ID) === gymId)
        : [];

    window.localStorage.setItem(`${prefix}gymSettings`, JSON.stringify(state.gymConfig || {}));
    window.localStorage.setItem(`${prefix}members`, JSON.stringify(byGym(state.members)));
    window.localStorage.setItem(`${prefix}staff`, JSON.stringify(byGym(state.users)));
    window.localStorage.setItem(`${prefix}inventory`, JSON.stringify(byGym(state.products)));
    window.localStorage.setItem(
      `${prefix}movements`,
      JSON.stringify({
        transactions: byGym(state.transactions),
        expenses: byGym(state.expenses),
        gymExpenses: byGym(state.gymExpenses),
        inventoryMovements: byGym(state.inventoryMovements),
      })
    );
    window.localStorage.setItem(
      `${prefix}shifts`,
      JSON.stringify({
        currentShift: state.currentShift || 'Matutino',
        cashShiftSession: state.cashShiftSession || null,
        shiftHistory: byGym(state.shiftHistory),
      })
    );
    window.localStorage.setItem(`${prefix}machines`, JSON.stringify(byGym(state.machines)));
    window.localStorage.setItem(`${prefix}access_logs`, JSON.stringify(byGym(state.accessLogs)));

    if (Array.isArray(state.gyms)) {
      window.localStorage.setItem(JSO_MASTER_GYMS_KEY, JSON.stringify(state.gyms));
    }
    if (Array.isArray(state.gymRequests)) {
      window.localStorage.setItem(JSO_MASTER_REQUESTS_KEY, JSON.stringify(state.gymRequests));
    }
  } catch {
    // Non-fatal; unified key fallback handles tight storage quota cleanly
  }
}

export function loadScopedGymDomain(gymId, domain) {
  try {
    if (typeof window === 'undefined' || !window.localStorage || !gymId) return null;
    const raw = window.localStorage.getItem(`jso_${gymId}_${domain}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveScopedGymDatabase(gymId, domainMap = {}) {
  try {
    if (typeof window === 'undefined' || !window.localStorage || !gymId) return;
    const prefix = `jso_${gymId}_`;
    Object.entries(domainMap).forEach(([domain, data]) => {
      window.localStorage.setItem(`${prefix}${domain}`, JSON.stringify(data));
    });
  } catch {
    // ignore quota limits
  }
}

/** Estado inicial limpio en Modo Producción Real ($0 y 0 registros). */
export function getDefaultGymState() {
  const now = new Date();
  const gymConfig = createDefaultGymConfig();
  const gymId = gymConfig.gym_id || DEFAULT_GYM_ID;
  return {
    gymConfig,
    gyms: [
      {
        gym_id: gymId,
        nombreGym: gymConfig.nombreGym || 'J$O Centro',
        ciudad: 'Tehuantepec',
        duenoNombre: 'Jeremy',
        telefono: '9711000001',
        email: 'admin@gymflow.mx',
        whatsappNumero: gymConfig.whatsappNumero || '525512345678',
        plan: 'Master',
        vigenciaISO: addDaysISO_safe(now, 365),
        activo: true,
        suspended: false,
        createdAt: getLocalDateString(now),
      },
    ],
    gymRequests: createDefaultGymRequests(now),
    members: [],
    renewals: [],
    products: stampCollectionGymId(
      DEFAULT_PRODUCTS.map((p) => ({ ...p })),
      gymId
    ),
    apparelEnabled: true,
    transactions: [],
    expenses: [],
    gymExpenses: [],
    shiftHistory: [],
    inventoryMovements: [],
    machines: [],
    gymExercises: [],
    accessLogs: [],
    paymentNotices: [],
    frequencyRequests: [],
    memberRoutines: [],
    memberFingerprints: [],
    streakRoulettes: [],
    coaches: stampCollectionGymId(
      DEFAULT_COACHES.map((c) => ({ ...c })),
      gymId
    ),
    currentShift: 'Matutino',
    cashShiftSession: {
      isOpen: true,
      turno: 'Matutino',
      fondoInicialMXN: 0,
      trabajadorId: '',
      trabajadorNombre: 'Admin',
      openedAt: now.toISOString(),
      openedDateISO: getLocalDateString(now),
      openedHora24: '06:00',
      closedAt: null,
    },
    auditTrail: [],
    lastCheckinDisplay: null,
    baseOccupancy: 0,
    graceRuleEnabled: false,
    graceDaysLimit: 1,
    timeSlot: 'pico',
    users: [],
    activeUserId: '',
  };
}

function addDaysISO_safe(baseDate = new Date(), days = 30) {
  const d = new Date(baseDate);
  d.setDate(d.getDate() + days);
  return getLocalDateString(d);
}

/** Estado de demostración con datos semilla para pruebas o demos controladas. */
export function getDemoGymState() {
  const now = new Date();
  const gymConfig = createDefaultGymConfig();
  const gymId = gymConfig.gym_id || DEFAULT_GYM_ID;
  return {
    gymConfig,
    gyms: [
      {
        gym_id: gymId,
        nombreGym: gymConfig.nombreGym || 'J$O Centro',
        ciudad: 'Tehuantepec',
        duenoNombre: 'Jeremy',
        telefono: '9711000001',
        email: 'admin@gymflow.mx',
        whatsappNumero: gymConfig.whatsappNumero || '525512345678',
        plan: 'Master',
        vigenciaISO: addDaysISO_safe(now, 365),
        activo: true,
        suspended: false,
        createdAt: getLocalDateString(now),
      },
    ],
    gymRequests: createDefaultGymRequests(now),
    members: stampCollectionGymId(createDefaultMembers(now), gymId).map((m) => ({
      ...m,
      pinPortal: resolveMemberPortalPin(m),
    })),
    renewals: stampCollectionGymId(createDefaultRenewals(now), gymId),
    products: stampCollectionGymId(
      DEFAULT_PRODUCTS.map((p) => ({ ...p })),
      gymId
    ),
    apparelEnabled: true,
    transactions: stampCollectionGymId(createDefaultTransactions(now), gymId),
    expenses: stampCollectionGymId(createDefaultExpenses(now), gymId),
    shiftHistory: stampCollectionGymId(createDefaultShiftHistory(now), gymId),
    inventoryMovements: stampCollectionGymId(createDefaultInventoryMovements(now), gymId),
    machines: [],
    accessLogs: stampCollectionGymId(
      DEFAULT_ACCESS_LOGS.map((l) => ({ ...l })),
      gymId
    ),
    paymentNotices: [],
    frequencyRequests: [],
    memberRoutines: [],
    memberFingerprints: [],
    streakRoulettes: [],
    coaches: stampCollectionGymId(
      DEFAULT_COACHES.map((c) => ({ ...c })),
      gymId
    ),
    currentShift: 'Matutino',
    cashShiftSession: {
      isOpen: true,
      turno: 'Matutino',
      fondoInicialMXN: 500,
      trabajadorId: DEFAULT_STAFF_USERS[0].id,
      trabajadorNombre: DEFAULT_STAFF_USERS[0].nombre,
      openedAt: now.toISOString(),
      openedDateISO: getLocalDateString(now),
      openedHora24: '06:00',
      closedAt: null,
    },
    auditTrail: [
      {
        id: 'AUD-100',
        gym_id: gymId,
        hora: '06:00',
        actor: 'Sistema',
        accion: 'APERTURA_TURNO',
        detalle: 'Turno iniciado con padrón, calendario e inventario sincronizados.',
      },
    ],
    lastCheckinDisplay: null,
    baseOccupancy: INITIAL_LIVE_OCCUPANCY_BASE,
    graceRuleEnabled: false,
    graceDaysLimit: 1,
    timeSlot: 'pico',
    users: stampCollectionGymId(
      DEFAULT_STAFF_USERS.map((u) => ({ ...u })),
      gymId
    ),
    activeUserId: DEFAULT_STAFF_USERS[0].id,
  };
}

export function normalizeStaffRoleKey(raw) {
  const low = String(raw || '').trim().toLowerCase();
  if (low === 'admin' || low === 'dueño / admin' || low === 'dueno / admin') return 'Admin';
  if (low === 'coach' || low === 'entrenador') return 'Coach';
  return 'Recepcionista';
}

export function normalizeStaffNameKey(raw) {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function isLegacyDemoStaffUser(u) {
  if (!u || typeof u !== 'object') return false;
  const uid = String(u.id || '').trim();
  const email = String(u.email || '').trim().toLowerCase();
  const nameKey = normalizeStaffNameKey(u.nombre || u.name || '');
  if (['USR-ADMIN', 'USR-RECEP', 'USR-COACH'].includes(uid)) return true;
  if (/@gymflow\.mx$/i.test(email)) return true;
  if (['jeremy', 'recepcionista turno', 'osvaldo sanchez'].includes(nameKey)) return true;
  return false;
}

export function dedupeStaffUsers(list = [], { stripLegacyDemos = true } = {}) {
  const src = Array.isArray(list) ? list : [];
  const filtered = stripLegacyDemos
    ? src.filter((u) => u && !isLegacyDemoStaffUser(u))
    : src.filter(Boolean);
  const out = [];
  const seenIds = new Set();
  const seenPhones = new Set();
  const seenRoleNames = new Set();
  for (const u of filtered) {
    const uid = String(u?.id || '').trim();
    const phoneDigits = normalizarTelefono(u?.telefono || u?.phone || '');
    const roleNameKey = `${normalizeStaffRoleKey(u?.rol).toLowerCase()}::${normalizeStaffNameKey(
      u?.nombre || u?.name || ''
    )}`;
    if (uid && seenIds.has(uid)) continue;
    if (phoneDigits && phoneDigits.length >= 10 && seenPhones.has(phoneDigits)) continue;
    if (roleNameKey && !roleNameKey.endsWith('::') && seenRoleNames.has(roleNameKey)) continue;
    if (uid) seenIds.add(uid);
    if (phoneDigits && phoneDigits.length >= 10) seenPhones.add(phoneDigits);
    if (roleNameKey && !roleNameKey.endsWith('::')) seenRoleNames.add(roleNameKey);
    out.push(u);
  }
  return out;
}

export function normalizeLoadedState(parsed) {
  const fallback = getDefaultGymState();
  if (!parsed || typeof parsed !== 'object') {
    return fallback;
  }

  const normalizeOfficialRole = normalizeStaffRoleKey;
  const isGhostLegacyUser = (u) => {
    const cleanName = String(u?.nombre || '').trim().toLowerCase();
    return (
      /^recepci[oó]n\s*[\/·-]\s*trabajador$/i.test(cleanName) ||
      cleanName === 'recepción' ||
      cleanName === 'recepcion' ||
      cleanName === 'trabajador' ||
      cleanName === 'coach en turno' ||
      ['5500000001', '5500000002', '5500000003'].includes(String(u?.telefono || '').trim())
    );
  };
  const parsedUsers =
    Array.isArray(parsed.users) && parsed.users.length > 0
      ? parsed.users
          .filter((u) => u && !isGhostLegacyUser(u) && !isLegacyDemoStaffUser(u))
          .map((u) => {
            const rol = normalizeOfficialRole(u.rol);
            return {
              ...u,
              email: normalizeEmail(u.email || ''),
              password:
                typeof u.password === 'string' && u.password.trim()
                  ? u.password.trim()
                  : '',
              telefono: u.telefono || '',
              pin: String(u.pin || '').trim(),
              rol,
              permisos: {
                editarRutinasCoach:
                  rol === 'Admin' ||
                  rol === 'Coach' ||
                  Boolean(u.permisos?.editarRutinasCoach),
                atiendeRecepcion:
                  rol === 'Admin' ||
                  rol === 'Recepcionista' ||
                  Boolean(u.permisos?.atiendeRecepcion),
                supervisarTurnos: rol === 'Admin',
                eliminarHistorial: rol === 'Admin',
              },
            };
          })
      : [];

  const users = dedupeStaffUsers(parsedUsers, { stripLegacyDemos: true });
  const activeUserId = users.some((u) => u.id === parsed.activeUserId && u.activo !== false)
    ? parsed.activeUserId
    : users[0]?.id || '';
  const activeUserObj = users.find((u) => u.id === activeUserId) || users[0] || null;

  const activeGymId = parsed.gymConfig?.gym_id || DEFAULT_GYM_ID;

  return {
    gymConfig:
      parsed.gymConfig && typeof parsed.gymConfig === 'object'
        ? {
            ...fallback.gymConfig,
            ...parsed.gymConfig,
            gym_id: activeGymId,
            coloresPorZona: {
              ...fallback.gymConfig.coloresPorZona,
              ...(parsed.gymConfig.coloresPorZona || {}),
            },
            monitor2Config: {
              ...fallback.gymConfig.monitor2Config,
              ...(parsed.gymConfig.monitor2Config || {}),
            },
            preciosPlanes: {
              ...fallback.gymConfig.preciosPlanes,
              ...(parsed.gymConfig.preciosPlanes || {}),
            },
            membershipPlans:
              Array.isArray(parsed.gymConfig.membershipPlans) && parsed.gymConfig.membershipPlans.length > 0
                ? parsed.gymConfig.membershipPlans
                : fallback.gymConfig.membershipPlans,
            schedules:
              Array.isArray(parsed.gymConfig.schedules) && parsed.gymConfig.schedules.length > 0
                ? parsed.gymConfig.schedules
                : fallback.gymConfig.schedules,
            horarioOperacion: {
              apertura: /^\d{2}:\d{2}$/.test(parsed.gymConfig.horarioOperacion?.apertura || '')
                ? parsed.gymConfig.horarioOperacion.apertura
                : '06:00',
              cierre: /^\d{2}:\d{2}$/.test(parsed.gymConfig.horarioOperacion?.cierre || '')
                ? parsed.gymConfig.horarioOperacion.cierre
                : '22:00',
            },
            diasApertura: {
              ...(fallback.gymConfig.diasApertura || {
                lunes: true,
                martes: true,
                miercoles: true,
                jueves: true,
                viernes: true,
                sabado: true,
                domingo: false,
              }),
              ...(parsed.gymConfig.diasApertura || {}),
            },
            usbReader: {
              ...fallback.gymConfig.usbReader,
              ...(parsed.gymConfig.usbReader || {}),
            },
            turnstileUsb: {
              ...fallback.gymConfig.turnstileUsb,
              ...(parsed.gymConfig.turnstileUsb || {}),
            },
            plantillasManualesCoach: stampCollectionGymId(
              Array.isArray(parsed.gymConfig.plantillasManualesCoach)
                ? parsed.gymConfig.plantillasManualesCoach
                : fallback.gymConfig.plantillasManualesCoach,
              activeGymId
            ),
            plantillasRutina: {
              hombre: {
                ...fallback.gymConfig.plantillasRutina.hombre,
                ...(parsed.gymConfig.plantillasRutina?.hombre || {}),
              },
              mujer: {
                ...fallback.gymConfig.plantillasRutina.mujer,
                ...(parsed.gymConfig.plantillasRutina?.mujer || {}),
              },
            },
            frasesMotivacionales: Array.isArray(parsed.gymConfig.frasesMotivacionales)
              ? parsed.gymConfig.frasesMotivacionales
              : fallback.gymConfig.frasesMotivacionales,
            recomendacionesObjetivo: {
              ...fallback.gymConfig.recomendacionesObjetivo,
              ...(parsed.gymConfig.recomendacionesObjetivo || {}),
            },
          }
        : fallback.gymConfig,
    gyms:
      Array.isArray(parsed.gyms) && parsed.gyms.length > 0
        ? parsed.gyms.map((g) => ({
            ...g,
            activo: g.activo !== false,
            suspended: Boolean(g.suspended || g.activo === false),
          }))
        : fallback.gyms,
    gymRequests: Array.isArray(parsed.gymRequests) ? parsed.gymRequests : fallback.gymRequests,
    members: Array.isArray(parsed.members)
      ? stampCollectionGymId(parsed.members, activeGymId).map((m) => ({
          ...m,
          sexo: m.sexo === 'mujer' ? 'mujer' : 'hombre',
          pinPortal: resolveMemberPortalPin(m),
        }))
      : [],
    renewals: stampCollectionGymId(
      Array.isArray(parsed.renewals) ? parsed.renewals : [],
      activeGymId
    ),
    products: stampCollectionGymId(
      Array.isArray(parsed.products)
        ? parsed.products
        : fallback.products,
      activeGymId
    ),
    apparelEnabled:
      typeof parsed.apparelEnabled === 'boolean'
        ? parsed.apparelEnabled
        : fallback.apparelEnabled,
    transactions: stampCollectionGymId(
      Array.isArray(parsed.transactions) ? parsed.transactions : [],
      activeGymId
    ),
    expenses: stampCollectionGymId(
      Array.isArray(parsed.expenses) ? parsed.expenses : [],
      activeGymId
    ),
    shiftHistory: stampCollectionGymId(
      Array.isArray(parsed.shiftHistory) ? parsed.shiftHistory : [],
      activeGymId
    ),
    inventoryMovements: stampCollectionGymId(
      Array.isArray(parsed.inventoryMovements) ? parsed.inventoryMovements : [],
      activeGymId
    ),
    machines: Array.isArray(parsed.machines)
      ? stampCollectionGymId(
          parsed.machines.map((m) => normalizeMachineRecord(m)),
          activeGymId
        )
      : [],
    accessLogs: stampCollectionGymId(
      Array.isArray(parsed.accessLogs) ? parsed.accessLogs : fallback.accessLogs,
      activeGymId
    ),
    paymentNotices: stampCollectionGymId(
      Array.isArray(parsed.paymentNotices) ? parsed.paymentNotices : [],
      activeGymId
    ),
    frequencyRequests: stampCollectionGymId(
      Array.isArray(parsed.frequencyRequests) ? parsed.frequencyRequests : [],
      activeGymId
    ),
    memberRoutines: stampCollectionGymId(
      Array.isArray(parsed.memberRoutines) ? parsed.memberRoutines : [],
      activeGymId
    ),
    memberFingerprints: stampCollectionGymId(
      Array.isArray(parsed.memberFingerprints) ? parsed.memberFingerprints : [],
      activeGymId
    ),
    streakRoulettes: stampCollectionGymId(
      Array.isArray(parsed.streakRoulettes) ? parsed.streakRoulettes : [],
      activeGymId
    ),
    gymExpenses: stampCollectionGymId(
      Array.isArray(parsed.gymExpenses) ? parsed.gymExpenses : [],
      activeGymId
    ),
    gymExercises: stampCollectionGymId(
      Array.isArray(parsed.gymExercises) ? parsed.gymExercises : [],
      activeGymId
    ),
    coaches: stampCollectionGymId(
      Array.isArray(parsed.coaches) && parsed.coaches.length > 0
        ? parsed.coaches
        : fallback.coaches,
      activeGymId
    ),
    currentShift:
      typeof parsed.currentShift === 'string' &&
      ['Matutino', 'Vespertino', 'Fin de semana'].includes(parsed.currentShift)
        ? parsed.currentShift
        : typeof parsed.currentShift?.turno === 'string' &&
          ['Matutino', 'Vespertino', 'Fin de semana'].includes(parsed.currentShift.turno)
        ? parsed.currentShift.turno
        : 'Matutino',
    cashShiftSession:
      parsed.cashShiftSession && typeof parsed.cashShiftSession === 'object'
        ? {
            isOpen: parsed.cashShiftSession.isOpen !== false,
            turno: ['Matutino', 'Vespertino', 'Fin de semana'].includes(parsed.cashShiftSession.turno)
              ? parsed.cashShiftSession.turno
              : 'Matutino',
            fondoInicialMXN: Math.max(0, Number(parsed.cashShiftSession.fondoInicialMXN) || 0),
            trabajadorId: parsed.cashShiftSession.trabajadorId || activeUserId,
            trabajadorNombre:
              !parsed.cashShiftSession.trabajadorNombre ||
              parsed.cashShiftSession.trabajadorNombre === 'Dueño / Administrador' ||
              /^recepci[oó]n\s*[\/·-]\s*trabajador$/i.test(parsed.cashShiftSession.trabajadorNombre)
                ? activeUserObj?.nombre || 'Admin'
                : parsed.cashShiftSession.trabajadorNombre,
            openedAt: parsed.cashShiftSession.openedAt || new Date().toISOString(),
            openedDateISO:
              parsed.cashShiftSession.openedDateISO ||
              (parsed.cashShiftSession.openedAt && !Number.isNaN(new Date(parsed.cashShiftSession.openedAt).getTime())
                ? getLocalDateString(new Date(parsed.cashShiftSession.openedAt))
                : getLocalDateString()),
            openedHora24: parsed.cashShiftSession.openedHora24 || '06:00',
            closedAt: parsed.cashShiftSession.closedAt || null,
          }
        : parsed.currentShift && typeof parsed.currentShift === 'object'
        ? {
            isOpen: true,
            turno: parsed.currentShift.turno || 'Matutino',
            fondoInicialMXN: 500,
            trabajadorId: parsed.currentShift.trabajadorId || activeUserId,
            trabajadorNombre: parsed.currentShift.trabajadorNombre || 'Recepción',
            openedAt: parsed.currentShift.openedAt || new Date().toISOString(),
            openedDateISO:
              parsed.currentShift.openedAt && !Number.isNaN(new Date(parsed.currentShift.openedAt).getTime())
                ? getLocalDateString(new Date(parsed.currentShift.openedAt))
                : getLocalDateString(),
            openedHora24: '06:00',
            closedAt: null,
          }
        : fallback.cashShiftSession,
    auditTrail: stampCollectionGymId(
      Array.isArray(parsed.auditTrail) ? parsed.auditTrail : fallback.auditTrail,
      activeGymId
    ),
    lastCheckinDisplay:
      parsed.lastCheckinDisplay && typeof parsed.lastCheckinDisplay === 'object'
        ? parsed.lastCheckinDisplay
        : null,
    baseOccupancy:
      typeof parsed.baseOccupancy === 'number'
        ? parsed.baseOccupancy
        : fallback.baseOccupancy,
    graceRuleEnabled:
      typeof parsed.graceRuleEnabled === 'boolean'
        ? parsed.graceRuleEnabled
        : fallback.graceRuleEnabled,
    graceDaysLimit: 1,
    timeSlot: ['valle', 'media', 'pico'].includes(parsed.timeSlot)
      ? parsed.timeSlot
      : fallback.timeSlot,
    users: stampCollectionGymId(users, activeGymId),
    activeUserId,
  };
}

export function loadGymState(preferredGymId = null) {
  const fallback = getDefaultGymState();
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return fallback;
    }
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const baseState = raw ? normalizeLoadedState(JSON.parse(raw)) : fallback;
    const targetGymId = preferredGymId || baseState.gymConfig?.gym_id || DEFAULT_GYM_ID;

    // Overlay strictly-scoped jso_${gym_id}_* slices if present in localStorage
    const scopedSettings = loadScopedGymDomain(targetGymId, 'gymSettings');
    if (scopedSettings && typeof scopedSettings === 'object' && scopedSettings.gym_id === targetGymId) {
      baseState.gymConfig = { ...baseState.gymConfig, ...scopedSettings };
    }
    return baseState;
  } catch (err) {
    console.warn('J$O: fallo al leer localStorage, restaurando valores iniciales.', err);
    return fallback;
  }
}

export function saveGymState(state) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return false;
    }
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // QuotaExceeded recovery: compact old high-volume logs while preserving members, config, products, cash & users
      const compacted = {
        ...state,
        auditTrail: Array.isArray(state?.auditTrail) ? state.auditTrail.slice(0, 15) : [],
        accessLogs: Array.isArray(state?.accessLogs) ? state.accessLogs.slice(0, 50) : [],
        inventoryMovements: Array.isArray(state?.inventoryMovements)
          ? state.inventoryMovements.slice(0, 60)
          : [],
        shiftHistory: Array.isArray(state?.shiftHistory)
          ? state.shiftHistory.map((cut, idx) =>
              idx < 10 ? cut : { ...cut, detalles: undefined }
            )
          : [],
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(compacted));
    }
    syncScopedGymStorage(state);
    mirrorStateToIndexedDB(state?.gymConfig?.gym_id || DEFAULT_GYM_ID, state);
    return true;
  } catch (err) {
    console.warn('J$O: no se pudo guardar en localStorage (posible límite de cuota).', err);
    return false;
  }
}

export function loadPosCart() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(POS_CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function savePosCart(cart = []) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    window.localStorage.setItem(POS_CART_STORAGE_KEY, JSON.stringify(Array.isArray(cart) ? cart : []));
    return true;
  } catch {
    return false;
  }
}

export function resetGymState() {
  const fresh = getDemoGymState();
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
    }
  } catch (err) {
    console.warn('GymFlow OS: error al restaurar localStorage.', err);
  }
  return fresh;
}

/** Reinicia todo el sistema en ceros ($0 y 0 registros) borrando datos residuales de prueba en localStorage. */
export function resetSystemToZero(currentState = null) {
  const base = getDefaultGymState();
  const preservedGymId = currentState?.gymConfig?.gym_id || base.gymConfig.gym_id;
  const zeroState = {
    ...base,
    gymConfig: currentState?.gymConfig
      ? { ...base.gymConfig, ...currentState.gymConfig, gym_id: preservedGymId }
      : base.gymConfig,
    gyms:
      Array.isArray(currentState?.gyms) && currentState.gyms.length > 0
        ? currentState.gyms
        : base.gyms,
    users:
      Array.isArray(currentState?.users) && currentState.users.length > 0
        ? stampCollectionGymId(currentState.users, preservedGymId)
        : stampCollectionGymId(base.users, preservedGymId),
    activeUserId: currentState?.activeUserId || base.activeUserId,
    products:
      Array.isArray(currentState?.products) && currentState.products.length > 0
        ? stampCollectionGymId(currentState.products, preservedGymId)
        : base.products,
    machines:
      Array.isArray(currentState?.machines) && currentState.machines.length > 0
        ? stampCollectionGymId(currentState.machines, preservedGymId)
        : base.machines,
  };
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(STORAGE_KEY);
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(zeroState));
      mirrorStateToIndexedDB(preservedGymId, zeroState);
    }
  } catch (err) {
    console.warn('GymFlow OS: error al reiniciar sistema en ceros.', err);
  }
  return zeroState;
}

function normalizeResetEpochKey(gymId = 'default') {
  const clean = String(gymId || '').trim();
  if (!clean || clean === DEFAULT_GYM_ID || clean === 'default') return 'default';
  return clean;
}

export function getLocalResetEpoch(gymId = 'default') {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 0;
    const raw = window.localStorage.getItem(RESET_EPOCH_STORAGE_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw);
    const key = normalizeResetEpochKey(gymId);
    return Number(parsed?.[key]) || 0;
  } catch {
    return 0;
  }
}

export function setLocalResetEpoch(gymId = 'default', epoch = 0) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 0;
    const raw = window.localStorage.getItem(RESET_EPOCH_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    const map = parsed && typeof parsed === 'object' ? parsed : {};
    const key = normalizeResetEpochKey(gymId);
    const val = Math.max(0, Number(epoch) || 0);
    map[key] = val;
    window.localStorage.setItem(RESET_EPOCH_STORAGE_KEY, JSON.stringify(map));
    return val;
  } catch {
    return 0;
  }
}

/** Purga por completo caché local (STORAGE_KEY, llaves jso_${gymId}_*, syncQueue e IndexedDB). */
export async function clearAllLocalBrowserCache(gymId = 'default', options = {}) {
  const preserveResetEpoch = options?.preserveResetEpoch !== false;
  const savedEpochsRaw =
    preserveResetEpoch && typeof window !== 'undefined' && window.localStorage
      ? window.localStorage.getItem(RESET_EPOCH_STORAGE_KEY)
      : null;

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const scopes = Array.from(
        new Set([
          String(gymId || '').trim(),
          normalizeResetEpochKey(gymId),
          DEFAULT_GYM_ID,
          'default',
          'black-horse',
        ].filter(Boolean))
      );
      const domains = [
        'gymSettings',
        'members',
        'staff',
        'inventory',
        'movements',
        'shifts',
        'machines',
        'access_logs',
      ];
      window.localStorage.removeItem(STORAGE_KEY);
      window.localStorage.removeItem(POS_CART_STORAGE_KEY);
      window.localStorage.removeItem('jso_sync_queue');
      window.localStorage.removeItem('jso_offline_queue');
      window.localStorage.removeItem('gymflow_sync_queue_v1');
      clearLocalAuditBackup();
      for (const sc of scopes) {
        for (const dom of domains) {
          window.localStorage.removeItem(`jso_${sc}_${dom}`);
        }
      }
      if (savedEpochsRaw) {
        window.localStorage.setItem(RESET_EPOCH_STORAGE_KEY, savedEpochsRaw);
      }
    }
  } catch {
    // Non-fatal
  }

  await purgeAllIndexedDBData();
}

export function roundMoney(amount) {
  return Math.round((Number(amount) || 0) * 100) / 100;
}

export function formatMXN(amount) {
  const value = Number(amount) || 0;
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatTimeNow() {
  return new Date().toLocaleTimeString('es-MX', {
    timeZone: 'America/Mexico_City',
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatShortTimeNow() {
  return new Date().toLocaleTimeString('es-MX', {
    timeZone: 'America/Mexico_City',
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
  });
}

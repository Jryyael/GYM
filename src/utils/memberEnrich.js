const MS_PER_DAY = 24 * 60 * 60 * 1000;
export const MEXICO_TIMEZONE = 'America/Mexico_City';

export function normalizeText(str = '') {
  return String(str)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function getMexicoDateString(date = new Date()) {
  if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date.trim())) {
    return date.trim();
  }
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: MEXICO_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(d);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;
    if (y && m && day) return `${y}-${m}-${day}`;
  } catch {
    // Fallback below
  }
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getMexicoYesterdayString(referenceDate = new Date()) {
  const todayISO = getMexicoDateString(referenceDate);
  if (!todayISO) return '';
  const noonUtc = new Date(`${todayISO}T18:00:00.000Z`);
  return getMexicoDateString(new Date(noonUtc.getTime() - MS_PER_DAY));
}

export function getMexicoTimeHHMM(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '12:00';
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: MEXICO_TIMEZONE,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      hourCycle: 'h23',
    }).formatToParts(d);
    const rawHh = parts.find((p) => p.type === 'hour')?.value || '12';
    const hh = rawHh === '24' ? '00' : rawHh;
    const mm = parts.find((p) => p.type === 'minute')?.value || '00';
    return `${hh}:${mm}`;
  } catch {
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  }
}

export function getMexicoDateTimeParts(inputDate = new Date()) {
  if (typeof inputDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(inputDate.trim())) {
    return { fecha: inputDate.trim(), hora: '00:00' };
  }
  const parsed = inputDate instanceof Date ? inputDate : new Date(inputDate);
  const d = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: MEXICO_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      hourCycle: 'h23',
    }).formatToParts(d);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;
    const rawHh = parts.find((p) => p.type === 'hour')?.value || '00';
    const hh = rawHh === '24' ? '00' : rawHh;
    const mm = parts.find((p) => p.type === 'minute')?.value || '00';
    if (y && m && day) {
      return { fecha: `${y}-${m}-${day}`, hora: `${hh}:${mm}` };
    }
  } catch {
    // Fallback below
  }
  return {
    fecha: getMexicoDateString(d) || getMexicoDateString(new Date()),
    hora: getMexicoTimeHHMM(d),
  };
}

export function toISODate(date = new Date()) {
  return getMexicoDateString(date) || getMexicoDateString(new Date());
}

export const getLocalDateString = toISODate;

export function addDaysISO(baseDateStr, daysToAdd) {
  const base = baseDateStr ? new Date(`${baseDateStr}T12:00:00`) : new Date();
  const next = new Date(base.getTime() + daysToAdd * MS_PER_DAY);
  return toISODate(next);
}

/**
 * Adds calendar months cleanly (clamping end-of-month) plus extra courtesy days.
 */
export function addMonthsAndDaysISO(baseDateStr, monthsToAdd = 1, extraDays = 1) {
  const base = baseDateStr ? new Date(`${baseDateStr}T12:00:00`) : new Date();
  const targetDay = base.getDate();
  const moved = new Date(base.getFullYear(), base.getMonth() + monthsToAdd, 1, 12, 0, 0);
  const lastDayOfTargetMonth = new Date(
    moved.getFullYear(),
    moved.getMonth() + 1,
    0,
    12,
    0,
    0
  ).getDate();
  moved.setDate(Math.min(targetDay, lastDayOfTargetMonth));
  const withExtra = new Date(moved.getTime() + extraDays * MS_PER_DAY);
  return toISODate(withExtra);
}

export const PLAN_DISCIPLINE_OPTIONS = [
  { value: 'pesas', label: 'Pesas' },
  { value: 'zumba', label: 'Zumba' },
  { value: 'box', label: 'Box' },
  { value: 'mixto', label: 'Mixto' },
];

export function normalizePlanDiscipline(rawDiscipline = '', planNameOrId = '') {
  const cleanRaw = normalizeText(rawDiscipline);
  if (cleanRaw === 'pesas' || cleanRaw === 'fitness' || cleanRaw === 'gimnasio' || cleanRaw === 'gym') {
    return 'pesas';
  }
  if (cleanRaw === 'zumba' || cleanRaw === 'baile') {
    return 'zumba';
  }
  if (cleanRaw === 'box' || cleanRaw === 'boxeo' || cleanRaw === 'boxing') {
    return 'box';
  }
  if (cleanRaw === 'mixto' || cleanRaw === 'combo' || cleanRaw === 'full' || cleanRaw === 'all') {
    return 'mixto';
  }
  const hint = normalizeText(planNameOrId);
  if (/\bzumba\b|\bbaile\b/.test(hint)) return 'zumba';
  if (/\bbox\b|\bboxeo\b|\bboxing\b/.test(hint)) return 'box';
  if (/\bmixto\b|\bcombo\b|\bfull\s*pass\b|\btodas?\b/.test(hint)) return 'mixto';
  return 'pesas';
}

export function getPlanDisciplineLabel(rawDiscipline = '', planNameOrId = '') {
  const key = normalizePlanDiscipline(rawDiscipline, planNameOrId);
  return PLAN_DISCIPLINE_OPTIONS.find((opt) => opt.value === key)?.label || 'Pesas';
}

export function getPlanDisciplineBadgeMeta(rawDiscipline = '', planNameOrId = '') {
  const key = normalizePlanDiscipline(rawDiscipline, planNameOrId);
  if (key === 'zumba') {
    return {
      key,
      label: 'Zumba',
      darkBadgeCls: 'border-fuchsia-400/35 bg-fuchsia-500/12 text-fuchsia-200',
      lightBadgeCls: 'border-fuchsia-200 bg-fuchsia-50 text-fuchsia-700',
    };
  }
  if (key === 'box') {
    return {
      key,
      label: 'Box',
      darkBadgeCls: 'border-amber-400/35 bg-amber-500/12 text-amber-200',
      lightBadgeCls: 'border-amber-200 bg-amber-50 text-amber-800',
    };
  }
  if (key === 'mixto') {
    return {
      key,
      label: 'Mixto',
      darkBadgeCls: 'border-sky-400/35 bg-sky-500/12 text-sky-200',
      lightBadgeCls: 'border-sky-200 bg-sky-50 text-sky-700',
    };
  }
  return {
    key: 'pesas',
    label: 'Pesas',
    darkBadgeCls: 'border-white/15 bg-white/[0.06] text-zinc-200',
    lightBadgeCls: 'border-zinc-200 bg-zinc-100 text-zinc-700',
  };
}

export const CANONICAL_PLANS_FALLBACK = [
  { id: 'mensual', name: 'Mensualidad', duration_days: 30, price: 750, discipline: 'pesas', sort_order: 1, is_active: true, active: true },
  { id: 'estudiante', name: 'Mensualidad Estudiante', duration_days: 30, price: 600, discipline: 'pesas', sort_order: 2, is_active: true, active: true },
  { id: 'quincena', name: 'Quincena', duration_days: 15, price: 420, discipline: 'pesas', sort_order: 3, is_active: true, active: true },
  { id: 'semana', name: 'Semana', duration_days: 7, price: 260, discipline: 'pesas', sort_order: 4, is_active: true, active: true },
  { id: 'visita', name: 'Visita', duration_days: 1, price: 90, discipline: 'pesas', sort_order: 5, is_active: true, active: true },
];

export const CANONICAL_SCHEDULES_FALLBACK = [
  { day_of_week: 1, day_name: 'Lunes', is_open: true, open_time: '06:00', close_time: '22:00' },
  { day_of_week: 2, day_name: 'Martes', is_open: true, open_time: '06:00', close_time: '22:00' },
  { day_of_week: 3, day_name: 'Miércoles', is_open: true, open_time: '06:00', close_time: '22:00' },
  { day_of_week: 4, day_name: 'Jueves', is_open: true, open_time: '06:00', close_time: '22:00' },
  { day_of_week: 5, day_name: 'Viernes', is_open: true, open_time: '06:00', close_time: '22:00' },
  { day_of_week: 6, day_name: 'Sábado', is_open: true, open_time: '07:00', close_time: '18:00' },
  { day_of_week: 7, day_name: 'Domingo', is_open: false, open_time: '08:00', close_time: '14:00' },
];

const SCHEDULE_DAY_KEYS = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo'];

function formatTimeHHMM(raw, fallback = '06:00') {
  const s = String(raw || '').trim();
  const match = s.match(/^(\d{2}:\d{2})/);
  return match ? match[1] : fallback;
}

export function normalizeGymSchedules(rawSchedules = null, fallbackOpeningDays = null, fallbackHorario = null) {
  const arr = Array.isArray(rawSchedules) ? rawSchedules : [];
  const byDow = new Map();
  for (const r of arr) {
    if (!r || typeof r !== 'object') continue;
    const dow = Number(r.day_of_week);
    if (dow >= 1 && dow <= 7) {
      byDow.set(dow, r);
    }
  }
  const openTimeFallback = formatTimeHHMM(fallbackHorario?.apertura, '06:00');
  const closeTimeFallback = formatTimeHHMM(fallbackHorario?.cierre, '22:00');

  return CANONICAL_SCHEDULES_FALLBACK.map((def) => {
    const found = byDow.get(def.day_of_week);
    const dayKey = SCHEDULE_DAY_KEYS[def.day_of_week - 1];
    const defaultOpenFlag =
      fallbackOpeningDays && typeof fallbackOpeningDays[dayKey] === 'boolean'
        ? fallbackOpeningDays[dayKey]
        : def.is_open;
    return {
      ...(found?.id ? { id: found.id } : {}),
      ...(found?.gym_id ? { gym_id: found.gym_id } : {}),
      day_of_week: def.day_of_week,
      day_name: String(found?.day_name || def.day_name).trim() || def.day_name,
      is_open: found && typeof found.is_open === 'boolean' ? found.is_open : Boolean(defaultOpenFlag),
      open_time: formatTimeHHMM(found?.open_time, def.day_of_week <= 5 ? openTimeFallback : def.open_time),
      close_time: formatTimeHHMM(found?.close_time, def.day_of_week <= 5 ? closeTimeFallback : def.close_time),
    };
  });
}

export function schedulesToDiasApertura(schedules = []) {
  const normalized = normalizeGymSchedules(schedules);
  const out = {};
  normalized.forEach((row) => {
    const key = SCHEDULE_DAY_KEYS[row.day_of_week - 1];
    if (key) out[key] = Boolean(row.is_open);
  });
  return out;
}

const LEGACY_PLAN_ID_MAP = {
  'plan-mensualidad': 'mensual',
  'plan-mensualidad-estudiante': 'estudiante',
  'plan-quincena': 'quincena',
  'plan-semana': 'semana',
  'plan-visita': 'visita',
};

export function normalizeMembershipPlans(rawPlans = null, preciosPlanes = null) {
  const arr = Array.isArray(rawPlans) ? rawPlans : [];
  const priceMap = preciosPlanes && typeof preciosPlanes === 'object' ? preciosPlanes : {};
  const activeRows = arr.filter(
    (p) => p && typeof p === 'object' && p.active !== false && p.is_active !== false
  );

  if (activeRows.length > 0) {
    const normalized = [];
    const seenKeys = new Set();
    activeRows.forEach((p, idx) => {
      const rawId = String(p.id || '').trim();
      const lowId = rawId.toLowerCase();
      const canonicalId = LEGACY_PLAN_ID_MAP[lowId] || rawId;
      const resolvedName = String(p.name || p.nombre || canonicalId || `Plan ${idx + 1}`).trim();
      const dedupeKey = String(canonicalId || resolvedName).toLowerCase();
      if (!dedupeKey || seenKeys.has(dedupeKey)) return;
      seenKeys.add(dedupeKey);

      const fallbackDef = CANONICAL_PLANS_FALLBACK.find(
        (d) =>
          d.id === lowId ||
          d.id === canonicalId.toLowerCase() ||
          d.name.toLowerCase() === resolvedName.toLowerCase()
      );
      const overridePrice = priceMap[resolvedName] ?? priceMap[resolvedName.toLowerCase()];
      const resolvedPrice = Number(p.price ?? p.precio ?? overridePrice ?? fallbackDef?.price);
      const resolvedDays = Number(
        p.duration_days ?? p.dias ?? fallbackDef?.duration_days ?? 30
      );
      const resolvedSort =
        Number(p.sort_order ?? fallbackDef?.sort_order ?? idx + 1) || idx + 1;
      const resolvedId =
        canonicalId ||
        resolvedName
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_|_$/g, '') ||
        `plan_${idx + 1}`;

      normalized.push({
        id: resolvedId,
        ...(p.gym_id ? { gym_id: p.gym_id } : {}),
        name: resolvedName,
        duration_days:
          Number.isFinite(resolvedDays) && resolvedDays > 0 ? Math.round(resolvedDays) : 30,
        price:
          Number.isFinite(resolvedPrice) && resolvedPrice > 0
            ? resolvedPrice
            : fallbackDef?.price || 100,
        discipline: normalizePlanDiscipline(p.discipline, `${resolvedId} ${resolvedName}`),
        sort_order: resolvedSort,
        is_active: true,
        active: true,
      });
    });
    return normalized.sort((a, b) => a.sort_order - b.sort_order);
  }

  return CANONICAL_PLANS_FALLBACK.map((def) => {
    const overridePrice = priceMap[def.name] ?? priceMap[def.name.toLowerCase()];
    const resolvedPrice = Number(overridePrice ?? def.price);
    return {
      id: def.id,
      name: def.name,
      duration_days: def.duration_days,
      price: Number.isFinite(resolvedPrice) && resolvedPrice > 0 ? resolvedPrice : def.price,
      discipline: normalizePlanDiscipline(def.discipline, `${def.id} ${def.name}`),
      sort_order: def.sort_order,
      is_active: true,
      active: true,
    };
  }).sort((a, b) => a.sort_order - b.sort_order);
}

const MEMBERSHIP_PLAN_ALIAS_MAP = {
  mensualidad: 'Mensualidad General',
  mensual: 'Mensualidad General',
  general: 'Mensualidad General',
  'mensualidad general': 'Mensualidad General',
  estudiante: 'Mensualidad Estudiante',
  'mensualidad estudiante': 'Mensualidad Estudiante',
  quincenal: 'Quincena',
  quincena: 'Quincena',
  semanal: 'Semana',
  semana: 'Semana',
  box: 'Mensualidad Box',
  'mensualidad box': 'Mensualidad Box',
  visita: 'Visita',
  dia: 'Visita',
  diario: 'Visita',
  'acceso socios': 'Acceso Socios',
  acceso_socios: 'Acceso Socios',
};

const MEMBERSHIP_CANONICAL_ALIASES = {
  'mensualidad general': ['Mensualidad General', 'Mensualidad', 'mensualidad general', 'mensualidad', 'mensual', 'general'],
  mensualidad: ['Mensualidad', 'Mensualidad General', 'mensualidad', 'mensual', 'general'],
  'mensualidad estudiante': ['Mensualidad Estudiante', 'Estudiante', 'mensualidad estudiante', 'estudiante'],
  quincena: ['Quincena', 'quincena', 'quincenal'],
  semana: ['Semana', 'semana', 'semanal'],
  'mensualidad box': ['Mensualidad Box', 'Box', 'mensualidad box', 'box'],
  visita: ['Visita', 'visita', 'dia', 'diario'],
  'acceso socios': ['Acceso Socios', 'acceso socios', 'acceso_socios'],
};

export function resolveMembershipPlan(planNameOrId, membershipPlans = []) {
  const activePlans = (Array.isArray(membershipPlans) ? membershipPlans : []).filter(
    (p) => p && typeof p === 'object' && p.active !== false && p.is_active !== false
  );
  if (activePlans.length === 0) return null;

  const rawStr = String(planNameOrId || '').trim();
  const normQuery = normalizeText(rawStr);
  const rawLower = rawStr.toLowerCase();
  const canonicalTargetName =
    MEMBERSHIP_PLAN_ALIAS_MAP[normQuery] ||
    MEMBERSHIP_PLAN_ALIAS_MAP[rawLower] ||
    '';
  const normCanonical = normalizeText(canonicalTargetName);

  if (normQuery) {
    const directMatch = activePlans.find((p) => {
      const pIdNorm = normalizeText(p.id || '');
      const pNameNorm = normalizeText(p.name || p.nombre || '');
      return (
        (pIdNorm && (pIdNorm === normQuery || String(p.id || '').trim().toLowerCase() === rawLower)) ||
        (pNameNorm && pNameNorm === normQuery)
      );
    });
    if (directMatch) return directMatch;
  }

  if (normCanonical) {
    const aliasMatch = activePlans.find((p) => {
      const pIdNorm = normalizeText(p.id || '');
      const pNameNorm = normalizeText(p.name || p.nombre || '');
      if (pNameNorm === normCanonical) return true;
      if (normCanonical === 'mensualidad general' && (pNameNorm === 'mensualidad' || pIdNorm === 'mensual' || pIdNorm === 'plan mensualidad')) {
        return true;
      }
      if (normCanonical === 'acceso socios' && pIdNorm === 'acceso_socios') return true;
      return false;
    });
    if (aliasMatch) return aliasMatch;
  }

  return (
    activePlans.find((p) => {
      const pNameNorm = normalizeText(p.name || p.nombre || '');
      const pIdNorm = normalizeText(p.id || '');
      return pNameNorm === 'mensualidad general' || pNameNorm === 'mensualidad' || pNameNorm.includes('mensual') || pIdNorm.includes('mensual');
    }) || activePlans[0]
  );
}

export function buildPricesMapFromPlans(plans = []) {
  const normalized = normalizeMembershipPlans(plans);
  const map = {};
  normalized.forEach((p) => {
    const price = Number(p.price) || 0;
    if (p.name) {
      map[p.name] = price;
      const normName = normalizeText(p.name);
      if (normName) map[normName] = price;
    }
    if (p.id) {
      map[p.id] = price;
      const normId = normalizeText(p.id);
      if (normId) map[normId] = price;
    }
  });
  normalized.forEach((p) => {
    const price = Number(p.price) || 0;
    const normName = normalizeText(p.name);
    const aliases = MEMBERSHIP_CANONICAL_ALIASES[normName] || [];
    aliases.forEach((aliasKey) => {
      if (map[aliasKey] === undefined) {
        map[aliasKey] = price;
      }
    });
  });
  return map;
}

export function resolvePlanDurationDays(feeType = 'Mensualidad', plans = null) {
  const key = String(feeType || 'Mensualidad').toLowerCase().trim();
  const list = Array.isArray(plans) && plans.length > 0 ? plans : CANONICAL_PLANS_FALLBACK;
  const matched = list.find((p) => String(p?.name || '').toLowerCase().trim() === key);
  if (matched && Number(matched.duration_days) > 0) {
    return Math.round(Number(matched.duration_days));
  }
  if (key.includes('estudiante')) return 30;
  if (key === 'mensualidad') return 30;
  if (key === 'quincena') return 15;
  if (key === 'semana') return 7;
  if (key === 'visita') return 1;
  if (key === 'trimestral') return 90;
  return 30;
}

/**
 * Calculates expiry ISO date for a plan using duration_days.
 * - Active members renewing in advance stack from baseDateStr (current expiry_date).
 * - "Visita" (1 day) always resolves to today (toISODate()) so it expires at the end of the day.
 */
export function computeMembershipExpiryISO(
  baseDateStr,
  feeType = 'Mensualidad',
  explicitDurationDays = null,
  plans = null
) {
  const key = String(feeType || 'Mensualidad').toLowerCase().trim();
  const days =
    Number.isFinite(Number(explicitDurationDays)) && Number(explicitDurationDays) > 0
      ? Math.round(Number(explicitDurationDays))
      : resolvePlanDurationDays(feeType, plans);

  if (days === 1 || key === 'visita') {
    return toISODate();
  }
  const today = toISODate();
  const effectiveBase =
    baseDateStr && String(baseDateStr).slice(0, 10) > today
      ? String(baseDateStr).slice(0, 10)
      : today;
  return addDaysISO(effectiveBase, days);
}

/**
 * Calcula diferencia exacta en días calendario (YYYY-MM-DD) respecto a hoy en America/Mexico_City.
 * Retorna entero positivo si vence en el futuro, 0 si vence hoy, negativo si ya venció, o null si es inválida.
 */
export function diffCalendarDaysMX(expiryDateStr, todayMX = getMexicoDateString()) {
  const cleanTarget = String(expiryDateStr || '').trim().slice(0, 10);
  const cleanToday = String(todayMX || getMexicoDateString() || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanTarget) || !/^\d{4}-\d{2}-\d{2}$/.test(cleanToday)) {
    return null;
  }
  const [ty, tm, td] = cleanTarget.split('-').map(Number);
  const [oy, om, od] = cleanToday.split('-').map(Number);
  const targetUtc = Date.UTC(ty, tm - 1, td);
  const todayUtc = Date.UTC(oy, om - 1, od);
  if (!Number.isFinite(targetUtc) || !Number.isFinite(todayUtc)) return null;
  return Math.trunc((targetUtc - todayUtc) / MS_PER_DAY);
}

export function diffDaysFromToday(targetDateStr, now = new Date()) {
  return diffCalendarDaysMX(targetDateStr, getMexicoDateString(now));
}

export function computeTenureMonths(member, now = new Date()) {
  const renewals = Number(member.renovacionesTotales) || 0;
  if (!member.fechaInicioGym) {
    return Math.max(1, renewals || 1);
  }
  const start = new Date(`${member.fechaInicioGym}T12:00:00`);
  if (Number.isNaN(start.getTime())) {
    return Math.max(1, renewals || 1);
  }
  const monthDiff =
    (now.getFullYear() - start.getFullYear()) * 12 + (now.getMonth() - start.getMonth()) + 1;
  return Math.max(1, monthDiff, renewals);
}

export function groupRoutineHistory(member, mesesEnGym) {
  const totalMonths = Math.max(1, Number(mesesEnGym) || 1);
  const rawHistory = Array.isArray(member.historialRutinas) ? member.historialRutinas : [];
  const fallbackGoal = member.objetivo || 'Ganar masa muscular';

  if (rawHistory.length === 0) {
    const texto =
      totalMonths === 1
        ? `Mes 1: ${fallbackGoal}`
        : `Mes 1 al ${totalMonths}: ${fallbackGoal}`;
    return [{ mesInicio: 1, mesFin: totalMonths, objetivo: fallbackGoal, texto }];
  }

  const byMonth = new Map();
  for (const item of rawHistory) {
    const mes = Math.min(totalMonths, Math.max(1, Math.round(Number(item.mesNumero) || 1)));
    const obj = String(item.objetivo || fallbackGoal).trim();
    byMonth.set(mes, obj);
  }

  const orderedPoints = [...byMonth.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([mesInicio, objetivo]) => ({ mesInicio, objetivo }));

  if (orderedPoints[0].mesInicio > 1) {
    orderedPoints.unshift({ mesInicio: 1, objetivo: orderedPoints[0].objetivo });
  }

  const dedupedPoints = [];
  for (const pt of orderedPoints) {
    const prev = dedupedPoints[dedupedPoints.length - 1];
    if (prev && normalizeText(prev.objetivo) === normalizeText(pt.objetivo)) {
      continue;
    }
    dedupedPoints.push(pt);
  }

  return dedupedPoints.map((pt, idx) => {
    const nextPt = dedupedPoints[idx + 1];
    const mesFin = nextPt ? Math.max(pt.mesInicio, nextPt.mesInicio - 1) : totalMonths;
    const texto =
      pt.mesInicio === mesFin
        ? `Mes ${pt.mesInicio}: ${pt.objetivo}`
        : `Mes ${pt.mesInicio} al ${mesFin}: ${pt.objetivo}`;
    return {
      mesInicio: pt.mesInicio,
      mesFin,
      objetivo: pt.objetivo,
      texto,
    };
  });
}

export function appendRoutineHistoryEntry(member, newObjetivo, now = new Date()) {
  const totalMonths = computeTenureMonths(member, now);
  const currentHistory = Array.isArray(member.historialRutinas)
    ? [...member.historialRutinas]
    : [
        {
          mesNumero: 1,
          fecha: member.fechaInicioGym || toISODate(now),
          objetivo: member.objetivo || newObjetivo,
        },
      ];

  const today = toISODate(now);
  const cleanNew = String(newObjetivo || '').trim();
  if (!cleanNew) return currentHistory;

  const last = currentHistory[currentHistory.length - 1];
  if (last && normalizeText(last.objetivo) === normalizeText(cleanNew)) {
    return currentHistory;
  }

  if (last && Number(last.mesNumero) === totalMonths) {
    currentHistory[currentHistory.length - 1] = {
      mesNumero: totalMonths,
      fecha: today,
      objetivo: cleanNew,
    };
    return currentHistory;
  }

  currentHistory.push({
    mesNumero: totalMonths,
    fecha: today,
    objetivo: cleanNew,
  });
  return currentHistory;
}

export function hasMemberRenewedAfterSignup(member, options = {}) {
  if (!member) return false;
  const { renewals = [], transactions = [], plans = null } = options;
  const memberId = String(member.id || '');
  const rawSignup = String(member.fechaInicioGym || member.created_at || '').trim().slice(0, 10);
  const signupDate = /^\d{4}-\d{2}-\d{2}$/.test(rawSignup) ? rawSignup : '';

  if (memberId && Array.isArray(renewals) && renewals.length > 0) {
    const memberRenewals = renewals.filter((r) => String(r?.memberId || '') === memberId);
    if (memberRenewals.length >= 2) return true;
    if (memberRenewals.length === 1) {
      const rDate = String(memberRenewals[0]?.fecha || '').trim().slice(0, 10);
      if (!signupDate || (rDate && rDate > signupDate)) return true;
    }
  }

  if (memberId && Array.isArray(transactions) && transactions.length > 0) {
    const memberTx = transactions.filter(
      (t) =>
        String(t?.memberId || '') === memberId &&
        t?.anulada !== true &&
        t?.categoria !== 'Tienda POS'
    );
    if (memberTx.length >= 2) return true;
    if (memberTx.length === 1) {
      const tDate = String(memberTx[0]?.fecha || '').trim().slice(0, 10);
      if (signupDate && tDate && tDate > signupDate) return true;
    }
  }

  const totalRenov = Number(member.renovacionesTotales);
  const lastPay = String(member.ultimoPagoFecha || '').trim().slice(0, 10);
  if (Number.isFinite(totalRenov) && totalRenov >= 2) return true;
  if (lastPay && /^\d{4}-\d{2}-\d{2}$/.test(lastPay)) {
    if (signupDate && lastPay > signupDate) return true;
    if (!signupDate && Number.isFinite(totalRenov) && totalRenov >= 1) return true;
  }

  const rawExpiry = String(member.expiry_date || member.fechaVencimiento || '').trim().slice(0, 10);
  if (signupDate && /^\d{4}-\d{2}-\d{2}$/.test(rawExpiry)) {
    const planDays = resolvePlanDurationDays(
      member.plan || member.tarifaHabitual || member.tipoPlan || 'Mensualidad',
      plans
    );
    const startMs = new Date(`${signupDate}T00:00:00`).getTime();
    const expMs = new Date(`${rawExpiry}T00:00:00`).getTime();
    if (!Number.isNaN(startMs) && !Number.isNaN(expMs)) {
      const spanDays = Math.round((expMs - startMs) / MS_PER_DAY);
      if (spanDays > planDays + 5) return true;
    }
  }

  return false;
}

export function resolveAdminMemberCardStatus(member, options = {}) {
  const { now = new Date() } = options;
  const todayMX = getMexicoDateString(now);
  const rawExpiry = String(member?.fechaVencimiento || member?.expiry_date || '').trim().slice(0, 10);
  const parsedDiff = /^\d{4}-\d{2}-\d{2}$/.test(rawExpiry)
    ? diffCalendarDaysMX(rawExpiry, todayMX)
    : null;
  const daysLeft =
    parsedDiff !== null
      ? parsedDiff
      : Number.isFinite(Number(member?.diasRestantes))
      ? Number(member.diasRestantes)
      : -999;

  if (daysLeft > 5) {
    return {
      daysLeft,
      expiryISO: rawExpiry,
      isExpired: false,
      tier: 'vigente',
      badgeText: `Vigente · Faltan ${daysLeft}d`,
      badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-300',
      dateSuffixText: '· Al corriente',
      dateSuffixClass: 'text-emerald-700 font-bold',
      nuncaRenovoExpired: false,
    };
  }

  if (daysLeft >= 0) {
    return {
      daysLeft,
      expiryISO: rawExpiry,
      isExpired: false,
      tier: 'por_vencer',
      badgeText: daysLeft === 0 ? 'Por vencer · Vence hoy' : `Por vencer · Faltan ${daysLeft}d`,
      badgeClass: 'bg-amber-50 text-amber-900 border-amber-300',
      dateSuffixText: '· Por vencer',
      dateSuffixClass: 'text-amber-700 font-bold',
      nuncaRenovoExpired: false,
    };
  }

  const daysAgo = Math.abs(daysLeft);
  const renewedAfterSignup = hasMemberRenewedAfterSignup(member, options);
  return {
    daysLeft,
    expiryISO: rawExpiry,
    isExpired: true,
    tier: 'vencido',
    badgeText: `Vencida · Venció hace ${daysAgo}d`,
    badgeClass: 'bg-red-50 text-red-800 border-red-300',
    dateSuffixText: renewedAfterSignup ? '· Vencida' : '· Nunca renovó',
    dateSuffixClass: 'text-red-700 font-bold',
    nuncaRenovoExpired: !renewedAfterSignup,
  };
}

export function enrichMember(member, now = new Date()) {
  const todayMX = getMexicoDateString(now);
  const rawExpiry = String(member.fechaVencimiento || member.expiry_date || '').trim().slice(0, 10);
  const diasDiff = diffCalendarDaysMX(rawExpiry, todayMX);
  const nuncaRenovo =
    (diasDiff === null || diasDiff < 0) && !hasMemberRenewedAfterSignup(member);

  let estadoVencimiento = 'al_dia';
  let estadoEtiqueta = 'Al día';
  let diasRestantes = diasDiff ?? 0;
  let diasVencido = 0;

  if (diasDiff === null || diasDiff < 0) {
    estadoVencimiento = 'vencido';
    estadoEtiqueta = 'Vencida';
    diasVencido = diasDiff === null ? 999 : Math.abs(diasDiff);
    diasRestantes = diasDiff ?? -999;
  } else if (diasDiff <= 1) {
    estadoVencimiento = 'por_vencer';
    estadoEtiqueta = 'Por vencer';
    diasRestantes = diasDiff;
    diasVencido = 0;
  }

  const diasDesdeUltimoPago = member.ultimoPagoFecha
    ? Math.abs(Math.min(0, diffDaysFromToday(member.ultimoPagoFecha, now) ?? 0))
    : null;

  const llevaRatoSinRenovar =
    diasVencido > 20 ||
    (diasDesdeUltimoPago !== null && diasDesdeUltimoPago > 20 && estadoVencimiento === 'vencido');

  const mesesEnGym = computeTenureMonths(member, now);
  const rutinasAgrupadas = groupRoutineHistory(member, mesesEnGym);
  const explicitAdeudo = Number(member.adeudoMXN);
  const adeudoMXN =
    Number.isFinite(explicitAdeudo) && explicitAdeudo > 0 ? explicitAdeudo : 0;
  const adeudoEtiqueta =
    adeudoMXN > 0 ? `$${adeudoMXN} MXN pendiente` : 'Al día ($0)';

  return {
    ...member,
    diasRestantes,
    estadoVencimiento,
    estadoEtiqueta,
    diasVencido,
    nuncaRenovo,
    llevaRatoSinRenovar,
    mesesEnGym,
    rutinasAgrupadas,
    adeudoMXN,
    adeudoEtiqueta,
  };
}

export function sortMembersByUrgency(enrichedMembers) {
  return [...enrichedMembers].sort((a, b) => {
    const aExp = a.estadoVencimiento === 'vencido' ? 1 : 0;
    const bExp = b.estadoVencimiento === 'vencido' ? 1 : 0;
    if (aExp !== bExp) return aExp - bExp;
    if (aExp === 0) return a.diasRestantes - b.diasRestantes;
    return a.diasVencido - b.diasVencido;
  });
}

export function buildCheckinWhatsApp({ gymConfig, member, enriched, routine }) {
  const firstName = (member?.nombre || 'Socio').split(' ')[0];
  let lines = '';

  if (routine?.esManualCoach && Array.isArray(routine.bloques) && routine.bloques.length > 0) {
    lines = routine.bloques
      .map((blk, bIdx) => {
        const names = (blk.ejercicios || [])
          .map((e) => `${e.machine.nombre} (${e.machine.ocupacionActual}% uso)`)
          .join(' + ');
        return `${bIdx + 1}. [${blk.blockLabel} · ${blk.series}x${blk.reps} · ${blk.descansoSeg}s] ${names}`;
      })
      .join('\n');
  } else {
    lines = (routine?.exercises || [])
      .slice(0, 6)
      .map(
        (ex, idx) =>
          `${idx + 1}. ${ex.machine.nombre} (${ex.series}x${ex.reps} · ${ex.machine.ocupacionActual}% uso)`
      )
      .join('\n');
  }

  const expiryReminder =
    enriched?.estadoVencimiento === 'por_vencer'
      ? `\n\nAviso: tu membresía vence en ${enriched.diasRestantes} día(s) (${member.fechaVencimiento}).`
      : '';

  const dayLine = routine?.esManualCoach
    ? `Rutina asignada: ${routine.titulo || routine.dayContext?.focusLabel || 'Personalizada'}`
    : routine?.dayContext
    ? `Hoy (${routine.dayContext.dayLabel}): ${routine.dayContext.focusLabel}`
    : 'Tu rutina estimada anti-saturación de hoy';

  const coachFirma = `Rutina asignada por Coach: ${
    routine?.coachNombre || member?.coachAsignado || gymConfig?.coachPrincipal || 'Osvaldo Sánchez'
  }`;

  const text = `¡Hola ${firstName}, bienvenido a ${gymConfig.nombreGym}!\n\n${dayLine}:\n${lines || 'Circuito libre en piso.'}${expiryReminder}\n\n${coachFirma}\n(Estimación sujeta a ocupación real en piso.)`;

  const rawDigits = String(member?.telefono || gymConfig?.whatsappNumero || '').replace(/\D/g, '');
  const phone = rawDigits.length === 10 ? `52${rawDigits}` : rawDigits;
  const waLink = phone
    ? `https://wa.me/${phone}?text=${encodeURIComponent(text)}`
    : `https://wa.me/?text=${encodeURIComponent(text)}`;

  return { text, waLink };
}

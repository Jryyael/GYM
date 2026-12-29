import { getMexicoDateString } from './memberEnrich.js';

export const WEEKDAY_KEYS_ORDER = [
  'lunes',
  'martes',
  'miercoles',
  'jueves',
  'viernes',
  'sabado',
  'domingo',
];

const JS_DAY_TO_KEY = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];

const DAY_LABELS = {
  lunes: 'Lunes',
  martes: 'Martes',
  miercoles: 'Miércoles',
  jueves: 'Jueves',
  viernes: 'Viernes',
  sabado: 'Sábado',
  domingo: 'Domingo',
};

const MONTH_NAMES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

export const DEFAULT_OPENING_DAYS = {
  lunes: true,
  martes: true,
  miercoles: true,
  jueves: true,
  viernes: true,
  sabado: true,
  domingo: false,
};

export function normalizeOpeningDays(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return WEEKDAY_KEYS_ORDER.reduce((acc, key) => {
    acc[key] = src[key] !== undefined ? Boolean(src[key]) : DEFAULT_OPENING_DAYS[key];
    return acc;
  }, {});
}

function toLocalISODate(d) {
  return getMexicoDateString(d);
}

function getMexicoNoonFromISO(dateISO) {
  return new Date(`${dateISO}T18:00:00.000Z`);
}

function shiftMexicoISODate(baseISO, deltaDays) {
  const anchor = getMexicoNoonFromISO(baseISO);
  return getMexicoDateString(new Date(anchor.getTime() + deltaDays * 86400000));
}

export function extractClosedDatesFromAnnouncements(announcements = []) {
  const set = new Set();
  if (!Array.isArray(announcements)) return set;
  for (const item of announcements) {
    if (!item || typeof item !== 'object') continue;
    if (item.active === false || item.activo === false) continue;
    const status = String(item.day_status || '').trim().toLowerCase();
    const rawEventDate = String(item.event_date || '').trim();
    const eventDate = /^\d{4}-\d{2}-\d{2}/.test(rawEventDate) ? rawEventDate.slice(0, 10) : '';
    const isProtected =
      item.protect_streak === true || (status === 'closed' && item.protect_streak !== false);
    if (isProtected && eventDate) {
      set.add(eventDate);
    }
  }
  return set;
}

export function extractCheckinDatesForMember(memberId, accessLogs = [], fallbackDateISO = '') {
  const dates = new Set();
  if (!memberId || !Array.isArray(accessLogs)) return dates;

  for (const log of accessLogs) {
    if (!log || typeof log !== 'object') continue;
    if (log.tipo === 'checkout' || log.tipo === 'salida' || log.tipoEvento === 'salida') continue;

    const logMemberId = log.memberId || log.member_id || log.socioId;
    if (logMemberId !== memberId) continue;

    const resultText = String(log.resultado || '').toLowerCase();
    const isAllowed =
      log.permitido === true ||
      (log.permitido !== false &&
        (resultText.includes('concedido') || resultText.includes('permitido') || resultText === ''));
    if (!isAllowed) continue;

    let dateStr = '';
    if (typeof log.fecha === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(log.fecha)) {
      dateStr = log.fecha;
    } else if (typeof (log.created_at || log.timestamp) === 'string') {
      dateStr = getMexicoDateString(log.created_at || log.timestamp);
    } else if (fallbackDateISO) {
      dateStr = fallbackDateISO;
    }
    if (dateStr) dates.add(dateStr);
  }
  return dates;
}

/**
 * Calcula la racha protegida al momento de registrar un check-in nuevo (huella o QR):
 * - Cualquier día intermedio cerrado (domingo inhábil o `day_status = 'closed'`) congela y protege la racha.
 * - Un segundo check-in el mismo día (`America/Mexico_City`) mantiene la racha sin duplicarla.
 */
export function computeProtectedStreakOnCheckin({
  member,
  accessLogs = [],
  closedDates = [],
  announcements = [],
  diasApertura = DEFAULT_OPENING_DAYS,
  now = new Date(),
} = {}) {
  const todayISO = getMexicoDateString(now);
  const openDays = normalizeOpeningDays(diasApertura);
  const closedSet = new Set([
    ...extractClosedDatesFromAnnouncements(announcements),
    ...(Array.isArray(closedDates)
      ? closedDates.filter((d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d))
      : []),
  ]);

  const storedStreak = Math.max(
    0,
    Number(member?.streak ?? member?.rachaActual) || 0
  );
  const lastCheckinRaw = member?.last_checkin || member?.ultimoCheckin || '';
  const lastCheckinISO = lastCheckinRaw ? getMexicoDateString(lastCheckinRaw) : '';

  const checkedInSet = extractCheckinDatesForMember(member?.id, accessLogs, '');
  if (lastCheckinISO) checkedInSet.add(lastCheckinISO);

  if (lastCheckinISO === todayISO) {
    return Math.max(1, storedStreak);
  }

  for (let offset = 1; offset <= 60; offset += 1) {
    const dISO = shiftMexicoISODate(todayISO, -offset);
    const noonUtc = getMexicoNoonFromISO(dISO);
    const dayKey = JS_DAY_TO_KEY[noonUtc.getUTCDay()];
    const isGymClosed = closedSet.has(dISO) || !openDays[dayKey];
    if (isGymClosed) {
      continue;
    }
    if (checkedInSet.has(dISO)) {
      return Math.max(1, storedStreak) + 1;
    }
    return 1;
  }

  return storedStreak > 0 && lastCheckinISO ? storedStreak + 1 : 1;
}

export function computeMemberAttendanceStats({
  member,
  accessLogs = [],
  diasApertura = DEFAULT_OPENING_DAYS,
  closedDates = [],
  announcements = [],
  referenceDate = new Date(),
}) {
  const todayISO = toLocalISODate(referenceDate);
  const refNoonUtc = getMexicoNoonFromISO(todayISO);
  const refYear = refNoonUtc.getUTCFullYear();
  const refMonthIdx = refNoonUtc.getUTCMonth();
  const refDayOfMonth = refNoonUtc.getUTCDate();

  const openDays = normalizeOpeningDays(diasApertura);
  const closedSet = new Set([
    ...extractClosedDatesFromAnnouncements(announcements),
    ...(Array.isArray(closedDates)
      ? closedDates.filter((d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d))
      : []),
  ]);
  const daysPerWeek = Math.min(7, Math.max(1, Number(member?.diasPorSemana) || 5));
  const scheduledSet = new Set(WEEKDAY_KEYS_ORDER.slice(0, daysPerWeek));
  const checkedInSet = extractCheckinDatesForMember(member?.id, accessLogs, todayISO);
  const lastCheckinRaw = member?.last_checkin || member?.ultimoCheckin || '';
  if (lastCheckinRaw) {
    const lastISO = getMexicoDateString(lastCheckinRaw);
    if (lastISO) checkedInSet.add(lastISO);
  }
  const completedAppDates = new Set();
  const externalWorkoutDates = new Set();
  const completedDays = member?.routine?.completedDays;
  if (completedDays && typeof completedDays === 'object') {
    for (const [k, v] of Object.entries(completedDays)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) continue;
      if (v?.status === 'completed') {
        completedAppDates.add(k);
      } else if (v?.status === 'external') {
        // Solo historial personal; nunca entra a checkedInSet, rachaActual ni diasEntrenadosMes
        externalWorkoutDates.add(k);
      }
    }
  }

  const restDatesSet = new Set(
    Array.isArray(member?.diasDescanso)
      ? member.diasDescanso.filter((d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d))
      : []
  );

  const monthStartISO = `${refYear}-${String(refMonthIdx + 1).padStart(2, '0')}-01`;
  const memberStartISO =
    typeof member?.fechaInicioGym === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(member.fechaInicioGym)
      ? member.fechaInicioGym
      : monthStartISO;
  const effectiveStartISO = memberStartISO > monthStartISO ? memberStartISO : monthStartISO;

  const calendarDays = [];
  let diasEntrenadosMes = 0;
  let faltasMes = 0;

  for (let dayNum = 1; dayNum <= refDayOfMonth; dayNum += 1) {
    const dateISO = `${refYear}-${String(refMonthIdx + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
    const dNoon = getMexicoNoonFromISO(dateISO);
    const dayKey = JS_DAY_TO_KEY[dNoon.getUTCDay()];
    const isOpen = Boolean(openDays[dayKey]) && !closedSet.has(dateISO);
    const isScheduled = scheduledSet.has(dayKey);
    const attended = checkedInSet.has(dateISO);
    const trainedInMonth = attended || completedAppDates.has(dateISO);
    const isMemberRestDay = restDatesSet.has(dateISO);

    let status = 'descanso';
    if (dateISO < effectiveStartISO) {
      status = trainedInMonth ? 'asistio' : 'previo';
    } else if (trainedInMonth) {
      status = 'asistio';
      diasEntrenadosMes += 1;
    } else if (!isOpen) {
      status = 'cerrado';
    } else if (isMemberRestDay) {
      status = 'descanso_socio';
    } else if (!isScheduled) {
      status = 'descanso';
    } else if (dateISO < todayISO) {
      status = 'falta';
      faltasMes += 1;
    } else {
      status = 'pendiente';
    }

    calendarDays.push({
      dayNum,
      dateISO,
      dayKey,
      dayLabel: DAY_LABELS[dayKey],
      isOpen,
      isScheduled,
      isMemberRestDay,
      status,
    });
  }

  // Racha protegida: los días cerrados (`day_status = 'closed'` o descanso del gym) congelan la racha
  let rachaActual = 0;
  for (let offset = 0; offset < 60; offset += 1) {
    const dateISO = shiftMexicoISODate(todayISO, -offset);
    if (dateISO < memberStartISO) break;
    const dNoon = getMexicoNoonFromISO(dateISO);
    const dayKey = JS_DAY_TO_KEY[dNoon.getUTCDay()];
    const isOpen = Boolean(openDays[dayKey]) && !closedSet.has(dateISO);
    const isScheduled = scheduledSet.has(dayKey);
    const attended = checkedInSet.has(dateISO);
    const isRest = restDatesSet.has(dateISO);

    if (attended) {
      rachaActual += 1;
    } else if (offset === 0) {
      // Today hasn't ended yet; continue from yesterday without breaking streak
      continue;
    } else if (!isOpen || !isScheduled || isRest) {
      // Closed gym day (`closed` announcement / Sunday) or rest day never breaks streak
      continue;
    } else {
      break;
    }
  }

  // Si no hay historial largo en accessLogs pero `members.streak` tiene racha vigente y no rompió ayer
  const cloudStreakNum = Math.max(0, Number(member?.streak ?? member?.rachaActual) || 0);
  if (cloudStreakNum > rachaActual && member?.last_checkin) {
    const lastISO = getMexicoDateString(member.last_checkin);
    let broken = false;
    for (let offset = 1; offset <= 60; offset += 1) {
      const dateISO = shiftMexicoISODate(todayISO, -offset);
      if (dateISO <= lastISO) break;
      const dNoon = getMexicoNoonFromISO(dateISO);
      const dayKey = JS_DAY_TO_KEY[dNoon.getUTCDay()];
      const isOpen = Boolean(openDays[dayKey]) && !closedSet.has(dateISO);
      if (isOpen && scheduledSet.has(dayKey) && !restDatesSet.has(dateISO) && !checkedInSet.has(dateISO)) {
        broken = true;
        break;
      }
    }
    if (!broken) {
      rachaActual = cloudStreakNum;
    }
  }

  // Detect if member missed their most recent scheduled workout on an open non-closed gym day (excluding Sundays & holidays)
  let missedLastWorkout = null;
  for (let offset = 1; offset <= 7; offset += 1) {
    const dateISO = shiftMexicoISODate(todayISO, -offset);
    if (dateISO < memberStartISO) break;
    const dNoon = getMexicoNoonFromISO(dateISO);
    const dayKey = JS_DAY_TO_KEY[dNoon.getUTCDay()];
    if (
      dayKey === 'domingo' ||
      closedSet.has(dateISO) ||
      !openDays[dayKey] ||
      !scheduledSet.has(dayKey) ||
      restDatesSet.has(dateISO)
    ) {
      continue;
    }

    if (!checkedInSet.has(dateISO)) {
      missedLastWorkout = {
        dateISO,
        dayKey,
        dayLabel: DAY_LABELS[dayKey],
      };
    }
    break;
  }

  return {
    todayISO,
    monthLabel: `${MONTH_NAMES[refMonthIdx]} ${refYear}`,
    diasEntrenadosMes,
    faltasMes,
    rachaActual,
    calendarDays,
    checkedInDates: Array.from(checkedInSet).sort(),
    externalWorkoutDates: Array.from(externalWorkoutDates).sort(),
    closedDates: Array.from(closedSet).sort(),
    openDays,
    missedLastWorkout,
  };
}

/**
 * Fuente única canónica de racha para Inicio, Mi Progreso, Comunidad y Perfil:
 * lee directamente `member.streak` desde `public.members` para evitar discrepancias (`0 días` vs `7d`).
 */
export function resolveCanonicalMemberStreak(member, computedFallback = 0) {
  if (member && member.streak !== undefined && member.streak !== null && member.streak !== '') {
    return Math.max(0, Number(member.streak) || 0);
  }
  if (member && member.rachaActual !== undefined && member.rachaActual !== null && member.rachaActual !== '') {
    return Math.max(0, Number(member.rachaActual) || 0);
  }
  return Math.max(0, Number(computedFallback) || 0);
}

/**
 * Rangos oficiales del gimnasio según días de racha:
 * 1–6d: Iniciado | 7–14d: Constante | 15–29d: Bestia {gymName} | 30+d: Leyenda del Hierro
 */
export function getBlackHorseStreakRank(streakInput = 0, gymName = 'BLACK HORSE') {
  const streak = Math.max(0, Number(streakInput) || 0);
  const cleanGym = String(gymName || 'BLACK HORSE').trim() || 'BLACK HORSE';
  const beastTitle = `Bestia ${cleanGym}`;
  if (streak >= 30) {
    return {
      title: 'Leyenda del Hierro',
      nextTitle: null,
      nextTarget: null,
      daysToNext: 0,
      progressPct: 100,
    };
  }
  if (streak >= 15) {
    return {
      title: beastTitle,
      nextTitle: 'Leyenda del Hierro',
      nextTarget: 30,
      daysToNext: Math.max(1, 30 - streak),
      progressPct: Math.min(99, Math.max(5, Math.round(((streak - 15) / 15) * 100))),
    };
  }
  if (streak >= 7) {
    return {
      title: 'Constante',
      nextTitle: beastTitle,
      nextTarget: 15,
      daysToNext: Math.max(1, 15 - streak),
      progressPct: Math.min(99, Math.max(5, Math.round(((streak - 7) / 8) * 100))),
    };
  }
  if (streak >= 1) {
    return {
      title: 'Iniciado',
      nextTitle: 'Constante',
      nextTarget: 7,
      daysToNext: Math.max(1, 7 - streak),
      progressPct: Math.min(99, Math.max(8, Math.round((streak / 7) * 100))),
    };
  }
  return {
    title: 'Iniciado',
    nextTitle: 'Constante',
    nextTarget: 7,
    daysToNext: 7,
    progressPct: 0,
  };
}

const WEEK_STRIP_META = [
  { key: 'lunes', short: 'L' },
  { key: 'martes', short: 'M' },
  { key: 'miercoles', short: 'M' },
  { key: 'jueves', short: 'J' },
  { key: 'viernes', short: 'V' },
  { key: 'sabado', short: 'S' },
  { key: 'domingo', short: 'D' },
];

/**
 * Construye los 7 días de la semana actual (L M M J V S D en America/Mexico_City)
 * mostrando fuego rojo en días asistidos y escudo en días cerrados.
 */
export function buildCurrentWeekStreakStrip({
  member,
  accessLogs = [],
  diasApertura = DEFAULT_OPENING_DAYS,
  announcements = [],
  referenceDate = new Date(),
} = {}) {
  const todayISO = getMexicoDateString(referenceDate);
  const openDays = normalizeOpeningDays(diasApertura);
  const closedSet = extractClosedDatesFromAnnouncements(announcements);
  const checkedInSet = extractCheckinDatesForMember(member?.id, accessLogs, '');

  const lastCheckinRaw = member?.last_checkin || member?.ultimoCheckin || '';
  const lastCheckinISO = lastCheckinRaw ? getMexicoDateString(lastCheckinRaw) : '';
  if (lastCheckinISO) checkedInSet.add(lastCheckinISO);

  // Si member.streak > 0 y la base de checkins históricos es parcial, proyectar días de racha vigente hacia atrás
  const canonicalStreak = resolveCanonicalMemberStreak(member, 0);
  if (canonicalStreak > 0) {
    let remaining = canonicalStreak;
    const anchorISO = lastCheckinISO && lastCheckinISO <= todayISO ? lastCheckinISO : todayISO;
    for (let offset = 0; offset < 45 && remaining > 0; offset += 1) {
      const candidateISO = shiftMexicoISODate(anchorISO, -offset);
      const noon = getMexicoNoonFromISO(candidateISO);
      const dayKey = JS_DAY_TO_KEY[noon.getUTCDay()];
      const isClosed = closedSet.has(candidateISO) || !openDays[dayKey];
      if (isClosed) continue;
      if (offset === 0 && !lastCheckinISO) continue;
      checkedInSet.add(candidateISO);
      remaining -= 1;
    }
  }

  const todayNoon = getMexicoNoonFromISO(todayISO);
  const jsDay = todayNoon.getUTCDay(); // 0=Dom .. 6=Sáb
  const offsetFromMonday = jsDay === 0 ? 6 : jsDay - 1;
  const mondayISO = shiftMexicoISODate(todayISO, -offsetFromMonday);

  return WEEK_STRIP_META.map((meta, idx) => {
    const dateISO = shiftMexicoISODate(mondayISO, idx);
    const isClosed = closedSet.has(dateISO) || !openDays[meta.key];
    const attended = checkedInSet.has(dateISO);
    const isToday = dateISO === todayISO;
    let status = 'upcoming';
    if (attended) {
      status = 'attended';
    } else if (isClosed) {
      status = 'closed';
    } else if (dateISO < todayISO) {
      status = 'missed';
    } else if (isToday) {
      status = 'pending';
    }
    return {
      ...meta,
      dateISO,
      isToday,
      isClosed,
      attended,
      status,
    };
  });
}

export function normalizeCanonicalMuscleGroup(rawGroup = '', exerciseName = '') {
  const norm = (val) =>
    String(val || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();

  const matchMuscle = (txt) => {
    if (!txt) return '';
    // Reglas específicas de tren superior ANTES que palabras genéricas (patada, extensión, press, jalón)
    if (
      txt.includes('tricep') ||
      txt.includes('patada de tricep') ||
      txt.includes('patada para tricep') ||
      (txt.includes('jalon') && txt.includes('tricep')) ||
      txt.includes('press frances') ||
      txt.includes('frances') ||
      txt.includes('rompecraneos') ||
      txt.includes('skull') ||
      txt.includes('pushdown') ||
      txt.includes('press cerrado') ||
      txt.includes('fondo') ||
      txt.includes('dips') ||
      (txt.includes('copa') && !txt.includes('femoral')) ||
      txt.includes('extension de cuerda') ||
      txt.includes('extension con cuerda') ||
      txt.includes('extension con triangulo') ||
      txt.includes('extension tras nuca') ||
      (/\bextension(?:es)?\b.*\b(cuerda|triangulo|tras nuca|1 mano|una mano)\b/.test(txt) &&
        !/pierna|cuadricep|femoral|abdom|crunch|espalda/.test(txt))
    ) {
      return 'Tríceps';
    }
    if (
      txt.includes('bicep') ||
      txt.includes('predicador') ||
      txt.includes('banco scott') ||
      txt.includes('martillo') ||
      (txt.includes('curl') && !txt.includes('femoral'))
    ) {
      return 'Bíceps';
    }
    if (
      txt.includes('hombro') ||
      txt.includes('deltoid') ||
      txt.includes('press militar') ||
      /\bmilitar\b/.test(txt) ||
      txt.includes('elevaciones laterales') ||
      txt.includes('vuelos laterales') ||
      txt.includes('lateral raise') ||
      txt.includes('face pull') ||
      txt.includes('pajaro') ||
      txt.includes('trapecio') ||
      (txt.includes('encogimiento') && !/\b(cuerda|polea|maquina|abdom|core)\b/.test(txt))
    ) {
      return 'Hombro';
    }
    if (
      txt.includes('pecho') ||
      txt.includes('pector') ||
      txt.includes('press inclinado') ||
      txt.includes('press horizontal') ||
      txt.includes('press declinado') ||
      txt.includes('press hammer') ||
      txt.includes('press tipo hammer') ||
      txt.includes('press banca') ||
      txt.includes('press de banca') ||
      txt.includes('chest press') ||
      (/\bpress\b/.test(txt) && /\b(horizontal|inclinado|declinado|banca|plano|pecho)\b/.test(txt)) ||
      txt.includes('peck') ||
      txt.includes('pec fly') ||
      txt.includes('crossover') ||
      txt.includes('cross over') ||
      txt.includes('cruce de polea') ||
      txt.includes('aperturas') ||
      txt.includes('cristo') ||
      txt.includes('lagartija')
    ) {
      return 'Pecho';
    }
    if (
      txt.includes('abdom') ||
      txt.includes('crunch') ||
      txt.includes('plancha') ||
      txt.includes('core') ||
      /\bencogimiento(?:s)?\b.*\b(cuerda|polea|maquina|abdom|core)\b/.test(txt)
    ) {
      return 'Core';
    }
    if (
      txt.includes('femoral') ||
      txt.includes('isquio') ||
      txt.includes('curl femoral') ||
      txt.includes('peso muerto rumano') ||
      txt.includes('peso muerto para femoral')
    ) {
      return 'Femoral';
    }
    if (
      txt.includes('cuadricep') ||
      txt.includes('extension de cuadricep') ||
      txt.includes('extensiones de pierna') ||
      txt.includes('extension a 1 pierna') ||
      txt.includes('extension a 2 pierna') ||
      /\bextension(?:es)?\b.*\b(?:pierna|cuadricep)\b/.test(txt) ||
      txt.includes('sentadilla') ||
      txt.includes('hack') ||
      txt.includes('prensa') ||
      txt.includes('desplante') ||
      txt.includes('bulgaro') ||
      txt.includes('sissy')
    ) {
      return 'Cuádriceps';
    }
    if (
      txt.includes('hip thrust') ||
      txt.includes('elevacion de pelvis') ||
      txt.includes('patada para gluteo') ||
      txt.includes('patada de gluteo') ||
      txt.includes('patada gluteo') ||
      txt.includes('patada trasera') ||
      txt.includes('pull through') ||
      (txt.includes('kickback') && !txt.includes('tricep')) ||
      txt.includes('abductor') ||
      (txt.includes('abduccion') && !/hombro|pecho/.test(txt)) ||
      txt.includes('gluteo')
    ) {
      return 'Glúteo';
    }
    if (txt.includes('aductor')) return 'Aductor';
    if (txt.includes('pantorrilla') || txt.includes('gemelo') || txt.includes('talon')) {
      return 'Pantorrilla';
    }
    if (
      txt.includes('espalda') ||
      txt.includes('jalon') ||
      txt.includes('remo') ||
      txt.includes('dominada') ||
      txt.includes('pull over') ||
      txt.includes('pullover') ||
      txt.includes('dorsal')
    ) {
      return 'Espalda';
    }
    return '';
  };

  const cleanGroup = norm(rawGroup);
  const isExplicitCatalogGroup =
    Boolean(cleanGroup) &&
    !/^(general|entrenamiento|todos|pierna)$/.test(cleanGroup) &&
    !/\by\b|[,/+|]/.test(cleanGroup);

  if (isExplicitCatalogGroup) {
    const fromExplicitGroup = matchMuscle(cleanGroup);
    if (fromExplicitGroup) return fromExplicitGroup;
  }

  const cleanEx = norm(exerciseName);
  const fromExercise = matchMuscle(cleanEx);
  if (fromExercise) return fromExercise;

  if (cleanGroup.includes('pierna')) return 'Pierna';
  const fromGroup = matchMuscle(cleanGroup);
  if (fromGroup) return fromGroup;
  if (cleanGroup.includes('brazo')) return 'Bíceps';
  return rawGroup || 'General';
}

export function buildMemberWeeklySummary({
  member = {},
  accessLogs = [],
  diasApertura = DEFAULT_OPENING_DAYS,
  closedDates = [],
  announcements = [],
  referenceDate = new Date(),
}) {
  const ref = new Date(referenceDate);
  const todayISO = toLocalISODate(ref);
  const openDays = normalizeOpeningDays(diasApertura);
  const closedSet = new Set([
    ...extractClosedDatesFromAnnouncements(announcements),
    ...(Array.isArray(closedDates)
      ? closedDates.filter((d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d))
      : []),
  ]);
  const daysPerWeek = Math.min(7, Math.max(1, Number(member?.diasPorSemana) || 5));
  const scheduledSet = new Set(WEEKDAY_KEYS_ORDER.slice(0, daysPerWeek));
  const checkedInSet = extractCheckinDatesForMember(member?.id, accessLogs, todayISO);
  const restDatesSet = new Set(
    Array.isArray(member?.diasDescanso) ? member.diasDescanso : []
  );

  // Rolling 7-day window (today - 6 days .. today)
  const weekDates = [];
  let diasEntrenadosSemana = 0;
  let faltasSemana = 0;
  for (let offset = 6; offset >= 0; offset -= 1) {
    const d = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() - offset, 12, 0, 0);
    const dateISO = toLocalISODate(d);
    const dayKey = JS_DAY_TO_KEY[d.getDay()];
    weekDates.push(dateISO);
    if (checkedInSet.has(dateISO)) {
      diasEntrenadosSemana += 1;
    } else if (
      dayKey !== 'domingo' &&
      !closedSet.has(dateISO) &&
      openDays[dayKey] &&
      scheduledSet.has(dayKey) &&
      !restDatesSet.has(dateISO) &&
      dateISO < todayISO
    ) {
      faltasSemana += 1;
    }
  }
  const weekStartISO = weekDates[0];

  // Weight evolution in the week
  const sortedWeights = (Array.isArray(member?.pesoHistorial) ? member.pesoHistorial : [])
    .filter((w) => w && w.fecha && Number(w.pesoKg) > 0)
    .sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
  const weekWeights = sortedWeights.filter((w) => w.fecha >= weekStartISO);
  const pesoActualKg =
    sortedWeights.length > 0 ? Number(sortedWeights[sortedWeights.length - 1].pesoKg) : null;
  const baselineWeight =
    weekWeights.length >= 2
      ? Number(weekWeights[0].pesoKg)
      : sortedWeights.length >= 2
      ? Number(sortedWeights[sortedWeights.length - 2].pesoKg)
      : pesoActualKg;
  const deltaPesoSemanaKg =
    pesoActualKg !== null && baselineWeight !== null
      ? Math.round((pesoActualKg - baselineWeight) * 10) / 10
      : null;

  // Exercise logs this week -> frequency per muscle group (counting distinct training sessions/days or completions)
  const weekLogs = (Array.isArray(member?.exerciseLogs) ? member.exerciseLogs : []).filter(
    (log) => log && log.fecha >= weekStartISO
  );
  const doneSessionsByMuscle = new Map();
  let ejerciciosHechosSemana = 0;
  let ejerciciosSaltadosSemana = 0;

  for (const log of weekLogs) {
    if (log.status === 'hecho') {
      ejerciciosHechosSemana += 1;
      const canonical = normalizeCanonicalMuscleGroup(log.grupoMuscular, log.ejercicio);
      if (!doneSessionsByMuscle.has(canonical)) {
        doneSessionsByMuscle.set(canonical, new Set());
      }
      doneSessionsByMuscle.get(canonical).add(log.fecha);
    } else if (log.status === 'saltado') {
      ejerciciosSaltadosSemana += 1;
    }
  }

  const frecuenciaMuscular = [...doneSessionsByMuscle.entries()]
    .map(([grupo, dateSet]) => ({
      grupo,
      sesiones: dateSet.size,
      etiqueta: `${grupo} ×${dateSet.size}`,
    }))
    .sort((a, b) => b.sesiones - a.sesiones);

  return {
    weekStartISO,
    todayISO,
    diasEntrenadosSemana,
    faltasSemana,
    pesoActualKg,
    deltaPesoSemanaKg,
    ejerciciosHechosSemana,
    ejerciciosSaltadosSemana,
    frecuenciaMuscular,
  };
}

export function applyMissedWorkoutAdjustment({
  days = [],
  todayKey = 'lunes',
  missedLastWorkout = null,
  mode = 'normal',
}) {
  if (!Array.isArray(days) || days.length === 0) return [];
  if (!missedLastWorkout || mode !== 'recuperar') {
    return days.map((d) => ({ ...d, adjustedFrom: null }));
  }

  const missedIdx = days.findIndex((d) => d.dayKey === missedLastWorkout.dayKey);
  const todayIdx = days.findIndex((d) => d.dayKey === todayKey);
  if (missedIdx === -1 || todayIdx === -1 || missedIdx === todayIdx) {
    return days.map((d) => ({ ...d, adjustedFrom: null }));
  }

  // Shift workouts forward starting at todayIdx so today receives missedIdx's workout,
  // and subsequent scheduled days follow in order.
  return days.map((dayItem, idx) => {
    const offset = (idx - todayIdx + days.length) % days.length;
    const source = days[(missedIdx + offset) % days.length];
    return {
      ...dayItem,
      focusLabel: source.focusLabel,
      exercises: source.exercises,
      adjustedFrom: source.dayLabel,
    };
  });
}

function parseIsoDayMs(isoStr) {
  const clean = String(isoStr || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return null;
  const ms = new Date(`${clean}T00:00:00`).getTime();
  return Number.isNaN(ms) ? null : ms;
}

function diffCalendarDays(fromISO, toISO) {
  const fromMs = parseIsoDayMs(fromISO);
  const toMs = parseIsoDayMs(toISO);
  if (fromMs === null || toMs === null) return null;
  return Math.round((toMs - fromMs) / 86400000);
}

/**
 * Evalúa:
 * 1) Cuántos días lleva el socio asistiendo recientemente (`last_checkin` / logs) sin registrar avance (`last_workout_completed_at`).
 * 2) Qué rutinas abiertas de días anteriores (`< todayISO`) quedaron sin completar y deben marcarse como `incomplete` ("Incompleta").
 */
export function analyzeWorkoutProgressAndStaleSessions({
  member,
  accessLogs = [],
  referenceDate = new Date(),
  staleOpenLocalDates = [],
}) {
  const ref = new Date(referenceDate);
  const todayISO = toLocalISODate(ref);
  if (!member || typeof member !== 'object') {
    return {
      todayISO,
      lastWorkoutCompletedAt: null,
      lastWorkoutCompletedISO: null,
      lastCheckinISO: null,
      hasRecentCheckin: false,
      daysWithoutProgress: 0,
      staleIncompleteDates: [],
      incompleteHistoryDates: [],
    };
  }

  const completedDates = [];
  const rawCompletedField = String(
    member.last_workout_completed_at || member.lastWorkoutCompletedAt || ''
  ).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(rawCompletedField)) {
    completedDates.push(rawCompletedField);
  }
  const routineLastCompleted = String(member.routine?.lastCompletedDate || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(routineLastCompleted)) {
    completedDates.push(routineLastCompleted);
  }
  const completedDaysObj =
    member.routine?.completedDays && typeof member.routine.completedDays === 'object'
      ? member.routine.completedDays
      : {};
  Object.entries(completedDaysObj).forEach(([dateKey, entry]) => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateKey) && entry?.status === 'completed') {
      completedDates.push(String(entry.completedAt || dateKey));
    }
  });
  const exLogs = Array.isArray(member.exerciseLogs) ? member.exerciseLogs : [];
  exLogs.forEach((l) => {
    if (l?.status === 'hecho' && /^\d{4}-\d{2}-\d{2}/.test(String(l.fecha || ''))) {
      completedDates.push(String(l.updated_at || l.fecha));
    }
  });

  completedDates.sort((a, b) => a.localeCompare(b));
  const lastWorkoutCompletedAt =
    completedDates.length > 0 ? completedDates[completedDates.length - 1] : null;
  const lastWorkoutCompletedISO = lastWorkoutCompletedAt ? lastWorkoutCompletedAt.slice(0, 10) : null;

  const checkinDateSet = extractCheckinDatesForMember(member.id, accessLogs, todayISO);
  const rawLastCheckin = String(
    member.last_checkin || member.ultimoCheckin || member.ultimaEntradaAt || ''
  ).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(rawLastCheckin)) {
    const d = rawLastCheckin.slice(0, 10);
    if (d <= todayISO) checkinDateSet.add(d);
  }
  const allCheckinDates = [...checkinDateSet].filter((d) => d <= todayISO).sort();
  const lastCheckinISO = allCheckinDates.length > 0 ? allCheckinDates[allCheckinDates.length - 1] : null;
  const daysSinceLastCheckin = lastCheckinISO ? diffCalendarDays(lastCheckinISO, todayISO) : null;
  const hasRecentCheckin = daysSinceLastCheckin !== null && daysSinceLastCheckin >= 0 && daysSinceLastCheckin <= 14;

  const todayHasCompletedExercise = exLogs.some(
    (l) => l?.fecha === todayISO && l?.status === 'hecho'
  );
  const completedToday =
    lastWorkoutCompletedISO === todayISO ||
    completedDaysObj?.[todayISO]?.status === 'completed' ||
    todayHasCompletedExercise;

  let daysWithoutProgress = 0;
  if (hasRecentCheckin && !completedToday) {
    const unloggedCheckinDates = allCheckinDates.filter((d) => {
      if (lastWorkoutCompletedISO && d <= lastWorkoutCompletedISO) return false;
      const dDiff = diffCalendarDays(d, todayISO);
      return dDiff !== null && dDiff >= 0 && dDiff <= 30;
    });

    if (unloggedCheckinDates.length > 0) {
      daysWithoutProgress = unloggedCheckinDates.length;
    } else if (lastWorkoutCompletedISO && lastCheckinISO && lastCheckinISO >= lastWorkoutCompletedISO) {
      daysWithoutProgress = Math.max(1, diffCalendarDays(lastWorkoutCompletedISO, todayISO) || 1);
    } else if (!lastWorkoutCompletedISO) {
      const fallbackDays = Math.max(
        1,
        Math.min(30, Number(member.streak ?? member.rachaActual ?? 0) || (daysSinceLastCheckin || 1))
      );
      daysWithoutProgress = fallbackDays;
    }
  }

  // Detectar sesiones abiertas de días anteriores (< todayISO) que no fueron completadas -> "Incompleta"
  const staleSet = new Set();
  const activeSessDate = String(member.routine?.activeSessionDate || '').trim().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(activeSessDate) && activeSessDate < todayISO) {
    if (completedDaysObj[activeSessDate]?.status !== 'completed') {
      staleSet.add(activeSessDate);
    }
  }
  Object.entries(completedDaysObj).forEach(([dateKey, entry]) => {
    if (
      /^\d{4}-\d{2}-\d{2}$/.test(dateKey) &&
      dateKey < todayISO &&
      (entry?.status === 'in_progress' || entry?.status === 'open')
    ) {
      staleSet.add(dateKey);
    }
  });
  exLogs.forEach((l) => {
    const f = String(l?.fecha || '').slice(0, 10);
    if (
      /^\d{4}-\d{2}-\d{2}$/.test(f) &&
      f < todayISO &&
      (l.status === 'hecho' || l.status === 'saltado') &&
      completedDaysObj[f]?.status !== 'completed' &&
      completedDaysObj[f]?.status !== 'incomplete'
    ) {
      staleSet.add(f);
    }
  });
  (Array.isArray(staleOpenLocalDates) ? staleOpenLocalDates : []).forEach((d) => {
    const clean = String(d || '').slice(0, 10);
    if (
      /^\d{4}-\d{2}-\d{2}$/.test(clean) &&
      clean < todayISO &&
      completedDaysObj[clean]?.status !== 'completed' &&
      completedDaysObj[clean]?.status !== 'incomplete'
    ) {
      staleSet.add(clean);
    }
  });

  const staleIncompleteDates = [...staleSet].sort();
  const incompleteHistoryDates = [
    ...new Set([
      ...staleIncompleteDates,
      ...Object.entries(completedDaysObj)
        .filter(([, entry]) => entry?.status === 'incomplete')
        .map(([d]) => d),
    ]),
  ].sort();

  return {
    todayISO,
    lastWorkoutCompletedAt,
    lastWorkoutCompletedISO,
    lastCheckinISO,
    hasRecentCheckin,
    daysWithoutProgress,
    staleIncompleteDates,
    incompleteHistoryDates,
  };
}

export function buildAutoClosedIncompleteRoutine(routine, staleDates = [], todayISO = toLocalISODate(new Date())) {
  const baseRoutine = routine && typeof routine === 'object' ? routine : {};
  const prevCompletedDays =
    baseRoutine.completedDays && typeof baseRoutine.completedDays === 'object'
      ? { ...baseRoutine.completedDays }
      : {};
  const nowIso = new Date().toISOString();
  let changed = false;

  (Array.isArray(staleDates) ? staleDates : []).forEach((d) => {
    const cleanDate = String(d || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate) || cleanDate >= todayISO) return;
    const prevEntry = prevCompletedDays[cleanDate];
    if (prevEntry?.status === 'completed' || prevEntry?.status === 'incomplete') return;
    const dt = new Date(`${cleanDate}T12:00:00`);
    const dayKey = !Number.isNaN(dt.getTime()) ? JS_DAY_TO_KEY[dt.getDay()] : 'lunes';
    prevCompletedDays[cleanDate] = {
      ...(prevEntry && typeof prevEntry === 'object' ? prevEntry : {}),
      dayKey: prevEntry?.dayKey || dayKey,
      status: 'incomplete',
      statusLabel: 'Incompleta',
      closedAt: nowIso,
      autoClosedIncomplete: true,
    };
    changed = true;
  });

  const activeSession = String(baseRoutine.activeSessionDate || '').slice(0, 10);
  const clearStaleSession = Boolean(activeSession && activeSession < todayISO);
  if (clearStaleSession) changed = true;

  if (!changed) return null;
  return {
    ...baseRoutine,
    activeSessionDate: clearStaleSession ? null : baseRoutine.activeSessionDate || null,
    completedDays: prevCompletedDays,
  };
}

function diffMexicoCalendarDays(fromISO, toISO) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(fromISO || '')) || !/^\d{4}-\d{2}-\d{2}$/.test(String(toISO || ''))) {
    return null;
  }
  const a = getMexicoNoonFromISO(fromISO);
  const b = getMexicoNoonFromISO(toISO);
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

/**
 * Calcula el Radar de Retención y Fuga de socios usando fecha de México (`America/Mexico_City`):
 * - `atRisk`: socios vigentes (`expiry_date >= todayISO`) con 7+ días sin check-in (`last_checkin`).
 * - `expiringSoon`: socios con membresía por vencer en los próximos 3 días (`0 <= días <= 3`).
 */
export function computeRetentionRadar(members = [], todayISO = toLocalISODate(new Date())) {
  const atRisk = [];
  const expiringSoon = [];
  if (!Array.isArray(members)) return { atRisk, expiringSoon };

  for (const m of members) {
    if (!m || !m.id) continue;
    const expiryISO = String(m.expiry_date || m.fechaVencimiento || '').slice(0, 10);
    const daysLeft = diffMexicoCalendarDays(todayISO, expiryISO);
    const isActive = daysLeft !== null ? daysLeft >= 0 : String(m.status || '').toLowerCase() === 'active';

    if (daysLeft !== null && daysLeft >= 0 && daysLeft <= 3) {
      expiringSoon.push({
        ...m,
        expiryISO,
        daysLeft,
        radarReason: 'expiring_soon',
      });
    }

    if (isActive) {
      const rawLast = String(m.last_checkin || m.ultimoAcceso || '').trim();
      const lastISO = rawLast
        ? /^\d{4}-\d{2}-\d{2}$/.test(rawLast.slice(0, 10))
          ? rawLast.slice(0, 10)
          : getMexicoDateString(rawLast)
        : '';
      const createdISO = m.created_at ? getMexicoDateString(m.created_at) : '';
      const refISO = lastISO || createdISO;
      const daysSinceCheckin = refISO ? diffMexicoCalendarDays(refISO, todayISO) : 99;
      if (daysSinceCheckin !== null && daysSinceCheckin >= 7) {
        atRisk.push({
          ...m,
          expiryISO,
          lastCheckinISO: lastISO,
          daysSinceCheckin,
          radarReason: 'at_risk',
        });
      }
    }
  }

  atRisk.sort((a, b) => (b.daysSinceCheckin || 0) - (a.daysSinceCheckin || 0));
  expiringSoon.sort((a, b) => (a.daysLeft ?? 99) - (b.daysLeft ?? 99));

  return { atRisk, expiringSoon };
}

export function buildRetentionFollowupMessage(member, reason = 'at_risk', gymName = 'BLACK HORSE') {
  const fullName = String(member?.nombre || member?.name || 'Atleta').trim();
  const firstName = fullName.split(/\s+/)[0] || 'Atleta';
  if (reason === 'expiring_soon') {
    const dl = Number(member?.daysLeft ?? 0);
    const whenTxt = dl === 0 ? 'hoy' : dl === 1 ? 'mañana' : `en ${dl} días (${member?.expiryISO || ''})`;
    return `¡Hola ${firstName}! 💪 Te saludamos de ${gymName}. Tu membresía vence ${whenTxt}. Renueva en recepción o desde tu portal /mi-gym para conservar tu racha de 🔥 ${Number(member?.streak) || 0} días y seguir entrenando sin pausas.`;
  }
  const absentDays = Number(member?.daysSinceCheckin) || 7;
  return `¡Qué tal ${firstName}! 🔥 En ${gymName} notamos que llevas ${absentDays} días sin venir a entrenar. ¿Todo bien? Recuerda que tu racha y tu rutina están listas en tu app. ¡Te esperamos hoy en el gym!`;
}

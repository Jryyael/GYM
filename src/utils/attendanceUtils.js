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
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function extractCheckinDatesForMember(memberId, accessLogs = [], fallbackDateISO = '') {
  const dates = new Set();
  if (!memberId || !Array.isArray(accessLogs)) return dates;

  for (const log of accessLogs) {
    if (!log || typeof log !== 'object') continue;
    if (log.tipo === 'checkout' || log.tipo === 'salida' || log.tipoEvento === 'salida') continue;

    const logMemberId = log.memberId || log.socioId;
    if (logMemberId !== memberId) continue;

    const resultText = String(log.resultado || '').toLowerCase();
    const isAllowed =
      log.permitido === true ||
      (log.permitido !== false &&
        (resultText.includes('concedido') || resultText.includes('permitido')));
    if (!isAllowed) continue;

    let dateStr = '';
    if (typeof log.fecha === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(log.fecha)) {
      dateStr = log.fecha;
    } else if (typeof log.timestamp === 'string' && /^\d{4}-\d{2}-\d{2}/.test(log.timestamp)) {
      dateStr = log.timestamp.slice(0, 10);
    } else if (fallbackDateISO) {
      dateStr = fallbackDateISO;
    }
    if (dateStr) dates.add(dateStr);
  }
  return dates;
}

export function computeMemberAttendanceStats({
  member,
  accessLogs = [],
  diasApertura = DEFAULT_OPENING_DAYS,
  referenceDate = new Date(),
}) {
  const ref = new Date(referenceDate);
  const todayISO = toLocalISODate(ref);
  const openDays = normalizeOpeningDays(diasApertura);
  const daysPerWeek = Math.min(7, Math.max(1, Number(member?.diasPorSemana) || 5));
  const scheduledSet = new Set(WEEKDAY_KEYS_ORDER.slice(0, daysPerWeek));
  const checkedInSet = extractCheckinDatesForMember(member?.id, accessLogs, todayISO);
  const restDatesSet = new Set(
    Array.isArray(member?.diasDescanso)
      ? member.diasDescanso.filter((d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d))
      : []
  );

  const monthStart = new Date(ref.getFullYear(), ref.getMonth(), 1, 12, 0, 0);
  const monthStartISO = toLocalISODate(monthStart);
  const memberStartISO =
    typeof member?.fechaInicioGym === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(member.fechaInicioGym)
      ? member.fechaInicioGym
      : monthStartISO;
  const effectiveStartISO = memberStartISO > monthStartISO ? memberStartISO : monthStartISO;

  const calendarDays = [];
  let diasEntrenadosMes = 0;
  let faltasMes = 0;

  for (let dayNum = 1; dayNum <= ref.getDate(); dayNum += 1) {
    const d = new Date(ref.getFullYear(), ref.getMonth(), dayNum, 12, 0, 0);
    const dateISO = toLocalISODate(d);
    const dayKey = JS_DAY_TO_KEY[d.getDay()];
    const isOpen = Boolean(openDays[dayKey]);
    const isScheduled = scheduledSet.has(dayKey);
    const attended = checkedInSet.has(dateISO);
    const isMemberRestDay = restDatesSet.has(dateISO);

    let status = 'descanso';
    if (dateISO < effectiveStartISO) {
      status = attended ? 'asistio' : 'previo';
    } else if (attended) {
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

  // Current streak across scheduled & gym-open days (explicit rest days never break streak)
  let rachaActual = 0;
  for (let offset = 0; offset < 60; offset += 1) {
    const d = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() - offset, 12, 0, 0);
    const dateISO = toLocalISODate(d);
    if (dateISO < memberStartISO) break;
    const dayKey = JS_DAY_TO_KEY[d.getDay()];
    const isOpen = Boolean(openDays[dayKey]);
    const isScheduled = scheduledSet.has(dayKey);
    const attended = checkedInSet.has(dateISO);
    const isRest = restDatesSet.has(dateISO);

    if (attended) {
      rachaActual += 1;
    } else if (offset === 0) {
      // Today hasn't ended yet; continue from yesterday without breaking streak
      continue;
    } else if (!isOpen || !isScheduled || isRest) {
      // Closed gym day or rest day never breaks streak
      continue;
    } else {
      break;
    }
  }

  // Detect if member missed their most recent scheduled workout on an open gym day
  let missedLastWorkout = null;
  for (let offset = 1; offset <= 7; offset += 1) {
    const d = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() - offset, 12, 0, 0);
    const dateISO = toLocalISODate(d);
    if (dateISO < memberStartISO) break;
    const dayKey = JS_DAY_TO_KEY[d.getDay()];
    if (!openDays[dayKey] || !scheduledSet.has(dayKey) || restDatesSet.has(dateISO)) continue;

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
    monthLabel: `${MONTH_NAMES[ref.getMonth()]} ${ref.getFullYear()}`,
    diasEntrenadosMes,
    faltasMes,
    rachaActual,
    calendarDays,
    checkedInDates: Array.from(checkedInSet).sort(),
    openDays,
    missedLastWorkout,
  };
}

export function normalizeCanonicalMuscleGroup(rawGroup = '', exerciseName = '') {
  const txt = `${rawGroup} ${exerciseName}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  if (txt.includes('pecho') || txt.includes('press banca') || txt.includes('peck')) return 'Pecho';
  if (txt.includes('espalda') || txt.includes('jalon') || txt.includes('remo')) return 'Espalda';
  if (txt.includes('pantorrilla') || txt.includes('gemelo')) return 'Pantorrilla';
  if (txt.includes('gluteo') || txt.includes('hip thrust')) return 'Glúteo';
  if (
    txt.includes('pierna') ||
    txt.includes('cuadricep') ||
    txt.includes('femoral') ||
    txt.includes('sentadilla') ||
    txt.includes('hack') ||
    txt.includes('prensa')
  ) {
    return 'Pierna';
  }
  if (txt.includes('hombro') || txt.includes('deltoide') || txt.includes('lateral')) return 'Hombro';
  if (txt.includes('tricep')) return 'Tríceps';
  if (txt.includes('bicep') || txt.includes('curl')) return 'Bíceps';
  if (txt.includes('abdom') || txt.includes('crunch') || txt.includes('plancha')) return 'Abdomen';
  if (txt.includes('brazo')) return 'Bíceps';
  return rawGroup || 'General';
}

export function buildMemberWeeklySummary({
  member = {},
  accessLogs = [],
  diasApertura = DEFAULT_OPENING_DAYS,
  referenceDate = new Date(),
}) {
  const ref = new Date(referenceDate);
  const todayISO = toLocalISODate(ref);
  const openDays = normalizeOpeningDays(diasApertura);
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

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function normalizeText(str = '') {
  return String(str)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function toISODate(date = new Date()) {
  const d = new Date(date);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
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

/**
 * Calculates expiry ISO date for a plan.
 * Mensualidad grants 1 full calendar month + 1 extra courtesy day
 * so the member never loses their sign-up/renewal day.
 */
export function computeMembershipExpiryISO(baseDateStr, feeType = 'Mensualidad') {
  const key = String(feeType || 'Mensualidad').toLowerCase().trim();
  if (key === 'trimestral') {
    return addMonthsAndDaysISO(baseDateStr, 3, 1);
  }
  if (key === 'mensualidad') {
    return addMonthsAndDaysISO(baseDateStr, 1, 1);
  }
  if (key === 'semana') {
    return addDaysISO(baseDateStr, 7);
  }
  return addDaysISO(baseDateStr, 1);
}

export function diffDaysFromToday(targetDateStr, now = new Date()) {
  if (!targetDateStr) return null;
  const todayMidnight = new Date(`${toISODate(now)}T00:00:00`).getTime();
  const targetMidnight = new Date(`${targetDateStr}T00:00:00`).getTime();
  if (Number.isNaN(targetMidnight)) return null;
  return Math.round((targetMidnight - todayMidnight) / MS_PER_DAY);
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

export function enrichMember(member, now = new Date()) {
  const diasDiff = diffDaysFromToday(member.fechaVencimiento, now);
  const nuncaRenovo = Boolean(!member.ultimoPagoFecha || (member.renovacionesTotales || 0) === 0);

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
    Number.isFinite(explicitAdeudo) && explicitAdeudo > 0
      ? explicitAdeudo
      : estadoVencimiento === 'vencido'
      ? Number(member.montoHabitualMXN) || 750
      : 0;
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
    routine?.coachNombre || member?.coachAsignado || gymConfig?.coachPrincipal || 'Coach Principal'
  }`;

  const text = `¡Hola ${firstName}, bienvenido a ${gymConfig.nombreGym}!\n\n${dayLine}:\n${lines || 'Circuito libre en piso.'}${expiryReminder}\n\n${coachFirma}\n(Estimación sujeta a ocupación real en piso.)`;

  const rawDigits = String(member?.telefono || gymConfig?.whatsappNumero || '').replace(/\D/g, '');
  const phone = rawDigits.length === 10 ? `52${rawDigits}` : rawDigits;
  const waLink = phone
    ? `https://wa.me/${phone}?text=${encodeURIComponent(text)}`
    : `https://wa.me/?text=${encodeURIComponent(text)}`;

  return { text, waLink };
}

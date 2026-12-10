import {
  DEFAULT_OPENING_DAYS,
  computeMemberAttendanceStats,
  normalizeOpeningDays,
} from './attendanceUtils';

/**
 * Calcula los socios elegibles para la ruleta según su racha activa con huella/asistencia.
 */
export function computeEligibleRouletteParticipants({
  members = [],
  accessLogs = [],
  diasApertura = DEFAULT_OPENING_DAYS,
  minStreakDays = 3,
} = {}) {
  const threshold = Math.max(1, Number(minStreakDays) || 1);
  const openDays = normalizeOpeningDays(diasApertura);
  const safeMembers = Array.isArray(members)
    ? members.filter((m) => m && m.id && m.eliminado !== true)
    : [];
  const safeLogs = Array.isArray(accessLogs) ? accessLogs : [];

  const eligible = [];
  for (const m of safeMembers) {
    const stats = computeMemberAttendanceStats({
      member: m,
      accessLogs: safeLogs,
      diasApertura: openDays,
    });
    const bestStreak = Math.max(
      Number(stats?.rachaActual) || 0,
      Number(m?.rachaActual) || 0,
      Number(m?.streak) || 0
    );
    if (bestStreak >= threshold) {
      eligible.push({
        id: String(m.id),
        nombre: String(m.nombre || m.name || 'Socio').trim(),
        folio: String(m.huellaId || m.fingerprint_id || m.id || '').trim(),
        streak: bestStreak,
        plan: m.tarifaHabitual || m.plan || 'Mensualidad',
      });
    }
  }

  return eligible.sort((a, b) => b.streak - a.streak || a.nombre.localeCompare(b.nombre));
}

/**
 * Organiza la ruleta actual en juego, la siguiente en cola y el último ganador.
 */
export function pickActiveNextAndLastRoulettes(roulettes = []) {
  const list = (Array.isArray(roulettes) ? roulettes : [])
    .filter((r) => r && r.id)
    .slice()
    .sort((a, b) => {
      const ta = Date.parse(a.scheduled_at || 0) || 0;
      const tb = Date.parse(b.scheduled_at || 0) || 0;
      return ta - tb;
    });

  const spinning = list.find((r) => r.status === 'girando') || null;
  const active =
    spinning ||
    list.find((r) => r.status === 'activa') ||
    list.find((r) => r.status === 'programada') ||
    null;

  const next =
    list.find(
      (r) =>
        r.id !== active?.id &&
        (r.status === 'programada' || (r.status === 'activa' && active?.status === 'girando'))
    ) || null;

  const finalized = list
    .filter((r) => r.status === 'finalizada' && r.winner_name)
    .sort((a, b) => {
      const ta = Date.parse(a.updated_at || a.scheduled_at || 0) || 0;
      const tb = Date.parse(b.updated_at || b.scheduled_at || 0) || 0;
      return tb - ta;
    });

  return {
    all: list,
    activeRoulette: active,
    nextRoulette: next,
    lastFinishedRoulette: finalized[0] || null,
    finishedHistory: finalized,
  };
}

export function formatCountdownParts(targetIso, nowMs = Date.now()) {
  const targetMs = Date.parse(targetIso || '') || 0;
  if (!targetMs) {
    return { totalMs: 0, expired: false, days: 0, hours: 0, minutes: 0, seconds: 0 };
  }
  const diff = Math.max(0, targetMs - nowMs);
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  return {
    totalMs: diff,
    expired: diff <= 0,
    days,
    hours,
    minutes,
    seconds,
  };
}

export function formatRouletteScheduleDate(iso) {
  const ms = Date.parse(iso || '');
  if (!ms) return 'Por definir';
  const d = new Date(ms);
  return d.toLocaleString('es-MX', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Construye segmentos visibles para la ruleta (máx. 18 gajos) garantizando incluir al ganador.
 */
export function buildWheelSlices(participants = [], winnerId = '', winnerName = '') {
  const safe = Array.isArray(participants) ? participants.filter(Boolean) : [];
  if (safe.length === 0) return [];
  const MAX_SLICES = 18;
  if (safe.length <= MAX_SLICES) return safe;

  const base = safe.slice(0, MAX_SLICES);
  const cleanWinnerId = String(winnerId || '').trim();
  const hasWinner =
    cleanWinnerId && base.some((p) => String(p.id || '') === cleanWinnerId);
  if (!hasWinner && (cleanWinnerId || winnerName)) {
    const winnerObj = safe.find((p) => String(p.id || '') === cleanWinnerId) || {
      id: cleanWinnerId || 'winner',
      nombre: winnerName || 'Ganador',
      folio: cleanWinnerId,
    };
    base[base.length - 1] = winnerObj;
  }
  return base;
}

/**
 * Calcula el ángulo exacto (grados) donde el puntero superior (0 deg) apunta al centro del gajo ganador.
 */
export function resolveRouletteLandingAngle(slices = [], winnerId = '', winnerIndex = 0, baseRotation = 0) {
  const count = Math.max(1, slices.length);
  const sliceDeg = 360 / count;
  const idxById = winnerId
    ? slices.findIndex((s) => String(s?.id || '') === String(winnerId))
    : -1;
  const targetIdx = idxById >= 0 ? idxById : Math.min(count - 1, Math.max(0, Number(winnerIndex) || 0));
  const sliceCenter = targetIdx * sliceDeg + sliceDeg / 2;
  const targetMod = (360 - sliceCenter + 360) % 360;
  const currentBase = baseRotation - (baseRotation % 360);
  return currentBase + 6 * 360 + targetMod;
}

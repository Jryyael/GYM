import {
  DEFAULT_OPENING_DAYS,
  computeMemberAttendanceStats,
  extractCheckinDatesForMember,
  normalizeOpeningDays,
  resolveCanonicalMemberStreak,
} from './attendanceUtils';

function hash32(str = '') {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/**
 * Generates a deterministic 25x25 QR-style matrix with standard 7x7 finder patterns,
 * timing lines, 5x5 alignment pattern, and deterministic data modules seeded from payload.
 */
export function buildMemberQrMatrix(payload = '', size = 25) {
  const n = Math.max(21, size);
  const grid = Array.from({ length: n }, () => Array(n).fill(false));
  const reserved = Array.from({ length: n }, () => Array(n).fill(false));

  const placeFinder = (top, left) => {
    for (let r = -1; r <= 7; r += 1) {
      for (let c = -1; c <= 7; c += 1) {
        const rr = top + r;
        const cc = left + c;
        if (rr < 0 || rr >= n || cc < 0 || cc >= n) continue;
        reserved[rr][cc] = true;
        if (r === -1 || r === 7 || c === -1 || c === 7) {
          grid[rr][cc] = false;
        } else {
          const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
          const isCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          grid[rr][cc] = isBorder || isCenter;
        }
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, n - 7);
  placeFinder(n - 7, 0);

  // Alignment pattern near bottom-right (center at n - 7)
  const alignCenter = n - 7;
  for (let r = -2; r <= 2; r += 1) {
    for (let c = -2; c <= 2; c += 1) {
      const rr = alignCenter + r;
      const cc = alignCenter + c;
      if (rr >= 0 && rr < n && cc >= 0 && cc < n) {
        reserved[rr][cc] = true;
        grid[rr][cc] =
          Math.abs(r) === 2 || Math.abs(c) === 2 || (r === 0 && c === 0);
      }
    }
  }

  // Timing patterns along row 6 and col 6
  for (let i = 8; i < n - 8; i += 1) {
    if (!reserved[6][i]) {
      reserved[6][i] = true;
      grid[6][i] = i % 2 === 0;
    }
    if (!reserved[i][6]) {
      reserved[i][6] = true;
      grid[i][6] = i % 2 === 0;
    }
  }

  // Dark module
  if (n - 8 >= 0) {
    reserved[n - 8][8] = true;
    grid[n - 8][8] = true;
  }

  // Deterministic pseudo-random bit stream seeded from payload
  let seed = hash32(String(payload || 'JSO-MEMBER-PASS')) ^ 0x9e3779b9;
  const nextBit = () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return ((seed >>> 0) & 1) === 1;
  };

  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      if (reserved[r][c]) continue;
      const mask = (r + c) % 2 === 0;
      const bit = nextBit();
      grid[r][c] = mask ? !bit : bit;
    }
  }

  return grid;
}

/**
 * Computes longest consecutive-checkin streak across all recorded dates (for Histórico view).
 */
function computeLongestHistoricStreak(checkedInSet) {
  if (!checkedInSet || checkedInSet.size === 0) return 0;
  const sorted = Array.from(checkedInSet)
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort();
  if (sorted.length === 0) return 0;

  let best = 1;
  let current = 1;
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = new Date(`${sorted[i - 1]}T12:00:00`);
    const curr = new Date(`${sorted[i]}T12:00:00`);
    const diffDays = Math.round((curr - prev) / (1000 * 60 * 60 * 24));
    if (diffDays <= 2) {
      // Allows 1 scheduled rest/closed day between sessions without breaking historic gym streak
      current += 1;
      if (current > best) best = current;
    } else {
      current = 1;
    }
  }
  return best;
}

export function buildCommunityStreakRanking({
  members = [],
  accessLogs = [],
  diasApertura = DEFAULT_OPENING_DAYS,
  announcements = [],
  currentMemberId = '',
  scope = 'mes',
  referenceDate = new Date(),
} = {}) {
  const safeMembers = Array.isArray(members)
    ? members.filter(
        (m) => m && m.id && m.nombre && m.eliminado !== true && m.exclude_from_streak_ranking !== true
      )
    : [];
  const safeLogs = Array.isArray(accessLogs) ? accessLogs : [];
  const openDays = normalizeOpeningDays(diasApertura);

  const realScores = safeMembers.map((m) => {
    const stats = computeMemberAttendanceStats({
      member: m,
      accessLogs: safeLogs,
      diasApertura: openDays,
      announcements,
      referenceDate,
    });
    const allDates = extractCheckinDatesForMember(m.id, safeLogs, stats.todayISO);
    const longestHist = Math.max(
      stats.rachaActual,
      computeLongestHistoricStreak(allDates),
      Number(m.best_streak) || 0,
      Number(m.rachaHistorica) || 0
    );
    const totalVisitas = Math.max(allDates.size, Number(m.asistenciasMes) || 0);
    const currentSeasonStreak =
      m && m.streak !== undefined && m.streak !== null && m.streak !== ''
        ? Math.max(0, Number(m.streak) || 0)
        : resolveCanonicalMemberStreak(m, stats.rachaActual);
    const historicBestStreak = Math.max(
      Number(m.best_streak) || 0,
      Number(m.rachaHistorica) || 0,
      currentSeasonStreak,
      longestHist
    );
    const rawStreak = scope === 'historico' ? historicBestStreak : currentSeasonStreak;

    return {
      memberId: m.id,
      nombre: m.nombre,
      fotoUrl: m.fotoUrl || '',
      objetivo: m.objetivo || 'Fitness',
      realStreak: rawStreak,
      diasMes: stats.diasEntrenadosMes,
      totalVisitas,
      isCurrentMember: m.id === currentMemberId,
      hasRealLogs: allDates.size > 0 || stats.rachaActual > 0,
    };
  });

  const normalized = realScores.map((item) => ({
    ...item,
    streakDays: Math.max(0, Number(item.realStreak) || 0),
  }));

  normalized.sort((a, b) => {
    if (b.streakDays !== a.streakDays) return b.streakDays - a.streakDays;
    if (b.diasMes !== a.diasMes) return b.diasMes - a.diasMes;
    if (b.totalVisitas !== a.totalVisitas) return b.totalVisitas - a.totalVisitas;
    if (a.isCurrentMember !== b.isCurrentMember) return a.isCurrentMember ? -1 : 1;
    return String(a.nombre || '').localeCompare(String(b.nombre || ''));
  });

  const ranking = normalized.map((item, idx) => ({
    ...item,
    rank: idx + 1,
  }));

  const currentIdx = ranking.findIndex((r) => r.isCurrentMember);
  const currentUserEntry =
    currentIdx >= 0
      ? (() => {
          const me = ranking[currentIdx];
          const prevAbove = currentIdx > 0 ? ranking[currentIdx - 1] : null;
          const tenth = ranking.length >= 10 ? ranking[9] : null;
          const daysToNextRank = prevAbove
            ? Math.max(1, prevAbove.streakDays - me.streakDays + 1)
            : 0;
          const inTop10 = me.rank <= 10;
          const daysToTop10 =
            !inTop10 && tenth ? Math.max(1, tenth.streakDays - me.streakDays + 1) : 0;
          return {
            rank: me.rank,
            totalMembers: ranking.length,
            streakDays: me.streakDays,
            inTop10,
            daysToNextRank,
            nextTargetName: prevAbove?.nombre || '',
            daysToTop10,
          };
        })()
      : {
          rank: 1,
          totalMembers: ranking.length,
          streakDays: 0,
          inTop10: true,
          daysToNextRank: 0,
          nextTargetName: '',
          daysToTop10: 0,
        };

  return {
    ranking,
    top3: ranking.slice(0, 3),
    rest: ranking.slice(3),
    currentUserEntry,
    usingFallbackBaseline: false,
  };
}

export function resolveGymPortalNotices(gymConfig = {}, cloudAnnouncements = []) {
  const realActive = (Array.isArray(cloudAnnouncements) ? cloudAnnouncements : [])
    .filter((a) => a && a.active !== false)
    .map((a, idx) => {
      const dayStatus = String(a.day_status || 'normal').toLowerCase();
      const protectStreak =
        typeof a.protect_streak === 'boolean' ? a.protect_streak : dayStatus === 'closed';
      const tipoLabel =
        dayStatus === 'closed'
          ? 'DÍA CERRADO · RACHA PROTEGIDA'
          : dayStatus === 'special_hours'
          ? protectStreak
            ? 'HORARIO ESPECIAL · RACHA PROTEGIDA'
            : 'HORARIO ESPECIAL'
          : protectStreak
          ? 'AVISO · RACHA PROTEGIDA'
          : 'AVISO OFICIAL';
      return {
        id: a.id || `ANN-${idx + 1}`,
        tipo: tipoLabel,
        day_status: dayStatus,
        protect_streak: protectStreak,
        titulo: a.title || 'Comunicado del gimnasio',
        detalle: a.description || '',
        fecha: a.event_date || 'Vigente',
        images: Array.isArray(a.images) ? a.images.filter(Boolean) : [],
      };
    });

  if (realActive.length > 0) {
    return realActive;
  }

  const custom = Array.isArray(gymConfig?.avisosYEventos)
    ? gymConfig.avisosYEventos
    : Array.isArray(gymConfig?.avisosPortal)
    ? gymConfig.avisosPortal
    : Array.isArray(gymConfig?.eventosActivos)
    ? gymConfig.eventosActivos
    : null;

  if (custom && custom.length > 0) {
    return custom.map((item, idx) => ({
      id: item?.id || `NOTICE-${idx + 1}`,
      tipo: item?.tipo || 'Aviso',
      day_status: item?.day_status || 'normal',
      titulo: item?.titulo || 'Comunicado del Gimnasio',
      detalle: item?.detalle || item?.descripcion || '',
      fecha: item?.fecha || 'Vigente',
    }));
  }

  const apertura = gymConfig?.horarioOperacion?.apertura || '06:00';
  const cierre = gymConfig?.horarioOperacion?.cierre || '22:00';

  return [
    {
      id: 'EVT-HORARIO',
      tipo: 'Horario',
      day_status: 'normal',
      titulo: `Horario general de entrenamiento (${apertura} – ${cierre})`,
      detalle: 'Consulta el aforo en vivo antes de salir para entrenar sin filas en máquinas.',
      fecha: 'Lunes a Sábado',
    },
    {
      id: 'EVT-RETO-RACHA',
      tipo: 'Evento',
      day_status: 'normal',
      titulo: 'Reto Mensual de Constancia 🔥',
      detalle: 'Registra tu acceso con huella o QR cada sesión para subir en el Salón de la Fama.',
      fecha: 'Todo el mes',
    },
  ];
}

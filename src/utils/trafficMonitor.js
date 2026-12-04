const TIMELINE_HOURS = [
  { hour: 6, shortLabel: '6a', fullLabel: '6am', baselinePct: 34 },
  { hour: 8, shortLabel: '8a', fullLabel: '8am', baselinePct: 52 },
  { hour: 10, shortLabel: '10a', fullLabel: '10am', baselinePct: 28 },
  { hour: 12, shortLabel: '12p', fullLabel: '12pm', baselinePct: 24 },
  { hour: 14, shortLabel: '2p', fullLabel: '2pm', baselinePct: 42 },
  { hour: 16, shortLabel: '4p', fullLabel: '4pm', baselinePct: 56 },
  { hour: 18, shortLabel: '6p', fullLabel: '6pm', baselinePct: 86 },
  { hour: 20, shortLabel: '8p', fullLabel: '8pm', baselinePct: 74 },
  { hour: 22, shortLabel: '10p', fullLabel: '10pm', baselinePct: 22 },
];

function parseCheckinHour(log) {
  if (!log || typeof log !== 'object') return null;
  if (log.tipo === 'checkout' || log.tipo === 'salida') return null;
  const resText = String(log.resultado || '').toLowerCase();
  const isAllowed =
    log.permitido === true ||
    (log.permitido !== false &&
      (resText.includes('concedido') || resText.includes('permitido') || !resText));
  if (!isAllowed) return null;

  const horaStr = String(log.hora || '').trim();
  const hhmm = horaStr.match(/^(\d{1,2}):(\d{2})/);
  if (hhmm) {
    const h = Number(hhmm[1]);
    if (h >= 0 && h <= 23) return h;
  }

  if (typeof log.timestamp === 'string') {
    const parsed = new Date(log.timestamp);
    if (!Number.isNaN(parsed.getTime())) return parsed.getHours();
  }
  return null;
}

function mapHourToBlockIndex(hour) {
  if (hour <= 6) return 0;
  if (hour >= 22) return TIMELINE_HOURS.length - 1;
  let closestIdx = 0;
  let bestDiff = Infinity;
  TIMELINE_HOURS.forEach((b, idx) => {
    const diff = Math.abs(hour - b.hour);
    if (diff < bestDiff) {
      bestDiff = diff;
      closestIdx = idx;
    }
  });
  return closestIdx;
}

function formatClockHHMM(date) {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function resolveLiveTrafficState({
  accessLogs = [],
  liveOccupancy = 0,
  maxCapacity = 120,
  now = new Date(),
} = {}) {
  const safeNow = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
  const currentHour = safeNow.getHours();
  const safeMaxCap = Math.max(10, Number(maxCapacity) || 120);
  const safeFloorCount = Math.max(0, Number(liveOccupancy) || 0);
  const liveOccupancyPct = Math.min(100, Math.round((safeFloorCount / safeMaxCap) * 100));
  const currentBlockIdx = mapHourToBlockIndex(currentHour);

  const countsByBlock = TIMELINE_HOURS.map(() => 0);
  (Array.isArray(accessLogs) ? accessLogs : []).forEach((log) => {
    const h = parseCheckinHour(log);
    if (h !== null && h >= 5 && h <= 23) {
      countsByBlock[mapHourToBlockIndex(h)] += 1;
    }
  });

  const maxLogCount = Math.max(1, ...countsByBlock);

  const blocks = TIMELINE_HOURS.map((slot, idx) => {
    const count = countsByBlock[idx];
    const logSharePct = count > 0 ? Math.min(98, Math.round((count / maxLogCount) * 92)) : 0;
    const isCurrent = idx === currentBlockIdx;

    let pct = count > 0 ? Math.round(slot.baselinePct * 0.45 + logSharePct * 0.55) : slot.baselinePct;
    if (isCurrent && safeFloorCount > 0) {
      pct = Math.max(pct, liveOccupancyPct);
    }
    pct = Math.min(99, Math.max(8, pct));

    return {
      hour: slot.hour,
      shortLabel: slot.shortLabel,
      fullLabel: slot.fullLabel,
      pct,
      count,
      isCurrent,
      isPeak: false,
    };
  });

  let peakIdx = 0;
  blocks.forEach((blk, idx) => {
    if (blk.pct > blocks[peakIdx].pct) {
      peakIdx = idx;
    }
  });
  blocks[peakIdx].isPeak = true;

  const currentScore = blocks[currentBlockIdx]?.pct ?? liveOccupancyPct;
  const effectivePct = safeFloorCount > 0 ? Math.max(liveOccupancyPct, currentScore) : currentScore;

  let slotId = 'valle';
  let statusLabel = 'Hora Valle';
  if (
    liveOccupancyPct >= 62 ||
    (currentHour >= 18 && currentHour <= 21) ||
    effectivePct >= 68
  ) {
    slotId = 'pico';
    statusLabel = 'Hora Pico';
  } else if (
    liveOccupancyPct >= 34 ||
    (currentHour >= 7 && currentHour <= 9) ||
    (currentHour >= 14 && currentHour < 18) ||
    effectivePct >= 42
  ) {
    slotId = 'media';
    statusLabel = 'Afluencia Media';
  }

  return {
    slotId,
    statusLabel,
    currentHour,
    clockLabel: formatClockHHMM(safeNow),
    liveOccupancy: safeFloorCount,
    maxCapacity: safeMaxCap,
    occupancyPct: liveOccupancyPct,
    estimatedSlotPct: effectivePct,
    peakWindowLabel: `${blocks[peakIdx].fullLabel}`,
    blocks,
  };
}

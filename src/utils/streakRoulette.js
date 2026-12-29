import { DEFAULT_OPENING_DAYS } from './attendanceUtils';
import { buildCommunityStreakRanking } from './portalCommunity';

import { resolveTenantBrandName } from './brandUtils';

function escapeSvgText(txt = '') {
  return String(txt || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildDefaultProteinTubImage(gymName = 'BLACK HORSE') {
  const brandUpper = escapeSvgText(resolveTenantBrandName(gymName).toUpperCase().slice(0, 22));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 180"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#141418"/><stop offset="100%" stop-color="#050507"/></linearGradient><linearGradient id="tub" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#09090B"/><stop offset="45%" stop-color="#27272A"/><stop offset="100%" stop-color="#09090B"/></linearGradient><linearGradient id="red" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#EF4444"/><stop offset="100%" stop-color="#991B1B"/></linearGradient></defs><rect width="180" height="180" rx="22" fill="url(#bg)"/><ellipse cx="90" cy="152" rx="46" ry="9" fill="#000" opacity="0.65"/><rect x="44" y="42" width="92" height="106" rx="14" fill="url(#tub)" stroke="#3F3F46" stroke-width="2"/><rect x="48" y="25" width="84" height="20" rx="6" fill="#E10600" stroke="#FCA5A5" stroke-width="1.2"/><rect x="52" y="29" width="76" height="5" rx="2" fill="#FFFFFF" opacity="0.22"/><rect x="44" y="66" width="92" height="52" fill="url(#red)"/><rect x="44" y="66" width="92" height="4" fill="#FBBF24"/><rect x="44" y="114" width="92" height="4" fill="#FBBF24"/><text x="90" y="88" text-anchor="middle" fill="#FFFFFF" font-family="Arial,sans-serif" font-weight="900" font-size="14" letter-spacing="1.5">WHEY PRO</text><text x="90" y="104" text-anchor="middle" fill="#FDE68A" font-family="Arial,sans-serif" font-weight="800" font-size="9" letter-spacing="2">${brandUpper}</text><text x="90" y="135" text-anchor="middle" fill="#D4D4D8" font-family="Arial,sans-serif" font-weight="700" font-size="8" letter-spacing="1">100% ISOLATE · 5 LB</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const DEFAULT_PROTEIN_TUB_IMAGE = buildDefaultProteinTubImage('BLACK HORSE');

export function normalizeSeasonLabel(rawLabel, fallbackNumber = 1) {
  const clean = String(rawLabel || '').trim().toUpperCase();
  if (!clean) return `T${String(Math.max(1, Number(fallbackNumber) || 1)).padStart(2, '0')}`;
  const digits = clean.match(/^T?(\d{1,3})$/i);
  if (digits) {
    return `T${String(Math.max(1, Number(digits[1]) || 1)).padStart(2, '0')}`;
  }
  return clean.slice(0, 8);
}

export function formatSeasonPassTitle(seasonLabel) {
  const normalized = normalizeSeasonLabel(seasonLabel);
  const digits = normalized.match(/(\d+)/);
  if (digits) {
    return `PASE DE TEMPORADA ${String(digits[1]).padStart(2, '0')}`;
  }
  return `PASE DE TEMPORADA ${normalized}`;
}

export function normalizeChampionSeasons(raw) {
  let arr = [];
  if (Array.isArray(raw)) {
    arr = raw;
  } else if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      arr = Array.isArray(parsed) ? parsed : raw.split(',');
    } catch {
      arr = raw.split(',');
    }
  }
  const seen = new Set();
  const out = [];
  for (const item of arr) {
    const clean = String(item || '').trim().toUpperCase();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

export function resolveSeasonPrizeImage(url) {
  const clean = String(url || '').trim();
  return clean || DEFAULT_PROTEIN_TUB_IMAGE;
}

/**
 * Calcula el ranking oficial de temporada y separa el Top 100 elegible (#1 al #100).
 */
export function computeSeasonTop100Ranking({
  members = [],
  accessLogs = [],
  diasApertura = DEFAULT_OPENING_DAYS,
  announcements = [],
  currentMemberId = '',
} = {}) {
  const safeMembers = Array.isArray(members)
    ? members.filter(
        (m) => m && m.id && m.eliminado !== true && m.exclude_from_streak_ranking !== true
      )
    : [];
  const memberById = new Map(safeMembers.map((m) => [String(m.id), m]));
  const result = buildCommunityStreakRanking({
    members: safeMembers,
    accessLogs,
    diasApertura,
    announcements,
    currentMemberId,
    scope: 'mes',
  });

  const ranking = (result?.ranking || [])
    .filter((entry) => Number(entry?.streakDays ?? entry?.streak ?? entry?.racha ?? 0) > 0)
    .map((entry, idx) => {
      const rawMember = memberById.get(String(entry.memberId));
      const cleanRank = idx + 1;
      const rawFolio = String(rawMember?.huellaId || rawMember?.fingerprint_id || '').trim();
      const safeFolio =
        rawFolio && !/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(rawFolio) ? rawFolio : '';
      return {
        id: String(entry.memberId),
        nombre: String(entry.nombre || rawMember?.nombre || 'Socio').trim(),
        folio: safeFolio,
        streak: Number(entry.streakDays ?? entry?.streak ?? 0) || 0,
        rank: cleanRank,
        diasMes: Number(entry.diasMes) || 0,
        fotoUrl: entry.fotoUrl || rawMember?.fotoUrl || '',
        plan: rawMember?.tarifaHabitual || rawMember?.plan || 'Mensualidad',
        inTop100: cleanRank >= 1 && cleanRank <= 100,
      };
    });

  const top100Participants = ranking.slice(0, 100);
  const currentEntry = currentMemberId
    ? ranking.find((r) => r.id === String(currentMemberId)) || null
    : null;

  return {
    fullRanking: ranking,
    top100Participants,
    rank1Winner: ranking[0] || null,
    currentMemberRank: currentEntry?.rank || 0,
    currentMemberInTop100: Boolean(currentEntry && currentEntry.rank >= 1 && currentEntry.rank <= 100),
    currentMemberStreakDays: currentEntry?.streak ?? 0,
  };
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

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Clock,
  Crown,
  Flame,
  Lock,
  Sparkles,
  Ticket,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import {
  buildDefaultProteinTubImage,
  formatCountdownParts,
  formatRouletteScheduleDate,
  normalizeSeasonLabel,
  resolveSeasonPrizeImage,
} from '../utils/streakRoulette';
import { resolveTenantBrandName } from '../utils/brandUtils';

const MODAL_PROTEIN_RENDER_SRC = '/assets/ranking/premio-proteina-iso.png';
const MODAL_FRONT_EMBERS = [
  { left: '22%', bottom: '20%', delay: '0s', duration: '3.8s', dx: '8px' },
  { left: '38%', bottom: '12%', delay: '1.0s', duration: '4.3s', dx: '-7px' },
  { left: '54%', bottom: '16%', delay: '2.0s', duration: '4.0s', dx: '6px' },
  { left: '68%', bottom: '24%', delay: '0.6s', duration: '4.5s', dx: '-8px' },
  { left: '78%', bottom: '14%', delay: '1.5s', duration: '3.7s', dx: '7px' },
];

const CONFETTI_PIECES = Array.from({ length: 28 }, (_, idx) => ({
  id: idx,
  left: `${(idx * 37) % 100}%`,
  delay: `${((idx * 13) % 9) * 0.08}s`,
  duration: `${1.8 + ((idx * 7) % 6) * 0.25}s`,
  color: idx % 3 === 0 ? '#FBBF24' : idx % 3 === 1 ? '#E10600' : '#FFFFFF',
  rotate: `${(idx * 53) % 360}deg`,
}));

const CARD_WIDTH_PX = 124;
const CARD_GAP_PX = 8;
const CARD_STEP_PX = CARD_WIDTH_PX + CARD_GAP_PX;
const LANDING_SLOT_INDEX = 36;
const TOTAL_REEL_SLOTS = 46;

function pad2(n) {
  return String(Math.max(0, Number(n) || 0)).padStart(2, '0');
}

function buildHorizontalReelItems(pool = [], winnerId = '', winnerName = '') {
  const safePool = Array.isArray(pool) ? pool.filter(Boolean).slice(0, 10) : [];
  if (safePool.length === 0) return [];

  const winnerObj =
    safePool.find((p) => winnerId && String(p.id) === String(winnerId)) ||
    safePool.find(
      (p) =>
        winnerName &&
        String(p.nombre || '').toLowerCase() === String(winnerName || '').toLowerCase()
    ) ||
    (winnerName
      ? {
          id: winnerId || 'winner',
          nombre: winnerName,
          folio: winnerId || '',
          streak: 0,
          rank: 1,
        }
      : safePool[0]);

  const items = [];
  for (let i = 0; i < TOTAL_REEL_SLOTS; i += 1) {
    if (i === LANDING_SLOT_INDEX) {
      items.push({ ...winnerObj, _slotKey: `slot-${i}-winner`, _isWinnerSlot: true });
    } else {
      const p = safePool[(i * 7 + 3) % safePool.length];
      items.push({ ...p, _slotKey: `slot-${i}-${p.id || i}`, _isWinnerSlot: false });
    }
  }
  return items;
}

export default function StreakRouletteWidget({
  activeRoulette,
  nextRoulette,
  lastFinishedRoulette,
  eligibleParticipants = [],
  currentMember = null,
  currentMemberStreak = 0,
  currentMemberRank = 0,
  currentMemberInTop100 = false,
  gymName = '',
  gymAccentHex = '#DC2626',
  gymAccentRgb = '220, 38, 38',
  onAutoTriggerSpin,
  onSpinAnimationComplete,
  onModalOpenChange,
  compactForMonitor = false,
  showNextPreview = true,
}) {
  const resolvedGymBrand = resolveTenantBrandName(gymName);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [isModalOpen, setIsModalOpen] = useState(false);

  useEffect(() => {
    onModalOpenChange?.(isModalOpen);
    return () => onModalOpenChange?.(false);
  }, [isModalOpen, onModalOpenChange]);
  const [prizePngFailed, setPrizePngFailed] = useState(false);
  const [reelOffsetPx, setReelOffsetPx] = useState(0);
  const [isSpinTransitioning, setIsSpinTransitioning] = useState(false);
  const [showWinnerReveal, setShowWinnerReveal] = useState(false);
  const [showConfetti, setShowConfetti] = useState(false);
  const [showAllParticipants, setShowAllParticipants] = useState(false);
  const handledSpinKeyRef = useRef('');
  const autoTriggeredIdRef = useRef('');

  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const defaultDec21TargetIso = useMemo(() => {
    return new Date(2026, 11, 21, 18, 0, 0, 0).toISOString();
  }, []);

  const configuredRoulette = activeRoulette || nextRoulette || lastFinishedRoulette || null;
  const hasConfiguredRoulette = Boolean(
    configuredRoulette && (configuredRoulette.id || configuredRoulette.prize_name)
  );
  const canOpenRouletteModal = hasConfiguredRoulette;

  const displayRoulette = configuredRoulette || {
    season_label: 'T01',
    prize_name: 'Premio de Temporada',
    prize_description: 'Sorteo entre clasificados Top 10 · #1 gana Mes Gratis',
    prize_image_url: '',
    min_streak_days: 1,
    scheduled_at: defaultDec21TargetIso,
    status: 'programada',
  };

  const rawSeasonDigits = String(
    normalizeSeasonLabel(displayRoulette?.season_label, 1) || ''
  ).match(/\d+/);
  const seasonCodeNum = String(Math.max(1, Number(rawSeasonDigits?.[0]) || 1)).padStart(2, '0');
  const seasonLabel = `T${seasonCodeNum}`;
  const seasonTitle = `PASE DE TEMPORADA ${seasonCodeNum}`;
  const rawCustomPrizeUrl = String(displayRoulette?.prize_image_url || '').trim();
  const prizeNameStr = String(displayRoulette?.prize_name || 'Premio de Temporada').trim();
  const useTransparentModalPrize =
    !prizePngFailed &&
    (!rawCustomPrizeUrl ||
      /^data:image\/svg/i.test(rawCustomPrizeUrl) ||
      /prote|iso|suplement/i.test(prizeNameStr));
  const prizeImageSrc = useTransparentModalPrize
    ? MODAL_PROTEIN_RENDER_SRC
    : rawCustomPrizeUrl || buildDefaultProteinTubImage(resolvedGymBrand);
  const countdown = useMemo(
    () =>
      formatCountdownParts(
        activeRoulette?.scheduled_at || displayRoulette?.scheduled_at || defaultDec21TargetIso,
        nowMs
      ),
    [activeRoulette?.scheduled_at, displayRoulette?.scheduled_at, defaultDec21TargetIso, nowMs]
  );

  // Pool restringido estrictamente al Top 10 (#1 al #10)
  const top100Pool = useMemo(() => {
    if (
      activeRoulette?.status === 'girando' &&
      Array.isArray(activeRoulette.participants) &&
      activeRoulette.participants.length > 0
    ) {
      return activeRoulette.participants.slice(0, 10);
    }
    return (Array.isArray(eligibleParticipants) ? eligibleParticipants : []).slice(0, 10);
  }, [activeRoulette?.status, activeRoulette?.participants, eligibleParticipants]);

  const reelItems = useMemo(
    () =>
      buildHorizontalReelItems(
        top100Pool,
        activeRoulette?.winner_id || lastFinishedRoulette?.winner_id || '',
        activeRoulette?.winner_name || lastFinishedRoulette?.winner_name || ''
      ),
    [
      top100Pool,
      activeRoulette?.winner_id,
      activeRoulette?.winner_name,
      lastFinishedRoulette?.winner_id,
      lastFinishedRoulette?.winner_name,
    ]
  );

  const isSpinningLive = activeRoulette?.status === 'girando';
  const showResultBanner =
    (showWinnerReveal && activeRoulette?.winner_name) ||
    (!activeRoulette && Boolean(lastFinishedRoulette?.winner_name));
  const winnerDisplayName =
    activeRoulette?.winner_name || lastFinishedRoulette?.winner_name || '';
  const winnerDisplayFolio =
    activeRoulette?.winner_folio || lastFinishedRoulette?.winner_folio || '';
  const winnerDisplayPrize =
    activeRoulette?.prize_name || lastFinishedRoulette?.prize_name || 'Premio Temporada';
  const rank1LeaderName =
    activeRoulette?.rank1_winner_name ||
    lastFinishedRoulette?.rank1_winner_name ||
    top100Pool[0]?.nombre ||
    '';

  const isExcludedStaff = Boolean(
    currentMember?.exclude_from_streak_ranking || currentMember?.excludeFromStreakRanking
  );

  const poolMatchIndex = useMemo(() => {
    if (!currentMember?.id) return -1;
    return top100Pool.findIndex((p) => String(p.id) === String(currentMember.id));
  }, [currentMember?.id, top100Pool]);

  const isCompetingInTop100 = !isExcludedStaff && poolMatchIndex >= 0;

  const resolvedRank = useMemo(() => {
    if (isExcludedStaff) return 0;
    if (poolMatchIndex >= 0) {
      return Number(top100Pool[poolMatchIndex]?.rank || poolMatchIndex + 1);
    }
    if (Number(currentMemberRank) > 0 && !currentMemberInTop100) {
      return Number(currentMemberRank);
    }
    if (!currentMember?.id) return 0;
    const idx = (Array.isArray(eligibleParticipants) ? eligibleParticipants : []).findIndex(
      (p) => String(p.id) === String(currentMember.id)
    );
    return idx >= 0 ? idx + 1 : 0;
  }, [
    isExcludedStaff,
    poolMatchIndex,
    top100Pool,
    currentMemberRank,
    currentMemberInTop100,
    currentMember?.id,
    eligibleParticipants,
  ]);

  const memberInTop100 = isCompetingInTop100;

  // Auto-apertura del modal y disparo cuando el reloj llega a 00:00:00
  useEffect(() => {
    if (!activeRoulette?.id) return;
    if (activeRoulette.status !== 'activa' && activeRoulette.status !== 'programada') return;
    if (!countdown.expired || top100Pool.length === 0) return;
    setIsModalOpen(true);
    if (typeof onAutoTriggerSpin !== 'function') return;
    const lockKey = `${activeRoulette.id}:${activeRoulette.scheduled_at}`;
    if (autoTriggeredIdRef.current === lockKey) return;
    autoTriggeredIdRef.current = lockKey;
    onAutoTriggerSpin(activeRoulette, top100Pool);
  }, [activeRoulette, countdown.expired, top100Pool, onAutoTriggerSpin]);

  // Animación horizontal sincronizada cuando status cambia a 'girando'
  useEffect(() => {
    if (!activeRoulette || activeRoulette.status !== 'girando') {
      if (activeRoulette?.status !== 'girando') {
        setIsSpinTransitioning(false);
      }
      return undefined;
    }

    const spinKey = `${activeRoulette.id}:${activeRoulette.spin_started_at || activeRoulette.updated_at || 'spin'}`;
    if (handledSpinKeyRef.current === spinKey) return undefined;
    handledSpinKeyRef.current = spinKey;

    setIsModalOpen(true);
    setShowWinnerReveal(false);
    setShowConfetti(false);
    setIsSpinTransitioning(false);
    setReelOffsetPx(0);

    const startTimer = setTimeout(() => {
      setIsSpinTransitioning(true);
      setReelOffsetPx(LANDING_SLOT_INDEX * CARD_STEP_PX);
    }, 80);

    const revealTimer = setTimeout(() => {
      setIsSpinTransitioning(false);
      setShowWinnerReveal(true);
      setShowConfetti(true);
    }, 5400);

    const finalizeTimer = setTimeout(() => {
      onSpinAnimationComplete?.(activeRoulette);
    }, 10500);

    const hideConfettiTimer = setTimeout(() => {
      setShowConfetti(false);
    }, 11500);

    return () => {
      clearTimeout(startTimer);
      clearTimeout(revealTimer);
      clearTimeout(finalizeTimer);
      clearTimeout(hideConfettiTimer);
    };
  }, [activeRoulette, onSpinAnimationComplete]);

  const renderHorizontalRouletteTrack = () => (
    <div className="space-y-4">
      {/* Banner Ganador o Estado del Sorteo Top 100 */}
      {showResultBanner ? (
        <div className="rounded-2xl border-2 border-amber-400 bg-gradient-to-br from-amber-500/20 via-[#E10600]/20 to-zinc-950 p-4 shadow-lg">
          <div className="flex items-center gap-3.5">
            <div className="h-16 w-16 rounded-2xl border-2 border-amber-300 bg-black overflow-hidden shrink-0">
              <img
                src={prizeImageSrc}
                alt={winnerDisplayPrize}
                className="h-full w-full object-cover"
              />
            </div>
            <div className="min-w-0 flex-1">
              <div className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-amber-300">
                <Trophy className="h-3.5 w-3.5 text-amber-400" />
                GANADOR DE TEMPORADA {seasonLabel}
              </div>
              <div className="text-lg sm:text-xl font-black text-white truncate">
                {winnerDisplayName}
              </div>
              <div className="text-xs font-mono font-bold text-amber-200 truncate">
                {winnerDisplayFolio ? `Folio ${winnerDisplayFolio} · ` : ''}
                {winnerDisplayPrize}
              </div>
            </div>
          </div>
          {rank1LeaderName && (
            <div className="mt-3 rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-1.5 text-[11px] font-bold text-amber-200 flex items-center gap-1.5">
              <Crown className="h-3.5 w-3.5 text-amber-400 shrink-0" />
              <span className="truncate">
                #1 Mes Gratis + Corona Dorada: <strong className="text-white">{rank1LeaderName}</strong>
              </span>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/90 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="inline-flex items-center gap-1.5 font-black uppercase tracking-wide text-amber-300">
            <Clock className="h-3.5 w-3.5 text-[#E10600]" />
            {isSpinningLive ? 'Sorteo Top 10 en curso...' : 'Cierre programado'}
          </div>
          <div className="font-mono font-black text-white">
            {pad2(countdown.days)}D : {pad2(countdown.hours)}H : {pad2(countdown.minutes)}M :{' '}
            {pad2(countdown.seconds)}S
          </div>
        </div>
      )}

      {/* Pista Horizontal de Ruleta Top 10 */}
      <div className="relative overflow-hidden rounded-2xl border border-amber-500/40 bg-[#070709] py-6 shadow-inner">
        {/* Marcador central rojo/dorado */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center justify-between"
        >
          <div
            style={{
              width: 0,
              height: 0,
              borderLeft: '8px solid transparent',
              borderRight: '8px solid transparent',
              borderTop: '12px solid #FBBF24',
            }}
          />
          <div className="w-0.5 flex-1 bg-gradient-to-b from-amber-400 via-[#E10600] to-amber-400 opacity-85" />
          <div
            style={{
              width: 0,
              height: 0,
              borderLeft: '8px solid transparent',
              borderRight: '8px solid transparent',
              borderBottom: '12px solid #FBBF24',
            }}
          />
        </div>

        {/* Degradado lateral para efecto de profundidad */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-10 bg-gradient-to-r from-[#070709] to-transparent z-10"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-[#070709] to-transparent z-10"
        />

        {reelItems.length === 0 ? (
          <div className="px-4 py-6 text-center text-xs text-zinc-400">
            Todavía no hay participantes clasificados en el Top 10. Registra tu asistencia hoy con huella.
          </div>
        ) : (
          <div className="relative h-24 overflow-hidden">
            <div
              style={{
                left: '50%',
                marginLeft: `-${CARD_WIDTH_PX / 2}px`,
                transform: `translateX(-${reelOffsetPx}px)`,
                transition: isSpinTransitioning
                  ? 'transform 5.2s cubic-bezier(0.1, 0.88, 0.14, 1)'
                  : 'transform 0.35s ease-out',
                gap: `${CARD_GAP_PX}px`,
              }}
              className="absolute top-0 flex items-center"
            >
              {reelItems.map((item) => {
                const isHighlightedWinner =
                  showResultBanner && item._isWinnerSlot && winnerDisplayName;
                return (
                  <div
                    key={item._slotKey}
                    style={{ width: `${CARD_WIDTH_PX}px` }}
                    className={`h-24 shrink-0 rounded-xl border p-2 flex flex-col items-center justify-center text-center transition ${
                      isHighlightedWinner
                        ? 'border-amber-300 bg-gradient-to-b from-amber-500/30 to-[#E10600]/30 shadow-[0_0_20px_rgba(251,191,36,0.4)]'
                        : item.rank === 1
                        ? 'border-amber-500/50 bg-zinc-900/95'
                        : 'border-zinc-800 bg-zinc-900/80'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1 rounded-full bg-black/70 border border-zinc-700 px-2 py-0.5 font-mono text-[9px] font-black text-amber-300 mb-1">
                      {item.rank === 1 && <Crown className="h-2.5 w-2.5 text-amber-400" />}
                      #{item.rank || 1}
                    </span>
                    <div className="text-xs font-black text-white truncate w-full">
                      {String(item.nombre || 'Socio').split(' ')[0]}
                    </div>
                    <div className="text-[10px] font-mono text-zinc-400">
                      {item.streak || 0}d racha
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Participantes Top 10 */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/75 p-3 space-y-2">
        <div className="flex items-center justify-between text-[11px] font-extrabold text-zinc-200">
          <span className="inline-flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5 text-amber-400" />
            Clasificados Top 10
          </span>
          <span className="rounded-full bg-[#E10600]/20 border border-[#E10600]/40 px-2 py-0.5 font-mono text-[10px] text-white">
            {top100Pool.length} / 10
          </span>
        </div>
        {top100Pool.length > 0 && (
          <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pr-0.5">
            {top100Pool.slice(0, 10).map((p, idx) => (
              <span
                key={`modal-chip-${p.id || idx}`}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-bold ${
                  currentMember?.id === p.id
                    ? 'border-[#DC2626]/70 bg-[#DC2626]/20 text-red-200'
                    : p.rank === 1
                    ? 'border-amber-400/60 bg-amber-500/15 text-amber-200'
                    : 'border-zinc-700 bg-zinc-950 text-zinc-200'
                }`}
              >
                <span className="font-mono text-zinc-400">#{p.rank || idx + 1}</span>
                <span className="truncate max-w-[90px]">{String(p.nombre || 'Socio').split(' ')[0]}</span>
                <span className="font-mono text-amber-400">{p.streak}d</span>
              </span>
            ))}
          </div>
        )}
      </div>

      {showNextPreview && nextRoulette && (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-950/90 px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={resolveSeasonPrizeImage(nextRoulette.prize_image_url)}
              alt={nextRoulette.prize_name || 'Próxima temporada'}
              className="h-9 w-9 rounded-lg border border-amber-500/40 object-cover shrink-0"
            />
            <div className="min-w-0">
              <div className="text-[10px] font-black uppercase tracking-wider text-amber-400 inline-flex items-center gap-1">
                <Lock className="h-3 w-3" /> Siguiente Temporada {normalizeSeasonLabel(nextRoulette.season_label, 2)}
              </div>
              <div className="text-xs font-bold text-zinc-200 truncate">
                {nextRoulette.prize_name} · {formatRouletteScheduleDate(nextRoulette.scheduled_at)}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  if (!hasConfiguredRoulette) {
    return null;
  }

  if (compactForMonitor) {
    return (
      <section className="relative overflow-hidden rounded-3xl border border-amber-500/50 bg-gradient-to-br from-[#09090B] via-[#121215] to-[#1D0707] p-5 text-white shadow-2xl space-y-4">
        <style>{`
          @keyframes bh-confetti-fall {
            0% { transform: translateY(-16px) rotate(0deg); opacity: 1; }
            100% { transform: translateY(340px) rotate(520deg); opacity: 0; }
          }
        `}</style>
        {showConfetti && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
            {CONFETTI_PIECES.map((c) => (
              <span
                key={c.id}
                style={{
                  left: c.left,
                  top: '-12px',
                  backgroundColor: c.color,
                  animation: `bh-confetti-fall ${c.duration} linear ${c.delay} forwards`,
                  transform: `rotate(${c.rotate})`,
                }}
                className="absolute h-2.5 w-2 rounded-xs shadow-sm"
              />
            ))}
          </div>
        )}
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-[10px] font-black uppercase tracking-widest text-amber-400">
              {seasonTitle} · TOP 10 EN VIVO
            </div>
            <h3 className="text-lg font-black text-white">{displayRoulette?.prize_name}</h3>
          </div>
          <span className="rounded-full bg-[#E10600] px-3 py-1 text-[11px] font-black uppercase text-white animate-pulse">
            {isSpinningLive ? 'GIRANDO EN VIVO' : seasonLabel}
          </span>
        </div>
        {renderHorizontalRouletteTrack()}
      </section>
    );
  }

  const CardContainer = canOpenRouletteModal ? 'button' : 'div';
  const seasonHeaderLabel = `TEMPORADA ${seasonCodeNum}`;
  const countdownCompactText = isSpinningLive
    ? 'EN VIVO'
    : `${pad2(countdown.days)}d ${pad2(countdown.hours)}h ${pad2(countdown.minutes)}m`;
  const memberFirstName = currentMember
    ? String(currentMember.nombre || currentMember.name || 'Socio').trim().split(' ')[0]
    : '';
  const memberPhotoUrl = String(currentMember?.fotoUrl || currentMember?.photo_url || '').trim();
  const memberStreakDisplay = Math.max(
    0,
    Number(currentMemberStreak ?? currentMember?.streak ?? currentMember?.rachaActual ?? 0) || 0
  );
  const targetScheduleDate = new Date(
    activeRoulette?.scheduled_at || displayRoulette?.scheduled_at || defaultDec21TargetIso
  );
  const isDrawToday =
    !Number.isNaN(targetScheduleDate.getTime()) &&
    targetScheduleDate.toDateString() === new Date(nowMs).toDateString();
  const isDrawLiveNow = Boolean(isSpinningLive || countdown.expired || isDrawToday);

  const top10CutStreak =
    top100Pool.length >= 10
      ? Number(top100Pool[9]?.streak || top100Pool[top100Pool.length - 1]?.streak || 1)
      : 1;
  const tenthCutSessions =
    top100Pool.length >= 10 ? Number(top100Pool[9]?.diasMes || 0) : 0;
  const myMonthlySessions = Math.max(
    0,
    Number(
      currentMember?.diasEntrenadosMes ??
        currentMember?.diasMes ??
        top100Pool.find((r) => currentMember?.id && String(r?.id) === String(currentMember.id))
          ?.diasMes ??
        0
    ) || 0
  );
  const gapToTop10Text = (() => {
    if (memberInTop100 && resolvedRank > 0) {
      return `✓ Participando · Puesto #${resolvedRank} de 10`;
    }
    if (top100Pool.length < 10) {
      return 'A 1 entreno de entrar al Top 10';
    }
    const streakDiff = Math.max(0, top10CutStreak - memberStreakDisplay);
    if (streakDiff > 0) {
      const neededDays = streakDiff + 1;
      return `A ${neededDays} ${neededDays === 1 ? 'día' : 'días'} de entrar al Top 10`;
    }
    const sessionsGap = Math.max(1, tenthCutSessions - myMonthlySessions + 1);
    return `A ${sessionsGap} ${sessionsGap === 1 ? 'entreno' : 'entrenos'} de entrar al Top 10`;
  })();
  const top10ProgressPct = memberInTop100
    ? Math.max(28, Math.min(100, Math.round(((11 - Math.min(10, Math.max(1, resolvedRank))) / 10) * 100)))
    : memberStreakDisplay > 0
    ? Math.max(14, Math.min(92, Math.round((memberStreakDisplay / Math.max(1, top10CutStreak)) * 88)))
    : 6;
  const folioSerial =
    resolvedRank > 0
      ? `#${seasonLabel}-${String(resolvedRank).padStart(3, '0')}`
      : isExcludedStaff
      ? `#${seasonLabel}-000`
      : `#${seasonLabel}----`;

  const modalNode = (
    <AnimatePresence>
      {canOpenRouletteModal && isModalOpen ? (
        <motion.div
          key="vip-raffle-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          role="dialog"
          aria-modal="true"
          aria-label={seasonTitle}
          style={{
            paddingTop: 'max(env(safe-area-inset-top, 0px), 0.75rem)',
            paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 0.75rem)',
          }}
          className="fixed inset-0 z-[90] flex items-center justify-center px-3 sm:px-4 bg-black/88 backdrop-blur-md"
          onClick={() => {
            if (!isSpinningLive) setIsModalOpen(false);
          }}
        >
          <style>{`
            @keyframes bh-confetti-fall {
              0% { transform: translateY(-16px) rotate(0deg); opacity: 1; }
              100% { transform: translateY(420px) rotate(520deg); opacity: 0; }
            }
          `}</style>

          <motion.div
            key="vip-raffle-panel"
            initial={{ opacity: 0, scale: 0.92, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 12 }}
            transition={{ type: 'spring', stiffness: 360, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-md max-h-[90dvh] overflow-y-auto overscroll-contain rounded-3xl border border-amber-400/30 bg-[#08090D] text-white shadow-[0_28px_80px_rgba(0,0,0,0.92),0_0_46px_rgba(245,158,11,0.16)]"
          >
            {showConfetti && (
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-30 overflow-hidden rounded-3xl">
                {CONFETTI_PIECES.map((c) => (
                  <span
                    key={c.id}
                    style={{
                      left: c.left,
                      top: '-12px',
                      backgroundColor: c.color,
                      animation: `bh-confetti-fall ${c.duration} linear ${c.delay} forwards`,
                      transform: `rotate(${c.rotate})`,
                    }}
                    className="absolute h-2.5 w-2 rounded-xs shadow-sm"
                  />
                ))}
              </div>
            )}

            {/* BÓVEDA DE TROFEO: Mitad superior abierta en obsidiana y haces cenitales oro (cero cajas grises apiladas) */}
            <div className="relative overflow-hidden bg-gradient-to-b from-[#1A1409] via-[#0B0B10] to-[#08090D] px-4 sm:px-5 pt-4 pb-5">
              {/* Haces cenitales + halo radial oro/gym */}
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
                <div
                  style={{
                    clipPath: 'polygon(32% 0%, 68% 0%, 96% 100%, 4% 100%)',
                    background: `linear-gradient(180deg, rgba(250, 204, 21, 0.24) 0%, rgba(${gymAccentRgb}, 0.14) 48%, transparent 100%)`,
                  }}
                  className="absolute -top-6 left-1/2 -translate-x-1/2 h-64 w-72 blur-md"
                />
                <div
                  className="bh-spin-slow absolute top-28 left-1/2 -translate-x-1/2 -translate-y-1/2 h-80 w-80 opacity-35"
                  style={{
                    background: `repeating-conic-gradient(from 0deg, rgba(251, 191, 36, 0.20) 0deg 8deg, rgba(${gymAccentRgb}, 0.12) 8deg 16deg, transparent 16deg 30deg)`,
                    WebkitMaskImage: 'radial-gradient(circle, #000 18%, transparent 72%)',
                    maskImage: 'radial-gradient(circle, #000 18%, transparent 72%)',
                    animationDuration: '30s',
                  }}
                />
                <div
                  className="pointer-events-none absolute top-10 left-1/2 -translate-x-1/2 h-44 w-60 rounded-full blur-3xl bh-pulse-glow-soft"
                  style={{
                    background: `radial-gradient(circle, rgba(245, 196, 81, 0.34) 0%, rgba(${gymAccentRgb}, 0.2) 55%, transparent 80%)`,
                  }}
                />
              </div>

              {/* Barra HUD superior limpia directamente sobre la bóveda */}
              <div className="relative z-20 flex items-center justify-between gap-2">
                {isDrawLiveNow ? (
                  <div className="inline-flex items-center gap-1.5 rounded-full border border-red-500/45 bg-red-500/15 backdrop-blur-md px-2.5 py-1 text-[10px] font-black uppercase tracking-widest text-red-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#DC2626] animate-ping" />
                    <span>EN VIVO</span>
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-black/50 backdrop-blur-md px-3 py-1 font-mono text-[10px] font-black uppercase tracking-[0.14em] text-amber-300 bh-tabular">
                    <Sparkles className="h-3 w-3 text-amber-400 shrink-0" />
                    <span>
                      TEMPORADA {seasonCodeNum} · {resolvedGymBrand}
                    </span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  aria-label="Cerrar sorteo"
                  className="h-9 w-9 rounded-full border border-white/15 bg-black/55 backdrop-blur-md flex items-center justify-center text-zinc-200 hover:bg-white/15 hover:text-white active:scale-95 transition cursor-pointer shrink-0"
                >
                  <X className="h-4.5 w-4.5" />
                </button>
              </div>

              {/* Banner Ganador (si ya cerró o terminó el giro) */}
              {showResultBanner && (
                <div className="relative z-20 mt-3 rounded-2xl border border-amber-400/60 bg-gradient-to-br from-amber-500/20 via-[#E10600]/20 to-zinc-950/90 p-3 shadow-lg space-y-2">
                  <div className="flex items-center gap-3">
                    <div className="h-11 w-11 rounded-xl border border-amber-300 bg-black overflow-hidden shrink-0">
                      <img
                        src={prizeImageSrc}
                        alt={winnerDisplayPrize}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-amber-300">
                        <Trophy className="h-3.5 w-3.5 text-amber-400" />
                        <span>GANADOR TEMPORADA {seasonCodeNum}</span>
                      </div>
                      <div className="text-sm font-black text-white truncate">
                        {winnerDisplayName}
                      </div>
                      <div className="text-[11px] font-mono font-bold text-amber-200 truncate">
                        {winnerDisplayFolio ? `Folio ${winnerDisplayFolio} · ` : ''}
                        {winnerDisplayPrize}
                      </div>
                    </div>
                  </div>
                  {rank1LeaderName && (
                    <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-bold text-amber-200 flex items-center gap-1.5">
                      <Crown className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                      <span className="truncate">
                        #1 Mes Gratis + Corona Dorada: <strong className="text-white">{rank1LeaderName}</strong>
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Escenario Central Abierto (o ruleta en vivo) */}
              {isSpinningLive ? (
                <div className="relative z-20 mt-4 space-y-3">
                  <div className="rounded-xl border border-red-500/40 bg-red-950/30 px-3 py-2 text-xs font-black text-red-200 text-center animate-pulse">
                    🎯 Sorteo Top 10 girando en vivo...
                  </div>
                  {renderHorizontalRouletteTrack()}
                </div>
              ) : (
                <div className="relative z-20 mt-2 text-center">
                  <div className="relative mx-auto flex flex-col items-center justify-center h-48 w-52 overflow-visible">
                    {/* Aro holográfico inclinado en 3D */}
                    <div
                      aria-hidden="true"
                      className="bh-holo-ring-spin pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 h-36 w-36 rounded-full border border-dashed"
                      style={{
                        borderColor: 'rgba(245, 196, 81, 0.58)',
                        boxShadow: `0 0 22px rgba(${gymAccentRgb}, 0.35), inset 0 0 16px rgba(245, 196, 81, 0.25)`,
                      }}
                    />

                    {/* Producto grande flotando limpio (sin T01 encima ni caja) */}
                    <img
                      src={prizeImageSrc}
                      alt={displayRoulette?.prize_name || 'Premio Temporada'}
                      onError={() => setPrizePngFailed(true)}
                      className={`bh-hero-breakout relative z-20 h-40 w-40 sm:h-44 sm:w-44 object-contain pointer-events-none select-none ${
                        useTransparentModalPrize ? '' : 'rounded-2xl'
                      }`}
                      style={{
                        filter:
                          'brightness(0.95) contrast(1.06) drop-shadow(0 22px 30px rgba(0, 0, 0, 0.92))',
                      }}
                    />

                    {/* Sombra elíptica sincronizada en el suelo */}
                    <div
                      aria-hidden="true"
                      className="bh-shadow-sync pointer-events-none relative z-10 -mt-1.5 h-3 w-28 rounded-full bg-black/90 blur-[4px]"
                    />

                    {/* Partículas doradas frente al premio */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 z-30 overflow-hidden"
                    >
                      {MODAL_FRONT_EMBERS.map((pt, ptIdx) => (
                        <span
                          key={`prize-pt-${ptIdx}`}
                          style={{
                            left: pt.left,
                            bottom: pt.bottom,
                            animationDelay: pt.delay,
                            animationDuration: pt.duration,
                            '--bh-ember-dx': pt.dx,
                          }}
                          className="bh-fg-ember absolute h-1.5 w-1.5 rounded-full bg-amber-200/90 blur-[0.6px] shadow-[0_0_8px_rgba(251,191,36,0.9)]"
                        />
                      ))}
                    </div>
                  </div>

                  {/* Título épico y descripción completa legible */}
                  <div className="mt-1 space-y-1.5 px-1">
                    <div className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-300/90">
                      Gran Sorteo Top 10
                    </div>
                    <h3 className="text-xl sm:text-2xl font-black tracking-tight text-white leading-tight">
                      {displayRoulette?.prize_name || 'Premio de Temporada'}
                    </h3>
                    <p className="text-xs font-medium text-zinc-300 leading-relaxed max-w-sm mx-auto">
                      {displayRoulette?.prize_description ||
                        'Sorteo exclusivo entre atletas clasificados en el Top 10 de racha mensual.'}
                    </p>
                    <div className="pt-1 flex justify-center">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/25 bg-amber-500/10 px-2.5 py-0.5 text-[10px] font-bold text-amber-200">
                        <Crown className="h-3 w-3 text-amber-400 shrink-0" />
                        <span>#1 gana Mes Gratis + Corona Dorada</span>
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Zona inferior unificada de bóveda: Flip Clock + Boleto Dorado VIP + Lista + Cierre */}
            <div
              className="px-4 sm:px-5 pt-2 pb-5 space-y-3.5 bg-[#08090D]"
              style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 1.35rem)' }}
            >
              {/* Tablero split-flap oscuro */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-center gap-1.5 text-[10px] font-black uppercase tracking-[0.18em] text-zinc-400">
                  <Clock className="h-3 w-3 shrink-0" style={{ color: gymAccentHex }} />
                  <span>{isDrawToday ? 'SORTEO HOY' : 'CIERRE DEL SORTEO'}</span>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {[
                    { val: pad2(countdown.days), lbl: 'DÍAS', isSec: false },
                    { val: pad2(countdown.hours), lbl: 'HRS', isSec: false },
                    { val: pad2(countdown.minutes), lbl: 'MIN', isSec: false },
                    { val: pad2(countdown.seconds), lbl: 'SEG', isSec: true },
                  ].map((unit) => (
                    <div
                      key={unit.lbl}
                      className={`relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-b from-[#171820] via-[#0E0F14] to-[#07080B] py-2.5 text-center shadow-[0_8px_20px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.08)] ${
                        unit.isSec ? 'bh-score-sec-pulse border-amber-400/35' : ''
                      }`}
                    >
                      <div className="relative flex items-center justify-center">
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-x-1 top-1/2 h-px bg-black/80 z-10"
                        />
                        <span
                          className={`font-mono text-2xl font-black bh-tabular leading-none ${
                            unit.isSec ? 'text-amber-300' : 'text-white'
                          }`}
                        >
                          {unit.val}
                        </span>
                      </div>
                      <div className="text-[9px] font-black tracking-[0.16em] text-zinc-500 mt-1.5">
                        {unit.lbl}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* BOLETO DORADO VIP legendario en foil metálico oscuro/dorado con muescas, talón y progreso vivo */}
              <div
                className={`relative overflow-hidden rounded-[22px] border p-4 shadow-[0_16px_38px_rgba(0,0,0,0.75)] ${
                  memberInTop100 || isExcludedStaff
                    ? 'border-amber-400/55 bg-gradient-to-br from-[#2B200B] via-[#151109] to-[#0A0A0E]'
                    : 'border-amber-400/35 bg-gradient-to-br from-[#1A1610] via-[#0F0F15] to-[#09090D]'
                }`}
              >
                {/* Brillo diagonal foil metálico sutil */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-y-6 left-0 w-32 bg-gradient-to-r from-transparent via-amber-200/20 to-transparent skew-x-[-18deg] bh-shimmer-sweep"
                />
                {/* Muescas semicirculares reales de ticket */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -left-2.5 top-1/2 -translate-y-1/2 h-5 w-5 rounded-full bg-[#08090D] border-r border-amber-400/40"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-2.5 top-1/2 -translate-y-1/2 h-5 w-5 rounded-full bg-[#08090D] border-l border-amber-400/40"
                />

                <div className="relative z-10 space-y-3">
                  <div className="flex items-center justify-between gap-3 px-0.5">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      {memberPhotoUrl ? (
                        <img
                          src={memberPhotoUrl}
                          alt={memberFirstName || 'Socio'}
                          className="h-11 w-11 rounded-full object-cover border-2 border-amber-400/70 shrink-0 shadow-[0_0_16px_rgba(245,196,81,0.3)]"
                        />
                      ) : (
                        <span className="h-11 w-11 rounded-full bg-amber-400/15 border-2 border-amber-400/60 text-amber-200 font-black text-sm flex items-center justify-center shrink-0">
                          {(memberFirstName || 'S').slice(0, 2).toUpperCase()}
                        </span>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-[0.14em] text-amber-300">
                          <Ticket className="h-3 w-3 text-amber-400 shrink-0" />
                          <span>BOLETO DORADO VIP</span>
                        </div>
                        <div className="mt-0.5 text-sm font-black uppercase tracking-tight text-white truncate">
                          {String(
                            currentMember?.nombre ||
                              currentMember?.name ||
                              memberFirstName ||
                              'SOCIO'
                          ).toUpperCase()}
                        </div>
                        <div
                          className={`text-[11px] font-bold bh-tabular ${
                            isExcludedStaff
                              ? 'text-sky-300'
                              : memberInTop100
                              ? 'text-emerald-300'
                              : 'text-amber-200'
                          }`}
                        >
                          {isExcludedStaff
                            ? 'Supervisión · Staff excluido del sorteo'
                            : gapToTop10Text}
                        </div>
                      </div>
                    </div>

                    {/* Talón punteado con folio */}
                    <div className="border-l-2 border-dashed border-amber-400/40 pl-3 text-center shrink-0 space-y-1">
                      <div className="text-[8px] font-bold uppercase tracking-widest text-zinc-400">
                        FOLIO
                      </div>
                      <div className="font-mono text-xs font-black text-amber-300 bh-tabular whitespace-nowrap">
                        {folioSerial}
                      </div>
                      <span
                        className={`inline-block rounded-md border px-1.5 py-0.5 text-[8px] font-black uppercase tracking-wider ${
                          isExcludedStaff
                            ? 'border-sky-400/40 bg-sky-500/15 text-sky-200'
                            : memberInTop100
                            ? 'border-amber-400/50 bg-amber-400/15 text-amber-200'
                            : 'border-white/15 bg-white/[0.06] text-zinc-300'
                        }`}
                      >
                        {isExcludedStaff ? 'STAFF' : memberInTop100 ? 'TOP 10' : 'ACTIVO'}
                      </span>
                    </div>
                  </div>

                  {/* Barra de progreso en vivo hacia el Top 10 */}
                  {!isExcludedStaff && (
                    <div className="pt-2 border-t border-white/[0.08] space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-[10px] font-bold text-zinc-300 bh-tabular">
                        <span className="inline-flex items-center gap-1">
                          <Flame className="h-3 w-3 text-amber-400 shrink-0" />
                          <span>Racha: {memberStreakDisplay}d</span>
                        </span>
                        <span className="font-mono text-amber-300">
                          {resolvedRank > 0 ? `Puesto #${resolvedRank}` : 'Sin racha activa'}
                        </span>
                      </div>
                      <div className="relative h-2 w-full rounded-full bg-black/60 border border-white/[0.06] overflow-hidden">
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${top10ProgressPct}%` }}
                          transition={{ type: 'spring', stiffness: 120, damping: 20, delay: 0.1 }}
                          className="h-full rounded-full bg-gradient-to-r from-amber-500 via-amber-400 to-yellow-200 shadow-[0_0_12px_rgba(251,191,36,0.75)]"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Lista desplegable limpia y ordenada de clasificados */}
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] overflow-hidden">
              <button
                type="button"
                onClick={() => setShowAllParticipants((prev) => !prev)}
                className="w-full px-4 py-3 flex items-center justify-between gap-2 text-xs font-bold text-zinc-100 hover:bg-white/[0.04] bh-press cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <Users className="h-4 w-4 text-amber-400 shrink-0" />
                  <span>
                    {showAllParticipants
                      ? `Ocultar clasificados (${top100Pool.length})`
                      : `Ver los ${top100Pool.length} clasificados`}
                  </span>
                </span>
                {top100Pool.length > 0 && (
                  showAllParticipants ? (
                    <ChevronUp className="h-4 w-4 text-zinc-400 shrink-0" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-zinc-400 shrink-0" />
                  )
                )}
              </button>

              {showAllParticipants && (
                top100Pool.length === 0 ? (
                  <div className="px-4 pb-3.5 text-xs text-zinc-400">
                    Aún no hay atletas clasificados en el Top 10 este mes.
                  </div>
                ) : (
                  <div className="max-h-56 overflow-y-auto divide-y divide-white/[0.06] border-t border-white/[0.08]">
                    {top100Pool.map((p, idx) => {
                      const pName = String(p.nombre || 'Socio').trim();
                      const pShort = pName.split(/\s+/)[0] || 'Socio';
                      const isMe = currentMember?.id && String(currentMember.id) === String(p.id);
                      const rankNum = p.rank || idx + 1;
                      return (
                        <div
                          key={`modal-list-${p.id || idx}`}
                          className={`px-4 py-2.5 flex items-center justify-between gap-3 text-xs ${
                            isMe ? 'bg-amber-500/[0.09]' : ''
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="font-mono font-bold text-zinc-400 w-7 shrink-0 bh-tabular">
                              #{rankNum}
                            </span>
                            {p.fotoUrl ? (
                              <img
                                src={p.fotoUrl}
                                alt={pShort}
                                className="h-7 w-7 rounded-full object-cover border border-white/15 shrink-0"
                              />
                            ) : (
                              <span className="h-7 w-7 rounded-full bg-zinc-800 border border-white/15 text-[10px] font-bold text-white flex items-center justify-center shrink-0">
                                {pShort.slice(0, 2).toUpperCase()}
                              </span>
                            )}
                            <span className={`truncate font-semibold ${isMe ? 'text-amber-300 font-bold' : 'text-white'}`}>
                              {pName}
                              {isMe ? ' (Tú)' : ''}
                            </span>
                          </div>
                          <span className="shrink-0 font-bold text-amber-300 bh-tabular">
                            🔥 {p.streak || 0}d
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )
              )}
            </div>

            {showNextPreview && nextRoulette && (
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 flex items-center gap-2.5 text-white">
                <img
                  src={resolveSeasonPrizeImage(nextRoulette.prize_image_url)}
                  alt={nextRoulette.prize_name || 'Próxima temporada'}
                  className="h-9 w-9 rounded-lg border border-amber-500/40 object-cover shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-[10px] font-black uppercase tracking-wider text-amber-400 inline-flex items-center gap-1">
                    <Lock className="h-3 w-3" /> Siguiente Temporada {normalizeSeasonLabel(nextRoulette.season_label, 2)}
                  </div>
                  <div className="text-xs font-bold text-zinc-200 truncate mt-0.5">
                    {nextRoulette.prize_name} · {formatRouletteScheduleDate(nextRoulette.scheduled_at)}
                  </div>
                </div>
              </div>
            )}

            {/* Cierre discreto en cristal oscuro (protagonismo dorado queda arriba en premio y boleto) */}
            <button
              type="button"
              onClick={() => {
                if (!isSpinningLive) setIsModalOpen(false);
              }}
              className="bh-press w-full rounded-2xl border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] backdrop-blur-md py-3 px-4 text-xs font-bold uppercase tracking-wider text-zinc-200 cursor-pointer"
            >
              {isSpinningLive
                ? 'Sorteo en vivo...'
                : memberInTop100
                ? `Cerrar · Folio ${folioSerial}`
                : 'Cerrar'}
            </button>
          </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );

  return (
    <>
      {/* Banner del Gran Sorteo Top 10 */}
      <CardContainer
        {...(canOpenRouletteModal ? { type: 'button', onClick: () => setIsModalOpen(true) } : {})}
        className={`w-full text-left group relative overflow-hidden bh-glass-gold rounded-[28px] p-4 space-y-3 ${
          canOpenRouletteModal ? 'bh-press cursor-pointer hover:border-amber-300/60' : ''
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-500/15 px-2.5 py-0.5 bh-kicker text-amber-300">
            <Ticket className="h-3 w-3 text-amber-300 shrink-0" />
            <span>{seasonHeaderLabel} · GRAN SORTEO</span>
          </div>
          <span className="bh-tabular text-[11px] font-mono font-bold text-amber-200">
            {countdownCompactText}
          </span>
        </div>

        <div className="flex items-center gap-3.5">
          <div className="h-14 w-14 rounded-2xl p-0.5 border border-amber-400/45 bg-black/90 shrink-0 shadow-[0_0_20px_rgba(251,191,36,0.2)]">
            <img
              src={prizeImageSrc}
              alt={displayRoulette?.prize_name || seasonTitle}
              className="h-full w-full rounded-[14px] object-cover"
            />
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="text-[15px] font-black text-white leading-snug line-clamp-1">
              {displayRoulette?.prize_name || 'Premio de Temporada'}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span
                className={`rounded-full border px-2 py-0.5 text-[10px] font-black uppercase tracking-wider bh-tabular ${
                  isExcludedStaff
                    ? 'border-sky-400/40 bg-sky-500/15 text-sky-200'
                    : memberInTop100
                    ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300'
                    : 'border-amber-400/35 bg-amber-500/10 text-amber-200'
                }`}
              >
                {isExcludedStaff
                  ? 'PREMIO DEL MES'
                  : memberInTop100
                  ? 'Boleto Asegurado'
                  : resolvedRank > 0
                  ? `Puesto #${resolvedRank}`
                  : 'Top 10'}
              </span>
              <span className="text-[11px] text-zinc-200 font-semibold bh-tabular">
                {top100Pool.length} {top100Pool.length === 1 ? 'participante' : 'participantes'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between pt-2.5 border-t border-amber-400/20 text-xs font-bold text-amber-300 group-hover:text-amber-200 transition">
          <span className="inline-flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-amber-400" />
            <span>#1 gana Mes Gratis + Corona</span>
          </span>
          <span className="inline-flex items-center gap-1 font-extrabold">
            <span>Ver Sorteo</span>
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </span>
        </div>
      </CardContainer>

      {/* Portal directo a document.body para evitar recorte/blur en Safari iOS */}
      {modalNode &&
        (typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode)}
    </>
  );
}

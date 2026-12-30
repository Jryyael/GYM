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
  onAutoTriggerSpin,
  onSpinAnimationComplete,
  compactForMonitor = false,
  showNextPreview = true,
}) {
  const resolvedGymBrand = resolveTenantBrandName(gymName);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [isModalOpen, setIsModalOpen] = useState(false);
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
  const prizeImageSrc =
    String(displayRoulette?.prize_image_url || '').trim() ||
    buildDefaultProteinTubImage(resolvedGymBrand);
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
  const top10ProgressPct = memberInTop100
    ? Math.max(22, Math.min(100, Math.round(((11 - Math.min(10, Math.max(1, resolvedRank))) / 10) * 100)))
    : memberStreakDisplay > 0
    ? Math.max(12, Math.min(92, Math.round((memberStreakDisplay / Math.max(1, top10CutStreak)) * 90)))
    : 4;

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
          className="fixed inset-0 z-[90] flex items-center justify-center px-3 sm:px-4 bg-black/85 backdrop-blur-md"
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
            className="relative w-full max-w-md max-h-[88dvh] overflow-y-auto overscroll-contain rounded-3xl border border-amber-400/30 bg-[#0b0b0e] text-white shadow-[0_24px_70px_rgba(0,0,0,0.85),0_0_40px_rgba(245,158,11,0.16)]"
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

          <div
            className="p-4 sm:p-5 space-y-4"
            style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 1.5rem)' }}
          >
            {/* Encabezado limpio del Modal */}
            <div className="flex items-start justify-between gap-2.5">
              <div className="min-w-0 space-y-1.5">
                {isDrawLiveNow ? (
                  <div className="inline-flex items-center gap-1.5 rounded-full border border-red-500/45 bg-red-500/15 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-widest text-red-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#DC2626] animate-ping" />
                    EN VIVO
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-500/12 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-widest text-amber-300">
                    <Sparkles className="h-3 w-3 text-amber-400" />
                    TEMPORADA {seasonCodeNum} · EN CURSO
                  </div>
                )}
                <h3 className="text-base font-black tracking-tight text-white leading-snug">
                  Gran Sorteo Top 10
                </h3>
                <p className="text-xs text-zinc-400 font-medium truncate">
                  #1 gana Mes Gratis + Corona Dorada
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                aria-label="Cerrar sorteo"
                className="h-10 w-10 rounded-full border border-white/15 bg-white/[0.06] flex items-center justify-center text-zinc-200 hover:bg-white/15 hover:text-white active:scale-95 transition cursor-pointer shrink-0"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Banner Ganador (si ya cerró o terminó el giro) */}
            {showResultBanner && (
              <div className="rounded-2xl border-2 border-amber-400 bg-gradient-to-br from-amber-500/20 via-[#E10600]/20 to-zinc-950 p-3.5 shadow-lg space-y-2">
                <div className="flex items-center gap-3">
                  <div className="h-12 w-12 rounded-xl border border-amber-300 bg-black overflow-hidden shrink-0">
                    <img
                      src={prizeImageSrc}
                      alt={winnerDisplayPrize}
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-amber-300">
                      <Trophy className="h-3.5 w-3.5 text-amber-400" />
                      GANADOR TEMPORADA {seasonCodeNum}
                    </div>
                    <div className="text-base font-black text-white truncate">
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

            {/* Si la ruleta está girando en vivo en este instante, mostrar pista horizontal de aterrizaje */}
            {isSpinningLive ? (
              <div className="space-y-3">
                <div className="rounded-xl border border-red-500/40 bg-red-950/30 px-3 py-2 text-xs font-black text-red-200 text-center animate-pulse">
                  🎯 Sorteo Top 10 girando en vivo...
                </div>
                {renderHorizontalRouletteTrack()}
              </div>
            ) : (
              /* Vitrina VIP animada 60 FPS con rayos de luz giratorios, ruleta luminosa y brillo metálico */
              <div className="relative overflow-hidden rounded-[26px] border border-amber-400/25 bg-gradient-to-b from-[#171308] via-[#090A0E] to-[#070709] px-4 py-6 text-center">
                {/* Rayos de luz dorados giratorios detrás del premio */}
                <div
                  aria-hidden="true"
                  className="bh-spin-slow pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 h-80 w-80 opacity-40"
                  style={{
                    background:
                      'repeating-conic-gradient(from 0deg, rgba(251, 191, 36, 0.24) 0deg 10deg, transparent 10deg 28deg)',
                    WebkitMaskImage: 'radial-gradient(circle, #000 18%, transparent 70%)',
                    maskImage: 'radial-gradient(circle, #000 18%, transparent 70%)',
                    animationDuration: '28s',
                  }}
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2 h-44 w-60 rounded-full bg-amber-400/22 blur-3xl bh-pulse-glow-soft"
                />

                {/* 5 destellos sutiles en CSS puro */}
                {[
                  { left: '24%', bottom: '46px', delay: '0s', duration: '3.2s' },
                  { left: '36%', bottom: '34px', delay: '0.9s', duration: '3.6s' },
                  { left: '64%', bottom: '36px', delay: '0.5s', duration: '3.0s' },
                  { left: '75%', bottom: '48px', delay: '1.4s', duration: '3.5s' },
                  { left: '50%', bottom: '28px', delay: '1.8s', duration: '3.3s' },
                ].map((pt, ptIdx) => (
                  <span
                    key={`prize-pt-${ptIdx}`}
                    aria-hidden="true"
                    style={{
                      left: pt.left,
                      bottom: pt.bottom,
                      animationDelay: pt.delay,
                      animationDuration: pt.duration,
                    }}
                    className="pointer-events-none absolute h-1 w-1 rounded-full bg-amber-200/90 shadow-[0_0_8px_rgba(251,191,36,0.85)] animate-prize-particle"
                  />
                ))}

                {/* Anillo de ruleta luminoso giratorio detrás del premio */}
                <div className="relative mx-auto flex h-40 w-40 items-center justify-center">
                  <div
                    aria-hidden="true"
                    className="bh-spin-slow pointer-events-none absolute inset-0 rounded-full p-[2px] opacity-85"
                    style={{
                      background:
                        'conic-gradient(from 0deg, rgba(251,191,36,0.95), rgba(220,38,38,0.65), rgba(251,191,36,0.12), rgba(253,224,71,0.95), rgba(251,191,36,0.2), rgba(251,191,36,0.95))',
                      WebkitMask:
                        'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
                      WebkitMaskComposite: 'xor',
                      maskComposite: 'exclude',
                      filter: 'drop-shadow(0 0 12px rgba(251, 191, 36, 0.5))',
                      animationDuration: '10s',
                    }}
                  />
                  <div
                    aria-hidden="true"
                    className="bh-spin-slow pointer-events-none absolute inset-2.5 rounded-full border border-dashed border-amber-300/45"
                    style={{ animationDirection: 'reverse', animationDuration: '20s' }}
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-5 rounded-full bg-amber-400/20 blur-xl"
                  />

                  <div className="bh-float-slow relative z-10 h-28 w-28 rounded-2xl border border-amber-300/65 bg-black/95 p-1 shadow-[0_14px_38px_rgba(245,158,11,0.42)] overflow-hidden">
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-0 left-0 w-16 bg-gradient-to-r from-transparent via-white/30 to-transparent bh-shimmer-sweep z-10"
                    />
                    <img
                      src={prizeImageSrc}
                      alt={displayRoulette?.prize_name || 'Premio Temporada'}
                      className="h-full w-full rounded-xl object-cover"
                    />
                    <span className="absolute -top-0.5 -right-0.5 z-20 rounded-bl-xl rounded-tr-xl bg-amber-400 px-2 py-0.5 font-mono text-[9px] font-black text-zinc-950 shadow bh-tabular">
                      {seasonLabel}
                    </span>
                  </div>
                </div>

                <div className="mt-3 relative z-10 space-y-1">
                  <div className="text-lg font-black tracking-tight text-white truncate max-w-[290px] mx-auto">
                    {displayRoulette?.prize_name || 'Premio de Temporada'}
                  </div>
                  <p className="text-xs font-medium text-zinc-400 truncate max-w-[300px] mx-auto">
                    {displayRoulette?.prize_description ||
                      'Sorteo exclusivo entre atletas clasificados en el Top 10'}
                  </p>
                </div>
              </div>
            )}

            {/* Tarjetas digitales de cuenta regresiva */}
            <div className="space-y-2">
              <div className="flex items-center justify-center gap-1.5 text-[10px] font-black uppercase tracking-[0.18em] text-amber-300/90">
                <Clock className="h-3.5 w-3.5 text-amber-400" />
                <span>{isDrawToday ? 'SORTEO HOY' : 'CUENTA REGRESIVA'}</span>
              </div>
              <div className="grid grid-cols-4 gap-2">
                {[
                  { val: pad2(countdown.days), lbl: 'DÍAS' },
                  { val: pad2(countdown.hours), lbl: 'HRS' },
                  { val: pad2(countdown.minutes), lbl: 'MIN' },
                  { val: pad2(countdown.seconds), lbl: 'SEG' },
                ].map((unit) => (
                  <div
                    key={unit.lbl}
                    className="relative overflow-hidden rounded-2xl border border-amber-400/20 bg-gradient-to-b from-white/[0.08] to-white/[0.02] py-2.5 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
                  >
                    <div className="font-mono text-xl sm:text-2xl font-black text-white bh-tabular leading-none drop-shadow-[0_0_10px_rgba(251,191,36,0.28)]">
                      {unit.val}
                    </div>
                    <div className="text-[10px] font-black tracking-wider text-amber-300/85 mt-1">
                      {unit.lbl}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Barra animada de posición en el Top 10 */}
            {!isExcludedStaff && (
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                  <span className="text-zinc-300 inline-flex items-center gap-1.5">
                    <Flame className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                    <span>Tu posición en el Top 10</span>
                  </span>
                  <span className="font-mono font-black text-amber-300 bh-tabular">
                    {memberInTop100
                      ? `#${resolvedRank} de 10 · Clasificado`
                      : resolvedRank > 0
                      ? `Puesto #${resolvedRank}`
                      : `Racha ${memberStreakDisplay}d`}
                  </span>
                </div>
                <div className="relative h-2 w-full rounded-full bg-white/10 overflow-hidden">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${top10ProgressPct}%` }}
                    transition={{ type: 'spring', stiffness: 120, damping: 20, delay: 0.1 }}
                    className="h-full rounded-full bg-gradient-to-r from-amber-500 via-amber-400 to-yellow-200 shadow-[0_0_12px_rgba(251,191,36,0.7)]"
                  />
                </div>
              </div>
            )}

            {/* Boleto Dorado con shimmer metálico sutil */}
            {isExcludedStaff ? (
              <div className="relative overflow-hidden bh-glass-gold rounded-[22px] p-4 text-white">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    {memberPhotoUrl ? (
                      <img
                        src={memberPhotoUrl}
                        alt={memberFirstName || 'Staff'}
                        className="h-11 w-11 rounded-full object-cover border-2 border-amber-400/60 shrink-0"
                      />
                    ) : (
                      <span className="h-11 w-11 rounded-full bg-amber-400/15 border border-amber-400/60 text-amber-200 font-black text-sm flex items-center justify-center shrink-0">
                        {(memberFirstName || 'A').slice(0, 2).toUpperCase()}
                      </span>
                    )}
                    <div className="min-w-0">
                      <div className="text-[10px] font-black uppercase tracking-wider text-amber-300 flex items-center gap-1">
                        <Ticket className="h-3 w-3 shrink-0 text-amber-400" />
                        <span>BOLETO DORADO VIP</span>
                      </div>
                      <div className="text-xs font-bold text-white truncate mt-0.5">
                        Vista de supervisión · {displayRoulette?.prize_name || `Premio ${resolvedGymBrand}`}
                      </div>
                    </div>
                  </div>
                  <span className="rounded-xl border border-sky-400/45 bg-sky-500/10 px-2.5 py-1 text-[10px] font-black uppercase text-sky-200 shrink-0">
                    Staff
                  </span>
                </div>
              </div>
            ) : memberInTop100 ? (
              <div className="bh-gold-ticket rounded-[22px] p-4 relative overflow-hidden text-black/90">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-0 w-28 bg-gradient-to-r from-transparent via-white/45 to-transparent bh-shimmer-sweep"
                />
                <div className="relative flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    {memberPhotoUrl ? (
                      <img
                        src={memberPhotoUrl}
                        alt={memberFirstName || 'Socio'}
                        className="h-12 w-12 rounded-full object-cover border-2 border-black/30 shrink-0 shadow"
                      />
                    ) : (
                      <span className="h-12 w-12 rounded-full bg-black/15 border border-black/25 text-black font-black text-sm flex items-center justify-center shrink-0">
                        {(memberFirstName || 'S').slice(0, 2).toUpperCase()}
                      </span>
                    )}
                    <div className="min-w-0">
                      <div className="text-[10px] font-black uppercase tracking-wider text-black/75 flex items-center gap-1">
                        <Ticket className="h-3 w-3 shrink-0" />
                        <span>BOLETO DORADO · ACTIVO</span>
                      </div>
                      <div className="mt-0.5 text-sm font-black uppercase tracking-tight text-black truncate">
                        {String(currentMember?.nombre || currentMember?.name || memberFirstName || 'SOCIO').toUpperCase()}
                      </div>
                      <div className="text-xs font-extrabold text-black/85 bh-tabular">
                        ¡Estás participando! Posición #{resolvedRank} en el Top 10
                      </div>
                    </div>
                  </div>

                  <div className="border-l border-dashed border-black/25 pl-3 text-center shrink-0">
                    <div className="h-12 w-12 rounded-full border-2 border-black/35 bg-white/40 flex flex-col items-center justify-center text-[8px] font-black uppercase leading-tight text-black">
                      <span>TOP 10</span>
                      <span className="text-[10px]">★ VIP</span>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="relative overflow-hidden rounded-[22px] border border-white/12 bg-white/[0.04] p-4">
                <div className="flex items-center gap-3">
                  {memberPhotoUrl ? (
                    <img
                      src={memberPhotoUrl}
                      alt={memberFirstName || 'Socio'}
                      className="h-11 w-11 rounded-full object-cover border border-amber-400/40 shrink-0"
                    />
                  ) : (
                    <span className="h-11 w-11 rounded-full bg-zinc-900 border border-white/15 text-white font-black text-sm flex items-center justify-center shrink-0">
                      {(memberFirstName || 'S').slice(0, 2).toUpperCase()}
                    </span>
                  )}
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="text-[10px] font-black uppercase tracking-wider text-amber-300">
                      BOLETO POR ACTIVAR
                    </div>
                    <div className="text-xs font-bold text-white bh-tabular">
                      {resolvedRank > 0
                        ? `Puesto #${resolvedRank} · Te falta entrar al Top 10`
                        : `Racha actual: ${memberStreakDisplay}d`}
                    </div>
                    <p className="text-xs text-zinc-400 leading-snug">
                      {memberStreakDisplay <= 0
                        ? 'Registra tu visita con huella en recepción para activar tu boleto en el sorteo.'
                        : 'Sigue sumando días seguidos de entreno para entrar al Top 10.'}
                    </p>
                  </div>
                </div>
              </div>
            )}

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

            {/* CTA Inferior */}
            <button
              type="button"
              onClick={() => {
                if (!isSpinningLive) setIsModalOpen(false);
              }}
              className="bh-press w-full rounded-2xl bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500 py-3.5 px-4 text-xs sm:text-sm font-black uppercase tracking-wide text-zinc-950 shadow-[0_10px_28px_rgba(245,158,11,0.34)] hover:brightness-105 cursor-pointer"
            >
              {isSpinningLive
                ? 'Sorteo en vivo...'
                : isExcludedStaff
                ? 'Cerrar supervisión'
                : memberInTop100
                ? `✓ Boleto #${String(resolvedRank).padStart(3, '0')} Asegurado · Listo`
                : 'Seguir sumando racha'}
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

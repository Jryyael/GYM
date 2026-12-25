import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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
  formatSeasonPassTitle,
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
  const safePool = Array.isArray(pool) ? pool.filter(Boolean).slice(0, 100) : [];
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
  liveCheckinsCount = 0,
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

  const hasActiveRoulette = Boolean(activeRoulette?.id);
  const canOpenRouletteModal = true;

  const displayRoulette = activeRoulette || lastFinishedRoulette || {
    season_label: 'T01',
    prize_name: `Bote de Proteína ${resolvedGymBrand}`,
    prize_description: 'Sorteo entre clasificados Top 100 · #1 gana Mes Gratis',
    prize_image_url: '',
    min_streak_days: 1,
    scheduled_at: defaultDec21TargetIso,
    status: 'activa',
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

  // Pool restringido estrictamente al Top 100 (#1 al #100)
  const top100Pool = useMemo(() => {
    if (
      activeRoulette?.status === 'girando' &&
      Array.isArray(activeRoulette.participants) &&
      activeRoulette.participants.length > 0
    ) {
      return activeRoulette.participants.slice(0, 100);
    }
    return (Array.isArray(eligibleParticipants) ? eligibleParticipants : []).slice(0, 100);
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
            {isSpinningLive ? 'Sorteo Top 100 en curso...' : 'Cierre programado'}
          </div>
          <div className="font-mono font-black text-white">
            {pad2(countdown.days)}D : {pad2(countdown.hours)}H : {pad2(countdown.minutes)}M :{' '}
            {pad2(countdown.seconds)}S
          </div>
        </div>
      )}

      {/* Pista Horizontal de Ruleta Top 100 */}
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
            Todavía no hay participantes clasificados en el Top 100. Registra tu asistencia hoy con huella.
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

      {/* Participantes Top 100 */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/75 p-3 space-y-2">
        <div className="flex items-center justify-between text-[11px] font-extrabold text-zinc-200">
          <span className="inline-flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5 text-amber-400" />
            Clasificados Top 100
          </span>
          <span className="rounded-full bg-[#E10600]/20 border border-[#E10600]/40 px-2 py-0.5 font-mono text-[10px] text-white">
            {top100Pool.length} / 100
          </span>
        </div>
        {top100Pool.length > 0 && (
          <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pr-0.5">
            {top100Pool.slice(0, 18).map((p, idx) => (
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
            {top100Pool.length > 18 && (
              <span className="inline-flex items-center rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[10px] font-bold text-zinc-400">
                +{top100Pool.length - 18} más
              </span>
            )}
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
              {seasonTitle} · TOP 100 EN VIVO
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
  const rankSummaryLabel = currentMember
    ? isExcludedStaff
      ? 'Vista Staff / Admin'
      : memberInTop100
      ? `Tu boleto #${resolvedRank}`
      : `#${resolvedRank || '—'} fuera Top 100`
    : 'Top 100';
  const membersSummaryLabel = `${top100Pool.length} ${top100Pool.length === 1 ? 'socio' : 'socios'}`;

  const orbitParticipants = top100Pool.slice(0, 10);
  const orbitCount = Math.max(1, orbitParticipants.length);
  const orbitDurationSec = 18;
  const orbitRadiusPx = orbitCount <= 4 ? 112 : 134;

  const memberFirstName = currentMember
    ? String(currentMember.nombre || currentMember.name || 'Socio').trim().split(' ')[0]
    : '';
  const memberPhotoUrl = String(currentMember?.fotoUrl || currentMember?.photo_url || '').trim();
  const memberStreakDisplay = Math.max(
    0,
    Number(currentMemberStreak ?? currentMember?.streak ?? currentMember?.rachaActual ?? 0) || 0
  );

  const modalNode =
    canOpenRouletteModal && isModalOpen ? (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={seasonTitle}
        className="fixed inset-0 z-[90] flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md"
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

        <div
          onClick={(e) => e.stopPropagation()}
          className="relative w-full max-w-md max-h-[88dvh] overflow-y-auto rounded-3xl border border-amber-500/25 bg-[#0b0b0e] text-white shadow-2xl"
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

          <div className="p-4 sm:p-5 pb-8 space-y-4">
            {/* Encabezado del Modal */}
            <div className="flex items-start justify-between gap-2.5">
              <div className="min-w-0 space-y-1">
                <div className="inline-flex items-center gap-1.5 rounded-full border border-red-500/45 bg-red-500/15 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-widest text-red-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#DC2626] animate-ping" />
                  LIVE DRAW
                </div>
                <h3 className="text-sm sm:text-base font-black tracking-tight text-white leading-snug">
                  PASE DE TEMPORADA {seasonCodeNum} · GRAN SORTEO TOP 100
                </h3>
                <p className="text-[11px] text-zinc-400 font-semibold truncate">
                  Temporada {seasonCodeNum} · #1 gana Mes Gratis + Corona Dorada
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
                  🎯 Sorteo Top 100 girando en vivo...
                </div>
                {renderHorizontalRouletteTrack()}
              </div>
            ) : (
              /* Escenario 3D Animado del Premio + Carrusel Horizontal Limpio */
              <div className="relative overflow-hidden rounded-2xl border border-amber-500/25 bg-gradient-to-b from-amber-500/[0.1] via-[#0B0B0F] to-[#07070A] px-3 pt-6 pb-4 space-y-4">
                {/* Destello metálico diagonal periódico */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-0 w-24 bg-gradient-to-r from-transparent via-amber-200/15 to-transparent animate-sheen-sweep"
                />

                {/* Halo radial dorado difuminado */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 h-36 w-56 rounded-full bg-amber-400/20 blur-2xl"
                />

                {/* Escenario flotante con anillo orbital y micro-partículas */}
                <div className="relative flex flex-col items-center justify-center text-center pt-1">
                  {/* Micro-partículas doradas subiendo suavemente */}
                  {[
                    { left: '28%', bottom: '36px', delay: '0s', duration: '3.1s' },
                    { left: '38%', bottom: '28px', delay: '0.8s', duration: '3.5s' },
                    { left: '62%', bottom: '30px', delay: '0.4s', duration: '2.9s' },
                    { left: '72%', bottom: '40px', delay: '1.3s', duration: '3.4s' },
                    { left: '48%', bottom: '24px', delay: '1.7s', duration: '3.2s' },
                    { left: '56%', bottom: '44px', delay: '2.1s', duration: '3.7s' },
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
                      className="pointer-events-none absolute h-1 w-1 rounded-full bg-amber-300/90 shadow-[0_0_8px_rgba(251,191,36,0.9)] animate-prize-particle"
                    />
                  ))}

                  {/* Anillo orbital luminoso detrás del premio */}
                  <div className="relative flex items-center justify-center">
                    <div
                      aria-hidden="true"
                      style={{
                        background:
                          'conic-gradient(from 0deg, rgba(251,191,36,0.75), rgba(225,6,0,0.45), transparent 55%, rgba(253,230,138,0.65), rgba(251,191,36,0.75))',
                        WebkitMask:
                          'radial-gradient(farthest-side, transparent calc(100% - 2.5px), #000 calc(100% - 1.5px))',
                        mask:
                          'radial-gradient(farthest-side, transparent calc(100% - 2.5px), #000 calc(100% - 1.5px))',
                      }}
                      className="pointer-events-none absolute -inset-3 rounded-full opacity-80 animate-spin-slow"
                    />

                    {/* Premio levitando a 60fps */}
                    <div className="animate-prize-float relative z-10 flex flex-col items-center">
                      <div className="relative h-28 w-28 rounded-2xl border border-amber-400/60 bg-black/95 p-1 shadow-[0_0_36px_rgba(251,191,36,0.34)]">
                        <img
                          src={prizeImageSrc}
                          alt={displayRoulette?.prize_name || 'Premio Temporada'}
                          className="h-full w-full rounded-xl object-cover"
                        />
                        <span className="absolute -top-2 -right-2 rounded-full bg-amber-400 px-2 py-0.5 font-mono text-[9px] font-black text-zinc-950 shadow">
                          {seasonLabel}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Sombra elíptica respirando al mismo ritmo + Pedestal */}
                  <div className="mt-3 h-3 w-28 rounded-[100%] bg-black/90 blur-[3px] animate-prize-shadow" />
                  <div className="-mt-1.5 h-2.5 w-36 rounded-[100%] border border-amber-400/45 bg-gradient-to-r from-zinc-950 via-amber-500/20 to-zinc-950 shadow-[0_4px_22px_rgba(251,191,36,0.32)]" />
                  <div className="mt-2.5 text-xs sm:text-sm font-black tracking-tight text-amber-200 truncate max-w-[270px]">
                    {displayRoulette?.prize_name || `Bote de Proteína ${resolvedGymBrand}`}
                  </div>
                </div>

                {/* Carrusel horizontal limpio sin traslape */}
                {top100Pool.length > 0 ? (
                  <div className="space-y-1.5 relative z-10">
                    <div className="flex items-center justify-between px-1 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                      <span>En competencia</span>
                      <span className="font-mono text-amber-300 tabular-nums">
                        {top100Pool.length} / 100
                      </span>
                    </div>
                    <div
                      style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
                      className="flex gap-3 overflow-x-auto snap-x px-2 pb-1 [&::-webkit-scrollbar]:hidden"
                    >
                      {top100Pool.slice(0, 24).map((p, idx) => {
                        const pFirstName = String(p.nombre || 'Socio').trim().split(' ')[0];
                        const isMe = currentMember?.id && String(currentMember.id) === String(p.id);
                        const rankNum = p.rank || idx + 1;
                        return (
                          <div
                            key={`carousel-${p.id || idx}`}
                            className={`shrink-0 min-w-[104px] w-[104px] snap-start rounded-2xl border px-2.5 py-2.5 flex flex-col items-center text-center transition ${
                              isMe
                                ? 'border-[#EF4444]/70 bg-[#EF4444]/10 shadow-[0_0_18px_rgba(239,68,68,0.18)]'
                                : rankNum <= 3
                                ? 'border-amber-400/40 bg-amber-500/[0.08]'
                                : 'border-white/10 bg-[#111116]/95'
                            }`}
                          >
                            <div className="relative mb-1.5">
                              {p.fotoUrl ? (
                                <img
                                  src={p.fotoUrl}
                                  alt={pFirstName}
                                  className="h-10 w-10 rounded-full object-cover border border-amber-300/60"
                                />
                              ) : (
                                <span className="h-10 w-10 rounded-full bg-zinc-900 border border-amber-300/40 text-xs font-black text-white flex items-center justify-center">
                                  {pFirstName.slice(0, 2).toUpperCase()}
                                </span>
                              )}
                              <span className="absolute -top-1 -right-2 rounded-full bg-amber-400 px-1.5 py-0.2 text-[9px] font-black text-zinc-950 font-mono shadow">
                                #{rankNum}
                              </span>
                            </div>
                            <div className="text-[11px] font-extrabold text-white truncate w-full leading-tight">
                              {isMe ? `${pFirstName} (Tú)` : pFirstName}
                            </div>
                            <div className="mt-0.5 text-[10px] font-mono font-bold text-amber-300 tabular-nums">
                              {p.streak || 0}d racha
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <p className="text-center text-[11px] text-zinc-400 px-4">
                    Aún no hay clasificados en la tómbola Top 100. Pasa tu huella hoy para entrar.
                  </p>
                )}
              </div>
            )}

            {/* Reloj Digital CIERRE Y SORTEO EN VIVO */}
            <div className="rounded-2xl border border-white/[0.08] bg-[#121216] p-3.5 space-y-2.5">
              <div className="flex items-center justify-center gap-1.5 text-[10px] font-black uppercase tracking-[0.18em] text-amber-300">
                <Clock className="h-3.5 w-3.5 text-[#DC2626]" />
                <span>CIERRE Y SORTEO EN VIVO</span>
              </div>
              <div className="flex items-center justify-center gap-1.5 sm:gap-2">
                {[
                  { val: pad2(countdown.days), lbl: 'Días' },
                  { val: pad2(countdown.hours), lbl: 'Horas' },
                  { val: pad2(countdown.minutes), lbl: 'Min' },
                  { val: pad2(countdown.seconds), lbl: 'Seg' },
                ].map((unit, uIdx) => (
                  <React.Fragment key={unit.lbl}>
                    <div className="min-w-[54px] rounded-xl border border-white/10 bg-[#08080A] px-2 py-2 text-center shadow-inner">
                      <div className="font-mono text-xl font-black text-white tabular-nums leading-none">
                        {unit.val}
                      </div>
                      <div className="text-[9px] font-bold uppercase tracking-wider text-zinc-400 mt-1">
                        {unit.lbl}
                      </div>
                    </div>
                    {uIdx < 3 && (
                      <span className="font-mono text-lg font-black text-[#DC2626] animate-pulse">
                        :
                      </span>
                    )}
                  </React.Fragment>
                ))}
              </div>
            </div>

            {/* Boleto Dorado VIP del Socio en cristal negro metálico */}
            {isExcludedStaff ? (
              <div className="relative overflow-hidden rounded-2xl border border-amber-400/45 bg-gradient-to-br from-[#191408] via-[#0E0E13] to-[#08080B] p-4 text-white shadow-[inset_0_1px_0_rgba(251,191,36,0.35),0_10px_28px_rgba(245,158,11,0.12)]">
                <span
                  aria-hidden="true"
                  className="absolute -left-2.5 top-1/2 -translate-y-1/2 h-5 w-5 rounded-full bg-[#0b0b0e] border border-amber-400/40"
                />
                <span
                  aria-hidden="true"
                  className="absolute -right-2.5 top-1/2 -translate-y-1/2 h-5 w-5 rounded-full bg-[#0b0b0e] border border-amber-400/40"
                />
                <div className="flex items-center justify-between gap-3 px-1">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    {memberPhotoUrl ? (
                      <img
                        src={memberPhotoUrl}
                        alt={memberFirstName || 'Staff'}
                        className="h-12 w-12 rounded-full object-cover border-2 border-amber-400/60 shrink-0"
                      />
                    ) : (
                      <span className="h-12 w-12 rounded-full bg-amber-400/15 border border-amber-400/60 text-amber-200 font-black text-sm flex items-center justify-center shrink-0">
                        {(memberFirstName || 'A').slice(0, 2).toUpperCase()}
                      </span>
                    )}
                    <div className="min-w-0">
                      <div className="text-[10px] font-black uppercase tracking-widest text-amber-300 flex items-center gap-1">
                        <Ticket className="h-3 w-3 shrink-0 text-amber-400" />
                        <span>BOLETO DORADO VIP</span>
                      </div>
                      <div className="mt-0.5 inline-flex items-center rounded-full border border-sky-400/40 bg-sky-500/15 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-sky-200">
                        VISTA STAFF / ADMIN
                      </div>
                      <div className="mt-1 text-[11px] font-semibold text-zinc-400 truncate">
                        {memberFirstName || 'Staff'} · Supervisión sin boleto en tómbola
                      </div>
                    </div>
                  </div>

                  <div className="border-l border-dashed border-amber-400/35 pl-3 text-center shrink-0">
                    <div className="rounded-xl border border-sky-400/45 bg-sky-500/10 px-2.5 py-1.5 text-[9px] font-black uppercase tracking-wider leading-tight text-sky-200">
                      MODO
                      <br />
                      ADMIN
                    </div>
                  </div>
                </div>
              </div>
            ) : memberInTop100 ? (
              <div className="relative overflow-hidden rounded-2xl border border-amber-400/55 bg-gradient-to-br from-[#191408] via-[#0E0E13] to-[#08080B] p-4 text-white shadow-[inset_0_1px_0_rgba(251,191,36,0.45),0_10px_28px_rgba(245,158,11,0.16)]">
                {/* Muescas laterales de boleto */}
                <span
                  aria-hidden="true"
                  className="absolute -left-2.5 top-1/2 -translate-y-1/2 h-5 w-5 rounded-full bg-[#0b0b0e] border border-amber-400/40"
                />
                <span
                  aria-hidden="true"
                  className="absolute -right-2.5 top-1/2 -translate-y-1/2 h-5 w-5 rounded-full bg-[#0b0b0e] border border-amber-400/40"
                />

                <div className="flex items-center justify-between gap-3 px-1">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    {memberPhotoUrl ? (
                      <img
                        src={memberPhotoUrl}
                        alt={memberFirstName || 'Socio'}
                        className="h-12 w-12 rounded-full object-cover border-2 border-amber-400/70 shrink-0 shadow-[0_0_14px_rgba(251,191,36,0.3)]"
                      />
                    ) : (
                      <span className="h-12 w-12 rounded-full bg-amber-400/15 border border-amber-400/60 text-amber-200 font-black text-sm flex items-center justify-center shrink-0">
                        {(memberFirstName || 'S').slice(0, 2).toUpperCase()}
                      </span>
                    )}
                    <div className="min-w-0">
                      <div className="text-[10px] font-black uppercase tracking-widest text-amber-300 flex items-center gap-1">
                        <Ticket className="h-3 w-3 shrink-0 text-amber-400" />
                        <span>BOLETO DORADO VIP</span>
                      </div>
                      <div className="text-sm font-black uppercase tracking-tight text-white truncate">
                        #{resolvedRank} {memberFirstName || 'SOCIO'} (TÚ)
                      </div>
                      <div className="text-[11px] font-bold text-zinc-300 flex items-center gap-1 tabular-nums">
                        <Flame className="h-3.5 w-3.5 text-[#EF4444] fill-[#EF4444]" />
                        <span>
                          {memberStreakDisplay} {memberStreakDisplay === 1 ? 'día' : 'días'} de racha
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Sello derecho perforado */}
                  <div className="border-l border-dashed border-amber-400/35 pl-3 text-center shrink-0">
                    <div className="rounded-xl border border-amber-400/65 bg-amber-400/15 px-2.5 py-1.5 text-[9px] font-black uppercase tracking-wider leading-tight text-amber-200 shadow-[0_0_12px_rgba(251,191,36,0.18)]">
                      TOP 100
                      <br />
                      ACTIVO
                    </div>
                  </div>
                </div>

                <div className="mt-2.5 pt-2 border-t border-amber-400/20 text-center text-[10px] font-black uppercase tracking-wider text-amber-200">
                  ✓ CLASIFICADO · BOLETO ACTIVO EN TÓMBOLA
                </div>
              </div>
            ) : (
              <div className="relative overflow-hidden rounded-2xl border border-red-500/35 bg-gradient-to-br from-red-950/45 via-[#140B0D] to-[#111115] p-4 space-y-2">
                <div className="flex items-center gap-3">
                  {memberPhotoUrl ? (
                    <img
                      src={memberPhotoUrl}
                      alt={memberFirstName || 'Socio'}
                      className="h-11 w-11 rounded-full object-cover border border-red-500/50 shrink-0"
                    />
                  ) : (
                    <span className="h-11 w-11 rounded-full bg-red-950 border border-red-500/40 text-red-200 font-black text-sm flex items-center justify-center shrink-0">
                      {(memberFirstName || 'S').slice(0, 2).toUpperCase()}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-[10px] font-black uppercase tracking-wider text-red-400">
                      BOLETO PENDIENTE DE ACTIVACIÓN
                    </div>
                    <div className="text-xs font-bold text-white">
                      {resolvedRank > 0
                        ? `Estás en puesto #${resolvedRank} (${memberStreakDisplay}d racha)`
                        : `Tu racha actual: ${memberStreakDisplay}d`}
                    </div>
                    <p className="text-[11px] text-zinc-300 leading-snug mt-0.5">
                      Registra tu racha con huella en recepción para entrar al Top 100 y activar tu boleto en tómbola.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Pie del Modal: Clasificados del Sorteo */}
            <div className="rounded-2xl border border-white/[0.08] bg-[#121216] p-3 space-y-2">
              <button
                type="button"
                onClick={() => setShowAllParticipants((prev) => !prev)}
                className="w-full flex items-center justify-between gap-2 text-xs font-bold text-zinc-200 cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5 text-amber-400" />
                  Clasificados del Sorteo: <strong className="text-white tabular-nums">{top100Pool.length} de 100</strong>
                </span>
                {top100Pool.length > 0 && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-zinc-400">
                    {showAllParticipants ? 'Ocultar' : 'Ver lista'}
                    {showAllParticipants ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </span>
                )}
              </button>

              {showAllParticipants && top100Pool.length > 0 && (
                <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto pt-1 border-t border-white/[0.06]">
                  {top100Pool.map((p, idx) => (
                    <span
                      key={`modal-list-${p.id || idx}`}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-bold ${
                        currentMember?.id === p.id
                          ? 'border-[#DC2626]/70 bg-[#DC2626]/20 text-red-200'
                          : p.rank === 1
                          ? 'border-amber-400/50 bg-amber-500/15 text-amber-200'
                          : 'border-white/10 bg-zinc-950 text-zinc-200'
                      }`}
                    >
                      <span className="font-mono text-zinc-400">#{p.rank || idx + 1}</span>
                      <span className="truncate max-w-[90px]">
                        {String(p.nombre || 'Socio').split(' ')[0]}
                      </span>
                      <span className="font-mono text-amber-400">{p.streak}d</span>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {showNextPreview && nextRoulette && (
              <div className="rounded-2xl border border-white/[0.08] bg-zinc-950 px-3.5 py-2.5 flex items-center gap-2.5 text-white">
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
            )}
          </div>
        </div>
      </div>
    ) : null;

  return (
    <>
      {/* Tarjeta de Temporada en Salón de la Fama */}
      <CardContainer
        {...(canOpenRouletteModal ? { type: 'button', onClick: () => setIsModalOpen(true) } : {})}
        className={`w-full text-left group relative overflow-hidden rounded-3xl border border-amber-500/25 bg-gradient-to-br from-amber-500/10 to-[#0B0B0F] p-4 space-y-3 transition shadow-[inset_0_1px_0_rgba(251,191,36,0.22),0_12px_28px_rgba(0,0,0,0.4)] ${
          canOpenRouletteModal ? 'hover:border-amber-400/50 cursor-pointer active:scale-[0.99]' : ''
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-[0.14em] text-amber-300">
            <span className="h-1.5 w-1.5 rounded-full bg-[#EF4444] animate-pulse" />
            <span>{seasonHeaderLabel} · SORTEO EN VIVO</span>
          </div>
          <span className="tabular-nums text-[11px] font-mono font-bold text-zinc-300">
            {countdownCompactText}
          </span>
        </div>

        <div className="flex items-center gap-3.5">
          <div className="h-16 w-16 rounded-2xl p-0.5 border border-amber-400/40 bg-black/90 shrink-0 shadow-[0_0_20px_rgba(251,191,36,0.18)]">
            <img
              src={prizeImageSrc}
              alt={displayRoulette?.prize_name || seasonTitle}
              className="h-full w-full rounded-[14px] object-cover"
            />
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="text-[15px] font-black text-white leading-snug line-clamp-1">
              {displayRoulette?.prize_name || `Bote de Proteína ${resolvedGymBrand}`}
            </div>
            <div className="text-xs text-zinc-300 truncate font-medium">
              {currentMember
                ? isExcludedStaff
                  ? `Vista Staff / Admin · ${top100Pool.length}/100 clasificados`
                  : memberInTop100
                  ? `Tu boleto #${resolvedRank} · ${top100Pool.length}/100`
                  : `#${resolvedRank || '—'} · ${top100Pool.length}/100 clasificados`
                : `Top 100 · ${top100Pool.length}/100`}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between pt-2.5 border-t border-white/[0.08] text-xs font-bold text-amber-300 group-hover:text-amber-200 transition">
          <span className="inline-flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-amber-400" />
            <span>#1 Mes Gratis</span>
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

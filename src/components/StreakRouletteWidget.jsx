import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronRight,
  Clock,
  Crown,
  Flame,
  Gift,
  Lock,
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
  const canOpenRouletteModal = hasActiveRoulette || Boolean(lastFinishedRoulette?.id);

  const displayRoulette = activeRoulette || lastFinishedRoulette || {
    season_label: 'T01',
    prize_name: `Bote de Proteína ${resolvedGymBrand}`,
    prize_description: 'Sorteo 21 de diciembre entre clasificados Top 100 · #1 gana Mes Gratis',
    prize_image_url: '',
    min_streak_days: 1,
    scheduled_at: defaultDec21TargetIso,
    status: 'activa',
  };

  const seasonLabel = normalizeSeasonLabel(displayRoulette?.season_label, 1);
  const seasonTitle = formatSeasonPassTitle(seasonLabel);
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

  const resolvedRank = useMemo(() => {
    if (Number(currentMemberRank) > 0) return Number(currentMemberRank);
    if (!currentMember?.id) return 0;
    const idx = (Array.isArray(eligibleParticipants) ? eligibleParticipants : []).findIndex(
      (p) => String(p.id) === String(currentMember.id)
    );
    return idx >= 0 ? idx + 1 : 0;
  }, [currentMemberRank, currentMember?.id, eligibleParticipants]);

  const memberInTop100 =
    Boolean(currentMemberInTop100) || (resolvedRank >= 1 && resolvedRank <= 100);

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
  const liveTicketCount = Math.max(top100Pool.length, Number(liveCheckinsCount) || 0);

  return (
    <>
      {/* Tarjeta Horizontal Compacta de Pase de Temporada */}
      <CardContainer
        {...(canOpenRouletteModal ? { type: 'button', onClick: () => setIsModalOpen(true) } : {})}
        className={`w-full text-left group relative overflow-hidden rounded-2xl border border-amber-500/50 bg-gradient-to-r from-[#09090B] via-[#121216] to-[#1C0809] p-2.5 sm:p-3 shadow-lg transition ${
          canOpenRouletteModal ? 'hover:border-amber-400 cursor-pointer' : ''
        }`}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-amber-400 via-[#E10600] to-amber-500"
        />

        <div className="flex items-center gap-3 pl-1">
          {/* Izquierda: Mini-carta cuadrada con marco metálico dorado + etiqueta T01 + foto del premio */}
          <div className="relative h-16 w-16 sm:h-[72px] sm:w-[72px] rounded-xl border-2 border-amber-400/80 bg-black overflow-hidden shrink-0 shadow-[0_0_16px_rgba(251,191,36,0.22)]">
            <img
              src={prizeImageSrc}
              alt={displayRoulette?.prize_name || seasonTitle}
              className="h-full w-full object-cover"
            />
            <span className="absolute top-0 left-0 rounded-br-lg bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500 px-1.5 py-0.5 font-mono text-[9px] font-black text-zinc-950 shadow">
              {seasonLabel}
            </span>
          </div>

          {/* Derecha: Título + premio en línea propia + contador dedicado + pills con wrap */}
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] font-black tracking-wider uppercase text-transparent bg-clip-text bg-gradient-to-r from-amber-200 via-amber-400 to-white truncate">
                {seasonTitle}
              </div>
              {hasActiveRoulette && (
                <span className="inline-flex items-center gap-0.5 text-[10px] font-extrabold text-zinc-300 group-hover:text-amber-300 shrink-0">
                  <span>{isSpinningLive ? 'EN VIVO' : 'Ruleta'}</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </span>
              )}
            </div>

            <div className="text-xs sm:text-sm font-bold text-white leading-snug line-clamp-2">
              {displayRoulette?.prize_name || `Bote de Proteína ${resolvedGymBrand}`}
            </div>

            <div className="flex items-center gap-1.5 text-[11px] font-mono font-black text-amber-200/95 tabular-nums">
              <Clock className="h-3 w-3 text-[#E10600] shrink-0" />
              <span>
                {pad2(countdown.days)}D : {pad2(countdown.hours)}H : {pad2(countdown.minutes)}M : {pad2(countdown.seconds)}S
              </span>
            </div>

            {/* Pills compactas sin recorte: #1 + estado del socio + participantes */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/50 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-200 whitespace-nowrap">
                <Crown className="h-2.5 w-2.5 text-amber-400 shrink-0" />
                #1: MES GRATIS
              </span>

              {currentMember ? (
                memberInTop100 ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#DC2626]/55 bg-[#DC2626]/20 px-2.5 py-0.5 text-[10px] font-bold text-red-200 whitespace-nowrap">
                    <CheckCircle2 className="h-2.5 w-2.5 text-[#DC2626] shrink-0" />
                    TOP 100 · {currentMemberStreak}D
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/45 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-200 whitespace-nowrap">
                    #{resolvedRank || '—'} · FUERA TOP 100
                  </span>
                )
              ) : null}

              <span className="inline-flex items-center gap-1 rounded-full border border-white/12 bg-white/[0.04] px-2.5 py-0.5 text-[10px] font-semibold text-zinc-300 whitespace-nowrap">
                <Users className="h-2.5 w-2.5 text-amber-400 shrink-0" />
                {top100Pool.length} participantes · {liveTicketCount} {liveTicketCount === 1 ? 'check-in' : 'check-ins'}
              </span>
            </div>
          </div>
        </div>
      </CardContainer>

      {/* Modal Ruleta Horizontal Top 100 (solo si existe registro activo/finalizado en streak_roulettes) */}
      {canOpenRouletteModal && isModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={seasonTitle}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-3 sm:p-5"
          onClick={() => {
            if (!isSpinningLive) setIsModalOpen(false);
          }}
        >
          <style>{`
            @keyframes bh-confetti-fall {
              0% { transform: translateY(-16px) rotate(0deg); opacity: 1; }
              100% { transform: translateY(340px) rotate(520deg); opacity: 0; }
            }
          `}</style>
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-lg overflow-hidden rounded-3xl border border-amber-500/50 bg-gradient-to-b from-[#09090B] via-[#121216] to-[#1A0808] p-4 sm:p-5 text-white shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
          >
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

            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="relative h-14 w-14 rounded-2xl border-2 border-amber-400 bg-black overflow-hidden shrink-0">
                  <img
                    src={prizeImageSrc}
                    alt={displayRoulette?.prize_name || 'Premio'}
                    className="h-full w-full object-cover"
                  />
                  <span className="absolute top-0 left-0 rounded-br-lg bg-amber-400 px-1.5 py-0.5 font-mono text-[9px] font-black text-zinc-950">
                    {seasonLabel}
                  </span>
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] font-black uppercase tracking-widest text-amber-400">
                    {seasonTitle} · SORTEO TOP 100
                  </div>
                  <h3 className="text-base sm:text-lg font-black text-white truncate">
                    {displayRoulette?.prize_name || `Bote de Proteína ${resolvedGymBrand}`}
                  </h3>
                  {displayRoulette?.prize_description && (
                    <p className="text-[11px] text-zinc-400 truncate">
                      {displayRoulette.prize_description}
                    </p>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                aria-label="Cerrar ruleta"
                className="rounded-xl border border-zinc-700 bg-zinc-900 p-2 text-zinc-300 hover:bg-zinc-800 hover:text-white cursor-pointer shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {renderHorizontalRouletteTrack()}
          </div>
        </div>
      )}
    </>
  );
}

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Crown,
  Flame,
  Gift,
  Lock,
  Sparkles,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import {
  buildWheelSlices,
  formatCountdownParts,
  formatRouletteScheduleDate,
  resolveRouletteLandingAngle,
} from '../utils/streakRoulette';

const WHEEL_SLICE_COLORS = [
  '#E10600',
  '#18181B',
  '#B91C1C',
  '#27272A',
  '#D97706',
  '#141418',
];

const CONFETTI_PIECES = Array.from({ length: 28 }, (_, idx) => ({
  id: idx,
  left: `${(idx * 37) % 100}%`,
  delay: `${((idx * 13) % 9) * 0.08}s`,
  duration: `${1.8 + ((idx * 7) % 6) * 0.25}s`,
  color: idx % 3 === 0 ? '#FBBF24' : idx % 3 === 1 ? '#E10600' : '#FFFFFF',
  rotate: `${(idx * 53) % 360}deg`,
}));

function polarToCartesian(cx, cy, r, angleDeg) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeSectorPath(cx, cy, r, startAngle, endAngle) {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? '0' : '1';
  return [
    'M',
    cx,
    cy,
    'L',
    start.x,
    start.y,
    'A',
    r,
    r,
    0,
    largeArc,
    0,
    end.x,
    end.y,
    'Z',
  ].join(' ');
}

function pad2(n) {
  return String(Math.max(0, Number(n) || 0)).padStart(2, '0');
}

export default function StreakRouletteWidget({
  activeRoulette,
  nextRoulette,
  lastFinishedRoulette,
  eligibleParticipants = [],
  currentMember = null,
  currentMemberStreak = 0,
  onAutoTriggerSpin,
  onSpinAnimationComplete,
  compactForMonitor = false,
  showNextPreview = true,
}) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [wheelAngle, setWheelAngle] = useState(0);
  const [isSpinTransitioning, setIsSpinTransitioning] = useState(false);
  const [showWinnerReveal, setShowWinnerReveal] = useState(false);
  const [showConfetti, setShowConfetti] = useState(false);
  const [circuitBeat, setCircuitBeat] = useState(0);
  const [circuitOffsets, setCircuitOffsets] = useState([0, 1, 2]);
  const handledSpinKeyRef = useRef('');
  const autoTriggeredIdRef = useRef('');

  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const minStreakDays = Math.max(1, Number(activeRoulette?.min_streak_days) || 3);
  const countdown = useMemo(
    () => formatCountdownParts(activeRoulette?.scheduled_at, nowMs),
    [activeRoulette?.scheduled_at, nowMs]
  );

  // Participantes visibles (si ya está girando usa snapshot congelado del servidor para sincronía exacta)
  const wheelPool = useMemo(() => {
    if (
      activeRoulette?.status === 'girando' &&
      Array.isArray(activeRoulette.participants) &&
      activeRoulette.participants.length > 0
    ) {
      return activeRoulette.participants;
    }
    return eligibleParticipants;
  }, [activeRoulette?.status, activeRoulette?.participants, eligibleParticipants]);

  const wheelSlices = useMemo(
    () =>
      buildWheelSlices(
        wheelPool,
        activeRoulette?.winner_id || '',
        activeRoulette?.winner_name || ''
      ),
    [wheelPool, activeRoulette?.winner_id, activeRoulette?.winner_name]
  );

  // Auto-disparo al llegar a la hora exacta programada `scheduled_at`
  useEffect(() => {
    if (!activeRoulette?.id) return;
    if (activeRoulette.status !== 'activa' && activeRoulette.status !== 'programada') return;
    if (!countdown.expired || eligibleParticipants.length === 0) return;
    if (typeof onAutoTriggerSpin !== 'function') return;
    const lockKey = `${activeRoulette.id}:${activeRoulette.scheduled_at}`;
    if (autoTriggeredIdRef.current === lockKey) return;
    autoTriggeredIdRef.current = lockKey;
    onAutoTriggerSpin(activeRoulette, eligibleParticipants);
  }, [activeRoulette, countdown.expired, eligibleParticipants, onAutoTriggerSpin]);

  // Animación sincronizada cuando Supabase Realtime cambia status -> 'girando'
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

    setShowWinnerReveal(false);
    setShowConfetti(false);
    setIsSpinTransitioning(true);

    const targetDeg = resolveRouletteLandingAngle(
      wheelSlices,
      activeRoulette.winner_id || '',
      activeRoulette.winner_index || 0,
      wheelAngle
    );

    const rafId = requestAnimationFrame(() => {
      setWheelAngle(targetDeg);
    });

    const revealTimer = setTimeout(() => {
      setIsSpinTransitioning(false);
      setShowWinnerReveal(true);
      setShowConfetti(true);
    }, 5300);

    const finalizeTimer = setTimeout(() => {
      onSpinAnimationComplete?.(activeRoulette);
    }, 10500);

    const hideConfettiTimer = setTimeout(() => {
      setShowConfetti(false);
    }, 11500);

    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(revealTimer);
      clearTimeout(finalizeTimer);
      clearTimeout(hideConfettiTimer);
    };
  }, [activeRoulette, wheelSlices, onSpinAnimationComplete]);

  const memberQualifies = Boolean(currentMember) && currentMemberStreak >= minStreakDays;
  const daysMissing = Math.max(0, minStreakDays - currentMemberStreak);

  if (!activeRoulette && !nextRoulette && !lastFinishedRoulette) {
    return (
      <section className="rounded-3xl border border-zinc-800 bg-gradient-to-br from-[#09090B] via-[#121215] to-[#1A0909] p-4 sm:p-5 text-white shadow-xl">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="h-9 w-9 rounded-xl bg-[#E10600]/20 border border-[#E10600]/50 flex items-center justify-center shrink-0">
              <Gift className="h-5 w-5 text-[#E10600]" />
            </span>
            <div>
              <div className="text-[10px] font-black uppercase tracking-widest text-amber-400">
                BLACK HORSE · RULETA DE RACHA
              </div>
              <h3 className="text-sm font-black text-white">Próximamente nuevo sorteo de racha</h3>
            </div>
          </div>
          <span className="rounded-full border border-zinc-700 bg-zinc-900 px-3 py-1 text-[10px] font-bold text-zinc-400">
            En preparación
          </span>
        </div>
        <p className="text-xs text-zinc-400 mt-2.5">
          Mantén activa tu racha registrando tu asistencia diaria con huella para entrar automáticamente al siguiente premio.
        </p>
      </section>
    );
  }

  const displayRoulette = activeRoulette || lastFinishedRoulette;
  const sliceCount = Math.max(1, wheelSlices.length);
  const sliceAngle = 360 / sliceCount;
  const isSpinningLive = activeRoulette?.status === 'girando';
  const showResultBanner =
    (showWinnerReveal && activeRoulette?.winner_name) ||
    (!activeRoulette && lastFinishedRoulette?.winner_name);
  const winnerDisplayName =
    activeRoulette?.winner_name || lastFinishedRoulette?.winner_name || '';
  const winnerDisplayFolio =
    activeRoulette?.winner_folio || lastFinishedRoulette?.winner_folio || '';
  const winnerDisplayPrize =
    activeRoulette?.prize_name || lastFinishedRoulette?.prize_name || '';
  const displayPrizeImage =
    String(displayRoulette?.prize_image_url || '').trim();
  const winnerDisplayImage = String(
    activeRoulette?.prize_image_url || lastFinishedRoulette?.prize_image_url || ''
  ).trim();

  // Circuito dinámico continuo "ta-ta-ta": rota 3 participantes aleatorios calificados
  useEffect(() => {
    if (isSpinningLive || showResultBanner || wheelPool.length === 0) return undefined;
    let tick = 0;
    const intervalId = setInterval(() => {
      tick += 1;
      const step = tick % 3;
      setCircuitBeat(step);
      if (step === 0) {
        const total = wheelPool.length;
        if (total <= 3) {
          setCircuitOffsets(
            Array.from({ length: total }, (_, idx) => (idx + Math.floor(tick / 3)) % total)
          );
        } else {
          const picked = new Set();
          while (picked.size < 3) {
            picked.add(Math.floor(Math.random() * total));
          }
          setCircuitOffsets(Array.from(picked));
        }
      }
    }, 440);
    return () => clearInterval(intervalId);
  }, [isSpinningLive, showResultBanner, wheelPool.length]);

  const circuitRunners = useMemo(() => {
    if (wheelPool.length === 0) return [];
    const seen = new Set();
    const list = [];
    for (const rawIdx of circuitOffsets) {
      const idx = Math.abs(Number(rawIdx) || 0) % wheelPool.length;
      const candidate = wheelPool[idx];
      if (candidate && !seen.has(candidate.id)) {
        seen.add(candidate.id);
        list.push(candidate);
      }
    }
    for (const p of wheelPool) {
      if (list.length >= 3) break;
      if (!seen.has(p.id)) {
        seen.add(p.id);
        list.push(p);
      }
    }
    return list.slice(0, 3);
  }, [wheelPool, circuitOffsets]);

  return (
    <div className="space-y-3">
      <style>{`
        @keyframes bh-confetti-fall {
          0% { transform: translateY(-16px) rotate(0deg); opacity: 1; }
          100% { transform: translateY(340px) rotate(520deg); opacity: 0; }
        }
      `}</style>

      {/* Tarjeta Principal Ruleta de Racha BLACK HORSE */}
      <section className="relative overflow-hidden rounded-3xl border border-amber-500/40 bg-gradient-to-br from-[#09090B] via-[#121215] to-[#1D0707] p-4 sm:p-5 text-white shadow-2xl">
        {/* Confeti Celebración en Vivo */}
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

        {/* Encabezado Premio + Foto Real + Badge En Vivo */}
        <div className="relative z-10 flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <div className="h-16 w-16 sm:h-20 sm:w-20 rounded-2xl border border-amber-400/50 bg-[#09090B] overflow-hidden flex items-center justify-center shrink-0 shadow-lg">
              {displayPrizeImage ? (
                <img
                  src={displayPrizeImage}
                  alt={displayRoulette?.prize_name || 'Premio Black Horse'}
                  className="h-full w-full object-cover"
                />
              ) : (
                <Gift className="h-8 w-8 text-[#E10600]" />
              )}
            </div>

            <div className="min-w-0 space-y-1">
              <div className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-amber-400">
                <Crown className="h-3.5 w-3.5 text-amber-400" />
                CIRCUITO Y RULETA EN VIVO
              </div>
              <h3 className="text-base sm:text-xl font-black text-white leading-tight flex items-center gap-2 flex-wrap">
                <span>Premio: {displayRoulette?.prize_name || 'Premio Black Horse'}</span>
              </h3>
              {displayRoulette?.prize_description && (
                <p className="text-xs text-zinc-300 line-clamp-2">{displayRoulette.prize_description}</p>
              )}
            </div>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-black uppercase tracking-wide border shrink-0 ${
              isSpinningLive
                ? 'border-[#E10600] bg-[#E10600] text-white animate-pulse'
                : 'border-amber-500/50 bg-amber-500/15 text-amber-300'
            }`}
          >
            <Flame className="h-3.5 w-3.5" />
            {isSpinningLive ? 'GIRANDO EN VIVO' : `Mín. ${minStreakDays}d racha`}
          </span>
        </div>

        {/* Estado de Participación del Socio (/mi-gym) */}
        {currentMember && !compactForMonitor && (
          <div
            className={`relative z-10 mt-3 rounded-2xl border px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-bold ${
              memberQualifies
                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {memberQualifies ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
              ) : (
                <Flame className="h-4 w-4 text-amber-400 shrink-0" />
              )}
              <span className="leading-snug">
                {memberQualifies
                  ? `¡Estás dentro del giro! (Racha: ${currentMemberStreak} días)`
                  : `Te faltan ${daysMissing} ${daysMissing === 1 ? 'día' : 'días'} de racha con huella para entrar a esta ruleta (Tienes ${currentMemberStreak}/${minStreakDays}d)`}
              </span>
            </div>
          </div>
        )}

        {/* Cuerpo: Ruleta SVG + Cuenta Regresiva & Participantes */}
        <div className="relative z-10 mt-4 grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
          {/* Ruleta SVG Animada */}
          <div className="relative flex flex-col items-center justify-center py-2">
            {/* Puntero Dorado Superior */}
            <div
              aria-hidden="true"
              className="z-20 -mb-3 flex flex-col items-center"
            >
              <div
                style={{
                  width: 0,
                  height: 0,
                  borderLeft: '11px solid transparent',
                  borderRight: '11px solid transparent',
                  borderTop: '20px solid #FBBF24',
                  filter: 'drop-shadow(0 2px 6px rgba(0,0,0,0.8))',
                }}
              />
            </div>

            <div className="relative w-56 h-56 sm:w-64 sm:h-64 rounded-full p-1.5 bg-gradient-to-tr from-amber-500 via-[#E10600] to-amber-400 shadow-[0_0_35px_rgba(225,6,0,0.35)]">
              <div
                style={{
                  transform: `rotate(${wheelAngle}deg)`,
                  transition: isSpinTransitioning
                    ? 'transform 5.2s cubic-bezier(0.12, 0.85, 0.18, 1)'
                    : 'transform 0.4s ease-out',
                }}
                className="w-full h-full rounded-full bg-[#09090B] overflow-hidden"
              >
                <svg viewBox="0 0 240 240" className="w-full h-full">
                  {wheelSlices.length === 0 ? (
                    <>
                      <circle cx="120" cy="120" r="116" fill="#18181B" stroke="#F59E0B" strokeWidth="2" />
                      <text
                        x="120"
                        y="116"
                        textAnchor="middle"
                        fill="#FBBF24"
                        fontSize="11"
                        fontWeight="800"
                      >
                        SIN PARTICIPANTES
                      </text>
                      <text
                        x="120"
                        y="132"
                        textAnchor="middle"
                        fill="#A1A1AA"
                        fontSize="9"
                        fontWeight="600"
                      >
                        Racha mín. {minStreakDays} días
                      </text>
                    </>
                  ) : wheelSlices.length === 1 ? (
                    <>
                      <circle cx="120" cy="120" r="116" fill="#E10600" stroke="#FBBF24" strokeWidth="2" />
                      <text
                        x="120"
                        y="72"
                        textAnchor="middle"
                        fill="#FFFFFF"
                        fontSize="11"
                        fontWeight="900"
                      >
                        {String(wheelSlices[0].nombre || 'Socio').slice(0, 16)}
                      </text>
                    </>
                  ) : (
                    wheelSlices.map((p, idx) => {
                      const startAngle = idx * sliceAngle;
                      const endAngle = startAngle + sliceAngle;
                      const midAngle = startAngle + sliceAngle / 2;
                      const fillColor = WHEEL_SLICE_COLORS[idx % WHEEL_SLICE_COLORS.length];
                      const shortName = String(p?.nombre || 'Socio').split(' ')[0].slice(0, 10);
                      const folioTag = p?.folio ? `${p.folio}` : '';
                      const labelText =
                        sliceCount <= 12
                          ? `${shortName}${folioTag ? ` · ${folioTag.slice(-4)}` : ''}`
                          : shortName;
                      return (
                        <g key={`${p.id || idx}-${idx}`}>
                          <path
                            d={describeSectorPath(120, 120, 117, startAngle, endAngle)}
                            fill={fillColor}
                            stroke="#F59E0B"
                            strokeWidth="1.1"
                          />
                          <text
                            x="120"
                            y="34"
                            fill="#FFFFFF"
                            fontSize={sliceCount > 14 ? '6.5' : '8'}
                            fontWeight="800"
                            textAnchor="middle"
                            transform={`rotate(${midAngle} 120 120)`}
                          >
                            {labelText}
                          </text>
                        </g>
                      );
                    })
                  )}
                </svg>
              </div>

              {/* Emblema Central BLACK HORSE */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-12 w-12 rounded-full bg-[#09090B] border-2 border-amber-400 shadow-lg flex flex-col items-center justify-center">
                  <span className="text-[10px] font-black tracking-wider text-white leading-none">
                    B<span className="text-[#E10600]">|</span>H
                  </span>
                  <span className="text-[7px] font-extrabold text-amber-400 tracking-widest mt-0.5">
                    LIVE
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Columna Derecha: Cuenta regresiva + Circuito en Vivo (3 corredores) + Elegibles */}
          <div className="space-y-3 min-w-0">
            {showResultBanner ? (
              <div className="rounded-2xl border-2 border-amber-400 bg-gradient-to-br from-amber-500/20 via-[#E10600]/20 to-zinc-900 p-4 shadow-lg">
                <div className="flex flex-col sm:flex-row items-center gap-3.5 text-center sm:text-left">
                  <div className="h-20 w-20 rounded-2xl border-2 border-amber-300 bg-[#09090B] overflow-hidden flex items-center justify-center shrink-0 shadow-md">
                    {winnerDisplayImage ? (
                      <img
                        src={winnerDisplayImage}
                        alt={winnerDisplayPrize || 'Premio ganador'}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Trophy className="h-9 w-9 text-amber-400" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-widest text-amber-300">
                      <Trophy className="h-4 w-4 text-amber-400" />
                      ¡TENEMOS GANADOR!
                    </div>
                    <div className="text-lg sm:text-2xl font-black text-white truncate">
                      {winnerDisplayName}
                    </div>
                    <div className="text-xs font-mono font-bold text-amber-200">
                      {winnerDisplayFolio ? `Folio ${winnerDisplayFolio} · ` : ''}
                      Premio ganado: {winnerDisplayPrize}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/90 p-3.5 space-y-2">
                <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-zinc-400">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-[#E10600]" />
                    {isSpinningLive ? 'Última vuelta · Elegiendo ganador...' : 'Cuenta regresiva del giro'}
                  </span>
                  <span className="font-mono text-zinc-300">
                    {formatRouletteScheduleDate(activeRoulette?.scheduled_at)}
                  </span>
                </div>

                <div className="grid grid-cols-4 gap-1.5 text-center">
                  {[
                    { label: 'Días', val: pad2(countdown.days) },
                    { label: 'Horas', val: pad2(countdown.hours) },
                    { label: 'Min', val: pad2(countdown.minutes) },
                    { label: 'Seg', val: pad2(countdown.seconds) },
                  ].map((unit) => (
                    <div
                      key={unit.label}
                      className="rounded-xl border border-zinc-800 bg-[#09090B] py-2 px-1"
                    >
                      <div className="font-mono text-lg sm:text-xl font-black text-white tabular-nums leading-none">
                        {unit.val}
                      </div>
                      <div className="text-[9px] font-bold uppercase tracking-wider text-zinc-400 mt-1">
                        {unit.label}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Circuito Dinámico en Vivo (3 Participantes aleatorios avanzando ta-ta-ta) */}
            {!isSpinningLive && !showResultBanner && circuitRunners.length > 0 && (
              <div className="rounded-2xl border border-zinc-800 bg-[#09090B]/90 p-3 space-y-2">
                <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-zinc-400">
                  <span className="inline-flex items-center gap-1 text-amber-400">
                    <Zap className="h-3.5 w-3.5 text-[#E10600]" />
                    Circuito en vivo · Participantes en pista
                  </span>
                  <span className="font-mono text-[9px] text-zinc-400">
                    EN MOVIMIENTO
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {circuitRunners.map((runner, idx) => {
                    const isHighlighted = idx === circuitBeat % circuitRunners.length;
                    return (
                      <div
                        key={`circuit-${runner.id}-${idx}`}
                        className={`rounded-xl border px-2 py-2 transition-all duration-300 flex flex-col items-center text-center ${
                          isHighlighted
                            ? 'border-[#E10600] bg-gradient-to-b from-[#E10600]/25 to-zinc-900 scale-[1.03] shadow-[0_0_16px_rgba(225,6,0,0.3)]'
                            : 'border-zinc-800 bg-zinc-900/70 opacity-75'
                        }`}
                      >
                        <div className="flex items-center gap-1 text-[9px] font-black uppercase tracking-wider mb-0.5">
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              isHighlighted ? 'bg-amber-400 animate-ping' : 'bg-zinc-600'
                            }`}
                          />
                          <span className={isHighlighted ? 'text-amber-300' : 'text-zinc-500'}>
                            Pista {idx + 1}
                          </span>
                        </div>
                        <div className="text-[11px] font-black text-white truncate w-full">
                          {String(runner.nombre || 'Socio').split(' ')[0]}
                        </div>
                        <div className="text-[10px] font-mono font-bold text-amber-400">
                          {runner.streak}d racha
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Participantes Elegibles */}
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/75 p-3 space-y-2">
              <div className="flex items-center justify-between text-[11px] font-extrabold text-zinc-200">
                <span className="inline-flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5 text-amber-400" />
                  Participantes en ruleta
                </span>
                <span className="rounded-full bg-[#E10600]/20 border border-[#E10600]/40 px-2 py-0.5 font-mono text-[10px] text-white">
                  {wheelPool.length} calificados
                </span>
              </div>

              {wheelPool.length === 0 ? (
                <p className="text-[11px] text-zinc-400">
                  Aún no hay socios con {minStreakDays}+ días de racha activa. ¡Registra tu entrada con huella hoy!
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pr-0.5">
                  {wheelPool.slice(0, 16).map((p) => (
                    <span
                      key={`chip-${p.id}`}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-bold ${
                        currentMember?.id === p.id
                          ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-200'
                          : 'border-zinc-700 bg-zinc-950 text-zinc-200'
                      }`}
                    >
                      <span className="truncate max-w-[100px]">{p.nombre}</span>
                      <span className="font-mono text-amber-400">{p.streak}d</span>
                    </span>
                  ))}
                  {wheelPool.length > 16 && (
                    <span className="inline-flex items-center rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[10px] font-bold text-zinc-400">
                      +{wheelPool.length - 16} más
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Vista Previa Bloqueada de la Siguiente Ruleta en Cola */}
      {showNextPreview && nextRoulette && (
        <section className="rounded-2xl border border-zinc-800 bg-zinc-950/90 px-4 py-3 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="relative h-12 w-12 rounded-xl bg-amber-500/15 border border-amber-500/40 overflow-hidden flex items-center justify-center shrink-0">
              {nextRoulette.prize_image_url ? (
                <>
                  <img
                    src={nextRoulette.prize_image_url}
                    alt={nextRoulette.prize_name || 'Siguiente premio'}
                    className="h-full w-full object-cover opacity-80"
                  />
                  <span className="absolute bottom-0.5 right-0.5 rounded-md bg-black/80 p-0.5">
                    <Lock className="h-3 w-3 text-amber-400" />
                  </span>
                </>
              ) : (
                <Lock className="h-4 w-4 text-amber-400" />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-black uppercase tracking-wider text-amber-400 inline-flex items-center gap-1">
                <Sparkles className="h-3 w-3" /> Siguiente Premio en Cola
              </div>
              <div className="text-xs sm:text-sm font-bold text-zinc-100 truncate">
                {nextRoulette.prize_name} · Gira el{' '}
                {formatRouletteScheduleDate(nextRoulette.scheduled_at)}
              </div>
            </div>
          </div>
          <span className="shrink-0 rounded-full border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[10px] font-bold text-zinc-300">
            Mín. {nextRoulette.min_streak_days || 3}d
          </span>
        </section>
      )}
    </div>
  );
}

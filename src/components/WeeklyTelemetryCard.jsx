import React, { useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion, useInView, useReducedMotion } from 'framer-motion';
import { Check } from 'lucide-react';

const FULL_DAY_NAMES = {
  lun: 'Lunes',
  mar: 'Martes',
  mie: 'Miércoles',
  jue: 'Jueves',
  vie: 'Viernes',
  sab: 'Sábado',
  dom: 'Domingo',
};

function getDayStatusSummary(bar) {
  if (!bar) return '';
  const dayName = FULL_DAY_NAMES[bar.wdKey] || bar.letter || 'Día';
  let statusText = 'Pendiente';
  if (bar.kind === 'completed') {
    statusText = 'Entreno completo';
  } else if (bar.kind === 'quick') {
    statusText = 'Día marcado';
  } else if (bar.kind === 'checkin') {
    statusText = 'Asistencia registrada';
  } else if (bar.kind === 'protected') {
    statusText = bar.isScheduleClosed ? 'Gimnasio cerrado' : 'Descanso';
  } else if (bar.isFuture) {
    statusText = 'Próximo';
  }

  return bar.isToday ? `${dayName} · Hoy · ${statusText}` : `${dayName} · ${statusText}`;
}

function getDayToneDotClass(bar) {
  if (!bar) return 'bg-zinc-400';
  if (bar.kind === 'completed') return 'bg-[#EF4444] shadow-[0_0_8px_rgba(239,68,68,0.85)]';
  if (bar.kind === 'quick') return 'bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.85)]';
  if (bar.isToday) return 'bg-white shadow-[0_0_8px_rgba(255,255,255,0.85)]';
  if (bar.kind === 'checkin') return 'bg-zinc-300';
  return 'bg-zinc-500';
}

export default function WeeklyTelemetryCard({
  weeklySmartBars,
  splinePoints,
  splineStrokePath,
  splineAreaPath,
}) {
  const containerRef = useRef(null);
  const isInView = useInView(containerRef, { once: true, amount: 0.15 });
  const shouldReduceMotion = useReducedMotion();
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');

  const [selectedDayIso, setSelectedDayIso] = useState(null);

  const areaGradId = `bhWeekArea-${uid}`;
  const strokeGradId = `bhWeekStroke-${uid}`;
  const strokeGlowId = `bhWeekGlow-${uid}`;
  const pulseGradId = `bhWeekPulse-${uid}`;

  const days = Array.isArray(weeklySmartBars?.days) ? weeklySmartBars.days : [];
  const completedDaysCount = Number(weeklySmartBars?.completedDaysCount) || 0;
  const activeScheduleDays = Math.max(1, Number(weeklySmartBars?.activeScheduleDays) || 6);
  const progressRatio = Math.min(1, Math.max(0, completedDaysCount / activeScheduleDays));

  const todayPoint = splinePoints.find((pt) => pt?.bar?.isToday);
  const todayXPct = todayPoint ? todayPoint.xPct : 50;

  const selectedBar = selectedDayIso
    ? days.find((d) => d.iso === selectedDayIso) || null
    : null;

  useEffect(() => {
    if (!selectedDayIso) return undefined;
    const timer = window.setTimeout(() => {
      setSelectedDayIso(null);
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [selectedDayIso]);

  const handleToggleDay = (iso) => {
    setSelectedDayIso((prev) => (prev === iso ? null : iso));
  };

  const reveal = shouldReduceMotion || isInView;

  return (
    <motion.section
      ref={containerRef}
      initial={shouldReduceMotion ? false : { opacity: 0, y: 18, scale: 0.985 }}
      animate={reveal ? { opacity: 1, y: 0, scale: 1 } : { opacity: 0, y: 18, scale: 0.985 }}
      transition={{ type: 'spring', stiffness: 320, damping: 28 }}
      className="relative overflow-hidden rounded-[24px] border border-white/[0.09] bg-[#07080B]/95 px-4 py-4 space-y-3 shadow-[0_22px_48px_-16px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(255,255,255,0.06)]"
    >
      {/* Borde especular superior fino de 1px */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-4 right-4 h-[1px] z-20"
        style={{
          background:
            'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.26) 50%, transparent 100%)',
        }}
      />

      {/* Resplandor ambiental carmesí muy suave detrás del día actual */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-6 h-44 w-44 -translate-x-1/2 rounded-full blur-2xl opacity-55"
        style={{
          left: `${todayXPct}%`,
          background:
            'radial-gradient(circle, rgba(var(--bh-accent-rgb, 220,38,38), 0.24) 0%, rgba(var(--bh-accent-rgb, 220,38,38), 0.06) 48%, transparent 74%)',
        }}
      />

      {/* Cabecera Obsidian HUD */}
      <div className="relative z-10 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-sm font-black tracking-tight text-white">Tu semana</div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] font-semibold text-white/55">
            <span className="inline-flex items-center gap-1.5">
              <span
                style={{
                  backgroundColor: 'var(--bh-accent-bright, #ef4444)',
                  boxShadow: '0 0 8px rgba(var(--bh-accent-rgb, 239,68,68), 0.78)',
                }}
                className="h-1.5 w-1.5 rounded-full shrink-0"
              />
              <span>Entreno completo</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                style={{ boxShadow: '0 0 8px rgba(16, 185, 129, 0.78)' }}
                className="h-1.5 w-1.5 rounded-full bg-emerald-400 shrink-0"
              />
              <span>Día marcado</span>
            </span>
          </div>
        </div>

        {/* Píldora de progreso con relleno integrado y resorte al cambiar */}
        <div className="relative overflow-hidden rounded-full border border-white/[0.12] bg-[#0E1016] px-3 py-1 shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
          <motion.div
            aria-hidden="true"
            initial={false}
            animate={{ width: `${Math.round(progressRatio * 100)}%` }}
            transition={
              shouldReduceMotion
                ? { duration: 0 }
                : { type: 'spring', stiffness: 260, damping: 28 }
            }
            className="pointer-events-none absolute inset-y-0 left-0 rounded-full"
            style={{
              background:
                'linear-gradient(90deg, rgba(var(--bh-accent-rgb, 220,38,38), 0.36), rgba(var(--bh-accent-rgb, 239,68,68), 0.16))',
            }}
          />
          <motion.span
            key={`${completedDaysCount}/${activeScheduleDays}`}
            initial={shouldReduceMotion ? false : { scale: 0.82, opacity: 0.65 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 460, damping: 22 }}
            className="relative z-10 block font-mono text-xs font-extrabold text-white bh-tabular"
          >
            {completedDaysCount} / {activeScheduleDays}
          </motion.span>
        </div>
      </div>

      {/* Área interactiva de gráfica + columnas + micro-cápsula */}
      <div className="relative z-10">
        {/* Micro-cápsula flotante con el resumen del día tocado */}
        <AnimatePresence>
          {selectedBar && (
            <motion.div
              key={`pill-${selectedBar.iso}`}
              initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 440, damping: 30 }}
              className="pointer-events-none absolute -top-2 left-1/2 -translate-x-1/2 z-30 max-w-[95%]"
            >
              <div className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#12141B]/95 px-2.5 py-1 text-[10px] font-bold text-white shadow-[0_8px_20px_rgba(0,0,0,0.75)] backdrop-blur-md whitespace-nowrap">
                <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${getDayToneDotClass(selectedBar)}`} />
                <span>{getDayStatusSummary(selectedBar)}</span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Capa combinada de columnas de fondo + curvas + nodos */}
        <div className="relative">
          {/* Columnas de los 7 días (fondo con stagger 35ms + haz y filamento en Today) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 bottom-0 grid grid-cols-7 gap-1.5"
          >
            {splinePoints.map(({ bar }, barIdx) => {
              const isSelected = selectedDayIso === bar.iso;
              return (
                <motion.div
                  key={`col-${bar.iso}`}
                  initial={shouldReduceMotion ? false : { scaleY: 0, opacity: 0 }}
                  animate={reveal ? { scaleY: 1, opacity: 1 } : { scaleY: 0, opacity: 0 }}
                  transition={
                    shouldReduceMotion
                      ? { duration: 0 }
                      : {
                          type: 'spring',
                          stiffness: 340,
                          damping: 28,
                          delay: barIdx * 0.035,
                        }
                  }
                  className={`relative h-full rounded-xl origin-bottom overflow-hidden transition-colors ${
                    isSelected ? 'ring-1 ring-white/25' : ''
                  }`}
                  style={{
                    background: bar.isToday
                      ? 'linear-gradient(to bottom, rgba(var(--bh-accent-rgb, 239,68,68), 0.22), rgba(var(--bh-accent-rgb, 239,68,68), 0.05) 68%, transparent)'
                      : bar.kind === 'completed'
                      ? 'linear-gradient(to bottom, rgba(var(--bh-accent-rgb, 239,68,68), 0.11), transparent 85%)'
                      : bar.kind === 'quick'
                      ? 'linear-gradient(to bottom, rgba(16, 185, 129, 0.12), transparent 85%)'
                      : isSelected
                      ? 'linear-gradient(to bottom, rgba(255,255,255,0.08), rgba(255,255,255,0.02))'
                      : 'linear-gradient(to bottom, rgba(255, 255, 255, 0.03), transparent 85%)',
                  }}
                >
                  {bar.isToday && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute top-0 inset-x-1.5 h-[2px] rounded-full"
                      style={{
                        background:
                          'linear-gradient(90deg, transparent 0%, var(--bh-accent-bright, #ef4444) 38%, #ffffff 50%, var(--bh-accent-bright, #ef4444) 62%, transparent 100%)',
                        boxShadow: '0 0 10px rgba(var(--bh-accent-rgb, 239,68,68), 0.85)',
                      }}
                    />
                  )}
                </motion.div>
              );
            })}
          </div>

          {/* Curva spline SVG animada (trazado izquierdo -> derecho + pulso de energía) */}
          <div className="relative h-[90px] w-full pointer-events-none">
            <svg
              viewBox="0 0 350 88"
              preserveAspectRatio="none"
              aria-hidden="true"
              className="w-full h-full overflow-visible"
            >
              <defs>
                <linearGradient id={areaGradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--bh-accent-bright, #ef4444)" stopOpacity="0.32" />
                  <stop offset="68%" stopColor="var(--bh-accent, #dc2626)" stopOpacity="0.08" />
                  <stop offset="100%" stopColor="var(--bh-accent, #dc2626)" stopOpacity="0" />
                </linearGradient>

                <linearGradient id={strokeGradId} x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="var(--bh-accent, #dc2626)" stopOpacity="0.88" />
                  <stop offset="50%" stopColor="var(--bh-accent-bright, #ef4444)" stopOpacity="1" />
                  <stop offset="100%" stopColor="var(--bh-accent, #dc2626)" stopOpacity="0.92" />
                </linearGradient>

                <linearGradient id={pulseGradId} x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="var(--bh-accent-bright, #ef4444)" stopOpacity="0.65" />
                  <stop offset="50%" stopColor="#ffffff" stopOpacity="1" />
                  <stop offset="100%" stopColor="var(--bh-accent-bright, #ef4444)" stopOpacity="0.65" />
                </linearGradient>

                <filter id={strokeGlowId} x="-15%" y="-40%" width="130%" height="180%">
                  <feDropShadow
                    dx="0"
                    dy="0"
                    stdDeviation="3"
                    floodColor="var(--bh-accent-bright, #ef4444)"
                    floodOpacity="0.72"
                  />
                </filter>
              </defs>

              {splineAreaPath && (
                <motion.path
                  d={splineAreaPath}
                  fill={`url(#${areaGradId})`}
                  initial={shouldReduceMotion ? false : { opacity: 0 }}
                  animate={reveal ? { opacity: 1 } : { opacity: 0 }}
                  transition={{
                    duration: shouldReduceMotion ? 0 : 0.72,
                    delay: shouldReduceMotion ? 0 : 0.14,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                />
              )}

              {splineStrokePath && (
                <motion.path
                  d={splineStrokePath}
                  fill="none"
                  stroke={`url(#${strokeGradId})`}
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  filter={`url(#${strokeGlowId})`}
                  initial={shouldReduceMotion ? false : { pathLength: 0, opacity: 0.25 }}
                  animate={reveal ? { pathLength: 1, opacity: 1 } : { pathLength: 0, opacity: 0.25 }}
                  transition={{
                    pathLength: {
                      duration: shouldReduceMotion ? 0 : 0.85,
                      delay: shouldReduceMotion ? 0 : 0.08,
                      ease: [0.22, 1, 0.36, 1],
                    },
                    opacity: { duration: shouldReduceMotion ? 0 : 0.25 },
                  }}
                />
              )}

              {splineStrokePath && !shouldReduceMotion && reveal && (
                <path
                  d={splineStrokePath}
                  pathLength={1}
                  fill="none"
                  stroke={`url(#${pulseGradId})`}
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  strokeDasharray="0.14 1.06"
                  className="bh-telemetry-pulse"
                />
              )}
            </svg>

            {/* Nodos con jerarquía clara */}
            {splinePoints.map(({ bar, xPct, yPct }) => (
              <div
                key={`node-${bar.iso}`}
                style={{ left: `${xPct}%`, top: `${yPct}%` }}
                className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 flex items-center justify-center"
              >
                {bar.kind === 'completed' ? (
                  <div className="relative flex items-center justify-center">
                    {bar.isToday && !shouldReduceMotion && (
                      <motion.span
                        aria-hidden="true"
                        animate={{ scale: [1, 1.8], opacity: [0.55, 0] }}
                        transition={{ duration: 2.2, repeat: Infinity, ease: 'easeOut' }}
                        style={{ borderColor: 'var(--bh-accent-bright, #ef4444)' }}
                        className="absolute h-6 w-6 rounded-full border"
                      />
                    )}
                    <span
                      style={{
                        backgroundColor: 'var(--bh-accent-bright, #ef4444)',
                        boxShadow:
                          '0 0 14px rgba(var(--bh-accent-rgb, 239,68,68), 0.85), 0 0 24px rgba(var(--bh-accent-rgb, 239,68,68), 0.36)',
                      }}
                      className="relative h-6 w-6 rounded-full border border-white/40 flex items-center justify-center text-white"
                    >
                      <Check className="h-3.5 w-3.5 stroke-[3]" />
                    </span>
                  </div>
                ) : bar.kind === 'quick' ? (
                  <div className="relative flex items-center justify-center">
                    {bar.isToday && !shouldReduceMotion && (
                      <motion.span
                        aria-hidden="true"
                        animate={{ scale: [1, 1.8], opacity: [0.5, 0] }}
                        transition={{ duration: 2.2, repeat: Infinity, ease: 'easeOut' }}
                        className="absolute h-6 w-6 rounded-full border border-emerald-400"
                      />
                    )}
                    <span
                      style={{
                        boxShadow:
                          '0 0 14px rgba(16, 185, 129, 0.85), 0 0 24px rgba(16, 185, 129, 0.34)',
                      }}
                      className="relative h-6 w-6 rounded-full bg-emerald-500 border border-emerald-100/50 flex items-center justify-center text-white"
                    >
                      <Check className="h-3.5 w-3.5 stroke-[3]" />
                    </span>
                  </div>
                ) : bar.isToday ? (
                  <div className="relative flex items-center justify-center">
                    {!shouldReduceMotion && (
                      <>
                        <motion.span
                          aria-hidden="true"
                          animate={{ scale: [0.85, 2.35], opacity: [0.65, 0] }}
                          transition={{ duration: 2.2, repeat: Infinity, ease: 'easeOut' }}
                          style={{ borderColor: 'rgba(var(--bh-accent-rgb, 239,68,68), 0.72)' }}
                          className="absolute h-5 w-5 rounded-full border"
                        />
                        <motion.span
                          aria-hidden="true"
                          animate={{ scale: [0.85, 2.35], opacity: [0.55, 0] }}
                          transition={{
                            duration: 2.2,
                            delay: 1.1,
                            repeat: Infinity,
                            ease: 'easeOut',
                          }}
                          style={{ borderColor: 'rgba(var(--bh-accent-rgb, 239,68,68), 0.55)' }}
                          className="absolute h-5 w-5 rounded-full border"
                        />
                      </>
                    )}
                    <span
                      style={{ backgroundColor: 'rgba(var(--bh-accent-rgb, 239,68,68), 0.28)' }}
                      className="relative h-6 w-6 rounded-full flex items-center justify-center"
                    >
                      <span
                        style={{
                          borderColor: 'var(--bh-accent-bright, #ef4444)',
                          boxShadow:
                            '0 0 12px rgba(255,255,255,0.92), 0 0 18px var(--bh-accent-bright, #ef4444)',
                        }}
                        className="h-3.5 w-3.5 rounded-full bg-white border-2"
                      />
                    </span>
                  </div>
                ) : bar.kind === 'checkin' ? (
                  <span className="h-2.5 w-2.5 rounded-full bg-[#090A0E] border-2 border-zinc-300/85" />
                ) : bar.kind === 'protected' ? (
                  <span className="h-3.5 w-3.5 rounded-full bg-[#090A0E] border border-white/20 flex items-center justify-center text-[7px] font-bold text-white/50">
                    ✓
                  </span>
                ) : (
                  <span className="h-2 w-2 rounded-full bg-white/15 border border-white/10" />
                )}
              </div>
            ))}
          </div>

          {/* Botones invisibles sobre cada columna para toque cómodo en toda el área + fila inferior */}
          <div className="grid grid-cols-7 gap-1.5 pt-1.5">
            {days.map((bar, barIdx) => {
              const isSelected = selectedDayIso === bar.iso;
              return (
                <motion.button
                  key={`btn-${bar.iso}`}
                  type="button"
                  aria-label={getDayStatusSummary(bar)}
                  aria-pressed={isSelected}
                  initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
                  animate={reveal ? { opacity: 1, y: 0 } : { opacity: 0, y: 6 }}
                  transition={
                    shouldReduceMotion
                      ? { duration: 0 }
                      : {
                          type: 'spring',
                          stiffness: 360,
                          damping: 26,
                          delay: barIdx * 0.035,
                        }
                  }
                  whileTap={shouldReduceMotion ? undefined : { scale: 0.92 }}
                  onClick={() => handleToggleDay(bar.iso)}
                  className="group relative flex flex-col items-center gap-1 py-1 rounded-lg cursor-pointer focus:outline-none"
                >
                  {/* Área táctil extendida hacia arriba sobre la columna */}
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -top-[90px] bottom-0"
                  />
                  <span
                    className={`relative z-10 text-[11px] bh-tabular leading-none transition-colors ${
                      bar.isToday
                        ? 'font-black text-white'
                        : isSelected
                        ? 'font-extrabold text-white'
                        : bar.kind === 'completed' || bar.kind === 'quick'
                        ? 'font-bold text-white/85'
                        : 'font-semibold text-white/40 group-hover:text-white/70'
                    }`}
                  >
                    {bar.letter}
                  </span>
                  {bar.isToday ? (
                    <span
                      style={{
                        backgroundColor: 'var(--bh-accent-bright, #ef4444)',
                        boxShadow: '0 0 8px rgba(var(--bh-accent-rgb, 239,68,68), 0.75)',
                      }}
                      className="relative z-10 h-1 w-3.5 rounded-full"
                    />
                  ) : isSelected ? (
                    <span className="relative z-10 h-1 w-2.5 rounded-full bg-white/70" />
                  ) : (
                    <span className="relative z-10 h-1 w-1 rounded-full bg-transparent" />
                  )}
                </motion.button>
              );
            })}
          </div>
        </div>
      </div>
    </motion.section>
  );
}

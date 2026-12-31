import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bell,
  Check,
  Clock,
  Minimize2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Square,
  Tag,
  Timer,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import {
  PRO_TIMER_SOUNDS,
  isLikelyIosDevice,
  normalizeTimerSoundId,
  playWheelTickSound,
  previewTimerSound,
  supportsVibration,
  unlockTimerAudio,
} from '../utils/timerAudioEngine';

const QUICK_PRESETS = [
  { secs: 60, label: '1:00' },
  { secs: 90, label: '1:30' },
  { secs: 120, label: '2:00' },
  { secs: 180, label: '3:00' },
];

const QUICK_LABELS = ['Descanso', 'Serie', 'Plancha', 'Cardio', 'HIIT'];

const WHEEL_ITEM_H = 44;
const WHEEL_VISIBLE_ROWS = 5;
const WHEEL_PAD_H = WHEEL_ITEM_H * 2;
const WHEEL_OPTIONS_60 = Array.from({ length: 60 }, (_, idx) => idx);

function formatMmSs(totalSeconds = 0) {
  const safe = Math.max(0, Math.round(Number(totalSeconds) || 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function TimerToneIcon({ iconId = 'bell', className = 'h-4 w-4' }) {
  switch (iconId) {
    case 'sparkles':
      return <Sparkles className={className} />;
    case 'zap':
      return <Zap className={className} />;
    case 'volume2':
      return <Volume2 className={className} />;
    case 'volumeX':
      return <VolumeX className={className} />;
    case 'bell':
    default:
      return <Bell className={className} />;
  }
}

function TimeWheelColumn({
  value = 0,
  unitLabel = 'min',
  max = 59,
  isOpen = true,
  muted = false,
  vibrateEnabled = true,
  onChange,
  onInteract,
}) {
  const scrollRef = useRef(null);
  const [floatIdx, setFloatIdx] = useState(value);
  const lastTickIdxRef = useRef(value);
  const userScrollingRef = useRef(false);
  const programmaticTimerRef = useRef(null);
  const settleTimerRef = useRef(null);
  const rafRef = useRef(null);

  const options = max === 59 ? WHEEL_OPTIONS_60 : Array.from({ length: max + 1 }, (_, i) => i);

  // Al abrir el modal, posiciona inmediatamente sin salto ni tick
  useEffect(() => {
    if (!isOpen) return;
    const el = scrollRef.current;
    if (!el) return;
    const clamped = Math.max(0, Math.min(max, Math.round(Number(value) || 0)));
    el.scrollTop = clamped * WHEEL_ITEM_H;
    lastTickIdxRef.current = clamped;
    setFloatIdx(clamped);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Sincronización suave cuando el valor cambia desde presets o -15s/+15s
  useEffect(() => {
    if (!isOpen) return;
    const el = scrollRef.current;
    if (!el || userScrollingRef.current) return;
    const clamped = Math.max(0, Math.min(max, Math.round(Number(value) || 0)));
    const targetTop = clamped * WHEEL_ITEM_H;
    if (Math.abs(el.scrollTop - targetTop) <= 1.5) {
      lastTickIdxRef.current = clamped;
      setFloatIdx(clamped);
      return;
    }
    if (programmaticTimerRef.current) {
      clearTimeout(programmaticTimerRef.current);
    }
    programmaticTimerRef.current = setTimeout(() => {
      programmaticTimerRef.current = null;
    }, 450);
    lastTickIdxRef.current = clamped;
    el.scrollTo({ top: targetTop, behavior: 'smooth' });
  }, [value, max, isOpen]);

  useEffect(() => {
    return () => {
      if (programmaticTimerRef.current) clearTimeout(programmaticTimerRef.current);
      if (settleTimerRef.current) clearTimeout(settleTimerRef.current);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const triggerHapticAndTick = useCallback(() => {
    if (!muted) {
      playWheelTickSound();
    }
    if (vibrateEnabled && supportsVibration()) {
      try {
        navigator.vibrate(8);
      } catch {
        // ignore vibration failure
      }
    }
  }, [muted, vibrateEnabled]);

  const handlePointerStart = () => {
    if (programmaticTimerRef.current) {
      clearTimeout(programmaticTimerRef.current);
      programmaticTimerRef.current = null;
    }
    userScrollingRef.current = true;
    onInteract?.();
  };

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const rawIdx = Math.max(0, Math.min(max, el.scrollTop / WHEEL_ITEM_H));

    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      setFloatIdx(rawIdx);
    });

    const nearest = Math.max(0, Math.min(max, Math.round(rawIdx)));
    if (nearest !== lastTickIdxRef.current) {
      lastTickIdxRef.current = nearest;
      if (!programmaticTimerRef.current) {
        triggerHapticAndTick();
      }
    }

    if (settleTimerRef.current) clearTimeout(settleTimerRef.current);
    settleTimerRef.current = setTimeout(() => {
      userScrollingRef.current = false;
      programmaticTimerRef.current = null;
      const finalEl = scrollRef.current;
      if (!finalEl) return;
      const snapped = Math.max(0, Math.min(max, Math.round(finalEl.scrollTop / WHEEL_ITEM_H)));
      setFloatIdx(snapped);
      lastTickIdxRef.current = snapped;
      if (snapped !== value) {
        onChange?.(snapped);
      }
    }, 90);
  };

  const handleSelectItem = (idx) => {
    onInteract?.();
    const el = scrollRef.current;
    const clamped = Math.max(0, Math.min(max, idx));
    userScrollingRef.current = false;
    if (programmaticTimerRef.current) clearTimeout(programmaticTimerRef.current);
    programmaticTimerRef.current = setTimeout(() => {
      programmaticTimerRef.current = null;
    }, 450);
    if (clamped !== lastTickIdxRef.current) {
      lastTickIdxRef.current = clamped;
      triggerHapticAndTick();
    }
    if (el) {
      el.scrollTo({ top: clamped * WHEEL_ITEM_H, behavior: 'smooth' });
    }
    if (clamped !== value) {
      onChange?.(clamped);
    }
  };

  return (
    <div className="relative flex-1 min-w-0 flex flex-col items-center">
      <div
        className="relative w-full overflow-hidden select-none"
        style={{ height: `${WHEEL_ITEM_H * WHEEL_VISIBLE_ROWS}px` }}
      >
        {/* Banda central tipo vidrio iOS */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-1 top-1/2 -translate-y-1/2 rounded-xl border border-white/[0.14] bg-white/[0.06] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
          style={{ height: `${WHEEL_ITEM_H}px` }}
        />

        {/* Columna con máscara de desvanecimiento superior/inferior */}
        <div
          ref={scrollRef}
          onPointerDown={handlePointerStart}
          onTouchStart={handlePointerStart}
          onWheel={handlePointerStart}
          onScroll={handleScroll}
          className="h-full w-full overflow-y-auto overscroll-contain snap-y snap-mandatory [&::-webkit-scrollbar]:hidden"
          style={{
            paddingTop: `${WHEEL_PAD_H}px`,
            paddingBottom: `${WHEEL_PAD_H}px`,
            scrollbarWidth: 'none',
            msOverflowStyle: 'none',
            WebkitOverflowScrolling: 'touch',
            maskImage:
              'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.8) 25%, #000 50%, rgba(0,0,0,0.8) 75%, transparent 100%)',
            WebkitMaskImage:
              'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.8) 25%, #000 50%, rgba(0,0,0,0.8) 75%, transparent 100%)',
          }}
        >
          {options.map((item) => {
            const diff = item - floatIdx;
            const absDiff = Math.abs(diff);
            const rotateX = Math.max(-58, Math.min(58, diff * -22));
            const scale = Math.max(0.76, 1 - absDiff * 0.1);
            const opacity = Math.max(0.22, 1 - absDiff * 0.3);
            const isCenter = absDiff < 0.45;

            return (
              <button
                key={item}
                type="button"
                onClick={() => handleSelectItem(item)}
                className={`w-full snap-center flex items-center justify-center font-mono bh-tabular cursor-pointer transition-colors duration-100 ${
                  isCenter
                    ? 'text-3xl sm:text-[34px] font-black text-white'
                    : 'text-2xl font-bold text-zinc-400'
                }`}
                style={{
                  height: `${WHEEL_ITEM_H}px`,
                  opacity,
                  transform: `perspective(360px) rotateX(${rotateX.toFixed(2)}deg) scale(${scale.toFixed(3)})`,
                  transformOrigin: 'center center',
                }}
              >
                {String(item).padStart(2, '0')}
              </button>
            );
          })}
        </div>
      </div>
      <span className="mt-1 text-[10px] font-black uppercase tracking-[0.16em] text-zinc-400">
        {unitLabel}
      </span>
    </div>
  );
}

export default function ProGymTimerModal({
  isOpen,
  onClose,
  mode = 'timer',
  onChangeMode,
  totalSecs = 90,
  pausedMs = 90000,
  endTs = null,
  doneAlert = false,
  isRinging = false,
  stopwatchStartTs = null,
  stopwatchAccumMs = 0,
  clockNowTs = Date.now(),
  selectedSound = 'bell',
  onSelectSound,
  vibrateEnabled = true,
  onToggleVibrate,
  muted = false,
  onToggleMuted,
  label = 'Descanso',
  onChangeLabel,
  recentTimers = [],
  onSetDuration,
  onAdjustSecs,
  onStartPause,
  onReset,
  onStopRinging,
  onRepeatRinging,
  onAddExtraSecs,
  onStartRecentTimer,
}) {
  const [soundSheetOpen, setSoundSheetOpen] = useState(false);
  const [labelEditorOpen, setLabelEditorOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setSoundSheetOpen(false);
      setLabelEditorOpen(false);
    }
  }, [isOpen]);

  const isTimerMode = mode !== 'stopwatch';
  const isRunning = isTimerMode ? endTs !== null : stopwatchStartTs !== null;
  const remainingMs = isTimerMode
    ? endTs !== null
      ? Math.max(0, endTs - clockNowTs)
      : Math.max(0, pausedMs)
    : 0;
  const stopwatchMs = !isTimerMode
    ? stopwatchAccumMs + (stopwatchStartTs !== null ? Math.max(0, clockNowTs - stopwatchStartTs) : 0)
    : 0;

  const isMidSession =
    isTimerMode &&
    (endTs !== null ||
      doneAlert ||
      isRinging ||
      (pausedMs > 0 && pausedMs < totalSecs * 1000));

  const setupSeconds = Math.max(10, Math.min(3600, Math.round(Number(totalSecs) || 90)));
  const setupMins = Math.min(59, Math.floor(setupSeconds / 60));
  const setupRemSecs = setupSeconds >= 3600 ? 59 : setupSeconds % 60;

  const runningSeconds = isTimerMode
    ? endTs !== null
      ? Math.ceil(remainingMs / 1000)
      : Math.ceil(Math.max(0, pausedMs) / 1000)
    : Math.floor(stopwatchMs / 1000);

  const normalizedSound = normalizeTimerSoundId(selectedSound);
  const activeSoundMeta =
    PRO_TIMER_SOUNDS.find((s) => s.id === normalizedSound) || PRO_TIMER_SOUNDS[0];
  const isAudioSilent = muted || normalizedSound === 'silent';

  const displayLabel = String(label || '').trim() || 'Descanso';

  const totalTargetMs = Math.max(10000, setupSeconds * 1000);
  const progressRatio = isTimerMode
    ? isRinging
      ? 1
      : doneAlert
      ? 1
      : Math.max(0, Math.min(1, remainingMs / totalTargetMs))
    : (stopwatchMs % 60000) / 60000;

  const isTensionZone = Boolean(
    isTimerMode && isRunning && !doneAlert && !isRinging && runningSeconds > 0 && runningSeconds <= 10
  );

  const svgSize = 232;
  const strokeWidth = 10;
  const radius = (svgSize - strokeWidth * 2) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progressRatio);
  const ringStroke = isRinging
    ? '#EF4444'
    : doneAlert
    ? '#10B981'
    : isTensionZone
    ? '#EF4444'
    : 'var(--bh-accent, #DC2626)';

  const iosDevice = isLikelyIosDevice();
  const vibSupported = supportsVibration();

  const adjustSetupDelta = (delta) => {
    unlockTimerAudio();
    const minFloor = delta <= -15 ? 15 : 10;
    const next = Math.max(minFloor, Math.min(3599, setupSeconds + delta));
    onSetDuration?.(next);
  };

  const handleWheelMinutesChange = (newMin) => {
    const rawTotal = newMin * 60 + setupRemSecs;
    const clamped = Math.max(10, Math.min(3599, rawTotal));
    onSetDuration?.(clamped);
  };

  const handleWheelSecondsChange = (newSec) => {
    const rawTotal = setupMins * 60 + newSec;
    const clamped = Math.max(10, Math.min(3599, rawTotal));
    onSetDuration?.(clamped);
  };

  const modalContent = (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Temporizador"
          initial={{ opacity: 0, y: 36, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 32, scale: 0.96 }}
          transition={{ type: 'spring', stiffness: 360, damping: 30 }}
          className="fixed inset-0 z-[120] bg-[#060609]/98 backdrop-blur-2xl flex flex-col text-white box-border overflow-x-hidden"
          style={{
            paddingTop: 'max(0.75rem, env(safe-area-inset-top, 0px))',
            paddingBottom: 'max(1rem, env(safe-area-inset-bottom, 0px))',
          }}
        >
          <div className="max-w-md w-full mx-auto flex-1 flex flex-col overflow-y-auto overflow-x-hidden box-border px-4 sm:px-5 py-2 space-y-4">
            {/* Top bar */}
            <div className="flex items-center justify-between gap-2 shrink-0 min-w-0">
              <div className="inline-flex items-center gap-2 min-w-0">
                <div className="h-9 w-9 rounded-2xl bg-white/[0.06] border border-white/10 flex items-center justify-center text-[var(--bh-accent-bright)] shrink-0">
                  <Timer className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="bh-kicker text-[9px] text-zinc-400">BLACK HORSE</div>
                  <h2 className="text-sm font-black text-white leading-tight truncate">
                    {isTimerMode ? 'Temporizador' : 'Cronómetro'}
                  </h2>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onToggleMuted?.()}
                  aria-label={isAudioSilent ? 'Activar sonido' : 'Silenciar'}
                  className={`h-9 w-9 rounded-full border flex items-center justify-center bh-press cursor-pointer shrink-0 ${
                    isAudioSilent
                      ? 'border-zinc-700 bg-zinc-900/90 text-zinc-400'
                      : 'border-white/15 bg-white/[0.06] text-white hover:bg-white/[0.12]'
                  }`}
                >
                  {isAudioSilent ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label={isRunning || isRinging ? 'Minimizar temporizador' : 'Cerrar temporizador'}
                  className="h-9 px-2.5 sm:px-3 rounded-full border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] inline-flex items-center gap-1.5 text-xs font-bold text-zinc-200 bh-press cursor-pointer shrink-0"
                >
                  {isRunning || isRinging ? (
                    <>
                      <Minimize2 className="h-3.5 w-3.5 shrink-0" />
                      <span>Minimizar</span>
                    </>
                  ) : (
                    <>
                      <X className="h-3.5 w-3.5 shrink-0" />
                      <span>Cerrar</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Switch Temporizador | Cronómetro */}
            {!isMidSession && (
              <div className="grid grid-cols-2 rounded-2xl bg-white/[0.04] border border-white/[0.08] p-1 gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onChangeMode?.('timer')}
                  className={`rounded-xl py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 bh-press cursor-pointer ${
                    isTimerMode ? 'bg-white text-black shadow-md' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <Timer className="h-3.5 w-3.5" />
                  <span>Temporizador</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeMode?.('stopwatch')}
                  className={`rounded-xl py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 bh-press cursor-pointer ${
                    !isTimerMode ? 'bg-white text-black shadow-md' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <Clock className="h-3.5 w-3.5" />
                  <span>Cronómetro</span>
                </button>
              </div>
            )}

            {/* VISTA PRINCIPAL: CRONÓMETRO O TEMPORIZADOR EN CURSO / SONANDO */}
            {!isTimerMode || isMidSession ? (
              <div className="flex-1 flex flex-col justify-between space-y-5 pb-2 min-w-0">
                <div className="flex-1 flex flex-col items-center justify-center space-y-4">
                  {isTimerMode && (
                    <span
                      className={`rounded-full border px-3.5 py-1 text-xs font-bold ${
                        isRinging
                          ? 'border-red-500/60 bg-red-500/20 text-red-200 animate-pulse'
                          : 'border-white/12 bg-white/[0.05] text-zinc-200'
                      }`}
                    >
                      {isRinging ? `Alarma · ${displayLabel}` : displayLabel}
                    </span>
                  )}

                  <div className="relative flex items-center justify-center">
                    <motion.div
                      aria-hidden="true"
                      animate={
                        isRinging
                          ? { scale: [0.94, 1.12, 0.94], opacity: [0.45, 0.95, 0.45] }
                          : doneAlert
                          ? { scale: [0.96, 1.05, 0.96], opacity: [0.3, 0.6, 0.3] }
                          : isTensionZone
                          ? { scale: [0.95, 1.09, 0.95], opacity: [0.38, 0.9, 0.38] }
                          : isRunning
                          ? { scale: [0.98, 1.03, 0.98], opacity: [0.18, 0.36, 0.18] }
                          : { scale: 1, opacity: 0.12 }
                      }
                      transition={{
                        duration: isRinging ? 0.65 : isTensionZone ? 0.72 : 2.5,
                        repeat: isRunning || doneAlert || isRinging ? Infinity : 0,
                        ease: 'easeInOut',
                      }}
                      className="pointer-events-none absolute -inset-4 rounded-full"
                      style={{
                        background: isRinging
                          ? 'radial-gradient(circle, rgba(239, 68, 68, 0.5) 0%, rgba(220, 38, 38, 0.18) 48%, transparent 72%)'
                          : doneAlert
                          ? 'radial-gradient(circle, rgba(16, 185, 129, 0.32) 0%, transparent 70%)'
                          : isTensionZone
                          ? 'radial-gradient(circle, rgba(239, 68, 68, 0.45) 0%, rgba(220, 38, 38, 0.15) 45%, transparent 72%)'
                          : 'radial-gradient(circle, rgba(var(--bh-accent-rgb, 220, 38, 38), 0.28) 0%, transparent 70%)',
                      }}
                    />
                    <svg
                      width={svgSize}
                      height={svgSize}
                      viewBox={`0 0 ${svgSize} ${svgSize}`}
                      className="relative -rotate-90 drop-shadow-[0_0_24px_rgba(0,0,0,0.65)]"
                    >
                      <circle
                        cx={svgSize / 2}
                        cy={svgSize / 2}
                        r={radius}
                        fill="none"
                        stroke="rgba(255,255,255,0.08)"
                        strokeWidth={strokeWidth}
                      />
                      <motion.circle
                        cx={svgSize / 2}
                        cy={svgSize / 2}
                        r={radius}
                        fill="none"
                        stroke={ringStroke}
                        strokeWidth={strokeWidth}
                        strokeLinecap="round"
                        strokeDasharray={circumference}
                        animate={{ strokeDashoffset: dashOffset }}
                        transition={{ duration: 0.22, ease: 'linear' }}
                        style={{
                          filter: isRinging
                            ? 'drop-shadow(0 0 14px rgba(239, 68, 68, 0.9))'
                            : isTensionZone
                            ? 'drop-shadow(0 0 12px rgba(239, 68, 68, 0.85))'
                            : doneAlert
                            ? 'drop-shadow(0 0 10px rgba(16, 185, 129, 0.7))'
                            : undefined,
                        }}
                      />
                    </svg>

                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3">
                      <motion.span
                        animate={
                          isRinging || isTensionZone ? { scale: [1, 1.05, 1] } : { scale: 1 }
                        }
                        transition={
                          isRinging || isTensionZone
                            ? { duration: 0.68, repeat: Infinity, ease: 'easeInOut' }
                            : undefined
                        }
                        className={`font-mono text-5xl sm:text-6xl font-black tracking-tight bh-tabular ${
                          isRinging
                            ? 'text-red-300'
                            : doneAlert
                            ? 'text-emerald-300'
                            : isTensionZone
                            ? 'text-red-200'
                            : 'text-white'
                        }`}
                      >
                        {formatMmSs(runningSeconds)}
                      </motion.span>
                      <span
                        className={`mt-1.5 text-xs font-black uppercase tracking-wider ${
                          isRinging
                            ? 'text-red-400'
                            : doneAlert
                            ? 'text-emerald-300'
                            : isRunning
                            ? 'text-[var(--bh-accent-bright)]'
                            : 'text-zinc-400'
                        }`}
                      >
                        {isRinging
                          ? 'Tiempo cumplido'
                          : doneAlert
                          ? 'Alarma finalizada'
                          : isRunning
                          ? 'Corriendo'
                          : stopwatchMs > 0 || isTimerMode
                          ? 'En pausa'
                          : 'Listo'}
                      </span>
                    </div>
                  </div>

                  {isRinging ? (
                    <div className="rounded-2xl border border-red-500/45 bg-red-500/15 px-4 py-2.5 text-xs font-bold text-red-100 text-center max-w-xs">
                      Tiempo cumplido. Presiona Detener para silenciar la alarma.
                    </div>
                  ) : doneAlert ? (
                    <div className="rounded-2xl border border-emerald-400/40 bg-emerald-500/15 px-4 py-2 text-xs font-bold text-emerald-200 text-center">
                      Listo. Toca Repetir o +30s para otra ronda.
                    </div>
                  ) : null}
                </div>

                {isTimerMode ? (
                  isRinging || doneAlert ? (
                    <div className="space-y-2.5 shrink-0">
                      {isRinging && (
                        <button
                          type="button"
                          onClick={() => onStopRinging?.()}
                          className="w-full rounded-2xl bg-red-600 hover:bg-red-500 py-4 px-5 text-base font-black text-white shadow-[0_0_28px_rgba(239,68,68,0.45)] inline-flex items-center justify-center gap-2.5 bh-press cursor-pointer"
                        >
                          <Square className="h-4 w-4 fill-current" />
                          <span>Detener</span>
                        </button>
                      )}

                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={() => onRepeatRinging?.()}
                          className={`rounded-2xl py-3.5 px-4 text-sm font-black inline-flex items-center justify-center gap-1.5 bh-press cursor-pointer ${
                            isRinging
                              ? 'border border-white/15 bg-white/[0.08] hover:bg-white/[0.14] text-white'
                              : 'bh-cta-skin text-white shadow-lg'
                          }`}
                        >
                          <RotateCcw className="h-4 w-4 shrink-0" />
                          <span>Repetir</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onAddExtraSecs?.(30)}
                          className="rounded-2xl border border-white/15 bg-white/[0.08] hover:bg-white/[0.14] py-3.5 px-4 text-sm font-black text-white inline-flex items-center justify-center gap-1.5 bh-tabular bh-press cursor-pointer"
                        >
                          <Plus className="h-4 w-4 shrink-0" />
                          <span>+30s</span>
                        </button>
                      </div>

                      {!isRinging && (
                        <button
                          type="button"
                          onClick={onReset}
                          className="w-full rounded-2xl border border-white/12 bg-white/[0.04] hover:bg-white/[0.09] py-2.5 px-3 text-xs font-bold text-zinc-300 inline-flex items-center justify-center gap-1.5 bh-press cursor-pointer"
                        >
                          <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                          <span>Cambiar tiempo</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2.5 shrink-0">
                      <div className="grid grid-cols-3 gap-2.5">
                        <button
                          type="button"
                          disabled={runningSeconds <= 15}
                          onClick={() => onAdjustSecs?.(-15)}
                          className="rounded-2xl border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-35 disabled:cursor-not-allowed py-3.5 px-3 text-xs sm:text-sm font-black text-white bh-tabular bh-press cursor-pointer"
                        >
                          -15s
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            unlockTimerAudio();
                            onStartPause?.();
                          }}
                          className={`rounded-2xl py-3.5 px-3 text-xs sm:text-sm font-black inline-flex items-center justify-center gap-1.5 bh-press cursor-pointer ${
                            isRunning
                              ? 'border border-amber-400/45 bg-amber-500/20 text-amber-100'
                              : 'bh-cta-skin text-white shadow-lg'
                          }`}
                        >
                          {isRunning ? (
                            <>
                              <Pause className="h-4 w-4 shrink-0 fill-current" />
                              <span>Pausar</span>
                            </>
                          ) : (
                            <>
                              <Play className="h-4 w-4 shrink-0 fill-current" />
                              <span>Reanudar</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => onAdjustSecs?.(15)}
                          className="rounded-2xl border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] py-3.5 px-3 text-xs sm:text-sm font-black text-white bh-tabular bh-press cursor-pointer"
                        >
                          +15s
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={onReset}
                        className="w-full rounded-2xl border border-white/12 bg-white/[0.04] hover:bg-white/[0.09] py-2.5 px-3 text-xs font-bold text-zinc-300 inline-flex items-center justify-center gap-1.5 bh-press cursor-pointer"
                      >
                        <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                        <span>Reiniciar / Cambiar tiempo</span>
                      </button>
                    </div>
                  )
                ) : (
                  <div className="grid grid-cols-2 gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={onReset}
                      className="rounded-2xl border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] py-3.5 px-4 text-sm font-bold text-zinc-200 inline-flex items-center justify-center gap-1.5 bh-press cursor-pointer"
                    >
                      <RotateCcw className="h-4 w-4 shrink-0" />
                      <span>Reiniciar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        unlockTimerAudio();
                        onStartPause?.();
                      }}
                      className={`rounded-2xl py-3.5 px-4 text-sm font-black inline-flex items-center justify-center gap-1.5 bh-press cursor-pointer ${
                        isRunning
                          ? 'border border-amber-400/45 bg-amber-500/20 text-amber-100'
                          : 'bh-cta-skin text-white shadow-lg'
                      }`}
                    >
                      {isRunning ? (
                        <>
                          <Pause className="h-4 w-4 fill-current" />
                          <span>Pausar</span>
                        </>
                      ) : (
                        <>
                          <Play className="h-4 w-4 fill-current" />
                          <span>{stopwatchMs > 0 ? 'Reanudar' : 'Iniciar'}</span>
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            ) : (
              /* VISTA SETUP: PRESETS RÁPIDOS + RULETA 3D iOS */
              <div className="space-y-3.5 pb-4 min-w-0">
                {/* 4 presets rápidos sincronizados con la ruleta */}
                <div className="grid grid-cols-4 gap-1.5 sm:gap-2 min-w-0">
                  {QUICK_PRESETS.map((p) => {
                    const active = setupSeconds === p.secs;
                    return (
                      <button
                        key={p.secs}
                        type="button"
                        onClick={() => {
                          unlockTimerAudio();
                          onSetDuration?.(p.secs);
                        }}
                        className={`rounded-2xl border py-2.5 px-1 text-sm font-black bh-tabular bh-press cursor-pointer ${
                          active
                            ? 'bg-white text-black border-white shadow-[0_4px_14px_rgba(255,255,255,0.2)]'
                            : 'border-white/10 bg-white/[0.04] text-zinc-200 hover:bg-white/[0.09] hover:text-white'
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>

                {/* Ruleta 3D estilo iOS */}
                <div className="bh-glass-panel bh-specular-top rounded-[28px] p-4 sm:p-5 space-y-3">
                  <div className="flex items-center justify-center gap-2 sm:gap-3 px-2">
                    <TimeWheelColumn
                      value={setupMins}
                      unitLabel="min"
                      max={59}
                      isOpen={isOpen}
                      muted={isAudioSilent}
                      vibrateEnabled={vibrateEnabled}
                      onChange={handleWheelMinutesChange}
                      onInteract={unlockTimerAudio}
                    />
                    <span className="font-mono text-3xl font-black text-zinc-500 pb-5 select-none">
                      :
                    </span>
                    <TimeWheelColumn
                      value={setupRemSecs}
                      unitLabel="seg"
                      max={59}
                      isOpen={isOpen}
                      muted={isAudioSilent}
                      vibrateEnabled={vibrateEnabled}
                      onChange={handleWheelSecondsChange}
                      onInteract={unlockTimerAudio}
                    />
                  </div>

                  {/* Ajuste fino -15s / total / +15s */}
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.07]">
                    <button
                      type="button"
                      disabled={setupSeconds <= 15}
                      onClick={() => adjustSetupDelta(-15)}
                      className="rounded-xl border border-white/12 bg-white/[0.05] hover:bg-white/[0.11] disabled:opacity-35 px-3.5 py-2 text-xs font-black text-white bh-tabular bh-press cursor-pointer"
                    >
                      -15s
                    </button>

                    <span className="font-mono text-xs font-black text-zinc-300 bh-tabular tracking-wider">
                      {formatMmSs(setupSeconds)}
                    </span>

                    <button
                      type="button"
                      onClick={() => adjustSetupDelta(15)}
                      className="rounded-xl border border-white/12 bg-white/[0.05] hover:bg-white/[0.11] px-3.5 py-2 text-xs font-black text-white bh-tabular bh-press cursor-pointer"
                    >
                      +15s
                    </button>
                  </div>
                </div>

                {/* Barra compacta de Etiqueta + Sonido */}
                <div className="bh-glass-panel bh-specular-top rounded-2xl px-3.5 py-2.5 space-y-2.5 min-w-0">
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        setSoundSheetOpen(false);
                        setLabelEditorOpen((v) => !v);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.09] px-3 py-1.5 text-xs font-bold text-zinc-200 cursor-pointer min-w-0"
                    >
                      <Tag className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                      <span className="truncate">{displayLabel}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        unlockTimerAudio();
                        setLabelEditorOpen(false);
                        setSoundSheetOpen((v) => !v);
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold cursor-pointer shrink-0 max-w-[55%] ${
                        isAudioSilent
                          ? 'border-white/10 bg-white/[0.03] text-zinc-400 hover:bg-white/[0.07]'
                          : 'border-white/12 bg-white/[0.05] hover:bg-white/[0.10] text-amber-200'
                      }`}
                    >
                      <TimerToneIcon
                        iconId={isAudioSilent ? 'volumeX' : activeSoundMeta.iconId}
                        className={`h-3.5 w-3.5 shrink-0 ${
                          isAudioSilent ? 'text-zinc-400' : 'text-amber-300'
                        }`}
                      />
                      <span className="truncate">
                        {isAudioSilent ? 'Silenciado' : activeSoundMeta.label}
                      </span>
                    </button>
                  </div>

                  {labelEditorOpen && (
                    <div className="space-y-2 pt-1.5 border-t border-white/[0.06] animate-[bhFadeUp_0.18s_ease-out]">
                      <div className="flex flex-wrap gap-1.5">
                        {QUICK_LABELS.map((lbl) => {
                          const activeLbl = displayLabel.toLowerCase() === lbl.toLowerCase();
                          return (
                            <button
                              key={lbl}
                              type="button"
                              onClick={() => onChangeLabel?.(lbl)}
                              className={`rounded-full border px-2.5 py-1 text-[11px] font-bold bh-press cursor-pointer ${
                                activeLbl
                                  ? 'bg-white text-black border-white'
                                  : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.09]'
                              }`}
                            >
                              {lbl}
                            </button>
                          );
                        })}
                      </div>
                      <input
                        type="text"
                        maxLength={28}
                        value={String(label || '')}
                        onChange={(e) => onChangeLabel?.(e.target.value)}
                        placeholder="Nombre personalizado (ej. Descanso pesado)"
                        className="w-full rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs font-semibold text-white placeholder:text-zinc-500 focus:border-white/35 focus:outline-none"
                      />
                    </div>
                  )}

                  {soundSheetOpen && (
                    <div className="space-y-1.5 pt-1.5 border-t border-white/[0.06] animate-[bhFadeUp_0.2s_ease-out]">
                      {PRO_TIMER_SOUNDS.map((snd) => {
                        const activeSnd = normalizedSound === snd.id;
                        return (
                          <button
                            key={snd.id}
                            type="button"
                            onClick={() => {
                              onSelectSound?.(snd.id);
                              previewTimerSound(snd.id);
                            }}
                            className={`w-full rounded-xl border px-3 py-2 flex items-center justify-between gap-2 text-left bh-press cursor-pointer ${
                              activeSnd
                                ? 'border-white/40 bg-white/10 text-white'
                                : 'border-white/10 bg-white/[0.03] text-zinc-300 hover:bg-white/[0.07]'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <TimerToneIcon
                                iconId={snd.iconId}
                                className={`h-4 w-4 shrink-0 ${
                                  activeSnd ? 'text-amber-300' : 'text-zinc-400'
                                }`}
                              />
                              <div className="min-w-0">
                                <div className="text-xs font-bold truncate">{snd.label}</div>
                                <div className="text-[10px] text-zinc-400 truncate">{snd.hint}</div>
                              </div>
                            </div>
                            {activeSnd && <Check className="h-4 w-4 text-emerald-400 shrink-0" />}
                          </button>
                        );
                      })}

                      <div className="flex items-center justify-between gap-2 pt-1.5">
                        {vibSupported && !iosDevice ? (
                          <button
                            type="button"
                            onClick={() => onToggleVibrate?.()}
                            className={`rounded-xl border px-3 py-1.5 text-[11px] font-bold cursor-pointer ${
                              vibrateEnabled
                                ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                                : 'border-white/12 bg-white/[0.04] text-zinc-400'
                            }`}
                          >
                            {vibrateEnabled ? 'Vibración: Activada' : 'Vibración: Desactivada'}
                          </button>
                        ) : (
                          <span className="text-[10px] text-zinc-500">
                            {iosDevice ? 'Compatible con música en segundo plano' : ''}
                          </span>
                        )}

                        <button
                          type="button"
                          onClick={() => setSoundSheetOpen(false)}
                          className="rounded-xl bg-white text-black px-3.5 py-1.5 text-[11px] font-black bh-press cursor-pointer"
                        >
                          Listo
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Botón grande Iniciar */}
                <button
                  type="button"
                  onClick={() => {
                    unlockTimerAudio();
                    onStartPause?.();
                  }}
                  className="w-full bh-cta-skin rounded-2xl py-4 px-5 text-sm sm:text-base font-black text-white inline-flex items-center justify-center gap-2 bh-press cursor-pointer shadow-xl"
                >
                  <Play className="h-5 w-5 fill-white" />
                  <span>Iniciar</span>
                </button>

                {/* Recientes (máx 6) */}
                {Array.isArray(recentTimers) && recentTimers.length > 0 && (
                  <section className="space-y-2 pt-1 min-w-0">
                    <div className="flex items-center justify-between px-1">
                      <span className="bh-kicker text-[10px] text-zinc-400">Recientes</span>
                      <span className="text-[10px] text-zinc-500">1 toque para iniciar</span>
                    </div>
                    <div className="space-y-1.5">
                      {recentTimers.slice(0, 6).map((item, idx) => {
                        const secs = Math.max(10, Number(item?.totalSecs ?? item?.workSec) || 60);
                        const itemLabel = String(item?.label || 'Descanso').trim();
                        const itemSnd = PRO_TIMER_SOUNDS.find(
                          (s) => s.id === normalizeTimerSoundId(item?.soundId || item?.tone)
                        );
                        return (
                          <div
                            key={item?.id || `rec-${idx}`}
                            className="bh-glass rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-3 min-w-0 box-border"
                          >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <span className="font-mono text-base font-black text-white bh-tabular shrink-0">
                                {formatMmSs(secs)}
                              </span>
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-bold text-white truncate">
                                  {itemLabel}
                                </div>
                                {itemSnd && (
                                  <div className="inline-flex items-center gap-1 text-[10px] text-zinc-400 truncate max-w-full">
                                    <TimerToneIcon
                                      iconId={itemSnd.iconId}
                                      className="h-3 w-3 shrink-0 text-zinc-400"
                                    />
                                    <span className="truncate">{itemSnd.label}</span>
                                  </div>
                                )}
                              </div>
                            </div>

                            <button
                              type="button"
                              aria-label={`Iniciar ${itemLabel} ${formatMmSs(secs)}`}
                              onClick={() => {
                                unlockTimerAudio();
                                onStartRecentTimer?.(item);
                              }}
                              className="h-9 w-9 rounded-full bh-cta-skin text-white flex items-center justify-center shrink-0 bh-press cursor-pointer shadow-md"
                            >
                              <Play className="h-4 w-4 fill-white ml-0.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}
              </div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}

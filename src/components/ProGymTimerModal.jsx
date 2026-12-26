import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bell,
  Check,
  ChevronRight,
  Clock,
  Minimize2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Tag,
  Timer,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  PRO_TIMER_SOUNDS,
  isLikelyIosDevice,
  normalizeTimerSoundId,
  previewTimerSound,
  supportsVibration,
  unlockTimerAudio,
} from '../utils/timerAudioEngine';

const QUICK_PRESETS = [
  { secs: 45, label: '45s' },
  { secs: 60, label: '1:00' },
  { secs: 90, label: '1:30' },
  { secs: 120, label: '2:00' },
  { secs: 180, label: '3:00' },
  { secs: 300, label: '5:00' },
];

const QUICK_LABELS = ['Descanso', 'Serie', 'Plancha', 'Cardio', 'HIIT'];

function formatMmSs(totalSeconds = 0) {
  const safe = Math.max(0, Math.round(Number(totalSeconds) || 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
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

  if (!isOpen) return null;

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
    isTimerMode && (endTs !== null || doneAlert || (pausedMs > 0 && pausedMs < totalSecs * 1000));

  const setupSeconds = Math.max(10, Math.min(3600, Math.round(Number(totalSecs) || 90)));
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
    ? doneAlert
      ? 1
      : Math.max(0, Math.min(1, remainingMs / totalTargetMs))
    : (stopwatchMs % 60000) / 60000;

  const svgSize = 236;
  const strokeWidth = 10;
  const radius = (svgSize - strokeWidth * 2) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progressRatio);
  const ringStroke = doneAlert ? '#10B981' : 'var(--bh-accent, #DC2626)';

  const iosDevice = isLikelyIosDevice();
  const vibSupported = supportsVibration();

  const adjustSetupDelta = (delta) => {
    const base = isMidSession && isTimerMode ? Math.ceil(remainingMs / 1000) : setupSeconds;
    const next = Math.max(10, Math.min(3600, base + delta));
    onSetDuration?.(next);
  };

  const stepMins = (deltaMin) => adjustSetupDelta(deltaMin * 60);
  const stepSecs = (deltaSec) => adjustSetupDelta(deltaSec);

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Temporizador"
      className="fixed inset-0 z-[120] bg-[#060609]/98 backdrop-blur-2xl flex flex-col text-white animate-[bhFadeUp_0.25s_cubic-bezier(0.16,1,0.3,1)]"
      style={{
        paddingTop: 'max(0.75rem, env(safe-area-inset-top, 0px))',
        paddingBottom: 'max(1rem, env(safe-area-inset-bottom, 0px))',
      }}
    >
      <div className="max-w-md w-full mx-auto flex-1 flex flex-col overflow-y-auto px-5 py-2 space-y-5">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-2 shrink-0">
          <div className="inline-flex items-center gap-2 min-w-0">
            <span className="h-8 w-8 rounded-xl bg-[rgba(var(--bh-accent-rgb),0.18)] border border-[rgba(var(--bh-accent-rgb),0.45)] flex items-center justify-center shrink-0">
              <Timer className="h-4 w-4 text-[var(--bh-accent-bright)]" />
            </span>
            <h2 className="text-base font-black tracking-tight text-white truncate">
              {isTimerMode ? 'Temporizador' : 'Cronómetro'}
            </h2>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                unlockTimerAudio();
                onToggleMuted?.();
              }}
              aria-label={isAudioSilent ? 'Activar sonido' : 'Silenciar'}
              className={`h-9 w-9 rounded-full border flex items-center justify-center bh-press cursor-pointer ${
                isAudioSilent
                  ? 'border-white/15 bg-white/[0.05] text-zinc-400'
                  : 'border-amber-400/40 bg-amber-500/15 text-amber-200'
              }`}
            >
              {isAudioSilent ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label={isRunning ? 'Minimizar temporizador' : 'Cerrar temporizador'}
              className="h-9 px-3 rounded-full border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] inline-flex items-center gap-1.5 text-xs font-bold text-zinc-200 bh-press cursor-pointer"
            >
              {isRunning ? (
                <>
                  <Minimize2 className="h-3.5 w-3.5" />
                  <span>Minimizar</span>
                </>
              ) : (
                <X className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        {/* Switch Temporizador | Cronómetro (visible cuando no está en medio de una cuenta atrás) */}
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

        {/* VISTA PRINCIPAL: CRONÓMETRO O TEMPORIZADOR EN CURSO */}
        {(!isTimerMode || isMidSession) ? (
          <div className="flex-1 flex flex-col justify-between space-y-6 pb-2">
            <div className="flex-1 flex flex-col items-center justify-center space-y-4">
              {isTimerMode && (
                <span className="rounded-full border border-white/12 bg-white/[0.05] px-3.5 py-1 text-xs font-bold text-zinc-200">
                  {displayLabel}
                </span>
              )}

              <div className="relative flex items-center justify-center">
                <svg
                  width={svgSize}
                  height={svgSize}
                  viewBox={`0 0 ${svgSize} ${svgSize}`}
                  className="-rotate-90 drop-shadow-[0_0_24px_rgba(0,0,0,0.65)]"
                >
                  <circle
                    cx={svgSize / 2}
                    cy={svgSize / 2}
                    r={radius}
                    fill="none"
                    stroke="rgba(255,255,255,0.08)"
                    strokeWidth={strokeWidth}
                  />
                  <circle
                    cx={svgSize / 2}
                    cy={svgSize / 2}
                    r={radius}
                    fill="none"
                    stroke={ringStroke}
                    strokeWidth={strokeWidth}
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={dashOffset}
                    style={{ transition: 'stroke-dashoffset 0.2s linear, stroke 0.25s ease' }}
                  />
                </svg>

                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span
                    className={`font-mono text-5xl sm:text-6xl font-black tracking-tight bh-tabular ${
                      doneAlert ? 'text-emerald-300' : 'text-white'
                    }`}
                  >
                    {formatMmSs(runningSeconds)}
                  </span>
                  <span
                    className={`mt-1.5 text-xs font-bold uppercase tracking-wider ${
                      doneAlert
                        ? 'text-emerald-300'
                        : isRunning
                        ? 'text-[var(--bh-accent-bright)]'
                        : 'text-zinc-400'
                    }`}
                  >
                    {doneAlert
                      ? '¡Tiempo terminado!'
                      : isRunning
                      ? 'Corriendo'
                      : stopwatchMs > 0 || isTimerMode
                      ? 'En pausa'
                      : 'Listo'}
                  </span>
                </div>
              </div>

              {doneAlert && (
                <div className="rounded-2xl border border-emerald-400/40 bg-emerald-500/15 px-4 py-2 text-xs font-bold text-emerald-200 text-center">
                  ¡Listo! Toca Continuar o Iniciar otra ronda.
                </div>
              )}
            </div>

            {isTimerMode ? (
              <div className="grid grid-cols-3 gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={onReset}
                  className="rounded-2xl border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] py-3.5 px-3 text-xs sm:text-sm font-bold text-zinc-200 inline-flex items-center justify-center gap-1.5 bh-press cursor-pointer"
                >
                  <RotateCcw className="h-4 w-4 shrink-0" />
                  <span>Cancelar</span>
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
                      <span>{doneAlert ? 'Repetir' : 'Reanudar'}</span>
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
                  onClick={onStartPause}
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
          /* VISTA SETUP RÁPIDA (1 TOQUE) */
          <div className="space-y-4 pb-4">
            {/* Presets de 1 toque */}
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
              {QUICK_PRESETS.map((p) => {
                const active = setupSeconds === p.secs;
                return (
                  <button
                    key={p.secs}
                    type="button"
                    onClick={() => onSetDuration?.(p.secs)}
                    className={`rounded-xl border py-2 text-xs font-black bh-tabular bh-press cursor-pointer ${
                      active
                        ? 'bg-white text-black border-white shadow-[0_4px_14px_rgba(255,255,255,0.2)]'
                        : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.09] hover:text-white'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>

            {/* Display gigante + ajuste fino táctil (-15s / +15s y steppers) */}
            <div className="bh-glass rounded-[28px] p-5 text-center space-y-4">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => adjustSetupDelta(-15)}
                  disabled={setupSeconds <= 10}
                  className="h-11 px-3.5 rounded-2xl border border-white/12 bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-35 text-xs font-black text-white bh-tabular bh-press cursor-pointer"
                >
                  -15s
                </button>

                <div className="font-mono text-5xl sm:text-6xl font-black tracking-tight text-white bh-tabular leading-none">
                  {formatMmSs(setupSeconds)}
                </div>

                <button
                  type="button"
                  onClick={() => adjustSetupDelta(15)}
                  disabled={setupSeconds >= 3600}
                  className="h-11 px-3.5 rounded-2xl border border-white/12 bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-35 text-xs font-black text-white bh-tabular bh-press cursor-pointer"
                >
                  +15s
                </button>
              </div>

              <div className="grid grid-cols-4 gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => stepMins(-1)}
                  disabled={setupSeconds < 70}
                  className="rounded-xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.08] disabled:opacity-30 py-1.5 text-[11px] font-bold text-zinc-300 bh-tabular bh-press cursor-pointer"
                >
                  -1m
                </button>
                <button
                  type="button"
                  onClick={() => stepSecs(-5)}
                  disabled={setupSeconds <= 10}
                  className="rounded-xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.08] disabled:opacity-30 py-1.5 text-[11px] font-bold text-zinc-300 bh-tabular bh-press cursor-pointer"
                >
                  -5s
                </button>
                <button
                  type="button"
                  onClick={() => stepSecs(5)}
                  disabled={setupSeconds >= 3600}
                  className="rounded-xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.08] disabled:opacity-30 py-1.5 text-[11px] font-bold text-zinc-300 bh-tabular bh-press cursor-pointer"
                >
                  +5s
                </button>
                <button
                  type="button"
                  onClick={() => stepMins(1)}
                  disabled={setupSeconds > 3540}
                  className="rounded-xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.08] disabled:opacity-30 py-1.5 text-[11px] font-bold text-zinc-300 bh-tabular bh-press cursor-pointer"
                >
                  +1m
                </button>
              </div>
            </div>

            {/* 2 filas limpias estilo iOS */}
            <div className="bh-glass rounded-[24px] divide-y divide-white/[0.08] overflow-hidden">
              {/* Fila 1: Etiqueta */}
              <div className="p-3.5 space-y-2.5">
                <button
                  type="button"
                  onClick={() => setLabelEditorOpen((v) => !v)}
                  className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2 text-xs font-bold text-zinc-300">
                    <Tag className="h-3.5 w-3.5 text-zinc-400" />
                    <span>Etiqueta</span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs font-black text-white">
                    <span>{displayLabel}</span>
                    <ChevronRight
                      className={`h-3.5 w-3.5 text-zinc-400 transition-transform ${
                        labelEditorOpen ? 'rotate-90' : ''
                      }`}
                    />
                  </span>
                </button>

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

                {labelEditorOpen && (
                  <input
                    type="text"
                    maxLength={28}
                    value={String(label || '')}
                    onChange={(e) => onChangeLabel?.(e.target.value)}
                    placeholder="Nombre personalizado (ej. Descanso pesado)"
                    className="w-full rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs font-semibold text-white placeholder:text-zinc-500 focus:border-white/35 focus:outline-none"
                  />
                )}
              </div>

              {/* Fila 2: Al finalizar */}
              <div className="p-3.5 space-y-2.5">
                <button
                  type="button"
                  onClick={() => {
                    unlockTimerAudio();
                    setSoundSheetOpen((v) => !v);
                  }}
                  className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2 text-xs font-bold text-zinc-300">
                    <Bell className="h-3.5 w-3.5 text-zinc-400" />
                    <span>Al finalizar</span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs font-black text-amber-200">
                    <span>
                      {activeSoundMeta.icon} {activeSoundMeta.label}
                    </span>
                    <ChevronRight
                      className={`h-3.5 w-3.5 text-zinc-400 transition-transform ${
                        soundSheetOpen ? 'rotate-90' : ''
                      }`}
                    />
                  </span>
                </button>

                {soundSheetOpen && (
                  <div className="space-y-1.5 pt-1 animate-[bhFadeUp_0.2s_ease-out]">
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
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-sm leading-none">{snd.icon}</span>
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
                          {iosDevice ? 'Compatible con Spotify / música en segundo plano' : ''}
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
              <section className="space-y-2 pt-1">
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
                        className="bh-glass rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="font-mono text-base font-black text-white bh-tabular shrink-0">
                            {formatMmSs(secs)}
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-white truncate">{itemLabel}</div>
                            {itemSnd && (
                              <div className="text-[10px] text-zinc-400 truncate">
                                {itemSnd.icon} {itemSnd.label}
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
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}

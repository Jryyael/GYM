// Motor Web Audio API ligero (sin MP3 externos, no pausa Spotify en iOS cuando solo se usan osciladores)

export const PRO_TIMER_SOUNDS = [
  { id: 'bell', label: 'Campana suave', hint: 'Campana limpia de gym', icon: '🔔' },
  { id: 'beep', label: 'Pitido digital', hint: 'Pitido técnico preciso', icon: '🔊' },
  { id: 'chime', label: 'Acorde Zen', hint: 'Tono cálido armónico', icon: '✨' },
  { id: 'pulse', label: 'Pulso rítmico', hint: 'Doble pulso enérgico', icon: '⚡' },
  { id: 'silent', label: 'Silencio (solo visual)', hint: 'Sin audio', icon: '🔕' },
];

export const TIMER_TONES = [
  { id: 'bell', label: 'Campana suave', icon: '🔔' },
  { id: 'beep', label: 'Pitido digital', icon: '🔊' },
  { id: 'chime', label: 'Acorde Zen', icon: '✨' },
  { id: 'pulse', label: 'Pulso rítmico', icon: '⚡' },
  { id: 'silent', label: 'Silencio (solo visual)', icon: '🔕' },
  // Compatibilidad con IDs anteriores
  { id: 'pitido_pro', label: 'Pitido digital', icon: '🔊', hidden: true },
  { id: 'pulso_radial', label: 'Pulso rítmico', icon: '⚡', hidden: true },
  { id: 'alarma_gym', label: 'Pitido digital', icon: '🔊', hidden: true },
  { id: 'campana_ring', label: 'Campana suave', icon: '🔔', hidden: true },
  { id: 'silbato_coach', label: 'Campana suave', icon: '🔔', hidden: true },
  { id: 'suave_zen', label: 'Acorde Zen', icon: '✨', hidden: true },
  { id: 'silencio', label: 'Silencio (solo visual)', icon: '🔕', hidden: true },
];

export const DEFAULT_SAVED_TIMERS = [
  { id: 'preset-descanso-90', label: 'Descanso', totalSecs: 90, workSec: 90, restSec: 0, rounds: 1, soundId: 'bell', tone: 'bell', vibrate: true },
  { id: 'preset-plancha-60', label: 'Plancha', totalSecs: 60, workSec: 60, restSec: 0, rounds: 1, soundId: 'beep', tone: 'beep', vibrate: true },
  { id: 'preset-hiit-45', label: 'HIIT', totalSecs: 45, workSec: 45, restSec: 0, rounds: 1, soundId: 'pulse', tone: 'pulse', vibrate: true },
];

export function normalizeTimerSoundId(rawSoundId = 'bell') {
  const s = String(rawSoundId || 'bell').trim().toLowerCase();
  if (s === 'bell' || s === 'campana_ring' || s === 'silbato_coach') return 'bell';
  if (s === 'beep' || s === 'pitido_pro' || s === 'alarma_gym') return 'beep';
  if (s === 'chime' || s === 'suave_zen') return 'chime';
  if (s === 'pulse' || s === 'pulso_radial') return 'pulse';
  if (s === 'silent' || s === 'silencio') return 'silent';
  return 'bell';
}

let sharedAudioCtx = null;

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

export function unlockTimerAudio() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    osc.frequency.setValueAtTime(440, ctx.currentTime);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.015);
    return true;
  } catch {
    return false;
  }
}

function playOscBurst(ctx, startAt, { freq = 880, endFreq = null, dur = 0.14, type = 'sine', vol = 0.18 }) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, startAt);
  if (endFreq && endFreq > 0) {
    osc.frequency.exponentialRampToValueAtTime(endFreq, startAt + dur);
  }
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.linearRampToValueAtTime(vol, startAt + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + dur);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(startAt);
  osc.stop(startAt + dur + 0.02);
}

export function playTimerTone(toneId = 'bell') {
  const normalized = normalizeTimerSoundId(toneId);
  if (normalized === 'silent') return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime + 0.01;

    switch (normalized) {
      case 'beep':
        playOscBurst(ctx, now, { freq: 987.77, dur: 0.12, type: 'triangle', vol: 0.2 });
        playOscBurst(ctx, now + 0.16, { freq: 987.77, dur: 0.12, type: 'triangle', vol: 0.2 });
        playOscBurst(ctx, now + 0.32, { freq: 1318.51, dur: 0.22, type: 'triangle', vol: 0.22 });
        break;
      case 'pulse':
        playOscBurst(ctx, now, { freq: 523.25, dur: 0.11, type: 'sine', vol: 0.2 });
        playOscBurst(ctx, now + 0.14, { freq: 783.99, dur: 0.11, type: 'sine', vol: 0.22 });
        playOscBurst(ctx, now + 0.28, { freq: 1046.5, dur: 0.18, type: 'sine', vol: 0.24 });
        break;
      case 'chime':
        playOscBurst(ctx, now, { freq: 523.25, dur: 0.34, type: 'sine', vol: 0.14 });
        playOscBurst(ctx, now + 0.08, { freq: 659.25, dur: 0.38, type: 'sine', vol: 0.14 });
        playOscBurst(ctx, now + 0.16, { freq: 783.99, dur: 0.48, type: 'sine', vol: 0.15 });
        break;
      case 'bell':
      default:
        playOscBurst(ctx, now, { freq: 1046.5, endFreq: 987.77, dur: 0.46, type: 'sine', vol: 0.2 });
        playOscBurst(ctx, now, { freq: 2093.0, dur: 0.24, type: 'sine', vol: 0.08 });
        playOscBurst(ctx, now + 0.24, { freq: 1318.51, dur: 0.44, type: 'sine', vol: 0.16 });
        break;
    }
  } catch {
    // ignore Web Audio failure safely
  }
}

export function previewTimerSound(soundId = 'bell') {
  unlockTimerAudio();
  playTimerTone(soundId);
}

export function playCountdownBeep(isFinal = false) {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime + 0.005;
    playOscBurst(ctx, now, {
      freq: isFinal ? 1318.51 : 740,
      dur: isFinal ? 0.24 : 0.085,
      type: isFinal ? 'triangle' : 'sine',
      vol: isFinal ? 0.22 : 0.14,
    });
  } catch {
    // ignore
  }
}

export function supportsVibration() {
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
}

export function isLikelyIosDevice() {
  if (typeof navigator === 'undefined') return false;
  const ua = String(navigator.userAgent || '');
  return (
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && Number(navigator.maxTouchPoints || 0) > 1)
  );
}

export function triggerTimerVibration(pattern = 'finish') {
  try {
    if (!supportsVibration()) return false;
    if (pattern === 'tick') {
      return navigator.vibrate(45);
    }
    if (pattern === 'round') {
      return navigator.vibrate([90, 60, 120]);
    }
    return navigator.vibrate([180, 90, 180, 90, 260]);
  } catch {
    return false;
  }
}

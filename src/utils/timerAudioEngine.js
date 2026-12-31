// Motor Web Audio API ligero (sin MP3 externos, no pausa Spotify en iOS cuando solo se usan osciladores)

export const PRO_TIMER_SOUNDS = [
  { id: 'arpeggio', label: 'Arpegio', hint: 'Acorde ascendente cristalino', iconId: 'sparkles' },
  { id: 'bell', label: 'Campana suave', hint: 'Campana limpia de gym', iconId: 'bell' },
  { id: 'pulse', label: 'Pulso rítmico', hint: 'Doble pulso enérgico', iconId: 'zap' },
  { id: 'beep', label: 'Pitido digital', hint: 'Pitido técnico preciso', iconId: 'volume2' },
  { id: 'silent', label: 'Silencio (solo visual)', hint: 'Sin audio', iconId: 'volumeX' },
];

export const TIMER_TONES = [
  { id: 'arpeggio', label: 'Arpegio', iconId: 'sparkles' },
  { id: 'bell', label: 'Campana suave', iconId: 'bell' },
  { id: 'pulse', label: 'Pulso rítmico', iconId: 'zap' },
  { id: 'beep', label: 'Pitido digital', iconId: 'volume2' },
  { id: 'silent', label: 'Silencio (solo visual)', iconId: 'volumeX' },
  // Compatibilidad con IDs anteriores
  { id: 'chime', label: 'Arpegio', iconId: 'sparkles', hidden: true },
  { id: 'pitido_pro', label: 'Pitido digital', iconId: 'volume2', hidden: true },
  { id: 'pulso_radial', label: 'Pulso rítmico', iconId: 'zap', hidden: true },
  { id: 'alarma_gym', label: 'Pitido digital', iconId: 'volume2', hidden: true },
  { id: 'campana_ring', label: 'Campana suave', iconId: 'bell', hidden: true },
  { id: 'silbato_coach', label: 'Campana suave', iconId: 'bell', hidden: true },
  { id: 'suave_zen', label: 'Arpegio', iconId: 'sparkles', hidden: true },
  { id: 'silencio', label: 'Silencio (solo visual)', iconId: 'volumeX', hidden: true },
];

export const DEFAULT_SAVED_TIMERS = [
  { id: 'preset-descanso-90', label: 'Descanso', totalSecs: 90, workSec: 90, restSec: 0, rounds: 1, soundId: 'bell', tone: 'bell', vibrate: true },
  { id: 'preset-plancha-60', label: 'Plancha', totalSecs: 60, workSec: 60, restSec: 0, rounds: 1, soundId: 'beep', tone: 'beep', vibrate: true },
  { id: 'preset-hiit-45', label: 'HIIT', totalSecs: 45, workSec: 45, restSec: 0, rounds: 1, soundId: 'pulse', tone: 'pulse', vibrate: true },
];

export function normalizeTimerSoundId(rawSoundId = 'bell') {
  const s = String(rawSoundId || 'bell').trim().toLowerCase();
  if (s === 'arpeggio' || s === 'arpegio' || s === 'chime' || s === 'suave_zen') return 'arpeggio';
  if (s === 'bell' || s === 'campana_ring' || s === 'silbato_coach') return 'bell';
  if (s === 'beep' || s === 'pitido_pro' || s === 'alarma_gym') return 'beep';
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
      case 'arpeggio':
        playOscBurst(ctx, now, { freq: 523.25, dur: 0.14, type: 'sine', vol: 0.15 });
        playOscBurst(ctx, now + 0.08, { freq: 659.25, dur: 0.16, type: 'sine', vol: 0.16 });
        playOscBurst(ctx, now + 0.16, { freq: 783.99, dur: 0.2, type: 'sine', vol: 0.17 });
        playOscBurst(ctx, now + 0.24, { freq: 1046.5, dur: 0.34, type: 'sine', vol: 0.18 });
        break;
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

let lastWheelTickTs = 0;

export function playWheelTickSound() {
  try {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - lastWheelTickTs < 24) return;
    lastWheelTickTs = nowMs;

    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const startAt = ctx.currentTime;
    const sampleCount = Math.max(64, Math.round(ctx.sampleRate * 0.008));
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i += 1) {
      const env = Math.pow(1 - i / sampleCount, 2.2);
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1950, startAt);
    filter.Q.setValueAtTime(4.2, startAt);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.09, startAt);
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.008);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start(startAt);
    source.stop(startAt + 0.009);
  } catch {
    // ignore wheel tick failure safely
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

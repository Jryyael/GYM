/**
 * Motor Web Audio + presets de gimnasio para Temporizador Pro (0 MP3 / 0 Storage).
 * Configura `navigator.audioSession.type = 'ambient'` cuando está disponible para
 * no pausar Spotify/Apple Music en iOS Safari y PWA standalone.
 */

export const TIMER_TONES = [
  { id: 'pitido_pro', label: 'Pitido Pro', desc: '3 pitidos cortos deportivos' },
  { id: 'pulso_radial', label: 'Pulso Radial', desc: 'Acorde limpio estilo reloj' },
  { id: 'alarma_gym', label: 'Alarma Gym', desc: 'Doble pulso de alta claridad' },
  { id: 'campana_ring', label: 'Campana', desc: 'Timbre metálico fuerte' },
  { id: 'silbato_coach', label: 'Silbato', desc: 'Silbatazo corto de intervalo' },
  { id: 'suave_zen', label: 'Suave', desc: 'Tono relajado para estiramiento' },
  { id: 'silencio', label: 'Silencio', desc: 'Solo alerta visual / vibración' },
];

export const DEFAULT_SAVED_TIMERS = [
  {
    id: 'preset-hipertrofia',
    label: 'Descanso Hipertrofia',
    workSec: 90,
    restSec: 0,
    rounds: 1,
    tone: 'pitido_pro',
    vibrate: true,
  },
  {
    id: 'preset-fuerza',
    label: 'Fuerza Pesada',
    workSec: 180,
    restSec: 0,
    rounds: 1,
    tone: 'pulso_radial',
    vibrate: true,
  },
  {
    id: 'preset-aislamiento',
    label: 'Aislamiento / Bombeo',
    workSec: 60,
    restSec: 0,
    rounds: 1,
    tone: 'alarma_gym',
    vibrate: true,
  },
  {
    id: 'preset-plancha',
    label: 'Plancha / Core',
    workSec: 45,
    restSec: 0,
    rounds: 1,
    tone: 'suave_zen',
    vibrate: true,
  },
  {
    id: 'preset-hiit',
    label: 'HIIT / Intervalos',
    workSec: 30,
    restSec: 15,
    rounds: 6,
    tone: 'silbato_coach',
    vibrate: true,
  },
];

let sharedAudioCtx = null;

function ensureAmbientSession() {
  try {
    if (typeof navigator !== 'undefined' && navigator.audioSession) {
      navigator.audioSession.type = 'ambient';
    }
  } catch {
    // ignore unsupported audioSession
  }
}

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  ensureAmbientSession();
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function unlockTimerAudio() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return false;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.02);
    return true;
  } catch {
    return false;
  }
}

function scheduleOsc(ctx, { type = 'sine', freq = 880, freqEnd = null, start = 0, duration = 0.12, peak = 0.18 }) {
  const t0 = ctx.currentTime + start;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (freqEnd && freqEnd !== freq) {
    osc.frequency.exponentialRampToValueAtTime(freqEnd, t0 + duration);
  }
  gain.gain.setValueAtTime(0.001, t0);
  gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.014);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.015);
}

export function playTimerTone(toneId = 'pitido_pro') {
  if (!toneId || toneId === 'silencio') return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    switch (toneId) {
      case 'pitido_pro':
        scheduleOsc(ctx, { type: 'sine', freq: 1175, start: 0.01, duration: 0.09, peak: 0.18 });
        scheduleOsc(ctx, { type: 'sine', freq: 1175, start: 0.14, duration: 0.09, peak: 0.18 });
        scheduleOsc(ctx, { type: 'sine', freq: 1568, start: 0.27, duration: 0.16, peak: 0.22 });
        break;

      case 'pulso_radial':
        scheduleOsc(ctx, { type: 'triangle', freq: 587, start: 0.01, duration: 0.24, peak: 0.14 });
        scheduleOsc(ctx, { type: 'sine', freq: 880, start: 0.05, duration: 0.26, peak: 0.16 });
        scheduleOsc(ctx, { type: 'sine', freq: 1175, start: 0.12, duration: 0.3, peak: 0.14 });
        break;

      case 'alarma_gym':
        scheduleOsc(ctx, { type: 'square', freq: 988, start: 0.01, duration: 0.11, peak: 0.1 });
        scheduleOsc(ctx, { type: 'square', freq: 1318, start: 0.15, duration: 0.16, peak: 0.11 });
        scheduleOsc(ctx, { type: 'square', freq: 1318, start: 0.36, duration: 0.18, peak: 0.1 });
        break;

      case 'campana_ring':
        scheduleOsc(ctx, { type: 'sine', freq: 1568, start: 0.01, duration: 0.55, peak: 0.22 });
        scheduleOsc(ctx, { type: 'triangle', freq: 2349, start: 0.01, duration: 0.36, peak: 0.1 });
        scheduleOsc(ctx, { type: 'sine', freq: 3136, start: 0.01, duration: 0.22, peak: 0.06 });
        break;

      case 'silbato_coach':
        scheduleOsc(ctx, { type: 'triangle', freq: 2600, freqEnd: 2950, start: 0.01, duration: 0.16, peak: 0.15 });
        scheduleOsc(ctx, { type: 'sine', freq: 2820, freqEnd: 2520, start: 0.18, duration: 0.18, peak: 0.14 });
        break;

      case 'suave_zen':
        scheduleOsc(ctx, { type: 'sine', freq: 528, start: 0.01, duration: 0.42, peak: 0.14 });
        scheduleOsc(ctx, { type: 'sine', freq: 792, start: 0.14, duration: 0.45, peak: 0.1 });
        break;

      default:
        scheduleOsc(ctx, { type: 'sine', freq: 880, start: 0.01, duration: 0.14, peak: 0.16 });
        scheduleOsc(ctx, { type: 'sine', freq: 1174, start: 0.2, duration: 0.22, peak: 0.16 });
        break;
    }
  } catch {
    // ignore Web Audio synthesis failures
  }
}

export function playCountdownBeep(isFinal = false) {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (isFinal) {
      scheduleOsc(ctx, { type: 'sine', freq: 1318, start: 0.01, duration: 0.18, peak: 0.18 });
    } else {
      scheduleOsc(ctx, { type: 'sine', freq: 920, start: 0.01, duration: 0.08, peak: 0.12 });
    }
  } catch {
    // ignore beep failures
  }
}

export function supportsVibration() {
  try {
    return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
  } catch {
    return false;
  }
}

export function isLikelyIosDevice() {
  try {
    if (typeof navigator === 'undefined') return false;
    const ua = String(navigator.userAgent || '');
    return /iPhone|iPad|iPod/i.test(ua);
  } catch {
    return false;
  }
}

export function triggerTimerVibration(kind = 'finish') {
  try {
    if (!supportsVibration()) return false;
    if (kind === 'tick') {
      return navigator.vibrate(35);
    }
    if (kind === 'round') {
      return navigator.vibrate([100, 60, 100]);
    }
    return navigator.vibrate([180, 90, 180, 90, 220]);
  } catch {
    return false;
  }
}

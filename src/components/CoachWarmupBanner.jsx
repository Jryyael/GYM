import React, { useState } from 'react';
import { ChevronDown, Flame, Play, RotateCcw, Timer } from 'lucide-react';

const GENERIC_WARMUP_NOTICE =
  'Calienta articulaciones 3–5 min antes de entrenar y realiza 1–2 series ligeras de aproximación.';

function resolveContextualWarmupText(
  focusLabel = '',
  grupos = [],
  { age = null, injuryZone = 'none', injurySeverity = 'none' } = {}
) {
  const raw = [focusLabel, ...(Array.isArray(grupos) ? grupos : [])]
    .filter(Boolean)
    .join(' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  if (!raw.trim()) {
    return GENERIC_WARMUP_NOTICE;
  }

  let baseText =
    '3–5 min de bici o caminata inclinada ligera para elevar pulsaciones. Activa core y movilidad articular controlada antes de iniciar tu primer bloque.';

  if (/pierna|cuadricep|femoral|gluteo|pantorrilla|isquio/.test(raw)) {
    baseText =
      '5 min en bici estática o elíptica a ritmo moderado para lubricar rodillas y cadera. Haz 2 series de sentadilla sin peso (12–15 reps) y movilidad de tobillo antes de cargar.';
  } else if (/pecho|espalda|hombro|brazo|bicep|tricep|torso|empuje|tiron/.test(raw)) {
    baseText =
      '3 min de movilidad articular de hombros y manguito rotador (rotaciones con liga o mancuerna ligera + retracción escapular). Haz 1–2 series de aproximación al 40–50% antes de exigir carga.';
  }

  const extra = [];
  if (Number(age) >= 50) {
    extra.push('Alargamos lubricación articular (+2 min suaves) cuidando rango cómodo.');
  }
  if (injuryZone && injuryZone !== 'none' && injurySeverity && injurySeverity !== 'none') {
    const zLabel =
      injuryZone === 'shoulder'
        ? 'hombro'
        : injuryZone === 'knee'
        ? 'rodilla'
        : injuryZone === 'lower_back'
        ? 'espalda baja'
        : 'muñeca/codo';
    extra.push(`Protege ${zLabel} con activación lenta sin dolor antes de la primera serie.`);
  }

  return extra.length > 0 ? `${baseText} ${extra.join(' ')}` : baseText;
}

function resolveCompactWarmupMeta(focusLabel = '', grupos = []) {
  const cleanGrupos = Array.isArray(grupos)
    ? grupos.map((g) => String(g || '').trim()).filter(Boolean)
    : [];
  const hay = [focusLabel, ...cleanGrupos]
    .filter(Boolean)
    .join(' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  const isLower = /pierna|cuadricep|femoral|gluteo|pantorrilla|isquio/.test(hay);
  return {
    titleSuffix: cleanGrupos.length > 0 ? cleanGrupos.join(' / ') : focusLabel || 'General',
    subtitle: isLower
      ? '5 min bici/elíptica + movilidad de cadera'
      : '3 min movilidad articular + 2 series ligeras',
  };
}

export default function CoachWarmupBanner({
  dark = false,
  focusLabel = '',
  grupos = [],
  age = null,
  injuryZone = 'none',
  injurySeverity = 'none',
  coachName = '',
  onStartWarmupTimer = null,
  onStopWarmupTimer = null,
  warmupTimerActive = false,
  timerMode = null,
  timerRemainingDiffMs = null,
}) {
  const [expanded, setExpanded] = useState(false);

  if (dark) {
    const { titleSuffix, subtitle } = resolveCompactWarmupMeta(focusLabel, grupos);
    const isWarmupRunning = timerMode === 'warmup' && timerRemainingDiffMs !== null;
    const isWarmupFinished = isWarmupRunning && timerRemainingDiffMs <= 0;
    const absSecs = isWarmupRunning
      ? isWarmupFinished
        ? Math.floor(Math.abs(timerRemainingDiffMs) / 1000)
        : Math.ceil(timerRemainingDiffMs / 1000)
      : 0;
    const mm = String(Math.floor(absSecs / 60)).padStart(2, '0');
    const ss = String(absSecs % 60).padStart(2, '0');

    return (
      <div
        role="note"
        className={`rounded-2xl border px-3.5 py-2.5 space-y-2.5 shadow-sm transition ${
          isWarmupFinished
            ? 'border-amber-500/70 bg-amber-950/35'
            : isWarmupRunning
            ? 'border-[#DC2626]/70 bg-[#1B1013]'
            : 'border-zinc-800 bg-[#141417]'
        }`}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="h-9 w-9 rounded-xl bg-[#DC2626]/15 border border-[#DC2626]/45 flex items-center justify-center shrink-0">
              <Flame className="h-4 w-4 text-[#DC2626]" />
            </span>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-black text-white truncate">
                Calentamiento · {titleSuffix}
              </div>
              <p className="text-[11px] sm:text-xs text-zinc-400 truncate">{subtitle}</p>
            </div>
          </div>
          {typeof onStartWarmupTimer === 'function' && !isWarmupRunning && (
            <button
              type="button"
              onClick={() => onStartWarmupTimer(180)}
              className="shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 border border-white/15 px-3 py-2 text-xs font-bold text-white hover:bg-zinc-800 active:scale-[0.98] shadow-xs transition cursor-pointer"
            >
              <Play className="h-3 w-3 shrink-0 text-[var(--brand-primary,#DC2626)] fill-current" />
              <span>Iniciar 3:00</span>
            </button>
          )}
        </div>

        {isWarmupRunning && (
          <div
            role="status"
            className="rounded-xl border border-zinc-800/80 bg-zinc-950/80 px-3 py-2 flex flex-wrap items-center justify-between gap-2"
          >
            <div className="flex items-center gap-2 text-xs font-black text-white">
              <Timer
                className={`h-4 w-4 shrink-0 ${
                  isWarmupFinished
                    ? 'text-amber-400 animate-bounce'
                    : 'text-[#DC2626] animate-pulse'
                }`}
              />
              <span className="font-mono">
                {isWarmupFinished
                  ? `¡Calentamiento cumplido! +${mm}:${ss}`
                  : `Calentamiento: ${mm}:${ss}`}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {typeof onStartWarmupTimer === 'function' && (
                <button
                  type="button"
                  onClick={() => onStartWarmupTimer(180)}
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-bold text-zinc-200 hover:border-[#DC2626] cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" /> Reiniciar 3:00
                </button>
              )}
              {typeof onStopWarmupTimer === 'function' && (
                <button
                  type="button"
                  onClick={onStopWarmupTimer}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-black cursor-pointer ${
                    isWarmupFinished
                      ? 'bg-[#DC2626] text-white hover:bg-red-700'
                      : 'border border-zinc-700 bg-zinc-900 text-zinc-200 hover:border-white'
                  }`}
                >
                  {isWarmupFinished ? 'Listo' : 'Omitir'}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  const warmupText = resolveContextualWarmupText(focusLabel, grupos, {
    age,
    injuryZone,
    injurySeverity,
  });
  const cleanCoachLabel = String(coachName || '').trim();

  return (
    <div
      role="note"
      className="rounded-2xl border border-white/10 bg-[#0e0f14] px-3.5 py-2.5 text-xs text-zinc-200 shadow-sm"
    >
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="h-7 w-7 rounded-xl bg-[rgba(var(--bh-accent-rgb,220,38,38),0.15)] border border-[rgba(var(--bh-accent-rgb,220,38,38),0.4)] flex items-center justify-center shrink-0">
            <Flame className="h-3.5 w-3.5 text-[var(--bh-accent,#ef4444)]" />
          </span>
          <span className="text-[11px] font-black uppercase tracking-wider text-zinc-200 truncate">
            {cleanCoachLabel
              ? `Calentamiento y Seguridad · Coach ${cleanCoachLabel}`
              : 'Calentamiento y Seguridad'}
          </span>
        </div>
        <ChevronDown
          className={`h-4 w-4 text-zinc-400 shrink-0 transition-transform ${
            expanded ? 'rotate-180 text-white' : ''
          }`}
        />
      </button>
      {expanded && (
        <p className="mt-2 pl-9 text-xs text-zinc-400 leading-relaxed">{warmupText}</p>
      )}
    </div>
  );
}

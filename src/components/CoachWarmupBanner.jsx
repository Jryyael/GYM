import React from 'react';
import { Flame } from 'lucide-react';
import { COACH_OSVALDO_WARMUP_NOTICE } from '../utils/exerciseCatalog';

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
    return COACH_OSVALDO_WARMUP_NOTICE;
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

export default function CoachWarmupBanner({
  dark = false,
  focusLabel = '',
  grupos = [],
  age = null,
  injuryZone = 'none',
  injurySeverity = 'none',
}) {
  const warmupText = resolveContextualWarmupText(focusLabel, grupos, {
    age,
    injuryZone,
    injurySeverity,
  });

  if (dark) {
    return (
      <div
        role="note"
        className="rounded-2xl border border-[#DC2626]/45 bg-gradient-to-r from-[#1A0D0E] via-[#141417] to-[#141417] px-4 py-3.5 text-zinc-100 flex items-start gap-3 shadow-sm"
      >
        <span className="h-8 w-8 rounded-xl bg-[#DC2626]/20 border border-[#DC2626]/50 flex items-center justify-center shrink-0 mt-0.5">
          <Flame className="h-4 w-4 text-[#DC2626]" />
        </span>
        <div className="min-w-0 leading-relaxed">
          <div className="text-[11px] font-black uppercase tracking-widest text-red-400 mb-1">
            Calentamiento Sugerido {focusLabel ? `· ${focusLabel}` : '· Seguridad'}
          </div>
          <p className="text-sm font-semibold text-zinc-100 leading-relaxed">{warmupText}</p>
        </div>
      </div>
    );
  }

  return (
    <div
      role="note"
      className="rounded-2xl border border-amber-300 bg-amber-50/85 px-4 py-3 text-xs text-amber-950 flex items-start gap-2.5 shadow-2xs"
    >
      <span className="h-7 w-7 rounded-xl bg-amber-100 border border-amber-300 flex items-center justify-center shrink-0 mt-0.5">
        <Flame className="h-4 w-4 text-[#E10600]" />
      </span>
      <div className="min-w-0 leading-relaxed">
        <div className="text-[10px] font-black uppercase tracking-widest text-amber-800 mb-0.5">
          Aviso del Coach Osvaldo Sánchez · Calentamiento y Seguridad
        </div>
        <p className="text-amber-950 font-medium">{warmupText}</p>
      </div>
    </div>
  );
}

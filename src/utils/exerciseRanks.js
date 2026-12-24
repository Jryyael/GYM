export const EXERCISE_RANK_TIERS = [
  {
    id: 'unranked',
    name: 'Sin rango',
    min1RM: 0,
    colorClasses: {
      pill: 'border-white/15 bg-white/[0.06] text-zinc-300',
      badge: 'bg-zinc-800 text-zinc-300 border-zinc-700',
      bar: 'bg-zinc-500',
      accentText: 'text-zinc-300',
    },
  },
  {
    id: 'bronze_1',
    name: 'Bronce I',
    min1RM: 20,
    colorClasses: {
      pill: 'border-amber-700/60 bg-amber-950/50 text-amber-200',
      badge: 'bg-amber-900/60 text-amber-200 border-amber-600/50',
      bar: 'bg-amber-600',
      accentText: 'text-amber-300',
    },
  },
  {
    id: 'bronze_2',
    name: 'Bronce II',
    min1RM: 32.5,
    colorClasses: {
      pill: 'border-amber-600/65 bg-amber-900/45 text-amber-200',
      badge: 'bg-amber-900/70 text-amber-100 border-amber-500/60',
      bar: 'bg-amber-500',
      accentText: 'text-amber-300',
    },
  },
  {
    id: 'bronze_3',
    name: 'Bronce III',
    min1RM: 45,
    colorClasses: {
      pill: 'border-orange-500/65 bg-orange-950/55 text-orange-200',
      badge: 'bg-orange-900/65 text-orange-100 border-orange-500/60',
      bar: 'bg-orange-500',
      accentText: 'text-orange-300',
    },
  },
  {
    id: 'silver_1',
    name: 'Plata I',
    min1RM: 60,
    colorClasses: {
      pill: 'border-slate-400/55 bg-slate-800/70 text-slate-100',
      badge: 'bg-slate-700/80 text-slate-100 border-slate-400/60',
      bar: 'bg-slate-300',
      accentText: 'text-slate-200',
    },
  },
  {
    id: 'silver_2',
    name: 'Plata II',
    min1RM: 77.5,
    colorClasses: {
      pill: 'border-slate-300/65 bg-slate-700/75 text-white',
      badge: 'bg-slate-600/80 text-white border-slate-300/65',
      bar: 'bg-slate-200',
      accentText: 'text-slate-100',
    },
  },
  {
    id: 'silver_3',
    name: 'Plata III',
    min1RM: 95,
    colorClasses: {
      pill: 'border-zinc-200/70 bg-zinc-700/80 text-white',
      badge: 'bg-zinc-600 text-white border-zinc-200/70',
      bar: 'bg-white',
      accentText: 'text-white',
    },
  },
  {
    id: 'gold_1',
    name: 'Oro I',
    min1RM: 115,
    colorClasses: {
      pill: 'border-yellow-500/65 bg-yellow-950/55 text-yellow-200',
      badge: 'bg-yellow-500/20 text-yellow-200 border-yellow-400/60',
      bar: 'bg-yellow-400',
      accentText: 'text-yellow-300',
    },
  },
  {
    id: 'gold_2',
    name: 'Oro II',
    min1RM: 135,
    colorClasses: {
      pill: 'border-yellow-400/75 bg-yellow-900/50 text-yellow-100',
      badge: 'bg-yellow-500/25 text-yellow-100 border-yellow-300/70',
      bar: 'bg-yellow-300',
      accentText: 'text-yellow-200',
    },
  },
  {
    id: 'gold_3',
    name: 'Oro III',
    min1RM: 160,
    colorClasses: {
      pill: 'border-amber-300/80 bg-amber-500/20 text-amber-100',
      badge: 'bg-amber-400/25 text-amber-100 border-amber-300/80',
      bar: 'bg-amber-300',
      accentText: 'text-amber-200',
    },
  },
  {
    id: 'platinum',
    name: 'Platino',
    min1RM: 190,
    colorClasses: {
      pill: 'border-cyan-400/70 bg-cyan-950/60 text-cyan-200',
      badge: 'bg-cyan-500/20 text-cyan-100 border-cyan-300/70',
      bar: 'bg-cyan-400',
      accentText: 'text-cyan-300',
    },
  },
  {
    id: 'diamond',
    name: 'Diamante',
    min1RM: 225,
    colorClasses: {
      pill: 'border-violet-400/80 bg-violet-950/65 text-violet-100 shadow-sm shadow-violet-500/25',
      badge: 'bg-violet-500/25 text-violet-100 border-violet-300/80',
      bar: 'bg-gradient-to-r from-cyan-400 to-violet-400',
      accentText: 'text-violet-300',
    },
  },
];

function roundUpToPlate25(value) {
  const num = Number(value) || 0;
  if (num <= 0) return 2.5;
  return Math.ceil(num / 2.5) * 2.5;
}

/**
 * Calcula el rango actual y el siguiente objetivo del socio en un ejercicio
 * usando su mejor marca (`pr_weight_kg` y `pr_reps`) con fórmula Epley `kg * (1 + reps / 30)`.
 */
export function computeExerciseRank(summaryEntry = null) {
  const prKg = Math.max(0, Number(summaryEntry?.pr_weight_kg ?? summaryEntry?.last_weight_kg ?? 0) || 0);
  const prReps = Math.max(0, Number(summaryEntry?.pr_reps ?? summaryEntry?.last_reps ?? 0) || 0);

  const estimated1RM =
    prKg > 0 && prReps > 0
      ? Number((prKg * (1 + prReps / 30)).toFixed(1))
      : prKg > 0
      ? prKg
      : 0;

  let currentIdx = 0;
  for (let i = EXERCISE_RANK_TIERS.length - 1; i >= 0; i -= 1) {
    if (estimated1RM >= EXERCISE_RANK_TIERS[i].min1RM) {
      currentIdx = i;
      break;
    }
  }

  const currentTier = EXERCISE_RANK_TIERS[currentIdx];
  const nextTier =
    currentIdx < EXERCISE_RANK_TIERS.length - 1
      ? EXERCISE_RANK_TIERS[currentIdx + 1]
      : null;

  if (!nextTier) {
    const bumpKg = roundUpToPlate25(prKg + 2.5);
    return {
      currentRank: currentTier.name,
      currentTierId: currentTier.id,
      nextRank: null,
      estimated1RM,
      progressPct: 100,
      nextTargetKg: bumpKg,
      nextTargetReps: Math.max(1, Math.min(12, prReps || 10)),
      colorClasses: currentTier.colorClasses,
    };
  }

  const span = Math.max(1, nextTier.min1RM - currentTier.min1RM);
  const rawPct = ((estimated1RM - currentTier.min1RM) / span) * 100;
  const progressPct = Math.max(4, Math.min(99, Math.round(rawPct)));

  const nextTargetReps = prReps >= 6 && prReps <= 12 ? prReps : 10;
  const requiredKgRaw = nextTier.min1RM / (1 + nextTargetReps / 30);
  let nextTargetKg = roundUpToPlate25(requiredKgRaw);
  if (prKg > 0 && nextTargetKg <= prKg && nextTargetReps === prReps) {
    nextTargetKg = roundUpToPlate25(prKg + 2.5);
  }

  return {
    currentRank: currentTier.name,
    currentTierId: currentTier.id,
    nextRank: nextTier.name,
    estimated1RM,
    progressPct: estimated1RM <= 0 ? 0 : progressPct,
    nextTargetKg,
    nextTargetReps,
    colorClasses: currentTier.colorClasses,
  };
}

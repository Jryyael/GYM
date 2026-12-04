export const PORTAL_MUSCLE_GROUPS = [
  'Pecho',
  'Espalda',
  'Pierna',
  'Glúteo',
  'Hombro',
  'Bíceps',
  'Tríceps',
  'Pantorrilla',
  'Abdomen',
];

export const LARGE_MUSCLE_GROUPS = new Set(['Pierna', 'Pecho', 'Espalda']);

const MUSCLE_TO_ROUTINE_GROUPS = {
  Pecho: ['Pecho'],
  Espalda: ['Espalda'],
  Pierna: ['Cuádriceps', 'Femoral'],
  Glúteo: ['Glúteos'],
  Hombro: ['Hombro'],
  Bíceps: ['Bíceps'],
  Tríceps: ['Tríceps'],
  Pantorrilla: ['Pantorrilla', 'Femoral'],
  Abdomen: ['Abdomen', 'Cardio'],
};

const WEEKDAY_SEQUENCE = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];

// Pairings that guarantee >= 48h recovery between sessions
const SEPARATED_SLOT_PRESETS = {
  2: ['lunes', 'jueves'],
  3: ['lunes', 'miercoles', 'viernes'],
  4: ['lunes', 'martes', 'jueves', 'viernes'],
};

export function normalizeMuscleGroup(rawGroup = '', exerciseName = '') {
  const txt = `${rawGroup} ${exerciseName}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  if (txt.includes('pecho') || txt.includes('press banca') || txt.includes('peck')) return 'Pecho';
  if (txt.includes('espalda') || txt.includes('jalon') || txt.includes('remo')) return 'Espalda';
  if (txt.includes('pantorrilla') || txt.includes('gemelo')) return 'Pantorrilla';
  if (txt.includes('gluteo') || txt.includes('hip thrust')) return 'Glúteo';
  if (
    txt.includes('pierna') ||
    txt.includes('cuadricep') ||
    txt.includes('femoral') ||
    txt.includes('sentadilla') ||
    txt.includes('hack') ||
    txt.includes('prensa')
  ) {
    return 'Pierna';
  }
  if (txt.includes('hombro') || txt.includes('deltoide') || txt.includes('lateral')) return 'Hombro';
  if (txt.includes('tricep')) return 'Tríceps';
  if (txt.includes('bicep') || txt.includes('curl')) return 'Bíceps';
  if (txt.includes('abdom') || txt.includes('crunch') || txt.includes('plancha')) return 'Abdomen';
  if (txt.includes('brazo')) return 'Bíceps';
  return rawGroup || 'Pecho';
}

export function evaluateFrequencyAdjustment({
  muscle = 'Pecho',
  targetFrequency = 2,
  daysPerWeek = 5,
  existingSchedule = {},
  sexo = 'hombre',
}) {
  const cleanMuscle = PORTAL_MUSCLE_GROUPS.includes(muscle) ? muscle : 'Pecho';
  const freq = Math.min(4, Math.max(2, Number(targetFrequency) || 2));
  const isLarge = LARGE_MUSCLE_GROUPS.has(cleanMuscle);
  const routineTargets = MUSCLE_TO_ROUTINE_GROUPS[cleanMuscle] || [cleanMuscle];

  const availableDays = WEEKDAY_SEQUENCE.slice(0, Math.min(6, Math.max(3, Number(daysPerWeek) || 5)));
  let selectedDayKeys = (SEPARATED_SLOT_PRESETS[freq] || ['lunes', 'jueves']).filter((d) =>
    availableDays.includes(d)
  );
  if (selectedDayKeys.length < freq) {
    for (const d of WEEKDAY_SEQUENCE) {
      if (!selectedDayKeys.includes(d) && selectedDayKeys.length < freq) {
        selectedDayKeys.push(d);
      }
    }
  }

  if (freq === 2) {
    const seriesPerSession = 6;
    const weeklyTotalSeries = seriesPerSession * 2; // 12 series (within 10-16)
    const schedulePatch = buildMergedSchedule({
      existingSchedule,
      selectedDayKeys,
      routineTargets,
      cleanMuscle,
      sexo,
    });
    return {
      muscle: cleanMuscle,
      frequency: 2,
      tierLabel: 'Frecuencia 2 (Recomendado)',
      isLargeMuscle: isLarge,
      canAutoApply: true,
      requiresCoachApproval: false,
      seriesPerSession,
      weeklyTotalSeries,
      weeklyVolumeText: '10 a 16 series semanales en 2 días (mín. 48h de descanso)',
      selectedDayKeys,
      warning: '',
      schedulePatch,
    };
  }

  if (freq === 3) {
    const seriesPerSession = 5;
    const weeklyTotalSeries = Math.min(18, seriesPerSession * 3); // 15 series (within max 18-20)
    const schedulePatch = buildMergedSchedule({
      existingSchedule,
      selectedDayKeys,
      routineTargets,
      cleanMuscle,
      sexo,
    });
    return {
      muscle: cleanMuscle,
      frequency: 3,
      tierLabel: 'Frecuencia 3 (Especialización)',
      isLargeMuscle: isLarge,
      canAutoApply: true,
      requiresCoachApproval: false,
      seriesPerSession,
      weeklyTotalSeries,
      weeklyVolumeText: '3 a 5 series por sesión (máx. 18–20 series semanales, 48h entre días)',
      selectedDayKeys,
      warning: '',
      schedulePatch,
    };
  }

  // F4 Safety limit
  const seriesPerSession = 4;
  const weeklyTotalSeries = seriesPerSession * 4;
  const schedulePatch = buildMergedSchedule({
    existingSchedule,
    selectedDayKeys,
    routineTargets,
    cleanMuscle,
    sexo,
  });

  return {
    muscle: cleanMuscle,
    frequency: 4,
    tierLabel: 'Frecuencia 4 (Límite de seguridad)',
    isLargeMuscle: isLarge,
    canAutoApply: !isLarge,
    requiresCoachApproval: isLarge,
    seriesPerSession,
    weeklyTotalSeries,
    weeklyVolumeText: 'Requiere supervisión de Coach para evitar sobreentrenamiento',
    selectedDayKeys,
    warning: isLarge
      ? `Advertencia de seguridad: Frecuencia 4 en músculo grande (${cleanMuscle}) tiene alto riesgo de sobreentrenamiento y lesión por falta de recuperación. Auto-ajuste bloqueado; solo puedes enviarlo como solicitud especial al Coach.`
      : `Advertencia de seguridad: Frecuencia 4 en ${cleanMuscle} puede generar sobrecarga si no duermes y recuperas bien. Se recomienda enviarlo a tu Coach para revisión.`,
    schedulePatch,
  };
}

function buildMergedSchedule({ existingSchedule = {}, selectedDayKeys, routineTargets, cleanMuscle, sexo }) {
  const baseDefaults =
    sexo === 'mujer'
      ? {
          lunes: ['Femoral', 'Glúteos'],
          martes: ['Pecho', 'Brazos'],
          miercoles: ['Femoral', 'Cuádriceps'],
          jueves: ['Espalda', 'Brazos'],
          viernes: ['Femoral', 'Glúteos'],
          sabado: ['Glúteos', 'Cardio'],
        }
      : {
          lunes: ['Pecho', 'Espalda'],
          martes: ['Hombro', 'Brazos'],
          miercoles: ['Cuádriceps', 'Femoral', 'Glúteos'],
          jueves: ['Pecho', 'Espalda'],
          viernes: ['Hombro', 'Brazos'],
          sabado: ['Cuádriceps', 'Femoral', 'Glúteos'],
        };

  const next = { ...(existingSchedule && typeof existingSchedule === 'object' ? existingSchedule : {}) };
  for (const dayKey of selectedDayKeys) {
    const curGroups =
      (Array.isArray(next[dayKey]?.grupos) && next[dayKey].grupos.length > 0
        ? next[dayKey].grupos
        : baseDefaults[dayKey]) || ['Pecho'];
    const mergedGroups = [...new Set([...routineTargets, ...curGroups])].slice(0, 3);
    next[dayKey] = {
      label: `${cleanMuscle} (Prioridad) + ${mergedGroups.filter((g) => !routineTargets.includes(g)).join(' / ') || 'Complemento'}`,
      grupos: mergedGroups,
    };
  }
  return next;
}

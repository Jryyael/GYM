import { DEFAULT_WEEKLY_SPLITS } from '../data/mockData.js';
import { isExerciseEquipmentRecord, buildGroupedExerciseCatalog } from './exerciseCatalog.js';
import { deriveMachineStatus } from './storage.js';

export const TIME_SLOTS = {
  valle: {
    id: 'valle',
    label: 'Hora Valle (10:30 AM)',
    shortLabel: 'Valle 10:30',
    description: 'Flujo ligero en piso (~32% aforo). Casi todas las estaciones libres.',
    multiplier: 0.42,
    peakOffset: 0,
  },
  media: {
    id: 'media',
    label: 'Demanda Media (14:00 PM)',
    shortLabel: 'Media 14:00',
    description: 'Tráfico moderado (~58% aforo). Algunas poleas y racks ocupados.',
    multiplier: 0.78,
    peakOffset: 4,
  },
  pico: {
    id: 'pico',
    label: 'Hora Pico (18:30 PM)',
    shortLabel: 'Pico 18:30',
    description: 'Máxima demanda (~86% aforo). Press banca, Hack Squat y Poleas saturados.',
    multiplier: 1.0,
    peakOffset: 10,
  },
};

export const WEEKDAY_ORDER = [
  'lunes',
  'martes',
  'miercoles',
  'jueves',
  'viernes',
  'sabado',
  'domingo',
];

export const WEEKDAY_LABELS = {
  lunes: 'Lunes',
  martes: 'Martes',
  miercoles: 'Miércoles',
  jueves: 'Jueves',
  viernes: 'Viernes',
  sabado: 'Sábado',
  domingo: 'Domingo',
};

export const DAY_MUSCLE_OPTIONS = [
  'Pecho',
  'Espalda',
  'Hombro',
  'Brazos',
  'Tríceps',
  'Bíceps',
  'Cuádriceps',
  'Femoral',
  'Glúteos',
  'Cardio',
];

export const DAY_COMBO_PRESETS = [
  { label: 'Pecho y Espalda', grupos: ['Pecho', 'Espalda'] },
  { label: 'Hombro y Brazos', grupos: ['Hombro', 'Brazos'] },
  { label: 'Hombro y Espalda', grupos: ['Hombro', 'Espalda'] },
  { label: 'Pecho y Brazos', grupos: ['Pecho', 'Brazos'] },
  { label: 'Espalda y Hombro', grupos: ['Espalda', 'Hombro'] },
  { label: 'Espalda y Brazos', grupos: ['Espalda', 'Brazos'] },
  { label: 'Pecho, Hombro y Tríceps', grupos: ['Pecho', 'Hombro', 'Tríceps'] },
  { label: 'Espalda y Bíceps', grupos: ['Espalda', 'Bíceps'] },
  { label: 'Pierna completa', grupos: ['Cuádriceps', 'Femoral', 'Glúteos'] },
  { label: 'Cuádriceps y Femoral', grupos: ['Cuádriceps', 'Femoral'] },
  { label: 'Femoral y Glúteos', grupos: ['Femoral', 'Glúteos'] },
  { label: 'Glúteos y Cuádriceps', grupos: ['Glúteos', 'Cuádriceps'] },
  { label: 'Femoral y Cuádriceps', grupos: ['Femoral', 'Cuádriceps'] },
  { label: 'Glúteos y Cardio', grupos: ['Glúteos', 'Cardio'] },
];

export const WEEKLY_ROTATION_VARIANTS = {
  hombre: [
    DEFAULT_WEEKLY_SPLITS.hombre,
    {
      lunes: { label: 'Pecho y Brazos', grupos: ['Pecho', 'Brazos'] },
      martes: { label: 'Espalda y Hombro', grupos: ['Espalda', 'Hombro'] },
      miercoles: { label: 'Cuádriceps y Femoral', grupos: ['Cuádriceps', 'Femoral'] },
      jueves: { label: 'Pecho y Brazos', grupos: ['Pecho', 'Brazos'] },
      viernes: { label: 'Espalda y Hombro', grupos: ['Espalda', 'Hombro'] },
      sabado: { label: 'Femoral y Glúteos', grupos: ['Femoral', 'Glúteos'] },
      domingo: { label: 'Cardio y Movilidad', grupos: ['Cardio'] },
    },
    {
      lunes: { label: 'Pecho, Hombro y Tríceps', grupos: ['Pecho', 'Hombro', 'Tríceps'] },
      martes: { label: 'Espalda y Bíceps', grupos: ['Espalda', 'Bíceps'] },
      miercoles: { label: 'Pierna completa', grupos: ['Cuádriceps', 'Femoral', 'Glúteos'] },
      jueves: { label: 'Pecho, Hombro y Tríceps', grupos: ['Pecho', 'Hombro', 'Tríceps'] },
      viernes: { label: 'Espalda y Bíceps', grupos: ['Espalda', 'Bíceps'] },
      sabado: { label: 'Cuádriceps y Femoral', grupos: ['Cuádriceps', 'Femoral'] },
      domingo: { label: 'Cardio y Movilidad', grupos: ['Cardio'] },
    },
  ],
  mujer: [
    DEFAULT_WEEKLY_SPLITS.mujer,
    {
      lunes: { label: 'Cuádriceps y Femoral', grupos: ['Cuádriceps', 'Femoral'] },
      martes: { label: 'Superior (Pecho y Brazos)', grupos: ['Pecho', 'Brazos'] },
      miercoles: { label: 'Glúteos y Cuádriceps', grupos: ['Glúteos', 'Cuádriceps'] },
      jueves: { label: 'Superior (Espalda y Hombro)', grupos: ['Espalda', 'Hombro'] },
      viernes: { label: 'Femoral y Glúteos', grupos: ['Femoral', 'Glúteos'] },
      sabado: { label: 'Glúteos y Cardio', grupos: ['Glúteos', 'Cardio'] },
      domingo: { label: 'Cardio y Movilidad', grupos: ['Cardio'] },
    },
    {
      lunes: { label: 'Glúteos y Cuádriceps', grupos: ['Glúteos', 'Cuádriceps'] },
      martes: { label: 'Superior (Espalda y Hombro)', grupos: ['Espalda', 'Hombro'] },
      miercoles: { label: 'Femoral y Glúteos', grupos: ['Femoral', 'Glúteos'] },
      jueves: { label: 'Superior (Pecho y Brazos)', grupos: ['Pecho', 'Brazos'] },
      viernes: { label: 'Cuádriceps y Femoral', grupos: ['Cuádriceps', 'Femoral'] },
      sabado: { label: 'Femoral y Glúteos', grupos: ['Femoral', 'Glúteos'] },
      domingo: { label: 'Cardio y Movilidad', grupos: ['Cardio'] },
    },
  ],
};

const JS_DAY_TO_KEY = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];

export function getWeekdayKey(date = new Date()) {
  const idx = new Date(date).getDay();
  return JS_DAY_TO_KEY[idx] || 'lunes';
}

export function formatGroupsLabel(grupos = []) {
  const clean = (grupos || []).filter(Boolean);
  if (clean.length === 0) return 'Sin enfoque asignado';
  if (clean.includes('Cuádriceps') && clean.includes('Femoral') && clean.includes('Glúteos')) {
    return 'Pierna completa';
  }
  if (clean.length === 1) return clean[0];
  if (clean.length === 2) return `${clean[0]} y ${clean[1]}`;
  return `${clean.slice(0, -1).join(', ')} y ${clean[clean.length - 1]}`;
}

export function resolveDayPlan({
  sexo = 'hombre',
  dayKey,
  plantillasRutina,
  memberSchedule,
  customGroups,
  rotationIndex = 0,
}) {
  const cleanSexo = sexo === 'mujer' ? 'mujer' : 'hombre';
  const activeDayKey = WEEKDAY_LABELS[dayKey] ? dayKey : getWeekdayKey();
  const dayLabel = WEEKDAY_LABELS[activeDayKey];
  const variants = WEEKLY_ROTATION_VARIANTS[cleanSexo] || WEEKLY_ROTATION_VARIANTS.hombre;
  const cleanRotation = Math.max(0, Number(rotationIndex) || 0) % variants.length;

  const baseSplit = DEFAULT_WEEKLY_SPLITS[cleanSexo]?.[activeDayKey] || {
    label: 'Pecho y Espalda',
    grupos: ['Pecho', 'Espalda'],
  };
  const gymSplit = plantillasRutina?.[cleanSexo]?.[activeDayKey];
  const memberSplit = memberSchedule?.[activeDayKey];

  if (Array.isArray(customGroups) && customGroups.length > 0) {
    return {
      dayKey: activeDayKey,
      dayLabel,
      sexo: cleanSexo,
      grupos: customGroups,
      label: formatGroupsLabel(customGroups),
      source: 'personalizado',
      rotationIndex: cleanRotation,
    };
  }

  if (cleanRotation > 0) {
    const rotSplit = variants[cleanRotation]?.[activeDayKey] || baseSplit;
    return {
      dayKey: activeDayKey,
      dayLabel,
      sexo: cleanSexo,
      grupos: rotSplit.grupos,
      label: rotSplit.label || formatGroupsLabel(rotSplit.grupos),
      source: 'rotacion',
      rotationIndex: cleanRotation,
    };
  }

  if (memberSplit && Array.isArray(memberSplit.grupos) && memberSplit.grupos.length > 0) {
    return {
      dayKey: activeDayKey,
      dayLabel,
      sexo: cleanSexo,
      grupos: memberSplit.grupos,
      label: memberSplit.label || formatGroupsLabel(memberSplit.grupos),
      source: 'socio',
      rotationIndex: 0,
    };
  }

  if (gymSplit && Array.isArray(gymSplit.grupos) && gymSplit.grupos.length > 0) {
    return {
      dayKey: activeDayKey,
      dayLabel,
      sexo: cleanSexo,
      grupos: gymSplit.grupos,
      label: gymSplit.label || formatGroupsLabel(gymSplit.grupos),
      source: 'plantilla_gym',
      rotationIndex: 0,
    };
  }

  return {
    dayKey: activeDayKey,
    dayLabel,
    sexo: cleanSexo,
    grupos: baseSplit.grupos,
    label: baseSplit.label,
    source: 'default',
    rotationIndex: 0,
  };
}

export function machineMatchesSingleGroup(machine, targetGroup) {
  if (!machine || !targetGroup) return false;
  const g = String(machine.grupoMuscular || '').trim();
  const pat = String(machine.patronMovimiento || '').trim();
  const cat = String(machine.category || '').toLowerCase();
  const name = String(machine.name || machine.nombre || '');

  switch (targetGroup) {
    case 'Pecho':
      return g === 'Pecho' || /pecho|press.*banca|peck|inclinado|cristo/i.test(name);
    case 'Espalda':
      return g === 'Espalda' || /espalda|jal[oó]n|remo|dominada|dorsal/i.test(name);
    case 'Hombro':
      return (
        g === 'Hombro' ||
        /hombro|militar|lateral|deltoide|mancuerna/i.test(name) ||
        cat.includes('hombro')
      );
    case 'Brazos':
      return (
        g === 'Brazos' ||
        g === 'Full Body' ||
        /b[ií]cep|tr[ií]cep|polea|mancuerna|scott|predicador/i.test(name) ||
        cat.includes('brazos')
      );
    case 'Tríceps':
      return (
        g === 'Tríceps' ||
        g === 'Brazos' ||
        /tr[ií]cep|fondo|polea|cuerda/i.test(name)
      );
    case 'Bíceps':
      return (
        g === 'Bíceps' ||
        g === 'Brazos' ||
        (/b[ií]cep|scott|predicador|curl|mancuerna/i.test(name) && g !== 'Pierna' && g !== 'Femoral')
      );
    case 'Cuádriceps':
      return (
        g === 'Cuádriceps' ||
        (g === 'Pierna' && pat === 'Dominante Rodilla') ||
        /cu[aá]dricep|hack|prensa|sentadilla|extensi[oó]n/i.test(name) ||
        cat.includes('pierna')
      );
    case 'Femoral':
      return (
        g === 'Femoral' ||
        (g === 'Pierna' && pat === 'Dominante Cadera' && !/abductor|patada/i.test(name)) ||
        /femoral|peso muerto|isquio/i.test(name) ||
        cat.includes('pierna')
      );
    case 'Glúteos':
      return (
        g === 'Glúteos' ||
        /gl[uú]teo|hip thrust|abductor|patada/i.test(name) ||
        cat.includes('glúteo') ||
        cat.includes('gluteo')
      );
    case 'Pierna':
    case 'Pierna completa':
      return (
        g === 'Pierna' ||
        g === 'Cuádriceps' ||
        g === 'Femoral' ||
        g === 'Glúteos' ||
        cat.includes('pierna') ||
        cat.includes('glúteo') ||
        cat.includes('gluteo')
      );
    case 'Cardio':
      return g === 'Cardio' || cat.includes('cardio');
    default:
      return g === targetGroup;
  }
}

export function machineMatchesGroups(machine, targetGroups = []) {
  if (!Array.isArray(targetGroups) || targetGroups.length === 0) return false;
  return targetGroups.some((grp) => machineMatchesSingleGroup(machine, grp));
}

function catalogExerciseMatchesGroups(item, targetGroups = []) {
  if (!item || !Array.isArray(targetGroups) || targetGroups.length === 0) return false;
  const muscle = String(item.muscle_group || item.muscle || '').trim();
  const name = String(item.name || item.nombre || '').trim();
  const cat = String(item.equipment_type || item.category || '').trim();
  const pseudoMachine = {
    name,
    nombre: name,
    grupoMuscular: muscle,
    patronMovimiento: '',
    category: `${cat} ${muscle}`,
  };
  // Verificar explícitamente que el grupo muscular de gym_exercises o catálogo coincida con el día
  const mLow = muscle
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const nLow = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  const isLowerBodyItem =
    /gluteo|pierna|cuadricep|femoral|pantorrilla/.test(mLow) ||
    /hip\s*thrust|patada.*gluteo|abductor|sentadilla|prensa|hack|femoral|extension\s*de\s*cuadriceps/.test(nLow);
  const dayAllowsLowerBody = targetGroups.some((grp) =>
    ['Cuádriceps', 'Femoral', 'Glúteos', 'Pierna', 'Pierna completa', 'Pantorrilla'].includes(grp)
  );
  if (isLowerBodyItem && !dayAllowsLowerBody) {
    return false;
  }
  const isUpperBodyItem =
    /pecho|espalda|hombro|bicep|tricep|brazo/.test(mLow);
  if (isUpperBodyItem && dayAllowsLowerBody && !targetGroups.some((grp) => ['Pecho', 'Espalda', 'Hombro', 'Brazos', 'Bíceps', 'Tríceps'].includes(grp))) {
    return false;
  }

  return targetGroups.some((grp) => {
    if (grp === 'Brazos' && (/bicep|tricep|brazo/.test(mLow))) return true;
    if (grp === 'Glúteos' && /gluteo/.test(mLow)) return true;
    if (grp === 'Cuádriceps' && /cuadricep|pierna/.test(mLow) && !/femoral|gluteo/.test(mLow)) return true;
    if (grp === 'Femoral' && /femoral|isquio/.test(mLow)) return true;
    return machineMatchesSingleGroup(pseudoMachine, grp);
  });
}

const PEAK_SURGE_IDS = new Set(['MAC-01', 'MAC-04', 'MAC-08', 'MAC-09', 'MAC-14']);

export function isMachineOperational(machine) {
  if (!machine) return false;
  if (machine.is_active === false) return false;
  const estado = machine.estado || 'activa';
  return estado === 'activa' && Number(machine.unidadesDisponibles) > 0;
}

export function applyTimeSlotSimulation(machines, timeSlotId = 'pico') {
  const slot = TIME_SLOTS[timeSlotId] || TIME_SLOTS.pico;

  return machines.map((machine) => {
    const base = Number(machine.ocupacionActual ?? machine.ocupacionEstimada) || 0;
    let simulated = base;

    if (timeSlotId === 'valle') {
      simulated = Math.max(8, Math.round(base * slot.multiplier));
    } else if (timeSlotId === 'media') {
      simulated = Math.min(82, Math.max(15, Math.round(base * slot.multiplier + slot.peakOffset)));
    } else {
      const surge = PEAK_SURGE_IDS.has(machine.id) ? 8 : 2;
      simulated = Math.min(98, Math.max(18, Math.round(base + surge)));
    }

    const validStates = new Set(['activa', 'mantenimiento', 'baja']);
    const rawEstado =
      machine.is_active === false && (!machine.estado || machine.estado === 'activa')
        ? 'mantenimiento'
        : machine.estado;
    const estado = validStates.has(rawEstado) ? rawEstado : 'activa';
    const isActive = machine.is_active === false ? false : estado === 'activa';

    return {
      ...machine,
      estado,
      is_active: isActive,
      unidadesTotales: Math.max(1, Number(machine.unidadesTotales ?? machine.unidadesDisponibles ?? 1)),
      alternativaId: machine.alternativaId || '',
      ocupacionBase: base,
      ocupacionActual: simulated,
      estadoOcupacion: deriveMachineStatus(simulated),
    };
  });
}

function getGoalPrescription(goal = 'Hipertrofia', level = 'Intermedio') {
  const g = String(goal).toLowerCase();
  let seriesBase = 4;
  let reps = '8–12 reps';
  let descansoSeg = 75;

  if (g.includes('fuerza')) {
    seriesBase = 5;
    reps = '4–6 reps';
    descansoSeg = 135;
  } else if (g.includes('grasa') || g.includes('peso') || g.includes('bajar') || g.includes('resistencia')) {
    seriesBase = 3;
    reps = '12–15 reps';
    descansoSeg = 45;
  }

  let series = seriesBase;
  if (level === 'Principiante') series = Math.max(2, seriesBase - 1);
  if (level === 'Avanzado') series = seriesBase + 1;

  return { series, reps, descansoSeg };
}

export function getMachineAlternatives(
  currentMachine,
  simulatedMachines,
  limit = 2,
  allowedGroups = null
) {
  if (!currentMachine || !Array.isArray(simulatedMachines)) return [];

  const candidates = simulatedMachines.filter((m) => {
    if (m.id === currentMachine.id || !isMachineOperational(m)) return false;
    if (Array.isArray(allowedGroups) && allowedGroups.length > 0) {
      return machineMatchesGroups(m, allowedGroups);
    }
    return true;
  });

  const scored = candidates
    .map((m) => {
      let matchScore = 0;
      let matchReason = '';

      if (currentMachine.alternativaId && m.id === currentMachine.alternativaId) {
        matchScore += 180;
        matchReason = 'Sustituto configurado';
      } else if (m.patronMovimiento === currentMachine.patronMovimiento) {
        matchScore += 100;
        matchReason = `Mismo patrón (${m.patronMovimiento})`;
      } else if (m.grupoMuscular === currentMachine.grupoMuscular) {
        matchScore += 75;
        matchReason = `Mismo grupo (${m.grupoMuscular})`;
      } else {
        matchScore += 30;
        matchReason = `Enfoque del día (${m.grupoMuscular})`;
      }

      const occupancyBonus = 100 - m.ocupacionActual;
      return {
        machine: m,
        score: matchScore * 2 + occupancyBonus,
        matchReason,
      };
    })
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, limit).map((item) => ({
    ...item.machine,
    matchReason: item.matchReason,
  }));
}

export const BLOCK_TYPE_OPTIONS = [
  { id: 'individual', label: 'Ejercicio individual', exactCount: 1, minCount: 1 },
  { id: 'biserie', label: 'Biserie (2 ejercicios)', exactCount: 2, minCount: 2 },
  { id: 'triserie', label: 'Triserie (3 ejercicios)', exactCount: 3, minCount: 3 },
  { id: 'circuito', label: 'Circuito (4+ ejercicios)', exactCount: null, minCount: 4 },
];

export const BLOCK_TYPE_LABELS = {
  individual: 'Ejercicio individual',
  biserie: 'Biserie',
  triserie: 'Triserie',
  circuito: 'Circuito',
};

/**
 * Resolves a manual Coach routine (with individual/biserie/triserie/circuito blocks)
 * against active operational inventory machines, computing current slot saturation.
 */
export function resolveManualCoachRoutine({
  manualRoutine,
  machines = [],
  timeSlot = 'pico',
  memberName = 'Socio',
  fallbackCoachNombre = 'Osvaldo Sánchez',
}) {
  if (!manualRoutine || !Array.isArray(manualRoutine.bloques) || manualRoutine.bloques.length === 0) {
    return null;
  }

  const simulatedMachines = applyTimeSlotSimulation(machines, timeSlot);
  const simById = new Map(simulatedMachines.map((m) => [m.id, m]));
  const activeDayKey = WEEKDAY_LABELS[manualRoutine.dayKey]
    ? manualRoutine.dayKey
    : getWeekdayKey();
  const dayLabel = WEEKDAY_LABELS[activeDayKey];
  const coachNombre =
    typeof manualRoutine.coachNombre === 'string' && manualRoutine.coachNombre.trim()
      ? manualRoutine.coachNombre.trim()
      : fallbackCoachNombre;

  const exercises = [];
  const resolvedBlocks = [];

  manualRoutine.bloques.forEach((blk, bIdx) => {
    const tipo = BLOCK_TYPE_LABELS[blk.tipo] ? blk.tipo : 'individual';
    const tipoLabel = BLOCK_TYPE_LABELS[tipo];
    const blockLabel = tipo === 'individual' ? tipoLabel : `${tipoLabel} #${bIdx + 1}`;
    const series = Math.max(1, Number(blk.series) || 3);
    const reps = typeof blk.reps === 'string' && blk.reps.trim() ? blk.reps.trim() : '10–12 reps';
    const descansoSeg = Math.max(0, Number(blk.descansoSeg) || 60);

    const blockItems = [];
    (blk.ejercicios || []).forEach((item) => {
      const mId = item.machineId || item.id;
      const foundMachine = simById.get(mId);
      const operational = Boolean(foundMachine && isMachineOperational(foundMachine));
      const enMantenimiento = !operational;
      const machine = foundMachine || {
        id: mId || `MAINT-${bIdx + 1}`,
        nombre: item.nombre || item.ejercicio || 'Equipo asignado',
        grupoMuscular: item.grupoMuscular || 'General',
        patronMovimiento: 'General',
        zona: 'Piso',
        estado: 'mantenimiento',
        is_active: false,
        unidadesDisponibles: 0,
        ocupacionActual: 0,
      };

      const ordenFinal = exercises.length + 1;
      const entry = {
        uid: `MAN-${blk.id || bIdx + 1}-${machine.id}-${ordenFinal}`,
        ordenOriginal: ordenFinal,
        ordenFinal,
        ejercicio: machine.nombre,
        grupoMuscular: machine.grupoMuscular,
        patronMovimiento: machine.patronMovimiento,
        series,
        reps,
        descansoSeg,
        machine,
        enMantenimiento,
        bloqueId: blk.id || `BLK-${bIdx + 1}`,
        bloqueTipo: tipo,
        bloqueLabel: blockLabel,
        wasSubstituted: false,
        wasSaturatedOriginally: false,
        movedInOrder: false,
        orderBadge: enMantenimiento ? 'Equipo en mantenimiento' : blockLabel,
        aiNote: enMantenimiento
          ? 'Equipo en mantenimiento · Solicita equipo alternativo o espera reactivación.'
          : `${blockLabel} · Asignado manualmente por Coach ${coachNombre}.`,
        waitSavedMin: 0,
      };
      exercises.push(entry);
      blockItems.push(entry);
    });

    if (blockItems.length > 0) {
      resolvedBlocks.push({
        id: blk.id || `BLK-${bIdx + 1}`,
        tipo,
        tipoLabel,
        blockLabel,
        series,
        reps,
        descansoSeg,
        ejercicios: blockItems,
      });
    }
  });

  if (exercises.length === 0) return null;

  const totalDurationMin = resolvedBlocks.reduce((acc, blk) => {
    const blockWork = blk.series * (blk.ejercicios.length * 40 + blk.descansoSeg);
    return acc + Math.max(4, Math.round(blockWork / 60));
  }, 0);

  return {
    esManualCoach: true,
    titulo: manualRoutine.titulo || 'Rutina personalizada del Coach',
    coachNombre,
    bloques: resolvedBlocks,
    exercises,
    simulatedMachines,
    dayContext: {
      dayKey: activeDayKey,
      dayLabel,
      sexo: 'custom',
      focusLabel: manualRoutine.titulo || 'Rutina personalizada del Coach',
      grupos: [...new Set(exercises.map((e) => e.grupoMuscular).filter(Boolean))],
    },
    summary: {
      reorderedCount: 0,
      substitutedCount: 0,
      estimatedWaitSavedMin: 0,
      totalDurationMin,
      explanation: `Rutina manual asignada por Coach ${coachNombre}: ${resolvedBlocks.length} bloque(s) y ${exercises.length} estaciones activas.`,
      goal: manualRoutine.titulo || 'Plan del Coach',
      level: 'Personalizado',
      daysPerWeek: 5,
      memberName,
      timeSlot,
    },
  };
}

/**
 * Generates an intelligent anti-saturation routine strictly filtered to the day's
 * configured muscle groups (by gender split, weekday, gym template or member override).
 */
export function generateSmartRoutine({
  machines,
  gymExercises = [],
  timeSlot = 'pico',
  goal = 'Hipertrofia',
  level = 'Intermedio',
  daysPerWeek = 5,
  memberName = 'Socio Invitado',
  sexo = 'hombre',
  dayKey,
  plantillasRutina,
  memberSchedule,
  customGroups,
  rotationIndex = 0,
  coachNombre = 'Osvaldo Sánchez',
}) {
  const simulatedMachines = applyTimeSlotSimulation(machines, timeSlot);
  const availableMachines = simulatedMachines.filter(
    (m) => isMachineOperational(m) && isExerciseEquipmentRecord(m)
  );
  const dayPlan = resolveDayPlan({
    sexo,
    dayKey,
    plantillasRutina,
    memberSchedule,
    customGroups,
    rotationIndex,
  });

  const strictMatching = availableMachines.filter((m) =>
    machineMatchesGroups(m, dayPlan.grupos)
  );

  const prescription = getGoalPrescription(goal, level);
  const desiredCount = level === 'Avanzado' ? 8 : 7;
  const usedMachineIds = new Set();
  const pickedList = [];

  // Pool curado desde public.gym_exercises estrictamente filtrado por grupo muscular del día
  const strictCloudExercises = (Array.isArray(gymExercises) ? gymExercises : []).filter(
    (item) => item && item.is_active !== false && catalogExerciseMatchesGroups(item, dayPlan.grupos)
  );

  if (strictMatching.length === 0 && availableMachines.length === 0) {
    const cleanCatalog = buildGroupedExerciseCatalog(machines);
    const catalogStrict = (cleanCatalog?.all || []).filter((item) =>
      catalogExerciseMatchesGroups(item, dayPlan.grupos)
    );
    const combinedPool = [...strictCloudExercises, ...catalogStrict];
    const seenNames = new Set();
    const dedupedPool = [];
    for (const item of combinedPool) {
      const nKey = String(item?.name || '').trim().toLowerCase();
      if (!nKey || seenNames.has(nKey)) continue;
      seenNames.add(nKey);
      dedupedPool.push(item);
      if (dedupedPool.length >= desiredCount) break;
    }

    const fallbackExercises = dedupedPool.map((item, idx) => ({
      uid: `EX-CAT-${idx + 1}`,
      ordenOriginal: idx + 1,
      ordenFinal: idx + 1,
      ejercicio: item.name,
      grupoMuscular: item.muscle_group || item.muscle || dayPlan.grupos[0] || 'General',
      patronMovimiento: item.equipment_type || item.category || 'Máquina',
      equipment_type: item.equipment_type || item.category || 'Máquina',
      machine_name: item.machine_name || '',
      series: item.category === 'Cardio' ? 1 : prescription.series,
      reps: item.defaultReps || prescription.reps,
      descansoSeg: prescription.descansoSeg,
      machine: {
        id: item.machineId || `CAT-${idx + 1}`,
        nombre: item.name,
        grupoMuscular: item.muscle_group || item.muscle || dayPlan.grupos[0] || 'General',
        zona: item.equipment_type || item.category || 'Máquina',
        estado: 'activa',
        is_active: true,
        ocupacionActual: 25,
      },
      enMantenimiento: false,
      movedInOrder: false,
      wasSubstituted: false,
      aiNote: '',
      orderBadge: 'Orden óptimo',
      estimatedMinutes: 8,
    }));
    return {
      esManualCoach: false,
      coachNombre: coachNombre || 'Osvaldo Sánchez',
      exercises: fallbackExercises,
      simulatedMachines,
      dayContext: {
        dayKey: dayPlan.dayKey,
        dayLabel: dayPlan.dayLabel,
        sexo: dayPlan.sexo,
        focusLabel: dayPlan.label,
        grupos: dayPlan.grupos,
      },
      summary: {
        reorderedCount: 0,
        substitutedCount: 0,
        estimatedWaitSavedMin: 0,
        totalDurationMin: fallbackExercises.length * 8,
        explanation: `Sesión ${dayPlan.label} (${dayPlan.dayLabel}): ${fallbackExercises.length} ejercicios enfocados al grupo del día.`,
        goal,
        level,
        daysPerWeek,
        memberName,
        timeSlot,
      },
    };
  }

  const targetCount = Math.min(desiredCount, Math.max(strictMatching.length, desiredCount));

  // Round-robin across the day's muscle groups picking lowest occupancy operational machines
  let roundIdx = 0;
  let guard = 0;
  while (pickedList.length < strictMatching.length && pickedList.length < targetCount && guard < 40) {
    guard += 1;
    const targetGroup = dayPlan.grupos[roundIdx % dayPlan.grupos.length];
    roundIdx += 1;

    const candidates = strictMatching
      .filter((m) => !usedMachineIds.has(m.id) && machineMatchesSingleGroup(m, targetGroup))
      .sort((a, b) => a.ocupacionActual - b.ocupacionActual);

    const fallbackInDay =
      candidates.length > 0
        ? candidates[0]
        : strictMatching
            .filter((m) => !usedMachineIds.has(m.id))
            .sort((a, b) => a.ocupacionActual - b.ocupacionActual)[0];

    if (!fallbackInDay) break;

    // Check if any saturated/broken machine in same group had a configured alternativaId inside strictMatching
    const saturatedOrBrokenSameGroup = simulatedMachines.find(
      (m) =>
        machineMatchesSingleGroup(m, targetGroup) &&
        (!isMachineOperational(m) || m.ocupacionActual >= 75) &&
        m.alternativaId
    );

    let assignedMachine = fallbackInDay;
    let wasSubstituted = false;
    let waitSavedMin = 0;
    let aiNote = '';

    if (
      saturatedOrBrokenSameGroup &&
      saturatedOrBrokenSameGroup.id !== assignedMachine.id &&
      !usedMachineIds.has(assignedMachine.id)
    ) {
      wasSubstituted = true;
      waitSavedMin = !isMachineOperational(saturatedOrBrokenSameGroup)
        ? 5
        : Math.max(
            5,
            Math.round(
              (saturatedOrBrokenSameGroup.ocupacionActual - assignedMachine.ocupacionActual) / 6
            )
          );
    } else if (assignedMachine.ocupacionActual >= 75) {
      waitSavedMin = 4;
    }

    usedMachineIds.add(assignedMachine.id);

    pickedList.push({
      uid: `EX-${pickedList.length + 1}-${assignedMachine.id}`,
      ordenOriginal: pickedList.length + 1,
      ejercicio: assignedMachine.nombre,
      grupoMuscular: targetGroup,
      patronMovimiento: assignedMachine.patronMovimiento,
      series: assignedMachine.grupoMuscular === 'Cardio' ? 1 : prescription.series,
      reps: assignedMachine.grupoMuscular === 'Cardio' ? '15–20 min' : prescription.reps,
      descansoSeg: assignedMachine.grupoMuscular === 'Cardio' ? 0 : prescription.descansoSeg,
      machine: assignedMachine,
      originalPreferredMachine: saturatedOrBrokenSameGroup || assignedMachine,
      wasSubstituted,
      wasSaturatedOriginally: assignedMachine.ocupacionActual >= 75,
      aiNote,
      waitSavedMin,
    });
  }

  // Completar hasta desiredCount usando exclusivamente ejercicios de public.gym_exercises / catálogo del mismo grupo muscular
  if (pickedList.length < desiredCount) {
    const cleanCatalog = buildGroupedExerciseCatalog(machines);
    const catalogStrict = (cleanCatalog?.all || []).filter((item) =>
      catalogExerciseMatchesGroups(item, dayPlan.grupos)
    );
    const usedNames = new Set(pickedList.map((p) => String(p.ejercicio || '').toLowerCase()));
    const extraPool = [...strictCloudExercises, ...catalogStrict].filter(
      (item) => !usedNames.has(String(item?.name || '').toLowerCase())
    );
    for (const extra of extraPool) {
      if (pickedList.length >= desiredCount) break;
      const exName = String(extra.name || '').trim();
      if (!exName) continue;
      usedNames.add(exName.toLowerCase());
      pickedList.push({
        uid: `EX-SUPP-${pickedList.length + 1}`,
        ordenOriginal: pickedList.length + 1,
        ejercicio: exName,
        grupoMuscular: extra.muscle_group || extra.muscle || dayPlan.grupos[0] || 'General',
        patronMovimiento: extra.equipment_type || extra.category || 'Máquina',
        equipment_type: extra.equipment_type || extra.category || 'Máquina',
        machine_name: extra.machine_name || '',
        series: prescription.series,
        reps: extra.defaultReps || prescription.reps,
        descansoSeg: prescription.descansoSeg,
        machine: {
          id: extra.machineId || `SUPP-${pickedList.length + 1}`,
          nombre: exName,
          grupoMuscular: extra.muscle_group || extra.muscle || dayPlan.grupos[0] || 'General',
          zona: extra.equipment_type || extra.category || 'Máquina',
          estado: 'activa',
          is_active: true,
          ocupacionActual: 20,
        },
        originalPreferredMachine: null,
        wasSubstituted: false,
        wasSaturatedOriginally: false,
        aiNote: '',
        waitSavedMin: 0,
      });
    }
  }

  // Final anti-saturation sort: lowest occupancy stations first, >=75% at end
  const reordered = [...pickedList].sort((a, b) => {
    const aSat = a.machine.ocupacionActual >= 75 ? 1 : 0;
    const bSat = b.machine.ocupacionActual >= 75 ? 1 : 0;
    if (aSat !== bSat) return aSat - bSat;
    if (a.machine.ocupacionActual !== b.machine.ocupacionActual) {
      return a.machine.ocupacionActual - b.machine.ocupacionActual;
    }
    return a.ordenOriginal - b.ordenOriginal;
  });

  let reorderedCount = 0;
  let substitutedCount = 0;
  let estimatedWaitSavedMin = 0;
  let totalDurationMin = 0;

  const finalExercises = reordered.map((item, finalIndex) => {
    const ordenFinal = finalIndex + 1;
    const movedInOrder = ordenFinal !== item.ordenOriginal;
    if (movedInOrder) reorderedCount += 1;
    if (item.wasSubstituted) substitutedCount += 1;
    estimatedWaitSavedMin += item.waitSavedMin + (movedInOrder ? 3 : 0);

    const execTime =
      item.machine.grupoMuscular === 'Cardio'
        ? 18
        : Math.round((item.series * (item.descansoSeg + 45)) / 60);
    totalDurationMin += execTime;

    return {
      ...item,
      ordenFinal,
      movedInOrder,
      orderBadge: item.wasSubstituted
        ? 'Sustitución IA Anti-Espera'
        : movedInOrder
        ? `Reordenado (#${item.ordenOriginal} → #${ordenFinal})`
        : 'Orden óptimo',
      estimatedMinutes: execTime,
    };
  });

  const slotLabel = (TIME_SLOTS[timeSlot] || TIME_SLOTS.pico).label;
  return {
    esManualCoach: false,
    coachNombre: coachNombre || 'Osvaldo Sánchez',
    exercises: finalExercises,
    simulatedMachines,
    dayContext: {
      dayKey: dayPlan.dayKey,
      dayLabel: dayPlan.dayLabel,
      sexo: dayPlan.sexo,
      focusLabel: dayPlan.label,
      grupos: dayPlan.grupos,
    },
    summary: {
      reorderedCount,
      substitutedCount,
      estimatedWaitSavedMin,
      totalDurationMin,
      explanation: `Enfoque ${dayPlan.label} (${dayPlan.dayLabel} · ${slotLabel}): ${finalExercises.length} aparatos activos filtrados sin mezclar otros grupos.`,
      goal,
      level,
      daysPerWeek,
      memberName,
      timeSlot,
    },
  };
}

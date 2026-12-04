import { AppError } from './errors.js';

export const TIME_SLOTS = {
  valle: {
    id: 'valle',
    label: 'Hora Valle (10:00 AM)',
    multiplier: 0.45,
    offset: 0,
  },
  media: {
    id: 'media',
    label: 'Demanda Media (14:00 PM)',
    multiplier: 0.8,
    offset: 5,
  },
  pico: {
    id: 'pico',
    label: 'Hora Pico (18:30 PM)',
    multiplier: 1.0,
    offset: 8,
  },
};

export const WEEKDAY_LABELS = {
  lunes: 'Lunes',
  martes: 'Martes',
  miercoles: 'Miércoles',
  jueves: 'Jueves',
  viernes: 'Viernes',
  sabado: 'Sábado',
  domingo: 'Domingo',
};

const JS_DAY_TO_KEY = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];

export const DEFAULT_WEEKLY_SPLITS = {
  hombre: {
    lunes: { label: 'Pecho y Espalda', grupos: ['Pecho', 'Espalda'] },
    martes: { label: 'Hombro y Brazos', grupos: ['Hombro', 'Brazos'] },
    miercoles: { label: 'Pierna completa', grupos: ['Cuádriceps', 'Femoral', 'Glúteos'] },
    jueves: { label: 'Pecho y Espalda', grupos: ['Pecho', 'Espalda'] },
    viernes: { label: 'Hombro y Brazos', grupos: ['Hombro', 'Brazos'] },
    sabado: { label: 'Pierna completa', grupos: ['Cuádriceps', 'Femoral', 'Glúteos'] },
    domingo: { label: 'Cardio y Movilidad', grupos: ['Cardio'] },
  },
  mujer: {
    lunes: { label: 'Femoral y Glúteos', grupos: ['Femoral', 'Glúteos'] },
    martes: { label: 'Superior (Pecho y Brazos)', grupos: ['Pecho', 'Brazos'] },
    miercoles: { label: 'Femoral y Cuádriceps', grupos: ['Femoral', 'Cuádriceps'] },
    jueves: { label: 'Superior (Espalda y Brazos)', grupos: ['Espalda', 'Brazos'] },
    viernes: { label: 'Femoral y Glúteos', grupos: ['Femoral', 'Glúteos'] },
    sabado: { label: 'Glúteos y Cardio', grupos: ['Glúteos', 'Cardio'] },
    domingo: { label: 'Cardio y Movilidad', grupos: ['Cardio'] },
  },
};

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

export function getWeekdayKey(date = new Date()) {
  return JS_DAY_TO_KEY[new Date(date).getDay()] || 'lunes';
}

export function inferCurrentTimeSlot(date = new Date()) {
  const hour = date.getHours();
  if (hour >= 17 && hour <= 21) return 'pico';
  if (hour >= 6 && hour <= 9) return 'media';
  if (hour >= 12 && hour <= 16) return 'media';
  return 'valle';
}

export function isMachineOperational(machine) {
  if (!machine) return false;
  const estadoOk = machine.estado ? machine.estado === 'activa' : machine.activa !== false;
  return estadoOk && (Number(machine.unidadesDisponibles) || 0) > 0;
}

export function computeMachineSaturation(machine, timeSlotId = 'pico') {
  const slot = TIME_SLOTS[timeSlotId] || TIME_SLOTS.pico;
  const base = Number(machine.ocupacionEstimada) || 0;
  let adjusted = base;

  if (timeSlotId === 'valle') {
    adjusted = Math.max(10, Math.round(base * slot.multiplier));
  } else if (timeSlotId === 'media') {
    adjusted = Math.min(85, Math.max(15, Math.round(base * slot.multiplier + slot.offset)));
  } else {
    adjusted = Math.min(98, Math.max(18, Math.round(base + slot.offset)));
  }

  return {
    ...machine,
    estado: machine.estado || (machine.activa === false ? 'mantenimiento' : 'activa'),
    ocupacionEstimada: adjusted,
    estadoOcupacion: adjusted >= 75 ? 'saturada' : adjusted >= 50 ? 'alta_demanda' : 'disponible',
  };
}

export function machineMatchesSingleGroup(machine, targetGroup) {
  if (!machine || !targetGroup) return false;
  const g = String(machine.grupoMuscular || '').trim();
  const pat = String(machine.patronMovimiento || '').trim();
  const name = String(machine.nombre || '');

  switch (targetGroup) {
    case 'Pecho':
      return g === 'Pecho';
    case 'Espalda':
      return g === 'Espalda';
    case 'Hombro':
      return g === 'Hombro' || machine.id === 'MAC-10';
    case 'Brazos':
      return g === 'Brazos' || machine.id === 'MAC-09' || machine.id === 'MAC-10';
    case 'Tríceps':
      return (
        g === 'Tríceps' ||
        machine.id === 'MAC-20' ||
        /tr[ií]cep|fondo/i.test(name) ||
        machine.id === 'MAC-09'
      );
    case 'Bíceps':
      return (
        g === 'Bíceps' ||
        machine.id === 'MAC-19' ||
        (/b[ií]cep|scott/i.test(name) && g !== 'Pierna' && g !== 'Femoral') ||
        machine.id === 'MAC-10'
      );
    case 'Cuádriceps':
      return g === 'Cuádriceps' || (g === 'Pierna' && pat === 'Dominante Rodilla');
    case 'Femoral':
      return (
        g === 'Femoral' ||
        (g === 'Pierna' && pat === 'Dominante Cadera' && !/abductor|patada/i.test(name))
      );
    case 'Glúteos':
      return (
        g === 'Glúteos' ||
        machine.id === 'MAC-08' ||
        machine.id === 'MAC-23' ||
        /gl[uú]teo|hip thrust|abductor/i.test(name)
      );
    case 'Pierna':
    case 'Pierna completa':
      return g === 'Pierna' || g === 'Cuádriceps' || g === 'Femoral' || g === 'Glúteos';
    case 'Cardio':
      return g === 'Cardio';
    default:
      return g === targetGroup;
  }
}

export function machineMatchesGroups(machine, targetGroups = []) {
  return Array.isArray(targetGroups) && targetGroups.some((g) => machineMatchesSingleGroup(machine, g));
}

function normalizeGoalKey(rawGoal = 'hipertrofia') {
  const g = String(rawGoal).toLowerCase().trim();
  if (g.includes('fuerza')) return 'fuerza';
  if (g.includes('grasa') || g.includes('peso') || g.includes('bajar') || g.includes('perdida') || g.includes('pérdida')) {
    return 'perdida_grasa';
  }
  return 'hipertrofia';
}

export const BLOCK_TYPE_LABELS = {
  individual: 'Ejercicio individual',
  biserie: 'Biserie',
  triserie: 'Triserie',
  circuito: 'Circuito',
};

export function buildManualCoachRoutine({
  manualRoutine,
  machines = [],
  franjaHoraria,
  fallbackCoachNombre = 'Coach Principal',
}) {
  if (!manualRoutine || !Array.isArray(manualRoutine.bloques) || manualRoutine.bloques.length === 0) {
    return null;
  }

  const activeSlot = TIME_SLOTS[franjaHoraria] ? franjaHoraria : inferCurrentTimeSlot();
  const simById = new Map(
    machines.map((m) => [m.id, computeMachineSaturation(m, activeSlot)])
  );

  const dayKey = WEEKDAY_LABELS[manualRoutine.dayKey] ? manualRoutine.dayKey : getWeekdayKey();
  const dayLabel = WEEKDAY_LABELS[dayKey];
  const coachNombre =
    typeof manualRoutine.coachNombre === 'string' && manualRoutine.coachNombre.trim()
      ? manualRoutine.coachNombre.trim()
      : fallbackCoachNombre;

  const resolvedBlocks = [];
  const ejercicios = [];

  manualRoutine.bloques.forEach((blk, blkIdx) => {
    const tipo = BLOCK_TYPE_LABELS[blk.tipo] ? blk.tipo : 'individual';
    const tipoLabel = BLOCK_TYPE_LABELS[tipo];
    const blockLabel = tipo === 'individual' ? tipoLabel : `${tipoLabel} #${blkIdx + 1}`;
    const series = Math.max(1, Number(blk.series) || 3);
    const reps = typeof blk.reps === 'string' && blk.reps.trim() ? blk.reps.trim() : '10-12';
    const descansoSeg = Math.max(0, Number(blk.descansoSeg) || 60);

    const activeItems = [];
    (blk.ejercicios || []).forEach((item) => {
      const mId = item.machineId || item.id;
      const machine = simById.get(mId);
      if (!machine || !isMachineOperational(machine)) return;

      const ordenFinal = ejercicios.length + 1;
      const entry = {
        ordenOriginal: ordenFinal,
        ordenFinal,
        reordenado: false,
        ejercicio: machine.nombre,
        grupoMuscular: machine.grupoMuscular,
        patronMovimiento: machine.patronMovimiento,
        series,
        reps,
        descansoSeg,
        maquinaId: machine.id,
        maquinaNombre: machine.nombre,
        zona: machine.zona,
        ocupacionEstimada: machine.ocupacionEstimada,
        estadoMaquina: machine.estadoOcupacion,
        fueSustituida: false,
        bloqueId: blk.id || `BLK-${blkIdx + 1}`,
        bloqueTipo: tipo,
        bloqueLabel: blockLabel,
        motivoIA: `Asignado por Coach (${blockLabel})`,
      };
      ejercicios.push(entry);
      activeItems.push(entry);
    });

    if (activeItems.length > 0) {
      resolvedBlocks.push({
        id: blk.id || `BLK-${blkIdx + 1}`,
        tipo,
        tipoLabel,
        blockLabel,
        series,
        reps,
        descansoSeg,
        ejercicios: activeItems,
      });
    }
  });

  if (ejercicios.length === 0) return null;

  return {
    esManualCoach: true,
    rutinaId: manualRoutine.id || null,
    titulo: manualRoutine.titulo || 'Rutina personalizada del Coach',
    coachNombre,
    franjaHoraria: activeSlot,
    franjaHorariaLabel: TIME_SLOTS[activeSlot].label,
    diaSemana: dayKey,
    diaLabel: dayLabel,
    enfoqueDia: manualRoutine.titulo || 'Rutina personalizada del Coach',
    gruposDia: [...new Set(ejercicios.map((e) => e.grupoMuscular).filter(Boolean))],
    bloques: resolvedBlocks,
    reordenados: 0,
    sustituidos: 0,
    minutosAhorradosEstimados: 0,
    ejercicios,
  };
}

export function generateAntiSaturationRoutine({
  machines = [],
  objetivo = 'hipertrofia',
  nivel = 'intermedio',
  franjaHoraria,
  sexo = 'hombre',
  diaSemana,
  plantillasRutina,
  memberSchedule,
  gruposDia,
  rotationIndex = 0,
  coachNombre = 'Coach Principal',
}) {
  const activeSlot = TIME_SLOTS[franjaHoraria] ? franjaHoraria : inferCurrentTimeSlot();
  const allSimulated = machines.map((m) => computeMachineSaturation(m, activeSlot));
  const simMachines = allSimulated.filter((m) => isMachineOperational(m));

  if (simMachines.length === 0) {
    throw new AppError(
      'No hay máquinas activas disponibles en el catálogo del gimnasio.',
      400,
      'NO_ACTIVE_MACHINES'
    );
  }

  const cleanSexo = sexo === 'mujer' ? 'mujer' : 'hombre';
  const dayKey = WEEKDAY_LABELS[diaSemana] ? diaSemana : getWeekdayKey();
  const dayLabel = WEEKDAY_LABELS[dayKey];
  const variants = WEEKLY_ROTATION_VARIANTS[cleanSexo] || WEEKLY_ROTATION_VARIANTS.hombre;
  const cleanRot = Math.max(0, Number(rotationIndex) || 0) % variants.length;

  const baseSplit = DEFAULT_WEEKLY_SPLITS[cleanSexo][dayKey];
  const gymSplit = plantillasRutina?.[cleanSexo]?.[dayKey];
  const memberSplit = memberSchedule?.[dayKey];
  const rotatedSplit = cleanRot > 0 ? variants[cleanRot]?.[dayKey] : null;

  const targetGroups =
    Array.isArray(gruposDia) && gruposDia.length > 0
      ? gruposDia
      : rotatedSplit?.grupos?.length
      ? rotatedSplit.grupos
      : memberSplit?.grupos?.length
      ? memberSplit.grupos
      : gymSplit?.grupos?.length
      ? gymSplit.grupos
      : baseSplit.grupos;

  const focusLabel =
    Array.isArray(gruposDia) && gruposDia.length > 0
      ? gruposDia.join(' y ')
      : rotatedSplit?.label || memberSplit?.label || gymSplit?.label || baseSplit.label;

  const strictPool = simMachines.filter((m) => machineMatchesGroups(m, targetGroups));
  if (strictPool.length === 0) {
    throw new AppError(
      `No hay máquinas activas para ${focusLabel} (${targetGroups.join(', ')}).`,
      400,
      'NO_MATCHING_MACHINES'
    );
  }

  const goalKey = normalizeGoalKey(objetivo);
  const levelOffset =
    String(nivel).toLowerCase() === 'principiante'
      ? -1
      : String(nivel).toLowerCase() === 'avanzado'
      ? 1
      : 0;

  const seriesBase = goalKey === 'fuerza' ? 5 : goalKey === 'perdida_grasa' ? 3 : 4;
  const reps = goalKey === 'fuerza' ? '4-6' : goalKey === 'perdida_grasa' ? '12-15' : '8-12';
  const descansoSeg = goalKey === 'fuerza' ? 135 : goalKey === 'perdida_grasa' ? 45 : 75;

  let reorderedCount = 0;
  let substitutedCount = 0;
  let savedMinutes = 0;
  const usedMachineIds = new Set();
  const drafted = [];
  const targetCount = Math.min(6, strictPool.length);

  let idx = 0;
  let guard = 0;
  while (drafted.length < targetCount && guard < 40) {
    guard += 1;
    const targetGroup = targetGroups[idx % targetGroups.length];
    idx += 1;

    const candidates = strictPool
      .filter((m) => !usedMachineIds.has(m.id) && machineMatchesSingleGroup(m, targetGroup))
      .sort((a, b) => a.ocupacionEstimada - b.ocupacionEstimada);

    const chosen =
      candidates[0] ||
      strictPool
        .filter((m) => !usedMachineIds.has(m.id))
        .sort((a, b) => a.ocupacionEstimada - b.ocupacionEstimada)[0];

    if (!chosen) break;
    usedMachineIds.add(chosen.id);

    const brokenOrBusy = allSimulated.find(
      (m) =>
        machineMatchesSingleGroup(m, targetGroup) &&
        (!isMachineOperational(m) || m.ocupacionEstimada >= 75) &&
        m.id !== chosen.id
    );
    const fueSustituida = Boolean(brokenOrBusy);
    if (fueSustituida) {
      substitutedCount += 1;
      savedMinutes += 5;
    }

    drafted.push({
      ordenOriginal: drafted.length + 1,
      ejercicio: chosen.nombre,
      grupoMuscular: targetGroup,
      patronMovimiento: chosen.patronMovimiento,
      series: Math.max(2, seriesBase + levelOffset),
      reps,
      descansoSeg,
      maquinaId: chosen.id,
      maquinaNombre: chosen.nombre,
      zona: chosen.zona,
      ocupacionEstimada: chosen.ocupacionEstimada,
      estadoMaquina: chosen.estadoOcupacion,
      fueSustituida,
      motivoIA: brokenOrBusy
        ? `Priorizamos ${chosen.nombre} (${chosen.ocupacionEstimada}%) dentro de ${targetGroup}.`
        : `Estación óptima para ${targetGroup} (${chosen.ocupacionEstimada}%).`,
    });
  }

  const ordered = [...drafted].sort((a, b) => a.ocupacionEstimada - b.ocupacionEstimada);
  const ejercicios = ordered.map((item, i) => {
    const ordenFinal = i + 1;
    const reordenado = ordenFinal !== item.ordenOriginal;
    if (reordenado) {
      reorderedCount += 1;
      savedMinutes += 3;
    }
    return { ...item, ordenFinal, reordenado };
  });

  return {
    esManualCoach: false,
    coachNombre: coachNombre || 'Coach Principal',
    franjaHoraria: activeSlot,
    franjaHorariaLabel: TIME_SLOTS[activeSlot].label,
    diaSemana: dayKey,
    diaLabel: dayLabel,
    sexo: cleanSexo,
    enfoqueDia: focusLabel,
    gruposDia: targetGroups,
    objetivo: goalKey,
    nivel,
    reordenados: reorderedCount,
    sustituidos: substitutedCount,
    minutosAhorradosEstimados: Math.max(4, savedMinutes),
    ejercicios,
  };
}

export function findSwapAlternatives({
  machines = [],
  maquinaActualId,
  franjaHoraria,
  limit = 2,
  gruposDia = null,
}) {
  const activeSlot = TIME_SLOTS[franjaHoraria] ? franjaHoraria : inferCurrentTimeSlot();
  const allSimulated = machines.map((m) => computeMachineSaturation(m, activeSlot));

  const current = allSimulated.find((m) => m.id === maquinaActualId);
  if (!current) {
    throw new AppError(`Máquina no encontrada: ${maquinaActualId}`, 404, 'MACHINE_NOT_FOUND');
  }

  const simMachines = allSimulated.filter((m) => {
    if (!isMachineOperational(m) || m.id === current.id) return false;
    if (Array.isArray(gruposDia) && gruposDia.length > 0) {
      return machineMatchesGroups(m, gruposDia);
    }
    return true;
  });

  const candidates = simMachines
    .map((m) => {
      let score = 0;
      let motivo = `Alternativa libre (${m.grupoMuscular})`;

      if (current.alternativaId && m.id === current.alternativaId) {
        score += 180;
        motivo = 'Alternativa directa configurada';
      } else if (m.patronMovimiento === current.patronMovimiento) {
        score += 120;
        motivo = `Mismo patrón (${m.patronMovimiento})`;
      } else if (m.grupoMuscular === current.grupoMuscular) {
        score += 80;
        motivo = `Mismo grupo (${m.grupoMuscular})`;
      }

      score += 100 - m.ocupacionEstimada;
      return { ...m, score, motivo };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return {
    franjaHoraria: activeSlot,
    maquinaActual: current,
    alternativas: candidates.map(({ score, ...rest }) => rest),
  };
}

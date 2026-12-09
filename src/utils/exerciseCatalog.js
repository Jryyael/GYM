import { normalizeText } from './memberEnrich.js';

export const EXERCISE_GROUP_MACHINES = 'Máquinas';
export const EXERCISE_GROUP_FREE_WEIGHTS = 'Peso libre';
export const EXERCISE_GROUP_CALISTHENICS = 'Calistenia / Sin equipo';

export const EXERCISE_GROUPS = [
  EXERCISE_GROUP_MACHINES,
  EXERCISE_GROUP_FREE_WEIGHTS,
  EXERCISE_GROUP_CALISTHENICS,
];

const NON_EXERCISE_EQUIPMENT_RE =
  /(\brack\s*(de|para)?\s*(mancuernas?|discos?|pesas?|barras?|kettlebells?)\b|\bportamancuernas?\b|\bporta\s*mancuernas?\b|\bportadiscos?\b|\bporta\s*discos?\b|\bsoportes?\b|\btapetes?\b|\bcolchonetas?\b|\bespejos?\b|\bcasilleros?\b|\blockers?\b|\bestantes?\b|\bbanca\s*porta\b|\borganizador(es)?\b|\bbebederos?\b|\bdispensador(es)?\b)/i;

const FREE_WEIGHT_KEYWORDS_RE =
  /\b(mancuerna|mancuernas|barra|barras|barra\s*z|kettlebell|pesa\s*rusa|disco|discos|peso\s*libre|banco\s*plano|banco\s*inclinado|banco\s*declinado|curl\s*con\s*mancuernas|press\s*inclinado\s*con\s*mancuernas|press\s*con\s*barra)\b/i;

export const PRELOADED_FREE_WEIGHT_EXERCISES = [
  {
    key: 'fw-press-inclinado-mancuernas',
    name: 'Press inclinado con mancuernas',
    category: EXERCISE_GROUP_FREE_WEIGHTS,
    muscle: 'Pecho',
    notes: 'Rango controlado · Escápulas retraídas',
    defaultSeries: '4',
    defaultReps: '10',
    defaultRest: '75s',
  },
  {
    key: 'fw-press-plano-barra',
    name: 'Press plano con barra',
    category: EXERCISE_GROUP_FREE_WEIGHTS,
    muscle: 'Pecho',
    notes: 'Agarre firme al ancho de hombros',
    defaultSeries: '4',
    defaultReps: '8-10',
    defaultRest: '90s',
  },
  {
    key: 'fw-sentadilla-barra',
    name: 'Sentadilla con barra',
    category: EXERCISE_GROUP_FREE_WEIGHTS,
    muscle: 'Pierna',
    notes: 'Profundidad controlada y core activo',
    defaultSeries: '4',
    defaultReps: '8-10',
    defaultRest: '90s',
  },
  {
    key: 'fw-peso-muerto-barra',
    name: 'Peso muerto rumano con barra',
    category: EXERCISE_GROUP_FREE_WEIGHTS,
    muscle: 'Pierna / Femoral',
    notes: 'Bisagra de cadera, espalda neutra',
    defaultSeries: '4',
    defaultReps: '8-10',
    defaultRest: '90s',
  },
  {
    key: 'fw-remo-barra',
    name: 'Remo con barra',
    category: EXERCISE_GROUP_FREE_WEIGHTS,
    muscle: 'Espalda',
    notes: 'Tracción hacia el abdomen bajo',
    defaultSeries: '4',
    defaultReps: '10-12',
    defaultRest: '75s',
  },
  {
    key: 'fw-remo-mancuerna',
    name: 'Remo unilateral con mancuerna',
    category: EXERCISE_GROUP_FREE_WEIGHTS,
    muscle: 'Espalda',
    notes: 'Codo pegado al torso',
    defaultSeries: '3',
    defaultReps: '12 c/brazo',
    defaultRest: '60s',
  },
  {
    key: 'fw-press-militar-mancuernas',
    name: 'Press militar con mancuernas',
    category: EXERCISE_GROUP_FREE_WEIGHTS,
    muscle: 'Hombro',
    notes: 'Empuje vertical sin arquear lumbar',
    defaultSeries: '4',
    defaultReps: '10',
    defaultRest: '75s',
  },
  {
    key: 'fw-elevaciones-laterales',
    name: 'Elevaciones laterales con mancuernas',
    category: EXERCISE_GROUP_FREE_WEIGHTS,
    muscle: 'Hombro',
    notes: 'Subida controlada hasta paralelo',
    defaultSeries: '4',
    defaultReps: '12-15',
    defaultRest: '45s',
  },
  {
    key: 'fw-curl-mancuernas',
    name: 'Curl de bíceps con mancuernas',
    category: EXERCISE_GROUP_FREE_WEIGHTS,
    muscle: 'Brazos',
    notes: 'Sin balanceo de torso',
    defaultSeries: '3',
    defaultReps: '12',
    defaultRest: '60s',
  },
  {
    key: 'fw-curl-barra-z',
    name: 'Curl de bíceps con barra Z',
    category: EXERCISE_GROUP_FREE_WEIGHTS,
    muscle: 'Brazos',
    notes: 'Contracción 1s arriba',
    defaultSeries: '3',
    defaultReps: '10-12',
    defaultRest: '60s',
  },
  {
    key: 'fw-hip-thrust-barra',
    name: 'Hip Thrust con barra',
    category: EXERCISE_GROUP_FREE_WEIGHTS,
    muscle: 'Glúteo',
    notes: 'Pausa arriba contrayendo glúteo',
    defaultSeries: '4',
    defaultReps: '10-12',
    defaultRest: '90s',
  },
  {
    key: 'fw-copa-triceps',
    name: 'Extensión de tríceps con mancuerna (Copa)',
    category: EXERCISE_GROUP_FREE_WEIGHTS,
    muscle: 'Brazos',
    notes: 'Codos cerrados',
    defaultSeries: '3',
    defaultReps: '12',
    defaultRest: '60s',
  },
];

export const PRELOADED_CALISTHENICS_EXERCISES = [
  {
    key: 'cal-lagartijas',
    name: 'Lagartijas / Flexiones',
    category: EXERCISE_GROUP_CALISTHENICS,
    muscle: 'Pecho',
    notes: 'Peso corporal · Core firme',
    defaultSeries: '3',
    defaultReps: '15',
    defaultRest: '45s',
  },
  {
    key: 'cal-abdominales',
    name: 'Abdominales / Crunch',
    category: EXERCISE_GROUP_CALISTHENICS,
    muscle: 'Abdomen',
    notes: 'Controlado sin jalar el cuello',
    defaultSeries: '4',
    defaultReps: '20',
    defaultRest: '45s',
  },
  {
    key: 'cal-plancha',
    name: 'Plancha (Plank)',
    category: EXERCISE_GROUP_CALISTHENICS,
    muscle: 'Abdomen',
    notes: 'Isométrico · Core apretado',
    defaultSeries: '3',
    defaultReps: '45 seg',
    defaultRest: '45s',
  },
  {
    key: 'cal-dominadas',
    name: 'Dominadas',
    category: EXERCISE_GROUP_CALISTHENICS,
    muscle: 'Espalda',
    notes: 'Barra fija · Rango completo',
    defaultSeries: '4',
    defaultReps: '8-10',
    defaultRest: '75s',
  },
  {
    key: 'cal-fondos',
    name: 'Fondos en paralelas',
    category: EXERCISE_GROUP_CALISTHENICS,
    muscle: 'Pecho / Tríceps',
    notes: 'Controlado hasta 90° de codo',
    defaultSeries: '4',
    defaultReps: '12',
    defaultRest: '60s',
  },
  {
    key: 'cal-sentadilla-libre',
    name: 'Sentadilla libre',
    category: EXERCISE_GROUP_CALISTHENICS,
    muscle: 'Pierna',
    notes: 'Peso corporal · Rodillas alineadas',
    defaultSeries: '4',
    defaultReps: '15',
    defaultRest: '45s',
  },
  {
    key: 'cal-desplantes',
    name: 'Desplantes / Zancadas',
    category: EXERCISE_GROUP_CALISTHENICS,
    muscle: 'Pierna / Glúteo',
    notes: 'Alternando piernas con control',
    defaultSeries: '3',
    defaultReps: '12 c/pierna',
    defaultRest: '60s',
  },
  {
    key: 'cal-burpees',
    name: 'Burpees',
    category: EXERCISE_GROUP_CALISTHENICS,
    muscle: 'Metabólico / Cardio',
    notes: 'Ritmo continuo',
    defaultSeries: '4',
    defaultReps: '12',
    defaultRest: '45s',
  },
  {
    key: 'cal-escaladores',
    name: 'Escaladores (Mountain Climbers)',
    category: EXERCISE_GROUP_CALISTHENICS,
    muscle: 'Abdomen / Cardio',
    notes: 'Cadera estable',
    defaultSeries: '3',
    defaultReps: '30 seg',
    defaultRest: '30s',
  },
  {
    key: 'cal-elevacion-piernas',
    name: 'Elevación de piernas colgado',
    category: EXERCISE_GROUP_CALISTHENICS,
    muscle: 'Abdomen',
    notes: 'Sin balanceo lumbar',
    defaultSeries: '3',
    defaultReps: '12-15',
    defaultRest: '45s',
  },
];

export const PRELOADED_FALLBACK_MACHINES = [
  {
    key: 'mac-prensa-45',
    name: 'Prensa de pierna 45°',
    category: EXERCISE_GROUP_MACHINES,
    muscle: 'Pierna',
    notes: 'Empuje uniforme con pies completos',
    defaultSeries: '4',
    defaultReps: '12',
    defaultRest: '75s',
  },
  {
    key: 'mac-jalon-pecho',
    name: 'Jalón al pecho en polea',
    category: EXERCISE_GROUP_MACHINES,
    muscle: 'Espalda',
    notes: 'Retracción escapular antes de jalar',
    defaultSeries: '4',
    defaultReps: '10-12',
    defaultRest: '60s',
  },
  {
    key: 'mac-remo-polea',
    name: 'Remo sentado en polea baja',
    category: EXERCISE_GROUP_MACHINES,
    muscle: 'Espalda',
    notes: 'Pecho erguido, aprieta espalda 1s',
    defaultSeries: '4',
    defaultReps: '12',
    defaultRest: '60s',
  },
  {
    key: 'mac-chest-press',
    name: 'Press de pecho en máquina',
    category: EXERCISE_GROUP_MACHINES,
    muscle: 'Pecho',
    notes: 'Control excéntrico',
    defaultSeries: '4',
    defaultReps: '10-12',
    defaultRest: '75s',
  },
  {
    key: 'mac-extension-cuadriceps',
    name: 'Extensión de cuádriceps',
    category: EXERCISE_GROUP_MACHINES,
    muscle: 'Pierna',
    notes: 'Extensión completa controlada',
    defaultSeries: '4',
    defaultReps: '12-15',
    defaultRest: '60s',
  },
  {
    key: 'mac-curl-femoral',
    name: 'Curl femoral en máquina',
    category: EXERCISE_GROUP_MACHINES,
    muscle: 'Pierna / Femoral',
    notes: 'Sin despegar cadera del banco',
    defaultSeries: '4',
    defaultReps: '12',
    defaultRest: '60s',
  },
  {
    key: 'mac-pectoral-fly',
    name: 'Aperturas en máquina (Peck Deck)',
    category: EXERCISE_GROUP_MACHINES,
    muscle: 'Pecho',
    notes: 'Codos semiflexionados',
    defaultSeries: '3',
    defaultReps: '12-15',
    defaultRest: '60s',
  },
  {
    key: 'mac-caminadora-cardio',
    name: 'Caminadora / Remo Cardio',
    category: EXERCISE_GROUP_MACHINES,
    muscle: 'Cardio',
    notes: 'Ritmo moderado o intervalos',
    defaultSeries: '1',
    defaultReps: '15 min',
    defaultRest: '0s',
  },
];

/**
 * Filtra mobiliario y accesorios que no son ejercicios (`is_exercise === false` o
 * nombres como "rack de mancuernas", soportes, tapetes, espejos, casilleros, etc.).
 */
export function isExerciseEquipmentRecord(machine) {
  if (!machine || typeof machine !== 'object') return false;
  if (
    machine.is_exercise === false ||
    machine.is_exercise === 'false' ||
    machine.is_exercise === 0 ||
    machine.is_exercise === '0'
  ) {
    return false;
  }
  const cleanName = String(machine.name || machine.nombre || '').trim();
  if (!cleanName) return false;
  if (NON_EXERCISE_EQUIPMENT_RE.test(cleanName)) return false;
  return true;
}

function resolveCatalogGroupForMachine(machine) {
  const cat = normalizeText(machine.category || '');
  const name = normalizeText(machine.name || machine.nombre || '');
  if (cat.includes('calisten') || cat.includes('funcional') || cat.includes('sin equipo')) {
    return EXERCISE_GROUP_CALISTHENICS;
  }
  if (cat.includes('peso libre') || cat.includes('mancuerna') || FREE_WEIGHT_KEYWORDS_RE.test(name)) {
    return EXERCISE_GROUP_FREE_WEIGHTS;
  }
  return EXERCISE_GROUP_MACHINES;
}

/**
 * Agrupa el catálogo real desde `public.gym_machines` filtrado en:
 * `Máquinas`, `Peso libre` y `Calistenia / Sin equipo`.
 */
export function buildGroupedExerciseCatalog(machines = []) {
  const activeRealMachines = [...(machines || [])]
    .filter(
      (m) =>
        m &&
        m.is_active !== false &&
        (!m.estado || m.estado === 'activa') &&
        isExerciseEquipmentRecord(m)
    )
    .sort((a, b) => Number(a?.sort_order ?? 999) - Number(b?.sort_order ?? 999));

  const machineItems = [];
  const freeWeightItems = [];
  const calisthenicsItems = [];
  const seenNames = new Set();

  const registerItem = (item, targetArr) => {
    const key = normalizeText(item.name);
    if (!key || seenNames.has(key)) return;
    seenNames.add(key);
    targetArr.push(item);
  };

  activeRealMachines.forEach((m) => {
    const group = resolveCatalogGroupForMachine(m);
    const name = String(m.name || m.nombre || 'Equipo').trim();
    const entry = {
      key: `db-${m.id || name}`,
      sourceType: group === EXERCISE_GROUP_CALISTHENICS ? 'calistenia' : 'machine',
      machineId: m.id || null,
      category: group,
      originalCategory: m.category || '',
      muscle: m.grupoMuscular || '',
      name,
      notes: String(m.notes || m.notas || '').trim(),
      quantity: Number(m.quantity ?? m.unidadesTotales ?? 1) || 1,
      defaultSeries: '4',
      defaultReps: /cardio|caminadora|bici|eliptica|escaladora/i.test(name) ? '15 min' : '12',
      defaultRest: /cardio|caminadora|bici|eliptica|escaladora/i.test(name) ? '0s' : '60s',
      fromCloud: true,
    };

    if (group === EXERCISE_GROUP_FREE_WEIGHTS) registerItem(entry, freeWeightItems);
    else if (group === EXERCISE_GROUP_CALISTHENICS) registerItem(entry, calisthenicsItems);
    else registerItem(entry, machineItems);
  });

  if (machineItems.length === 0) {
    PRELOADED_FALLBACK_MACHINES.forEach((ex) =>
      registerItem(
        { ...ex, sourceType: 'machine', machineId: null, quantity: null, fromCloud: false },
        machineItems
      )
    );
  }

  PRELOADED_FREE_WEIGHT_EXERCISES.forEach((ex) =>
    registerItem(
      { ...ex, sourceType: 'calistenia', machineId: null, quantity: null, fromCloud: false },
      freeWeightItems
    )
  );

  PRELOADED_CALISTHENICS_EXERCISES.forEach((ex) =>
    registerItem(
      { ...ex, sourceType: 'calistenia', machineId: null, quantity: null, fromCloud: false },
      calisthenicsItems
    )
  );

  return {
    byGroup: {
      [EXERCISE_GROUP_MACHINES]: machineItems,
      [EXERCISE_GROUP_FREE_WEIGHTS]: freeWeightItems,
      [EXERCISE_GROUP_CALISTHENICS]: calisthenicsItems,
    },
    all: [...machineItems, ...freeWeightItems, ...calisthenicsItems],
  };
}

export const ROUTINE_METHODOLOGIES = [
  {
    id: 'weider',
    name: 'Hipertrofia / Weider',
    goal: 'Hipertrofia',
    daysPerWeek: 5,
    description: 'Alto volumen por grupo muscular, 4x10-12',
    defaultRest: '60-75s',
    blueprint: [
      { label: 'Día 1', focus: 'Pecho y Tríceps', picks: ['Press inclinado con mancuernas', 'Press de pecho en máquina', 'Aperturas en máquina (Peck Deck)', 'Fondos en paralelas', 'Extensión de tríceps con mancuerna (Copa)'] },
      { label: 'Día 2', focus: 'Espalda y Bíceps', picks: ['Dominadas', 'Jalón al pecho en polea', 'Remo con barra', 'Curl de bíceps con barra Z', 'Curl de bíceps con mancuernas'] },
      { label: 'Día 3', focus: 'Pierna Completa', picks: ['Sentadilla con barra', 'Prensa de pierna 45°', 'Extensión de cuádriceps', 'Curl femoral en máquina', 'Desplantes / Zancadas'] },
      { label: 'Día 4', focus: 'Hombro y Abdomen', picks: ['Press militar con mancuernas', 'Elevaciones laterales con mancuernas', 'Abdominales / Crunch', 'Plancha (Plank)', 'Elevación de piernas colgado'] },
      { label: 'Día 5', focus: 'Full Body / Bombeo', picks: ['Press plano con barra', 'Remo unilateral con mancuerna', 'Hip Thrust con barra', 'Lagartijas / Flexiones', 'Caminadora / Remo Cardio'] },
    ],
  },
  {
    id: 'ppl',
    name: 'Push / Pull / Legs',
    goal: 'Hipertrofia',
    daysPerWeek: 6,
    description: 'Empuje / Tirón / Pierna, 3 o 6 días',
    defaultRest: '75-90s',
    blueprint: [
      { label: 'Día 1', focus: 'Push (Empuje)', picks: ['Press inclinado con mancuernas', 'Press plano con barra', 'Press militar con mancuernas', 'Elevaciones laterales con mancuernas', 'Fondos en paralelas'] },
      { label: 'Día 2', focus: 'Pull (Tirón)', picks: ['Dominadas', 'Remo con barra', 'Jalón al pecho en polea', 'Remo sentado en polea baja', 'Curl de bíceps con barra Z'] },
      { label: 'Día 3', focus: 'Legs (Pierna)', picks: ['Sentadilla con barra', 'Prensa de pierna 45°', 'Peso muerto rumano con barra', 'Curl femoral en máquina', 'Plancha (Plank)'] },
      { label: 'Día 4', focus: 'Push B (Empuje)', picks: ['Press de pecho en máquina', 'Aperturas en máquina (Peck Deck)', 'Lagartijas / Flexiones', 'Extensión de tríceps con mancuerna (Copa)', 'Elevaciones laterales con mancuernas'] },
      { label: 'Día 5', focus: 'Pull B (Tirón)', picks: ['Jalón al pecho en polea', 'Remo unilateral con mancuerna', 'Curl de bíceps con mancuernas', 'Abdominales / Crunch', 'Elevación de piernas colgado'] },
      { label: 'Día 6', focus: 'Legs B (Posterior)', picks: ['Hip Thrust con barra', 'Desplantes / Zancadas', 'Extensión de cuádriceps', 'Sentadilla libre', 'Caminadora / Remo Cardio'] },
    ],
  },
  {
    id: 'torso_pierna',
    name: 'Torso / Pierna',
    goal: 'Fuerza e Hipertrofia',
    daysPerWeek: 4,
    description: 'Upper / Lower, 4 días',
    defaultRest: '90s',
    blueprint: [
      { label: 'Día 1', focus: 'Torso A (Fuerza)', picks: ['Press plano con barra', 'Remo con barra', 'Press militar con mancuernas', 'Jalón al pecho en polea', 'Fondos en paralelas'] },
      { label: 'Día 2', focus: 'Pierna A (Cuádriceps)', picks: ['Sentadilla con barra', 'Prensa de pierna 45°', 'Extensión de cuádriceps', 'Curl femoral en máquina', 'Plancha (Plank)'] },
      { label: 'Día 3', focus: 'Torso B (Hipertrofia)', picks: ['Press inclinado con mancuernas', 'Dominadas', 'Remo sentado en polea baja', 'Elevaciones laterales con mancuernas', 'Curl de bíceps con mancuernas'] },
      { label: 'Día 4', focus: 'Pierna B (Posterior y Glúteo)', picks: ['Peso muerto rumano con barra', 'Hip Thrust con barra', 'Desplantes / Zancadas', 'Sentadilla libre', 'Abdominales / Crunch'] },
    ],
  },
  {
    id: 'metabolico',
    name: 'Pérdida de Grasa / Metabólico',
    goal: 'Pérdida de grasa',
    daysPerWeek: 4,
    description: 'Circuitos pesas + calistenia, descansos cortos',
    defaultRest: '35s',
    blueprint: [
      { label: 'Día 1', focus: 'Circuito Superior + Core', picks: ['Press inclinado con mancuernas', 'Lagartijas / Flexiones', 'Remo sentado en polea baja', 'Escaladores (Mountain Climbers)', 'Plancha (Plank)'] },
      { label: 'Día 2', focus: 'Circuito Pierna + Cardio', picks: ['Sentadilla libre', 'Desplantes / Zancadas', 'Prensa de pierna 45°', 'Burpees', 'Caminadora / Remo Cardio'] },
      { label: 'Día 3', focus: 'Circuito Pull + Abdomen', picks: ['Jalón al pecho en polea', 'Remo unilateral con mancuerna', 'Abdominales / Crunch', 'Elevación de piernas colgado', 'Burpees'] },
      { label: 'Día 4', focus: 'Full Body Metabólico', picks: ['Press militar con mancuernas', 'Fondos en paralelas', 'Sentadilla con barra', 'Escaladores (Mountain Climbers)', 'Caminadora / Remo Cardio'] },
    ],
  },
  {
    id: 'acondicionamiento',
    name: 'Acondicionamiento Deportivo',
    goal: 'Acondicionamiento',
    daysPerWeek: 4,
    description: 'Fuerza explosiva, core y resistencia',
    defaultRest: '60s',
    blueprint: [
      { label: 'Día 1', focus: 'Potencia Tren Inferior', picks: ['Sentadilla con barra', 'Desplantes / Zancadas', 'Hip Thrust con barra', 'Burpees', 'Plancha (Plank)'] },
      { label: 'Día 2', focus: 'Fuerza Tren Superior', picks: ['Press plano con barra', 'Dominadas', 'Fondos en paralelas', 'Remo unilateral con mancuerna', 'Elevación de piernas colgado'] },
      { label: 'Día 3', focus: 'Core y Resistencia', picks: ['Abdominales / Crunch', 'Plancha (Plank)', 'Escaladores (Mountain Climbers)', 'Sentadilla libre', 'Caminadora / Remo Cardio'] },
      { label: 'Día 4', focus: 'Atlético Full Body', picks: ['Peso muerto rumano con barra', 'Press militar con mancuernas', 'Lagartijas / Flexiones', 'Dominadas', 'Burpees'] },
    ],
  },
];

function findBestCatalogItemByName(targetName, allCatalog = []) {
  const cleanTarget = normalizeText(targetName);
  if (!cleanTarget || allCatalog.length === 0) return null;

  const exact = allCatalog.find((it) => normalizeText(it.name) === cleanTarget);
  if (exact) return exact;

  const targetWords = cleanTarget.split(/\s+/).filter((w) => w.length > 2);
  let best = null;
  let bestScore = 0;

  allCatalog.forEach((item) => {
    const cleanItem = normalizeText(item.name);
    if (cleanItem.includes(cleanTarget) || cleanTarget.includes(cleanItem)) {
      const score = 100 - Math.abs(cleanItem.length - cleanTarget.length);
      if (score > bestScore) {
        bestScore = score;
        best = item;
      }
      return;
    }
    const overlap = targetWords.filter((w) => cleanItem.includes(w)).length;
    if (overlap > 0) {
      const score = overlap * 20;
      if (score > bestScore) {
        bestScore = score;
        best = item;
      }
    }
  });

  return best;
}

/**
 * Construye los días editables para una plantilla metodológica usando el catálogo filtrado.
 */
export function buildMethodologyRoutineDays({
  methodologyId = 'weider',
  daysCount,
  catalog,
} = {}) {
  const tpl =
    ROUTINE_METHODOLOGIES.find((m) => m.id === methodologyId || normalizeText(m.name) === normalizeText(methodologyId)) ||
    ROUTINE_METHODOLOGIES[0];
  const allCatalog = catalog?.all || [];
  const targetDays = Math.min(6, Math.max(1, Number(daysCount || tpl.daysPerWeek) || tpl.daysPerWeek));

  const selectedBlueprint = tpl.blueprint.slice(0, targetDays);
  while (selectedBlueprint.length < targetDays && tpl.blueprint.length > 0) {
    const src = tpl.blueprint[selectedBlueprint.length % tpl.blueprint.length];
    selectedBlueprint.push({
      ...src,
      label: `Día ${selectedBlueprint.length + 1}`,
    });
  }

  return selectedBlueprint.map((bp, dIdx) => ({
    dayIndex: dIdx + 1,
    label: `Día ${dIdx + 1}`,
    focus: bp.focus,
    exercises: bp.picks.map((pickName, eIdx) => {
      const matched = findBestCatalogItemByName(pickName, allCatalog);
      const isMetabolic = tpl.id === 'metabolico';
      const defaultSeries = isMetabolic ? '3' : matched?.defaultSeries || '4';
      const defaultReps = isMetabolic && matched?.category === EXERCISE_GROUP_CALISTHENICS ? '15' : matched?.defaultReps || '10-12';
      return {
        uid: `EX-${tpl.id}-${dIdx + 1}-${eIdx + 1}-${Date.now().toString(36)}`,
        sourceType: matched?.sourceType || 'calistenia',
        machineId: matched?.machineId || null,
        category: matched?.category || EXERCISE_GROUP_CALISTHENICS,
        name: matched?.name || pickName,
        series: defaultSeries,
        reps: defaultReps,
        rest: tpl.defaultRest || matched?.defaultRest || '60s',
        notes: matched?.notes || '',
      };
    }),
  }));
}

const SPANISH_NUMBERS_MAP = {
  un: '1',
  uno: '1',
  una: '1',
  dos: '2',
  tres: '3',
  cuatro: '4',
  cinco: '5',
  seis: '6',
  siete: '7',
  ocho: '8',
  nueve: '9',
  diez: '10',
  once: '11',
  doce: '12',
  trece: '13',
  catorce: '14',
  quince: '15',
  dieciseis: '16',
  dieciocho: '18',
  veinte: '20',
  veinticinco: '25',
  treinta: '30',
  cuarenta: '40',
  cuarentaycinco: '45',
  cincuenta: '50',
  sesenta: '60',
  noventa: '90',
};

function replaceSpokenSpanishNumbers(text = '') {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\b([a-z]+)\b/g, (word) => SPANISH_NUMBERS_MAP[word] || word);
}

function capitalizeExerciseName(raw = '') {
  const clean = String(raw || '')
    .replace(/^[\s,;:-]+|[\s,;:-]+$/g, '')
    .replace(/^(y|luego|despues|después|tambien|también|con)\s+/i, '')
    .trim();
  if (!clean) return '';
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

/**
 * Convierte dictado por voz en español (`es-MX`) a filas editables de ejercicio.
 * Ejemplo: "Press inclinado con mancuernas 4 de 10, lagartijas 3 de 15, fondos 4 de 12"
 */
export function parseVoiceRoutineTranscript(transcript = '', catalog = null, defaultRest = '60s') {
  const raw = String(transcript || '').trim();
  if (!raw) return [];

  const allCatalog = catalog?.all || [];
  const normalizedVoice = replaceSpokenSpanishNumbers(raw)
    .replace(/\s+(?:luego|despues|siguiente|punto|coma)\s+/gi, ', ')
    .replace(/\s+y\s+(?=[a-z].*?\d+\s*(?:de|x|por|series))/gi, ', ');

  const rawChunks = normalizedVoice
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const parsedExercises = [];

  rawChunks.forEach((chunk, idx) => {
    let working = chunk;
    let restValue = defaultRest;

    const restMatch = working.match(/(?:descanso|descansar|descansando)?\s*(\d+)\s*(?:s|seg|segundos?|min)\b/i);
    if (restMatch && /descans/i.test(working)) {
      restValue = `${restMatch[1]}${/min/i.test(restMatch[0]) ? ' min' : 's'}`;
      working = working.replace(restMatch[0], ' ').trim();
    }

    const pattern =
      /^(.*?)\s+(\d+)\s*(?:series?\s*(?:de|por|x)?|de|por|x|×)\s*(\d+(?:\s*(?:a|-)\s*\d+)?|al\s*fallo|\d+\s*(?:min|minutos?|seg|segundos?))(?:\s*(?:reps?|repeticiones?))?(.*)$/i;

    const match = working.match(pattern);
    if (match) {
      const spokenName = capitalizeExerciseName(match[1]);
      const series = String(match[2] || '4').trim();
      const rawReps = String(match[3] || '12').trim();
      const reps = /fallo/i.test(rawReps)
        ? 'Al fallo'
        : rawReps.replace(/\s*minutos?\b/i, ' min').replace(/\s*segundos?\b/i, ' seg');
      const trailingNote = String(match[4] || '').trim();
      const catalogMatch = findBestCatalogItemByName(spokenName, allCatalog);

      if (spokenName) {
        parsedExercises.push({
          uid: `VOICE-${Date.now().toString(36)}-${idx}`,
          sourceType: catalogMatch?.sourceType || 'calistenia',
          machineId: catalogMatch?.machineId || null,
          category: catalogMatch?.category || EXERCISE_GROUP_CALISTHENICS,
          name: catalogMatch?.name || spokenName,
          series,
          reps,
          rest: restValue,
          notes: trailingNote || catalogMatch?.notes || 'Dictado por voz',
        });
      }
      return;
    }

    const fallbackName = capitalizeExerciseName(working);
    if (fallbackName && fallbackName.length >= 3) {
      const catalogMatch = findBestCatalogItemByName(fallbackName, allCatalog);
      parsedExercises.push({
        uid: `VOICE-${Date.now().toString(36)}-${idx}`,
        sourceType: catalogMatch?.sourceType || 'calistenia',
        machineId: catalogMatch?.machineId || null,
        category: catalogMatch?.category || EXERCISE_GROUP_CALISTHENICS,
        name: catalogMatch?.name || fallbackName,
        series: catalogMatch?.defaultSeries || '4',
        reps: catalogMatch?.defaultReps || '12',
        rest: restValue || catalogMatch?.defaultRest || '60s',
        notes: catalogMatch?.notes || 'Dictado por voz',
      });
    }
  });

  return parsedExercises;
}

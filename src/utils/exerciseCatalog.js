import {
  COACH_OSVALDO_WARMUP_NOTICE,
  EXERCISE_EQUIPMENT_TYPES,
  EXERCISE_MUSCLE_GROUPS,
  PRELOADED_102_EXERCISES,
} from '../data/gymExercises102.js';
import { normalizeText } from './memberEnrich.js';

export {
  COACH_OSVALDO_WARMUP_NOTICE,
  EXERCISE_EQUIPMENT_TYPES,
  EXERCISE_MUSCLE_GROUPS,
  PRELOADED_102_EXERCISES,
};

export const EXERCISE_GROUP_MACHINES = 'Máquinas';
export const EXERCISE_GROUP_FREE_WEIGHTS = 'Peso libre';
export const EXERCISE_GROUP_CALISTHENICS = 'Calistenia / Sin equipo';

export const EXERCISE_GROUPS = [
  EXERCISE_GROUP_MACHINES,
  EXERCISE_GROUP_FREE_WEIGHTS,
  EXERCISE_GROUP_CALISTHENICS,
];

const NON_EXERCISE_EQUIPMENT_RE =
  /(\brack\b|\bsoportes?\b|\bestantes?\b|\btapetes?\b|\bcolchonetas?\b|\bespejos?\b|\bcasilleros?\b|\blockers?\b|\bportadiscos?\b|\bporta\s*discos?\b|\bportamancuernas?\b|\bporta\s*mancuernas?\b|\bbanca\s*porta\b|\borganizador(es)?\b|\bbebederos?\b|\bdispensador(es)?\b|\bstep\s*solo\b|\balfombra\b|\breloj\b)/i;

const REAL_EXERCISE_MOVEMENT_RE =
  /\b(press|curl|remo|jal[oó]n|dominada|fondo|sentadilla|prensa|extensi[oó]n|flexi[oó]n|aperturas|vuelo|elevaci[oó]n|elevaciones|peso\s*muerto|hip\s*thrust|zancada|desplante|plancha|crunch|abdominal|burpee|escalador|pullover|face\s*pull|encogimiento|copa|martillo|patada|abductor|aductor|hack|smith|peck|caminadora|el[ií]ptica|bici|bicicleta|remo\s*cardio|escaladora|gemelo|pantorrilla)\b/i;

const LOOSE_FREE_WEIGHT_OR_BENCH_RE =
  /\b(banca\s*(plana|sola|ajustable|inclinada|declinada)?|banco\s*(plano|solo|ajustable)|mancuernas?|discos?|barra\s*ol[ií]mpica|kettlebells?)\b/i;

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
  {
    key: 'fw-aperturas-mancuernas',
    name: 'Aperturas inclinadas con mancuernas',
    category: EXERCISE_GROUP_FREE_WEIGHTS,
    muscle: 'Pecho',
    notes: 'Estiramiento profundo sin golpear abajo',
    defaultSeries: '3',
    defaultReps: '12-15',
    defaultRest: '60s',
  },
  {
    key: 'fw-curl-martillo',
    name: 'Curl martillo con mancuernas',
    category: EXERCISE_GROUP_FREE_WEIGHTS,
    muscle: 'Brazos',
    notes: 'Agarre neutro · Antebrazo y braquial',
    defaultSeries: '3',
    defaultReps: '12',
    defaultRest: '60s',
  },
  {
    key: 'fw-encogimientos',
    name: 'Encogimientos de trapecio con mancuernas',
    category: EXERCISE_GROUP_FREE_WEIGHTS,
    muscle: 'Hombro / Espalda',
    notes: 'Sostén 1s arriba',
    defaultSeries: '4',
    defaultReps: '12-15',
    defaultRest: '45s',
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
    key: 'mac-abductor-sentado',
    name: 'Abductor en máquina',
    category: EXERCISE_GROUP_MACHINES,
    muscle: 'Glúteos',
    notes: 'Abre hacia afuera · Controla el regreso',
    defaultSeries: '4',
    defaultReps: '15',
    defaultRest: '60s',
  },
  {
    key: 'mac-aductor-sentado',
    name: 'Aductor en máquina',
    category: EXERCISE_GROUP_MACHINES,
    muscle: 'Aductores',
    notes: 'Cierra hacia adentro · Aprieta al juntar',
    defaultSeries: '4',
    defaultReps: '15',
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
  {
    key: 'mac-polea-triceps',
    name: 'Extensión de tríceps en polea con cuerda',
    category: EXERCISE_GROUP_MACHINES,
    muscle: 'Brazos',
    notes: 'Abre la cuerda abajo manteniendo codos fijos',
    defaultSeries: '4',
    defaultReps: '12-15',
    defaultRest: '60s',
  },
  {
    key: 'mac-face-pull',
    name: 'Face Pull en polea alta',
    category: EXERCISE_GROUP_MACHINES,
    muscle: 'Hombro / Espalda',
    notes: 'Hacia la frente con rotación externa',
    defaultSeries: '4',
    defaultReps: '12-15',
    defaultRest: '60s',
  },
  {
    key: 'mac-gemelos',
    name: 'Elevación de talones para pantorrilla',
    category: EXERCISE_GROUP_MACHINES,
    muscle: 'Pierna',
    notes: 'Pausa de 1s arriba y abajo',
    defaultSeries: '4',
    defaultReps: '15-20',
    defaultRest: '45s',
  },
  {
    key: 'mac-sentadilla-hack',
    name: 'Sentadilla Hack en máquina',
    category: EXERCISE_GROUP_MACHINES,
    muscle: 'Pierna',
    notes: 'Espalda pegada al respaldo',
    defaultSeries: '4',
    defaultReps: '10-12',
    defaultRest: '90s',
  },
];

/**
 * Filtra mobiliario y accesorios que no son ejercicios (`is_exercise === false`,
 * `equipment_type === 'mobiliario'`, o nombres como rack, soporte, estante, tapete,
 * espejo, banca plana sola, porta discos, mancuernas sueltas sin ejercicio).
 */
export function isExerciseEquipmentRecord(machine) {
  if (!machine || typeof machine !== 'object') return false;
  if (
    machine.is_exercise === false ||
    machine.is_exercise === 'false' ||
    machine.is_exercise === 0 ||
    machine.is_exercise === '0' ||
    String(machine.equipment_type || '').trim().toLowerCase() === 'mobiliario'
  ) {
    return false;
  }
  const cleanName = String(machine.name || machine.nombre || '').trim();
  if (!cleanName) return false;
  if (NON_EXERCISE_EQUIPMENT_RE.test(cleanName)) return false;
  // Si menciona banca plana o mancuernas/discos/barras sueltas sin indicar movimiento de ejercicio, excluirlo
  if (LOOSE_FREE_WEIGHT_OR_BENCH_RE.test(cleanName) && !REAL_EXERCISE_MOVEMENT_RE.test(cleanName)) {
    return false;
  }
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

function resolveEquipmentTypeForItem(rawType = '', name = '') {
  const combined = normalizeText(`${rawType} ${name}`);
  if (combined.includes('smith')) return 'Smith';
  if (combined.includes('polea') || combined.includes('crossover') || combined.includes('jalon') || combined.includes('face pull')) {
    return 'Polea';
  }
  if (combined.includes('mancuerna')) return 'Mancuernas';
  if (combined.includes('barra')) return 'Barra';
  if (
    combined.includes('peso corporal') ||
    combined.includes('calisten') ||
    combined.includes('sin equipo') ||
    /lagartija|flexion|plancha|dominada|fondo|burpee|escalador|ab wheel|rueda/i.test(combined)
  ) {
    return 'Peso Corporal';
  }
  return 'Máquina';
}

function resolveMuscleGroupForItem(rawMuscle = '', name = '') {
  const cleanRaw = normalizeText(rawMuscle);
  const direct = EXERCISE_MUSCLE_GROUPS.find((mg) => normalizeText(mg) === cleanRaw);
  if (direct) return direct;
  const hay = normalizeText(`${rawMuscle} ${name}`);
  if (hay.includes('aductor') || hay.includes('aduccion')) return 'Aductores';
  if (hay.includes('femoral') || hay.includes('isquio') || hay.includes('peso muerto')) return 'Femoral';
  if (hay.includes('gluteo') || hay.includes('hip thrust') || hay.includes('abduccion') || hay.includes('patada')) {
    return 'Glúteos';
  }
  if (
    hay.includes('cuadriceps') ||
    hay.includes('sentadilla') ||
    hay.includes('prensa') ||
    hay.includes('hack') ||
    hay.includes('extension de cuadriceps') ||
    hay.includes('desplante') ||
    hay.includes('zancada')
  ) {
    return 'Cuádriceps';
  }
  if (hay.includes('pantorrilla') || hay.includes('gemelo') || hay.includes('talones') || hay.includes('soleo')) {
    return 'Pantorrilla';
  }
  if (hay.includes('pecho') || hay.includes('pectoral') || hay.includes('peck deck') || hay.includes('lagartija')) {
    return 'Pecho';
  }
  if (hay.includes('espalda') || hay.includes('dorsal') || hay.includes('remo') || hay.includes('jalon') || hay.includes('dominada')) {
    return 'Espalda';
  }
  if (hay.includes('hombro') || hay.includes('deltoid') || hay.includes('militar') || hay.includes('arnold') || hay.includes('lateral')) {
    return 'Hombro';
  }
  if (hay.includes('bicep') || hay.includes('martillo') || hay.includes('scott') || hay.includes('chin-up')) {
    return 'Bíceps';
  }
  if (hay.includes('tricep') || hay.includes('frances') || hay.includes('copa') || hay.includes('fondo')) {
    return 'Tríceps';
  }
  if (hay.includes('abdomen') || hay.includes('crunch') || hay.includes('plancha') || hay.includes('oblicuo') || hay.includes('core')) {
    return 'Abdomen';
  }
  return 'Pecho';
}

function mapEquipmentTypeToCatalogGroup(eqType = '') {
  if (eqType === 'Peso Corporal') return EXERCISE_GROUP_CALISTHENICS;
  if (eqType === 'Barra' || eqType === 'Mancuernas') return EXERCISE_GROUP_FREE_WEIGHTS;
  return EXERCISE_GROUP_MACHINES;
}

const NON_MACHINE_MODALITY_RE =
  /\b(polea|cable|banda|liga|mancuerna|mancuernas|barra|kettlebell|peso\s*corporal|calistenia|banco\s*(?:plano|inclinado|declinado|scott)|paralelas)\b/i;

const MAINTENANCE_DUAL_FAMILIES = [
  {
    machineRe:
      /(?:\babductor\b.*\bdual\b|\baductor\b.*\bdual\b|\babductor\b\s*[/y-]\s*\baductor\b|\baductor\b\s*[/y-]\s*\babductor\b|\bmulticadera\b|\bcadera\s*dual\b)/i,
    exerciseRe: /\b(abductor|abduccion|aductor|aduccion)\b/i,
  },
  {
    machineRe: /\b(peck?\s*deck|pec\s*fly|mariposa|contractor)\b/i,
    exerciseRe:
      /\b(peck?\s*deck|pec\s*fly|aperturas\s+en\s+maquina|mariposa|pajaros\s+inversos\s+en\s+peck?\s*deck)\b/i,
  },
];

const MAINTENANCE_ALIAS_FAMILIES = [
  {
    machineRe: /\b(abductor|abduccion)\b/i,
    exerciseRe: /\b(abductor|abduccion)\b/i,
  },
  {
    machineRe: /\b(aductor|aduccion)\b/i,
    exerciseRe: /\b(aductor|aduccion)\b/i,
  },
  {
    machineRe: /\b(prensa|leg\s*press)\b/i,
    exerciseRe: /\b(prensa|leg\s*press)\b/i,
  },
  {
    machineRe: /\b(extension\s+de\s+(?:cuadriceps|pierna)|leg\s*extension)\b/i,
    exerciseRe: /\b(extension\s+de\s+(?:cuadriceps|pierna)|leg\s*extension)\b/i,
  },
  {
    machineRe: /\b(curl\s+femoral\s+sentad|femoral\s+sentad|seated\s+leg\s+curl)\b/i,
    exerciseRe: /\b(curl\s+femoral\s+sentad|femoral\s+sentad|seated\s+leg\s+curl)\b/i,
  },
  {
    machineRe: /\b(curl\s+femoral\s+(?:acostad|tumbad)|femoral\s+(?:acostad|tumbad)|lying\s+leg\s+curl)\b/i,
    exerciseRe: /\b(curl\s+femoral\s+(?:acostad|tumbad)|femoral\s+(?:acostad|tumbad)|lying\s+leg\s+curl)\b/i,
  },
  {
    machineRe: /\bhack\b/i,
    exerciseRe: /\bsentadilla\s+hack\b|\bhack\s+squat\b/i,
  },
  {
    machineRe: /\b(smith|multipower)\b/i,
    exerciseRe: /\b(smith|multipower)\b/i,
  },
  {
    machineRe: /\b(hip\s*thrust\s+en\s+maquina|maquina\s+hip\s*thrust|glute\s*builder)\b/i,
    exerciseRe: /\b(hip\s*thrust\s+en\s+maquina)\b/i,
  },
  {
    machineRe: /\b(costurera|pantorrilla\s+sentad|soleo\s+maquina)\b/i,
    exerciseRe: /\b(costurera|talones\s+sentad|soleo)\b/i,
  },
];

export function isMachineRowInMaintenance(machine) {
  if (!machine || typeof machine !== 'object') return false;
  if (machine.is_active === false) return true;
  const brokenStatuses = new Set([
    'mantenimiento',
    'broken',
    'out_of_service',
    'fuera de servicio',
    'descompuesta',
    'inactiva',
    'inactive',
  ]);
  if (machine.estado) {
    const est = normalizeText(machine.estado);
    if (brokenStatuses.has(est) || (est && est !== 'activa' && est !== 'operativa' && est !== 'active')) {
      return true;
    }
  }
  if (machine.status) {
    const st = normalizeText(machine.status);
    if (brokenStatuses.has(st) || (st && !['activa', 'operativa', 'active', 'ok'].includes(st))) {
      return true;
    }
  }
  if (
    machine.unidadesDisponibles !== undefined &&
    machine.unidadesDisponibles !== null &&
    Number(machine.unidadesDisponibles) === 0
  ) {
    return true;
  }
  return false;
}

/**
 * Cruza un ejercicio contra las máquinas en mantenimiento de `public.gym_machines` en 3 niveles:
 * 1) `machineId` / `machine_id`, 2) nombre normalizado, 3) alias y máquinas duales (ej. Abductor dual).
 */
export function matchMaintenanceMachine(exercise, gymMachines = []) {
  const brokenList = (Array.isArray(gymMachines) ? gymMachines : []).filter(isMachineRowInMaintenance);
  if (!exercise || brokenList.length === 0) {
    return { matched: false, machine: null, reason: '' };
  }

  const exObj = typeof exercise === 'string' ? { name: exercise } : exercise;
  const exIds = new Set(
    [exObj.machineId, exObj.machine_id, exObj.machine?.id]
      .map((val) => String(val ?? '').trim())
      .filter((val) => val && !/^(?:CAL|SEED|SWAP|OSV|ENG|EX|MAN|TPL|W)-/i.test(val))
  );

  // Nivel 1: match directo por machineId / machine_id
  if (exIds.size > 0) {
    const byId = brokenList.find((mc) => mc?.id && exIds.has(String(mc.id).trim()));
    if (byId) {
      return { matched: true, machine: byId, reason: 'id' };
    }
  }

  const rawCandidates = [
    exObj.name,
    exObj.nombre,
    exObj.ejercicio,
    exObj.machine_name,
    exObj.machineName,
    exObj.machine?.nombre,
    exObj.machine?.equipoDetalle,
  ]
    .map((v) => String(v || '').trim())
    .filter(Boolean);

  // Soporte explícito por ID de catálogo oficial para Abductor (EX-015) y Aductor (EX-103)
  const exCatalogCode = String(exObj.exerciseId || exObj.id || '').trim().toUpperCase();
  if (exCatalogCode === 'EX-015') rawCandidates.push('Abductor en máquina');
  if (exCatalogCode === 'EX-103') rawCandidates.push('Aductor en máquina');

  const expandedCandidates = [];
  rawCandidates.forEach((raw) => {
    expandedCandidates.push(raw);
    if (/\s+(?:VS|vs|\||\/)\s+/.test(raw)) {
      raw
        .split(/\s+(?:VS|vs|\|)\s+/)
        .map((p) => p.trim())
        .filter(Boolean)
        .forEach((part) => expandedCandidates.push(part));
    }
  });

  const normCandidates = Array.from(
    new Set(expandedCandidates.map((c) => normalizeText(c)).filter(Boolean))
  );
  if (normCandidates.length === 0) {
    return { matched: false, machine: null, reason: '' };
  }

  const exEquipNorm = normalizeText(
    `${exObj.equipment_type || ''} ${exObj.machine?.zona || ''} ${exObj.name || exObj.ejercicio || ''}`
  );
  const exUsesNonMachineModality =
    NON_MACHINE_MODALITY_RE.test(exEquipNorm) &&
    !/\b(maquina|smith|hack|peck\s*deck|pec\s*fly|dual)\b/i.test(exEquipNorm);

  // Nivel 2: match por nombre normalizado exacto o contención segura
  for (const mc of brokenList) {
    const mcName = normalizeText(mc?.name || mc?.nombre || '');
    if (!mcName) continue;
    for (const cand of normCandidates) {
      if (
        cand === mcName ||
        (mcName.length >= 5 && cand.includes(mcName)) ||
        (cand.length >= 5 && mcName.includes(cand))
      ) {
        return { matched: true, machine: mc, reason: 'name' };
      }
    }
  }

  // Nivel 3: mapa de máquinas duales y alias biomecánicos
  for (const mc of brokenList) {
    const mcName = normalizeText(mc?.name || mc?.nombre || '');
    if (!mcName) continue;
    const mcIsNonMachine = NON_MACHINE_MODALITY_RE.test(mcName);
    if (exUsesNonMachineModality && !mcIsNonMachine) continue;

    for (const dual of MAINTENANCE_DUAL_FAMILIES) {
      if (dual.machineRe.test(mcName)) {
        if (normCandidates.some((cand) => dual.exerciseRe.test(cand))) {
          return { matched: true, machine: mc, reason: 'dual_alias' };
        }
      }
    }
    for (const alias of MAINTENANCE_ALIAS_FAMILIES) {
      if (alias.machineRe.test(mcName)) {
        if (normCandidates.some((cand) => alias.exerciseRe.test(cand))) {
          return { matched: true, machine: mc, reason: 'alias' };
        }
      }
    }
  }

  return { matched: false, machine: null, reason: '' };
}

/**
 * Agrupa el catálogo real desde `public.gym_exercises` (102 ejercicios) + `public.gym_machines`
 * sin mobiliario, clasificado por `muscle_group`, `equipment_type` y grupo general.
 */
export function buildGroupedExerciseCatalog(machines = [], gymExercises = []) {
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

  // 1. Priorizar catálogo oficial de 102 ejercicios (`public.gym_exercises` o fallback local)
  const sourceExercises =
    Array.isArray(gymExercises) && gymExercises.length > 0
      ? gymExercises.filter((e) => e && e.is_active !== false)
      : PRELOADED_102_EXERCISES;

  sourceExercises.forEach((ex, idx) => {
    const rawName = String(ex.name || ex.nombre || 'Ejercicio').trim();
    const isLegacyDualAbductor = /\babductor\s+dual\b/i.test(rawName);
    const name = isLegacyDualAbductor ? 'Abductor en máquina' : rawName;
    const eqType = resolveEquipmentTypeForItem(ex.equipment_type, name);
    const muscleGroup = isLegacyDualAbductor
      ? 'Glúteos'
      : resolveMuscleGroupForItem(ex.muscle_group || ex.muscle, name);
    const group = mapEquipmentTypeToCatalogGroup(eqType);
    const machineName = String(isLegacyDualAbductor ? 'Abductor de Cadera Sentado' : ex.machine_name || eqType).trim();
    if (
      matchMaintenanceMachine(
        {
          id: ex.id,
          name,
          machine_name: machineName,
          equipment_type: eqType,
        },
        machines
      ).matched
    ) {
      return;
    }
    const entry = {
      key: `ex102-${ex.id || idx + 1}`,
      sourceType: group === EXERCISE_GROUP_CALISTHENICS ? 'calistenia' : 'machine',
      machineId: null,
      exerciseId: ex.id || `EX-${idx + 1}`,
      category: group,
      muscle: muscleGroup,
      muscle_group: muscleGroup,
      equipment_type: eqType,
      machine_name: machineName,
      name,
      notes: isLegacyDualAbductor
        ? 'Abre hacia afuera · Controla el regreso'
        : String(ex.notes || '').trim(),
      quantity: null,
      defaultSeries: '4',
      defaultReps: /plancha|seg|min/i.test(`${name} ${ex.notes || ''}`) ? '45 seg' : '10-12',
      defaultRest: '60s',
      fromCloud: Boolean(Array.isArray(gymExercises) && gymExercises.length > 0),
    };
    if (group === EXERCISE_GROUP_FREE_WEIGHTS) registerItem(entry, freeWeightItems);
    else if (group === EXERCISE_GROUP_CALISTHENICS) registerItem(entry, calisthenicsItems);
    else registerItem(entry, machineItems);
  });

  // 2. Complementar con máquinas activas propias de `public.gym_machines` (excluyendo mobiliario)
  const activeRealMachines = [...(machines || [])]
    .filter(
      (m) =>
        m &&
        m.is_active !== false &&
        (!m.estado || m.estado === 'activa') &&
        isExerciseEquipmentRecord(m)
    )
    .sort((a, b) => Number(a?.sort_order ?? 999) - Number(b?.sort_order ?? 999));

  activeRealMachines.forEach((m) => {
    const group = resolveCatalogGroupForMachine(m);
    const rawName = String(m.name || m.nombre || 'Equipo').trim();
    const isLegacyDualAbductor = /\babductor\s+dual\b/i.test(rawName);
    const name = isLegacyDualAbductor ? 'Abductor en máquina' : rawName;
    const eqType = resolveEquipmentTypeForItem(m.equipment_type || m.category, name);
    const muscleGroup = isLegacyDualAbductor
      ? 'Glúteos'
      : resolveMuscleGroupForItem(m.grupoMuscular || m.category, name);
    const entry = {
      key: `db-${m.id || name}`,
      sourceType: group === EXERCISE_GROUP_CALISTHENICS ? 'calistenia' : 'machine',
      machineId: m.id || null,
      category: group,
      originalCategory: m.category || '',
      muscle: muscleGroup,
      muscle_group: muscleGroup,
      equipment_type: eqType,
      machine_name: name,
      name,
      notes: isLegacyDualAbductor
        ? 'Abre hacia afuera · Controla el regreso'
        : String(m.notes || m.notas || '').trim(),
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
    name: 'Hipertrofia 5 días',
    goal: 'Hipertrofia',
    daysPerWeek: 5,
    description: 'Split clásico 5 días · 6 ejercicios efectivos por sesión',
    defaultRest: '75s',
    blueprint: [
      {
        label: 'Día 1',
        focus: 'Pecho y Tríceps',
        picks: [
          'Press inclinado con mancuernas',
          'Press plano con barra',
          'Aperturas en máquina (Peck Deck)',
          'Fondos en paralelas',
          'Extensión de tríceps en polea con cuerda',
          'Extensión de tríceps con mancuerna (Copa)',
        ],
      },
      {
        label: 'Día 2',
        focus: 'Espalda y Bíceps',
        picks: [
          'Dominadas',
          'Jalón al pecho en polea',
          'Remo con barra',
          'Remo sentado en polea baja',
          'Curl de bíceps con barra Z',
          'Curl martillo con mancuernas',
        ],
      },
      {
        label: 'Día 3',
        focus: 'Pierna Completa',
        picks: [
          'Sentadilla con barra',
          'Prensa de pierna 45°',
          'Extensión de cuádriceps',
          'Peso muerto rumano con barra',
          'Curl femoral en máquina',
          'Elevación de talones para pantorrilla',
        ],
      },
      {
        label: 'Día 4',
        focus: 'Hombro y Abdomen',
        picks: [
          'Press militar con mancuernas',
          'Elevaciones laterales con mancuernas',
          'Face Pull en polea alta',
          'Encogimientos de trapecio con mancuernas',
          'Abdominales / Crunch',
          'Elevación de piernas colgado',
        ],
      },
      {
        label: 'Día 5',
        focus: 'Torso Superior y Brazos',
        picks: [
          'Press de pecho en máquina',
          'Remo unilateral con mancuerna',
          'Elevaciones laterales con mancuernas',
          'Curl de bíceps con mancuernas',
          'Extensión de tríceps en polea con cuerda',
          'Plancha (Plank)',
        ],
      },
    ],
  },
  {
    id: 'ppl',
    name: 'Hipertrofia 6 días PPL x2',
    goal: 'Hipertrofia',
    daysPerWeek: 6,
    description: 'Push / Pull / Legs x2 balanceado (6 ejercicios/día)',
    defaultRest: '75-90s',
    blueprint: [
      {
        label: 'Día 1',
        focus: 'Push A (Empuje)',
        picks: [
          'Press plano con barra',
          'Press inclinado con mancuernas',
          'Aperturas en máquina (Peck Deck)',
          'Press militar con mancuernas',
          'Elevaciones laterales con mancuernas',
          'Extensión de tríceps en polea con cuerda',
        ],
      },
      {
        label: 'Día 2',
        focus: 'Pull A (Tirón)',
        picks: [
          'Dominadas',
          'Remo con barra',
          'Jalón al pecho en polea',
          'Face Pull en polea alta',
          'Curl de bíceps con barra Z',
          'Curl martillo con mancuernas',
        ],
      },
      {
        label: 'Día 3',
        focus: 'Legs A (Cuádriceps)',
        picks: [
          'Sentadilla con barra',
          'Prensa de pierna 45°',
          'Extensión de cuádriceps',
          'Curl femoral en máquina',
          'Elevación de talones para pantorrilla',
          'Plancha (Plank)',
        ],
      },
      {
        label: 'Día 4',
        focus: 'Push B (Empuje)',
        picks: [
          'Press inclinado con mancuernas',
          'Press de pecho en máquina',
          'Aperturas inclinadas con mancuernas',
          'Elevaciones laterales con mancuernas',
          'Fondos en paralelas',
          'Extensión de tríceps con mancuerna (Copa)',
        ],
      },
      {
        label: 'Día 5',
        focus: 'Pull B (Tirón)',
        picks: [
          'Jalón al pecho en polea',
          'Remo unilateral con mancuerna',
          'Remo sentado en polea baja',
          'Face Pull en polea alta',
          'Curl de bíceps con mancuernas',
          'Abdominales / Crunch',
        ],
      },
      {
        label: 'Día 6',
        focus: 'Legs B (Femoral y Glúteo)',
        picks: [
          'Peso muerto rumano con barra',
          'Hip Thrust con barra',
          'Sentadilla Hack en máquina',
          'Curl femoral en máquina',
          'Desplantes / Zancadas',
          'Elevación de talones para pantorrilla',
        ],
      },
    ],
  },
  {
    id: 'torso_pierna',
    name: 'Torso / Pierna',
    goal: 'Fuerza e Hipertrofia',
    daysPerWeek: 4,
    description: 'Upper / Lower real Frecuencia 2 (6 ejercicios/día)',
    defaultRest: '90s',
    blueprint: [
      {
        label: 'Día 1',
        focus: 'Torso A (Fuerza)',
        picks: [
          'Press plano con barra',
          'Remo con barra',
          'Press militar con mancuernas',
          'Jalón al pecho en polea',
          'Curl de bíceps con barra Z',
          'Extensión de tríceps en polea con cuerda',
        ],
      },
      {
        label: 'Día 2',
        focus: 'Pierna A (Cuádriceps)',
        picks: [
          'Sentadilla con barra',
          'Prensa de pierna 45°',
          'Extensión de cuádriceps',
          'Curl femoral en máquina',
          'Elevación de talones para pantorrilla',
          'Plancha (Plank)',
        ],
      },
      {
        label: 'Día 3',
        focus: 'Torso B (Hipertrofia)',
        picks: [
          'Press inclinado con mancuernas',
          'Dominadas',
          'Aperturas en máquina (Peck Deck)',
          'Remo sentado en polea baja',
          'Elevaciones laterales con mancuernas',
          'Face Pull en polea alta',
        ],
      },
      {
        label: 'Día 4',
        focus: 'Pierna B (Posterior y Glúteo)',
        picks: [
          'Peso muerto rumano con barra',
          'Hip Thrust con barra',
          'Desplantes / Zancadas',
          'Curl femoral en máquina',
          'Elevación de talones para pantorrilla',
          'Elevación de piernas colgado',
        ],
      },
    ],
  },
  {
    id: 'metabolico',
    name: 'Pérdida de Grasa / Metabólico',
    goal: 'Pérdida de grasa',
    daysPerWeek: 4,
    description: 'Circuitos fuerza + cardio sin sobrecargar pierna (6 ejercicios/día)',
    defaultRest: '45s',
    blueprint: [
      {
        label: 'Día 1',
        focus: 'Circuito Empuje + Core',
        picks: [
          'Press inclinado con mancuernas',
          'Lagartijas / Flexiones',
          'Press militar con mancuernas',
          'Elevaciones laterales con mancuernas',
          'Escaladores (Mountain Climbers)',
          'Plancha (Plank)',
        ],
      },
      {
        label: 'Día 2',
        focus: 'Circuito Pierna + Cardio',
        picks: [
          'Sentadilla libre',
          'Desplantes / Zancadas',
          'Prensa de pierna 45°',
          'Curl femoral en máquina',
          'Burpees',
          'Caminadora / Remo Cardio',
        ],
      },
      {
        label: 'Día 3',
        focus: 'Circuito Tirón + Abdomen',
        picks: [
          'Jalón al pecho en polea',
          'Remo sentado en polea baja',
          'Remo unilateral con mancuerna',
          'Curl de bíceps con mancuernas',
          'Abdominales / Crunch',
          'Elevación de piernas colgado',
        ],
      },
      {
        label: 'Día 4',
        focus: 'Circuito Superior + Cardio',
        picks: [
          'Fondos en paralelas',
          'Dominadas',
          'Face Pull en polea alta',
          'Extensión de tríceps en polea con cuerda',
          'Escaladores (Mountain Climbers)',
          'Caminadora / Remo Cardio',
        ],
      },
    ],
  },
  {
    id: 'acondicionamiento',
    name: 'Acondicionamiento 4 días',
    goal: 'Acondicionamiento',
    daysPerWeek: 4,
    description: '4 días equilibrados: empuje, pierna, tirón y cardio/core',
    defaultRest: '60s',
    blueprint: [
      {
        label: 'Día 1',
        focus: 'Fuerza Empuje y Core',
        picks: [
          'Press plano con barra',
          'Press inclinado con mancuernas',
          'Press militar con mancuernas',
          'Fondos en paralelas',
          'Extensión de tríceps en polea con cuerda',
          'Plancha (Plank)',
        ],
      },
      {
        label: 'Día 2',
        focus: 'Tren Inferior',
        picks: [
          'Sentadilla con barra',
          'Prensa de pierna 45°',
          'Peso muerto rumano con barra',
          'Desplantes / Zancadas',
          'Elevación de talones para pantorrilla',
          'Caminadora / Remo Cardio',
        ],
      },
      {
        label: 'Día 3',
        focus: 'Espalda y Brazos',
        picks: [
          'Dominadas',
          'Remo con barra',
          'Jalón al pecho en polea',
          'Face Pull en polea alta',
          'Curl de bíceps con barra Z',
          'Curl martillo con mancuernas',
        ],
      },
      {
        label: 'Día 4',
        focus: 'Core y Resistencia',
        picks: [
          'Lagartijas / Flexiones',
          'Abdominales / Crunch',
          'Elevación de piernas colgado',
          'Escaladores (Mountain Climbers)',
          'Burpees',
          'Caminadora / Remo Cardio',
        ],
      },
    ],
  },
  {
    id: 'avanzado',
    name: 'Avanzado / Frecuencia 2',
    goal: 'Hipertrofia',
    daysPerWeek: 5,
    description: 'Push / Pull / Pierna / Torso / Hombro y Brazos (6 ejercicios/día)',
    defaultRest: '75s',
    blueprint: [
      {
        label: 'Día 1',
        focus: 'Push (Pecho, Hombro Anterior y Tríceps)',
        picks: [
          'Press plano con barra',
          'Press inclinado con mancuernas',
          'Aperturas en máquina (Peck Deck)',
          'Press militar con mancuernas',
          'Fondos en paralelas',
          'Extensión de tríceps en polea con cuerda',
        ],
      },
      {
        label: 'Día 2',
        focus: 'Pull (Espalda Densa y Bíceps)',
        picks: [
          'Dominadas',
          'Remo con barra',
          'Jalón al pecho en polea',
          'Remo sentado en polea baja',
          'Face Pull en polea alta',
          'Curl de bíceps con barra Z',
        ],
      },
      {
        label: 'Día 3',
        focus: 'Pierna Completa Pesada',
        picks: [
          'Sentadilla con barra',
          'Sentadilla Hack en máquina',
          'Extensión de cuádriceps',
          'Peso muerto rumano con barra',
          'Curl femoral en máquina',
          'Elevación de talones para pantorrilla',
        ],
      },
      {
        label: 'Día 4',
        focus: 'Torso Completo (Pecho y Espalda)',
        picks: [
          'Press inclinado con mancuernas',
          'Press de pecho en máquina',
          'Remo unilateral con mancuerna',
          'Jalón al pecho en polea',
          'Elevaciones laterales con mancuernas',
          'Abdominales / Crunch',
        ],
      },
      {
        label: 'Día 5',
        focus: 'Hombro 3D, Brazos y Core',
        picks: [
          'Press militar con mancuernas',
          'Elevaciones laterales con mancuernas',
          'Curl de bíceps con mancuernas',
          'Curl martillo con mancuernas',
          'Extensión de tríceps con mancuerna (Copa)',
          'Elevación de piernas colgado',
        ],
      },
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
  if (selectedBlueprint.length < targetDays) {
    if (selectedBlueprint.length < 5 && targetDays >= 5) {
      selectedBlueprint.push({
        label: 'Día 5',
        focus: 'Torso / Brazos y Hombro',
        picks: [
          'Press inclinado con mancuernas',
          'Jalón al pecho en polea',
          'Elevaciones laterales con mancuernas',
          'Curl de bíceps con barra Z',
          'Extensión de tríceps en polea con cuerda',
          'Abdominales / Crunch',
        ],
      });
    }
    if (selectedBlueprint.length < 6 && targetDays >= 6) {
      selectedBlueprint.push({
        label: 'Día 6',
        focus: 'Full Body Ligero / Puntos Débiles y Core',
        picks: [
          'Sentadilla libre',
          'Remo sentado en polea baja',
          'Face Pull en polea alta',
          'Elevaciones laterales con mancuernas',
          'Plancha (Plank)',
          'Caminadora / Remo Cardio',
        ],
      });
    }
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
      const restStr = String(tpl.defaultRest || matched?.defaultRest || '90s');
      const restNum = parseInt(restStr, 10) || 90;
      return {
        uid: `EX-${tpl.id}-${dIdx + 1}-${eIdx + 1}-${Date.now().toString(36)}`,
        sourceType: matched?.sourceType || 'calistenia',
        machineId: matched?.machineId || null,
        category: matched?.category || EXERCISE_GROUP_CALISTHENICS,
        muscle_group: matched?.muscle_group || matched?.muscle || bp.focus.split(/\s*(?:y|,|\/)\s*/i)[0] || '',
        equipment_type: matched?.equipment_type || '',
        machine_name: matched?.machine_name || '',
        name: matched?.name || pickName,
        series: defaultSeries,
        reps: defaultReps,
        rest_seconds: restNum,
        rest: `${restNum}s`,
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

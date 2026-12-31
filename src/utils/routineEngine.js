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
  const gRaw = String(machine.muscle_group || machine.grupoMuscular || '').trim();
  const gNorm = gRaw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const tNorm = String(targetGroup)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
  const pat = String(machine.patronMovimiento || '').trim();
  const cat = String(machine.category || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const name = String(machine.name || machine.nombre || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  // Protección estricta contra fugas entre tren inferior y superior
  const explicitLower =
    /gluteo|pierna|cuadricep|femoral|isquio|pantorrilla|gemelo/.test(gNorm) ||
    /hip\s*thrust|patada.*gluteo|abductor|aductor|sentadilla|prensa|hack|femoral|cuadricep|peso\s*muerto/.test(name);
  const explicitUpper =
    /pecho|espalda|hombro|bicep|tricep|brazo/.test(gNorm);

  if (tNorm === 'pecho') {
    if (explicitLower || /espalda|gluteo/.test(gNorm)) return false;
    if (gNorm && !/pecho|general|upper|torso/.test(gNorm)) {
      return /pecho|press\s*(banca|inclinado|declinado|plano|maquina|pecho)|peck|apertura|cristo|crossover/.test(name);
    }
    return gNorm === 'pecho' || /pecho|press.*banca|press\s*inclinado|peck|apertura|cristo/.test(name);
  }
  if (tNorm === 'espalda') {
    if (explicitLower || /pecho|gluteo/.test(gNorm)) return false;
    if (gNorm && !/espalda|general|upper|torso/.test(gNorm)) {
      return /espalda|jal[oó]n|remo|dominada|dorsal|pullover/.test(name);
    }
    return gNorm === 'espalda' || /espalda|jal[oó]n|remo|dominada|dorsal/.test(name);
  }
  if (tNorm === 'hombro' || tNorm === 'deltoide' || tNorm === 'hombros') {
    if (explicitLower || /espalda|pecho/.test(gNorm)) return false;
    if (gNorm && !/hombro|deltoide/.test(gNorm)) return false;
    return (
      /hombro|deltoide/.test(gNorm) ||
      /hombro|press\s*militar|press\s*arnold|elevaci[oó]n\s*(lateral|frontal)|p[aá]jaro|face\s*pull|deltoide/.test(name)
    );
  }
  if (tNorm === 'brazos' || tNorm === 'brazo') {
    if (explicitLower || /espalda|pecho/.test(gNorm)) return false;
    if (gNorm && !/brazo|bicep|tricep/.test(gNorm)) return false;
    return (
      /brazo|bicep|tricep/.test(gNorm) ||
      /bicep|tricep|curl|scott|predicador|martillo|fondo|extension.*tricep|copa|press\s*frances/.test(name)
    );
  }
  if (tNorm === 'triceps' || tNorm === 'tricep') {
    if (explicitLower || /espalda|pecho|bicep/.test(gNorm)) return false;
    if (gNorm && !/tricep|brazo/.test(gNorm)) return false;
    return (
      /tricep/.test(gNorm) ||
      (/brazo/.test(gNorm) && /tricep|fondo|cuerda|copa|frances|extension/.test(name)) ||
      /tricep|fondo|cuerda|copa|frances|patada\s*de\s*tricep|extension\s*en\s*polea/.test(name)
    );
  }
  if (tNorm === 'biceps' || tNorm === 'bicep') {
    if (explicitLower || /espalda|pecho|tricep/.test(gNorm)) return false;
    if (gNorm && !/bicep|brazo/.test(gNorm)) return false;
    return (
      /bicep/.test(gNorm) ||
      (/brazo/.test(gNorm) && /bicep|curl|scott|predicador|martillo/.test(name)) ||
      /bicep|scott|predicador|curl|martillo|concentrado/.test(name)
    );
  }
  if (tNorm === 'cuadriceps' || tNorm === 'cuadricep') {
    if (explicitUpper) return false;
    return (
      /cuadricep/.test(gNorm) ||
      (gNorm === 'pierna' && pat === 'Dominante Rodilla') ||
      /cuadricep|hack|prensa|sentadilla|extension\s*de\s*(pierna|cuadricep)|bulgara/.test(name) ||
      (cat.includes('pierna') && !/femoral|gluteo|abductor|peso\s*muerto|gemelo|pantorrilla/.test(name))
    );
  }
  if (tNorm === 'femoral' || tNorm === 'isquios' || tNorm === 'isquiotibiales') {
    if (explicitUpper) return false;
    return (
      /femoral|isquio/.test(gNorm) ||
      (gNorm === 'pierna' && pat === 'Dominante Cadera' && !/abductor|patada|hip\s*thrust/.test(name)) ||
      /femoral|peso\s*muerto|isquio|curl\s*(femoral|acostado|sentado)/.test(name)
    );
  }
  if (tNorm === 'gluteos' || tNorm === 'gluteo') {
    if (explicitUpper) return false;
    return (
      /gluteo/.test(gNorm) ||
      /gluteo|hip\s*thrust|abductor|patada\s*(de\s*)?gluteo|puente/.test(name)
    );
  }
  if (tNorm === 'pierna' || tNorm === 'pierna completa') {
    if (explicitUpper) return false;
    return (
      /pierna|cuadricep|femoral|gluteo|pantorrilla/.test(gNorm) ||
      cat.includes('pierna') ||
      cat.includes('gluteo')
    );
  }
  if (tNorm === 'cardio') {
    return gNorm === 'cardio' || cat.includes('cardio');
  }
  return gNorm === tNorm;
}

function classifyBiomechanicalTier(name = '', equipmentType = '') {
  const txt = `${name} ${equipmentType}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  // 1 = Compuesto pesado | 2 = Máquina / Polea | 3 = Aislamiento
  if (
    /elevacion|lateral|frontal|pajaro|face\s*pull|curl|extension\s*(de\s*)?(cuadricep|tricep|polea)|copa|frances|martillo|scott|predicador|concentrado|patada|abductor|aductor|apertura|cristo|pec\s*deck|crunch|plancha|gemelo|pantorrilla/.test(
      txt
    )
  ) {
    return 3;
  }
  if (
    /press\s*(militar|banca|plano|inclinado|declinado|arnold|hombro)|sentadilla|hack|prensa|peso\s*muerto|hip\s*thrust|dominada|remo\s*(con\s*)?(barra|mancuerna|t)|fondos/.test(
      txt
    ) &&
    !/maquina|polea/.test(txt)
  ) {
    return 1;
  }
  if (/maquina|polea|cable|smith|jalon|remo\s*sentado|crossover|prensa|hack/.test(txt)) {
    return 2;
  }
  return 2;
}

function resolveMovementPatternKey(name = '', muscleGroup = '') {
  const txt = String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  if (/elevaci[oó]n\s*lateral|vuelo\s*lateral/.test(txt)) return 'hombro_lateral';
  if (/elevaci[oó]n\s*frontal/.test(txt)) return 'hombro_frontal';
  if (/p[aá]jaro|posterior|face\s*pull/.test(txt)) return 'hombro_posterior';
  if (/press\s*(militar|hombro|arnold|vertical)/.test(txt)) return 'hombro_press_vertical';
  if (/press\s*inclinado/.test(txt)) return 'pecho_press_inclinado';
  if (/press\s*(plano|banca|pecho|maquina)/.test(txt)) return 'pecho_press_plano';
  if (/apertura|cristo|pec\s*deck|crossover|contractor/.test(txt)) return 'pecho_aislamiento';
  if (/jal[oó]n|dominada|pull\s*down/.test(txt)) return 'espalda_traccion_vertical';
  if (/remo/.test(txt)) return 'espalda_traccion_horizontal';
  if (/fondos/.test(txt)) return 'triceps_fondos';
  if (/frances|rompecraneos/.test(txt)) return 'triceps_frances';
  if (/copa/.test(txt)) return 'triceps_copa';
  if (/extensi[oó]n.*(polea|cuerda|barra|tricep)/.test(txt)) return 'triceps_polea';
  if (/martillo/.test(txt)) return 'biceps_martillo';
  if (/scott|predicador/.test(txt)) return 'biceps_scott';
  if (/curl/.test(txt)) return 'biceps_curl';
  if (/sentadilla|hack/.test(txt)) return 'cuadriceps_sentadilla';
  if (/prensa/.test(txt)) return 'cuadriceps_prensa';
  if (/extensi[oó]n.*(cuadricep|pierna)/.test(txt)) return 'cuadriceps_extension';
  if (/peso\s*muerto/.test(txt)) return 'femoral_bisagra';
  if (/femoral|curl.*pierna/.test(txt)) return 'femoral_curl';
  if (/hip\s*thrust|puente/.test(txt)) return 'gluteo_empuje';
  if (/abductor/.test(txt)) return 'gluteo_abduccion';
  if (/patada/.test(txt)) return 'gluteo_patada';
  return `${String(muscleGroup || 'gen').toLowerCase()}:${txt.slice(0, 18)}`;
}

export function normalizeExerciseEquipmentLabel(rawType = '', name = '') {
  const norm = (v = '') =>
    String(v || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  const nName = norm(name);
  const nRaw = norm(rawType);
  const hasMachineOrFreeInName =
    /\b(maquina|smith|prensa|hack|peck|pec fly|polea|cable|cuerda|mancuerna|barra|olimpic|disco)\b/.test(
      nName
    );

  // 1. El nombre del ejercicio tiene prioridad estricta para evitar etiquetas heredadas ("Máquinas Guiadas", etc.)
  if (
    nName &&
    ((/\b(banda|bandas|elastica|ligas?)\b/.test(nName) && /\b(peso\s*corporal|sin\s*peso|sin\s*equipo)\b/.test(nName)))
  ) {
    return 'Banda / Peso corporal';
  }
  if (nName && /\b(banda|bandas|elastica|ligas?)\b/.test(nName) && !/\b(maquina|polea|cable)\b/.test(nName)) {
    return 'Banda elástica';
  }
  if (
    nName &&
    (/\b(peso\s*corporal|sin\s*peso|sin\s*equipo|calistenia|con\s*salto|lagartijas?|planchas?|dominadas?|burpees?)\b/.test(
      nName
    ) ||
      (/\b(sentadilla\s*libre|zancadas?|desplantes?|flexion[a-z]*|fondos?|crunch[a-z]*)\b/.test(
        nName
      ) &&
        !hasMachineOrFreeInName))
  ) {
    return 'Peso corporal';
  }
  if (nName && /\b(polea|cable|cuerda|jalon|face\s*pull|crossover|tobillera)\b/.test(nName)) {
    return 'Polea';
  }
  if (nName && /\b(mancuerna|mancuernas|kettlebell|pesa\s*rusa|goblet)\b/.test(nName)) {
    return 'Mancuernas';
  }
  if (nName && /\b(maquina|smith|prensa|hack|peck|pec fly|mariposa|hammer|abductor|aductor|pendulo|costurera)\b/.test(nName)) {
    return 'Máquina';
  }
  if (nName && /\b(barra|olimpic|scott|predicador|peso\s*muerto)\b/.test(nName)) {
    return 'Barra';
  }

  // 2. Respaldo desde `equipment_type` si el nombre no especifica modalidad
  const txt = `${nRaw} ${nName}`;
  if (/banda|elastica|liga/.test(txt)) return 'Banda elástica';
  if (/peso\s*corporal|calistenia|sin\s*equipo|sin\s*peso|lagartija|flexion|plancha|dominada|fondo|crunch|burpee|zancada/.test(txt)) {
    return 'Peso corporal';
  }
  if (/polea|cable|cuerda|jalon|face\s*pull|crossover/.test(txt)) return 'Polea';
  if (/mancuerna|kettlebell|pesa\s*rusa/.test(txt)) return 'Mancuernas';
  if (/barra|olimpic|scott|predicador|peso\s*muerto/.test(txt)) return 'Barra';
  if (/maquina|smith|prensa|hack|peck/.test(txt)) return 'Máquina';
  return String(rawType || '').trim() || 'Máquina';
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

  // Pool curado desde public.gym_exercises estrictamente filtrado (`is_active = true` y grupo del día)
  const strictCloudExercises = (Array.isArray(gymExercises) ? gymExercises : []).filter(
    (item) => item && item.is_active !== false && catalogExerciseMatchesGroups(item, dayPlan.grupos)
  );

  // Si hay ejercicios reales en public.gym_exercises para los grupos del día, usar esas columnas reales
  if (strictCloudExercises.length > 0) {
    const usedPatterns = new Set();
    const usedNames = new Set();
    const sortedCandidates = [...strictCloudExercises].sort(
      (a, b) =>
        classifyBiomechanicalTier(a.name, a.equipment_type) -
        classifyBiomechanicalTier(b.name, b.equipment_type)
    );

    const cloudPicked = [];
    for (const ex of sortedCandidates) {
      if (cloudPicked.length >= desiredCount) break;
      const exName = String(ex.name || '').trim();
      const nameLow = exName.toLowerCase();
      const muscleGroup = String(ex.muscle_group || dayPlan.grupos[0] || 'General').trim();
      const equipType = normalizeExerciseEquipmentLabel(ex.equipment_type, exName);
      const patternKey = resolveMovementPatternKey(exName, muscleGroup);
      if (!exName || usedNames.has(nameLow) || usedPatterns.has(patternKey)) continue;
      usedNames.add(nameLow);
      usedPatterns.add(patternKey);
      const matchedMachine = (machines || []).find(
        (m) =>
          m &&
          ex.machine_name &&
          String(m.name || m.nombre || '').toLowerCase() === String(ex.machine_name).toLowerCase()
      );
      cloudPicked.push({
        uid: `EX-GEX-${ex.id || cloudPicked.length + 1}`,
        ordenOriginal: cloudPicked.length + 1,
        ordenFinal: cloudPicked.length + 1,
        ejercicio: exName,
        grupoMuscular: muscleGroup,
        muscle_group: muscleGroup,
        equipment_type: equipType,
        machine_name: ex.machine_name || '',
        patronMovimiento: equipType,
        biomechanicalTier: classifyBiomechanicalTier(exName, equipType),
        series: String(muscleGroup).toLowerCase() === 'cardio' ? 1 : prescription.series,
        reps: String(muscleGroup).toLowerCase() === 'cardio' ? '15–20 min' : prescription.reps,
        descansoSeg: String(muscleGroup).toLowerCase() === 'cardio' ? 0 : prescription.descansoSeg,
        machine: {
          id: ex.id || `GEX-${cloudPicked.length + 1}`,
          nombre: exName,
          grupoMuscular: muscleGroup,
          zona: equipType,
          estado: matchedMachine && matchedMachine.is_active === false ? 'mantenimiento' : 'activa',
          is_active: matchedMachine ? matchedMachine.is_active !== false : true,
          ocupacionActual: 25,
        },
        enMantenimiento: Boolean(matchedMachine && matchedMachine.is_active === false),
        movedInOrder: false,
        wasSubstituted: false,
        aiNote: '',
        orderBadge: 'Orden óptimo',
        estimatedMinutes: 8,
      });
    }

    if (cloudPicked.length > 0) {
      return {
        esManualCoach: false,
        coachNombre: coachNombre || 'Osvaldo Sánchez',
        exercises: cloudPicked,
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
          totalDurationMin: cloudPicked.length * 8,
          explanation: `Sesión ${dayPlan.label} (${dayPlan.dayLabel}): ${cloudPicked.length} ejercicios filtrados de gym_exercises.`,
          goal,
          level,
          daysPerWeek,
          memberName,
          timeSlot,
        },
      };
    }
  }

  if (strictMatching.length === 0 && availableMachines.length === 0) {
    const cleanCatalog = buildGroupedExerciseCatalog(machines, gymExercises);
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
    const cleanCatalog = buildGroupedExerciseCatalog(machines, gymExercises);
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

  // Orden biomecánico estricto: Compuestos pesados (1) -> Máquinas/Poleas (2) -> Aislamiento (3), sin repetir patrón
  const sortedByBiomechanics = [...pickedList].sort(
    (a, b) =>
      classifyBiomechanicalTier(a.ejercicio, a.equipment_type || a.machine?.zona) -
      classifyBiomechanicalTier(b.ejercicio, b.equipment_type || b.machine?.zona)
  );
  const seenPatternSet = new Set();
  const reordered = [];
  for (const item of sortedByBiomechanics) {
    const pKey = resolveMovementPatternKey(item.ejercicio, item.grupoMuscular);
    if (seenPatternSet.has(pKey)) continue;
    seenPatternSet.add(pKey);
    reordered.push(item);
  }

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
      muscle_group: item.muscle_group || item.grupoMuscular || dayPlan.grupos[0] || 'General',
      equipment_type: normalizeExerciseEquipmentLabel(
        item.equipment_type || item.machine?.zona || item.patronMovimiento,
        item.ejercicio
      ),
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

/**
 * Busca un ejercicio equivalente activo (`is_active = true`) dentro del mismo `muscle_group`
 * cuando el socio toca `↻ Cambiar` porque la máquina está ocupada.
 */
export function findEquivalentSwapExercise({
  currentExercise,
  currentSessionExercises = [],
  allowedGroups = [],
  gymExercises = [],
  machines = [],
}) {
  if (!currentExercise) return null;
  const currentName = String(currentExercise?.machine?.nombre || currentExercise?.ejercicio || '').trim();
  const targetMuscle = String(
    currentExercise?.muscle_group ||
      currentExercise?.grupoMuscular ||
      currentExercise?.machine?.zonaMuscular ||
      allowedGroups[0] ||
      ''
  ).trim();

  const usedNames = new Set(
    (Array.isArray(currentSessionExercises) ? currentSessionExercises : [])
      .map((ex) => String(ex?.machine?.nombre || ex?.ejercicio || '').trim().toLowerCase())
      .filter(Boolean)
  );
  if (currentName) usedNames.add(currentName.toLowerCase());

  const activeGymExercises = (Array.isArray(gymExercises) ? gymExercises : [])
    .filter((item) => item && item.is_active !== false)
    .filter((item) => catalogExerciseMatchesGroups(item, targetMuscle ? [targetMuscle] : allowedGroups))
    .map((item) => ({
      id: item.id,
      name: String(item.name || '').trim(),
      muscle_group: String(item.muscle_group || targetMuscle || 'General').trim(),
      equipment_type: normalizeExerciseEquipmentLabel(item.equipment_type, item.name),
      machine_name: item.machine_name || '',
    }));

  const cleanCatalog = buildGroupedExerciseCatalog(machines, gymExercises);
  const activeCatalogFallback = (cleanCatalog?.all || [])
    .filter((item) => catalogExerciseMatchesGroups(item, targetMuscle ? [targetMuscle] : allowedGroups))
    .map((item) => ({
      id: item.machineId || item.key || item.name,
      name: String(item.name || '').trim(),
      muscle_group: String(item.muscle_group || item.muscle || targetMuscle || 'General').trim(),
      equipment_type: normalizeExerciseEquipmentLabel(item.equipment_type || item.category, item.name),
      machine_name: item.machine_name || '',
    }));

  const pool = [...activeGymExercises, ...activeCatalogFallback];
  const candidate = pool.find(
    (item) => item.name && !usedNames.has(item.name.toLowerCase())
  );
  if (!candidate) return null;

  return {
    ...currentExercise,
    uid: `SWAP-${Date.now().toString(36)}-${candidate.id || 'EX'}`,
    ejercicio: candidate.name,
    grupoMuscular: candidate.muscle_group,
    muscle_group: candidate.muscle_group,
    equipment_type: candidate.equipment_type,
    machine_name: candidate.machine_name,
    patronMovimiento: candidate.equipment_type,
    enMantenimiento: false,
    machine: {
      ...(currentExercise.machine || {}),
      id: candidate.id || `SWAP-${Date.now()}`,
      nombre: candidate.name,
      grupoMuscular: candidate.muscle_group,
      zona: candidate.equipment_type,
      zonaMuscular: candidate.muscle_group,
      estado: 'activa',
      is_active: true,
    },
  };
}

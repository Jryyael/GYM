import { PRELOADED_102_EXERCISES } from './gymExercises102.js';

export function normalizeExerciseText(value = '') {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Grupos de alias / sinónimos reales de gimnasio (ES/EN + nombres de máquinas comunes)
 * para empatar plantillas con `public.gym_exercises` sin perder ejercicios.
 */
export const EXERCISE_ALIAS_GROUPS = [
  ['hip thrust', 'empuje de cadera', 'puente de gluteo', 'puente gluteo', 'hip thrust empuje de cadera con barra', 'hip thrust con barra', 'maquina hip thrust'],
  ['hip thrust en maquina', 'hip thrust maquina', 'maquina hip thrust', 'booty builder'],
  ['peso muerto rumano', 'rdl', 'romanian deadlift', 'peso muerto piernas semirigidas', 'peso muerto piernas rigidas'],
  ['curl femoral acostado', 'femoral acostado', 'leg curl acostado', 'lying leg curl'],
  ['curl femoral sentado', 'femoral sentado', 'leg curl sentado', 'seated leg curl'],
  ['curl femoral', 'leg curl', 'femoral en maquina', 'flexion femoral'],
  ['patada de gluteo', 'patada trasera', 'glute kickback', 'patada en polea', 'kickback'],
  ['abductor en maquina', 'abduccion en maquina sentado', 'abduccion de cadera en maquina', 'abduccion de cadera', 'abductor de cadera', 'abduccion en maquina', 'abductor dual', 'abductor', 'hip abduction'],
  ['aductor en maquina', 'aduccion en maquina sentado', 'aduccion de cadera en maquina', 'aduccion de cadera', 'aductor de cadera', 'aduccion en maquina', 'aductor', 'hip adduction'],
  ['zancada bulgara', 'sentadilla bulgara', 'bulgarian split squat', 'bulgara'],
  ['sentadilla con barra', 'sentadilla libre', 'sentadilla libre con barra', 'back squat', 'squat con barra'],
  ['sentadilla hack', 'hack squat', 'maquina hack'],
  ['prensa de piernas 45', 'prensa de pierna', 'prensa 45', 'prensa inclinada 45', 'prensa de piernas', 'leg press', 'prensa horizontal'],
  ['extension de cuadriceps', 'extensiones de cuadriceps', 'extension de pierna', 'leg extension', 'cuadriceps en maquina'],
  ['extensiones', 'extension'],
  ['desplantes', 'zancadas', 'lunges', 'desplantes caminando'],
  ['elevacion de talones de pie', 'pantorrilla de pie', 'gemelos de pie', 'standing calf raise'],
  ['elevacion de talones sentado', 'costurera', 'soleo en maquina', 'seated calf raise'],
  ['pantorrilla', 'gemelo', 'elevacion de talones', 'calf raise'],
  ['press de banca plano con barra', 'press de banca', 'press plano con barra', 'press banca', 'bench press', 'barbell bench press'],
  ['press inclinado con mancuernas', 'incline dumbbell press', 'press inclinado mancuerna'],
  ['press inclinado con barra', 'incline bench press', 'press inclinado smith'],
  ['press inclinado en maquina hammer', 'press inclinado hammer', 'hammer inclinado'],
  ['press de pecho en maquina', 'chest press', 'press convergente', 'hammer pecho'],
  ['aperturas en maquina peck deck', 'aperturas en maquina', 'peck deck', 'pec deck', 'pec fly', 'mariposa', 'chest fly'],
  ['cruce de poleas altas', 'cruce de poleas', 'cable crossover', 'cruces en polea', 'poleas pecho'],
  ['jalon al pecho', 'jalon al pecho agarre ancho', 'jalon', 'lat pulldown', 'jalon dorsal', 'polea al pecho', 'pulldown'],
  ['dominadas', 'pull ups', 'pullups', 'barra dominadas', 'jalon asistido'],
  ['remo sentado en polea', 'remo gironda', 'remo en polea baja', 'seated cable row', 'cable row'],
  ['remo con barra', 'remo con barra olimpica', 'barbell row', 'remo en barra t', 't bar row', 'remo inclinado con barra'],
  ['remo en maquina', 'remo con apoyo al pecho', 'chest supported row', 'machine row'],
  ['remo unilateral con mancuerna', 'remo con mancuerna', 'dumbbell row', 'serrucho'],
  ['press militar', 'press militar con mancuernas', 'press militar sentado con mancuernas', 'shoulder press', 'overhead press', 'press de hombro', 'press arnold'],
  ['elevaciones laterales', 'vuelos laterales', 'lateral raise', 'lateral raises'],
  ['face pull', 'tiron a la cara', 'facepull'],
  ['pajaros inversos', 'peck deck inverso', 'deltoide posterior', 'reverse fly', 'rear delt'],
  ['curl de biceps con barra', 'curl con barra', 'curl barra z', 'barbell curl', 'ez bar curl'],
  ['curl martillo', 'hammer curl', 'curl neutro'],
  ['curl alterno con mancuernas', 'curl con mancuernas', 'dumbbell curl', 'curl inclinado'],
  ['curl predicador', 'banco scott', 'preacher curl'],
  ['extension de triceps en polea', 'tricep pushdown', 'jalon de triceps', 'polea con cuerda', 'pushdown'],
  ['copa de triceps', 'extension tras nuca', 'overhead tricep extension'],
  ['press frances', 'rompecraneos', 'skull crusher', 'skullcrusher'],
  ['fondos', 'dips', 'fondos en paralelas', 'maquina triceps'],
  ['crunch en polea', 'cable crunch', 'abdominales en polea'],
  ['crunch abdominal', 'crunch en maquina', 'abdominales en maquina'],
  ['elevacion de piernas colgado', 'hanging leg raise', 'leg raises'],
  ['plancha abdominal', 'plancha isometrica', 'plank'],
  ['pecho', 'pectoral'],
  ['espalda', 'dorsal'],
  ['cuadriceps', 'cuadricep'],
  ['femoral', 'isquios', 'isquiotibiales'],
  ['gluteo', 'gluteos'],
];

const FALLBACK_EXERCISE_POOL = Array.isArray(PRELOADED_102_EXERCISES) ? PRELOADED_102_EXERCISES : [];

function findAliasMatchesForText(normalizedTarget = '', { excludeBroad = false } = {}) {
  if (!normalizedTarget) return [];
  const BROAD_QUERY_ONLY_TERMS = new Set([
    'pecho',
    'pectoral',
    'espalda',
    'dorsal',
    'gluteo',
    'gluteos',
    'cuadriceps',
    'cuadricep',
    'femoral',
    'isquios',
    'isquiotibiales',
    'extensiones',
    'extension',
    'jalon',
  ]);
  const related = new Set([normalizedTarget]);
  EXERCISE_ALIAS_GROUPS.forEach((group) => {
    const normGroup = group.map(normalizeExerciseText);
    const hitsGroup = normGroup.some(
      (alias) =>
        (!excludeBroad || !BROAD_QUERY_ONLY_TERMS.has(alias)) &&
        (normalizedTarget === alias ||
          (normalizedTarget.length >= 4 && normalizedTarget.includes(alias)) ||
          (normalizedTarget.length >= 3 && alias.includes(normalizedTarget)))
    );
    if (hitsGroup) {
      normGroup.forEach((alias) => {
        if (!excludeBroad || !BROAD_QUERY_ONLY_TERMS.has(alias)) {
          related.add(alias);
        }
      });
    }
  });
  return Array.from(related);
}

/**
 * Evalúa si un ejercicio coincide con la búsqueda del usuario comparando
 * nombre, grupo muscular, equipo/máquina y cualquier alias/sinónimo en `EXERCISE_ALIAS_GROUPS`.
 */
export function matchesExerciseQuery(exercise, rawQuery = '') {
  const q = normalizeExerciseText(rawQuery);
  if (!q) return true;
  if (!exercise) return false;

  const exName = normalizeExerciseText(exercise.name || exercise.nombre || exercise.ejercicio || '');
  const exMuscle = normalizeExerciseText(
    exercise.muscle_group || exercise.zonaMuscular || exercise.grupoMuscular || ''
  );
  const exEquip = normalizeExerciseText(
    `${exercise.equipment_type || ''} ${exercise.machine_name || ''}`
  );
  const hay = `${exName} ${exMuscle} ${exEquip}`.trim();
  if (!hay) return false;

  if (hay.includes(q)) return true;

  const qWords = q.split(' ').filter((w) => w.length >= 2);
  if (qWords.length > 1 && qWords.every((w) => hay.includes(w))) {
    return true;
  }

  const queryTerms = findAliasMatchesForText(q);
  for (const term of queryTerms) {
    if (term && term.length >= 3 && hay.includes(term)) {
      return true;
    }
  }

  const itemTerms = findAliasMatchesForText(exName);
  for (const term of itemTerms) {
    if (term && term.includes(q)) {
      return true;
    }
  }

  return false;
}

function scoreCatalogMatch(catalogItem, spec, targetTerms = []) {
  if (!catalogItem) return 0;
  const itemName = normalizeExerciseText(catalogItem.name || catalogItem.nombre || '');
  if (!itemName) return 0;
  const itemMuscle = normalizeExerciseText(
    catalogItem.muscle_group || catalogItem.zonaMuscular || catalogItem.grupoMuscular || ''
  );
  const specName = normalizeExerciseText(spec?.name || spec?.fallback || '');
  const specMuscle = normalizeExerciseText(spec?.muscle || spec?.muscle_group || '');

  if (spec?.id && catalogItem.id && String(catalogItem.id) === String(spec.id)) {
    return 1000;
  }
  if (specName && itemName === specName) {
    return 500;
  }

  const isLowerGroup = (m = '') => /glute|femoral|cuadricep|pierna|pantorrilla|aduc|abduc/.test(m);
  const isUpperGroup = (m = '') => /pecho|hombro|tricep|bicep|espalda|brazo/.test(m);
  const regionMismatch =
    Boolean(specMuscle && itemMuscle) &&
    ((isUpperGroup(specMuscle) && isLowerGroup(itemMuscle)) ||
      (isLowerGroup(specMuscle) && isUpperGroup(itemMuscle)) ||
      (/abdom|core/.test(itemMuscle) && !/abdom|core/.test(specMuscle) && isUpperGroup(specMuscle)));

  if (regionMismatch) {
    return 0;
  }

  let bestScore = 0;

  if (spec?.match instanceof RegExp) {
    const hay = `${itemMuscle} ${itemName}`.trim();
    if (spec.match.test(hay)) {
      bestScore = Math.max(bestScore, 220);
    }
  }

  for (const term of targetTerms) {
    if (!term) continue;
    if (itemName === term) {
      bestScore = Math.max(bestScore, 420);
      break;
    }
    if (itemName.includes(term) || term.includes(itemName)) {
      bestScore = Math.max(bestScore, 260);
    }
  }

  if (bestScore === 0 && specName) {
    const specTokens = specName.split(' ').filter((w) => w.length >= 3);
    if (specTokens.length > 0) {
      const matchedTokens = specTokens.filter((tok) => itemName.includes(tok));
      const ratio = matchedTokens.length / specTokens.length;
      if (ratio >= 0.75) {
        bestScore = Math.max(bestScore, Math.round(140 + ratio * 60));
      }
    }
  }

  if (bestScore > 0 && specMuscle && itemMuscle) {
    const muscleTokens = specMuscle.split(' ').filter((w) => w.length >= 3);
    const sameMuscle = muscleTokens.some((tok) => itemMuscle.includes(tok));
    if (sameMuscle) bestScore += 35;
  }

  return bestScore;
}

/**
 * Resuelve un ejercicio contra `gym_exercises` usando ID, nombre normalizado, regex y diccionario de alias.
 * Si no existe en la BD del gimnasio, NUNCA lo descarta: devuelve el ejercicio completo con sus datos fallback.
 */
export function resolveExerciseWithAliases(spec, catalog = [], usedKeys = null, prefix = 'tpl', idx = 0) {
  const specObj =
    typeof spec === 'string'
      ? { name: spec, fallback: spec, muscle: 'General', series: 4, reps: '10–12 reps', rest: 90 }
      : spec || {};

  const primaryName = String(specObj.name || specObj.fallback || `Ejercicio ${idx + 1}`).trim();
  const aliasList = Array.isArray(specObj.aliases) ? specObj.aliases : [];
  const targetTerms = Array.from(
    new Set([
      ...findAliasMatchesForText(normalizeExerciseText(primaryName), { excludeBroad: true }),
      ...aliasList.flatMap((a) => findAliasMatchesForText(normalizeExerciseText(a), { excludeBroad: true })),
    ])
  );

  const livePool = Array.isArray(catalog)
    ? catalog.filter((ex) => ex && (ex.name || ex.nombre) && ex.is_active !== false)
    : [];
  const combinedPool = livePool.length > 0 ? livePool : FALLBACK_EXERCISE_POOL;

  let bestItem = null;
  let bestScore = 0;

  for (const candidate of combinedPool) {
    const candName = candidate.name || candidate.nombre || '';
    const normCand = normalizeExerciseText(candName);
    if (!normCand) continue;
    if (usedKeys && usedKeys.has(normCand)) continue;

    const score = scoreCatalogMatch(candidate, specObj, targetTerms);
    if (score > bestScore) {
      bestScore = score;
      bestItem = candidate;
    }
  }

  if (bestItem && bestScore >= 140) {
    const matchedName = String(bestItem.name || bestItem.nombre).trim();
    if (usedKeys) usedKeys.add(normalizeExerciseText(matchedName));
    return {
      uid: `${prefix}-${idx}-${bestItem.id || idx}`,
      id: bestItem.id || undefined,
      name: matchedName,
      ejercicio: matchedName,
      muscle_group: bestItem.muscle_group || bestItem.zonaMuscular || specObj.muscle || 'General',
      equipment_type: bestItem.equipment_type || specObj.equip || 'Máquina',
      machine_name: bestItem.machine_name || '',
      animation_url: bestItem.animation_url || '',
      notas: bestItem.notes || specObj.notes || '',
      series: Number(specObj.series) || 4,
      reps: String(specObj.reps || '10–12 reps'),
      descansoSeg: Number(specObj.rest ?? specObj.descansoSeg) || 90,
    };
  }

  if (usedKeys) usedKeys.add(normalizeExerciseText(primaryName));
  return {
    uid: `${prefix}-fb-${idx}`,
    name: primaryName,
    ejercicio: primaryName,
    muscle_group: specObj.muscle || specObj.muscle_group || 'General',
    equipment_type: specObj.equip || specObj.equipment_type || 'Gimnasio',
    machine_name: '',
    animation_url: '',
    notas: specObj.notes || '',
    series: Number(specObj.series) || 4,
    reps: String(specObj.reps || '10–12 reps'),
    descansoSeg: Number(specObj.rest ?? specObj.descansoSeg) || 90,
  };
}

function buildDayExercises(specs = [], catalog = [], prefix = 'wp') {
  const used = new Set();
  return specs.map((spec, idx) => resolveExerciseWithAliases(spec, catalog, used, prefix, idx));
}

function exSpec(name, muscle, series = 4, reps = '10–12 reps', rest = 90, extra = {}) {
  return { name, fallback: name, muscle, series, reps, rest, ...extra };
}

/**
 * 8 Planes Semanales completos y escalables multi-gym.
 * Cada día activo incluye 5–6 ejercicios reales que se enriquecen con `gym_exercises` vía alias.
 */
export const WEEKLY_PLANS_CATALOG = [
  {
    id: 'wp-gluteo-femoral-pro',
    title: 'Glúteo y Femoral Pro',
    subtitle: '2 días intensos de cadena posterior, 1 cuádriceps/glúteo y 1 tren superior estilizado.',
    daysPerWeek: 4,
    focus: 'gluteo_pierna',
    focusLabel: 'Mujer / Glúteo',
    audience: 'mujer',
    level: 'intermedio',
    schedule: {
      lun: {
        name: 'Glúteo y Femoral Fuerza',
        exercises: [
          exSpec('Hip Thrust (Empuje de cadera) con barra', 'Glúteos', 4, '8–10 reps', 105),
          exSpec('Peso muerto rumano con barra', 'Femoral', 4, '8–10 reps', 105),
          exSpec('Curl femoral acostado en máquina', 'Femoral', 3, '12 reps', 75),
          exSpec('Patada de glúteo en polea baja', 'Glúteos', 3, '12–15 reps', 60),
          exSpec('Abducción de cadera en máquina', 'Glúteos', 4, '15 reps', 60),
          exSpec('Crunch en polea alta de rodillas', 'Abdomen', 3, '15 reps', 60),
        ],
      },
      mar: {
        name: 'Tren Superior Estilizado',
        exercises: [
          exSpec('Jalón al pecho (agarre ancho)', 'Espalda', 4, '10–12 reps', 75),
          exSpec('Remo en máquina con apoyo al pecho', 'Espalda', 3, '10–12 reps', 75),
          exSpec('Press militar con mancuernas', 'Hombro', 3, '10–12 reps', 75),
          exSpec('Elevaciones laterales con mancuernas', 'Hombro', 4, '12–15 reps', 60),
          exSpec('Extensión de tríceps en polea alta con cuerda', 'Tríceps', 3, '12–15 reps', 60),
        ],
      },
      mie: null,
      jue: {
        name: 'Cuádriceps y Glúteo',
        exercises: [
          exSpec('Sentadilla con barra', 'Cuádriceps', 4, '8–10 reps', 105),
          exSpec('Prensa de piernas 45°', 'Cuádriceps', 4, '10–12 reps', 90),
          exSpec('Zancada búlgara enfocada a glúteo', 'Glúteos', 3, '10–12 reps', 75),
          exSpec('Extensión de cuádriceps en máquina', 'Cuádriceps', 3, '12–15 reps', 60),
          exSpec('Pull Through en polea baja con cuerda', 'Glúteos', 3, '12–15 reps', 60),
          exSpec('Elevación de talones de pie en máquina', 'Pantorrilla', 4, '15 reps', 60),
        ],
      },
      vie: {
        name: 'Glúteo Bombeo y Core',
        exercises: [
          exSpec('Hip Thrust en máquina dedicada', 'Glúteos', 4, '10–12 reps', 90),
          exSpec('Peso muerto rumano con mancuernas', 'Femoral', 4, '10–12 reps', 90),
          exSpec('Curl femoral sentado en máquina', 'Femoral', 3, '12–15 reps', 60),
          exSpec('Abducción lateral en polea baja', 'Glúteos', 3, '15 reps', 60),
          exSpec('Puente de glúteo a una pierna', 'Glúteos', 3, '12–15 reps', 60),
          exSpec('Plancha abdominal isométrica', 'Abdomen', 3, '45 seg', 45),
        ],
      },
      sab: null,
      dom: null,
    },
  },
  {
    id: 'wp-gluteo-pierna-abdomen',
    title: 'Glúteo, Pierna y Abdomen',
    subtitle: '3 días de tren inferior con volumen enfocado en glúteo + 2 días de torso y core.',
    daysPerWeek: 5,
    focus: 'gluteo_pierna',
    focusLabel: 'Mujer / Glúteo',
    audience: 'mujer',
    level: 'intermedio',
    schedule: {
      lun: {
        name: 'Glúteo Pesado y Core',
        exercises: [
          exSpec('Hip Thrust en máquina Smith', 'Glúteos', 4, '8–12 reps', 90),
          exSpec('Peso muerto rumano con mancuernas', 'Femoral', 4, '10 reps', 90),
          exSpec('Zancada búlgara enfocada a glúteo', 'Glúteos', 3, '10–12 reps', 75),
          exSpec('Abducción de cadera en máquina', 'Glúteos', 4, '15 reps', 60),
          exSpec('Crunch abdominal en máquina guiada', 'Abdomen', 3, '15 reps', 45),
        ],
      },
      mar: {
        name: 'Espalda, Hombro y Bíceps',
        exercises: [
          exSpec('Jalón al pecho agarre neutro estrecho', 'Espalda', 4, '10–12 reps', 75),
          exSpec('Remo sentado en polea baja', 'Espalda', 3, '12 reps', 75),
          exSpec('Elevaciones laterales en polea baja unilateral', 'Hombro', 4, '12–15 reps', 60),
          exSpec('Face Pull en polea alta con cuerda', 'Hombro', 3, '15 reps', 60),
          exSpec('Curl alterno con mancuernas supinando', 'Bíceps', 3, '12 reps', 60),
        ],
      },
      mie: {
        name: 'Cuádriceps y Pantorrilla',
        exercises: [
          exSpec('Sentadilla Hack en máquina', 'Cuádriceps', 4, '10 reps', 90),
          exSpec('Prensa de piernas 45°', 'Cuádriceps', 4, '12 reps', 90),
          exSpec('Desplantes caminando con mancuernas', 'Cuádriceps', 3, '12 c/pierna', 75),
          exSpec('Extensión de cuádriceps en máquina', 'Cuádriceps', 3, '15 reps', 60),
          exSpec('Elevación de talones sentado (Costurera)', 'Pantorrilla', 4, '15 reps', 60),
        ],
      },
      jue: {
        name: 'Pecho, Tríceps y Abdomen',
        exercises: [
          exSpec('Press inclinado con mancuernas', 'Pecho', 3, '10–12 reps', 75),
          exSpec('Aperturas en máquina (Peck Deck)', 'Pecho', 3, '12–15 reps', 60),
          exSpec('Press de hombro en máquina guiada', 'Hombro', 3, '12 reps', 75),
          exSpec('Extensión de tríceps en polea alta con cuerda', 'Tríceps', 3, '12–15 reps', 60),
          exSpec('Elevación de piernas colgado en barra', 'Abdomen', 3, '12–15 reps', 45),
          exSpec('Rotación rusa / Leñador en polea media', 'Abdomen', 3, '15 c/lado', 45),
        ],
      },
      vie: {
        name: 'Femoral y Glúteo Estético',
        exercises: [
          exSpec('Hip Thrust (Empuje de cadera) con barra', 'Glúteos', 4, '10 reps', 90),
          exSpec('Curl femoral sentado en máquina', 'Femoral', 4, '12 reps', 75),
          exSpec('Patada trasera en máquina de glúteo', 'Glúteos', 4, '12–15 reps', 60),
          exSpec('Abducción lateral en polea baja', 'Glúteos', 3, '15 reps', 60),
          exSpec('Hiperextensiones lumbares 45°', 'Espalda', 3, '15 reps', 60),
          exSpec('Plancha lateral para oblicuos', 'Abdomen', 3, '35 seg c/lado', 45),
        ],
      },
      sab: null,
      dom: null,
    },
  },
  {
    id: 'wp-fullbody-principiantes',
    title: 'Full Body Principiantes',
    subtitle: '3 días globales guiados para dominar técnica, postura y fuerza base sin sobrecarga.',
    daysPerWeek: 3,
    focus: 'full_body',
    focusLabel: 'Full Body',
    audience: 'todos',
    level: 'principiante',
    schedule: {
      lun: {
        name: 'Full Body A (Fuerza Base)',
        exercises: [
          exSpec('Prensa horizontal en máquina', 'Cuádriceps', 3, '12 reps', 75),
          exSpec('Press de pecho en máquina convergente', 'Pecho', 3, '10–12 reps', 75),
          exSpec('Jalón al pecho (agarre ancho)', 'Espalda', 3, '10–12 reps', 75),
          exSpec('Curl femoral sentado en máquina', 'Femoral', 3, '12 reps', 60),
          exSpec('Press de hombro en máquina guiada', 'Hombro', 3, '12 reps', 60),
          exSpec('Plancha abdominal isométrica', 'Abdomen', 3, '30–40 seg', 45),
        ],
      },
      mar: null,
      mie: {
        name: 'Full Body B (Tracción y Glúteo)',
        exercises: [
          exSpec('Hip Thrust en máquina dedicada', 'Glúteos', 3, '12 reps', 75),
          exSpec('Sentadilla Goblet con mancuerna', 'Cuádriceps', 3, '12 reps', 75),
          exSpec('Remo en máquina con apoyo al pecho', 'Espalda', 3, '12 reps', 75),
          exSpec('Aperturas en máquina (Peck Deck)', 'Pecho', 3, '12–15 reps', 60),
          exSpec('Elevaciones laterales con mancuernas', 'Hombro', 3, '12–15 reps', 60),
          exSpec('Curl de bíceps en máquina predicador', 'Bíceps', 3, '12 reps', 60),
        ],
      },
      jue: null,
      vie: {
        name: 'Full Body C (Balance Total)',
        exercises: [
          exSpec('Prensa de piernas 45°', 'Cuádriceps', 3, '12 reps', 75),
          exSpec('Peso muerto rumano con mancuernas', 'Femoral', 3, '12 reps', 75),
          exSpec('Press inclinado con mancuernas', 'Pecho', 3, '10–12 reps', 75),
          exSpec('Remo sentado en polea baja', 'Espalda', 3, '12 reps', 75),
          exSpec('Extensión de tríceps en polea alta con cuerda', 'Tríceps', 3, '12–15 reps', 60),
          exSpec('Crunch abdominal en máquina guiada', 'Abdomen', 3, '15 reps', 45),
        ],
      },
      sab: null,
      dom: null,
    },
  },
  {
    id: 'wp-torso-pierna',
    title: 'Torso / Pierna Equilibrado',
    subtitle: 'Clásico Upper/Lower de 4 días: frecuencia 2 en cada grupo muscular con recuperación óptima.',
    daysPerWeek: 4,
    focus: 'hipertrofia',
    focusLabel: 'Hipertrofia',
    audience: 'todos',
    level: 'intermedio',
    schedule: {
      lun: {
        name: 'Torso A (Fuerza)',
        exercises: [
          exSpec('Press de banca plano con barra', 'Pecho', 4, '6–8 reps', 105),
          exSpec('Remo con barra', 'Espalda', 4, '8–10 reps', 90),
          exSpec('Press militar con mancuernas', 'Hombro', 3, '8–10 reps', 90),
          exSpec('Jalón al pecho agarre neutro estrecho', 'Espalda', 3, '10–12 reps', 75),
          exSpec('Curl de bíceps con barra recta/Z', 'Bíceps', 3, '10–12 reps', 60),
          exSpec('Fondos en paralelas o banco', 'Tríceps', 3, '10–12 reps', 60),
        ],
      },
      mar: {
        name: 'Pierna A (Cuádriceps y Femoral)',
        exercises: [
          exSpec('Sentadilla con barra', 'Cuádriceps', 4, '6–8 reps', 120),
          exSpec('Peso muerto rumano con barra', 'Femoral', 4, '8–10 reps', 105),
          exSpec('Prensa de piernas 45°', 'Cuádriceps', 3, '10–12 reps', 90),
          exSpec('Curl femoral acostado en máquina', 'Femoral', 3, '12 reps', 75),
          exSpec('Elevación de talones de pie en máquina', 'Pantorrilla', 4, '12–15 reps', 60),
          exSpec('Crunch en polea alta de rodillas', 'Abdomen', 3, '15 reps', 45),
        ],
      },
      mie: null,
      jue: {
        name: 'Torso B (Hipertrofia)',
        exercises: [
          exSpec('Press inclinado con mancuernas', 'Pecho', 4, '8–12 reps', 90),
          exSpec('Jalón al pecho (agarre ancho)', 'Espalda', 4, '10–12 reps', 75),
          exSpec('Cruce de poleas altas', 'Pecho', 3, '12–15 reps', 60),
          exSpec('Remo en máquina con apoyo al pecho', 'Espalda', 3, '10–12 reps', 75),
          exSpec('Elevaciones laterales en polea baja unilateral', 'Hombro', 4, '12–15 reps', 60),
          exSpec('Extensión de tríceps en polea alta con cuerda', 'Tríceps', 3, '12–15 reps', 60),
        ],
      },
      vie: {
        name: 'Pierna B (Glúteo y Posterior)',
        exercises: [
          exSpec('Hip Thrust (Empuje de cadera) con barra', 'Glúteos', 4, '8–10 reps', 105),
          exSpec('Sentadilla Hack en máquina', 'Cuádriceps', 4, '10 reps', 90),
          exSpec('Curl femoral sentado en máquina', 'Femoral', 3, '12 reps', 75),
          exSpec('Extensión de cuádriceps en máquina', 'Cuádriceps', 3, '12–15 reps', 60),
          exSpec('Abducción de cadera en máquina', 'Glúteos', 3, '15 reps', 60),
          exSpec('Elevación de talones sentado (Costurera)', 'Pantorrilla', 4, '15 reps', 60),
        ],
      },
      sab: null,
      dom: null,
    },
  },
  {
    id: 'wp-tren-superior-estetica',
    title: 'Tren Superior / Espalda y Pecho',
    subtitle: '3 días dedicados a amplitud en V, pecho, hombro y brazos + 1 día completo de pierna.',
    daysPerWeek: 4,
    focus: 'tren_superior',
    focusLabel: 'Tren Superior',
    audience: 'todos',
    level: 'intermedio',
    schedule: {
      lun: {
        name: 'Pecho y Tríceps Enfoque',
        exercises: [
          exSpec('Press inclinado con mancuernas', 'Pecho', 4, '8–10 reps', 90),
          exSpec('Press de banca plano con barra', 'Pecho', 4, '8–10 reps', 90),
          exSpec('Aperturas en máquina (Peck Deck)', 'Pecho', 3, '12–15 reps', 60),
          exSpec('Cruce de poleas bajas para pecho superior', 'Pecho', 3, '12–15 reps', 60),
          exSpec('Press francés acostado con barra Z', 'Tríceps', 3, '10–12 reps', 75),
          exSpec('Extensión de tríceps en polea alta con cuerda', 'Tríceps', 3, '12–15 reps', 60),
        ],
      },
      mar: {
        name: 'Espalda Amplitud y Bíceps',
        exercises: [
          exSpec('Dominadas pronas / asistidas', 'Espalda', 4, '8–10 reps', 90),
          exSpec('Remo sentado en polea baja', 'Espalda', 4, '10–12 reps', 75),
          exSpec('Remo unilateral con mancuerna', 'Espalda', 3, '10–12 c/brazo', 75),
          exSpec('Pull-over en polea alta con cuerda/barra', 'Espalda', 3, '12–15 reps', 60),
          exSpec('Curl predicador en banco Scott con barra Z', 'Bíceps', 3, '10–12 reps', 60),
          exSpec('Curl martillo con mancuernas', 'Bíceps', 3, '12 reps', 60),
        ],
      },
      mie: null,
      jue: {
        name: 'Pierna Completa Sólida',
        exercises: [
          exSpec('Sentadilla con barra', 'Cuádriceps', 4, '8–10 reps', 105),
          exSpec('Peso muerto rumano con barra', 'Femoral', 4, '8–10 reps', 90),
          exSpec('Prensa de piernas 45°', 'Cuádriceps', 3, '10–12 reps', 90),
          exSpec('Extensión de cuádriceps en máquina', 'Cuádriceps', 3, '12–15 reps', 60),
          exSpec('Curl femoral acostado en máquina', 'Femoral', 3, '12 reps', 60),
          exSpec('Elevación de talones de pie en máquina', 'Pantorrilla', 4, '15 reps', 60),
        ],
      },
      vie: {
        name: 'Hombro 3D, Espalda Media y Brazos',
        exercises: [
          exSpec('Press militar con barra de pie', 'Hombro', 4, '8–10 reps', 90),
          exSpec('Elevaciones laterales con mancuernas', 'Hombro', 4, '12–15 reps', 60),
          exSpec('Pájaros inversos en Peck Deck', 'Hombro', 4, '15 reps', 60),
          exSpec('Jalón dorsal en máquina Hammer', 'Espalda', 3, '10–12 reps', 75),
          exSpec('Curl de bíceps en polea baja con barra', 'Bíceps', 3, '12 reps', 60),
          exSpec('Copa de tríceps a dos manos con mancuerna', 'Tríceps', 3, '12 reps', 60),
        ],
      },
      sab: null,
      dom: null,
    },
  },
  {
    id: 'wp-ppl-torso-pierna-5d',
    title: 'Push / Pull / Legs + Torso-Pierna',
    subtitle: '5 días de alto rendimiento: mezcla PPL entre semana con Torso y Pierna de cierre.',
    daysPerWeek: 5,
    focus: 'hipertrofia',
    focusLabel: 'Hipertrofia',
    audience: 'todos',
    level: 'avanzado',
    schedule: {
      lun: {
        name: 'Empuje (Pecho, Hombro y Tríceps)',
        exercises: [
          exSpec('Press de banca plano con barra', 'Pecho', 4, '6–8 reps', 105),
          exSpec('Press inclinado con mancuernas', 'Pecho', 4, '8–10 reps', 90),
          exSpec('Press de hombro en máquina guiada', 'Hombro', 3, '10 reps', 75),
          exSpec('Elevaciones laterales con mancuernas', 'Hombro', 4, '12–15 reps', 60),
          exSpec('Aperturas en máquina (Peck Deck)', 'Pecho', 3, '12–15 reps', 60),
          exSpec('Jalón de tríceps en polea alta barra V/recta', 'Tríceps', 3, '12 reps', 60),
        ],
      },
      mar: {
        name: 'Tracción (Espalda y Bíceps)',
        exercises: [
          exSpec('Jalón al pecho (agarre ancho)', 'Espalda', 4, '8–12 reps', 90),
          exSpec('Remo con barra', 'Espalda', 4, '8–10 reps', 90),
          exSpec('Remo sentado en polea baja', 'Espalda', 3, '10–12 reps', 75),
          exSpec('Face Pull en polea alta con cuerda', 'Hombro', 3, '15 reps', 60),
          exSpec('Curl de bíceps con barra recta/Z', 'Bíceps', 3, '10–12 reps', 60),
          exSpec('Curl martillo en polea baja con cuerda', 'Bíceps', 3, '12 reps', 60),
        ],
      },
      mie: {
        name: 'Pierna Completa',
        exercises: [
          exSpec('Sentadilla con barra', 'Cuádriceps', 4, '8 reps', 120),
          exSpec('Peso muerto rumano con barra', 'Femoral', 4, '8–10 reps', 105),
          exSpec('Prensa de piernas 45°', 'Cuádriceps', 3, '10–12 reps', 90),
          exSpec('Extensión de cuádriceps en máquina', 'Cuádriceps', 3, '12–15 reps', 60),
          exSpec('Curl femoral sentado en máquina', 'Femoral', 3, '12 reps', 60),
          exSpec('Elevación de talones de pie en máquina', 'Pantorrilla', 4, '15 reps', 60),
        ],
      },
      jue: null,
      vie: {
        name: 'Torso Hipertrofia',
        exercises: [
          exSpec('Press inclinado en máquina (Hammer)', 'Pecho', 4, '10–12 reps', 75),
          exSpec('Remo en máquina con apoyo al pecho', 'Espalda', 4, '10–12 reps', 75),
          exSpec('Elevaciones laterales en máquina', 'Hombro', 4, '12–15 reps', 60),
          exSpec('Cruce de poleas altas', 'Pecho', 3, '12–15 reps', 60),
          exSpec('Curl inclinado con mancuernas 45°', 'Bíceps', 3, '12 reps', 60),
          exSpec('Extensión tras nuca en polea con cuerda', 'Tríceps', 3, '12 reps', 60),
        ],
      },
      sab: {
        name: 'Pierna Posterior y Glúteo',
        exercises: [
          exSpec('Hip Thrust (Empuje de cadera) con barra', 'Glúteos', 4, '8–12 reps', 90),
          exSpec('Sentadilla Hack en máquina', 'Cuádriceps', 3, '10–12 reps', 90),
          exSpec('Curl femoral acostado en máquina', 'Femoral', 4, '12 reps', 75),
          exSpec('Zancada búlgara enfocada a glúteo', 'Glúteos', 3, '10–12 reps', 75),
          exSpec('Elevación de talones sentado (Costurera)', 'Pantorrilla', 4, '15 reps', 60),
          exSpec('Elevación de piernas colgado en barra', 'Abdomen', 3, '15 reps', 45),
        ],
      },
      dom: null,
    },
  },
  {
    id: 'wp-ppl-6d-avanzado',
    title: 'Push / Pull / Legs Completo (6 días)',
    subtitle: 'Máxima frecuencia semanal para atletas avanzados con volumen dividido A/B.',
    daysPerWeek: 6,
    focus: 'hipertrofia',
    focusLabel: 'Hipertrofia',
    audience: 'todos',
    level: 'avanzado',
    schedule: {
      lun: {
        name: 'Empuje A (Fuerza)',
        exercises: [
          exSpec('Press de banca plano con barra', 'Pecho', 4, '6–8 reps', 105),
          exSpec('Press militar con barra de pie', 'Hombro', 4, '8 reps', 90),
          exSpec('Press inclinado con mancuernas', 'Pecho', 3, '8–10 reps', 90),
          exSpec('Elevaciones laterales con mancuernas', 'Hombro', 4, '12–15 reps', 60),
          exSpec('Press de banca agarre cerrado en Smith', 'Tríceps', 3, '10 reps', 75),
          exSpec('Extensión de tríceps en polea alta con cuerda', 'Tríceps', 3, '12–15 reps', 60),
        ],
      },
      mar: {
        name: 'Tracción A (Fuerza Dorsal)',
        exercises: [
          exSpec('Dominadas pronas / asistidas', 'Espalda', 4, '8–10 reps', 90),
          exSpec('Remo con barra', 'Espalda', 4, '8–10 reps', 90),
          exSpec('Jalón al pecho agarre neutro estrecho', 'Espalda', 3, '10–12 reps', 75),
          exSpec('Face Pull en polea alta con cuerda', 'Hombro', 3, '15 reps', 60),
          exSpec('Curl de bíceps con barra recta/Z', 'Bíceps', 4, '8–10 reps', 60),
          exSpec('Curl martillo con mancuernas', 'Bíceps', 3, '12 reps', 60),
        ],
      },
      mie: {
        name: 'Pierna A (Cuádriceps Enfoque)',
        exercises: [
          exSpec('Sentadilla con barra', 'Cuádriceps', 4, '6–8 reps', 120),
          exSpec('Prensa de piernas 45°', 'Cuádriceps', 4, '10–12 reps', 90),
          exSpec('Extensión de cuádriceps en máquina', 'Cuádriceps', 4, '12–15 reps', 60),
          exSpec('Curl femoral sentado en máquina', 'Femoral', 3, '12 reps', 75),
          exSpec('Elevación de talones de pie en máquina', 'Pantorrilla', 4, '15 reps', 60),
          exSpec('Crunch en polea alta de rodillas', 'Abdomen', 3, '15 reps', 45),
        ],
      },
      jue: {
        name: 'Empuje B (Hipertrofia)',
        exercises: [
          exSpec('Press inclinado en máquina Smith', 'Pecho', 4, '8–12 reps', 90),
          exSpec('Press de pecho en máquina convergente', 'Pecho', 3, '10–12 reps', 75),
          exSpec('Aperturas en máquina (Peck Deck)', 'Pecho', 3, '12–15 reps', 60),
          exSpec('Elevaciones laterales en polea baja unilateral', 'Hombro', 4, '15 reps', 60),
          exSpec('Press francés acostado con barra Z', 'Tríceps', 3, '10–12 reps', 60),
          exSpec('Copa de tríceps a dos manos con mancuerna', 'Tríceps', 3, '12 reps', 60),
        ],
      },
      vie: {
        name: 'Tracción B (Densidad y Posterior)',
        exercises: [
          exSpec('Jalón dorsal en máquina Hammer', 'Espalda', 4, '10–12 reps', 75),
          exSpec('Remo sentado en polea baja', 'Espalda', 4, '10–12 reps', 75),
          exSpec('Remo unilateral con mancuerna', 'Espalda', 3, '12 c/brazo', 75),
          exSpec('Pájaros inversos en Peck Deck', 'Hombro', 4, '15 reps', 60),
          exSpec('Curl predicador en banco Scott con barra Z', 'Bíceps', 3, '10–12 reps', 60),
          exSpec('Curl alterno con mancuernas supinando', 'Bíceps', 3, '12 reps', 60),
        ],
      },
      sab: {
        name: 'Pierna B (Femoral y Glúteo)',
        exercises: [
          exSpec('Hip Thrust (Empuje de cadera) con barra', 'Glúteos', 4, '8–10 reps', 105),
          exSpec('Peso muerto rumano con barra', 'Femoral', 4, '8–10 reps', 105),
          exSpec('Sentadilla Péndulo en máquina', 'Cuádriceps', 3, '10–12 reps', 90),
          exSpec('Curl femoral acostado en máquina', 'Femoral', 3, '12 reps', 75),
          exSpec('Abducción de cadera en máquina', 'Glúteos', 3, '15 reps', 60),
          exSpec('Elevación de talones sentado (Costurera)', 'Pantorrilla', 4, '15 reps', 60),
        ],
      },
      dom: null,
    },
  },
  {
    id: 'wp-express-45',
    title: 'Express 45 min',
    subtitle: '4 sesiones rápidas de 5 ejercicios esenciales con descansos cortos para días ocupados.',
    daysPerWeek: 4,
    focus: 'full_body',
    focusLabel: 'Full Body',
    audience: 'todos',
    level: 'todos',
    schedule: {
      lun: {
        name: 'Express Empuje y Hombro',
        exercises: [
          exSpec('Press de pecho en máquina convergente', 'Pecho', 3, '10–12 reps', 60),
          exSpec('Press inclinado con mancuernas', 'Pecho', 3, '10–12 reps', 60),
          exSpec('Press de hombro en máquina guiada', 'Hombro', 3, '10–12 reps', 60),
          exSpec('Elevaciones laterales con mancuernas', 'Hombro', 3, '12–15 reps', 45),
          exSpec('Extensión de tríceps en polea alta con cuerda', 'Tríceps', 3, '12–15 reps', 45),
        ],
      },
      mar: {
        name: 'Express Pierna y Glúteo',
        exercises: [
          exSpec('Prensa de piernas 45°', 'Cuádriceps', 3, '10–12 reps', 75),
          exSpec('Hip Thrust en máquina dedicada', 'Glúteos', 3, '10–12 reps', 75),
          exSpec('Extensión de cuádriceps en máquina', 'Cuádriceps', 3, '12–15 reps', 60),
          exSpec('Curl femoral sentado en máquina', 'Femoral', 3, '12 reps', 60),
          exSpec('Elevación de talones de pie en máquina', 'Pantorrilla', 3, '15 reps', 45),
        ],
      },
      mie: null,
      jue: {
        name: 'Express Espalda y Bíceps',
        exercises: [
          exSpec('Jalón al pecho (agarre ancho)', 'Espalda', 3, '10–12 reps', 60),
          exSpec('Remo en máquina con apoyo al pecho', 'Espalda', 3, '10–12 reps', 60),
          exSpec('Face Pull en polea alta con cuerda', 'Hombro', 3, '15 reps', 45),
          exSpec('Curl de bíceps en máquina predicador', 'Bíceps', 3, '12 reps', 45),
          exSpec('Curl martillo con mancuernas', 'Bíceps', 3, '12 reps', 45),
        ],
      },
      vie: {
        name: 'Express Full Body Metabólico',
        exercises: [
          exSpec('Sentadilla Goblet con mancuerna', 'Cuádriceps', 3, '12 reps', 60),
          exSpec('Peso muerto rumano con mancuernas', 'Femoral', 3, '12 reps', 60),
          exSpec('Lagartijas / Flexiones de pecho', 'Pecho', 3, '12–15 reps', 60),
          exSpec('Remo sentado en polea baja', 'Espalda', 3, '12 reps', 60),
          exSpec('Plancha abdominal isométrica', 'Abdomen', 3, '45 seg', 45),
        ],
      },
      sab: null,
      dom: null,
    },
  },
];

export const WEEK_DAY_KEYS = ['lun', 'mar', 'mie', 'jue', 'vie', 'sab', 'dom'];

const WEEK_DAY_LABEL_MAP = {
  lun: 'Lunes',
  mar: 'Martes',
  mie: 'Miércoles',
  jue: 'Jueves',
  vie: 'Viernes',
  sab: 'Sábado',
  dom: 'Domingo',
};

/**
 * Mapea secuencialmente los días de un programa semanal (D1→Lun, D2→Mar, D3→Mié...)
 * y limpia los días sobrantes a 'rest' para nunca repetir días.
 */
export function buildSequentialWeekScheduleForProgram(programId, daysList = []) {
  const cleanProgramId = String(programId || '').trim();
  const nextSchedule = {};
  WEEK_DAY_KEYS.forEach((wk) => {
    nextSchedule[wk] = 'rest';
  });
  if (!cleanProgramId || !Array.isArray(daysList)) return nextSchedule;

  daysList.slice(0, WEEK_DAY_KEYS.length).forEach((dayObj, idx) => {
    const targetWeekKey = WEEK_DAY_KEYS[idx];
    if (!dayObj || !Array.isArray(dayObj.exercises) || dayObj.exercises.length === 0) return;
    if (dayObj.originalTemplateId) {
      nextSchedule[targetWeekKey] = String(dayObj.originalTemplateId);
      return;
    }
    const dayKey = String(dayObj.key || targetWeekKey).trim() || targetWeekKey;
    nextSchedule[targetWeekKey] = `${cleanProgramId}::${dayKey}`;
  });
  return nextSchedule;
}

/**
 * Resuelve cualquier referencia en `customWeekSchedule`:
 * - ID directo de plantilla individual (`tpl-123` / `ready-push`)
 * - ID compuesto de día dentro de un programa semanal (`wp-prog-fuerza4::lun` o `progId::dayKey`)
 */
export function resolveScheduledTemplateEntry(
  assignedId,
  customTemplates = [],
  readyGymTemplates = []
) {
  const raw = String(assignedId || '').trim();
  if (!raw || raw === 'rest') return null;
  const customArr = Array.isArray(customTemplates) ? customTemplates : [];
  const readyArr = Array.isArray(readyGymTemplates) ? readyGymTemplates : [];

  if (raw.includes('::')) {
    const sepIdx = raw.indexOf('::');
    const progId = raw.slice(0, sepIdx);
    const dayKey = raw.slice(sepIdx + 2);
    const ownerProg = customArr.find((t) => t && String(t.id || '') === progId);
    const ownerDays = Array.isArray(ownerProg?.days) ? ownerProg.days : [];
    const dayMatch =
      ownerDays.find((d) => d && String(d.key || '') === dayKey) ||
      ownerDays[Number(dayKey)] ||
      null;
    if (dayMatch && Array.isArray(dayMatch.exercises)) {
      return {
        ...dayMatch,
        id: raw,
        parentProgramId: ownerProg.id,
        parentProgramName: ownerProg.name || 'Programa Semanal',
        name: String(dayMatch.name || dayMatch.label || ownerProg.name || 'Día').trim(),
        includeWarmupStretch:
          dayMatch.includeWarmupStretch !== undefined
            ? dayMatch.includeWarmupStretch !== false
            : ownerProg.includeWarmupStretch !== false,
        exercises: dayMatch.exercises,
      };
    }
  }

  return (
    customArr.find((t) => t && !t.isWeeklyProgram && String(t.id || '') === raw) ||
    customArr.find((t) => t && String(t.id || '') === raw && Array.isArray(t.exercises)) ||
    readyArr.find((t) => t && String(t.id || '') === raw) ||
    null
  );
}

/**
 * Separa `customTemplates` en:
 * - `programs`: programas semanales agrupados (nuevos `isWeeklyProgram: true` y agrupados legacy por `sourceWeeklyPlanId` / `sourceCloudId` / `sourceSharedId`)
 * - `singletons`: sesiones individuales de 1 solo día
 */
export function splitCustomTemplatesAndPrograms(customTemplates = []) {
  const list = Array.isArray(customTemplates) ? customTemplates : [];
  const programs = [];
  const singletons = [];
  const legacyGroups = new Map();

  list.forEach((tpl) => {
    if (!tpl || typeof tpl !== 'object') return;
    if (tpl.isWeeklyProgram && Array.isArray(tpl.days) && tpl.days.length > 0) {
      programs.push(tpl);
      return;
    }

    const legacySourceKey = tpl.sourceWeeklyPlanId
      ? `wp:${tpl.sourceWeeklyPlanId}`
      : tpl.sourceCloudId
      ? `cl:${tpl.sourceCloudId}`
      : tpl.sourceSharedId && String(tpl.id || '').includes('tpl-sh-')
      ? `sh:${tpl.sourceSharedId}`
      : '';

    if (legacySourceKey) {
      if (!legacyGroups.has(legacySourceKey)) {
        legacyGroups.set(legacySourceKey, []);
      }
      legacyGroups.get(legacySourceKey).push(tpl);
      return;
    }

    singletons.push(tpl);
  });

  legacyGroups.forEach((items, groupKey) => {
    if (items.length <= 1 && groupKey.startsWith('sh:')) {
      singletons.push(...items);
      return;
    }
    const wpId = items[0]?.sourceWeeklyPlanId || '';
    const catalogPlan = wpId ? WEEKLY_PLANS_CATALOG.find((p) => p.id === wpId) : null;
    const sorted = [...items].sort((a, b) => {
      const idxA = WEEK_DAY_KEYS.indexOf(String(a?.sourceWeeklyDayKey || ''));
      const idxB = WEEK_DAY_KEYS.indexOf(String(b?.sourceWeeklyDayKey || ''));
      return (idxA === -1 ? 99 : idxA) - (idxB === -1 ? 99 : idxB);
    });
    const days = sorted.map((it, idx) => {
      const wKey = it.sourceWeeklyDayKey || WEEK_DAY_KEYS[idx % 7];
      return {
        key: wKey,
        label: WEEK_DAY_LABEL_MAP[wKey] || `Día ${idx + 1}`,
        name: it.name || WEEK_DAY_LABEL_MAP[wKey] || `Día ${idx + 1}`,
        includeWarmupStretch: it.includeWarmupStretch !== false,
        originalTemplateId: it.id,
        exercises: Array.isArray(it.exercises) ? it.exercises : [],
      };
    });
    programs.push({
      id: catalogPlan ? `wp-prog-${catalogPlan.id}` : `legacy-prog-${groupKey}`,
      isWeeklyProgram: true,
      isLegacyGrouped: true,
      legacyItemIds: sorted.map((it) => String(it.id)),
      sourceWeeklyPlanId: wpId || undefined,
      focusLabel: catalogPlan?.focusLabel || 'Programa',
      level: catalogPlan?.level || '',
      daysPerWeek: days.length,
      name: catalogPlan?.title || String(sorted[0]?.name || 'Programa Semanal').split(' · ')[0],
      updatedAt: sorted[0]?.updatedAt || new Date().toISOString(),
      includeWarmupStretch: true,
      days,
    });
  });

  return { programs, singletons };
}

/**
 * Convierte un plan semanal completo (`WEEKLY_PLANS_CATALOG`) en:
 * - `nextTemplates`: 1 programa semanal agrupado (`isWeeklyProgram: true` con `days` D1..DN) sin fragmentar en múltiples tarjetas
 * - `nextSchedule`: asignación secuencial `D1→lun`, `D2→mar`, ... dejando días libres en `'rest'`
 */
export function buildWeeklyPlanApplicationPayload(plan, catalog = [], existingCustomTemplates = []) {
  if (!plan || !plan.schedule) {
    return { nextTemplates: Array.isArray(existingCustomTemplates) ? existingCustomTemplates : [], nextSchedule: {}, programEntry: null, orderedDays: [] };
  }
  const planPrefix = `wp-${plan.id}-`;
  const progId = `wp-prog-${plan.id}`;
  const nowIso = new Date().toISOString();
  const orderedDays = [];

  WEEK_DAY_KEYS.forEach((dayKey) => {
    const dayDef = plan.schedule[dayKey];
    if (!dayDef || !Array.isArray(dayDef.exercises) || dayDef.exercises.length === 0) {
      return;
    }
    const resolvedExercises = buildDayExercises(dayDef.exercises, catalog, `${progId}-${dayKey}`);
    orderedDays.push({
      key: dayKey,
      label: WEEK_DAY_LABEL_MAP[dayKey] || dayKey,
      name: dayDef.name || plan.title,
      includeWarmupStretch: true,
      exercises: resolvedExercises,
    });
  });

  const programEntry = {
    id: progId,
    isWeeklyProgram: true,
    sourceWeeklyPlanId: plan.id,
    focusLabel: plan.focusLabel || '',
    level: plan.level || '',
    daysPerWeek: orderedDays.length,
    name: plan.title,
    includeWarmupStretch: true,
    updatedAt: nowIso,
    days: orderedDays,
  };

  const nextSchedule = buildSequentialWeekScheduleForProgram(progId, orderedDays);

  const existingFiltered = (Array.isArray(existingCustomTemplates) ? existingCustomTemplates : []).filter(
    (t) =>
      t &&
      String(t.id || '') !== progId &&
      String(t.sourceWeeklyPlanId || '') !== String(plan.id) &&
      !String(t.id || '').startsWith(planPrefix)
  );

  return {
    nextTemplates: [programEntry, ...existingFiltered],
    nextSchedule,
    programEntry,
    orderedDays,
  };
}

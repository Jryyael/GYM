import { matchesExerciseQuery, normalizeExerciseText } from '../data/weeklyPlansCatalog.js';

const STOP_WORDS = new Set([
  'con',
  'de',
  'del',
  'en',
  'el',
  'la',
  'los',
  'las',
  'para',
  'al',
  'y',
  'e',
  'o',
  'a',
  'por',
  'un',
  'una',
  'unos',
  'unas',
  'c',
  'cada',
  'lado',
]);

const EQUIPMENT_WORDS = new Set([
  'mancuerna',
  'mancuernas',
  'barra',
  'polea',
  'maquina',
  'smith',
  'cuerda',
  'banco',
  'kettlebell',
  'pesa',
  'discos',
  'cable',
  'banda',
  'liga',
  'libre',
]);

const EQUIPMENT_CONFLICT_GROUPS = [
  ['mancuerna', 'mancuernas'],
  ['barra', 'barra z', 'olimpica'],
  ['polea', 'cable', 'cuerda'],
  ['maquina', 'peck deck', 'pec deck', 'hammer'],
  ['smith'],
];

const MUSCLE_HEADER_WORDS = new Set([
  'pecho',
  'pectoral',
  'pectorales',
  'espalda',
  'dorsal',
  'dorsales',
  'hombro',
  'hombros',
  'deltoide',
  'deltoides',
  'brazo',
  'brazos',
  'bicep',
  'biceps',
  'tricep',
  'triceps',
  'antebrazo',
  'antebrazos',
  'pierna',
  'piernas',
  'cuadricep',
  'cuadriceps',
  'femoral',
  'femorales',
  'isquio',
  'isquios',
  'isquiotibial',
  'isquiotibiales',
  'gluteo',
  'gluteos',
  'abductor',
  'abductores',
  'aductor',
  'aductores',
  'pantorrilla',
  'pantorrillas',
  'gemelo',
  'gemelos',
  'abdomen',
  'abdominal',
  'abdominales',
  'core',
  'trapecio',
  'lumbar',
  'push',
  'empuje',
  'pull',
  'tiron',
  'upper',
  'lower',
  'tren',
  'superior',
  'inferior',
  'full',
  'body',
  'completo',
  'completa',
  'enfoque',
  'y',
  'e',
  'con',
  'de',
  'del',
  'dia',
  'rutina',
  'sesion',
  'bloque',
]);

const NOTE_INSTRUCTION_REGEX =
  /\b(ejecutaran|ejecutar|ejecuta|bajaran|bajar|subiran|subir|descansar|descansa|mantener|manten|tecnica|respirar|respira|aproximacion|calentamiento|estiramiento|cadencia|sin impulso|espalda recta|rango completo|entre series|hidratacion|recordatorio|indicaciones?|observaciones?|importante)\b/i;

const GENERIC_NOTE_TITLE_REGEX =
  /^(?:indicaciones|observaciones|notas?(?: del coach| generales)?|calentamiento general|enfriamiento|estiramiento general|cardio opcional|recomendaciones)\b/i;

const STANDALONE_GENERIC_TITLE_SET = new Set([
  'entrenamiento',
  'rutina',
  'plan',
  'plan de entrenamiento',
  'mi rutina',
  'rutina semanal',
  'rutina mensual',
  'programa',
  'workout',
  'gym',
  'gimnasio',
  'ejercicios',
  'nuevo',
]);

const EXERCISE_OR_EQUIPMENT_KEYWORD_REGEX =
  /\b(cross\s*over|crossover|cables?|poleas?|mancuernas?|barras?|smith|prensa|sentadillas?|desplantes?|zancadas?|extension(?:es)?|curls?|press|remos?|jalon(?:es)?|elevacion(?:es)?|abductor(?:es)?|aductor(?:es)?|patada|fondos?|pull\s*over|pullover|hip\s*thrust|peso\s*muerto|face\s*pull|pec\s*fly|peck?\s*deck|cristos?|aperturas?|martillo|predicador|pantorrillas?|gemelos?|dominadas?|crunch|plancha)\b/i;

const DAY_HEADER_REGEX =
  /^(?:dia\s*\d+|semana\s*\d+|lunes|martes|miercoles|jueves|viernes|sabado|domingo|sesion\s*[a-z0-9]+|bloque\s*[a-z0-9]+|entrenamiento\s*[a-z0-9]+)\b/i;

const SUPERSET_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

function cleanVisualNoise(line = '') {
  return String(line || '')
    .replace(/🆚/g, ' __VS__ ')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, ' ')
    .replace(/[*“”‘’"`]+/g, '')
    .replace(/^(?:\s*(?:\(?\d{1,2}\)?[\s.):\-–—]+|[-•▪▫◦→➤▶✓✔☑]+))+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractMovementPattern(normText = '', blockContext = null) {
  const t = ` ${normText} `;
  if (!t.trim()) return null;

  if (/\b(elevaciones?\s+laterales?|vuelos?\s+laterales?|lateral\s+raise)\b/.test(t)) {
    return 'elevacion_lateral';
  }
  if (/\b(elevaciones?\s+frontales?|vuelos?\s+frontales?|front\s+raise)\b/.test(t)) {
    return 'elevacion_frontal';
  }
  if (/\b(pajaros?|vuelos?\s+posteriores?|deltoide\s+posterior|pec\s*deck\s+inverso|reverse\s+fly)\b/.test(t)) {
    return 'elevacion_posterior';
  }
  if (/\b(face\s*pull|jalon\s+a\s+la\s+cara)\b/.test(t)) {
    return 'face_pull';
  }
  if (/\b(press\s+frances|rompe\s*craneos?|skull\s*crusher)\b/.test(t)) {
    return 'press_frances';
  }
  if (/\b(press\s+(?:militar|de\s+hombros?|hombros?|arnold)|shoulder\s+press)\b/.test(t)) {
    return 'press_militar';
  }
  if (/\b(press\s+inclinado|incline\s+press)\b/.test(t)) {
    return 'press_inclinado';
  }
  if (/\b(press\s+declinado|decline\s+press)\b/.test(t)) {
    return 'press_declinado';
  }
  if (/\b(press\s+(?:plano|de\s+banca|banca|pecho|horizontal)|bench\s+press|lagartijas?|flexiones?)\b/.test(t)) {
    return 'press_plano';
  }
  if (/\b(fondos?|dips?)\b/.test(t)) {
    return 'fondos';
  }
  if (/\b(aperturas?|cristos?|cruces?|cross\s*over|cable\s*crossover|peck?\s*deck|pec\s*fly|mariposa|fly)\b/.test(t)) {
    return 'aperturas_cruces';
  }
  if (/\b(predicador|banco\s+scott)\b/.test(t)) {
    return 'predicador';
  }
  if (/\b(curl\s+martillo|martillo|hammer\s+curl)\b/.test(t)) {
    return 'curl_martillo';
  }
  if (/\b(curl\s+(?:femoral|isquio|acostado|sentado)|femoral\s+(?:acostado|sentado|tumbado|en\s+maquina|parado))\b/.test(t)) {
    return 'curl_femoral';
  }
  if (/\b(femoral|isquiotibiales?)\b/.test(t) && !/\bpeso\s+muerto\b/.test(t)) {
    return 'curl_femoral';
  }
  if (/\bcurl\b/.test(t)) {
    return 'curl_biceps';
  }
  if (/\b(extension(?:es)?\s+(?:de\s+|a\s+\d+\s+)?(?:piernas?|cuadriceps?|rodilla)|leg\s+extension)\b/.test(t)) {
    return 'extension_cuadriceps';
  }
  if (/\b(extension(?:es)?\s+(?:de\s+)?(?:triceps?|cuerda|polea|trasnuca|sobre\s+cabeza)|copa\s+(?:a\s+una\s+mano|dos\s+manos|con\s+mancuerna|triceps?)|patada\s+(?:de\s+)?triceps?)\b/.test(t)) {
    return 'extension_triceps';
  }
  if (/\bextension(?:es)?\b/.test(t) && blockContext?.muscleSet) {
    if (blockContext.muscleSet.has('cuadriceps') || blockContext.muscleSet.has('pierna')) {
      return 'extension_cuadriceps';
    }
    if (blockContext.muscleSet.has('triceps')) {
      return 'extension_triceps';
    }
  }
  if (/\b(jalon(?:es)?|dominadas?|lat\s+pulldown|pull\s*ups?|chin\s*ups?)\b/.test(t)) {
    return 'jalon_vertical';
  }
  if (/\b(remo|remada|serrucho|row)\b/.test(t)) {
    return 'remo_horizontal';
  }
  if (/\b(pull\s*over|pullover)\b/.test(t)) {
    return 'pullover';
  }
  if (/\b(encogimientos?|shrugs?)\b/.test(t)) {
    return 'encogimiento';
  }
  if (/\b(sentadilla|squat|goblet|sissy|bulgara|hack|pendulo)\b/.test(t)) {
    return 'sentadilla';
  }
  if (/\b(prensa|leg\s+press)\b/.test(t)) {
    return 'prensa';
  }
  if (/\b(hip\s*thrust|empuje\s+de\s+cadera|puente\s+(?:de\s+)?gluteo|glute\s+bridge)\b/.test(t)) {
    return 'hip_thrust';
  }
  if (/\b(peso\s+muerto|rdl|rumano|deadlift|buenos\s+dias)\b/.test(t)) {
    return 'peso_muerto';
  }
  if (/\b(desplantes?|zancadas?|lunges?)\b/.test(t)) {
    return 'desplante';
  }
  if (/\b(patada(?:\s+(?:de|para)\s+gluteo|\s+en\s+polea|\s+trasera)?|kickback)\b/.test(t)) {
    return 'patada_gluteo';
  }
  if (/\b(abductor(?:es)?|abduccion(?:es)?)\b/.test(t)) {
    return 'abductor';
  }
  if (/\b(aductor(?:es)?|aduccion(?:es)?)\b/.test(t)) {
    return 'aductor';
  }
  if (/\b(pantorrillas?|gemelos?|soleo|calf\s+raise|elevacion(?:es)?\s+de\s+talon(?:es)?)\b/.test(t)) {
    return 'pantorrilla';
  }
  if (/\b(crunch|plancha|rueda\s+abdominal|elevacion(?:es)?\s+de\s+piernas|oblicuos?)\b/.test(t)) {
    return 'core_abs';
  }
  if (/\bpress\b/.test(t)) {
    return 'press_generico';
  }
  return null;
}

function arePatternsCompatible(queryPattern, itemPattern) {
  if (!queryPattern || !itemPattern) return true;
  if (queryPattern === itemPattern) return true;
  if (
    queryPattern === 'press_generico' &&
    ['press_plano', 'press_inclinado', 'press_declinado', 'press_militar'].includes(itemPattern)
  ) {
    return true;
  }
  if (
    itemPattern === 'press_generico' &&
    ['press_plano', 'press_inclinado', 'press_declinado', 'press_militar'].includes(queryPattern)
  ) {
    return true;
  }
  if (
    (queryPattern === 'curl_martillo' && itemPattern === 'curl_biceps') ||
    (queryPattern === 'predicador' && itemPattern === 'curl_biceps')
  ) {
    return false;
  }
  return false;
}

function detectEquipmentGroup(normText = '') {
  for (let i = 0; i < EQUIPMENT_CONFLICT_GROUPS.length; i += 1) {
    const group = EQUIPMENT_CONFLICT_GROUPS[i];
    if (group.some((kw) => new RegExp(`\\b${kw}\\b`).test(normText))) {
      return i;
    }
  }
  return -1;
}

function extractTechNotesAndClean(segment = '') {
  let text = String(segment || '').trim();
  const techParts = [];

  // Extraer notas técnicas comunes: "2 pesos 8 y 8", "apretando 2 segundos abajo", "drop set", "al fallo", "pausa 2s", "unilateral", etc.
  const techPatterns = [
    /\b\d+\s+pesos?\s+\d+(?:\s*(?:y|,|\/|-)\s*\d+)?\b/gi,
    /\b\d+\s+pesos?\b/gi,
    /\b(?:apretando|sosteniendo|manteniendo|aguantando|con\s+pausa\s+de?)\s+\d+\s*(?:s|seg|segundos?)(?:\s+(?:abajo|arriba|al\s+final|en\s+contraccion))?\b/gi,
    /\b\d+\s*(?:s|seg|segundos?)\s+(?:abajo|arriba|de\s+pausa|en\s+cada\s+rep(?:eticion)?)\b/gi,
    /\bapretando\s+(?:abajo|arriba)\b/gi,
    /\bdrop\s*sets?\b/gi,
    /\brest\s*pause\b/gi,
    /\b(?:hasta|al)\s+fallo\b/gi,
    /\bpausa\s+de?\s*\d+\s*(?:s|seg|segundos?)\b/gi,
    /\bisometria\s*\d*\s*(?:s|seg|segundos?)?\b/gi,
    /\b(?:en\s+)?piramide\b/gi,
    /\bcontrolad[oa]s?\b/gi,
  ];

  techPatterns.forEach((re) => {
    text = text.replace(re, (match) => {
      const cleanMatch = match.trim();
      if (cleanMatch && !techParts.includes(cleanMatch)) {
        techParts.push(cleanMatch);
      }
      return ' ';
    });
  });

  // Extraer paréntesis técnicos si no son el único texto
  text = text.replace(/\(([^)]+)\)/g, (full, inner) => {
    const normInner = normalizeExerciseText(inner);
    if (
      /\d+\s*[x×]\s*\d+|fallo|drop|peso|pausa|seg|lento|control|unilateral|serie/.test(normInner)
    ) {
      if (inner.trim() && !techParts.includes(inner.trim())) {
        techParts.push(inner.trim());
      }
      return ' ';
    }
    return full;
  });

  return {
    text: text.replace(/\s+/g, ' ').trim(),
    techNote: techParts.join(' · '),
  };
}

function extractSetsRepsAndNotes(cleanedSegment = '') {
  const { text: preCleaned, techNote } = extractTechNotesAndClean(cleanedSegment);
  let text = preCleaned;
  let series = 3;
  let reps = '10';
  let hasExplicit = false;

  // 1) "4x10", "3 x 12-15", "4x12 reps", "3x al fallo"
  const xPattern =
    /(?:^|\s)(\d{1,2})\s*[xX×]\s*(\d{1,2}(?:\s*[-–a]\s*\d{1,2})?|al\s+fallo)(?:\s*(?:reps?|repeticiones))?(?=\s|$|[.,;])/i;
  const xMatch = text.match(xPattern);
  if (xMatch) {
    series = Math.max(1, Math.min(12, Number(xMatch[1]) || 3));
    reps = String(xMatch[2] || '10')
      .replace(/\s*[-–a]\s*/i, '-')
      .replace(/\s+/g, ' ')
      .trim();
    hasExplicit = true;
    text = `${text.slice(0, xMatch.index)} ${text.slice((xMatch.index || 0) + xMatch[0].length)}`;
  } else {
    // 2) "4 series de 10", "3 series x 12-15", "4 de 10"
    const dePattern =
      /(?:^|\s)(\d{1,2})\s*(?:series?\s*(?:de|x|×)?|s\s*x|de)\s*(\d{1,2}(?:\s*[-–a]\s*\d{1,2})?|al\s+fallo)(?:\s*(?:reps?|repeticiones))?(?=\s|$|[.,;])/i;
    const deMatch = text.match(dePattern);
    if (deMatch) {
      series = Math.max(1, Math.min(12, Number(deMatch[1]) || 3));
      reps = String(deMatch[2] || '10')
        .replace(/\s*[-–a]\s*/i, '-')
        .replace(/\s+/g, ' ')
        .trim();
      hasExplicit = true;
      text = `${text.slice(0, deMatch.index)} ${text.slice((deMatch.index || 0) + deMatch[0].length)}`;
    } else {
      // 3) Reps naturales ("24 pasos", "15 pesadas", "15 movimientos", "15 reps") o número suelto 5–50 después del nombre
      const naturalUnitPattern =
        /(?:^|\s)(\d{1,2}(?:\s*[-–]\s*\d{1,2})?)\s*(pasos|pesadas|movimientos|reps?|repeticiones)(?=\s|$|[.,;])/i;
      const naturalMatch = text.match(naturalUnitPattern);
      if (naturalMatch) {
        const numVal = naturalMatch[1].replace(/\s*[-–]\s*/, '-').trim();
        const unitRaw = String(naturalMatch[2] || '').toLowerCase();
        reps = /^(?:pasos|pesadas|movimientos)$/.test(unitRaw)
          ? `${numVal} ${unitRaw}`
          : numVal;
        hasExplicit = true;
        text = `${text.slice(0, naturalMatch.index)} ${text.slice((naturalMatch.index || 0) + naturalMatch[0].length)}`;
      } else {
        const trailingReps = text.match(
          /\s+(?!\d+\s*(?:pesos?|seg|segundos?))(\d{1,2}(?:\s*[-–]\s*\d{1,2})?)\s*$/i
        );
        const firstTrailingNum = trailingReps ? Number(trailingReps[1].split(/[-–]/)[0]) : 0;
        if (trailingReps && firstTrailingNum >= 5 && firstTrailingNum <= 50) {
          reps = trailingReps[1].replace(/\s*[-–]\s*/, '-').trim();
          hasExplicit = true;
          text = text.slice(0, trailingReps.index).trim();
        }
      }
    }
  }

  // Si techNote tenía "al fallo" sin reps explícitas
  if (!hasExplicit && /\bfallo\b/i.test(techNote)) {
    reps = 'al fallo';
    hasExplicit = true;
  }

  const rawName = text
    .replace(/[-–—:|()[\]]+/g, ' ')
    .replace(/\b(?:reps?|repeticiones|series)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    rawName,
    series,
    reps,
    techNote,
    hasExplicit,
  };
}

function splitSupersetParts(cleaned = '') {
  // Prioridad de separadores explícitos de biserie/triserie
  const explicitSep = /\s*(?:__VS__|\bvs\.?\b|\bbiserie\b|\bsuperserie\b|\bsuperset\b)\s*/i;
  if (explicitSep.test(cleaned)) {
    const parts = cleaned
      .split(explicitSep)
      .map((p) => p.trim())
      .filter((p) => p.length >= 2);
    if (parts.length >= 2) return parts.slice(0, 3);
  }

  // Separador " + " entre dos ejercicios
  if (/\s+\+\s+/.test(cleaned)) {
    const plusParts = cleaned
      .split(/\s+\+\s+/)
      .map((p) => p.trim())
      .filter((p) => p.length >= 3);
    if (plusParts.length >= 2) {
      const bothLookLikeExercises = plusParts.every((part) => {
        const norm = normalizeExerciseText(part);
        return Boolean(extractMovementPattern(norm)) || /\d+\s*[x×]\s*\d+/.test(part);
      });
      if (bothLookLikeExercises) return plusParts.slice(0, 3);
    }
  }

  return null;
}

function extractBlockMuscleContext(blockTitle = '') {
  const norm = normalizeExerciseText(blockTitle);
  const muscleSet = new Set();
  if (!norm) return { muscleSet, groupPolarity: 'neutral' };
  const checks = [
    ['cuadriceps', /\b(cuadriceps?|quads?|piernas?)\b/],
    ['femoral', /\b(femorales?|isquios?|isquiotibiales?)\b/],
    ['gluteo', /\b(gluteos?)\b/],
    ['aductor', /\b(aductores?)\b/],
    ['abductor', /\b(abductores?)\b/],
    ['pantorrilla', /\b(pantorrillas?|gemelos?|soleo)\b/],
    ['pierna', /\b(piernas?|lower|tren\s+inferior|cuadriceps?|femorales?|gluteos?|aductores?|abductores?)\b/],
    ['pecho', /\b(pecho|pectoral(?:es)?|push|empuje)\b/],
    ['espalda', /\b(espalda|dorsal(?:es)?|pull|tiron|remada)\b/],
    ['hombro', /\b(hombros?|deltoides?)\b/],
    ['biceps', /\b(biceps?)\b/],
    ['triceps', /\b(triceps?)\b/],
    ['brazo', /\b(brazos?|biceps?|triceps?)\b/],
    ['abdomen', /\b(abdomen|abdominales?|core)\b/],
  ];
  checks.forEach(([key, rx]) => {
    if (rx.test(norm)) muscleSet.add(key);
  });
  const hasLower = ['cuadriceps', 'femoral', 'gluteo', 'aductor', 'abductor', 'pantorrilla', 'pierna'].some((k) =>
    muscleSet.has(k)
  );
  const hasUpper = ['pecho', 'espalda', 'hombro', 'biceps', 'triceps', 'brazo'].some((k) =>
    muscleSet.has(k)
  );
  const groupPolarity = hasLower && !hasUpper ? 'lower' : hasUpper && !hasLower ? 'upper' : 'neutral';
  return { muscleSet, groupPolarity };
}

function classifyCleanedLine(cleaned = '', blockContext = null) {
  if (!cleaned) return 'ignore';
  const strippedColon = cleaned.replace(/:+$/, '').trim();
  const norm = normalizeExerciseText(strippedColon);
  if (!norm || norm.length < 2) return 'ignore';

  if (STANDALONE_GENERIC_TITLE_SET.has(norm)) {
    return 'ignore';
  }

  const words = norm.split(' ').filter(Boolean);
  const hasExerciseKeyword = EXERCISE_OR_EQUIPMENT_KEYWORD_REGEX.test(norm);

  // Fórmulas o frases con "=" sin ejercicio real van directo a notas (antes de evaluar "+")
  if (cleaned.includes('=') && !hasExerciseKeyword && !extractMovementPattern(norm, blockContext)) {
    return 'note';
  }

  const supersetParts = splitSupersetParts(cleaned);
  if (supersetParts) {
    return 'superset';
  }

  const extracted = extractSetsRepsAndNotes(cleaned);
  const normName = normalizeExerciseText(extracted.rawName || norm);
  const cleanPattern = extractMovementPattern(normName, blockContext);
  const hasRealExercise = Boolean(
    cleanPattern || hasExerciseKeyword || EXERCISE_OR_EQUIPMENT_KEYWORD_REGEX.test(normName)
  );
  const hasExplicitOrSetTech = Boolean(
    extracted.hasExplicit || /\d+\s+pesos?|drop\s*set|fallo|piramide/i.test(extracted.techNote || '')
  );

  // 1) Notas generales o instrucciones largas (solo si NO tienen ejercicio/equipo real)
  if (GENERIC_NOTE_TITLE_REGEX.test(norm) && !hasRealExercise) {
    return 'note';
  }
  if (!hasRealExercise && NOTE_INSTRUCTION_REGEX.test(norm) && !extracted.hasExplicit) {
    return 'note';
  }
  if (
    hasRealExercise &&
    /^(?:nota|indicaciones?|observaciones?|importante|recordatorio|descansa(?:r)?)\s*:/i.test(cleaned) &&
    !extracted.hasExplicit
  ) {
    return 'note';
  }
  if (words.length >= 8 && !hasExplicitOrSetTech && !hasRealExercise) {
    return 'note';
  }

  // 2) Encabezados de sección / día / grupo muscular puro
  if (!hasExplicitOrSetTech) {
    if (DAY_HEADER_REGEX.test(norm) && words.length <= 6 && !hasRealExercise) {
      return 'section';
    }

    const hasEquipment = words.some((w) => EQUIPMENT_WORDS.has(w));
    const nonMuscleTokens = words.filter((w) => !MUSCLE_HEADER_WORDS.has(w));

    // Ej: "Cuadriceps y Aductor", "GLUTEOS Y ABDUCTORES", "HOMBRO Y BRAZOS"
    if (!hasEquipment && words.length <= 6 && nonMuscleTokens.length === 0) {
      return 'section';
    }

    if (/:$/.test(cleaned) && !hasRealExercise && words.length <= 6) {
      return 'section';
    }
  }

  return 'exercise';
}

function getSignificantTokens(normStr = '') {
  return String(normStr || '')
    .split(' ')
    .filter((tok) => tok.length >= 2 && !STOP_WORDS.has(tok));
}

function scoreCatalogCandidate(item, rawName, queryTokens, blockContext = null) {
  if (!item || item.is_active === false) return { score: 0, patternMatch: false };
  const itemNameRaw = String(item.name || item.nombre || item.ejercicio || '').trim();
  if (!itemNameRaw) return { score: 0, patternMatch: false };

  const qNorm = normalizeExerciseText(rawName);
  const itemNorm = normalizeExerciseText(itemNameRaw);
  const muscleNorm = normalizeExerciseText(
    item.muscle_group || item.zonaMuscular || item.grupoMuscular || ''
  );
  if (!qNorm || !itemNorm) return { score: 0, patternMatch: false };

  if (itemNorm === qNorm) return { score: 1000, patternMatch: true };

  const queryPattern = extractMovementPattern(qNorm, blockContext);
  const itemPattern = extractMovementPattern(itemNorm);
  const patternsCompatible = arePatternsCompatible(queryPattern, itemPattern);

  // Regla de oro: si ambos tienen patrón claro y NO coinciden, prohibido hacer match
  if (queryPattern && itemPattern && !patternsCompatible) {
    return { score: 0, patternMatch: false };
  }

  const itemTokens = getSignificantTokens(itemNorm);
  const querySignificant = queryTokens.length > 0 ? queryTokens : getSignificantTokens(qNorm);
  const itemTokenSet = new Set(itemTokens);

  let score = 0;

  if (itemNorm.includes(qNorm)) {
    score = Math.max(score, 320 + Math.min(80, qNorm.length * 2));
  } else if (qNorm.includes(itemNorm) && itemNorm.length >= 5) {
    score = Math.max(score, 290);
  }

  const matchesAliasOrQuery = matchesExerciseQuery(item, rawName);
  if (matchesAliasOrQuery) {
    score = Math.max(score, 210);
  }

  if (querySignificant.length > 0 && itemTokens.length > 0) {
    let nonEquipMatched = 0;
    let equipMatched = 0;

    querySignificant.forEach((qt) => {
      const exactHit = itemTokenSet.has(qt);
      const prefixHit =
        !exactHit &&
        qt.length >= 4 &&
        itemTokens.some((it) => it.startsWith(qt) || qt.startsWith(it));
      if (exactHit || prefixHit) {
        const w = exactHit ? 1 : 0.75;
        if (EQUIPMENT_WORDS.has(qt)) {
          equipMatched += w;
        } else {
          nonEquipMatched += w;
        }
      }
    });

    const matchedCount = nonEquipMatched + equipMatched;
    // Si solo coincidió equipo (ej. "mancuerna") sin verbo ni músculo, descartar
    if (nonEquipMatched === 0 && !queryPattern && !matchesAliasOrQuery) {
      return { score: 0, patternMatch: false };
    }

    const queryRecall = matchedCount / querySignificant.length;
    const itemPrecision = matchedCount / itemTokens.length;
    const equipBonus = equipMatched * 35;

    if (matchedCount >= 1 && (queryRecall >= 0.45 || matchesAliasOrQuery)) {
      score = Math.max(
        score,
        (matchesAliasOrQuery ? 140 : 40) + Math.round(queryRecall * 145 + itemPrecision * 85 + equipBonus)
      );
    } else if (querySignificant.length === 1 && nonEquipMatched >= 1) {
      score = Math.max(score, 150 + Math.round(itemPrecision * 60));
    }
  }

  // Bono fuerte si coincide exactamente el patrón de movimiento
  const exactPatternMatch = Boolean(queryPattern && itemPattern && queryPattern === itemPattern);
  if (exactPatternMatch && score > 0) {
    score += 95;
  } else if (queryPattern && !itemPattern) {
    // El candidato no tiene el mismo patrón detectado → penalizar para no marcar exacto falso
    score = Math.min(score, 185);
  }

  // Revisión ligera de equipo incompatible (ej. barra vs mancuerna)
  const qEquip = detectEquipmentGroup(qNorm);
  const iEquip = detectEquipmentGroup(itemNorm);
  if (qEquip >= 0 && iEquip >= 0 && qEquip !== iEquip) {
    score = Math.max(0, score - 65);
  }

  if (score > 0 && muscleNorm) {
    const hitsMuscle = querySignificant.some((qt) => qt.length >= 4 && muscleNorm.includes(qt));
    if (hitsMuscle) score += 20;
  }

  // Contexto del bloque muscular actual (ej. "Cuádriceps y Aductor" -> Extensión de piernas / Prensa de pierna)
  if (score > 0 && blockContext?.muscleSet && blockContext.muscleSet.size > 0) {
    const combinedItem = `${muscleNorm} ${itemNorm}`;
    let matchedBlockMuscle = false;
    blockContext.muscleSet.forEach((mTag) => {
      if (mTag === 'cuadriceps' && /\b(cuadriceps?|piernas?|hack|sentadilla|prensa)\b/.test(combinedItem)) {
        matchedBlockMuscle = true;
      } else if (mTag === 'femoral' && /\b(femorales?|isquios?|isquiotibiales?)\b/.test(combinedItem)) {
        matchedBlockMuscle = true;
      } else if (mTag === 'gluteo' && /\b(gluteos?|hip\s*thrust|patada)\b/.test(combinedItem)) {
        matchedBlockMuscle = true;
      } else if (mTag === 'aductor' && /\b(aductores?)\b/.test(combinedItem)) {
        matchedBlockMuscle = true;
      } else if (mTag === 'abductor' && /\b(abductores?)\b/.test(combinedItem)) {
        matchedBlockMuscle = true;
      } else if (mTag === 'pierna' && /\b(piernas?|cuadriceps?|femorales?|gluteos?|aductores?|abductores?|prensa|sentadilla|desplante)\b/.test(combinedItem)) {
        matchedBlockMuscle = true;
      } else if (mTag === 'pecho' && /\b(pecho|pectoral)\b/.test(combinedItem)) {
        matchedBlockMuscle = true;
      } else if (mTag === 'espalda' && /\b(espalda|dorsal)\b/.test(combinedItem)) {
        matchedBlockMuscle = true;
      } else if (mTag === 'hombro' && /\b(hombros?|deltoides?)\b/.test(combinedItem)) {
        matchedBlockMuscle = true;
      } else if (mTag === 'triceps' && /\b(triceps?)\b/.test(combinedItem)) {
        matchedBlockMuscle = true;
      } else if (mTag === 'biceps' && /\b(biceps?)\b/.test(combinedItem)) {
        matchedBlockMuscle = true;
      }
    });

    if (matchedBlockMuscle) {
      score += 80;
    } else if (blockContext.groupPolarity === 'lower' && /\b(triceps?|biceps?|pecho|pectoral|hombro|dorsal|espalda)\b/.test(muscleNorm)) {
      score = Math.max(0, score - 140);
    } else if (blockContext.groupPolarity === 'upper' && /\b(cuadriceps?|femoral|gluteo|pierna|pantorrilla|aductor|abductor)\b/.test(muscleNorm)) {
      score = Math.max(0, score - 140);
    }

    // Desempate específico de Prensa en bloque de Cuádriceps/Pierna (prioriza prensa de pierna sobre pantorrilla)
    if (
      queryPattern === 'prensa' &&
      (blockContext.muscleSet.has('cuadriceps') || blockContext.muscleSet.has('pierna')) &&
      !/\b(pantorrilla|gemelo)\b/.test(qNorm)
    ) {
      if (/\b(pantorrilla|gemelo|soleo)\b/.test(combinedItem)) {
        score = Math.max(0, score - 180);
      } else if (/\b(cuadriceps?|pierna|45|inclinada|horizontal|leg\s*press)\b/.test(combinedItem)) {
        score += 90;
      }
    }
  }

  return { score, patternMatch: exactPatternMatch || (!queryPattern && itemNorm === qNorm) };
}

function formatSuggestionItem(item) {
  return {
    id: item?.id || undefined,
    name: String(item?.name || item?.nombre || item?.ejercicio || 'Ejercicio').trim(),
    muscle_group: String(item?.muscle_group || item?.zonaMuscular || 'General').trim(),
    equipment_type: String(item?.equipment_type || item?.zona || 'Máquina').trim(),
    animation_url: String(item?.animation_url || '').trim(),
  };
}

function matchExerciseAgainstCatalog(rawName, safeCatalog, blockContext = null) {
  const queryNorm = normalizeExerciseText(rawName);
  const queryTokens = getSignificantTokens(queryNorm);
  const queryPattern = extractMovementPattern(queryNorm, blockContext);

  const scored = safeCatalog
    .map((item) => {
      const { score, patternMatch } = scoreCatalogCandidate(item, rawName, queryTokens, blockContext);
      return { item, score, patternMatch };
    })
    .filter((entry) => entry.score >= 145)
    .sort((a, b) => b.score - a.score);

  const deduped = [];
  const seenNames = new Set();
  for (const entry of scored) {
    const nKey = normalizeExerciseText(entry.item.name || entry.item.nombre || '');
    if (!nKey || seenNames.has(nKey)) continue;
    seenNames.add(nKey);
    deduped.push(entry);
    if (deduped.length >= 4) break;
  }

  const suggestions = deduped.map((d) => formatSuggestionItem(d.item));
  const top = deduped[0];
  const second = deduped[1];

  let status = 'unknown';
  let matchedExercise = null;

  if (top) {
    const isStrongExact =
      top.score >= 900 ||
      ((!queryPattern || top.patternMatch) &&
        top.score >= 250 &&
        (!second || top.score - second.score >= 65));
    if (isStrongExact) {
      status = 'exact';
      matchedExercise = suggestions[0];
    } else {
      status = 'ambiguous';
    }
  }

  return { status, matchedExercise, suggestions };
}

function formatBlockTitle(cleaned = '') {
  const trimmed = String(cleaned || '').replace(/:+$/, '').trim();
  if (!trimmed) return 'Rutina importada';
  if (trimmed === trimmed.toUpperCase()) {
    return trimmed
      .toLowerCase()
      .replace(/(?:^|\s)\S/g, (ch) => ch.toUpperCase());
  }
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

/**
 * Analiza texto pegado (WhatsApp/Notas) separando notas del coach, múltiples días/bloques y biseries.
 * @param {string} rawText
 * @param {Array<Record<string, any>>} catalog
 * @returns {{
 *   notes: string[],
 *   blocks: Array<{ id: string, title: string, items: Array<Record<string, any>> }>,
 *   allItems: Array<Record<string, any>>,
 * }}
 */
export function parseRoutineText(rawText = '', catalog = []) {
  const safeCatalog = Array.isArray(catalog)
    ? catalog.filter((ex) => ex && (ex.name || ex.nombre || ex.ejercicio) && ex.is_active !== false)
    : [];

  const lines = String(rawText || '').split(/\r?\n/);
  const notes = [];
  const blocks = [];
  const allItems = [];
  let currentBlock = null;
  let supersetCounter = 0;

  const ensureCurrentBlock = () => {
    if (!currentBlock) {
      currentBlock = {
        id: `blk-${blocks.length + 1}`,
        title: 'Rutina importada',
        items: [],
      };
      blocks.push(currentBlock);
    }
    return currentBlock;
  };

  lines.forEach((rawLine, lineIdx) => {
    const cleaned = cleanVisualNoise(rawLine);
    if (!cleaned) return;

    const currentBlockCtx = extractBlockMuscleContext(currentBlock?.title || '');
    const kind = classifyCleanedLine(cleaned, currentBlockCtx);

    if (kind === 'ignore') return;

    if (kind === 'note') {
      const cleanNoteText = cleaned.replace(/\s*__VS__\s*/g, ' vs ').trim();
      if (cleanNoteText && !notes.includes(cleanNoteText)) {
        notes.push(cleanNoteText);
      }
      return;
    }

    if (kind === 'section') {
      const title = formatBlockTitle(cleaned);
      if (currentBlock && currentBlock.items.length === 0) {
        currentBlock.title = title;
      } else {
        currentBlock = {
          id: `blk-${blocks.length + 1}`,
          title,
          items: [],
        };
        blocks.push(currentBlock);
      }
      return;
    }

    const block = ensureCurrentBlock();

    if (kind === 'superset') {
      const parts = splitSupersetParts(cleaned) || [];
      const extractedParts = parts.map((p) => extractSetsRepsAndNotes(p));
      const sharedExplicit = extractedParts.find((ep) => ep.hasExplicit);
      const sharedSeries = sharedExplicit ? sharedExplicit.series : 3;
      const sharedReps = sharedExplicit ? sharedExplicit.reps : '10';

      const ssLetter =
        SUPERSET_LETTERS[supersetCounter % SUPERSET_LETTERS.length] || `S${supersetCounter + 1}`;
      const supersetId = `ss-${block.id}-${supersetCounter + 1}`;
      supersetCounter += 1;

      const blockCtx = extractBlockMuscleContext(block.title);
      extractedParts.forEach((ep, partIdx) => {
        if (!ep.rawName || ep.rawName.length < 2) return;
        const seriesVal = ep.hasExplicit ? ep.series : sharedSeries;
        const repsVal = ep.hasExplicit ? ep.reps : sharedReps;
        const match = matchExerciseAgainstCatalog(ep.rawName, safeCatalog, blockCtx);
        const capName = ep.rawName.charAt(0).toUpperCase() + ep.rawName.slice(1);
        const item = {
          lineId: `parsed-${lineIdx}-p${partIdx}-${normalizeExerciseText(ep.rawName).slice(0, 10).replace(/\s+/g, '-')}`,
          blockId: block.id,
          blockTitle: block.title,
          rawLine: String(rawLine).trim(),
          rawName: capName,
          techNote: ep.techNote || '',
          series: seriesVal,
          reps: repsVal,
          supersetId,
          supersetGroup: ssLetter,
          groupLabel: partIdx === 0 ? 'A' : partIdx === 1 ? 'B' : 'C',
          ...match,
        };
        block.items.push(item);
        allItems.push(item);
      });
      return;
    }

    // kind === 'exercise'
    const ep = extractSetsRepsAndNotes(cleaned);
    if (!ep.rawName || ep.rawName.length < 2) return;

    const blockCtx = extractBlockMuscleContext(block.title);
    const match = matchExerciseAgainstCatalog(ep.rawName, safeCatalog, blockCtx);
    const capName = ep.rawName.charAt(0).toUpperCase() + ep.rawName.slice(1);
    const item = {
      lineId: `parsed-${lineIdx}-${normalizeExerciseText(ep.rawName).slice(0, 12).replace(/\s+/g, '-')}`,
      blockId: block.id,
      blockTitle: block.title,
      rawLine: String(rawLine).trim(),
      rawName: capName,
      techNote: ep.techNote || '',
      series: ep.series,
      reps: ep.reps,
      supersetId: null,
      supersetGroup: null,
      groupLabel: null,
      ...match,
    };
    block.items.push(item);
    allItems.push(item);
  });

  const nonEmptyBlocks = blocks.filter((b) => Array.isArray(b.items) && b.items.length > 0);
  return {
    notes,
    blocks: nonEmptyBlocks,
    allItems,
  };
}

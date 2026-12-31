import { matchesExerciseQuery, normalizeExerciseText } from '../data/weeklyPlansCatalog.js';
import { normalizeExerciseAliases } from './exerciseCatalog.js';
import { inferExerciseTechniqueMeta } from './routineAnalyzer.js';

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
  'hipertrofia',
  'fuerza',
  'potencia',
  'foco',
  'bombeo',
  'pump',
  'cardio',
  'metabolico',
  'circuito',
  'activacion',
  'movilidad',
  'frecuencia',
]);

const NOTE_INSTRUCTION_REGEX =
  /\b(ejecutaran|ejecutar|ejecuta|bajaran|bajar|subiran|subir|descansar|descansa|mantener|manten|tecnica|respirar|respira|aproximacion|calentamiento|estiramiento|cadencia|sin impulso|espalda recta|rango completo|entre series|hidratacion|recordatorio|indicaciones?|observaciones?|importante)\b/i;

const CUE_INSTRUCTION_START_REGEX =
  /^(?:en\s+|procura(?:r)?|evita(?:r)?|enfoca(?:te|rse)?|recuerda|trata\s+de|no\s+olvides|si\s+sientes|mant[eé]n|baja(?:r)?\s+controlad|controla(?:r)?\s+la)\b/i;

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
  /\b(cross\s*over|crossover|cables?|poleas?|mancuernas?|barras?|smith|prensa|sentadillas?|desplantes?|zancadas?|extension(?:es)?|curls?|press|remos?|jalon(?:es)?|elevacion(?:es)?|abductor(?:es)?|aductor(?:es)?|patada|fondos?|pull\s*over|pullover|hip\s*thrust|peso\s*muerto|face\s*pull|pec\s*fly|peck?\s*deck|cristos?|aperturas?|martillo|predicador|pantorrillas?|gemelos?|dominadas?|crunch|plancha|encogimientos?|shrugs?|caminadora|bicicleta|bici|eliptica|escaladora|burpees?)\b/i;

const CARDIO_EQUIPMENT_REGEX =
  /\b(caminadora|bicicleta|bici(?:\s*(?:estatica|fija))?|eliptica|escaladora|remo\s*cardio|saltar\s*(?:la\s*)?cuerda|salto\s*(?:de|con)\s*cuerda)\b/i;

const DAY_HEADER_REGEX =
  /^(?:dia\s*\d+|semana\s*\d+|lunes|martes|miercoles|jueves|viernes|sabado|domingo|sesion\s*[a-z0-9]+|bloque\s*[a-z0-9]+|entrenamiento\s*[a-z0-9]+)\b/i;

const SUPERSET_HEADER_REGEX =
  /^(biserie|triserie|superserie|superset|circuito)(?:\s*[a-z0-9#º°-]+)?\s*[:\-–—]?\s*(.*)$/i;

const SUPERSET_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

function cleanVisualNoise(line = '') {
  return String(line || '')
    .replace(/🆚/g, ' __VS__ ')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, ' ')
    .replace(
      /(\d{1,2})\s*\*\s*(\d{1,2}(?:\s*[-–a/]\s*\d{1,2})*|al\s+fallo|\d{1,2}\s*(?:s|seg|segundos?|min|minutos?))/gi,
      '$1x$2'
    )
    .replace(/[*“”‘’"`]+/g, '')
    .replace(/^(?:\s*(?:\(?\d{1,2}\)?[\s.):\-–—]+|[-•▪▫◦→➤▶✓✔☑]+))+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractAlphanumericSupersetPrefix(cleaned = '') {
  const str = String(cleaned || '').trim();
  if (!str) return null;
  const letterDigit = str.match(/^([A-H])(\d)[\s.):\-–—]+(.+)$/i);
  if (letterDigit) {
    return {
      prefixKey: `L-${letterDigit[1].toUpperCase()}`,
      restText: letterDigit[3].trim(),
    };
  }
  const digitLetter = str.match(/^(\d{1,2})([A-C])[\s.):\-–—]+(.+)$/i);
  if (digitLetter) {
    return {
      prefixKey: `N-${digitLetter[1]}`,
      restText: digitLetter[3].trim(),
    };
  }
  return null;
}

function parseSupersetHeaderLine(cleaned = '') {
  const str = String(cleaned || '').trim();
  if (!str) return null;
  const match = str.match(SUPERSET_HEADER_REGEX);
  if (!match) return null;
  const keyword = String(match[1] || '').toLowerCase();
  const remainder = String(match[2] || '').trim();
  const maxItems = /triserie|circuito/i.test(keyword) ? 3 : 2;
  return {
    keyword,
    maxItems,
    remainder,
  };
}

function parseSeriesOnlyRemainder(remainder = '') {
  const cleanRem = String(remainder || '').replace(/[()[\]]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleanRem) return { isSeriesOnly: true, seriesOverride: null };
  const m = cleanRem.match(
    /^(?:de\s+)?(?:(\d{1,2})\s*(?:series?|rondas?|vueltas?|sets?)|x\s*(\d{1,2}))$/i
  );
  if (!m) return { isSeriesOnly: false, seriesOverride: null };
  const rawNum = Number(m[1] || m[2]);
  const seriesOverride = Number.isFinite(rawNum) && rawNum >= 1 && rawNum <= 12 ? rawNum : null;
  return { isSeriesOnly: true, seriesOverride };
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
  if (/\b(extension(?:es)?\s+(?:de\s+|a\s+\d+\s+)?(?:piernas?|cuadriceps?|rodilla)|extension(?:es)?\s+a\s+(?:1|2|una|dos)\s+piernas?|leg\s+extension)\b/.test(t)) {
    return 'extension_cuadriceps';
  }
  if (
    /\b(jalon(?:es)?\s+(?:de\s+|para\s+)?triceps?|extension(?:es)?\s+(?:de\s+)?(?:triceps?|cuerda|polea|triangulo|a\s+(?:1|una)\s+mano|trasnuca|sobre\s+cabeza)|copa\s+(?:a\s+una\s+mano|dos\s+manos|con\s+mancuerna|triceps?)|patada\s+(?:de\s+|para\s+)?triceps?|press\s+cerrado)\b/.test(t) ||
    (/\bpatada\b/.test(t) && !/\bgluteo\b/.test(t) && (blockContext?.muscleSet?.has('triceps') || blockContext?.groupPolarity === 'upper'))
  ) {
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
  if (/\bencogimientos?\b.*\b(cuerda|polea|maquina|abdom|core)\b/.test(t)) {
    return 'core_abs';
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
  if (/\b(patada(?:\s+(?:de|para)\s+gluteos?|\s+en\s+polea|\s+trasera)?|kickback)\b/.test(t)) {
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
  if (
    /\b(crunch|plancha|rueda\s+abdominal|oblicuos?|bicicleta\s+para\s+abdomen|hipopresivos?)\b/.test(t) ||
    (/\belevacion(?:es)?\s+de\s+piernas?\b/.test(t) && !/\bbanco\b/.test(t))
  ) {
    return 'core_abs';
  }
  if (/\b(encogimientos?|shrugs?)\b/.test(t) && !/\b(cuerda|polea|maquina|abdom|core)\b/.test(t)) {
    return 'encogimiento_trapecio';
  }
  if (/\b(caminadora|bicicleta|bici|eliptica|escaladora|remo\s*cardio|burpees?|cardio)\b/.test(t) && !/para\s+abdomen/.test(t)) {
    return 'cardio';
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

function formatExtractedRepsToken(rawRepsToken = '') {
  return String(rawRepsToken || '10')
    .replace(/\s*[-–]\s*/g, '-')
    .replace(/\s*\/\s*/g, '/')
    .replace(/\s+a\s+/gi, '-')
    .replace(/\b(?:seg|segundos?)\b/gi, 's')
    .replace(/\bminutos?\b/gi, 'min')
    .replace(/(\d)\s+s\b/gi, '$1s')
    .replace(/(\d)\s+min\b/gi, '$1 min')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractInlineRestSeconds(segment = '') {
  let text = String(segment || '').trim();
  let restSeconds = null;

  const updateRest = (rawSecs) => {
    if (Number.isFinite(rawSecs) && rawSecs > 0) {
      restSeconds = Math.min(600, Math.max(15, Math.round(rawSecs)));
    }
  };

  // 1) "1:30 desc" / "1:30 min de descanso"
  text = text.replace(
    /\b(\d)\s*:\s*(\d{2})\s*(?:min(?:utos?)?\s*)?(?:de\s*)?desc(?:anso|ansar)?\.?\b/gi,
    (_, mins, secs) => {
      updateRest(Number(mins) * 60 + Number(secs));
      return ' ';
    }
  );

  // 2) "desc 2 min" / "descanso de 90s" / "descansar 60 seg"
  text = text.replace(
    /\bdesc(?:anso|ansar)?\.?\s*(?:de\s*)?(\d{1,3})\s*(s|seg|segundos?|min|minutos?)\b/gi,
    (_, numStr, unitStr) => {
      const n = Number(numStr);
      const isMin = /^min/i.test(String(unitStr || ''));
      updateRest(isMin ? n * 60 : n);
      return ' ';
    }
  );

  // 3) "90s de descanso" / "2 min desc"
  text = text.replace(
    /\b(\d{1,3})\s*(s|seg|segundos?|min|minutos?)\s*(?:de\s*)?desc(?:anso)?\.?\b/gi,
    (_, numStr, unitStr) => {
      const n = Number(numStr);
      const isMin = /^min/i.test(String(unitStr || ''));
      updateRest(isMin ? n * 60 : n);
      return ' ';
    }
  );

  return {
    text: text.replace(/\s+/g, ' ').trim(),
    restSeconds,
  };
}

function extractTechNotesAndClean(segment = '') {
  const { text: restCleaned, restSeconds } = extractInlineRestSeconds(segment);
  let text = restCleaned;
  const techParts = [];

  // Extraer notas técnicas comunes + RIR/RPE/tempo/unilateral/jerga 2a persona antes de buscar ejercicio
  const techPatterns = [
    /\b\d+\s+pesos?\s+\d+(?:\s*(?:y|,|\/|-)\s*\d+)?\b/gi,
    /\b\d+\s+pesos?\b/gi,
    /\bRIR\s*\d+(?:\s*[-–]\s*\d+)?\b/gi,
    /\bRPE\s*\d+(?:\s*[-–]\s*\d+)?\b/gi,
    /\btempo\s*\d\s*[-–]\s*\d\s*[-–]\s*\d(?:\s*[-–]\s*\d)?\b/gi,
    /\b(?:subes|bajas|haces|mantienes|sostienes|aguantas|controlas)\s+\d+(?:\s*(?:s|seg|segundos?|reps?|veces?|pasos?))?(?:\s+(?:abajo|arriba|al\s+final|en\s+contraccion))?\b/gi,
    /\b(?:apretando|aprietas|sosteniendo|sostener|sostienes|manteniendo|mantener|mantienes|aguantando|aguantar|aguantas|con\s+pausa\s+de?)\s+\d+\s*(?:s|seg|segundos?)(?:\s+(?:abajo|arriba|al\s+final|en\s+contraccion))?\b/gi,
    /\b\d+\s*(?:s|seg|segundos?)\s+(?:abajo|arriba|de\s+pausa|en\s+cada\s+rep(?:eticion)?|aguantando|sosteniendo)\b/gi,
    /\b(?:bajada|excentrica|negativa)\s+lenta(?:\s+\d+\s*(?:s|seg|segundos?))?\b/gi,
    /\bapretando\s+(?:abajo|arriba)\b/gi,
    /\bpausa\s+(?:de\s+\d+\s*(?:s|seg|segundos?)\s+)?(?:arriba|abajo|al\s+final)\b/gi,
    /\bdrop\s*sets?\b/gi,
    /\brest\s*[- ]?\s*pause\b/gi,
    /\bcon\s+(?:liga|banda)\b/gi,
    /\bsin\s+descanso\b/gi,
    /\bparciales(?:\s+al\s+final)?\b/gi,
    /\bunilateral\b/gi,
    /\bexc[eé]ntrica\s+lenta\b/gi,
    /\bnegativa\s+lenta\b/gi,
    /\bsin\s+bloquear(?:\s+(?:rodillas?|codos?))?\b/gi,
    /\b(?:hasta(?:\s+el)?|al)\s+fallo\b/gi,
    /\bpausa\s+de?\s*\d+\s*(?:s|seg|segundos?)\b/gi,
    /\bisometr(?:ia|ico|ica)\s*\d*\s*(?:s|seg|segundos?)?\b/gi,
    /\b(?:en\s+)?piramid(?:e|al)\b/gi,
    /\bcontrolad[oa]s?\b/gi,
  ];

  // Marcadores de cierre en línea de cardio (ej. "al final 30 min de bicicleta")
  if (CARDIO_EQUIPMENT_REGEX.test(text)) {
    text = text.replace(/\b(?:al\s+final|para\s+terminar|al\s+terminar|de\s+cierre)\b/gi, (match) => {
      const cleanMatch = match.trim();
      if (cleanMatch && !techParts.includes(cleanMatch)) techParts.push(cleanMatch);
      return ' ';
    });
  }

  techPatterns.forEach((re) => {
    text = text.replace(re, (match) => {
      const cleanMatch = match.trim();
      if (cleanMatch && !techParts.includes(cleanMatch)) {
        techParts.push(cleanMatch);
      }
      return ' ';
    });
  });

  // Unilateral abreviado (c/l, c/u, por lado, cada lado, c/pierna, c/brazo)
  const unilateralRx =
    /\b(?:c\s*\/\s*(?:l|u|pierna|brazo|lado)|(?:por|cada)\s+(?:lado|pierna|brazo))\b/gi;
  if (unilateralRx.test(text)) {
    text = text.replace(unilateralRx, ' ');
    if (!techParts.some((p) => /por lado|unilateral/i.test(p))) {
      techParts.push('por lado');
    }
  }

  // Extraer paréntesis técnicos o aclaraciones largas de ejecución
  text = text.replace(/\(([^)]+)\)/g, (full, inner) => {
    const cleanInner = String(inner || '')
      .replace(/^(?:[\s,.;·]|y\b|e\b|o\b)+|(?:[\s,.;·]|\by|\be|\bo)+$/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleanInner) return ' ';
    const normInner = normalizeExerciseText(cleanInner);
    if (
      cleanInner.length > 12 ||
      /\d+\s*[x×]\s*\d+|fallo|drop|peso|pausa|seg|lento|lenta|control|unilateral|serie|rir|rpe|tempo|exc[eé]ntric|negativ|bloquear|sube|baja|aguant|sost|mant|liga|banda|parcial|descanso|espalda|rodilla|codo/.test(
        normInner
      )
    ) {
      if (cleanInner && !techParts.includes(cleanInner)) {
        techParts.push(cleanInner);
      }
      return ' ';
    }
    return full;
  });

  return {
    text: text.replace(/\s+/g, ' ').trim(),
    techNote: techParts.join(' · '),
    restSeconds,
  };
}

function extractSetsRepsAndNotes(cleanedSegment = '') {
  const { text: preCleaned, techNote, restSeconds } = extractTechNotesAndClean(cleanedSegment);
  let text = preCleaned;
  let series = 3;
  let reps = '10';
  let hasExplicit = false;

  const repsTokenSrc =
    '(\\d{1,2}\\s*(?:[-–]\\s*\\d{1,2}\\s*)?(?:s|seg|segundos?|min|minutos?)|\\d{1,2}\\s+a\\s+\\d{1,2}|\\d{1,2}(?:\\s*[-–/]\\s*\\d{1,2}){0,4}|al\\s+fallo)';

  // 1) "4x10", "3 x 12-15", "3x45s", "4x1 min", "4x12/10/8/8", "4x15-12-10-8", "3x al fallo"
  const xPattern = new RegExp(
    `(?:^|\\s)(\\d{1,2})\\s*[xX×]\\s*${repsTokenSrc}(?:\\s*(?:reps?|repeticiones))?(?=\\s|$|[.,;])`,
    'i'
  );
  const xMatch = text.match(xPattern);
  if (xMatch) {
    series = Math.max(1, Math.min(12, Number(xMatch[1]) || 3));
    reps = formatExtractedRepsToken(xMatch[2] || '10');
    hasExplicit = true;
    text = `${text.slice(0, xMatch.index)} ${text.slice((xMatch.index || 0) + xMatch[0].length)}`;
  } else {
    // 2) "4 series de 10", "3 series x 30-40s", "4 de 12/10/8/8"
    const dePattern = new RegExp(
      `(?:^|\\s)(\\d{1,2})\\s*(?:series?\\s*(?:de|x|×)?|s\\s*x|de)\\s*${repsTokenSrc}(?:\\s*(?:reps?|repeticiones))?(?=\\s|$|[.,;])`,
      'i'
    );
    const deMatch = text.match(dePattern);
    if (deMatch) {
      series = Math.max(1, Math.min(12, Number(deMatch[1]) || 3));
      reps = formatExtractedRepsToken(deMatch[2] || '10');
      hasExplicit = true;
      text = `${text.slice(0, deMatch.index)} ${text.slice((deMatch.index || 0) + deMatch[0].length)}`;
    } else {
      // 3) Pirámide sin "Nx" de 3-5 pasos (ej. "15-12-10-8", "12/10/8/8")
      const standalonePyramidMatch = text.match(
        /(?:^|\s)(\d{1,2}(?:\s*[-–/]\s*\d{1,2}){2,4})(?=\s|$|[.,;])/
      );
      if (standalonePyramidMatch) {
        const pyToken = formatExtractedRepsToken(standalonePyramidMatch[1]);
        const steps = pyToken.split(/[-/]/).map(Number);
        if (steps.length >= 3 && steps.length <= 5 && steps.every((n) => n >= 1 && n <= 60)) {
          series = steps.length;
          reps = pyToken;
          hasExplicit = true;
          text = `${text.slice(0, standalonePyramidMatch.index)} ${text.slice(
            (standalonePyramidMatch.index || 0) + standalonePyramidMatch[0].length
          )}`;
        }
      }

      if (!hasExplicit) {
        // 4) Reps naturales ("24 pasos", "15 pesadas", "15 movimientos", "15 reps") o número suelto 5–50 después del nombre
        const naturalUnitPattern =
          /(?:^|\s)(\d{1,2}(?:\s*[-–]\s*\d{1,2})?)\s*(pasos|pesadas|movimientos|reps?|repeticiones)(?=\s|$|[.,;])/i;
        const naturalMatch = text.match(naturalUnitPattern);
        if (naturalMatch) {
          const numVal = naturalMatch[1].replace(/\s*[-–]\s*/g, '-').trim();
          const unitRaw = String(naturalMatch[2] || '').toLowerCase();
          reps = /^(?:pasos|pesadas|movimientos)$/.test(unitRaw)
            ? `${numVal} ${unitRaw}`
            : numVal;
          hasExplicit = true;
          text = `${text.slice(0, naturalMatch.index)} ${text.slice(
            (naturalMatch.index || 0) + naturalMatch[0].length
          )}`;
        } else {
          const trailingReps = text.match(
            /\s+(?!\d+\s*(?:pesos?|seg|segundos?|min|minutos?))(\d{1,2}(?:\s*[-–]\s*\d{1,2})?)\s*$/i
          );
          const firstTrailingNum = trailingReps ? Number(trailingReps[1].split(/[-–]/)[0]) : 0;
          if (trailingReps && firstTrailingNum >= 5 && firstTrailingNum <= 50) {
            reps = trailingReps[1].replace(/\s*[-–]\s*/g, '-').trim();
            hasExplicit = true;
            text = text.slice(0, trailingReps.index).trim();
          } else {
            const cardioDurationMatch = text.match(
              /(?:^|\s)(\d{1,3}(?:\s*[-–]\s*\d{1,3})?)\s*(min|minutos?|s|seg|segundos?)(?:\s+de)?(?=\s|$|[.,;])/i
            );
            if (cardioDurationMatch && CARDIO_EQUIPMENT_REGEX.test(text)) {
              const durNum = cardioDurationMatch[1].replace(/\s*[-–]\s*/g, '-').trim();
              const isMinUnit = /^min/i.test(cardioDurationMatch[2] || '');
              series = 1;
              reps = `${durNum} ${isMinUnit ? 'min' : 's'}`;
              hasExplicit = true;
              text = `${text.slice(0, cardioDurationMatch.index)} ${text.slice(
                (cardioDurationMatch.index || 0) + cardioDurationMatch[0].length
              )}`;
            }
          }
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
    .replace(/[-–—:|()[\].,·]+/g, ' ')
    .replace(/\b(?:reps?|repeticiones|series)\b/gi, ' ')
    .replace(/^(?:de|en|con|y|e|o)\s+/i, '')
    .replace(/\s+(?:de|en|con|y|e|o)$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    rawName,
    series,
    reps,
    techNote,
    restSeconds,
    hasExplicit,
  };
}

function splitSupersetParts(cleaned = '', { allowSlashAndY = false } = {}) {
  // Prioridad de separadores explícitos de biserie/triserie
  const explicitSep = /\s*(?:__VS__|\bvs\.?\b|\btriserie\b|\bbiserie\b|\bsuperserie\b|\bsuperset\b)\s*/i;
  if (explicitSep.test(cleaned)) {
    const parts = cleaned
      .split(explicitSep)
      .map((p) => p.trim())
      .filter((p) => p.length >= 2);
    if (parts.length >= 2) return parts.slice(0, 3);
  }

  // Separador " + " entre dos o tres ejercicios
  if (/\s+\+\s+/.test(cleaned)) {
    const plusParts = cleaned
      .split(/\s+\+\s+/)
      .map((p) => p.trim())
      .filter((p) => p.length >= 3);
    if (plusParts.length >= 2) {
      const bothLookLikeExercises = plusParts.every((part) => {
        const norm = normalizeExerciseText(part);
        return (
          Boolean(extractMovementPattern(norm)) ||
          EXERCISE_OR_EQUIPMENT_KEYWORD_REGEX.test(part) ||
          /\d+\s*[x×]\s*\d+/.test(part)
        );
      });
      if (bothLookLikeExercises || allowSlashAndY) return plusParts.slice(0, 3);
    }
  }

  // Separador "/" protegiendo pirámides (12/10/8) y abreviaturas (c/l, c/u, c/pierna, c/brazo)
  if (cleaned.includes('/')) {
    const masked = cleaned
      .replace(/\b(c|cada)\s*\/\s*(l|u|pierna|brazo|lado|mano)\b/gi, '$1__SLASH__$2')
      .replace(/(\d)\s*\/\s*(\d)/g, '$1__SLASH__$2');
    if (masked.includes('/')) {
      const slashParts = masked
        .split(/\s*\/\s*/)
        .map((p) => p.replace(/__SLASH__/g, '/').trim())
        .filter((p) => p.length >= 3);
      if (slashParts.length >= 2) {
        const lookLikeExercises = slashParts.every((part) => {
          const norm = normalizeExerciseText(part);
          return (
            Boolean(extractMovementPattern(norm)) ||
            EXERCISE_OR_EQUIPMENT_KEYWORD_REGEX.test(part) ||
            /\d+\s*[x×]\s*\d+/.test(part)
          );
        });
        if (lookLikeExercises || allowSlashAndY) {
          return slashParts.slice(0, 3);
        }
      }
    }
  }

  // Separador " y " solo cuando proviene de un encabezado explícito (allowSlashAndY)
  if (allowSlashAndY && /\s+y\s+/i.test(cleaned)) {
    const yParts = cleaned
      .split(/\s+y\s+/i)
      .map((p) => p.trim())
      .filter((p) => p.length >= 3);
    if (yParts.length >= 2) {
      const lookLikeExercises = yParts.every((part) => {
        const norm = normalizeExerciseText(part);
        return (
          Boolean(extractMovementPattern(norm)) ||
          EXERCISE_OR_EQUIPMENT_KEYWORD_REGEX.test(part) ||
          /\d+\s*[x×]\s*\d+/.test(part)
        );
      });
      if (lookLikeExercises) return yParts.slice(0, 3);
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

  // 1) Notas generales, cues instruccionales, calentamiento/estiramiento o cierre sin máquina
  const isClosingOrWarmupWithoutEquipment =
    /^(?:calentamiento|enfriamiento|estirar|estiramiento|cardio\s+opcional|al\s+final|para\s+terminar|movilidad)\b/i.test(
      norm
    ) && !CARDIO_EQUIPMENT_REGEX.test(norm);
  if (isClosingOrWarmupWithoutEquipment && !extracted.hasExplicit) {
    return 'note';
  }
  if (/^cardio\s+\d+\s*(?:min|minutos?|s|seg)\b/i.test(norm) && !CARDIO_EQUIPMENT_REGEX.test(norm)) {
    return 'note';
  }
  if (GENERIC_NOTE_TITLE_REGEX.test(norm) && !hasRealExercise) {
    return 'note';
  }
  if (
    !hasExplicitOrSetTech &&
    (CUE_INSTRUCTION_START_REGEX.test(cleaned) || CUE_INSTRUCTION_START_REGEX.test(norm))
  ) {
    return 'note';
  }
  if (!hasRealExercise && NOTE_INSTRUCTION_REGEX.test(norm) && !extracted.hasExplicit) {
    return 'note';
  }
  if (
    /^(?:nota|tip|obs(?:ervaciones?)?|indicaciones?|importante|recordatorio|descansa(?:r)?)\s*:/i.test(
      cleaned
    ) &&
    !extracted.hasExplicit
  ) {
    return 'note';
  }
  if (words.length >= 8 && !hasExplicitOrSetTech && !hasRealExercise) {
    return 'note';
  }

  // 2) Encabezados de sección / día / grupo muscular puro
  if (!hasExplicitOrSetTech) {
    if (DAY_HEADER_REGEX.test(norm) && words.length <= 8 && !hasRealExercise) {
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
  const itemAliases = normalizeExerciseAliases(item.aliases)
    .map((a) => normalizeExerciseText(a))
    .filter(Boolean);
  const muscleNorm = normalizeExerciseText(
    item.muscle_group || item.zonaMuscular || item.grupoMuscular || ''
  );
  if (!qNorm || !itemNorm) return { score: 0, patternMatch: false };

  if (itemNorm === qNorm) return { score: 1000, patternMatch: true };
  if (itemAliases.some((al) => al === qNorm)) return { score: 950, patternMatch: true };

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
  itemAliases.forEach((alNorm) => {
    if (alNorm.includes(qNorm)) {
      score = Math.max(score, 310 + Math.min(70, qNorm.length * 2));
    } else if (qNorm.includes(alNorm) && alNorm.length >= 5) {
      score = Math.max(score, 275);
    } else {
      const alTokens = getSignificantTokens(alNorm);
      const alSet = new Set(alTokens);
      if (querySignificant.length > 0 && alTokens.length > 0) {
        const alHits = querySignificant.filter((qt) => alSet.has(qt)).length;
        const alRecall = alHits / querySignificant.length;
        if (alHits >= 1 && alRecall >= 0.5) {
          score = Math.max(score, 175 + Math.round(alRecall * 120));
        }
      }
    }
  });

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
    machine_name: String(item?.machine_name || '').trim(),
    equipment_key: String(item?.equipment_key || '').trim(),
    animation_url: String(item?.animation_url || '').trim(),
    aliases: normalizeExerciseAliases(item?.aliases),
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

  const suggestions = deduped.map((d) => ({
    ...formatSuggestionItem(d.item),
    score: d.score,
  }));
  const topSuggestions = suggestions.slice(0, 3);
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

  return { status, matchedExercise, suggestions, topSuggestions };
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
  let pendingSuperset = null;
  let activeAlphaPrefix = null;
  let sawBlankLine = false;

  const ensureCurrentBlock = () => {
    if (!currentBlock) {
      currentBlock = {
        id: `blk-${blocks.length + 1}`,
        title: 'Rutina importada',
        items: [],
      };
      blocks.push(currentBlock);
      supersetCounter = 0;
    }
    return currentBlock;
  };

  const allocateSupersetMeta = (block) => {
    const ssLetter =
      SUPERSET_LETTERS[supersetCounter % SUPERSET_LETTERS.length] || `S${supersetCounter + 1}`;
    const supersetId = `ss-${block.id}-${supersetCounter + 1}`;
    supersetCounter += 1;
    return { ssLetter, supersetId };
  };

  const pushParsedItem = (block, ep, rawLine, lineIdx, extra = {}) => {
    if (!ep.rawName || ep.rawName.length < 2) return null;
    const blockCtx = extractBlockMuscleContext(block.title);
    const match = matchExerciseAgainstCatalog(ep.rawName, safeCatalog, blockCtx);
    const capName = ep.rawName.charAt(0).toUpperCase() + ep.rawName.slice(1);
    const partSuffix = extra.partSuffix ? `-${extra.partSuffix}` : '';
    const resolvedTech = inferExerciseTechniqueMeta({
      techNote: ep.techNote || '',
      rawLine: String(rawLine || ''),
      reps: extra.repsOverride ?? ep.reps,
    });
    const item = {
      lineId: `parsed-${lineIdx}${partSuffix}-${normalizeExerciseText(ep.rawName).slice(0, 12).replace(/\s+/g, '-')}`,
      blockId: block.id,
      blockTitle: block.title,
      rawLine: String(rawLine).trim(),
      rawName: capName,
      techNote: ep.techNote || '',
      techniqueType: resolvedTech.type || 'normal',
      techniqueNote: resolvedTech.note || ep.techNote || '',
      dropset: Boolean(resolvedTech.dropset),
      restSeconds: ep.restSeconds ?? null,
      series: extra.seriesOverride ?? ep.series,
      reps: extra.repsOverride ?? ep.reps,
      supersetId: extra.supersetId ?? null,
      supersetGroup: extra.supersetGroup ?? null,
      groupLabel: extra.groupLabel ?? null,
      ...match,
    };
    block.items.push(item);
    allItems.push(item);
    return item;
  };

  const appendTechNoteToItem = (targetItem, rawNoteText) => {
    if (!targetItem) return;
    const cleanedNoteBody = String(rawNoteText || '')
      .replace(/^(?:nota|tip|obs(?:ervaciones?)?|indicaciones?|recordatorio)\s*:\s*/i, '')
      .replace(/^(?:->|↳)+\s*/, '')
      .replace(/^\((.+)\)$/, '$1')
      .trim();
    if (!cleanedNoteBody) return;
    const { text: bodyWithoutRest, restSeconds: noteRest } = extractInlineRestSeconds(cleanedNoteBody);
    if (noteRest != null && targetItem.restSeconds == null) {
      targetItem.restSeconds = noteRest;
    }
    const finalNotePart = (bodyWithoutRest || cleanedNoteBody).trim();
    if (!finalNotePart) return;
    const existingParts = targetItem.techNote
      ? targetItem.techNote.split(' · ').map((s) => s.trim()).filter(Boolean)
      : [];
    const normNew = normalizeExerciseText(finalNotePart);
    if (!existingParts.some((p) => normalizeExerciseText(p) === normNew)) {
      existingParts.push(finalNotePart);
      targetItem.techNote = existingParts.join(' · ');
    }
    const refreshedTech = inferExerciseTechniqueMeta({
      techniqueType: targetItem.techniqueType,
      techNote: targetItem.techNote,
      rawLine: `${targetItem.rawLine || ''} ${cleanedNoteBody}`,
      reps: targetItem.reps,
    });
    targetItem.techniqueType = refreshedTech.type || targetItem.techniqueType || 'normal';
    targetItem.techniqueNote = targetItem.techNote || refreshedTech.note || '';
    if (refreshedTech.dropset) targetItem.dropset = true;
  };

  lines.forEach((rawLine, lineIdx) => {
    const rawTrimmed = String(rawLine || '').trim();
    const cleaned = cleanVisualNoise(rawLine);
    if (!cleaned) {
      pendingSuperset = null;
      activeAlphaPrefix = null;
      sawBlankLine = true;
      return;
    }

    // Detectar encabezados de biserie / triserie / circuito antes de clasificar como sección
    const ssHeader = parseSupersetHeaderLine(cleaned);
    if (ssHeader) {
      pendingSuperset = null;
      activeAlphaPrefix = null;
      const block = ensureCurrentBlock();
      const seriesCheck = parseSeriesOnlyRemainder(ssHeader.remainder);
      const { ssLetter, supersetId } = allocateSupersetMeta(block);

      if (seriesCheck.isSeriesOnly) {
        pendingSuperset = {
          maxItems: ssHeader.maxItems,
          seriesOverride: seriesCheck.seriesOverride,
          supersetId,
          supersetGroup: ssLetter,
          count: 0,
        };
        sawBlankLine = false;
        return;
      }

      const inlineParts = splitSupersetParts(ssHeader.remainder, { allowSlashAndY: true });
      if (inlineParts && inlineParts.length >= 2) {
        const extractedParts = inlineParts.map((p) => extractSetsRepsAndNotes(p));
        const sharedExplicit = extractedParts.find((ep) => ep.hasExplicit);
        const sharedSeries = sharedExplicit ? sharedExplicit.series : 3;
        const sharedReps = sharedExplicit ? sharedExplicit.reps : '10';
        const sharedRest = extractedParts.find((ep) => ep.restSeconds != null)?.restSeconds ?? null;

        extractedParts.forEach((ep, partIdx) => {
          pushParsedItem(block, ep, rawLine, lineIdx, {
            partSuffix: `p${partIdx}`,
            seriesOverride: ep.hasExplicit ? ep.series : sharedSeries,
            repsOverride: ep.hasExplicit ? ep.reps : sharedReps,
            supersetId,
            supersetGroup: ssLetter,
            groupLabel: partIdx === 0 ? 'A' : partIdx === 1 ? 'B' : 'C',
          });
          const last = block.items[block.items.length - 1];
          if (last && last.restSeconds == null && sharedRest != null) {
            last.restSeconds = sharedRest;
          }
        });
        sawBlankLine = false;
        return;
      }

      // Solo vino 1 ejercicio tras "Biserie 1: ..." -> abrir como parte A para esperar B/C
      const cleanPartA = ssHeader.remainder.replace(/^(?:[A-Ca-c][\s.):\-–—]+|[-•]+\s*)/, '').trim();
      const epA = extractSetsRepsAndNotes(cleanPartA);
      const addedA = pushParsedItem(block, epA, rawLine, lineIdx, {
        partSuffix: 'p0',
        supersetId,
        supersetGroup: ssLetter,
        groupLabel: 'A',
      });
      pendingSuperset = {
        maxItems: ssHeader.maxItems,
        seriesOverride: null,
        supersetId,
        supersetGroup: ssLetter,
        count: addedA ? 1 : 0,
      };
      sawBlankLine = false;
      return;
    }

    const alphaPrefix = extractAlphanumericSupersetPrefix(cleaned);
    const effectiveLineForClassify = alphaPrefix ? alphaPrefix.restText : cleaned;
    const currentBlockCtx = extractBlockMuscleContext(currentBlock?.title || '');
    const kind =
      alphaPrefix && extractSetsRepsAndNotes(alphaPrefix.restText).rawName.length >= 2
        ? splitSupersetParts(effectiveLineForClassify)
          ? 'superset'
          : 'exercise'
        : classifyCleanedLine(effectiveLineForClassify, currentBlockCtx);

    if (kind === 'ignore') {
      sawBlankLine = false;
      return;
    }

    if (kind === 'note') {
      const cleanNoteText = cleaned.replace(/\s*__VS__\s*/g, ' vs ').trim();
      const normNote = normalizeExerciseText(cleanNoteText);
      const isGlobalNote =
        /^(?:indicaciones\s+generales|calentamiento|enfriamiento|estirar|estiramiento|movilidad|hidratacion|cardio\s+opcional|recordatorio\s+general)\b/i.test(
          normNote
        ) || cleaned.includes('=');
      const startsWithAttachedMarker =
        /^(?:nota:|tip:|obs(?:ervaciones?)?:|->|↳|\()/i.test(rawTrimmed) ||
        /^(?:nota:|tip:|obs(?:ervaciones?)?:)/i.test(cleaned);
      const lastItem =
        currentBlock && currentBlock.items.length > 0
          ? currentBlock.items[currentBlock.items.length - 1]
          : null;

      if (lastItem && !isGlobalNote && (!sawBlankLine || startsWithAttachedMarker)) {
        appendTechNoteToItem(lastItem, cleanNoteText);
      } else if (cleanNoteText && !notes.includes(cleanNoteText)) {
        notes.push(cleanNoteText);
      }
      sawBlankLine = false;
      return;
    }

    if (kind === 'section') {
      pendingSuperset = null;
      activeAlphaPrefix = null;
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
        supersetCounter = 0;
      }
      sawBlankLine = false;
      return;
    }

    const block = ensureCurrentBlock();

    if (kind === 'superset') {
      pendingSuperset = null;
      activeAlphaPrefix = null;
      const parts = splitSupersetParts(effectiveLineForClassify) || [];
      const extractedParts = parts.map((p) => extractSetsRepsAndNotes(p));
      const sharedExplicit = extractedParts.find((ep) => ep.hasExplicit);
      const sharedSeries = sharedExplicit ? sharedExplicit.series : 3;
      const sharedReps = sharedExplicit ? sharedExplicit.reps : '10';
      const sharedRest = extractedParts.find((ep) => ep.restSeconds != null)?.restSeconds ?? null;
      const { ssLetter, supersetId } = allocateSupersetMeta(block);

      extractedParts.forEach((ep, partIdx) => {
        const created = pushParsedItem(block, ep, rawLine, lineIdx, {
          partSuffix: `p${partIdx}`,
          seriesOverride: ep.hasExplicit ? ep.series : sharedSeries,
          repsOverride: ep.hasExplicit ? ep.reps : sharedReps,
          supersetId,
          supersetGroup: ssLetter,
          groupLabel: partIdx === 0 ? 'A' : partIdx === 1 ? 'B' : 'C',
        });
        if (created && created.restSeconds == null && sharedRest != null) {
          created.restSeconds = sharedRest;
        }
      });
      sawBlankLine = false;
      return;
    }

    // kind === 'exercise'
    let exerciseText = effectiveLineForClassify;
    if (pendingSuperset && !alphaPrefix) {
      exerciseText = exerciseText.replace(/^(?:[A-Ca-c][\s.):\-–—]+|[-•]+\s*)/, '').trim();
    }
    const ep = extractSetsRepsAndNotes(exerciseText);
    if (!ep.rawName || ep.rawName.length < 2) {
      sawBlankLine = false;
      return;
    }

    let supersetId = null;
    let supersetGroup = null;
    let groupLabel = null;
    let seriesOverride = ep.series;

    if (pendingSuperset) {
      supersetId = pendingSuperset.supersetId;
      supersetGroup = pendingSuperset.supersetGroup;
      groupLabel = pendingSuperset.count === 0 ? 'A' : pendingSuperset.count === 1 ? 'B' : 'C';
      if (pendingSuperset.seriesOverride && !ep.hasExplicit) {
        seriesOverride = pendingSuperset.seriesOverride;
      }
      pendingSuperset.count += 1;
      if (pendingSuperset.count >= pendingSuperset.maxItems) {
        pendingSuperset = null;
      }
      activeAlphaPrefix = null;
    } else if (alphaPrefix) {
      if (
        activeAlphaPrefix &&
        activeAlphaPrefix.prefixKey === alphaPrefix.prefixKey &&
        activeAlphaPrefix.count < 3
      ) {
        supersetId = activeAlphaPrefix.supersetId;
        supersetGroup = activeAlphaPrefix.supersetGroup;
        groupLabel = activeAlphaPrefix.count === 0 ? 'A' : activeAlphaPrefix.count === 1 ? 'B' : 'C';
        activeAlphaPrefix.count += 1;
      } else {
        const meta = allocateSupersetMeta(block);
        activeAlphaPrefix = {
          prefixKey: alphaPrefix.prefixKey,
          supersetId: meta.supersetId,
          supersetGroup: meta.ssLetter,
          count: 1,
        };
        supersetId = meta.supersetId;
        supersetGroup = meta.ssLetter;
        groupLabel = 'A';
      }
    } else {
      activeAlphaPrefix = null;
    }

    pushParsedItem(block, ep, rawLine, lineIdx, {
      seriesOverride,
      supersetId,
      supersetGroup,
      groupLabel,
    });
    sawBlankLine = false;
  });

  // Limpiar grupos huérfanos de 1 solo ejercicio por bloque
  const nonEmptyBlocks = blocks
    .filter((b) => Array.isArray(b.items) && b.items.length > 0)
    .map((blk) => {
      const ssCounts = new Map();
      blk.items.forEach((it) => {
        if (it.supersetId) {
          ssCounts.set(it.supersetId, (ssCounts.get(it.supersetId) || 0) + 1);
        }
      });
      blk.items.forEach((it) => {
        if (it.supersetId && (ssCounts.get(it.supersetId) || 0) < 2) {
          it.supersetId = null;
          it.supersetGroup = null;
          it.groupLabel = null;
        }
      });
      return blk;
    });

  return {
    notes,
    blocks: nonEmptyBlocks,
    allItems,
  };
}

const CATALOG_UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isCatalogExerciseUuid(value) {
  return typeof value === 'string' && CATALOG_UUID_RE.test(value.trim());
}

/**
 * Devuelve el semáforo de validación en catálogo de un ejercicio importado:
 * - `'green'`: coincidencia exacta o confirmada con ID real de catálogo (`exercise_id` / `id` no sintético)
 * - `'yellow'`: coincidencia difusa con Top 3 sugerencias pendientes de confirmar
 * - `'red'`: inexistente en catálogo sin coincidencia
 */
export function resolveWaExerciseTrafficLight(ex) {
  if (!ex) return 'red';
  const candidateId = String(ex.exercise_id || ex.id || '').trim();
  const isSynthetic = !candidateId || candidateId.startsWith('CUSTOM-WA-');
  const isConfirmed =
    Boolean(ex.matchedInCatalog) &&
    (ex.matchStatus === 'exact' || Boolean(ex.resolvedFromPicker)) &&
    !isSynthetic;
  if (isConfirmed) return 'green';
  if (Array.isArray(ex.topSuggestions) && ex.topSuggestions.length > 0) return 'yellow';
  return 'red';
}

/**
 * Calcula métricas de validación por semáforo para los días parseados de WhatsApp.
 */
export function getWaDaysValidationStats(days = []) {
  let total = 0;
  let green = 0;
  let yellow = 0;
  let red = 0;
  for (const d of Array.isArray(days) ? days : []) {
    for (const ex of d?.exercises || []) {
      total += 1;
      const light = resolveWaExerciseTrafficLight(ex);
      if (light === 'green') green += 1;
      else if (light === 'yellow') yellow += 1;
      else red += 1;
    }
  }
  return {
    total,
    matched: green,
    green,
    yellow,
    red,
    unresolved: yellow + red,
  };
}

/**
 * Aplica resoluciones del usuario (elegir/crear ejercicio, convertir a nota del día o descartar línea)
 * preservando claves originales `dIdx-eIdx` antes de filtrar.
 */
export function applyWaImportActionsToDays(baseDays = [], actionMap = {}) {
  const safeDays = Array.isArray(baseDays) ? baseDays : [];
  return safeDays
    .map((day, dIdx) => {
      const convertedNotes = [];
      const nextExercises = [];
      (day?.exercises || []).forEach((ex, eIdx) => {
        const slotKey = String(ex?.waSlotKey || `${dIdx}-${eIdx}`);
        const act = actionMap?.[slotKey];
        if (act?.type === 'discard') {
          return;
        }
        if (act?.type === 'note') {
          const noteStr = String(
            act.noteText || ex.rawLine || ex.rawName || ex.name || ''
          ).trim();
          if (noteStr) convertedNotes.push(noteStr);
          return;
        }
        if (act?.type === 'pick' && act.exercise) {
          const picked = act.exercise;
          const pickedId = String(picked.id || '').trim();
          nextExercises.push({
            ...ex,
            waSlotKey: slotKey,
            id: pickedId,
            exercise_id: pickedId,
            name: picked.name || ex.name,
            ejercicio: picked.name || ex.name,
            muscle_group: picked.muscle_group || ex.muscle_group,
            category: picked.muscle_group || ex.category,
            grupoMuscular: picked.muscle_group || ex.grupoMuscular,
            equipment_type: picked.equipment_type || ex.equipment_type,
            machine_name: picked.machine_name || ex.machine_name,
            equipment_key: picked.equipment_key || ex.equipment_key,
            animation_url: picked.animation_url || ex.animation_url,
            aliases: normalizeExerciseAliases(picked.aliases),
            sourceType: 'catalog',
            matchedInCatalog: true,
            matchStatus: 'exact',
            resolvedFromPicker: true,
          });
          return;
        }
        nextExercises.push({ ...ex, waSlotKey: slotKey });
      });

      const mergedDayNotes = [
        ...(Array.isArray(day?.dayNotes) ? day.dayNotes : []),
        ...convertedNotes,
      ].filter(Boolean);

      if (mergedDayNotes.length > 0 && nextExercises.length > 0) {
        const extraNote = mergedDayNotes.join(' · ');
        nextExercises[0] = {
          ...nextExercises[0],
          notes: nextExercises[0].notes
            ? `${nextExercises[0].notes} · ${extraNote}`
            : extraNote,
          notas: nextExercises[0].notas
            ? `${nextExercises[0].notas} · ${extraNote}`
            : extraNote,
        };
      }

      return {
        ...day,
        dayNotes: mergedDayNotes,
        ...(mergedDayNotes.length > 0 ? { notes: mergedDayNotes.join(' · ') } : {}),
        exercises: nextExercises,
      };
    })
    .filter((d) => Array.isArray(d.exercises) && d.exercises.length > 0);
}

/**
 * Convierte la salida de `parseRoutineText(rawText, catalog)` en el arreglo `days` (máximo 7 días)
 * compatible con `upsertMemberRoutineInCloud` y con el constructor de rutinas.
 */
export function buildRoutineDaysFromParsedText(parsed) {
  const blocks = Array.isArray(parsed?.blocks)
    ? parsed.blocks.filter((b) => Array.isArray(b?.items) && b.items.length > 0)
    : [];
  const globalNotes = Array.isArray(parsed?.notes)
    ? parsed.notes.filter(Boolean).join(' · ')
    : '';
  const stamp = Date.now().toString(36);

  return blocks.slice(0, 7).map((blk, dIdx) => ({
    dayIndex: dIdx + 1,
    label: `Día ${dIdx + 1}`,
    focus: String(blk.title || '').trim() || `Día ${dIdx + 1}`,
    dayNotes: globalNotes ? [globalNotes] : [],
    exercises: (blk.items || []).map((item, eIdx) => {
      const matchedEx = item?.matchedExercise || null;
      const realId = String(matchedEx?.id || item?.matchedId || '').trim();
      const resolvedName = String(
        matchedEx?.name || item?.matchedName || item?.rawName || 'Ejercicio'
      ).trim();
      const resolvedMuscle = String(
        matchedEx?.muscle_group || matchedEx?.category || 'General'
      ).trim();
      const resolvedEquip = String(
        matchedEx?.equipment_type || matchedEx?.machine_name || 'Libre'
      ).trim();
      const restSecs = Math.max(15, Math.min(300, Number(item?.restSeconds) || 75));
      const cleanSeries = Math.max(1, Math.min(12, Number(item?.series) || 4));
      const noteText = String(item?.techNote || globalNotes || '').trim();
      return {
        waSlotKey: `${dIdx}-${eIdx}`,
        uid: `EX-WA-${stamp}-${dIdx + 1}-${eIdx + 1}`,
        id: realId || `CUSTOM-WA-${dIdx + 1}-${eIdx + 1}`,
        exercise_id: realId || '',
        rawName: String(item?.rawName || '').trim(),
        techNote: String(item?.techNote || '').trim(),
        techniqueNote: String(item?.techniqueNote || item?.techNote || '').trim(),
        techniqueType: String(item?.techniqueType || 'normal').trim(),
        sourceType: matchedEx ? matchedEx.sourceType || 'machine' : 'custom',
        machineId: matchedEx?.machineId || null,
        category: resolvedMuscle,
        muscle_group: resolvedMuscle,
        grupoMuscular: resolvedMuscle,
        equipment_type: resolvedEquip,
        machine_name: String(matchedEx?.machine_name || '').trim(),
        equipment_key: String(matchedEx?.equipment_key || '').trim(),
        animation_url: String(matchedEx?.animation_url || '').trim(),
        aliases: normalizeExerciseAliases(matchedEx?.aliases),
        name: resolvedName,
        ejercicio: resolvedName,
        series: cleanSeries,
        sets: String(cleanSeries),
        reps: String(item?.reps || '10-12'),
        rest_seconds: restSecs,
        descansoSeg: restSecs,
        rest: `${restSecs}s`,
        notes: noteText,
        notas: noteText,
        supersetGroup: item?.supersetGroup || null,
        supersetId: item?.supersetId || null,
        methodBadge: item?.supersetGroup ? `Biserie ${item.supersetGroup}` : '',
        matchedInCatalog: Boolean(matchedEx && realId),
        matchStatus: item?.status || (matchedEx && realId ? 'exact' : 'unknown'),
        topSuggestions: Array.isArray(item?.topSuggestions)
          ? item.topSuggestions
          : Array.isArray(item?.suggestions)
          ? item.suggestions.slice(0, 3)
          : [],
      };
    }),
  }));
}

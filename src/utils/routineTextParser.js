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
  'a',
  'por',
  'un',
  'una',
  'unos',
  'unas',
]);

const EQUIPMENT_HINT_WORDS = new Set([
  'mancuerna',
  'mancuernas',
  'barra',
  'polea',
  'maquina',
  'smith',
  'cuerda',
  'banco',
  'inclinado',
  'inclinada',
  'declinado',
  'plano',
  'sentado',
  'acostado',
  'pie',
  'unilateral',
  'bilateral',
  'martillo',
  'predicador',
  'rumano',
  'bulgara',
  'hack',
  'peck',
]);

function stripLeadingNoise(line = '') {
  return String(line || '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, ' ')
    .replace(/^\s*(?:[-*•▪▫◦→➤▶✓✔☑]+|\(?\d{1,2}[).:-])\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isLikelySectionHeader(cleaned = '', hasExplicitSetsReps = false) {
  if (!cleaned) return true;
  if (hasExplicitSetsReps) return false;
  const norm = normalizeExerciseText(cleaned);
  if (!norm || norm.length < 3) return true;
  if (/:$/.test(cleaned.trim())) return true;
  if (
    /^(?:dia\s*\d+|semana\s*\d+|lunes|martes|miercoles|jueves|viernes|sabado|domingo|rutina\b|calentamiento\b|enfriamiento\b|estiramiento\b|cardio\b|nota[s]?\b|descanso\b)/.test(
      norm
    ) &&
    norm.split(' ').length <= 6
  ) {
    return true;
  }
  return false;
}

function extractSetsAndReps(cleanedLine = '') {
  let text = String(cleanedLine || '').trim();
  let series = 3;
  let reps = '10';
  let hasExplicit = false;

  // 1) "4x10", "3 x 12-15", "4x12–15 reps", "4 x al fallo"
  const xPattern =
    /(?:\(|\s|^)(\d{1,2})\s*[xX×]\s*(\d{1,2}(?:\s*[-–a]\s*\d{1,2})?|al\s+fallo)(?:\s*(?:reps?|repeticiones))?\)?(?=\s|$|[.,;])/i;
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
      /(?:\(|\s|^)(\d{1,2})\s*(?:series?\s*(?:de|x|×)?|s\s*x|de)\s*(\d{1,2}(?:\s*[-–a]\s*\d{1,2})?|al\s+fallo)(?:\s*(?:reps?|repeticiones))?\)?(?=\s|$|[.,;])/i;
    const deMatch = text.match(dePattern);
    if (deMatch) {
      series = Math.max(1, Math.min(12, Number(deMatch[1]) || 3));
      reps = String(deMatch[2] || '10')
        .replace(/\s*[-–a]\s*/i, '-')
        .replace(/\s+/g, ' ')
        .trim();
      hasExplicit = true;
      text = `${text.slice(0, deMatch.index)} ${text.slice((deMatch.index || 0) + deMatch[0].length)}`;
    }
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
    hasExplicit,
  };
}

function getSignificantTokens(normStr = '') {
  return String(normStr || '')
    .split(' ')
    .filter((tok) => tok.length >= 2 && !STOP_WORDS.has(tok));
}

function scoreCatalogCandidate(item, rawName, queryTokens) {
  if (!item || item.is_active === false) return 0;
  const itemNameRaw = String(item.name || item.nombre || item.ejercicio || '').trim();
  if (!itemNameRaw) return 0;

  const qNorm = normalizeExerciseText(rawName);
  const itemNorm = normalizeExerciseText(itemNameRaw);
  const muscleNorm = normalizeExerciseText(
    item.muscle_group || item.zonaMuscular || item.grupoMuscular || ''
  );
  if (!qNorm || !itemNorm) return 0;

  if (itemNorm === qNorm) return 1000;

  const itemTokens = getSignificantTokens(itemNorm);
  const querySignificant = queryTokens.length > 0 ? queryTokens : getSignificantTokens(qNorm);
  const itemTokenSet = new Set(itemTokens);

  let score = 0;

  if (itemNorm.includes(qNorm)) {
    score = Math.max(score, 320 + Math.min(80, qNorm.length * 2));
  } else if (qNorm.includes(itemNorm) && itemNorm.length >= 5) {
    score = Math.max(score, 300);
  }

  const matchesAliasOrQuery = matchesExerciseQuery(item, rawName);
  if (matchesAliasOrQuery) {
    score = Math.max(score, 220);
  }

  if (querySignificant.length > 0 && itemTokens.length > 0) {
    let matchedCount = 0;
    let hintBonus = 0;
    querySignificant.forEach((qt) => {
      const exactHit = itemTokenSet.has(qt);
      const prefixHit =
        !exactHit &&
        qt.length >= 4 &&
        itemTokens.some((it) => it.startsWith(qt) || qt.startsWith(it));
      if (exactHit || prefixHit) {
        matchedCount += exactHit ? 1 : 0.75;
        if (EQUIPMENT_HINT_WORDS.has(qt)) {
          hintBonus += exactHit ? 45 : 20;
        }
      }
    });

    const queryRecall = matchedCount / querySignificant.length;
    const itemPrecision = matchedCount / itemTokens.length;
    const combinedOverlap = Math.round(queryRecall * 150 + itemPrecision * 90 + hintBonus);
    if (matchedCount >= 1 && (queryRecall >= 0.5 || matchesAliasOrQuery)) {
      score = Math.max(score, (matchesAliasOrQuery ? 160 : 40) + combinedOverlap);
    } else if (querySignificant.length === 1 && matchedCount >= 1) {
      score = Math.max(score, 155 + Math.round(itemPrecision * 60));
    }
  }

  if (score > 0 && muscleNorm) {
    const hitsMuscle = querySignificant.some((qt) => qt.length >= 4 && muscleNorm.includes(qt));
    if (hitsMuscle) score += 20;
  }

  return score;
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

/**
 * Analiza texto pegado de una rutina (WhatsApp, Notas) y cruza cada línea contra el catálogo.
 * @param {string} rawText
 * @param {Array<Record<string, any>>} catalog
 * @returns {Array<{
 *   lineId: string,
 *   rawLine: string,
 *   rawName: string,
 *   series: number,
 *   reps: string,
 *   status: 'exact' | 'ambiguous' | 'unknown',
 *   matchedExercise: Record<string, any> | null,
 *   suggestions: Array<Record<string, any>>,
 * }>}
 */
export function parseRoutineText(rawText = '', catalog = []) {
  const safeCatalog = Array.isArray(catalog)
    ? catalog.filter((ex) => ex && (ex.name || ex.nombre || ex.ejercicio) && ex.is_active !== false)
    : [];

  const lines = String(rawText || '').split(/\r?\n/);
  const results = [];

  lines.forEach((rawLine, idx) => {
    const stripped = stripLeadingNoise(rawLine);
    if (!stripped) return;

    const { rawName, series, reps, hasExplicit } = extractSetsAndReps(stripped);
    if (!rawName || rawName.length < 2) return;
    if (isLikelySectionHeader(stripped, hasExplicit)) return;

    const queryNorm = normalizeExerciseText(rawName);
    if (!queryNorm || queryNorm.length < 2) return;
    const queryTokens = getSignificantTokens(queryNorm);

    const scored = safeCatalog
      .map((item) => ({
        item,
        score: scoreCatalogCandidate(item, rawName, queryTokens),
      }))
      .filter((entry) => entry.score >= 140)
      .sort((a, b) => b.score - a.score);

    const deduped = [];
    const seenNames = new Set();
    for (const entry of scored) {
      const nKey = normalizeExerciseText(entry.item.name || entry.item.nombre || '');
      if (!nKey || seenNames.has(nKey)) continue;
      seenNames.add(nKey);
      deduped.push(entry);
      if (deduped.length >= 3) break;
    }

    const suggestions = deduped.map((d) => formatSuggestionItem(d.item));
    const top = deduped[0];
    const second = deduped[1];

    let status = 'unknown';
    let matchedExercise = null;

    if (top) {
      const isStrongExact =
        top.score >= 900 ||
        (top.score >= 220 && (!second || top.score - second.score >= 70));
      if (isStrongExact) {
        status = 'exact';
        matchedExercise = suggestions[0];
      } else {
        status = 'ambiguous';
      }
    }

    const capitalizedName = rawName.charAt(0).toUpperCase() + rawName.slice(1);

    results.push({
      lineId: `parsed-${idx}-${queryNorm.slice(0, 12).replace(/\s+/g, '-')}`,
      rawLine: String(rawLine).trim(),
      rawName: capitalizedName,
      series,
      reps,
      status,
      matchedExercise,
      suggestions,
    });
  });

  return results;
}

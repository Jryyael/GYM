/**
 * Normaliza texto para análisis de moderación (minúsculas, sin acentos y leetspeak básico).
 */
function normalizeModerationText(raw = '') {
  const withoutAccents = String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  return withoutAccents
    .replace(/4/g, 'a')
    .replace(/3/g, 'e')
    .replace(/1/g, 'i')
    .replace(/0/g, 'o')
    .replace(/\$/g, 's')
    .replace(/[^\w\s@]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const PROFANITY_AND_INSULT_PATTERNS = [
  /\bput[oa]s?\b/,
  /\bpendej[oa]s?\b/,
  /\bculer[oa]s?\b/,
  /\bverg[ao]s?\b/,
  /\bchinga(?:r|d[oa]s?|s|n|do|da)?\b/,
  /\bpinches?\b/,
  /\bmam[oa]n(?:es|a|as)?\b/,
  /\bcabron(?:es|a|as)?\b/,
  /\bjot[oa]s?\b/,
  /\bmaricon(?:es|a|as)?\b/,
  /\bzorr[ao]s?\b/,
  /\bperr[oa]s?\b/,
  /\bmaldit[oa]s?\b/,
  /\bidiota[s]?\b/,
  /\bimbecil(?:es)?\b/,
  /\bestupid[oa]s?\b/,
  /\bbastard[oa]s?\b/,
  /\bhdp\b/,
  /\bctm\b/,
  /\bptm\b/,
  /\balv\b/,
  /\bvales? verga\b/,
  /\bvales? madre\b/,
  /\bchingatumadre\b/,
  /\bcerd[oa]s?\b/,
  /\bbasura\b/,
  /\binutil(?:es)?\b/,
  /\bperdedor(?:es|a|as)?\b/,
  /\bridicul[oa]s?\b/,
  /\bpayas[oa]s?\b/,
  /\bnac[oa]s?\b/,
  /\bmugros[oa]s?\b/,
  /\bapestos[oa]s?\b/,
  /\bgord[oa]s?\b/,
  /\bfe[oa]s?\b/,
  /\bmediocre[s]?\b/,
  /\bpatetic[oa]s?\b/,
  /\bloser[s]?\b/,
];

const FUNA_AND_GOSSIP_PATTERNS = [
  /\bfuna(?:r|d[oa]s?|ndo)?\b/,
  /\bquema(?:r|d[oa]s?|ndo)?\b/,
  /\binfiel(?:es|idad)?\b/,
  /\bcuern[oa]s?\b/,
  /\brata[s]?\b/,
  /\brater[oa]s?\b/,
  /\brobando\b/,
  /\brob[oa]\b/,
  /\bladron(?:es|a|as)?\b/,
  /\bchisme[s]?\b/,
  /\bchismos[oa]s?\b/,
  /\bestafador(?:es|a|as)?\b/,
  /\bestafa[s]?\b/,
  /\bhipocrita[s]?\b/,
  /\bacos[oa]\b/,
  /\bacosador(?:es|a|as)?\b/,
  /\bmorbos[oa]s?\b/,
  /\bpervertid[oa]s?\b/,
  /\bdesgraciad[oa]s?\b/,
  /\bcorrient[ea]s?\b/,
  /\bmetiche[s]?\b/,
  /\btraidor(?:es|a|as)?\b/,
  /\bmentiros[oa]s?\b/,
];

const OFFENSIVE_MENTION_CONTEXT_PATTERN =
  /(?:asco|apesta|insoportable|odios[oa]|toxic[oa]|chafa|fuera\s+de\s+aqui|no\s+respeta|se\s+cree|creid[oa]|mentira)/;

/**
 * Valida una publicación de texto para el Muro Social (longitud, filtro anti-funas, insultos y doxxing).
 * @param {string} rawText
 * @param {{ allowEmpty?: boolean }} [options]
 * @returns {{ ok: boolean, reason?: string }}
 */
export function validateCommunityText(rawText, options = {}) {
  const raw = String(rawText || '');
  const trimmed = raw.trim();

  if (!trimmed) {
    if (options?.allowEmpty) {
      return { ok: true };
    }
    return {
      ok: false,
      reason: 'Escribe al menos 3 caracteres para publicar tu mensaje en el Muro.',
    };
  }

  if (trimmed.length < 3) {
    return {
      ok: false,
      reason: 'Tu mensaje es muy corto (mínimo 3 caracteres).',
    };
  }

  if (trimmed.length > 280) {
    return {
      ok: false,
      reason: 'Tu mensaje supera el límite de 280 caracteres.',
    };
  }

  // Detección de teléfonos de 10+ dígitos (doxxing), incluso separados por espacios, guiones o paréntesis
  const phoneCandidateMatches = trimmed.match(/(?:\+?\d[\d\s().-]{7,}\d)/g) || [];
  const hasPhoneNumber = phoneCandidateMatches.some(
    (seg) => seg.replace(/\D/g, '').length >= 10
  );
  if (hasPhoneNumber) {
    return {
      ok: false,
      reason:
        'Mantengamos el Muro positivo y respetuoso. Evita insultos, nombres o datos personales como teléfonos.',
    };
  }

  const normalized = normalizeModerationText(trimmed);
  const normalizedWithoutFitnessQuema = normalized.replace(
    /\bquema(?:r|ndo|da|do)?\s+(?:de\s+)?(?:grasa|calorias|energia|musculo|pierna|gluteo|pecho|brazo|espalda|hombro|abdomen|cuadricep|femoral)\b/g,
    ' '
  );
  const compactWords = normalizedWithoutFitnessQuema.replace(/(.)\1{2,}/g, '$1$1');

  const checkList = [...PROFANITY_AND_INSULT_PATTERNS, ...FUNA_AND_GOSSIP_PATTERNS];
  for (const rx of checkList) {
    if (rx.test(normalizedWithoutFitnessQuema) || rx.test(compactWords)) {
      return {
        ok: false,
        reason:
          'Mantengamos el Muro positivo y respetuoso. Evita insultos, nombres o datos personales.',
      };
    }
  }

  // Arrobas (@usuario) combinadas con ataques personales (evita bloquear respuestas en hilo tipo "@Carlos ten cuidado...")
  const hasLeadingThreadReplyMention = /^@[a-z0-9_.-]{2,}/i.test(trimmed);
  const bodyForMentionCheck = hasLeadingThreadReplyMention
    ? normalizeModerationText(trimmed.replace(/^@[^\n@]{2,32}?\s+/, ''))
    : normalized;
  const hasMention = /@[a-z0-9_.-]{2,}/i.test(trimmed);
  if (
    hasMention &&
    (OFFENSIVE_MENTION_CONTEXT_PATTERN.test(bodyForMentionCheck) ||
      (!hasLeadingThreadReplyMention &&
        (/\bes\s+(?:un|una)\b/.test(bodyForMentionCheck) ||
          /\bno\s+(?:sabe|sirve|paga|recoge|limpia)\b/.test(bodyForMentionCheck))))
  ) {
    return {
      ok: false,
      reason:
        'Mantengamos el Muro positivo y respetuoso. Evita señalar personas con @usuario o mensajes ofensivos.',
    };
  }

  return { ok: true };
}

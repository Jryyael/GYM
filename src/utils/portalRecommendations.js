export const DEFAULT_MOTIVATIONAL_QUOTES = [
  {
    id: 'Q-1',
    texto: 'La disciplina vence al talento cuando el talento no es constante.',
    autor: 'BLACK HORSE',
    activa: true,
  },
  {
    id: 'Q-2',
    texto: 'Un entrenamiento más te acerca a la versión más fuerte de ti.',
    autor: 'BLACK HORSE',
    activa: true,
  },
  {
    id: 'Q-3',
    texto: 'No cuentes los días; haz que cada serie cuente hoy.',
    autor: 'BLACK HORSE',
    activa: true,
  },
  {
    id: 'Q-4',
    texto: 'Tu único rival real es la persona que fuiste ayer.',
    autor: 'BLACK HORSE',
    activa: true,
  },
  {
    id: 'Q-5',
    texto: 'La constancia silenciosa siempre termina haciendo ruido en resultados.',
    autor: 'BLACK HORSE',
    activa: true,
  },
];

export function normalizeMotivationalQuotes(rawList) {
  if (!Array.isArray(rawList)) {
    return DEFAULT_MOTIVATIONAL_QUOTES.map((q) => ({ ...q }));
  }
  const cleaned = rawList
    .filter((q) => q && typeof q.texto === 'string' && q.texto.trim())
    .map((q, idx) => ({
      id: q.id || `Q-${Date.now()}-${idx}`,
      texto: q.texto.trim().slice(0, 220),
      autor: typeof q.autor === 'string' ? q.autor.trim().slice(0, 60) : '',
      activa: q.activa !== false,
    }));
  return cleaned;
}

export function pickDailyMotivationalQuote(frases = [], offset = 0, referenceDate = new Date()) {
  const normalized = normalizeMotivationalQuotes(
    Array.isArray(frases) && frases.length > 0 ? frases : DEFAULT_MOTIVATIONAL_QUOTES
  );
  const active = normalized.filter((q) => q.activa !== false);
  if (active.length === 0) return null;
  const startOfYear = new Date(referenceDate.getFullYear(), 0, 0);
  const diffDays = Math.floor((referenceDate - startOfYear) / (1000 * 60 * 60 * 24));
  const idx = Math.abs(diffDays + Number(offset || 0)) % active.length;
  return active[idx];
}

export function classifyMemberGoalCategory(objetivo = '') {
  const low = String(objetivo || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  if (
    low.includes('grasa') ||
    low.includes('defin') ||
    low.includes('bajar') ||
    low.includes('perder peso') ||
    low.includes('adelgaz')
  ) {
    return 'perder_grasa';
  }
  if (
    low.includes('masa') ||
    low.includes('muscul') ||
    low.includes('hipertrof') ||
    low.includes('fuerza') ||
    low.includes('volumen')
  ) {
    return 'ganar_musculo';
  }
  return 'mantenimiento';
}

export function buildGoalRecommendations({
  objetivo = 'Ganar masa muscular',
  notasRecomendacion = '',
  coachExtras = {},
} = {}) {
  const category = classifyMemberGoalCategory(objetivo);

  let tituloMeta = 'Mantenimiento y Salud Integral';
  let subtitulo = 'Hábitos sostenibles para mantener fuerza, energía y composición corporal.';
  let tips = [
    'Mantén un equilibrio calórico acorde a tu nivel de actividad sin saltarte comidas clave.',
    'Asegura una fuente de proteína en desayuno, comida y cena (1.4–1.8 g/kg al día).',
    'Cumple tu rutina semanal con buena técnica y registra cada ejercicio completado.',
    'Suma al menos 7,500 pasos diarios e hidrátate constantemente (2–2.5 litros).',
    'Duerme entre 7 y 8 horas cada noche para optimizar energía y recuperación.',
  ];

  if (category === 'perder_grasa') {
    tituloMeta = 'Enfoque: Perder Grasa y Definición';
    subtitulo = 'Pierde grasa corporal conservando tu fuerza y masa muscular.';
    tips = [
      'Déficit calórico sostenible: reduce 300–450 kcal frente a tu mantenimiento sin pasar hambre extrema.',
      'Prioriza proteína en cada comida (1.8–2.2 g/kg) para mayor saciedad y proteger tu músculo.',
      'Mantén el NEAT alto: apunta a 8,000–10,000 pasos diarios fuera de tu hora de pesas.',
      'No sacrifiques fuerza en el gimnasio: mantén tus cargas principales en las rutinas.',
      'Hidratación constante (2.5–3 L/día) y descanso de 7–8 horas para controlar antojos y cortisol.',
    ];
  } else if (category === 'ganar_musculo') {
    tituloMeta = 'Enfoque: Ganar Músculo e Hipertrofia';
    subtitulo = 'Construye masa muscular limpia con estímulo progresivo y recuperación.';
    tips = [
      'Superávit calórico ligero: suma +200 a +350 kcal diarias sobre tu mantenimiento.',
      'Consumo adecuado de proteína (1.6–2.2 g/kg al día) distribuido en 3 a 5 comidas.',
      'Sobrecarga progresiva: busca mejorar +1 repetición o subir peso con técnica controlada cada semana.',
      'Duerme 7–8 horas diarias: la síntesis muscular y recuperación ocurren mientras descansas.',
      'Hidrátate bien y prioriza carbohidratos alrededor del entreno para rendir al máximo.',
    ];
  }

  const extraGymNote =
    typeof coachExtras?.[category] === 'string' && coachExtras[category].trim()
      ? coachExtras[category].trim()
      : '';
  const extraMemberNote =
    typeof notasRecomendacion === 'string' && notasRecomendacion.trim()
      ? notasRecomendacion.trim()
      : '';

  return {
    category,
    objetivoActual: objetivo || 'Ganar masa muscular',
    tituloMeta,
    subtitulo,
    tips,
    extraGymNote,
    extraMemberNote,
  };
}

/**
 * Catálogo determinístico y multi-gym de animación biomecánica 2D en SVG.
 * Diseñado con 16 arquetipos universales y override explícito listo para /super-admin.
 */

export const MOTION_ARCHETYPES = [
  { id: 'bench_press', label: 'Press de banca / Empuje horizontal', defaultTempo: 'Baja 2s · Sube 1s', defaultZone: 'Pecho', cameraView: 'side' },
  { id: 'chest_fly', label: 'Aperturas / Cruces de pecho', defaultTempo: 'Abre 2s · Cierra 1s', defaultZone: 'Pecho', cameraView: 'front' },
  { id: 'overhead_press', label: 'Press militar / Empuje vertical', defaultTempo: 'Baja 2s · Sube 1s', defaultZone: 'Hombro', cameraView: 'front' },
  { id: 'lateral_raise', label: 'Elevaciones laterales / Deltoide', defaultTempo: 'Sube 1s · Baja 2s', defaultZone: 'Hombro', cameraView: 'front' },
  { id: 'lat_pulldown', label: 'Jalón / Dominadas / Pull-over', defaultTempo: 'Jala 1s · Sube 2s', defaultZone: 'Espalda', cameraView: 'front' },
  { id: 'seated_row', label: 'Remo / Tracción horizontal', defaultTempo: 'Jala 1s · Estira 2s', defaultZone: 'Espalda', cameraView: 'side' },
  { id: 'bicep_curl', label: 'Curl de bíceps', defaultTempo: 'Sube 1s · Baja 2s', defaultZone: 'Bíceps', cameraView: 'side' },
  { id: 'tricep_pushdown', label: 'Extensión / Fondos de tríceps', defaultTempo: 'Empuja 1s · Baja 2s', defaultZone: 'Tríceps', cameraView: 'side' },
  { id: 'squat', label: 'Sentadilla / Zancada / Hack', defaultTempo: 'Baja 2s · Sube 1s', defaultZone: 'Cuádriceps', cameraView: 'side' },
  { id: 'leg_press', label: 'Prensa de piernas 45° / Horizontal', defaultTempo: 'Baja 2s · Empuja 1s', defaultZone: 'Cuádriceps', cameraView: 'side' },
  { id: 'hinge_deadlift', label: 'Peso muerto / Bisagra de cadera', defaultTempo: 'Baja 2s · Sube 1s', defaultZone: 'Femoral', cameraView: 'side' },
  { id: 'hip_thrust', label: 'Hip Thrust / Puente de glúteo', defaultTempo: 'Sube 1s · Pausa 1s', defaultZone: 'Glúteos', cameraView: 'side' },
  { id: 'glute_kickback', label: 'Patada de glúteo en polea / máquina', defaultTempo: 'Extiende 1s · Controla 2s', defaultZone: 'Glúteos', cameraView: 'side' },
  { id: 'leg_extension', label: 'Extensión de cuádriceps', defaultTempo: 'Sube 1s · Baja 2s', defaultZone: 'Cuádriceps', cameraView: 'side' },
  { id: 'leg_curl', label: 'Curl femoral acostado', defaultTempo: 'Flexiona 1s · Baja 2s', defaultZone: 'Femoral', cameraView: 'side' },
  { id: 'seated_leg_curl', label: 'Curl femoral sentado', defaultTempo: 'Baja 1s · Sube 2s', defaultZone: 'Femoral', cameraView: 'side' },
  { id: 'standing_leg_curl', label: 'Femoral parado en máquina', defaultTempo: 'Flexiona atrás · Controla regreso', defaultZone: 'Femoral', cameraView: 'side' },
  { id: 'hip_abduction', label: 'Abductor en máquina', defaultTempo: 'Abre hacia afuera · Controla el regreso', defaultZone: 'Glúteos', cameraView: 'front' },
  { id: 'hip_adduction', label: 'Aducción en máquina sentado', defaultTempo: 'Cierra hacia adentro · Aprieta al juntar', defaultZone: 'Aductores', cameraView: 'front' },
  { id: 'calf_raise', label: 'Pantorrilla parado en máquina / escalón', defaultTempo: 'Sube 1s · Pausa 2s', defaultZone: 'Pantorrilla', cameraView: 'side' },
  { id: 'seated_calf_raise', label: 'Pantorrilla sentado (Costurera)', defaultTempo: 'Sube 1s · Pausa 2s', defaultZone: 'Pantorrilla', cameraView: 'side' },
  { id: 'shrug', label: 'Encogimiento de trapecio', defaultTempo: 'Sube 1s · Pausa 1s', defaultZone: 'Trapecio', cameraView: 'front' },
  { id: 'cardio', label: 'Cardio / Acondicionamiento', defaultTempo: 'Ritmo continuo · Constante', defaultZone: 'Cardio', cameraView: 'side' },
  { id: 'core_crunch', label: 'Abdomen / Plancha / Core', defaultTempo: 'Contrae 1s · Controla 2s', defaultZone: 'Abdomen', cameraView: 'side' },
];

const ARCHETYPE_BY_ID = Object.freeze(
  MOTION_ARCHETYPES.reduce((acc, item) => {
    acc[item.id] = item;
    return acc;
  }, {})
);

const VALID_EQUIPMENT_PROPS = new Set(['barbell', 'dumbbell', 'cable', 'machine', 'bodyweight', 'band']);

function cleanMotionText(raw = '') {
  try {
    return String(raw || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\w\s°/-]/g, ' ')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();
  } catch {
    return '';
  }
}

function detectEquipmentFromName(normalizedName) {
  if (!normalizedName) return null;
  if (
    /\b(banda|bandas|elastica|ligas?)\b/.test(normalizedName) &&
    !/\b(maquina|machine|polea|cable|barra|smith|mancuerna)\b/.test(normalizedName)
  ) {
    return 'band';
  }
  if (
    /\b(peso corporal|bodyweight|sin peso|sin equipo|con salto|saltos?|pliometric[a-z]*|lagartijas?|planchas?|dominadas?|chin ups?|pull ups?|escalador[a-z]*|mountain climbers?|sissy|colgado|burpees?)\b/.test(
      normalizedName
    )
  ) {
    return 'bodyweight';
  }
  if (
    /\b(sentadilla libre|zancadas?|desplantes?|lunges?)\b/.test(normalizedName) &&
    !/\b(barra|barras|mancuerna|mancuernas|smith|maquina|polea|disco|goblet)\b/.test(normalizedName)
  ) {
    return 'bodyweight';
  }
  if (/\b(mancuerna|mancuernas|dumbbell|dumbbells|kettlebell|pesa rusa|goblet)\b/.test(normalizedName)) {
    return 'dumbbell';
  }
  if (/\b(polea|poleas|cuerda|cuerdas|jaula|cable|cables|tobillera|crossover|face ?pulls?|pull through)\b/.test(normalizedName)) {
    return 'cable';
  }
  if (/\b(maquina|maquinas|machine|hammer|pec fly|peck deck|pec deck|mariposa|predicador|hack|prensa|leg press|pendulo|costurera|abductor|aductor|kickback|convergente|chest press|press de pecho|elevacion de pelvis.*maquina)\b/.test(normalizedName) && !/\b(barra|mancuerna|smith)\b/.test(normalizedName)) {
    return 'machine';
  }
  if (/\b(barra|barras|barbell|olimpica|smith|scott|rueda)\b/.test(normalizedName)) {
    return 'barbell';
  }
  if (/\b(fondos?|dips?|nordico|pike|flexion[a-z]*.*pecho|push ?ups?)\b/.test(normalizedName)) {
    return 'bodyweight';
  }
  if (
    !/\b(polea|cuerda|cable|maquina|machine|barra|barbell|smith|mancuerna|dumbbell|disco|placa)\b/.test(
      normalizedName
    ) &&
    /\b(abdom[a-z]*|crunch[a-z]*|sit ups?|elevacion[a-z]* de piernas|leg raises?|dead ?bug|oblicuos?|hiperextension[a-z]*|hyperextension[a-z]*)\b/.test(
      normalizedName
    )
  ) {
    return 'bodyweight';
  }
  return null;
}

function detectEquipmentFromMeta(normalizedEquip) {
  if (!normalizedEquip) return null;
  if (/\b(banda|bandas|elastica|ligas?)\b/.test(normalizedEquip)) return 'band';
  if (/\b(peso corporal|bodyweight|sin peso|sin equipo)\b/.test(normalizedEquip)) return 'bodyweight';
  if (/\b(mancuerna|mancuernas|dumbbell|kettlebell|pesa rusa)\b/.test(normalizedEquip)) return 'dumbbell';
  if (/\b(polea|cuerda|jaula|cable|tobillera|crossover|gironda)\b/.test(normalizedEquip)) return 'cable';
  if (/\b(maquina|machine|hammer|pec fly|peck deck|pec deck|mariposa|predicador|hack|prensa|leg press|pendulo|costurera|abductor|aductor|kickback|convergente)\b/.test(normalizedEquip)) return 'machine';
  if (/\b(barra|barbell|olimpica|smith|scott)\b/.test(normalizedEquip)) return 'barbell';
  return null;
}

function resolveEquipmentProp(exerciseObj, normalizedEquip, normalizedName) {
  const explicit = cleanMotionText(
    exerciseObj?.motionEquipment || exerciseObj?.motion_equipment || ''
  );
  if (VALID_EQUIPMENT_PROPS.has(explicit)) return explicit;

  // Prioridad estricta: el nombre del ejercicio siempre manda sobre valores por defecto
  const fromName = detectEquipmentFromName(normalizedName);
  if (fromName) return fromName;

  const fromMeta = detectEquipmentFromMeta(normalizedEquip);
  if (fromMeta) return fromMeta;

  return 'machine';
}

function resolveActiveZoneLabel(normalizedMuscle, archetypeMeta) {
  if (/aductor/.test(normalizedMuscle)) return 'Aductores';
  if (/trapecio/.test(normalizedMuscle)) return 'Trapecio';
  if (/cardio|acondicionamiento|metabolico/.test(normalizedMuscle)) return 'Cardio';
  if (/femoral|isquio|hamstring/.test(normalizedMuscle)) return 'Femoral';
  if (/gluteo|glute|cadera/.test(normalizedMuscle)) return 'Glúteos';
  if (/cuadricep|quad/.test(normalizedMuscle)) return 'Cuádriceps';
  if (/pierna|leg/.test(normalizedMuscle)) return archetypeMeta.defaultZone || 'Cuádriceps';
  if (/pecho|pector|chest/.test(normalizedMuscle)) return 'Pecho';
  if (/espalda|dorsal|back|lumbar/.test(normalizedMuscle)) return 'Espalda';
  if (/hombro|deltoid|shoulder/.test(normalizedMuscle)) return 'Hombro';
  if (/bicep/.test(normalizedMuscle)) return 'Bíceps';
  if (/tricep/.test(normalizedMuscle)) return 'Tríceps';
  if (/abdom|abs|core|oblicuo/.test(normalizedMuscle)) return 'Abdomen';
  if (/pantorrilla|gemelo|soleo|calf/.test(normalizedMuscle)) return 'Pantorrilla';
  return archetypeMeta.defaultZone || 'General';
}

function detectArchetypeId(nName, nMuscle, nPattern = '') {
  // 1. Precedencia estricta por movement_pattern (independiente de UUIDs o códigos legados)
  if (nPattern) {
    if (
      nPattern === 'aduccion_cadera' ||
      (/hip_adduction|aducc?ion|aductor/.test(nPattern) && !/abduct/.test(nPattern))
    ) {
      return 'hip_adduction';
    }
    if (nPattern === 'abduccion' || /hip_abduction|abducc?ion|abductor/.test(nPattern)) {
      return 'hip_abduction';
    }
    if (/shrug|encogimiento|trapecio/.test(nPattern)) return 'shrug';
    if (/cardio|acondicionamiento|cycling|running/.test(nPattern)) return 'cardio';
  }

  // 2. Separación estricta Abductor vs Aductor por nombre / muscle_group antes de cualquier otro fallback
  const hasAdductorName = /\b(aductor(?:es)?|aduccion|hip adduction)\b/.test(nName);
  const hasAbductorName = /\b(abductor(?:es)?|abduccion|hip abduction)\b/.test(nName);
  const isAdductorMuscle = /\baductor(?:es)?\b|\baduccion\b/.test(nMuscle);

  if (!/tricep/.test(`${nName} ${nMuscle}`)) {
    if ((hasAdductorName && !hasAbductorName) || (isAdductorMuscle && !hasAbductorName)) {
      return 'hip_adduction';
    }
    if (hasAbductorName) {
      return 'hip_abduction';
    }
  }

  // 3. Cardio / Acondicionamiento y Trapecio (encogimientos) antes del resto para no caer a sentadilla
  if (
    /\b(cardio|acondicionamiento|caminadora|bicicleta|bici\s*estatica|eliptica|escaladora|remo\s*cardio|burpees?|saltar\s*cuerda|salto\s*de\s*cuerda|jumping\s*jacks?|trote)\b/.test(
      nName
    ) ||
    /\b(cardio|acondicionamiento)\b/.test(nMuscle)
  ) {
    return 'cardio';
  }
  if (
    (/\b(encogimientos?|shrugs?)\b/.test(nName) && !/\b(cuerda|polea|maquina|abdom|core)\b/.test(nName)) ||
    /\btrapecio\b/.test(`${nName} ${nMuscle}`)
  ) {
    return 'shrug';
  }

  // 1. Pantorrilla primero (sentado/costurera vs parado)
  if (/\b(pantorrillas?|gemelos?|soleo|costurera|calves|calf|talon|talones)\b/.test(nName)) {
    if (/\b(sentado|costurera|seated)\b/.test(nName)) {
      return 'seated_calf_raise';
    }
    return 'calf_raise';
  }

  // 2. Abdomen / Core
  if (
    /\b(crunches|crunch|abdom[a-z]*|planchas?|planks?|rueda|ab wheel|rollouts?|escalador[a-z]*|mountain climbers?|rotacion[a-z]* rusa|lenador[a-z]*|flexion lateral|elevacion[a-z]* de piernas|oblicuos?|abs|sit ups?|leg raises?)\b/.test(nName) ||
    /\bencogimiento[a-z]*\b.*\b(cuerda|polea|maquina|abdom|core)\b/.test(nName) ||
    (/\belevacion[a-z]* de pierna\b/.test(nName) && !/\bbanco\b/.test(nName) && !/gluteo/.test(nMuscle))
  ) {
    return 'core_crunch';
  }

  // 3. Glúteos específicos (Hip Thrust / Elevación de pelvis, Patada Kickback, Abducción)
  if (/\b(hip thrust|elevacion de pelvis|empuje de cadera|puente.*gluteo|glute bridge)\b/.test(nName)) {
    return 'hip_thrust';
  }
  if (/\b(patada.*gluteo|patada trasera.*gluteo|gluteo kickback|kickback)\b/.test(nName) && !/tricep/.test(`${nName} ${nMuscle}`)) {
    return 'glute_kickback';
  }
  if (/\b(aductores|aductor|aduccion|hip adduction)\b/.test(nName) && !/tricep/.test(`${nName} ${nMuscle}`)) {
    return 'hip_adduction';
  }
  if (/\b(abductores|abductor|abduccion|hip abduction)\b/.test(nName) && !/tricep/.test(`${nName} ${nMuscle}`)) {
    return 'hip_abduction';
  }

  // 4. Bisagra / Peso muerto / Hiperextensiones / Pull Through
  if (/\b(peso muerto|deadlift|rdl|buenos dias|good morning|hiperextension[a-z]*|hyperextension[a-z]*|pull through|piernas rigidas)\b/.test(nName)) {
    return 'hinge_deadlift';
  }

  // 5. Extensión de cuádriceps & Curl femoral (parado vs sentado vs acostado)
  if (/\b(extension[a-z]*.*cuadriceps?|extension de piernas?|extension[a-z]* a [12] piernas?|leg extensions?)\b/.test(nName)) {
    return 'leg_extension';
  }
  if (
    (/\b(femoral|isquio|hamstring)\b/.test(nName) && /\b(parado|de pie|standing|unilateral.*maquina)\b/.test(nName)) ||
    /\b(curl femoral parado|femoral parado)\b/.test(nName)
  ) {
    return 'standing_leg_curl';
  }
  if (/\b(curl femoral|femoral.*nordico|leg curls?)\b/.test(nName) ||
      (/\b(femoral|isquio|hamstring)\b/.test(nName) && /\b(sentado|seated|acostado|tumbado|lying)\b/.test(nName))) {
    if (/\b(sentado|seated)\b/.test(nName)) {
      return 'seated_leg_curl';
    }
    return 'leg_curl';
  }

  // 6. Prensa de piernas & Sentadilla / Hack / Zancadas
  if (/\b(prensa|leg press)\b/.test(nName)) {
    return 'leg_press';
  }
  if (/\b(sentadillas?|squats?|hack|pendulo|desplantes?|zancadas?|bulgara|lunges?|sissy|goblet)\b/.test(nName)) {
    return 'squat';
  }

  // 7. Tríceps (extensiones, pushdown, copa, press francés, patada tríceps, fondos, press/agarre cerrado)
  if (/\b(triceps?|pushdowns?|copa|press frances|frances|skullcrushers?|rompecraneos|fondos?|dips|patada.*tricep[a-z]*|tras nuca|press cerrado)\b/.test(nName) ||
      (/\bextension[a-z]*\b.*\b(cuerda|triangulo|a (?:1|una) mano)\b/.test(nName) && !/pierna|cuadricep/.test(`${nName} ${nMuscle}`)) ||
      (/agarre cerrado/.test(nName) && /tricep/.test(nMuscle))) {
    return 'tricep_pushdown';
  }

  // 8. Bíceps (curl barra/mancuerna/martillo/predicador/scott/inclinado) — después de leg_curl
  if (/\b(curls?|biceps?|martillo|hammer curl|predicador|scott|concentrado|alterno|supinando|21)\b/.test(nName) && !/femoral/.test(nName)) {
    return 'bicep_curl';
  }

  // 9. Espalda / Jalón horizontal (Facepull / Cuerda rostro / Remos / Jalón vertical)
  if (/\b(face ?pulls?|cuerda rostro|posteriores?.*cuerda|jalon.*rostro|jalon.*cara)\b/.test(nName)) {
    return 'seated_row';
  }
  if (/\b(jalon[a-z]*|pulldowns?|dominadas?|pull ups?|chin ups?|pull over|pullovers?)\b/.test(nName)) {
    return 'lat_pulldown';
  }
  if (/\b(remos?|rows?|t bar|gironda)\b/.test(nName)) {
    return 'seated_row';
  }

  // 10. Hombro: Elevaciones laterales / Pájaros vs Press militar / Arnold / Pike
  if (/\b(elevacion[a-z]* lateral[a-z]*|elevacion[a-z]* frontal[a-z]*|vuelos laterales|lateral raises?|front raises?|pajaros?|rear delts?)\b/.test(nName)) {
    return 'lateral_raise';
  }
  if (/\b(press militar|press.*hombros?|shoulder press|overhead press|arnold|pike push)\b/.test(nName)) {
    return 'overhead_press';
  }

  // 11. Pecho: Aperturas / Peck Deck / Pec Fly / Cruces vs Press banca / Lagartijas
  if (/\b(aperturas?|pec deck|peck deck|pec fly|mariposa|contractor|cruces?.*polea[a-z]*|crossovers?|fly|flies)\b/.test(nName)) {
    return 'chest_fly';
  }
  if (/\b(press.*banca|press plano|press inclinado|press declinado|press.*horizontal|press.*inclinado|press.*declinado|press.*pecho|press tipo hammer|bench press|chest press|lagartijas?|flexion[a-z]*.*pecho|push ups?|pushups?)\b/.test(nName)) {
    return 'bench_press';
  }

  // Fallbacks por grupo muscular y patrón biomecánico limpio
  if (/aductor/.test(nMuscle)) return 'hip_adduction';
  if (/trapecio/.test(nMuscle)) return 'shrug';
  if (/cardio|acondicionamiento/.test(nMuscle)) return 'cardio';
  if (/femoral|isquio|hamstring/.test(nMuscle)) {
    if (/\b(parado|de pie|standing)\b/.test(nName)) return 'standing_leg_curl';
    if (/\b(sentado|seated)\b/.test(nName)) return 'seated_leg_curl';
    return 'leg_curl';
  }
  if (/gluteo|glute/.test(nMuscle)) return 'hip_thrust';
  if (/cuadricep|pierna|quad|leg/.test(nMuscle)) return 'squat';
  if (/pantorrilla|gemelo|calf/.test(nMuscle)) return 'calf_raise';
  if (/pecho|pector|chest/.test(nMuscle)) return 'bench_press';
  if (/espalda|dorsal|back/.test(nMuscle)) return 'seated_row';
  if (/hombro|deltoid|shoulder/.test(nMuscle)) return 'overhead_press';
  if (/tricep/.test(nMuscle)) return 'tricep_pushdown';
  if (/bicep/.test(nMuscle)) return 'bicep_curl';
  if (/abdom|abs|core/.test(nMuscle)) return 'core_crunch';
  if (/empuje|press/.test(nName)) return 'bench_press';
  if (/jalon|traccion|jale/.test(nName)) return 'lat_pulldown';
  if (/bisagra|cadera|pelvis/.test(nName)) return 'hinge_deadlift';

  return 'squat';
}

const ARCHETYPE_EXECUTION_CUE = {
  bench_press: 'Bajada controlada · Empuje firme',
  chest_fly: 'Abre controlado · Cierra al pecho',
  overhead_press: 'Baja controlado · Empuja vertical',
  lateral_raise: 'Sube al hombro · Descenso suave',
  lat_pulldown: 'Jala al pecho · Retorna controlado',
  seated_row: 'Tracción al torso · Controla regreso',
  bicep_curl: 'Codos fijos · Controla la bajada',
  tricep_pushdown: 'Codos fijos · Extiende completo',
  squat: 'Espalda neutra · Baja controlado',
  leg_press: 'Rango completo · Sin bloquear rodillas',
  hinge_deadlift: 'Cadera atrás · Espalda neutra',
  hip_thrust: 'Empuje firme · Aprieta glúteo arriba',
  glute_kickback: 'Extiende atrás · Controla el retorno',
  leg_extension: 'Extiende firme · Baja controlado',
  leg_curl: 'Flexiona firme · Retorna suave',
  seated_leg_curl: 'Flexiona atrás · Controla subida',
  standing_leg_curl: 'Rodilla fija · Lleva talón al glúteo',
  hip_abduction: 'Abre hacia afuera · Glúteo medio',
  hip_adduction: 'Cierra hacia adentro · Aductores',
  calf_raise: 'Rango completo · Sube con control',
  seated_calf_raise: 'Rango completo · Sube con control',
  shrug: 'Eleva hombros · Pausa 1s arriba',
  cardio: 'Ritmo continuo · Respiración constante',
  core_crunch: 'Exhala al contraer · Zona lumbar firme',
};

/**
 * Resuelve de forma 100% defensiva el arquetipo biomecánico 2D de cualquier ejercicio.
 * Nunca retorna undefined ni lanza excepciones ante datos nulos o incompletos.
 */
export function resolveExerciseMotion(exercise) {
  const safeEx =
    exercise && typeof exercise === 'object'
      ? exercise
      : typeof exercise === 'string'
      ? { name: exercise }
      : {};

  const rawName = safeEx.name || safeEx.ejercicio || safeEx.exercise_name || safeEx.title || '';
  const rawMuscle = safeEx.muscle_group || safeEx.grupoMuscular || safeEx.muscle || safeEx.category || '';
  const rawEquip = safeEx.equipment_type || safeEx.equipment || safeEx.machine_name || '';
  const rawPattern = safeEx.movement_pattern || safeEx.movementPattern || '';

  const nName = cleanMotionText(rawName);
  const nMuscle = cleanMotionText(rawMuscle);
  const nEquip = cleanMotionText(rawEquip);
  const nPattern = cleanMotionText(rawPattern);

  // Prioridad: override explícito -> detección semántica/patrón/músculo -> fallback por códigos legados EX-015 / EX-103
  const explicitArchetype = cleanMotionText(
    safeEx.motionArchetype || safeEx.motion_archetype || ''
  );
  const catalogCode = String(safeEx.exerciseId || safeEx.exercise_id || safeEx.id || '')
    .trim()
    .toUpperCase();
  const detectedId = detectArchetypeId(nName, nMuscle, nPattern);
  const archetypeId = ARCHETYPE_BY_ID[explicitArchetype]
    ? explicitArchetype
    : detectedId !== 'squat' || !['EX-015', 'EX-103'].includes(catalogCode)
    ? detectedId
    : catalogCode === 'EX-015'
    ? 'hip_abduction'
    : 'hip_adduction';

  const meta = ARCHETYPE_BY_ID[archetypeId] || ARCHETYPE_BY_ID.bicep_curl;
  const equipmentProp = resolveEquipmentProp(safeEx, nEquip, nName);
  const activeZone = resolveActiveZoneLabel(nMuscle, meta);

  const explicitTempo = String(safeEx.tempo || '').trim();
  const baseExecutionCue =
    archetypeId === 'core_crunch' && /\b(plancha|plank)\b/.test(nName)
      ? 'Isométrico · Abdomen firme'
      : ARCHETYPE_EXECUTION_CUE[meta.id] || 'Movimiento controlado · Rango completo';
  const tempoLabel = explicitTempo ? `Tempo · ${explicitTempo}` : baseExecutionCue;

  const rawMediaUrl = safeEx.mediaUrl || safeEx.media_url || null;
  const mediaUrl =
    typeof rawMediaUrl === 'string' && rawMediaUrl.trim().length > 0
      ? rawMediaUrl.trim()
      : null;

  return {
    archetype: meta.id,
    equipmentProp,
    activeZone,
    tempoLabel,
    executionCue: baseExecutionCue,
    cameraView: meta.cameraView || 'side',
    mediaUrl,
  };
}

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
  { id: 'leg_curl', label: 'Curl femoral', defaultTempo: 'Flexiona 1s · Baja 2s', defaultZone: 'Femoral', cameraView: 'side' },
  { id: 'hip_abduction', label: 'Abducción / Aducción de cadera', defaultTempo: 'Abre 1s · Controla 2s', defaultZone: 'Glúteos', cameraView: 'front' },
  { id: 'calf_raise', label: 'Elevación de talones / Pantorrilla', defaultTempo: 'Sube 1s · Pausa 2s', defaultZone: 'Pantorrilla', cameraView: 'side' },
  { id: 'core_crunch', label: 'Abdomen / Plancha / Core', defaultTempo: 'Contrae 1s · Controla 2s', defaultZone: 'Abdomen', cameraView: 'side' },
];

const ARCHETYPE_BY_ID = Object.freeze(
  MOTION_ARCHETYPES.reduce((acc, item) => {
    acc[item.id] = item;
    return acc;
  }, {})
);

const VALID_EQUIPMENT_PROPS = new Set(['barbell', 'dumbbell', 'cable', 'machine', 'bodyweight']);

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

function resolveEquipmentProp(exerciseObj, normalizedEquip, normalizedName) {
  const explicit = cleanMotionText(
    exerciseObj?.motionEquipment || exerciseObj?.motion_equipment || ''
  );
  if (VALID_EQUIPMENT_PROPS.has(explicit)) return explicit;

  const combined = `${normalizedEquip} ${normalizedName}`;
  if (/\b(peso corporal|bodyweight|lagartija|flexion|plancha|dominada|chin up|pull up|fondo|nordico|escalador|mountain climber|pike|sissy|colgado|abdominal isometrica)\b/.test(combined)) {
    return 'bodyweight';
  }
  if (/\b(polea|cable|cuerda|tobillera|face pull|crossover|jalon|pull through|gironda)\b/.test(combined)) {
    return 'cable';
  }
  if (/\b(mancuerna|dumbbell|kettlebell|pesa rusa|goblet)\b/.test(combined)) {
    return 'dumbbell';
  }
  if (/\b(barra|barbell|olimpica|smith|scott|predicador|z|t bar|rueda)\b/.test(combined)) {
    return 'barbell';
  }
  if (/\b(maquina|machine|peck deck|pec deck|pec fly|hammer|hack|prensa|leg press|pendulo|costurera|abductor|aductor|kickback|convergente)\b/.test(combined)) {
    return 'machine';
  }
  return 'machine';
}

function resolveActiveZoneLabel(normalizedMuscle, archetypeMeta) {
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

function detectArchetypeId(nName, nMuscle) {
  // 1. Pantorrilla primero (ej. "Pantorrilla en prensa 45°" no debe caer en squat)
  if (/\b(pantorrillas?|gemelos?|soleo|costurera|calves|calf|talon|talones)\b/.test(nName)) {
    return 'calf_raise';
  }

  // 2. Abdomen / Core
  if (/\b(crunches|crunch|abdom[a-z]*|planchas?|planks?|rueda|ab wheel|rollouts?|escalador[a-z]*|mountain climbers?|rotacion[a-z]* rusa|lenador[a-z]*|flexion lateral|elevacion[a-z]* de piernas|oblicuos?|abs|sit ups?|leg raises?)\b/.test(nName)) {
    return 'core_crunch';
  }

  // 3. Glúteos específicos (Hip Thrust, Patada Kickback, Abducción)
  if (/\b(hip thrust|empuje de cadera|puente.*gluteo|glute bridge)\b/.test(nName)) {
    return 'hip_thrust';
  }
  if (/\b(patada.*gluteo|patada trasera.*gluteo|gluteo kickback|kickback)\b/.test(nName) && !/tricep/.test(`${nName} ${nMuscle}`)) {
    return 'glute_kickback';
  }
  if (/\b(abductores|abductor|abduccion|aductores|aductor|aduccion|hip abduction|adduction)\b/.test(nName) && !/tricep/.test(`${nName} ${nMuscle}`)) {
    return 'hip_abduction';
  }

  // 4. Bisagra / Peso muerto / Hiperextensiones / Pull Through
  if (/\b(peso muerto|deadlift|rdl|buenos dias|good morning|hiperextension[a-z]*|hyperextension[a-z]*|pull through|piernas rigidas)\b/.test(nName)) {
    return 'hinge_deadlift';
  }

  // 5. Extensión de cuádriceps & Curl femoral
  if (/\b(extension[a-z]*.*cuadriceps?|extension de piernas?|leg extensions?)\b/.test(nName)) {
    return 'leg_extension';
  }
  if (/\b(curl femoral|femoral.*nordico|leg curls?)\b/.test(nName)) {
    return 'leg_curl';
  }

  // 6. Prensa de piernas & Sentadilla / Hack / Zancadas
  if (/\b(prensa|leg press)\b/.test(nName)) {
    return 'leg_press';
  }
  if (/\b(sentadillas?|squats?|hack|pendulo|desplantes?|zancadas?|bulgara|lunges?|sissy|goblet)\b/.test(nName)) {
    return 'squat';
  }

  // 7. Tríceps (extensiones, pushdown, copa, press francés, patada tríceps, fondos, close-grip)
  if (/\b(triceps?|pushdowns?|copa|press frances|frances|skullcrushers?|rompecraneos|fondos?|dips|patada.*tricep[a-z]*|tras nuca)\b/.test(nName) ||
      (/agarre cerrado/.test(nName) && /tricep/.test(nMuscle))) {
    return 'tricep_pushdown';
  }

  // 8. Bíceps (curl barra/mancuerna/martillo/predicador/scott/inclinado) — después de leg_curl
  if (/\b(curls?|biceps?|martillo|hammer curl|predicador|scott|concentrado|alterno|supinando|21)\b/.test(nName) && !/femoral/.test(nName)) {
    return 'bicep_curl';
  }

  // 9. Espalda: Jalón / Dominadas / Pull-over vs Remo
  if (/\b(jalon[a-z]*|pulldowns?|dominadas?|pull ups?|chin ups?|pull over|pullovers?)\b/.test(nName)) {
    return 'lat_pulldown';
  }
  if (/\b(remos?|rows?|t bar|gironda)\b/.test(nName)) {
    return 'seated_row';
  }

  // 10. Hombro: Elevaciones laterales / Face pull / Pájaros vs Press militar / Arnold / Pike
  if (/\b(elevacion[a-z]* lateral[a-z]*|elevacion[a-z]* frontal[a-z]*|vuelos laterales|lateral raises?|front raises?|pajaros?|rear delts?|face pulls?)\b/.test(nName)) {
    return 'lateral_raise';
  }
  if (/\b(press militar|press.*hombros?|shoulder press|overhead press|arnold|pike push)\b/.test(nName)) {
    return 'overhead_press';
  }

  // 11. Pecho: Aperturas / Peck Deck / Pec Fly / Cruces vs Press banca / Lagartijas
  if (/\b(aperturas?|pec deck|peck deck|pec fly|mariposa|contractor|cruces?.*polea[a-z]*|crossovers?|fly|flies)\b/.test(nName)) {
    return 'chest_fly';
  }
  if (/\b(press.*banca|press plano|press inclinado|press declinado|press.*pecho|bench press|chest press|lagartijas?|flexion[a-z]*.*pecho|push ups?|pushups?)\b/.test(nName)) {
    return 'bench_press';
  }

  // Fallbacks por grupo muscular
  if (/femoral|isquio|hamstring/.test(nMuscle)) return 'leg_curl';
  if (/gluteo|glute/.test(nMuscle)) return 'hip_thrust';
  if (/cuadricep|pierna|quad|leg/.test(nMuscle)) return 'squat';
  if (/pantorrilla|gemelo|calf/.test(nMuscle)) return 'calf_raise';
  if (/pecho|pector|chest/.test(nMuscle)) return 'bench_press';
  if (/espalda|dorsal|back/.test(nMuscle)) return 'seated_row';
  if (/hombro|deltoid|shoulder/.test(nMuscle)) return 'overhead_press';
  if (/tricep/.test(nMuscle)) return 'tricep_pushdown';
  if (/bicep/.test(nMuscle)) return 'bicep_curl';
  if (/abdom|abs|core/.test(nMuscle)) return 'core_crunch';

  return 'bicep_curl';
}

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

  const nName = cleanMotionText(rawName);
  const nMuscle = cleanMotionText(rawMuscle);
  const nEquip = cleanMotionText(rawEquip);

  // Prioridad 1: override explícito (listo para edición futura desde /super-admin)
  const explicitArchetype = cleanMotionText(
    safeEx.motionArchetype || safeEx.motion_archetype || ''
  );
  const archetypeId = ARCHETYPE_BY_ID[explicitArchetype]
    ? explicitArchetype
    : detectArchetypeId(nName, nMuscle);

  const meta = ARCHETYPE_BY_ID[archetypeId] || ARCHETYPE_BY_ID.bicep_curl;
  const equipmentProp = resolveEquipmentProp(safeEx, nEquip, nName);
  const activeZone = resolveActiveZoneLabel(nMuscle, meta);

  let tempoLabel = meta.defaultTempo;
  if (archetypeId === 'core_crunch' && /\b(plancha|plank)\b/.test(nName)) {
    tempoLabel = 'Isométrico · 30–60s';
  }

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
    cameraView: meta.cameraView || 'side',
    mediaUrl,
  };
}

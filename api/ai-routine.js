import { randomUUID } from 'node:crypto';

const MEXICO_TZ = 'America/Mexico_City';
const COOLDOWN_DAYS = 14;
const GEMINI_MODEL = 'gemini-2.5-flash';

function normText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function resolveCanonicalGymId(gymId) {
  const clean = String(gymId || '').trim();
  if (!clean || clean === 'gym-centro-01' || clean === 'default') return 'default';
  return clean;
}

function computeAgeFromBirthDate(birthDate) {
  const clean = String(birthDate || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return null;
  const [yy, mm, dd] = clean.split('-').map(Number);
  if (!yy || !mm || !dd) return null;
  try {
    const mxToday = new Intl.DateTimeFormat('en-CA', {
      timeZone: MEXICO_TZ,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    const [cy, cm, cd] = mxToday.split('-').map(Number);
    let age = cy - yy;
    if (cm < mm || (cm === mm && cd < dd)) age -= 1;
    if (age < 10 || age > 100) return null;
    return age;
  } catch {
    return null;
  }
}

function normalizeEquipmentLabel(rawEquip, exerciseName) {
  const hay = normText(`${rawEquip || ''} ${exerciseName || ''}`);
  if (/calistenia|peso corporal|sin equipo|lagartija|flexion|plancha|dominada|fondo|crunch|dead bug|movilidad/.test(hay)) {
    return 'Peso corporal';
  }
  if (/cardio|caminadora|bici|eliptica|escaladora|remo ergometro/.test(hay)) {
    return 'Cardio';
  }
  if (/polea|cable|cuerda|jalon|face pull|crossover/.test(hay)) {
    return 'Polea';
  }
  if (/maquina|hack|prensa|peck|smith|convergente|extens|curl femoral/.test(hay)) {
    return 'Máquina';
  }
  if (/peso libre|barra|mancuerna|kettlebell|disco|banco plano/.test(hay)) {
    return 'Peso libre';
  }
  return String(rawEquip || 'Máquina').trim() || 'Máquina';
}

function parseJsonBody(req) {
  if (req.body === undefined || req.body === null) return {};
  if (typeof req.body === 'string') {
    const trimmed = req.body.trim();
    if (!trimmed) return {};
    return JSON.parse(trimmed);
  }
  if (typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body;
  }
  if (Buffer.isBuffer(req.body)) {
    const trimmed = req.body.toString('utf8').trim();
    return trimmed ? JSON.parse(trimmed) : {};
  }
  return {};
}

async function supabaseRestFetch(supabaseUrl, serviceRoleKey, path, options = {}) {
  const url = `${supabaseUrl}/rest/v1/${path}`;
  const response = await fetch(url, {
    method: options.method || 'GET',
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: options.signal || AbortSignal.timeout(15000),
  });

  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  return {
    ok: response.ok,
    status: response.status,
    data,
    errorMessage:
      !response.ok && data && typeof data === 'object'
        ? data.message || data.error_description || data.hint || `HTTP ${response.status}`
        : !response.ok
        ? String(data || `HTTP ${response.status}`)
        : null,
  };
}

function isMachineInMaintenance(machine) {
  if (!machine || typeof machine !== 'object') return false;
  if (machine.is_active === false) return true;
  if (machine.status !== undefined && machine.status !== null) {
    const cleanStatus = normText(machine.status);
    if (cleanStatus && !['activa', 'operativa', 'active', 'ok'].includes(cleanStatus)) {
      return true;
    }
  }
  return false;
}

function matchExerciseToMachineName(exercise, machineNameNorm) {
  if (!machineNameNorm || machineNameNorm.length < 3) return false;
  const exMachineNorm = normText(exercise?.machine_name);
  const exNameNorm = normText(exercise?.name);
  if (exMachineNorm) {
    if (
      exMachineNorm === machineNameNorm ||
      exMachineNorm.includes(machineNameNorm) ||
      (exMachineNorm.length >= 4 && machineNameNorm.includes(exMachineNorm))
    ) {
      return true;
    }
  }
  if (machineNameNorm.length >= 5 && exNameNorm.includes(machineNameNorm)) {
    return true;
  }
  return false;
}

function filterOutMaintenanceExercises(exercises, machines) {
  const activeMachineNames = new Set();
  const maintenanceMachineNames = [];

  for (const m of Array.isArray(machines) ? machines : []) {
    const mNameNorm = normText(m?.name);
    if (!mNameNorm) continue;
    if (isMachineInMaintenance(m)) {
      maintenanceMachineNames.push(mNameNorm);
    } else {
      activeMachineNames.add(mNameNorm);
    }
  }

  const effectiveBlockedMachines = Array.from(
    new Set(maintenanceMachineNames.filter((mName) => !activeMachineNames.has(mName)))
  );

  if (effectiveBlockedMachines.length === 0) {
    return { filteredExercises: exercises, excludedCount: 0 };
  }

  const filteredExercises = [];
  let excludedCount = 0;

  for (const ex of Array.isArray(exercises) ? exercises : []) {
    const blocked = effectiveBlockedMachines.some((blockedName) =>
      matchExerciseToMachineName(ex, blockedName)
    );
    if (blocked) {
      excludedCount += 1;
    } else {
      filteredExercises.push(ex);
    }
  }

  return { filteredExercises, excludedCount };
}

function buildSystemInstruction() {
  return [
    'Eres el Head Coach experto de fuerza, hipertrofia y biomecánica deportiva del gimnasio.',
    'Tu tarea es diseñar una rutina semanal segura, efectiva y realista en español usando EXCLUSIVAMENTE el catálogo cerrado de ejercicios entregado.',
    '',
    'REGLAS ESTRICTAS DE CUMPLIMIENTO OBLIGATORIO:',
    '1. CATÁLOGO CERRADO: SOLO puedes usar `exercise_id` que existan literalmente en el arreglo `catalog` proporcionado. PROHIBIDO inventar ejercicios, modificar IDs o agregar ejercicios fuera del catálogo.',
    '2. ORDEN BIOMECÁNICO POR DÍA: Ordena cada sesión de mayor a menor demanda neural y mecánica:',
    '   - Primero: Compuestos multiarticulares libres o pesados (Tier 1).',
    '   - Segundo: Máquinas guiadas y poleas multiarticulares/complementarias (Tier 2).',
    '   - Tercero: Ejercicios de aislamiento / finalización / core (Tier 3).',
    '3. REGLAS POR NIVEL Y EDAD:',
    '   - Si `experience_level` es `beginner` o `age >= 50` (`is_senior === true`):',
    '     * Máximo 5 ejercicios por día.',
    '     * 3 series por ejercicio.',
    '     * 10-15 reps.',
    '     * RIR 2-3.',
    '     * Descanso de 75 segundos.',
    '     * PROHIBIDAS las biseries y triseries (`supersetGroup` DEBE ser `null`).',
    '     * Priorizar máquinas guiadas y poleas sobre barras libres complejas.',
    '   - Si `experience_level` es `intermediate` (y edad < 50):',
    '     * 6 a 7 ejercicios por día.',
    '     * 4 series por ejercicio.',
    '     * 8-12 reps (o 12-15 reps si `sub_goal === "fat_loss"`).',
    '     * Descanso de 90 segundos (60-75s en pérdida de grasa; 120-150s en fuerza).',
    '     * Biserie opcional (`supersetGroup: "BISERIE 1"`) SOLO en los últimos 2 ejercicios de aislamiento en culturismo (`discipline === "bodybuilding"`). PROHIBIDA cualquier biserie/triserie en fuerza máxima (`sub_goal === "max_strength"`).',
    '   - Si `experience_level` es `advanced` (y edad < 50):',
    '     * 7 a 8 ejercicios por día.',
    '     * Biserie o triserie opcional (`"BISERIE 1"` o `"TRISERIE 1"`) SOLO al final de la sesión en culturismo (`discipline === "bodybuilding"`). PROHIBIDA en fuerza máxima (`sub_goal === "max_strength"`).',
    '4. PROTOCOLO DE LESIONES (`injury_zone` + `injury_severity`):',
    '   - `mild` (molestia leve): usar rango 12-15 reps en la zona implicada, priorizar máquinas/poleas y evitar cargas axiales pesadas.',
    '   - `recovery` o `acute`: PROHIBIDO incluir ejercicios que involucren o estresen la articulación afectada (`shoulder`, `knee`, `lower_back`, `wrist_elbow`).',
    '5. PROGRESIÓN CON HISTORIAL (`recent_logs`):',
    '   - Si el socio tiene registros previos recientes para un ejercicio o patrón similar, redacta en `notas` una indicación breve y concreta de progresión de carga (máximo 12 palabras, ej. "Sube 2.5 kg sobre tus 60 kg previos si sacas 10 reps").',
    '   - Si no hay historial para ese ejercicio, escribe una indicación técnica breve de ejecución (máx 12 palabras).',
    '6. CERO DUPLICADOS: Nunca repitas el mismo `exercise_id` ni dos variaciones del mismo patrón biomecánico exacto en el mismo día.',
    '7. DURACIÓN Y DÍAS: Genera exactamente `days_per_week` días de entrenamiento coherentes con el split y ajustados para completarse dentro de `session_minutes` minutos.',
    '8. FORMATO: Responde únicamente con JSON válido acorde al schema definido.',
  ].join('\n');
}

const GEMINI_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  required: ['title', 'methodology', 'coach_summary', 'days'],
  properties: {
    title: {
      type: 'STRING',
      description: 'Título atractivo y profesional de la rutina semanal en español.',
    },
    methodology: {
      type: 'STRING',
      description: 'Nombre breve de la metodología o split (ej. Push/Pull/Legs, Torso/Pierna, Full Body).',
    },
    coach_summary: {
      type: 'STRING',
      description: 'Resumen breve del Head Coach explicando la lógica del plan, cuidados y progresión.',
    },
    days: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        required: ['dayKey', 'dayLabel', 'focusLabel', 'grupos', 'exercises'],
        properties: {
          dayKey: {
            type: 'STRING',
            description: 'Clave del día en minúsculas sin acentos (ej. lunes, martes, miercoles, jueves, viernes, sabado, domingo).',
          },
          dayLabel: {
            type: 'STRING',
            description: 'Etiqueta legible del día (ej. Lunes, Martes, Día 1).',
          },
          focusLabel: {
            type: 'STRING',
            description: 'Enfoque muscular del día (ej. Pecho y Tríceps, Torso Empuje).',
          },
          grupos: {
            type: 'ARRAY',
            items: { type: 'STRING' },
            description: 'Grupos musculares principales trabajados en este día.',
          },
          exercises: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              required: [
                'exercise_id',
                'series',
                'reps',
                'rir',
                'rest_seconds',
                'supersetGroup',
                'notas',
              ],
              properties: {
                exercise_id: {
                  type: 'STRING',
                  description: 'ID exacto de un ejercicio existente en `catalog`.',
                },
                series: {
                  type: 'INTEGER',
                  description: 'Número de series efectivas (ej. 3, 4 o 5).',
                },
                reps: {
                  type: 'STRING',
                  description: 'Rango de repeticiones (ej. 10-12 reps, 12-15 reps).',
                },
                rir: {
                  type: 'STRING',
                  description: 'Repeticiones en recámara (ej. RIR 2, RIR 1-2, RIR 2-3).',
                },
                rest_seconds: {
                  type: 'INTEGER',
                  description: 'Descanso en segundos entre series (ej. 60, 75, 90, 120).',
                },
                supersetGroup: {
                  type: 'STRING',
                  nullable: true,
                  description: 'Nombre de biserie o triserie si aplica (ej. BISERIE 1), o null para serie tradicional.',
                },
                notas: {
                  type: 'STRING',
                  description: 'Nota técnica o de progresión de carga basada en recent_logs (máx 12 palabras).',
                },
              },
            },
          },
        },
      },
    },
  },
};

function sanitizeSupersetGroup(rawGroup, { forbidSupersets }) {
  if (forbidSupersets) return null;
  if (rawGroup === null || rawGroup === undefined) return null;
  const clean = String(rawGroup).trim();
  if (!clean || /^(null|none|ninguna|n\/a|-)$/i.test(clean)) return null;
  return clean.slice(0, 40);
}

function hydrateValidatedRoutine({
  rawPlan,
  catalogMap,
  effectiveGymId,
  memberId,
  memberProfile,
  age,
  daysPerWeek,
  sessionMinutes,
  mode,
}) {
  const rawDays = Array.isArray(rawPlan?.days) ? rawPlan.days : [];
  if (rawDays.length === 0) {
    return { ok: false, error: 'La IA no devolvió días de entrenamiento válidos.' };
  }

  const expNorm = normText(memberProfile?.experience_level);
  const subGoalNorm = normText(memberProfile?.sub_goal);
  const isBeginnerOrSenior = expNorm === 'beginner' || (age !== null && age >= 50);
  const forbidSupersets = isBeginnerOrSenior || subGoalNorm === 'max_strength';

  const defaultDayKeys = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo'];
  const defaultDayLabels = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

  const hydratedDays = [];

  for (let dIdx = 0; dIdx < rawDays.length; dIdx += 1) {
    const rawDay = rawDays[dIdx] || {};
    const dayKey =
      String(rawDay.dayKey || defaultDayKeys[dIdx] || `dia-${dIdx + 1}`)
        .trim()
        .toLowerCase() || `dia-${dIdx + 1}`;
    const dayLabel =
      String(rawDay.dayLabel || defaultDayLabels[dIdx] || `Día ${dIdx + 1}`).trim() ||
      `Día ${dIdx + 1}`;
    const focusLabel =
      String(rawDay.focusLabel || rawDay.focus || 'Entrenamiento Integral').trim() ||
      'Entrenamiento Integral';
    const grupos = Array.isArray(rawDay.grupos)
      ? rawDay.grupos.map((g) => String(g || '').trim()).filter(Boolean)
      : [];

    const rawExercises = Array.isArray(rawDay.exercises) ? rawDay.exercises : [];
    const seenIdsInDay = new Set();
    const hydratedExercises = [];

    for (let eIdx = 0; eIdx < rawExercises.length; eIdx += 1) {
      const aiEx = rawExercises[eIdx] || {};
      const exId = String(aiEx.exercise_id || '').trim();
      if (!exId || seenIdsInDay.has(exId)) continue;

      const catalogItem = catalogMap.get(exId);
      if (!catalogItem) continue;

      seenIdsInDay.add(exId);
      const orderNum = hydratedExercises.length + 1;
      const equipLabel = normalizeEquipmentLabel(catalogItem.equipment_type, catalogItem.name);
      const muscleGroup = String(catalogItem.muscle_group || grupos[0] || 'General').trim() || 'General';
      const machineName = String(catalogItem.machine_name || '').trim();

      const rawSeries = Math.round(Number(aiEx.series));
      const series = Number.isFinite(rawSeries)
        ? Math.max(1, Math.min(isBeginnerOrSenior ? 4 : 6, rawSeries))
        : isBeginnerOrSenior
        ? 3
        : 4;

      const rawRest = Math.round(Number(aiEx.rest_seconds));
      const restSeconds = Number.isFinite(rawRest)
        ? Math.max(30, Math.min(240, rawRest))
        : isBeginnerOrSenior
        ? 75
        : 90;

      const reps = String(aiEx.reps || (isBeginnerOrSenior ? '10-15 reps' : '8-12 reps')).trim();
      const rir = String(aiEx.rir || (isBeginnerOrSenior ? 'RIR 2-3' : 'RIR 1-2')).trim();
      const supersetGroup = sanitizeSupersetGroup(aiEx.supersetGroup, { forbidSupersets });
      const notas = String(aiEx.notas || '').trim();

      hydratedExercises.push({
        uid: `AI-${dayKey}-${exId}-${orderNum}`,
        id: exId,
        ejercicio: catalogItem.name,
        exercise_name: catalogItem.name,
        name: catalogItem.name,
        muscle_group: muscleGroup,
        grupoMuscular: muscleGroup,
        category: muscleGroup,
        equipment_type: equipLabel,
        machine_name: machineName,
        patronMovimiento: equipLabel,
        series,
        sets: String(series),
        reps,
        rir,
        descansoSeg: restSeconds,
        rest_seconds: restSeconds,
        rest: `${restSeconds}s`,
        supersetGroup,
        notas,
        notes: notas,
        ordenOriginal: orderNum,
        ordenFinal: orderNum,
        machine: {
          id: exId,
          nombre: catalogItem.name,
          zonaMuscular: muscleGroup,
          grupoMuscular: muscleGroup,
          zona: equipLabel,
          estado: 'activa',
          is_active: true,
        },
      });
    }

    if (hydratedExercises.length === 0) {
      return {
        ok: false,
        error: `El día "${dayLabel}" quedó sin ejercicios válidos tras validar contra el catálogo activo del gimnasio.`,
      };
    }

    const derivedGroups =
      grupos.length > 0
        ? grupos
        : Array.from(new Set(hydratedExercises.map((ex) => ex.muscle_group).filter(Boolean)));

    hydratedDays.push({
      dayIndex: dIdx + 1,
      dayKey,
      dayLabel,
      day: dayLabel,
      label: dayLabel,
      focusLabel,
      focus: focusLabel,
      grupos: derivedGroups,
      exercises: hydratedExercises,
    });
  }

  return {
    ok: true,
    routine: {
      gym_id: effectiveGymId,
      member_id: memberId,
      mode,
      title: String(rawPlan?.title || `Plan Inteligente ${daysPerWeek} Días`).trim(),
      methodology: String(rawPlan?.methodology || 'Hipertrofia Estructurada').trim(),
      coach_summary: String(rawPlan?.coach_summary || '').trim(),
      days_per_week: hydratedDays.length,
      session_minutes: sessionMinutes,
      days: hydratedDays,
      days_config: hydratedDays,
    },
  };
}

async function logAiRoutineAttempt(supabaseUrl, serviceRoleKey, payload) {
  try {
    const fullRow = {
      gym_id: payload.gym_id,
      member_id: payload.member_id,
      mode: payload.mode,
      status: payload.status,
      latency_ms: Math.max(0, Math.round(Number(payload.latency_ms) || 0)),
      ...(payload.error_message ? { error_message: String(payload.error_message).slice(0, 500) } : {}),
      model: GEMINI_MODEL,
    };

    const res = await supabaseRestFetch(supabaseUrl, serviceRoleKey, 'ai_routine_logs', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: fullRow,
    });
    if (res.ok) return;

    // Fallback mínimo por si la tabla en producción omite columnas opcionales como `model` o `error_message`
    const minimalRow = {
      gym_id: payload.gym_id,
      member_id: payload.member_id,
      mode: payload.mode,
      status: payload.status,
      latency_ms: Math.max(0, Math.round(Number(payload.latency_ms) || 0)),
    };
    const retry = await supabaseRestFetch(supabaseUrl, serviceRoleKey, 'ai_routine_logs', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: minimalRow,
    });
    if (!retry.ok) {
      const bareRow = {
        member_id: payload.member_id,
        mode: payload.mode,
        status: payload.status,
        latency_ms: Math.max(0, Math.round(Number(payload.latency_ms) || 0)),
      };
      await supabaseRestFetch(supabaseUrl, serviceRoleKey, 'ai_routine_logs', {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: bareRow,
      });
    }
  } catch {
    // El logging en ai_routine_logs es silencioso y nunca debe bloquear al coach
  }
}

async function saveMemberAutoRoutine(supabaseUrl, serviceRoleKey, { effectiveGymId, memberId, member, routine }) {
  const enc = encodeURIComponent;
  const nowIso = new Date().toISOString();

  const existingRes = await supabaseRestFetch(
    supabaseUrl,
    serviceRoleKey,
    `member_routines?gym_id=eq.${enc(effectiveGymId)}&member_id=eq.${enc(memberId)}&is_general=eq.false&select=id,assigned_by_role,updated_at&order=updated_at.desc&limit=10`
  );

  const existingRows = existingRes.ok && Array.isArray(existingRes.data) ? existingRes.data : [];
  const preferredAiRow = existingRows.find((r) => r?.assigned_by_role === 'ai_coach') || existingRows[0] || null;
  const routineId = preferredAiRow?.id ? String(preferredAiRow.id) : randomUUID();

  const memberDisplayName = String(member?.name || member?.nombre || 'Socio').trim() || 'Socio';
  const flattenedExercises = routine.days.flatMap((d) =>
    (d.exercises || []).map((ex) => ({
      ...ex,
      dayIndex: d.dayIndex,
      dayLabel: d.dayLabel,
      dayFocus: d.focusLabel,
      dayKey: d.dayKey,
    }))
  );

  const dbRow = {
    id: routineId,
    gym_id: effectiveGymId,
    member_id: memberId,
    member_name: memberDisplayName,
    is_general: false,
    title: routine.title,
    assigned_by_role: 'ai_coach',
    assigned_by_name: 'Coach IA',
    coach_name: 'Coach IA',
    goal: String(member?.sub_goal || routine.methodology || 'Hipertrofia').trim(),
    methodology: routine.methodology,
    days_per_week: routine.days_per_week,
    days_config: routine.days,
    exercises: flattenedExercises,
    notes: routine.coach_summary || '',
    updated_at: nowIso,
  };

  const upsertRes = await supabaseRestFetch(
    supabaseUrl,
    serviceRoleKey,
    'member_routines?on_conflict=id',
    {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
      body: dbRow,
    }
  );

  if (!upsertRes.ok) {
    return {
      ok: false,
      error: upsertRes.errorMessage || 'Error guardando la rutina generada en member_routines.',
    };
  }

  const savedRow = Array.isArray(upsertRes.data) ? upsertRes.data[0] : upsertRes.data;
  return {
    ok: true,
    id: String(savedRow?.id || routineId),
    updated_at: savedRow?.updated_at || nowIso,
  };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({
      ok: false,
      error: 'Método no permitido. Usa POST con payload JSON.',
    });
  }

  const geminiApiKey = String(process.env.GEMINI_API_KEY || '').trim();
  const supabaseUrl = String(process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const supabaseServiceRoleKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  const missingEnv = [];
  if (!geminiApiKey) missingEnv.push('GEMINI_API_KEY');
  if (!supabaseUrl) missingEnv.push('SUPABASE_URL');
  if (!supabaseServiceRoleKey) missingEnv.push('SUPABASE_SERVICE_ROLE_KEY');

  if (missingEnv.length > 0) {
    return res.status(500).json({
      ok: false,
      error: `Faltan variables de entorno requeridas en el servidor: ${missingEnv.join(', ')}`,
    });
  }

  let body;
  try {
    body = parseJsonBody(req);
  } catch {
    return res.status(400).json({
      ok: false,
      error: 'El cuerpo de la petición no es JSON válido.',
    });
  }

  const rawGymId = String(body?.gym_id || '').trim();
  const memberId = String(body?.member_id || '').trim();
  const mode = String(body?.mode || '').trim();
  const userPrompt = String(body?.user_prompt || '').trim().slice(0, 1200);

  if (!rawGymId) {
    return res.status(400).json({ ok: false, error: 'El campo gym_id es obligatorio.' });
  }
  if (!memberId) {
    return res.status(400).json({ ok: false, error: 'El campo member_id es obligatorio.' });
  }
  if (mode !== 'coach_draft' && mode !== 'member_auto') {
    return res.status(400).json({
      ok: false,
      error: "El campo mode es obligatorio y debe ser 'coach_draft' o 'member_auto'.",
    });
  }

  const parsedDays = Number(body?.days_per_week);
  const daysPerWeek =
    Number.isFinite(parsedDays) && parsedDays > 0
      ? Math.max(1, Math.min(7, Math.round(parsedDays)))
      : 4;

  const parsedMinutes = Number(body?.session_minutes);
  const sessionMinutes =
    Number.isFinite(parsedMinutes) && parsedMinutes > 0
      ? Math.max(20, Math.min(180, Math.round(parsedMinutes)))
      : 60;

  const effectiveGymId = resolveCanonicalGymId(rawGymId);
  const startedAt = Date.now();
  const enc = encodeURIComponent;

  try {
    const cutoffIso = new Date(Date.now() - COOLDOWN_DAYS * 24 * 60 * 60 * 1000).toISOString();

    const exerciseSelectCols =
      'id,name,muscle_group,equipment_type,equipment_key,machine_name,movement_pattern,is_compound,min_level,avoid_injuries,high_lumbar_load';

    const parallelQueries = [
      supabaseRestFetch(
        supabaseUrl,
        supabaseServiceRoleKey,
        `members?gym_id=eq.${enc(effectiveGymId)}&id=eq.${enc(memberId)}&select=*&limit=1`
      ),
      supabaseRestFetch(
        supabaseUrl,
        supabaseServiceRoleKey,
        `gym_exercises?is_active=eq.true&select=${exerciseSelectCols}&order=sort_order.asc&limit=500`
      ),
      supabaseRestFetch(
        supabaseUrl,
        supabaseServiceRoleKey,
        `gym_machines?gym_id=eq.${enc(effectiveGymId)}&deleted_at=is.null&select=id,name,status,is_active&limit=500`
      ),
      supabaseRestFetch(
        supabaseUrl,
        supabaseServiceRoleKey,
        `member_exercise_logs?gym_id=eq.${enc(effectiveGymId)}&member_id=eq.${enc(memberId)}&select=exercise_name,weight_kg,reps,estimated_1rm,logged_date&order=created_at.desc&limit=20`
      ),
    ];

    if (mode === 'member_auto') {
      parallelQueries.push(
        supabaseRestFetch(
          supabaseUrl,
          serviceRoleKeySafe(supabaseServiceRoleKey),
          `ai_routine_logs?gym_id=eq.${enc(effectiveGymId)}&member_id=eq.${enc(memberId)}&mode=eq.member_auto&status=eq.success&created_at=gte.${enc(cutoffIso)}&select=id,created_at&order=created_at.desc&limit=1`
        )
      );
    }

    const [memberRes, exercisesResInitial, machinesResInitial, logsRes, cooldownRes] =
      await Promise.all(parallelQueries);

    if (!memberRes.ok) {
      return res.status(502).json({
        ok: false,
        error: `Error consultando perfil del socio en Supabase: ${memberRes.errorMessage}`,
      });
    }

    const memberRows = Array.isArray(memberRes.data) ? memberRes.data : [];
    const member = memberRows[0] || null;
    if (!member) {
      return res.status(404).json({
        ok: false,
        error: 'Socio no encontrado en este gimnasio.',
      });
    }

    if (mode === 'member_auto') {
      if (cooldownRes && !cooldownRes.ok) {
        return res.status(502).json({
          ok: false,
          error: `Error verificando cooldown en ai_routine_logs: ${cooldownRes.errorMessage}`,
        });
      }
      const recentAutoRows = Array.isArray(cooldownRes?.data) ? cooldownRes.data : [];
      if (recentAutoRows.length > 0) {
        const lastGeneratedAt = recentAutoRows[0]?.created_at || null;
        const nextAvailableAt = lastGeneratedAt
          ? new Date(new Date(lastGeneratedAt).getTime() + COOLDOWN_DAYS * 24 * 60 * 60 * 1000).toISOString()
          : null;
        return res.status(429).json({
          ok: false,
          error: `Ya generaste una rutina automática en los últimos ${COOLDOWN_DAYS} días. Podrás generar otra al concluir el periodo de adaptación o solicitar un ajuste a tu coach.`,
          last_generated_at: lastGeneratedAt,
          next_available_at: nextAvailableAt,
        });
      }
    }

    let rawExercises =
      exercisesResInitial.ok && Array.isArray(exercisesResInitial.data)
        ? exercisesResInitial.data
        : [];
    if (!exercisesResInitial.ok) {
      const retryExercises = await supabaseRestFetch(
        supabaseUrl,
        supabaseServiceRoleKey,
        `gym_exercises?is_active=eq.true&select=${exerciseSelectCols}&limit=500`
      );
      if (!retryExercises.ok) {
        return res.status(502).json({
          ok: false,
          error: `Error consultando gym_exercises en Supabase: ${retryExercises.errorMessage}`,
        });
      }
      rawExercises = Array.isArray(retryExercises.data) ? retryExercises.data : [];
    }

    let rawMachines =
      machinesResInitial.ok && Array.isArray(machinesResInitial.data)
        ? machinesResInitial.data
        : [];
    if (!machinesResInitial.ok) {
      const retryMachines = await supabaseRestFetch(
        supabaseUrl,
        supabaseServiceRoleKey,
        `gym_machines?gym_id=eq.${enc(effectiveGymId)}&select=id,name,is_active&limit=500`
      );
      if (retryMachines.ok && Array.isArray(retryMachines.data)) {
        rawMachines = retryMachines.data;
      }
    }

    const { filteredExercises: prefilteredCatalog, excludedCount } = filterOutMaintenanceExercises(
      rawExercises,
      rawMachines
    );

    if (prefilteredCatalog.length === 0) {
      const latencyMs = Date.now() - startedAt;
      const errMsg = 'No hay ejercicios activos disponibles tras filtrar máquinas en mantenimiento.';
      await logAiRoutineAttempt(supabaseUrl, supabaseServiceRoleKey, {
        gym_id: effectiveGymId,
        member_id: memberId,
        mode,
        status: 'error',
        latency_ms: latencyMs,
        error_message: errMsg,
      });
      return res.status(422).json({ ok: false, error: errMsg });
    }

    const catalogMap = new Map();
    const compactCatalog = [];
    for (const ex of prefilteredCatalog) {
      const idStr = String(ex?.id || '').trim();
      const nameStr = String(ex?.name || '').trim();
      if (!idStr || !nameStr || catalogMap.has(idStr)) continue;
      const normalizedItem = {
        id: idStr,
        name: nameStr,
        muscle_group: String(ex?.muscle_group || 'General').trim(),
        equipment_type: String(ex?.equipment_type || 'Máquina').trim(),
        equipment_key: ex?.equipment_key ? String(ex.equipment_key).trim() : '',
        machine_name: String(ex?.machine_name || '').trim(),
        movement_pattern: ex?.movement_pattern ? String(ex.movement_pattern).trim() : '',
        is_compound: typeof ex?.is_compound === 'boolean' ? ex.is_compound : null,
        min_level: ex?.min_level ? String(ex.min_level).trim() : '',
        avoid_injuries: ex?.avoid_injuries ?? null,
        high_lumbar_load: Boolean(ex?.high_lumbar_load),
      };
      catalogMap.set(idStr, normalizedItem);
      compactCatalog.push({
        exercise_id: idStr,
        name: normalizedItem.name,
        muscle_group: normalizedItem.muscle_group,
        equipment_type: normalizedItem.equipment_type,
        ...(normalizedItem.equipment_key ? { equipment_key: normalizedItem.equipment_key } : {}),
        ...(normalizedItem.machine_name ? { machine_name: normalizedItem.machine_name } : {}),
        ...(normalizedItem.movement_pattern ? { movement_pattern: normalizedItem.movement_pattern } : {}),
        ...(normalizedItem.is_compound !== null ? { is_compound: normalizedItem.is_compound } : {}),
        ...(normalizedItem.min_level ? { min_level: normalizedItem.min_level } : {}),
        ...(normalizedItem.avoid_injuries ? { avoid_injuries: normalizedItem.avoid_injuries } : {}),
        ...(normalizedItem.high_lumbar_load ? { high_lumbar_load: true } : {}),
      });
    }

    const recentLogs =
      logsRes.ok && Array.isArray(logsRes.data)
        ? logsRes.data.map((log) => ({
            exercise_name: log.exercise_name,
            weight_kg: log.weight_kg,
            reps: log.reps,
            estimated_1rm: log.estimated_1rm,
            logged_date: log.logged_date,
          }))
        : [];

    const memberAge = computeAgeFromBirthDate(member.birth_date);
    const memberProfileContext = {
      name: String(member.name || member.nombre || 'Socio').trim(),
      gender: member.gender || 'no_especificado',
      birth_date: member.birth_date || null,
      age: memberAge,
      is_senior: memberAge !== null && memberAge >= 50,
      experience_level: member.experience_level || 'intermediate',
      discipline: member.discipline || 'bodybuilding',
      sub_goal: member.sub_goal || 'hypertrophy',
      injury_zone: member.injury_zone || 'none',
      injury_severity: member.injury_severity || 'none',
    };

    const userPayloadForGemini = {
      request: {
        mode,
        days_per_week: daysPerWeek,
        session_minutes: sessionMinutes,
        user_prompt: userPrompt || 'Diseñar una semana óptima y segura acorde al perfil del socio.',
      },
      member_profile: memberProfileContext,
      recent_logs: recentLogs,
      catalog: compactCatalog,
    };

    const geminiEndpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${enc(geminiApiKey)}`;
    const geminiResponse = await fetch(geminiEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: buildSystemInstruction() }],
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: JSON.stringify(userPayloadForGemini) }],
          },
        ],
        generationConfig: {
          temperature: 0.35,
          responseMimeType: 'application/json',
          responseSchema: GEMINI_RESPONSE_SCHEMA,
        },
      }),
      signal: AbortSignal.timeout(45000),
    });

    const geminiRawText = await geminiResponse.text();
    let geminiPayload = null;
    try {
      geminiPayload = geminiRawText ? JSON.parse(geminiRawText) : null;
    } catch {
      geminiPayload = null;
    }

    if (!geminiResponse.ok || !geminiPayload) {
      const latencyMs = Date.now() - startedAt;
      const errMsg =
        geminiPayload?.error?.message ||
        `Gemini respondió con HTTP ${geminiResponse.status}`;
      await logAiRoutineAttempt(supabaseUrl, supabaseServiceRoleKey, {
        gym_id: effectiveGymId,
        member_id: memberId,
        mode,
        status: 'error',
        latency_ms: latencyMs,
        error_message: errMsg,
      });
      return res.status(502).json({
        ok: false,
        error: `Error al generar rutina con Gemini: ${errMsg}`,
      });
    }

    const candidateText =
      geminiPayload?.candidates?.[0]?.content?.parts
        ?.map((p) => p?.text || '')
        .join('')
        .trim() || '';

    let aiRoutineJson = null;
    try {
      aiRoutineJson = candidateText ? JSON.parse(candidateText) : null;
    } catch {
      aiRoutineJson = null;
    }

    if (!aiRoutineJson || typeof aiRoutineJson !== 'object') {
      const latencyMs = Date.now() - startedAt;
      const errMsg = 'La respuesta estructurada de Gemini no contenía JSON válido.';
      await logAiRoutineAttempt(supabaseUrl, supabaseServiceRoleKey, {
        gym_id: effectiveGymId,
        member_id: memberId,
        mode,
        status: 'error',
        latency_ms: latencyMs,
        error_message: errMsg,
      });
      return res.status(502).json({ ok: false, error: errMsg });
    }

    const guardrailResult = hydrateValidatedRoutine({
      rawPlan: aiRoutineJson,
      catalogMap,
      effectiveGymId,
      memberId,
      memberProfile: memberProfileContext,
      age: memberAge,
      daysPerWeek,
      sessionMinutes,
      mode,
    });

    if (!guardrailResult.ok) {
      const latencyMs = Date.now() - startedAt;
      await logAiRoutineAttempt(supabaseUrl, supabaseServiceRoleKey, {
        gym_id: effectiveGymId,
        member_id: memberId,
        mode,
        status: 'error',
        latency_ms: latencyMs,
        error_message: guardrailResult.error,
      });
      return res.status(502).json({
        ok: false,
        error: guardrailResult.error,
      });
    }

    const hydratedRoutine = {
      ...guardrailResult.routine,
      assigned_by_role: mode === 'member_auto' ? 'ai_coach' : 'coach_draft',
      assigned_by_name: mode === 'member_auto' ? 'Coach IA' : 'Borrador IA',
      notes: guardrailResult.routine.coach_summary,
      catalog_count: catalogMap.size,
      excluded_maintenance_count: excludedCount,
    };

    if (mode === 'member_auto') {
      const saveRes = await saveMemberAutoRoutine(supabaseUrl, supabaseServiceRoleKey, {
        effectiveGymId,
        memberId,
        member,
        routine: hydratedRoutine,
      });
      if (!saveRes.ok) {
        const latencyMs = Date.now() - startedAt;
        await logAiRoutineAttempt(supabaseUrl, supabaseServiceRoleKey, {
          gym_id: effectiveGymId,
          member_id: memberId,
          mode,
          status: 'error',
          latency_ms: latencyMs,
          error_message: saveRes.error,
        });
        return res.status(502).json({
          ok: false,
          error: saveRes.error,
        });
      }
      hydratedRoutine.id = saveRes.id;
      hydratedRoutine.updated_at = saveRes.updated_at;
    }

    const latencyMs = Date.now() - startedAt;
    await logAiRoutineAttempt(supabaseUrl, supabaseServiceRoleKey, {
      gym_id: effectiveGymId,
      member_id: memberId,
      mode,
      status: 'success',
      latency_ms: latencyMs,
    });

    return res.status(200).json({
      ok: true,
      routine: hydratedRoutine,
    });
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    const errMsg = err instanceof Error ? err.message : 'Error interno generando rutina con IA.';
    await logAiRoutineAttempt(supabaseUrl, supabaseServiceRoleKey, {
      gym_id: effectiveGymId,
      member_id: memberId,
      mode,
      status: 'error',
      latency_ms: latencyMs,
      error_message: errMsg,
    });
    return res.status(500).json({
      ok: false,
      error: errMsg,
    });
  }
}

function serviceRoleKeySafe(key) {
  return String(key || '').trim();
}

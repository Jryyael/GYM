/**
 * Motor Experto Biomecánico Black Horse (puro y tipado).
 * Genera sesiones filtradas desde `public.gym_exercises` aplicando:
 * - Splits cerrados sin mezcla de grupos musculares
 * - Volumen, repeticiones, RIR, Biseries y Triseries por Nivel + Edad + Disciplina
 * - Semáforo de Lesiones (Leve / En recuperación / Aguda) + Rescate Seguro Core/Movilidad
 */

export type ExperienceLevel = 'beginner' | 'intermediate' | 'advanced';
export type DisciplineType = 'bodybuilding' | 'strength' | 'sports_endurance';
export type SubGoalType =
  | 'hypertrophy'
  | 'fat_loss'
  | 'recomposition'
  | 'max_strength'
  | 'explosive_strength'
  | 'team_sports'
  | 'endurance_cardio';
export type InjuryZone = 'none' | 'shoulder' | 'knee' | 'lower_back' | 'wrist_elbow';
export type InjurySeverity = 'none' | 'mild' | 'recovery' | 'acute';

export interface GymExerciseRow {
  id: string | number;
  name: string;
  muscle_group: string;
  equipment_type?: string | null;
  machine_name?: string | null;
  is_active?: boolean | null;
}

export interface AthleticProfileInput {
  birth_date?: string | null;
  age?: number | null;
  experience_level?: string | null;
  discipline?: string | null;
  sub_goal?: string | null;
  injury_zone?: string | null;
  injury_severity?: string | null;
  objetivo?: string | null;
  nivel?: string | null;
}

export interface ResolvedAthleticProfile {
  birthDate: string;
  age: number;
  isYouth: boolean;
  isSenior: boolean;
  experienceLevel: ExperienceLevel;
  discipline: DisciplineType;
  subGoal: SubGoalType;
  injuryZone: InjuryZone;
  injurySeverity: InjurySeverity;
  needsOnboarding: boolean;
}

export interface EngineExerciseItem {
  uid: string;
  id: string;
  ordenOriginal: number;
  ordenFinal: number;
  ejercicio: string;
  name: string;
  muscle_group: string;
  grupoMuscular: string;
  equipment_type: string;
  machine_name: string;
  patronMovimiento: string;
  series: number;
  reps: string;
  rir: string;
  descansoSeg: number;
  supersetGroup: string | null;
  supersetLabel: string | null;
  injuryBadge: string;
  injuryWarning: string;
  enMantenimiento: boolean;
  isRescuedSafeExercise?: boolean;
  machine: {
    id: string;
    nombre: string;
    zonaMuscular: string;
    grupoMuscular: string;
    zona: string;
    estado: 'activa' | 'mantenimiento';
    is_active: boolean;
    ocupacionActual: number;
  };
}

export interface GeneratedExpertDay {
  dayKey: string;
  dayLabel: string;
  focusLabel: string;
  grupos: string[];
  exercises: EngineExerciseItem[];
  medicalAlert: string;
  rescuedBySafety: boolean;
  profileSummary: string;
}

export const DISCIPLINE_OPTIONS: Array<{
  id: DisciplineType;
  label: string;
  description: string;
  subGoals: Array<{ id: SubGoalType; label: string; hint: string }>;
}> = [
  {
    id: 'bodybuilding',
    label: 'Estética / Culturismo',
    description: 'Hipertrofia muscular, definición y simetría estética.',
    subGoals: [
      { id: 'hypertrophy', label: 'Hipertrofia', hint: 'Máximo desarrollo y volumen muscular.' },
      { id: 'fat_loss', label: 'Pérdida de Grasa', hint: 'Conservar músculo con mayor gasto.' },
      { id: 'recomposition', label: 'Recomposición', hint: 'Ganar músculo y bajar grasa a la vez.' },
    ],
  },
  {
    id: 'strength',
    label: 'Fuerza y Potencia',
    description: 'Cargas altas, eficiencia neural y potencia aplicada.',
    subGoals: [
      { id: 'max_strength', label: 'Fuerza Máxima', hint: '3–6 reps pesadas y descansos largos.' },
      { id: 'explosive_strength', label: 'Fuerza Explosiva', hint: 'Velocidad de empuje y potencia.' },
    ],
  },
  {
    id: 'sports_endurance',
    label: 'Deportivo / Resistencia',
    description: 'Rendimiento atlético en cancha, pista y resistencia.',
    subGoals: [
      { id: 'team_sports', label: 'Fútbol / Básquet / Voley', hint: 'Potencia en piernas, core y agilidad.' },
      { id: 'endurance_cardio', label: 'Resistencia Cardio-Metabólica', hint: 'Capacidad aeróbica y tolerancia.' },
    ],
  },
];

export const EXPERIENCE_LEVEL_OPTIONS: Array<{
  id: ExperienceLevel;
  label: string;
  hint: string;
}> = [
  { id: 'beginner', label: 'Principiante', hint: '0–6 meses · Máquinas guiadas y técnica base' },
  { id: 'intermediate', label: 'Intermedio', hint: '6m–2 años · División por ángulos y biseries' },
  { id: 'advanced', label: 'Avanzado', hint: '+2 años · Alto volumen, biseries y triseries' },
];

export const INJURY_ZONES: Array<{ id: InjuryZone; label: string }> = [
  { id: 'none', label: 'Ninguna' },
  { id: 'shoulder', label: 'Hombro' },
  { id: 'knee', label: 'Rodilla' },
  { id: 'lower_back', label: 'Espalda Baja' },
  { id: 'wrist_elbow', label: 'Muñeca / Codo' },
];

export const INJURY_SEVERITIES: Array<{ id: InjurySeverity; label: string; emoji: string; hint: string }> = [
  { id: 'mild', label: 'Molestia leve', emoji: '🟡', hint: 'Adapta a máquinas guiadas y 12–15 reps' },
  { id: 'recovery', label: 'En recuperación', emoji: '🟠', hint: 'Bloquea alto estrés articular en esa zona' },
  { id: 'acute', label: 'Lesión aguda / Fractura / Post-op', emoji: '🔴', hint: 'Bloqueo médico total en esa zona + rescate seguro' },
];

const SAFE_CORE_MOBILITY_RESCUE: GymExerciseRow[] = [
  { id: 'SAFE-PLANK', name: 'Plancha Abdominal Isométrica', muscle_group: 'Core', equipment_type: 'Peso corporal' },
  { id: 'SAFE-DEADBUG', name: 'Dead Bug Controlado en Tapete', muscle_group: 'Core', equipment_type: 'Peso corporal' },
  { id: 'SAFE-CRUNCH', name: 'Crunch Abdominal Controlado', muscle_group: 'Core', equipment_type: 'Máquina' },
  { id: 'SAFE-THORACIC', name: 'Movilidad Torácica y Respiración Diafragmática', muscle_group: 'Movilidad', equipment_type: 'Peso corporal' },
  { id: 'SAFE-CALF', name: 'Elevación de Talones Sentado', muscle_group: 'Pierna', equipment_type: 'Máquina' },
  { id: 'SAFE-BIKE', name: 'Bicicleta Estática Ritmo Suave', muscle_group: 'Cardio', equipment_type: 'Cardio' },
];

export function normText(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function computeAgeFromBirthDate(birthDate?: string | null): number | null {
  const clean = String(birthDate || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return null;
  const [yy, mm, dd] = clean.split('-').map(Number);
  if (!yy || !mm || !dd) return null;
  try {
    const mxToday = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Mexico_City',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    const [cy, cm, cd] = mxToday.split('-').map(Number);
    let age = cy - yy;
    if (cm < mm || (cm === mm && cd < dd)) age -= 1;
    if (age < 10 || age > 95) return null;
    return age;
  } catch {
    return null;
  }
}

export function getInjuryZoneLabel(zone: InjuryZone): string {
  return INJURY_ZONES.find((z) => z.id === zone)?.label || 'Ninguna';
}

export function getDisciplineLabel(discipline: DisciplineType, subGoal?: SubGoalType): string {
  const d = DISCIPLINE_OPTIONS.find((item) => item.id === discipline);
  if (!d) return 'Estética / Culturismo';
  if (!subGoal) return d.label;
  const sg = d.subGoals.find((s) => s.id === subGoal);
  return sg ? `${d.label} · ${sg.label}` : d.label;
}

export function resolveSafeAthleticProfile(input: AthleticProfileInput = {}): ResolvedAthleticProfile {
  const rawBirth = String(input?.birth_date || '').trim().slice(0, 10);
  const ageFromBirth = computeAgeFromBirthDate(rawBirth);
  const explicitAge = Number(input?.age);
  const age =
    ageFromBirth !== null
      ? ageFromBirth
      : Number.isFinite(explicitAge) && explicitAge >= 12 && explicitAge <= 95
      ? Math.round(explicitAge)
      : 25; // Safe default adulto 18-34

  const rawExp = normText(input?.experience_level || input?.nivel);
  let experienceLevel: ExperienceLevel = 'intermediate';
  if (rawExp === 'beginner' || rawExp.includes('princip')) experienceLevel = 'beginner';
  else if (rawExp === 'advanced' || rawExp.includes('avanz')) experienceLevel = 'advanced';

  const rawDisc = normText(input?.discipline);
  const rawGoal = normText(input?.sub_goal || input?.objetivo);
  let discipline: DisciplineType = 'bodybuilding';
  if (
    rawDisc === 'strength' ||
    rawDisc.includes('fuerza') ||
    rawDisc.includes('potencia') ||
    (!rawDisc && (rawGoal.includes('fuerza') || rawGoal === 'max_strength'))
  ) {
    discipline = 'strength';
  } else if (
    rawDisc === 'sports_endurance' ||
    rawDisc.includes('deport') ||
    rawDisc.includes('resist') ||
    rawGoal.includes('deport') ||
    rawGoal.includes('resist') ||
    rawGoal.includes('cardio')
  ) {
    discipline = 'sports_endurance';
  }

  let subGoal: SubGoalType =
    discipline === 'strength'
      ? 'max_strength'
      : discipline === 'sports_endurance'
      ? 'team_sports'
      : 'hypertrophy';

  if (rawGoal === 'fat_loss' || rawGoal.includes('grasa') || rawGoal.includes('defin')) {
    subGoal = 'fat_loss';
  } else if (rawGoal === 'recomposition' || rawGoal.includes('recomp')) {
    subGoal = 'recomposition';
  } else if (rawGoal === 'explosive_strength' || rawGoal.includes('explos')) {
    subGoal = 'explosive_strength';
  } else if (rawGoal === 'max_strength' || rawGoal.includes('maxima')) {
    subGoal = 'max_strength';
  } else if (rawGoal === 'team_sports' || rawGoal.includes('futbol') || rawGoal.includes('basquet') || rawGoal.includes('voley')) {
    subGoal = 'team_sports';
  } else if (rawGoal === 'endurance_cardio' || rawGoal.includes('resist') || rawGoal.includes('cardio')) {
    subGoal = 'endurance_cardio';
  } else if (rawGoal === 'hypertrophy' || rawGoal.includes('hipertrof') || rawGoal.includes('masa')) {
    subGoal = 'hypertrophy';
  }

  const rawZone = normText(input?.injury_zone);
  let injuryZone: InjuryZone = 'none';
  if (rawZone === 'shoulder' || rawZone.includes('hombro')) injuryZone = 'shoulder';
  else if (rawZone === 'knee' || rawZone.includes('rodilla')) injuryZone = 'knee';
  else if (rawZone === 'lower_back' || rawZone.includes('espalda baja') || rawZone.includes('lumbar')) {
    injuryZone = 'lower_back';
  } else if (rawZone === 'wrist_elbow' || rawZone.includes('muneca') || rawZone.includes('codo')) {
    injuryZone = 'wrist_elbow';
  }

  const rawSev = normText(input?.injury_severity);
  let injurySeverity: InjurySeverity = 'none';
  if (injuryZone !== 'none') {
    if (rawSev === 'mild' || rawSev.includes('leve')) injurySeverity = 'mild';
    else if (rawSev === 'recovery' || rawSev.includes('recup')) injurySeverity = 'recovery';
    else if (rawSev === 'acute' || rawSev.includes('aguda') || rawSev.includes('fract') || rawSev.includes('post')) {
      injurySeverity = 'acute';
    } else {
      injurySeverity = 'mild';
    }
  }

  const needsOnboarding =
    !rawBirth &&
    !input?.discipline &&
    !input?.sub_goal &&
    !input?.experience_level &&
    (!input?.injury_zone || input.injury_zone === 'none');

  return {
    birthDate: rawBirth,
    age,
    isYouth: age >= 15 && age <= 17,
    isSenior: age >= 50,
    experienceLevel,
    discipline,
    subGoal,
    injuryZone,
    injurySeverity,
    needsOnboarding,
  };
}

export function normalizeEngineEquipmentLabel(rawEquip?: string | null, exerciseName?: string | null): string {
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

function isFreeWeightHeavy(ex: GymExerciseRow): boolean {
  const hay = normText(`${ex.equipment_type || ''} ${ex.machine_name || ''} ${ex.name || ''}`);
  if (/maquina|polea|cable|smith|guiada|cardio|peso corporal/.test(hay)) return false;
  return /peso libre|barra|mancuerna|sentadilla libre|peso muerto|press banca|press militar/.test(hay);
}

export function classifyBiomechanicalTier(exName: string, equipmentType?: string | null): number {
  const n = normText(exName);
  const eq = normText(equipmentType);
  // Nivel 1: Compuestos pesados multiarticulares
  if (
    /sentadilla|peso muerto|press (banca|plano|inclinado|militar|hombro)|prensa|hack|hip thrust|dominada|remo con barra|fondos|zancada/.test(
      n
    ) &&
    !/peck|cruce|extension|curl|elevacion|patada/.test(n)
  ) {
    return 1;
  }
  // Nivel 3: Aislamiento / finalización
  if (
    /curl|extension|elevacion|lateral|frontal|pajaro|face pull|patada|abductor|aductor|pantorrilla|gemelo|peck|apertura|cristo|crossover|crunch|plancha|copa|frances/.test(
      n
    )
  ) {
    return 3;
  }
  if (eq.includes('maquina') || eq.includes('polea')) return 2;
  return 2;
}

export function resolvePatternKey(exName: string, muscleGroup: string): string {
  const n = normText(exName);
  if (/sentadilla|hack|prensa/.test(n)) return 'squat_press_leg';
  if (/extension de cuadricep|extension de pierna/.test(n)) return 'knee_extension';
  if (/curl femoral|femoral sentado|femoral acostado/.test(n)) return 'leg_curl';
  if (/peso muerto|rumano/.test(n)) return 'hip_hinge';
  if (/hip thrust|puente/.test(n)) return 'glute_thrust';
  if (/abductor/.test(n)) return 'hip_abduction';
  if (/press (banca|plano).*barra|press plano/.test(n)) return 'chest_flat_press';
  if (/press inclinado/.test(n)) return 'chest_incline_press';
  if (/peck|apertura|cristo|crossover/.test(n)) return 'chest_fly';
  if (/jalon|dominada/.test(n)) return 'vertical_pull';
  if (/remo/.test(n)) return 'horizontal_row';
  if (/press militar|press.*hombro|arnold/.test(n)) return 'vertical_press';
  if (/elevacion lateral/.test(n)) return 'lateral_raise';
  if (/pajaro|face pull|posterior/.test(n)) return 'rear_delt';
  if (/curl.*martillo/.test(n)) return 'biceps_hammer';
  if (/scott|predicador/.test(n)) return 'biceps_preacher';
  if (/curl/.test(n)) return 'biceps_curl';
  if (/frances|rompecraneos/.test(n)) return 'triceps_overhead_bar';
  if (/polea|cuerda/.test(n)) return 'triceps_pushdown';
  if (/fondo/.test(n)) return 'triceps_dip';
  return `${normText(muscleGroup)}_${n}`;
}

export function exerciseMatchesStrictGroups(ex: GymExerciseRow, allowedGroups: string[]): boolean {
  if (!ex || !Array.isArray(allowedGroups) || allowedGroups.length === 0) return true;
  const gNorm = normText(ex.muscle_group);
  const nNorm = normText(ex.name);

  // Detectar si el ejercicio es claramente de tren inferior o superior
  const isLowerExercise =
    /pierna|cuadricep|femoral|isquio|gluteo|pantorrilla|gemelo/.test(gNorm) ||
    /sentadilla|prensa|hack|hip thrust|femoral|cuadricep|pantorrilla|abductor|peso muerto/.test(nNorm);
  const isUpperExercise = /pecho|espalda|hombro|deltoide|bicep|tricep|brazo/.test(gNorm);

  return allowedGroups.some((rawTarget) => {
    const tNorm = normText(rawTarget);
    if (!tNorm) return false;

    if (tNorm === 'pecho') {
      if (isLowerExercise || /espalda|gluteo|hombro|bicep/.test(gNorm)) return false;
      return gNorm === 'pecho' || (/pecho|general/.test(gNorm) && /pecho|press banca|inclinado|peck|apertura|crossover/.test(nNorm));
    }
    if (tNorm === 'espalda') {
      if (isLowerExercise || /pecho|gluteo|hombro|tricep/.test(gNorm)) return false;
      return gNorm === 'espalda' || (/espalda|general/.test(gNorm) && /jalon|remo|dominada|dorsal|pullover/.test(nNorm));
    }
    if (tNorm === 'hombro' || tNorm === 'hombros' || tNorm === 'deltoide') {
      if (isLowerExercise || /espalda|pecho|gluteo/.test(gNorm)) return false;
      if (gNorm && !/hombro|deltoide/.test(gNorm)) return false;
      return /hombro|deltoide/.test(gNorm) || /militar|arnold|lateral|frontal|pajaro|face pull/.test(nNorm);
    }
    if (tNorm === 'brazos' || tNorm === 'brazo') {
      if (isLowerExercise || /espalda|pecho|gluteo/.test(gNorm)) return false;
      if (gNorm && !/brazo|bicep|tricep/.test(gNorm)) return false;
      return /brazo|bicep|tricep/.test(gNorm) || /curl|scott|predicador|martillo|fondo|copa|frances|tricep/.test(nNorm);
    }
    if (tNorm === 'biceps' || tNorm === 'bicep') {
      if (isLowerExercise || /espalda|pecho|tricep|gluteo/.test(gNorm)) return false;
      return /bicep/.test(gNorm) || (/brazo/.test(gNorm) && /curl|scott|predicador|martillo/.test(nNorm));
    }
    if (tNorm === 'triceps' || tNorm === 'tricep') {
      if (isLowerExercise || /espalda|pecho|bicep|gluteo/.test(gNorm)) return false;
      return /tricep/.test(gNorm) || (/brazo/.test(gNorm) && /fondo|cuerda|copa|frances|extension|polea/.test(nNorm));
    }
    if (tNorm === 'cuadriceps' || tNorm === 'cuadricep') {
      if (isUpperExercise) return false;
      return /cuadricep/.test(gNorm) || (/pierna/.test(gNorm) && /sentadilla|hack|prensa|extension|bulgara/.test(nNorm));
    }
    if (tNorm === 'femoral' || tNorm === 'isquios' || tNorm === 'isquiotibiales') {
      if (isUpperExercise) return false;
      return /femoral|isquio/.test(gNorm) || (/pierna/.test(gNorm) && /femoral|peso muerto/.test(nNorm));
    }
    if (tNorm === 'gluteos' || tNorm === 'gluteo') {
      if (isUpperExercise) return false;
      return /gluteo/.test(gNorm) || /hip thrust|patada|abductor|gluteo|puente/.test(nNorm);
    }
    if (tNorm === 'pierna' || tNorm === 'pierna completa') {
      if (isUpperExercise) return false;
      return /pierna|cuadricep|femoral|gluteo|pantorrilla|gemelo/.test(gNorm);
    }
    if (tNorm === 'core' || tNorm === 'abdomen') {
      return /core|abdom/.test(gNorm) || /plancha|crunch|abdom|dead bug|elevacion de piernas/.test(nNorm);
    }
    if (tNorm === 'movilidad') {
      return /movilidad/.test(gNorm) || /movilidad|estiramiento/.test(nNorm);
    }
    if (tNorm === 'cardio') {
      return gNorm === 'cardio' || /cardio|bici|caminadora|eliptica|escaladora/.test(nNorm);
    }
    return gNorm === tNorm || nNorm.includes(tNorm);
  });
}

export function evaluateInjuryImpactForExercise(
  ex: GymExerciseRow | { name?: string; ejercicio?: string; muscle_group?: string; grupoMuscular?: string; equipment_type?: string },
  zone: InjuryZone,
  severity: InjurySeverity
): {
  action: 'allow' | 'adapt_guided' | 'block';
  reason: string;
} {
  if (!zone || zone === 'none' || !severity || severity === 'none') {
    return { action: 'allow', reason: '' };
  }
  const name = normText((ex as any).name || (ex as any).ejercicio);
  const muscle = normText((ex as any).muscle_group || (ex as any).grupoMuscular);
  const equip = normText((ex as any).equipment_type);

  const hitsShoulder =
    /hombro|deltoide|pecho|espalda/.test(muscle) ||
    /press (militar|arnold|banca|inclinado|pecho)|elevacion (lateral|frontal)|fondo|jalon|dominada|apertura|crossover/.test(
      name
    );
  const hitsKnee =
    /pierna|cuadricep|femoral|gluteo/.test(muscle) ||
    /sentadilla|prensa|hack|extension de (pierna|cuadricep)|zancada|desplante|bulgara|salto/.test(name);
  const hitsLowerBack =
    /peso muerto|sentadilla libre|remo con barra|buenos dias|hiperextension|prensa pesada/.test(name) ||
    (/espalda|pierna/.test(muscle) && /barra|libre/.test(`${name} ${equip}`));
  const hitsWristElbow =
    /bicep|tricep|brazo|pecho|espalda/.test(muscle) ||
    /curl|frances|copa|fondo|press|extension|remo|jalon/.test(name);

  const touchesZone =
    (zone === 'shoulder' && hitsShoulder) ||
    (zone === 'knee' && hitsKnee) ||
    (zone === 'lower_back' && hitsLowerBack) ||
    (zone === 'wrist_elbow' && hitsWristElbow);

  if (!touchesZone) {
    return { action: 'allow', reason: '' };
  }

  // Excepción segura para bicicleta suave o pantorrilla sentada en recuperación si no hay carga axial
  const isLowStressException =
    /bicicleta|caminadora|eliptica|plancha|dead bug|movilidad|pantorrilla|talones|abductor|aductor/.test(
      name
    );

  if (severity === 'acute') {
    if (zone === 'lower_back' && /plancha|movilidad/.test(name)) {
      return { action: 'allow', reason: '' };
    }
    return {
      action: 'block',
      reason: `Bloqueado por lesión aguda en ${getInjuryZoneLabel(zone)}`,
    };
  }

  if (severity === 'recovery') {
    const isHighStress =
      /barra|pesado|sentadilla|peso muerto|prensa|hack|militar|banca|fondo|frances|zancada/.test(name) ||
      !isLowStressException;
    if (isHighStress) {
      return {
        action: 'block',
        reason: `Evitado en etapa de recuperación de ${getInjuryZoneLabel(zone)}`,
      };
    }
    return {
      action: 'adapt_guided',
      reason: `Trabajo controlado en recuperación (${getInjuryZoneLabel(zone)})`,
    };
  }

  // severity === 'mild' (🟡 Molestia leve)
  if (isFreeWeightHeavy(ex as GymExerciseRow)) {
    return {
      action: 'adapt_guided',
      reason: `🟡 Adaptado a máquina guiada / 12–15 reps por molestia en ${getInjuryZoneLabel(zone)}`,
    };
  }
  return {
    action: 'adapt_guided',
    reason: `🟡 Molestia leve en ${getInjuryZoneLabel(zone)} · Subido a 12–15 reps controladas`,
  };
}

function getSplitGroupsByDayAndSex(dayKey: string, sexo: string): { label: string; grupos: string[] } {
  const isMujer = sexo === 'mujer';
  const maleMap: Record<string, { label: string; grupos: string[] }> = {
    lunes: { label: 'Pecho y Tríceps', grupos: ['Pecho', 'Tríceps'] },
    martes: { label: 'Espalda y Bíceps', grupos: ['Espalda', 'Bíceps'] },
    miercoles: { label: 'Pierna Completa', grupos: ['Cuádriceps', 'Femoral', 'Glúteos'] },
    jueves: { label: 'Pecho y Espalda', grupos: ['Pecho', 'Espalda'] },
    viernes: { label: 'Hombro y Brazos', grupos: ['Hombro', 'Bíceps', 'Tríceps'] },
    sabado: { label: 'Glúteo, Femoral y Cardio', grupos: ['Glúteos', 'Femoral', 'Cardio'] },
  };
  const femaleMap: Record<string, { label: string; grupos: string[] }> = {
    lunes: { label: 'Glúteo y Femoral', grupos: ['Glúteos', 'Femoral'] },
    martes: { label: 'Espalda y Hombro', grupos: ['Espalda', 'Hombro'] },
    miercoles: { label: 'Cuádriceps y Glúteo', grupos: ['Cuádriceps', 'Glúteos'] },
    jueves: { label: 'Pecho y Brazos', grupos: ['Pecho', 'Bíceps', 'Tríceps'] },
    viernes: { label: 'Pierna Completa', grupos: ['Cuádriceps', 'Femoral', 'Glúteos'] },
    sabado: { label: 'Torso Ligero y Cardio', grupos: ['Espalda', 'Hombro', 'Cardio'] },
  };
  return (isMujer ? femaleMap : maleMap)[dayKey] || maleMap.lunes;
}

const WEEKDAY_DISPLAY: Record<string, string> = {
  lunes: 'Lunes',
  martes: 'Martes',
  miercoles: 'Miércoles',
  jueves: 'Jueves',
  viernes: 'Viernes',
  sabado: 'Sábado',
  domingo: 'Domingo',
};

export function generateExpertWorkoutDay({
  dayKey,
  sexo = 'hombre',
  gymExercises = [],
  athleticProfile,
  customSplitLabel,
  customGroups,
}: {
  dayKey: string;
  sexo?: string;
  gymExercises: GymExerciseRow[];
  athleticProfile: ResolvedAthleticProfile;
  customSplitLabel?: string;
  customGroups?: string[];
}): GeneratedExpertDay {
  const baseSplit = getSplitGroupsByDayAndSex(dayKey, sexo);
  const focusLabel = customSplitLabel || baseSplit.label;
  const allowedGroups =
    Array.isArray(customGroups) && customGroups.length > 0 ? customGroups : baseSplit.grupos;

  const activeExercises = (Array.isArray(gymExercises) ? gymExercises : []).filter(
    (item) => item && item.is_active !== false && String(item.name || '').trim() !== ''
  );

  // 1. Filtrado estricto de split cerrado sin cruce muscular
  const splitPool = activeExercises.filter((ex) => exerciseMatchesStrictGroups(ex, allowedGroups));

  // 2. Reglas de volumen, reps, RIR, descanso y Biseries/Triseries según Edad + Nivel + Disciplina
  const { experienceLevel, age, isYouth, isSenior, discipline, subGoal, injuryZone, injurySeverity } =
    athleticProfile;

  const effectiveBeginnerOrSenior = experienceLevel === 'beginner' || isSenior;
  let desiredCount = 7;
  let baseReps = '8–12 reps';
  let baseSeries = 4;
  let baseRir = 'RIR 1–2';
  let baseRest = 90;
  let supersetMode: 'none' | 'biseries' | 'triseries' = 'none';

  if (effectiveBeginnerOrSenior) {
    desiredCount = 5;
    baseReps = '10–15 reps';
    baseSeries = 3;
    baseRir = 'RIR 2–3';
    baseRest = 75;
    supersetMode = 'none';
  } else if (isYouth) {
    desiredCount = 6;
    baseReps = '10–15 reps';
    baseSeries = 3;
    baseRir = 'RIR 2';
    baseRest = 75;
    supersetMode = 'none';
  } else if (experienceLevel === 'intermediate') {
    desiredCount = 7;
    if (discipline === 'strength' && subGoal === 'max_strength') {
      baseReps = '4–6 reps';
      baseSeries = 4;
      baseRir = 'RIR 1–2';
      baseRest = 150;
      supersetMode = 'none';
    } else if (discipline === 'strength' && subGoal === 'explosive_strength') {
      baseReps = '6–8 reps';
      baseSeries = 4;
      baseRir = 'RIR 2';
      baseRest = 120;
      supersetMode = 'none';
    } else if (discipline === 'sports_endurance') {
      baseReps = subGoal === 'endurance_cardio' ? '15–20 reps' : '10–12 reps';
      baseSeries = 3;
      baseRir = 'RIR 2';
      baseRest = 60;
      supersetMode = subGoal === 'endurance_cardio' ? 'biseries' : 'none';
    } else {
      // Estética / Culturismo Intermedio -> Biseries habilitadas al final
      baseReps = subGoal === 'fat_loss' ? '12–15 reps' : '8–12 reps';
      baseSeries = 4;
      baseRir = 'RIR 1–2';
      baseRest = subGoal === 'fat_loss' ? 60 : 90;
      supersetMode = 'biseries';
    }
  } else {
    // Avanzado (+2 años, 18–49)
    desiredCount = 8;
    if (discipline === 'strength' && subGoal === 'max_strength') {
      // PROHIBIDAS Biseries/Triseries en Fuerza Máxima -> 3–6 reps y 2–3 min de descanso
      baseReps = '3–6 reps';
      baseSeries = 5;
      baseRir = 'RIR 1';
      baseRest = 150;
      supersetMode = 'none';
    } else if (discipline === 'strength' && subGoal === 'explosive_strength') {
      baseReps = '5–8 reps';
      baseSeries = 4;
      baseRir = 'RIR 2';
      baseRest = 120;
      supersetMode = 'none';
    } else if (discipline === 'sports_endurance') {
      baseReps = '12–16 reps';
      baseSeries = 4;
      baseRir = 'RIR 1–2';
      baseRest = 60;
      supersetMode = 'triseries';
    } else {
      // Avanzado Culturismo -> Biseries y Triseries habilitadas
      baseReps = subGoal === 'fat_loss' ? '12–15 reps' : '8–12 reps';
      baseSeries = 4;
      baseRir = 'RIR 1–2';
      baseRest = subGoal === 'fat_loss' ? 60 : 75;
      supersetMode = 'triseries';
    }
  }

  // 3. Evaluación del Semáforo de Lesiones sobre cada candidato
  const safePool: Array<{
    row: GymExerciseRow;
    injuryBadge: string;
    adaptedGuided: boolean;
    tier: number;
  }> = [];

  for (const row of splitPool) {
    const check = evaluateInjuryImpactForExercise(row, injuryZone, injurySeverity);
    if (check.action === 'block') continue;

    let finalRow = row;
    let adaptedGuided = false;
    let badge = check.reason;

    // En molestia leve o principiante/+50, priorizar máquina guiada/polea
    if (check.action === 'adapt_guided' && isFreeWeightHeavy(row)) {
      const guidedAlternative = splitPool.find(
        (alt) =>
          alt.id !== row.id &&
          !isFreeWeightHeavy(alt) &&
          normText(alt.muscle_group) === normText(row.muscle_group)
      );
      if (guidedAlternative) {
        finalRow = guidedAlternative;
        adaptedGuided = true;
      }
    }

    const baseTier = classifyBiomechanicalTier(finalRow.name, finalRow.equipment_type);
    // Para Principiante / +50 o molestia leve, priorizar máquinas guiadas antes que barras libres
    const guidedPreferenceBonus =
      (effectiveBeginnerOrSenior || check.action === 'adapt_guided') && isFreeWeightHeavy(finalRow)
        ? 2.5
        : 0;

    safePool.push({
      row: finalRow,
      injuryBadge: badge,
      adaptedGuided,
      tier: baseTier + guidedPreferenceBonus,
    });
  }

  // 4. Ordenar biomecánicamente y deduplicar por ID / nombre / patrón
  const sortedSafe = [...safePool].sort((a, b) => a.tier - b.tier);
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  const seenPatterns = new Set<string>();
  const chosen: typeof sortedSafe = [];

  for (const item of sortedSafe) {
    if (chosen.length >= desiredCount) break;
    const idKey = String(item.row.id);
    const nKey = normText(item.row.name);
    const pKey = resolvePatternKey(item.row.name, item.row.muscle_group);
    if (seenIds.has(idKey) || seenNames.has(nKey) || seenPatterns.has(pKey)) continue;
    seenIds.add(idKey);
    seenNames.add(nKey);
    seenPatterns.add(pKey);
    chosen.push(item);
  }

  // Si aún faltan ejercicios para el volumen objetivo y quedaron candidatos no duplicados por ID/nombre (distinto ángulo)
  if (chosen.length < desiredCount) {
    for (const item of sortedSafe) {
      if (chosen.length >= desiredCount) break;
      const idKey = String(item.row.id);
      const nKey = normText(item.row.name);
      if (seenIds.has(idKey) || seenNames.has(nKey)) continue;
      seenIds.add(idKey);
      seenNames.add(nKey);
      chosen.push(item);
    }
  }

  // 5. Rescate Automático Seguro si quedaron < 3 ejercicios por lesión aguda / recuperación
  let rescuedBySafety = false;
  if (chosen.length < 3) {
    rescuedBySafety = true;
    const rescueCandidatesFromCloud = activeExercises.filter((ex) => {
      if (seenIds.has(String(ex.id)) || seenNames.has(normText(ex.name))) return false;
      const check = evaluateInjuryImpactForExercise(ex, injuryZone, injurySeverity);
      if (check.action === 'block') return false;
      return (
        /core|abdom|movilidad|cardio/.test(normText(ex.muscle_group)) ||
        /plancha|crunch|bicicleta|eliptica|movilidad/.test(normText(ex.name))
      );
    });

    const rescueCombined = [...rescueCandidatesFromCloud, ...SAFE_CORE_MOBILITY_RESCUE];
    for (const rItem of rescueCombined) {
      if (chosen.length >= 4) break;
      const idKey = String(rItem.id);
      const nKey = normText(rItem.name);
      if (seenIds.has(idKey) || seenNames.has(nKey)) continue;
      const check = evaluateInjuryImpactForExercise(rItem, injuryZone, injurySeverity);
      if (check.action === 'block') continue;
      seenIds.add(idKey);
      seenNames.add(nKey);
      chosen.push({
        row: rItem,
        injuryBadge: `🛡️ Bloque seguro (${getInjuryZoneLabel(injuryZone)} protegida)`,
        adaptedGuided: true,
        tier: 3,
      });
    }
  }

  // 6. Construir lista final y asignar Biseries / Triseries según reglas estrictas
  const totalLen = chosen.length;
  const exercises: EngineExerciseItem[] = chosen.map((item, idx) => {
    const isCardio = normText(item.row.muscle_group) === 'cardio' || normText(item.row.equipment_type) === 'cardio';
    const isMild = injurySeverity === 'mild' && Boolean(item.injuryBadge);
    const effectiveReps = isCardio
      ? '15–20 min'
      : isMild
      ? '12–15 reps'
      : baseReps;
    const effectiveRir = isMild ? 'RIR 2–3' : baseRir;
    const equipLabel = normalizeEngineEquipmentLabel(item.row.equipment_type, item.row.name);

    let supersetGroup: string | null = null;
    let supersetLabel: string | null = null;

    if (!isCardio && supersetMode === 'biseries' && totalLen >= 6) {
      if (idx === totalLen - 2) {
        supersetGroup = 'BISERIE 1';
        supersetLabel = 'BISERIE 1A';
      } else if (idx === totalLen - 1) {
        supersetGroup = 'BISERIE 1';
        supersetLabel = 'BISERIE 1B';
      }
    } else if (!isCardio && supersetMode === 'triseries' && totalLen >= 7) {
      if (idx === totalLen - 3) {
        supersetGroup = 'TRISERIE';
        supersetLabel = 'TRISERIE 1A';
      } else if (idx === totalLen - 2) {
        supersetGroup = 'TRISERIE';
        supersetLabel = 'TRISERIE 1B';
      } else if (idx === totalLen - 1) {
        supersetGroup = 'TRISERIE';
        supersetLabel = 'TRISERIE 1C';
      }
    } else if (!isCardio && supersetMode === 'triseries' && totalLen >= 5) {
      if (idx === totalLen - 2) {
        supersetGroup = 'BISERIE 1';
        supersetLabel = 'BISERIE 1A';
      } else if (idx === totalLen - 1) {
        supersetGroup = 'BISERIE 1';
        supersetLabel = 'BISERIE 1B';
      }
    }

    const eqName = String(item.row.machine_name || '').trim();
    return {
      uid: `ENG-${dayKey}-${item.row.id}-${idx + 1}`,
      id: String(item.row.id),
      ordenOriginal: idx + 1,
      ordenFinal: idx + 1,
      ejercicio: item.row.name,
      name: item.row.name,
      muscle_group: item.row.muscle_group || allowedGroups[0] || 'General',
      grupoMuscular: item.row.muscle_group || allowedGroups[0] || 'General',
      equipment_type: equipLabel,
      machine_name: eqName,
      patronMovimiento: equipLabel,
      series: isCardio ? 1 : baseSeries,
      reps: effectiveReps,
      rir: isCardio ? '' : effectiveRir,
      descansoSeg: isCardio ? 0 : baseRest,
      supersetGroup,
      supersetLabel,
      injuryBadge: item.injuryBadge,
      injuryWarning: '',
      enMantenimiento: item.row.is_active === false,
      isRescuedSafeExercise: rescuedBySafety && item.injuryBadge.includes('Bloque seguro'),
      machine: {
        id: String(item.row.id),
        nombre: item.row.name,
        zonaMuscular: item.row.muscle_group || allowedGroups[0] || 'General',
        grupoMuscular: item.row.muscle_group || allowedGroups[0] || 'General',
        zona: equipLabel,
        estado: item.row.is_active === false ? 'mantenimiento' : 'activa',
        is_active: item.row.is_active !== false,
        ocupacionActual: 25,
      },
    };
  });

  let medicalAlert = '';
  if (injuryZone !== 'none' && injurySeverity === 'acute') {
    medicalAlert = `🔴 Lesión aguda reportada en ${getInjuryZoneLabel(
      injuryZone
    )}: ejercicios que comprometen esa articulación bloqueados automáticamente.${
      rescuedBySafety ? ' Se activó bloque seguro de Core / Movilidad.' : ''
    }`;
  } else if (injuryZone !== 'none' && injurySeverity === 'recovery') {
    medicalAlert = `🟠 En recuperación (${getInjuryZoneLabel(
      injuryZone
    )}): ejercicios de alto estrés articular restringidos.`;
  } else if (injuryZone !== 'none' && injurySeverity === 'mild') {
    medicalAlert = `🟡 Molestia leve en ${getInjuryZoneLabel(
      injuryZone
    )}: carga ajustada a máquinas guiadas (12–15 reps).`;
  }

  const levelBadge = isYouth
    ? `Juvenil (${age}a)`
    : isSenior
    ? `+50 años (${age}a)`
    : experienceLevel === 'beginner'
    ? 'Principiante'
    : experienceLevel === 'advanced'
    ? 'Avanzado'
    : 'Intermedio';

  return {
    dayKey,
    dayLabel: WEEKDAY_DISPLAY[dayKey] || dayKey,
    focusLabel,
    grupos: allowedGroups,
    exercises,
    medicalAlert,
    rescuedBySafety,
    profileSummary: `${getDisciplineLabel(discipline, subGoal)} · ${levelBadge}`,
  };
}

/**
 * Mantiene intacta la rutina manual asignada por el Coach, pero añade advertencia
 * visual si el socio reportó una lesión activa en `public.members`.
 */
export function annotateManualRoutineWithInjuryWarning(
  exercises: any[] = [],
  athleticProfile: ResolvedAthleticProfile
) {
  const { injuryZone, injurySeverity } = athleticProfile;
  if (!Array.isArray(exercises)) return [];
  if (injuryZone === 'none' || injurySeverity === 'none') return exercises;

  return exercises.map((ex) => {
    const check = evaluateInjuryImpactForExercise(
      {
        name: ex?.machine?.nombre || ex?.ejercicio || ex?.name || '',
        muscle_group: ex?.muscle_group || ex?.grupoMuscular || ex?.machine?.zonaMuscular || '',
        equipment_type: ex?.equipment_type || ex?.machine?.zona || '',
      },
      injuryZone,
      injurySeverity
    );
    if (check.action === 'allow') return ex;
    const prefix = injurySeverity === 'acute' ? '🔴' : injurySeverity === 'recovery' ? '🟠' : '🟡';
    return {
      ...ex,
      injuryWarning: `${prefix} Precaución por lesión en ${getInjuryZoneLabel(injuryZone)} · Consulta con tu Coach`,
    };
  });
}

export function normalizeMuscleGroupKey(raw: unknown): string {
  const n = String(raw ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
  if (!n) return '';
  if (/^bicep/.test(n) || /\bbiceps?\b/.test(n)) return 'biceps';
  if (/^tricep/.test(n) || /\btriceps?\b/.test(n)) return 'triceps';
  if (/pecho|pectoral/.test(n)) return 'pecho';
  if (/espalda|dorsal|trapecio/.test(n)) return 'espalda';
  if (/hombro|deltoide/.test(n)) return 'hombro';
  if (/cuadricep/.test(n)) return 'cuadriceps';
  if (/femoral|isquio/.test(n)) return 'femoral';
  if (/gluteo/.test(n)) return 'gluteos';
  if (/pantorrilla|gemelo/.test(n)) return 'pantorrilla';
  if (/pierna/.test(n)) return 'pierna';
  if (/core|abdom|abs/.test(n)) return 'core';
  if (/cardio/.test(n)) return 'cardio';
  return n;
}

/**
 * Devuelve TODAS las variantes activas de `public.gym_exercises` que coinciden EXACTAMENTE
 * con el `muscle_group` normalizado del ejercicio actual (sin cruzar Espalda con Bíceps/Tríceps),
 * priorizando variedad entre Mancuernas, Máquina, Barra, Peso Corporal, Smith y Polea.
 * En molestia leve (`mild`) mantiene todas las opciones seguras ajustando a `12–15 reps`.
 */
export function getEquivalentSwapVariantsInEngine({
  currentExercise,
  currentSessionExercises = [],
  allowedGroups = [],
  gymExercises = [],
  athleticProfile,
}: {
  currentExercise: any;
  currentSessionExercises?: any[];
  allowedGroups?: string[];
  gymExercises?: GymExerciseRow[];
  athleticProfile?: ResolvedAthleticProfile;
}): EngineExerciseItem[] {
  if (!currentExercise) return [];
  const currentName = normText(currentExercise?.machine?.nombre || currentExercise?.ejercicio || currentExercise?.name);
  const rawMuscle = String(
    currentExercise?.muscle_group ||
      currentExercise?.grupoMuscular ||
      currentExercise?.machine?.zonaMuscular ||
      allowedGroups[0] ||
      ''
  ).trim();
  const targetKey = normalizeMuscleGroupKey(rawMuscle);

  const usedNames = new Set(
    (Array.isArray(currentSessionExercises) ? currentSessionExercises : [])
      .map((item) => normText(item?.machine?.nombre || item?.ejercicio || item?.name))
      .filter(Boolean)
  );
  if (currentName) usedNames.add(currentName);

  const activePool = (Array.isArray(gymExercises) ? gymExercises : []).filter(
    (item) => item && item.is_active !== false && String(item.name || '').trim() !== ''
  );

  // Coincidencia estricta por muscle_group normalizado (NFD sin acentos, minúsculas)
  const exactMuscleMatches = activePool.filter((item) => {
    const itemKey = normalizeMuscleGroupKey(item.muscle_group);
    if (targetKey && itemKey) {
      return itemKey === targetKey;
    }
    return normText(item.muscle_group) === normText(rawMuscle);
  });

  const seenCandidateNames = new Set<string>();
  const safeList: GymExerciseRow[] = [];
  for (const item of exactMuscleMatches) {
    const nKey = normText(item.name);
    if (!nKey || usedNames.has(nKey) || seenCandidateNames.has(nKey)) continue;
    if (athleticProfile && athleticProfile.injuryZone !== 'none') {
      const check = evaluateInjuryImpactForExercise(
        item,
        athleticProfile.injuryZone,
        athleticProfile.injurySeverity
      );
      if (check.action === 'block') continue;
    }
    seenCandidateNames.add(nKey);
    safeList.push(item);
  }

  // Diversificar equipos: Mancuernas, Máquina, Barra, Peso Corporal, Smith, Polea
  const equipOrder = ['mancuernas', 'maquina', 'barra', 'peso corporal', 'smith', 'polea'];
  const getEquipBucket = (eq: unknown, name: string) => {
    const t = normText(`${eq || ''} ${name}`);
    for (let i = 0; i < equipOrder.length; i++) {
      if (t.includes(equipOrder[i])) return equipOrder[i];
    }
    return t || 'otro';
  };

  const diversified: GymExerciseRow[] = [];
  const remaining: GymExerciseRow[] = [];
  const usedBuckets = new Set<string>();
  for (const cand of safeList) {
    const b = getEquipBucket(cand.equipment_type, cand.name);
    if (!usedBuckets.has(b)) {
      usedBuckets.add(b);
      diversified.push(cand);
    } else {
      remaining.push(cand);
    }
  }
  const ordered = [...diversified, ...remaining];
  const isMildInjury = Boolean(athleticProfile && athleticProfile.injurySeverity === 'mild');

  return ordered.map((safeCandidate) => {
    const equipLabel = normalizeEngineEquipmentLabel(safeCandidate.equipment_type, safeCandidate.name);
    return {
      ...currentExercise,
      uid: `SWAP-${Date.now().toString(36)}-${safeCandidate.id}`,
      id: String(safeCandidate.id),
      ejercicio: safeCandidate.name,
      name: safeCandidate.name,
      muscle_group: safeCandidate.muscle_group || rawMuscle || 'General',
      grupoMuscular: safeCandidate.muscle_group || rawMuscle || 'General',
      equipment_type: equipLabel,
      machine_name: String(safeCandidate.machine_name || ''),
      patronMovimiento: equipLabel,
      ...(isMildInjury
        ? {
            reps: '12–15 reps',
            injuryBadge: `🟡 12–15 reps (molestia leve en ${getInjuryZoneLabel(
              athleticProfile!.injuryZone
            )})`,
          }
        : {}),
      machine: {
        ...(currentExercise.machine || {}),
        id: String(safeCandidate.id),
        nombre: safeCandidate.name,
        zonaMuscular: safeCandidate.muscle_group || rawMuscle || 'General',
        grupoMuscular: safeCandidate.muscle_group || rawMuscle || 'General',
        zona: equipLabel,
        estado: 'activa',
        is_active: true,
      },
    };
  });
}

/**
 * Busca un reemplazo equivalente en `public.gym_exercises` respetando el semáforo de lesiones.
 */
export function findEquivalentExerciseInEngine({
  currentExercise,
  currentSessionExercises = [],
  allowedGroups = [],
  gymExercises = [],
  athleticProfile,
}: {
  currentExercise: any;
  currentSessionExercises?: any[];
  allowedGroups?: string[];
  gymExercises?: GymExerciseRow[];
  athleticProfile?: ResolvedAthleticProfile;
}): EngineExerciseItem | null {
  const variants = getEquivalentSwapVariantsInEngine({
    currentExercise,
    currentSessionExercises,
    allowedGroups,
    gymExercises,
    athleticProfile,
  });
  return variants[0] || null;
}

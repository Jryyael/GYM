/**
 * Motor Experto Biomecánico Black Horse (puro y tipado).
 * Genera sesiones filtradas desde `public.gym_exercises` aplicando:
 * - Splits cerrados sin mezcla de grupos musculares
 * - Volumen, repeticiones, RIR, Biseries y Triseries por Nivel + Edad + Disciplina
 * - Semáforo de Lesiones (Leve / En recuperación / Aguda) + Rescate Seguro Core/Movilidad
 */

import { matchMaintenanceMachine } from './exerciseCatalog.js';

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
export type RoutineTargetGender = 'unisex' | 'mujer' | 'hombre';
export type RoutineGoalKey = 'general' | 'hypertrophy' | 'fat_loss' | 'strength' | 'endurance';

export const ROUTINE_TARGET_GENDER_OPTIONS: Array<{ value: RoutineTargetGender; label: string }> = [
  { value: 'unisex', label: 'Unisex (Todos)' },
  { value: 'mujer', label: 'Mujer' },
  { value: 'hombre', label: 'Hombre' },
];

export const ROUTINE_GOAL_OPTIONS: Array<{ value: RoutineGoalKey; label: string }> = [
  { value: 'general', label: 'General (Todos)' },
  { value: 'hypertrophy', label: 'Ganar masa / Hipertrofia' },
  { value: 'fat_loss', label: 'Pérdida de grasa' },
  { value: 'strength', label: 'Fuerza' },
  { value: 'endurance', label: 'Resistencia / Acondicionamiento' },
];

function stripAccentsLower(raw?: unknown): string {
  return String(raw ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function normalizeRoutineTargetGender(raw?: unknown): RoutineTargetGender {
  const n = stripAccentsLower(raw);
  if (!n || n === 'unisex' || n === 'general' || n === 'todos' || n === 'todas' || n === 'ambos' || n === 'mixto' || n === 'mixta') {
    return 'unisex';
  }
  if (/^(mujer|mujeres|female|femenin[oa]|dama|damas|f)$/.test(n) || /\bmujer(es)?\b|\bfemenin[oa]\b/.test(n)) {
    return 'mujer';
  }
  if (/^(hombre|hombres|male|masculin[oa]|caballero|caballeros|m)$/.test(n) || /\bhombre(s)?\b|\bmasculin[oa]\b/.test(n)) {
    return 'hombre';
  }
  return 'unisex';
}

export function normalizeRoutineGoalKey(raw?: unknown): RoutineGoalKey {
  const n = stripAccentsLower(raw);
  if (!n || n === 'general' || n === 'todos' || n === 'todas') return 'general';
  if (n === 'fat_loss' || n === 'recomposition' || n.includes('grasa') || n.includes('defin') || n.includes('recomp')) {
    return 'fat_loss';
  }
  if (
    n === 'strength' ||
    n === 'max_strength' ||
    n === 'explosive_strength' ||
    n.includes('fuerza') ||
    n.includes('explos')
  ) {
    return 'strength';
  }
  if (
    n === 'endurance' ||
    n === 'endurance_cardio' ||
    n === 'team_sports' ||
    n.includes('resist') ||
    n.includes('acondicion') ||
    n.includes('cardio') ||
    n.includes('deport')
  ) {
    return 'endurance';
  }
  if (
    n === 'hypertrophy' ||
    n === 'bodybuilding' ||
    n.includes('hipertrof') ||
    n.includes('masa') ||
    n.includes('muscul')
  ) {
    return 'hypertrophy';
  }
  return 'general';
}

export function getRoutineTargetGenderLabel(raw?: unknown): string {
  const key = normalizeRoutineTargetGender(raw);
  return ROUTINE_TARGET_GENDER_OPTIONS.find((o) => o.value === key)?.label || 'Unisex (Todos)';
}

export function getRoutineGoalLabel(raw?: unknown): string {
  const key = normalizeRoutineGoalKey(raw);
  return ROUTINE_GOAL_OPTIONS.find((o) => o.value === key)?.label || 'General (Todos)';
}

export function routineGoalToMemberGoal(raw?: unknown): string {
  const key = normalizeRoutineGoalKey(raw);
  if (key === 'fat_loss') return 'Pérdida de grasa';
  if (key === 'strength') return 'Fuerza';
  if (key === 'endurance') return 'Resistencia / Acondicionamiento';
  return 'Ganar masa / Hipertrofia';
}

export function filterGeneralTemplatesByGender(
  templates: Record<string, any>[] = [],
  gender: unknown = 'hombre'
): Record<string, any>[] {
  const normMemberGender = normalizeRoutineTargetGender(gender);
  const list = Array.isArray(templates) ? templates : [];
  return list.filter((tpl) => {
    if (!tpl || tpl.is_general !== true) return false;
    const days = Array.isArray(tpl.days)
      ? tpl.days
      : Array.isArray(tpl.days_config)
      ? tpl.days_config
      : [];
    if (!days.some((d: any) => Array.isArray(d?.exercises) && d.exercises.length > 0)) {
      return false;
    }
    const tplGender = normalizeRoutineTargetGender(
      tpl.target_gender ?? tpl.targetGender ?? tpl.gender ?? tpl.sexo
    );
    return tplGender === 'unisex' || tplGender === normMemberGender;
  });
}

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
  if (/aductor|aduccion/.test(n)) return 'hip_adduction';
  if (/abductor|abduccion/.test(n)) return 'hip_abduction';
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
  machines = [],
  athleticProfile,
  customSplitLabel,
  customGroups,
}: {
  dayKey: string;
  sexo?: string;
  gymExercises: GymExerciseRow[];
  machines?: any[];
  athleticProfile: ResolvedAthleticProfile;
  customSplitLabel?: string;
  customGroups?: string[];
}): GeneratedExpertDay {
  const baseSplit = getSplitGroupsByDayAndSex(dayKey, sexo);
  const focusLabel = customSplitLabel || baseSplit.label;
  const allowedGroups =
    Array.isArray(customGroups) && customGroups.length > 0 ? customGroups : baseSplit.grupos;

  const activeExercises = (Array.isArray(gymExercises) ? gymExercises : []).filter(
    (item) =>
      item &&
      item.is_active !== false &&
      String(item.name || '').trim() !== '' &&
      !matchMaintenanceMachine(item, machines).matched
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
  if (/brazo/.test(n)) return 'brazo';
  if (/pecho|pectoral/.test(n)) return 'pecho';
  if (/espalda|dorsal|trapecio/.test(n)) return 'espalda';
  if (/hombro|deltoide/.test(n)) return 'hombro';
  if (/cuadricep/.test(n)) return 'cuadriceps';
  if (/femoral|isquio/.test(n)) return 'femoral';
  if (/gluteo/.test(n)) return 'gluteos';
  if (/pantorrilla|gemelo|soleo|costurera/.test(n)) return 'pantorrilla';
  if (/pierna/.test(n)) return 'pierna';
  if (/core|abdom|abs/.test(n)) return 'abdomen';
  if (/cardio/.test(n)) return 'cardio';
  return n;
}

/**
 * Resuelve grupos musculares específicos de `public.gym_exercises` a partir de categorías macro
 * ("Brazo", "Pierna") y del nombre del ejercicio actual para evitar mezclar músculos.
 */
export function resolveSpecificMuscleGroups(macroGroup: unknown, exerciseName: unknown = ''): string[] {
  const macroKey = normalizeMuscleGroupKey(macroGroup);
  const exNorm = normText(exerciseName);

  if (macroKey === 'brazo') {
    if (/\b(curl|martillo|martillos|predicador|concentrado|scott|bicep|biceps)\b/.test(exNorm)) {
      return ['biceps'];
    }
    if (
      /\b(extension|copa|frances|rompe\s*craneo|patada|fondos|pushdown|polea\s*alta|tricep|triceps)\b/.test(
        exNorm
      )
    ) {
      return ['triceps'];
    }
    return ['biceps', 'triceps'];
  }

  if (macroKey === 'pierna') {
    if (/\b(pantorrilla|gemelo|gemelos|costurera|soleo|talon|talones)\b/.test(exNorm)) {
      return ['pantorrilla'];
    }
    if (/\b(gluteo|gluteos|hip\s*thrust|puente|pelvis|abduc|patada\s*(?:de\s*)?gluteo)\b/.test(exNorm)) {
      return ['gluteos'];
    }
    if (/\b(femoral|isquio|peso\s*muerto|curl\s*(?:acostado|sentado|femoral|de\s*pierna)|leg\s*curl)\b/.test(exNorm)) {
      return ['femoral'];
    }
    if (/\b(cuadricep|sentadilla|prensa|extension|hack|sissy|zancada|bulgar|desplante|leg\s*press)\b/.test(exNorm)) {
      return ['cuadriceps'];
    }
    return ['cuadriceps', 'femoral', 'gluteos', 'pantorrilla'];
  }

  if (macroKey && macroKey !== 'entrenamiento' && macroKey !== 'general') {
    return [macroKey];
  }

  // Fallback si el bloque no trae muscle_group útil: deducir por nombre del ejercicio
  if (/\b(curl|martillo|predicador|bicep)\b/.test(exNorm)) return ['biceps'];
  if (/\b(copa|frances|patada|fondos|tricep)\b/.test(exNorm)) return ['triceps'];
  if (/\b(pantorrilla|gemelo|costurera|soleo)\b/.test(exNorm)) return ['pantorrilla'];
  if (/\b(gluteo|hip\s*thrust|puente|abduc)\b/.test(exNorm)) return ['gluteos'];
  if (/\b(femoral|isquio|peso\s*muerto|leg\s*curl)\b/.test(exNorm)) return ['femoral'];
  if (/\b(cuadricep|sentadilla|prensa|hack|sissy|desplante|bulgar|zancada)\b/.test(exNorm)) {
    return ['cuadriceps'];
  }
  if (/\b(press\s*(?:de\s*)?pecho|banca|peck|apertura|cruce|cristo|pectoral)\b/.test(exNorm)) {
    return ['pecho'];
  }
  if (/\b(jalon|dominada|remo|pullover|dorsal|espalda)\b/.test(exNorm)) return ['espalda'];
  if (/\b(hombro|militar|elevacion|lateral|pajaro|face\s*pull|deltoide)\b/.test(exNorm)) {
    return ['hombro'];
  }
  if (/\b(crunch|abdom|plancha|elevacion\s*de\s*piernas|oblicuo|rueda)\b/.test(exNorm)) {
    return ['abdomen'];
  }
  return [];
}

export function parseExerciseBiserieParts(rawName: unknown, rawReps?: unknown): {
  isBiserie: boolean;
  isTriserie: boolean;
  partA: string;
  partB: string;
  repsA: string;
  repsB: string;
  parts: Array<{ name: string; reps: string }>;
} {
  const cleanName = String(rawName || '').trim();
  const cleanReps = String(rawReps || '').trim();
  const hasVs = /\s+VS\s+/i.test(cleanName);
  const cleanBody = cleanName.replace(/^(?:triserie|biserie)\s*:\s*/i, '').trim();
  const rawNameParts = hasVs
    ? cleanBody
        .split(/\s+VS\s+/i)
        .map((s) => s.trim())
        .filter(Boolean)
    : [cleanBody || cleanName].filter(Boolean);
  const repParts = cleanReps
    ? cleanReps
        .split(/\s+VS\s+/i)
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  if (!hasVs || rawNameParts.length <= 1) {
    const singleReps = repParts[0] || cleanReps || '12';
    const singleName = rawNameParts[0] || cleanName;
    return {
      isBiserie: false,
      isTriserie: false,
      partA: singleName,
      partB: '',
      repsA: singleReps,
      repsB: '',
      parts: singleName ? [{ name: singleName, reps: singleReps }] : [],
    };
  }

  const parts = rawNameParts.map((part, idx) => ({
    name: part,
    reps: repParts[idx] || repParts[0] || cleanReps || '12',
  }));
  return {
    isBiserie: parts.length === 2,
    isTriserie: parts.length >= 3 || /^triserie\s*:/i.test(cleanName),
    partA: parts[0]?.name || '',
    partB: parts[1]?.name || '',
    repsA: parts[0]?.reps || '12',
    repsB: parts[1]?.reps || parts[0]?.reps || '12',
    parts,
  };
}

const MOVEMENT_PATTERN_RULES: Array<{ pattern: string; rx: RegExp }> = [
  { pattern: 'desplante_bulgaro', rx: /\b(desplante|desplantes|bulgaro|bulgaros|zancada|zancadas|lunge)\b/ },
  { pattern: 'sentadilla', rx: /\b(sentadilla|sentadillas|hack|sissy|squat)\b/ },
  { pattern: 'prensa', rx: /\b(prensa|leg\s*press)\b/ },
  { pattern: 'extension', rx: /\bextension(?:es)?\s*(?:de\s*)?(?:cuadricep|pierna)/ },
  { pattern: 'femoral', rx: /\b(femoral|isquio|leg\s*curl)\b/ },
  { pattern: 'peso_muerto_pelvis', rx: /\b(peso\s*muerto|pelvis|hip\s*thrust|puente)\b/ },
  { pattern: 'press_inclinado', rx: /\bpress\s*(?:banco\s*)?inclinado\b/ },
  { pattern: 'press_horizontal', rx: /\bpress\s*(?:banco\s*)?(?:horizontal|plano|declinado|hammer|empuje|pecho)\b/ },
  { pattern: 'jalon', rx: /\b(jalon|jalones|dominada|dominadas|pulldown)\b/ },
  { pattern: 'remo', rx: /\bremo\b(?!\s*al\s*menton)/ },
  { pattern: 'curl', rx: /\b(curl|predicador|martillo|martillos)\b/ },
  { pattern: 'triceps', rx: /\b(tricep|triceps|copa|frances|extension\s*(?:de\s*)?(?:cuerda|polea|tricep)|patada\s*tricep|fondos)\b/ },
];

export function getMovementPatternKey(name: unknown): string {
  const n = normText(name);
  if (!n) return '';
  for (const rule of MOVEMENT_PATTERN_RULES) {
    if (rule.rx.test(n)) return rule.pattern;
  }
  return '';
}

export function splitExerciseSupersetParts(rawName: unknown, rawReps?: unknown): Array<{
  name: string;
  reps: string;
}> {
  const cleanName = String(rawName || '').trim();
  const cleanReps = String(rawReps || '').trim();
  const cleanBody = cleanName.replace(/^(?:triserie|biserie)\s*:\s*/i, '').trim();
  const nameParts = cleanBody
    .split(/\s+VS\s+/i)
    .map((s) => s.trim())
    .filter(Boolean);
  const repParts = cleanReps
    ? cleanReps.split(/\s+VS\s+/i).map((s) => s.trim())
    : [];
  if (nameParts.length === 0) return [{ name: cleanName, reps: cleanReps }];
  return nameParts.map((part, idx) => ({
    name: part,
    reps: repParts[idx] || repParts[0] || cleanReps || '12',
  }));
}

export function extractDayWeekdayKeys(dayText: unknown, fallbackIdx = 0): string[] {
  const n = normText(dayText);
  const keys: string[] = [];
  const weekdayMap: Array<[RegExp, string]> = [
    [/\blunes\b/, 'lunes'],
    [/\bmartes\b/, 'martes'],
    [/\bmiercoles\b/, 'miercoles'],
    [/\bjueves\b/, 'jueves'],
    [/\bviernes\b/, 'viernes'],
    [/\bsabado\b/, 'sabado'],
    [/\bdomingo\b/, 'domingo'],
  ];
  for (const [rx, key] of weekdayMap) {
    if (rx.test(n) && !keys.includes(key)) keys.push(key);
  }
  const diaMatches = Array.from(n.matchAll(/\bdia\s*([1-7])\b/g));
  const indexToDay = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo'];
  for (const m of diaMatches) {
    const dk = indexToDay[Number(m[1]) - 1];
    if (dk && !keys.includes(dk)) keys.push(dk);
  }
  if (keys.length === 0) {
    keys.push(indexToDay[fallbackIdx % 6] || 'lunes');
  }
  return keys;
}

export function selectOsvaldoMasterTemplate({
  routines = [],
  gender = 'hombre',
  experienceLevel = 'intermediate',
  subGoal = 'hypertrophy',
  objetivo = '',
  daysPerWeek,
}: {
  routines?: Record<string, any>[];
  gender?: string;
  experienceLevel?: ExperienceLevel;
  subGoal?: SubGoalType;
  objetivo?: string;
  daysPerWeek?: number;
}): Record<string, any> | null {
  const generals = (Array.isArray(routines) ? routines : []).filter(
    (r) =>
      r &&
      Boolean(r.is_general) &&
      Array.isArray(r.days_config || r.days) &&
      (r.days_config || r.days).length > 0
  );
  if (generals.length === 0) return null;

  const memberGender: 'mujer' | 'hombre' = /mujer|fem|^\s*f\s*$/i.test(String(gender || ''))
    ? 'mujer'
    : 'hombre';
  const memberGoal = normalizeRoutineGoalKey(subGoal || objetivo || 'hypertrophy');
  const wantRecomp = memberGoal === 'fat_loss' || subGoal === 'recomposition';

  const scored = generals.map((rt, idx) => {
    const tplGender = normalizeRoutineTargetGender(
      rt.target_gender ?? rt.targetGender ?? rt.gender ?? rt.sexo
    );
    const tplGoal = normalizeRoutineGoalKey(rt.goal ?? rt.objetivo);
    const meta = normText(`${rt.title || ''} ${rt.methodology || ''} ${rt.goal || ''}`);
    const dpw = Number(rt.days_per_week || (rt.days_config || rt.days || []).length || 4);

    // Cascada estricta por sexo y objetivo (sin bonos hardcodeados de marca o coach)
    let score = 0;
    if (tplGender === memberGender && memberGoal !== 'general' && tplGoal === memberGoal) {
      score = 4000;
    } else if (tplGender === memberGender) {
      score = 3000;
      if (tplGoal === 'general') score += 20;
    } else if (tplGender === 'unisex' && memberGoal !== 'general' && tplGoal === memberGoal) {
      score = 2000;
    } else if (tplGender === 'unisex') {
      score = 1000;
      // Solo cuando target_gender está en default 'unisex', usar pista en el título como desempate
      const titleNorm = normText(rt.title || '');
      const hasMujerHint = /\bmujer(es)?\b|\bgluteo(s)?\b|\bfemenin[oa]\b/.test(titleNorm);
      const hasHombreHint = /\bhombre(s)?\b|\bmasculin[oa]\b/.test(titleNorm);
      if (memberGender === 'mujer') {
        if (hasMujerHint && !hasHombreHint) score += 60;
        else if (hasHombreHint && !hasMujerHint) score -= 60;
      } else {
        if (hasHombreHint && !hasMujerHint) score += 60;
        else if (hasMujerHint && !hasHombreHint) score -= 60;
      }
    } else {
      // Último recurso: otra plantilla general válida aunque tenga otro género
      score = 0;
    }

    // Nivel metodológico como desempate dentro del mismo nivel de cascada
    const isAdvTpl = /\bavanzado\b|\bcompetidor\b/.test(meta);
    const isIntTpl = /\bintermedio\b/.test(meta);
    if (experienceLevel === 'beginner') {
      if (dpw === 3 || dpw === 4) score += 25;
      else if (dpw >= 6) score -= 35;
      if (/\bplan 3 dias\b/.test(meta) && (!isMujerOrRecomp(memberGender, wantRecomp))) score += 10;
      if (isAdvTpl && dpw >= 6) score -= 25;
    } else if (experienceLevel === 'advanced') {
      if (isAdvTpl) score += 25;
      else if (isIntTpl) score += 8;
    } else {
      if (isIntTpl && !isAdvTpl) score += 20;
      else if (isIntTpl) score += 12;
      if (/\bcompetidor\b/.test(meta)) score -= 12;
    }

    // Días por semana preferidos
    if (daysPerWeek && Number.isFinite(daysPerWeek)) {
      score -= Math.abs(dpw - daysPerWeek) * 4;
    }

    return { rt, score, idx };
  });

  scored.sort((a, b) => (b.score !== a.score ? b.score - a.score : a.idx - b.idx));
  return scored[0]?.rt || null;
}

function isMujerOrRecomp(memberGender: string, wantRecomp: boolean) {
  return memberGender === 'mujer' && wantRecomp;
}

export function adaptTemplateDaysForLevel({
  template,
  athleticProfile,
  machines = [],
  referenceDate = new Date(),
}: {
  template: Record<string, any>;
  athleticProfile: ResolvedAthleticProfile;
  machines?: any[];
  referenceDate?: Date;
}) {
  const rawDays = Array.isArray(template?.days_config)
    ? template.days_config
    : Array.isArray(template?.days)
    ? template.days
    : [];
  const level = athleticProfile?.experienceLevel || 'intermediate';
  const tplNotes = String(template?.notes || '').trim();
  const hasWeeklyRotation = /semana\s*1/i.test(tplNotes) && /semana\s*2/i.test(tplNotes);
  const weekIdx =
    Math.floor((referenceDate.getTime() - Date.UTC(2025, 0, 6)) / (7 * 86400000));
  const rotationWeek = Math.abs(weekIdx) % 2 === 0 ? 1 : 2;

  let workingDays = rawDays.map((d: any, dIdx: number) => ({ ...d, _origIdx: dIdx }));

  if (level === 'beginner' && workingDays.length > 4) {
    workingDays = workingDays.slice(0, 4);
  }

  // Rotación Semana 1 / Semana 2 (ej. Mujer Avanzado: repetir Cuádriceps en Sem 1 vs Glúteo en Sem 2)
  if (hasWeeklyRotation && level !== 'beginner' && workingDays.length >= 3) {
    const quadDay = workingDays.find((d: any) => /cuadricep/i.test(String(d.day || d.label || '')));
    const gluteDay = workingDays.find((d: any) => /gluteo|femoral/i.test(String(d.day || d.label || '')));
    if (rotationWeek === 1 && quadDay) {
      workingDays = [
        ...workingDays,
        {
          ...quadDay,
          day: `Viernes (Sem. 1) · Repetir Cuádriceps`,
          label: `Viernes (Sem. 1) · Repetir Cuádriceps`,
          _forcedWeekdays: ['viernes'],
        },
      ];
    } else if (rotationWeek === 2 && gluteDay) {
      workingDays = [
        ...workingDays,
        {
          ...gluteDay,
          day: `Viernes (Sem. 2) · Repetir Glúteo y Femoral`,
          label: `Viernes (Sem. 2) · Repetir Glúteo y Femoral`,
          _forcedWeekdays: ['viernes'],
        },
      ];
    }
  }

  const normalizedMachines = Array.isArray(machines) ? machines : [];

  return workingDays.map((day: any, dIdx: number) => {
    const rawDayLabel = String(day?.label || day?.day || `Día ${dIdx + 1}`).trim();
    const matchedWeekdays: string[] = Array.isArray(day._forcedWeekdays)
      ? day._forcedWeekdays
      : extractDayWeekdayKeys(rawDayLabel, dIdx);
    const dayKey = `dia-${dIdx + 1}`;
    const hasDotSeparator = rawDayLabel.includes('·');
    const cleanDayTitle = hasDotSeparator
      ? rawDayLabel.split('·')[0].trim()
      : rawDayLabel;
    const focusAfterDot = hasDotSeparator
      ? rawDayLabel.split('·').slice(1).join('·').trim()
      : String(day?.focus || template?.title || 'Entrenamiento').trim();

    const adaptedList: any[] = [];
    const usedDayUids = new Set<string>();
    const ensureUniqueDayUid = (candidateUid: string, fallbackIdx: number) => {
      let uid = String(candidateUid || '').trim() || `OSV-${dayKey}-${fallbackIdx + 1}`;
      if (usedDayUids.has(uid)) {
        uid = `${uid}-${fallbackIdx}`;
        let bump = 1;
        while (usedDayUids.has(uid)) {
          uid = `${candidateUid || `OSV-${dayKey}`}-${fallbackIdx}-${bump++}`;
        }
      }
      usedDayUids.add(uid);
      return uid;
    };
    const sourceExercises = Array.isArray(day?.exercises) ? day.exercises : [];

    sourceExercises.forEach((ex: any, exIdx: number) => {
      const rawName = String(ex?.name || ex?.nombre || ex?.ejercicio || `Ejercicio ${exIdx + 1}`).trim();
      const rawMuscle = String(ex?.muscle_group || ex?.category || ex?.grupoMuscular || focusAfterDot || 'Entrenamiento').trim();
      const rawReps = String(ex?.reps || '12').trim();
      const rawSets = String(ex?.sets ?? ex?.series ?? '4').trim();
      const rawNote = String(ex?.notes || ex?.notas || '').trim();

      const maintCheck = matchMaintenanceMachine(
        {
          id: ex?.machineId || ex?.machine_id || ex?.machine?.id,
          machineId: ex?.machineId || ex?.machine_id,
          name: rawName,
          machine_name: ex?.machine_name || '',
          equipment_type: ex?.equipment_type || '',
        },
        normalizedMachines
      );
      const matchedMachine =
        maintCheck.machine ||
        normalizedMachines.find((mc) => mc.id && mc.id === (ex?.machineId || ex?.machine_id)) ||
        normalizedMachines.find(
          (mc) => mc.nombre && normText(mc.nombre) === normText(rawName)
        ) ||
        null;
      const enMantenimiento = Boolean(
        maintCheck.matched ||
          (matchedMachine
            ? matchedMachine.is_active === false ||
                (matchedMachine.estado && matchedMachine.estado !== 'activa') ||
                Number(matchedMachine.unidadesDisponibles) === 0
            : ex?.enMantenimiento || ex?.machine?.is_active === false)
      );

      if (level === 'beginner') {
        // Principiante: desagrupar VS en ejercicios individuales, sin dropsets al fallo, 3x12-15 · 90s
        const parts = splitExerciseSupersetParts(rawName, rawReps);
        parts.forEach((part, pIdx) => {
          const cleanPartName = part.name
            .replace(/\(\s*(?:dropset|drop set|al fallo).*?\)/gi, '')
            .replace(/\+\s*(?:dropset|drop set)\b.*/gi, '')
            .trim();
          if (!cleanPartName) return;
          const isWarmupEx = /calentamiento|aproximaci/i.test(cleanPartName) || /calentamiento/i.test(rawNote);
          const cleanNote = rawNote
            .replace(/\b(?:dropset|drop set|al fallo|rir\s*0[-–]1)\b/gi, 'control técnico')
            .trim();
          adaptedList.push({
            uid: ensureUniqueDayUid(`${ex?.uid || `OSV-${dayKey}-${exIdx + 1}`}-p${pIdx + 1}`, adaptedList.length),
            ejercicio: cleanPartName,
            name: cleanPartName,
            muscle_group: rawMuscle,
            category: rawMuscle,
            equipment_type: normalizeEngineEquipmentLabel(ex?.equipment_type || matchedMachine?.zona, cleanPartName),
            machine_name: ex?.machine_name || '',
            series: isWarmupEx ? '2' : '3',
            sets: isWarmupEx ? '2' : '3',
            reps: isWarmupEx ? '15' : '12-15',
            descansoSeg: 90,
            rest_seconds: 90,
            notas: cleanNote || 'Enfoque en técnica controlada (1 ejercicio a la vez).',
            methodBadge: isWarmupEx ? 'ACTIVACIÓN' : 'TÉCNICA BASE',
            enMantenimiento,
            machine: {
              ...(matchedMachine || {}),
              id: ex?.machineId || ex?.machine_id || `CAL-${dayKey}-${exIdx + 1}-${pIdx + 1}`,
              nombre: cleanPartName,
              zonaMuscular: rawMuscle,
            },
          });
        });
        return;
      }

      // Intermedio y Avanzado: conservar exactamente sets, reps y notes originales de Osvaldo
      const parsedVs = parseExerciseBiserieParts(rawName, rawReps);
      const isTriserie = parsedVs.isTriserie;
      const isBiserie = parsedVs.isBiserie;
      const cleanSingleReps = parsedVs.isBiserie || parsedVs.isTriserie ? rawReps : parsedVs.repsA || rawReps;
      const isHeavyBase = /base\s*pesad[oa]|m[aá]ximo\s*peso/i.test(`${rawName} ${rawNote}`);
      const isWarmupEx = /calentamiento|aproximaci/i.test(`${rawName} ${rawNote}`);

      let methodBadge = '';
      if (isWarmupEx) methodBadge = 'ACTIVACIÓN';
      else if (isTriserie) methodBadge = 'TRISERIE VS';
      else if (isBiserie) methodBadge = 'BISERIE VS';
      else if (isHeavyBase) methodBadge = 'BASE PESADO';
      else if (level === 'advanced' && /dropset|drop set/i.test(`${rawName} ${rawNote}`)) {
        methodBadge = 'DROPSET';
      }

      const noteRestMatch = rawNote.match(/descanso\s*(\d+)/i);
      const restSecs =
        Number(ex?.rest_seconds ?? ex?.descansoSeg ?? (noteRestMatch ? Number(noteRestMatch[1]) : 0)) ||
        (isHeavyBase ? 120 : 90);

      adaptedList.push({
        uid: ensureUniqueDayUid(ex?.uid || `OSV-${dayKey}-${exIdx + 1}`, exIdx),
        ejercicio: rawName,
        name: rawName,
        muscle_group: rawMuscle,
        category: rawMuscle,
        equipment_type: normalizeEngineEquipmentLabel(ex?.equipment_type || matchedMachine?.zona, rawName),
        machine_name: ex?.machine_name || '',
        series: rawSets,
        sets: rawSets,
        reps: cleanSingleReps,
        descansoSeg: restSecs,
        rest_seconds: restSecs,
        notas: rawNote,
        methodBadge,
        supersetGroup: isTriserie ? 'TRISERIE' : isBiserie ? 'BISERIE' : null,
        enMantenimiento,
        machine: {
          ...(matchedMachine || {}),
          id: ex?.machineId || ex?.machine_id || `OSV-${dayKey}-${exIdx + 1}`,
          nombre: rawName,
          zonaMuscular: rawMuscle,
        },
      });
    });

    const annotated = annotateManualRoutineWithInjuryWarning(adaptedList, athleticProfile);
    const cardioNote =
      level === 'advanced' && /cardio\s*:/i.test(tplNotes)
        ? tplNotes.match(/cardio[^.]*\./i)?.[0] || ''
        : '';

    return {
      dayKey,
      matchedWeekdays,
      dayLabel: cleanDayTitle,
      focusLabel: focusAfterDot,
      grupos: [focusAfterDot],
      fromMemberRoutines: true,
      rotationLabel: hasWeeklyRotation && level !== 'beginner' ? `Semana ${rotationWeek}` : '',
      cardioPostNote: cardioNote,
      templateNotes: tplNotes,
      profileSummary: `${template?.title || 'Plantilla Osvaldo'} · ${
        level === 'beginner' ? 'Principiante' : level === 'advanced' ? 'Avanzado' : 'Intermedio'
      }`,
      medicalAlert:
        athleticProfile.injuryZone !== 'none' && annotated.some((e: any) => e.injuryWarning)
          ? `⚠ Precaución activa por lesión en ${getInjuryZoneLabel(
              athleticProfile.injuryZone
            )} en algunos ejercicios.`
          : '',
      exercises: annotated,
    };
  });
}

/**
 * Devuelve variantes activas de `public.gym_exercises` filtrando por grupo muscular específico
 * (resolviendo "Brazo" -> Bíceps/Tríceps y "Pierna" -> Cuádriceps/Femoral/Glúteos/Pantorrilla),
 * prohibiendo repetir ejercicios ya presentes en ese día o descartados localmente (`rejectedIds`),
 * y limitando a máximo 4 opciones reales compatibles con el equipo del gym.
 */
export function getEquivalentSwapVariantsInEngine({
  currentExercise,
  currentSessionExercises = [],
  allowedGroups = [],
  gymExercises = [],
  athleticProfile,
  machines = [],
  rejectedIds = [],
  targetPartName = '',
  limit = 4,
}: {
  currentExercise: any;
  currentSessionExercises?: any[];
  allowedGroups?: string[];
  gymExercises?: GymExerciseRow[];
  athleticProfile?: ResolvedAthleticProfile;
  machines?: any[];
  rejectedIds?: string[];
  targetPartName?: string;
  limit?: number;
}): EngineExerciseItem[] {
  if (!currentExercise) return [];
  const currentRawName = String(
    targetPartName ||
      currentExercise?.machine?.nombre ||
      currentExercise?.ejercicio ||
      currentExercise?.name ||
      ''
  ).trim();
  const currentParts = splitExerciseSupersetParts(currentRawName).map((p) => p.name);
  const rawMuscle = String(
    currentExercise?.muscle_group ||
      currentExercise?.category ||
      currentExercise?.grupoMuscular ||
      currentExercise?.machine?.zonaMuscular ||
      allowedGroups[0] ||
      ''
  ).trim();

  let targetGroups = resolveSpecificMuscleGroups(rawMuscle, currentParts[0] || currentRawName);
  if (targetGroups.length === 0 && Array.isArray(allowedGroups) && allowedGroups.length > 0) {
    targetGroups = Array.from(
      new Set(
        allowedGroups.flatMap((g) => resolveSpecificMuscleGroups(g, currentParts[0] || currentRawName))
      )
    );
  }
  const targetGroupSet = new Set(targetGroups);

  // Recolectar TODOS los nombres y patrones de movimiento presentes en TODO ese día (incluyendo ambos lados de cada ' VS ')
  const usedNames = new Set<string>();
  const usedPatterns = new Set<string>();
  for (const item of Array.isArray(currentSessionExercises) ? currentSessionExercises : []) {
    const itemName = String(item?.machine?.nombre || item?.ejercicio || item?.name || '').trim();
    if (!itemName) continue;
    usedNames.add(normText(itemName));
    for (const part of splitExerciseSupersetParts(itemName)) {
      const pn = normText(part.name);
      if (pn) usedNames.add(pn);
      const pat = getMovementPatternKey(part.name);
      if (pat) usedPatterns.add(pat);
    }
  }
  const fullBlockName = String(
    currentExercise?.machine?.nombre || currentExercise?.ejercicio || currentExercise?.name || ''
  ).trim();
  for (const pName of splitExerciseSupersetParts(fullBlockName).map((p) => p.name)) {
    const pn = normText(pName);
    if (pn) usedNames.add(pn);
    const pat = getMovementPatternKey(pName);
    if (pat) usedPatterns.add(pat);
  }
  for (const pName of currentParts) {
    const pn = normText(pName);
    if (pn) usedNames.add(pn);
    const pat = getMovementPatternKey(pName);
    if (pat) usedPatterns.add(pat);
  }

  const rejectedSet = new Set(
    (Array.isArray(rejectedIds) ? rejectedIds : [])
      .map((val) => String(val ?? '').trim().toLowerCase())
      .filter(Boolean)
  );

  const activePool = (Array.isArray(gymExercises) ? gymExercises : []).filter(
    (item) => item && item.is_active !== false && String(item.name || '').trim() !== ''
  );

  // Filtrar compatibilidad con máquinas del gym (si existe máquina por ID, nombre o alias dual y está inactiva, excluir)
  const maintenanceMachineNames = new Set(
    (Array.isArray(machines) ? machines : [])
      .filter((mc) => mc && (mc.is_active === false || (mc.estado && mc.estado !== 'activa') || Number(mc.unidadesDisponibles) === 0))
      .map((mc) => normText(mc.nombre || mc.name))
      .filter(Boolean)
  );

  const nonMachineSwapFallbacks: GymExerciseRow[] = [];
  const rawSwapContextNorm = normText(`${rawMuscle} ${currentRawName}`);
  if (/(aductor|aduccion)/.test(rawSwapContextNorm)) {
    nonMachineSwapFallbacks.push(
      {
        id: 'ALT-ADDUCT-POLEA',
        name: 'Aducción de cadera en polea baja',
        muscle_group: 'Aductores',
        equipment_type: 'Polea',
        machine_name: 'Polea Baja + Tobillera',
        is_active: true,
      },
      {
        id: 'ALT-ADDUCT-BANDA',
        name: 'Aducción de cadera con banda elástica',
        muscle_group: 'Aductores',
        equipment_type: 'Peso Corporal',
        machine_name: 'Banda elástica',
        is_active: true,
      },
      {
        id: 'ALT-ADDUCT-SUMO',
        name: 'Sentadilla sumo con mancuerna',
        muscle_group: 'Aductores',
        equipment_type: 'Mancuernas',
        machine_name: 'Mancuerna',
        is_active: true,
      }
    );
  }
  if (/(abductor|abduccion)/.test(rawSwapContextNorm)) {
    nonMachineSwapFallbacks.push(
      {
        id: 'ALT-ABDUCT-POLEA',
        name: 'Abducción lateral en polea baja',
        muscle_group: 'Glúteos',
        equipment_type: 'Polea',
        machine_name: 'Polea Baja + Tobillera',
        is_active: true,
      },
      {
        id: 'ALT-ABDUCT-BANDA',
        name: 'Abducción de cadera con banda elástica',
        muscle_group: 'Glúteos',
        equipment_type: 'Peso Corporal',
        machine_name: 'Banda elástica',
        is_active: true,
      }
    );
  }

  const inferGroupForCandidate = (item: GymExerciseRow) => {
    const itemKey = normalizeMuscleGroupKey(item.muscle_group);
    if (targetGroupSet.size > 0 && itemKey) {
      return targetGroupSet.has(itemKey);
    }
    return normText(item.muscle_group) === normText(rawMuscle);
  };

  const exactMuscleMatches = [
    ...activePool.filter(inferGroupForCandidate),
    ...nonMachineSwapFallbacks,
  ];

  const filterPool = (strictPattern: boolean) => {
    const seenCandidateNames = new Set<string>();
    const list: GymExerciseRow[] = [];
    for (const item of exactMuscleMatches) {
      const nKey = normText(item.name);
      const idKey = String(item.id ?? '').trim().toLowerCase();
      if (!nKey || usedNames.has(nKey) || seenCandidateNames.has(nKey)) continue;
      if ((idKey && rejectedSet.has(idKey)) || rejectedSet.has(nKey)) continue;
      if (
        maintenanceMachineNames.has(nKey) ||
        maintenanceMachineNames.has(normText(item.machine_name)) ||
        matchMaintenanceMachine(item, machines).matched
      ) {
        continue;
      }
      if (strictPattern) {
        const itemPattern = getMovementPatternKey(item.name);
        if (itemPattern && usedPatterns.has(itemPattern)) continue;
      }

      if (athleticProfile && athleticProfile.injuryZone !== 'none') {
        const check = evaluateInjuryImpactForExercise(
          item,
          athleticProfile.injuryZone,
          athleticProfile.injurySeverity
        );
        if (check.action === 'block') continue;
      }
      seenCandidateNames.add(nKey);
      list.push(item);
    }
    return list;
  };

  let safeList = filterPool(true);
  if (safeList.length === 0) {
    // Si el catálogo ya descartó todos por patrón estricto, permitir otro equipo del mismo sub-músculo sin repetir nombres ni rechazados
    safeList = filterPool(false);
  }

  // Priorizar rol similar / diversidad de equipo del gym, límite máximo 4 opciones reales
  const currentPattern = getMovementPatternKey(currentParts[0] || currentRawName);
  const currentIsCompound = Boolean(
    /press|sentadilla|prensa|peso muerto|pelvis|remo|jalon|dominada|fondo|desplante/.test(
      normText(currentRawName)
    )
  );

  safeList.sort((a, b) => {
    const aCompound = /press|sentadilla|prensa|peso muerto|pelvis|remo|jalon|dominada|fondo|desplante/.test(
      normText(a.name)
    );
    const bCompound = /press|sentadilla|prensa|peso muerto|pelvis|remo|jalon|dominada|fondo|desplante/.test(
      normText(b.name)
    );
    const aRoleScore = aCompound === currentIsCompound ? 1 : 0;
    const bRoleScore = bCompound === currentIsCompound ? 1 : 0;
    if (bRoleScore !== aRoleScore) return bRoleScore - aRoleScore;
    const aSamePat = currentPattern && getMovementPatternKey(a.name) === currentPattern ? 1 : 0;
    const bSamePat = currentPattern && getMovementPatternKey(b.name) === currentPattern ? 1 : 0;
    return bSamePat - aSamePat;
  });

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
  const maxItems = Math.max(1, Math.min(60, Number(limit) || 4));
  const ordered = [...diversified, ...remaining].slice(0, maxItems);
  const isMildInjury = Boolean(athleticProfile && athleticProfile.injurySeverity === 'mild');

  return ordered.map((safeCandidate) => {
    const equipLabel = normalizeEngineEquipmentLabel(safeCandidate.equipment_type, safeCandidate.name);
    const candidateCleanNote = String(safeCandidate.tip || safeCandidate.description || '').trim();
    const parsedOrigReps = parseExerciseBiserieParts(
      currentExercise?.ejercicio || currentExercise?.name || '',
      currentExercise?.reps || '12'
    );
    const rawOrigReps =
      currentExercise?.methodBadge === 'BISERIE VS' || currentExercise?.methodBadge === 'TRISERIE VS'
        ? parsedOrigReps.repsA || '10–12 reps'
        : String(currentExercise?.reps || '10–12 reps').split(/\s+VS\s+/i)[0].trim() || '10–12 reps';
    const candHaystack = normText(`${safeCandidate.name} ${equipLabel} ${safeCandidate.muscle_group || ''}`);
    const isIsoCand = /(plancha|plank|isometr|wall\s*sit|dead\s*hang|aguante)/.test(candHaystack);
    const isCardioCand = /(cardio|caminadora|bicicleta|bici|eliptica|escaladora|trote|hiit)/.test(candHaystack);
    const isHighRepModality = /(banda|peso corporal|pantorrilla|talon|crunch|abdom|caminata)/.test(candHaystack);
    const origRepsNums = String(rawOrigReps).match(/\d+/g)?.map((n) => Number(n)) || [];
    const maxOrigRepNum = origRepsNums.length > 0 ? Math.max(...origRepsNums) : 0;
    const isOrigTimeBased = /\b(?:seg|segs|segundo|segundos|min|mins|minuto|minutos)\b/i.test(rawOrigReps);
    let singleRepsFallback = rawOrigReps;
    if (isIsoCand) {
      singleRepsFallback = isOrigTimeBased ? rawOrigReps : '45 seg';
    } else if (isCardioCand) {
      singleRepsFallback = /\bmin\b/i.test(rawOrigReps) ? rawOrigReps : '15 min';
    } else if (isOrigTimeBased || (maxOrigRepNum >= 25 && !isHighRepModality)) {
      singleRepsFallback = /(polea|cable|mancuerna|aislamiento|elevacion|extension|curl|apertura|pec|abduct|aduct)/.test(candHaystack)
        ? '12–15 reps'
        : '10–12 reps';
    }

    return {
      ...currentExercise,
      uid: `SWAP-${Date.now().toString(36)}-${safeCandidate.id}`,
      id: String(safeCandidate.id),
      exerciseId: String(safeCandidate.id),
      exercise_id: String(safeCandidate.id),
      machineId: null,
      machine_id: null,
      machine_key: safeCandidate.machine_key || null,
      enMantenimiento: false,
      maintenanceMachineName: '',
      ejercicio: safeCandidate.name,
      name: safeCandidate.name,
      muscle_group: safeCandidate.muscle_group || rawMuscle || 'General',
      category: safeCandidate.muscle_group || rawMuscle || 'General',
      grupoMuscular: safeCandidate.muscle_group || rawMuscle || 'General',
      muscles: safeCandidate.muscle_group ? [safeCandidate.muscle_group] : undefined,
      equipment_type: equipLabel,
      machine_name: String(safeCandidate.machine_name || ''),
      patronMovimiento: getMovementPatternKey(safeCandidate.name) || equipLabel,
      reps: isMildInjury ? '12–15 reps' : singleRepsFallback,
      notas: candidateCleanNote,
      notes: candidateCleanNote,
      description: String(safeCandidate.description || ''),
      tip: String(safeCandidate.tip || ''),
      methodBadge:
        currentExercise.methodBadge === 'BISERIE VS' || currentExercise.methodBadge === 'TRISERIE VS'
          ? ''
          : currentExercise.methodBadge || '',
      supersetGroup: null,
      supersetLabel: null,
      ...(isMildInjury
        ? {
            injuryBadge: `🟡 12–15 reps (molestia leve en ${getInjuryZoneLabel(
              athleticProfile!.injuryZone
            )})`,
          }
        : {}),
      machine: {
        id: String(safeCandidate.machine_key || safeCandidate.id),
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
  machines = [],
  rejectedIds = [],
  targetPartName = '',
}: {
  currentExercise: any;
  currentSessionExercises?: any[];
  allowedGroups?: string[];
  gymExercises?: GymExerciseRow[];
  athleticProfile?: ResolvedAthleticProfile;
  machines?: any[];
  rejectedIds?: string[];
  targetPartName?: string;
}): EngineExerciseItem | null {
  const variants = getEquivalentSwapVariantsInEngine({
    currentExercise,
    currentSessionExercises,
    allowedGroups,
    gymExercises,
    athleticProfile,
    machines,
    rejectedIds,
    targetPartName,
  });
  return variants[0] || null;
}

/**
 * Cuenta cuántos días seguidos ha entrenado el socio según `public.workout_sessions` (usando fecha local CDMX).
 * Si entrenó hoy o ayer y acumula >= 6 días consecutivos sin descanso, activa alerta preventiva de descarga.
 */
export function computeConsecutiveWorkoutDays(
  sessions: Array<{ completed_at?: string; fecha?: string }> = [],
  todayISO: string,
  getDateFn: (val: unknown) => string
): number {
  if (!todayISO || typeof getDateFn !== 'function') return 0;
  const dateSet = new Set<string>();
  for (const s of Array.isArray(sessions) ? sessions : []) {
    const iso = s?.fecha || getDateFn(s?.completed_at);
    if (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso)) {
      dateSet.add(iso);
    }
  }
  if (dateSet.size === 0) return 0;

  const shiftIsoDate = (iso: string, deltaDays: number) => {
    const dt = new Date(`${iso}T12:00:00.000Z`);
    if (Number.isNaN(dt.getTime())) return '';
    dt.setUTCDate(dt.getUTCDate() + deltaDays);
    return dt.toISOString().slice(0, 10);
  };

  const yesterdayISO = shiftIsoDate(todayISO, -1);
  let cursor = dateSet.has(todayISO) ? todayISO : dateSet.has(yesterdayISO) ? yesterdayISO : '';
  if (!cursor) return 0;

  let streak = 0;
  while (cursor && dateSet.has(cursor) && streak < 60) {
    streak += 1;
    cursor = shiftIsoDate(cursor, -1);
  }
  return streak;
}

/**
 * Determina el siguiente `dayKey` de la rutina de forma secuencial rotativa (Día 1 -> Día 2 -> ... -> Día N),
 * sin amarrar las sesiones a días fijos de la semana (lunes..domingo) en gimnasios abiertos los 7 días.
 */
export function resolveSequentialRotationDayKey({
  monthlyDays = [],
  recentSessions = [],
  completedDaysMap = {},
  todayISO = '',
  getDateFn,
}: {
  monthlyDays: Array<{ dayKey?: string; dayLabel?: string; focusLabel?: string }>;
  recentSessions?: Array<{ day_label?: string; completed_at?: string }>;
  completedDaysMap?: Record<string, { dayKey?: string; status?: string; completedAt?: string }>;
  todayISO?: string;
  getDateFn?: (val: unknown) => string;
}): string {
  if (!Array.isArray(monthlyDays) || monthlyDays.length === 0) return '';
  if (monthlyDays.length === 1) return monthlyDays[0]?.dayKey || '';

  const normLabel = (v: unknown) =>
    String(v || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();

  const findDayIndexByHint = (dayKeyHint?: string, labelHint?: string): number => {
    if (dayKeyHint) {
      const byKey = monthlyDays.findIndex((d) => d.dayKey === dayKeyHint);
      if (byKey >= 0) return byKey;
    }
    const cleanLabel = normLabel(labelHint);
    if (!cleanLabel) return -1;
    const exact = monthlyDays.findIndex(
      (d) =>
        normLabel(d.dayLabel) === cleanLabel ||
        normLabel(d.focusLabel) === cleanLabel ||
        (d.dayLabel && cleanLabel.includes(normLabel(d.dayLabel))) ||
        (d.focusLabel && cleanLabel.includes(normLabel(d.focusLabel)))
    );
    if (exact >= 0) return exact;
    const diaNumMatch = cleanLabel.match(/dia\s*(\d+)/);
    if (diaNumMatch) {
      const n = Number(diaNumMatch[1]);
      if (n >= 1 && n <= monthlyDays.length) return n - 1;
    }
    return -1;
  };

  // 1) Si ya terminó un entrenamiento hoy, mantener visible el día que cerró hoy
  const todayMapEntry = todayISO ? completedDaysMap?.[todayISO] : null;
  if (todayMapEntry?.status === 'completed' && todayMapEntry?.dayKey) {
    const idxToday = findDayIndexByHint(todayMapEntry.dayKey);
    if (idxToday >= 0) return monthlyDays[idxToday].dayKey || '';
  }
  const todayCloudSession =
    todayISO && typeof getDateFn === 'function'
      ? (Array.isArray(recentSessions) ? recentSessions : []).find(
          (s) => getDateFn(s?.completed_at) === todayISO
        )
      : null;
  if (todayCloudSession) {
    const idxToday = findDayIndexByHint(undefined, todayCloudSession.day_label);
    if (idxToday >= 0) return monthlyDays[idxToday].dayKey || '';
  }

  // 2) Buscar última sesión completada en workout_sessions o completedDaysMap y avanzar +1 en rotación
  const sortedCloud = [...(Array.isArray(recentSessions) ? recentSessions : [])].sort((a, b) =>
    String(b?.completed_at || '').localeCompare(String(a?.completed_at || ''))
  );
  if (sortedCloud.length > 0) {
    const lastIdx = findDayIndexByHint(undefined, sortedCloud[0]?.day_label);
    if (lastIdx >= 0) {
      return monthlyDays[(lastIdx + 1) % monthlyDays.length]?.dayKey || monthlyDays[0]?.dayKey || '';
    }
  }

  const completedEntries = Object.entries(completedDaysMap || {})
    .filter(([, val]) => val && val.status === 'completed' && val.dayKey)
    .sort(([dateA], [dateB]) => dateB.localeCompare(dateA));
  if (completedEntries.length > 0) {
    const lastIdx = findDayIndexByHint(completedEntries[0][1]?.dayKey);
    if (lastIdx >= 0) {
      return monthlyDays[(lastIdx + 1) % monthlyDays.length]?.dayKey || monthlyDays[0]?.dayKey || '';
    }
  }

  return monthlyDays[0]?.dayKey || '';
}

const CANONICAL_CUSTOM_WEEK_DAYS = [
  { key: 'lun', label: 'Lunes' },
  { key: 'mar', label: 'Martes' },
  { key: 'mie', label: 'Miércoles' },
  { key: 'jue', label: 'Jueves' },
  { key: 'vie', label: 'Viernes' },
  { key: 'sab', label: 'Sábado' },
  { key: 'dom', label: 'Domingo' },
] as const;

export function resolveMemberCustomWeekRoutine(
  member: Record<string, any> | null | undefined,
  extraTemplates: Record<string, any>[] = []
): Record<string, any> | null {
  if (!member || typeof member !== 'object') return null;
  const routineObj =
    member.routine && typeof member.routine === 'object' ? member.routine : null;
  if (!routineObj || routineObj.useCustomWeek !== true) return null;

  const schedule =
    routineObj.customWeekSchedule &&
    typeof routineObj.customWeekSchedule === 'object' &&
    !Array.isArray(routineObj.customWeekSchedule)
      ? routineObj.customWeekSchedule
      : null;
  if (!schedule) return null;

  const customTemplates = Array.isArray(routineObj.customTemplates)
    ? routineObj.customTemplates
    : [];
  const allTemplates = [
    ...customTemplates,
    ...(Array.isArray(extraTemplates) ? extraTemplates : []),
  ];
  if (allTemplates.length === 0) return null;

  const days: Record<string, any>[] = [];
  CANONICAL_CUSTOM_WEEK_DAYS.forEach((wd) => {
    const assignedId = schedule[wd.key];
    if (!assignedId || assignedId === 'rest') return;
    const rawAssigned = String(assignedId);
    let matchedTpl: Record<string, any> | null = null;
    if (rawAssigned.includes('::')) {
      const sepIdx = rawAssigned.indexOf('::');
      const progId = rawAssigned.slice(0, sepIdx);
      const dayKey = rawAssigned.slice(sepIdx + 2);
      const ownerProg = allTemplates.find((t) => t && String(t.id || '') === progId);
      const ownerDays = Array.isArray(ownerProg?.days) ? ownerProg.days : [];
      const dayMatch =
        ownerDays.find((d: Record<string, any>) => d && String(d.key || '') === dayKey) || null;
      if (dayMatch) {
        matchedTpl = {
          ...dayMatch,
          id: rawAssigned,
          name: String(dayMatch.name || dayMatch.label || ownerProg?.name || wd.label).trim(),
        };
      }
    } else {
      matchedTpl =
        allTemplates.find((t) => t && String(t.id || '') === rawAssigned) || null;
    }
    const exList = Array.isArray(matchedTpl?.exercises) ? matchedTpl.exercises : [];
    if (!matchedTpl || exList.length === 0) return;
    days.push({
      dayIndex: days.length + 1,
      dayKey: wd.key,
      day: wd.label,
      label: wd.label,
      focus: String(matchedTpl.name || wd.label).trim(),
      modified_by_member: true,
      exercises: exList,
    });
  });

  if (days.length === 0) return null;

  const flatExercises = days.flatMap((d) =>
    (Array.isArray(d.exercises) ? d.exercises : []).map((ex: Record<string, any>) => ({
      ...ex,
      dayIndex: d.dayIndex,
      dayLabel: d.label,
      dayFocus: d.focus,
    }))
  );
  const memberName = String(member.nombre || member.name || 'Socio').trim() || 'Socio';

  return {
    id: '',
    virtualKey: `CUSTOM-WEEK-${String(member.id || 'MEM')}`,
    gym_id: member.gym_id || 'default',
    member_id: member.id || null,
    member_name: memberName,
    is_general: false,
    is_custom_week_virtual: true,
    last_modified_by: 'member',
    last_change_summary: 'Mi Semana configurada por el socio en /mi-gym',
    assigned_by_role: 'Socio',
    assigned_by_name: memberName,
    coach_name: memberName,
    goal: String(member.objetivo || 'Hipertrofia').trim() || 'Hipertrofia',
    methodology: 'Mi Semana (/mi-gym)',
    title: `Mi Semana de ${memberName} (${days.length} días)`,
    days_per_week: days.length,
    days_config: days,
    days,
    exercises: flatExercises,
    updated_at: member.updated_at || new Date().toISOString(),
  };
}

export function resolveMemberFallbackRoutine({
  member,
  routines = [],
  extraTemplates = [],
}: {
  member?: Record<string, any> | null;
  routines?: Record<string, any>[];
  extraTemplates?: Record<string, any>[];
} = {}): Record<string, any> | null {
  const generals = (Array.isArray(routines) ? routines : []).filter(
    (r) =>
      r &&
      Boolean(r.is_general) &&
      Array.isArray(r.days_config || r.days) &&
      (r.days_config || r.days).length > 0
  );

  if (member && typeof member === 'object') {
    const customWeekRoutine = resolveMemberCustomWeekRoutine(member, extraTemplates);
    if (customWeekRoutine) return customWeekRoutine;

    const prof = resolveSafeAthleticProfile(member);
    const resolvedGender = /mujer|fem|^\s*f\s*$/i.test(
      String(member.gender || member.sexo || '')
    )
      ? 'mujer'
      : 'hombre';
    const matchedMaster = selectOsvaldoMasterTemplate({
      routines: generals,
      gender: resolvedGender,
      experienceLevel: prof.experienceLevel,
      subGoal: prof.subGoal,
      objetivo: member.objetivo,
      daysPerWeek: Number(member.diasPorSemana) || undefined,
    });
    if (matchedMaster) return matchedMaster;
  }

  if (generals.length === 0) return null;
  return [...generals].sort(
    (a, b) => new Date(b?.updated_at || 0).getTime() - new Date(a?.updated_at || 0).getTime()
  )[0];
}

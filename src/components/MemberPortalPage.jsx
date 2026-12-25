import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import MobileOfflineBanner from './MobileOfflineBanner';
import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  Award,
  BarChart3,
  Bell,
  BellRing,
  Calendar,
  CalendarCheck,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  CreditCard,
  Crown,
  Dumbbell,
  ExternalLink,
  EyeOff,
  Flag,
  Flame,
  Gift,
  HeartPulse,
  Home,
  Info,
  Layers,
  List,
  Lock,
  LogOut,
  MessageSquare,
  MoreVertical,
  Pencil,
  Phone,
  Play,
  Plus,
  QrCode,
  RefreshCw,
  Scale,
  Search,
  Send,
  Share,
  Share2,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Timer,
  Trash2,
  TrendingUp,
  Trophy,
  User,
  UserCheck,
  Users,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from 'lucide-react';
import { backendSync, hasRemoteBackendApi, setApiUserRole } from '../services/apiClient';
import { filterCollectionByGymId } from '../services/gymApi';
import {
  authenticateCoachPortalInSupabase,
  authenticateMemberPortalInSupabase,
  autoCloseStaleMemberRoutineInCloud,
  checkPushSubscriptionExistsInCloud,
  createCoachRequestInCloud,
  createGymFeedbackInCloud,
  completeMemberDailyRoutineInCloud,
  createCommunityPostInCloud,
  evaluateCoachRequestCooldown,
  fetchAnnouncementsFromCloud,
  fetchCoachRequestsFromCloud,
  fetchCoachesFromCloud,
  fetchCommunityPostsFromCloud,
  fetchGymBrandingFromCloud,
  fetchLatestMeasurementsForMembers,
  fetchLatestMemberCoachRequestFromCloud,
  fetchLiveMemberPortalSnapshot,
  fetchMemberExerciseHistoryFromCloud,
  fetchMemberExerciseSummaryRpc,
  fetchMemberEffectiveRoutineFromCloud,
  fetchMemberRecentWorkoutSessionsFromCloud,
  fetchMemberSeasonVouchersFromCloud,
  fetchSharedRoutinesFromCloud,
  fetchStreakRoulettesFromCloud,
  fetchWorkoutSessionsWallFromCloud,
  finalizeStreakRouletteSpinInCloud,
  finalizeWorkoutSessionInCloud,
  generateDailyRoutineRpc,
  getExerciseAlternativesRpc,
  getSupabaseClient,
  incrementSharedRoutineCopyInCloud,
  isSupabaseConfigured,
  likeCommunityPostInCloud,
  loadCachedGymBranding,
  logMemberExerciseSetRpc,
  normalizeExerciseLogKey,
  publishSharedRoutineInCloud,
  registerMemberQrCheckinInCloud,
  reportCommunityPostInCloud,
  resolveBrandingGymId,
  saveCoachAssignedRoutineToCloud,
  saveExternalHomeWorkoutInCloud,
  saveMemberAthleticProfileToCloud,
  saveMemberBiometricsToCloud,
  saveMemberCustomTemplatesInCloud,
  saveMemberExerciseProgressInCloud,
  saveMemberMeasurementInCloud,
  savePushSubscriptionInCloud,
  saveWorkoutSessionWithPhotoToCloud,
  spinStreakRouletteInCloud,
  subscribeRealtimeMemberPortal,
  swapActiveExerciseRpc,
  syncMemberActiveSlotsRpc,
  toggleWorkoutSessionFireInCloud,
  updateActiveSlotStatusRpc,
  updateMemberPrivilegesInCloud,
  uploadCommunityPhotoToStorage,
  uploadMemberAvatarToStorageAndCloud,
  upsertMemberRoutineInCloud,
} from '../services/syncEngine';
import { validateCommunityText } from '../utils/communityModeration';
import {
  analyzeWorkoutProgressAndStaleSessions,
  applyMissedWorkoutAdjustment,
  buildAutoClosedIncompleteRoutine,
  buildMemberWeeklySummary,
  computeMemberAttendanceStats,
  getBlackHorseStreakRank,
  normalizeCanonicalMuscleGroup,
  normalizeOpeningDays,
  resolveCanonicalMemberStreak,
} from '../utils/attendanceUtils';
import { buildGoalRecommendations } from '../utils/portalRecommendations';
import {
  buildCommunityStreakRanking,
  buildMemberQrMatrix,
  resolveGymPortalNotices,
} from '../utils/portalCommunity';
import {
  computeSeasonTop100Ranking,
  normalizeChampionSeasons,
  normalizeSeasonLabel,
  pickActiveNextAndLastRoulettes,
} from '../utils/streakRoulette';
import StreakRouletteWidget from './StreakRouletteWidget';
import ExerciseAnimationStage from './ExerciseAnimationStage';
import {
  WEEKLY_PLANS_CATALOG,
  buildWeeklyPlanApplicationPayload,
  matchesExerciseQuery,
  normalizeExerciseText,
  resolveExerciseWithAliases,
} from '../data/weeklyPlansCatalog';
import {
  analyzeRoutineBalance,
  buildSmartWarmupAndStretch,
  normalizeSupersetGroups,
  resolveSupersetSequenceMeta,
  toggleLinkNextSuperset,
} from '../utils/routineAnalyzer';
import { MUSCLE_RANK_ZONES } from './MuscleRankBodyMap';
import { EXERCISE_RANK_TIERS, computeExerciseRank } from '../utils/exerciseRanks';
import {
  enrichMember,
  getMexicoDateString,
  normalizeGymSchedules,
  normalizeMembershipPlans,
  normalizeText,
  schedulesToDiasApertura,
} from '../utils/memberEnrich';
import {
  WEEKDAY_LABELS,
  WEEKDAY_ORDER,
  generateSmartRoutine,
  getWeekdayKey,
  normalizeExerciseEquipmentLabel,
} from '../utils/routineEngine';
import {
  DISCIPLINE_OPTIONS,
  EXPERIENCE_LEVEL_OPTIONS,
  INJURY_SEVERITIES,
  INJURY_ZONES,
  adaptTemplateDaysForLevel,
  annotateManualRoutineWithInjuryWarning,
  computeAgeFromBirthDate,
  computeConsecutiveWorkoutDays,
  generateExpertWorkoutDay,
  getDisciplineLabel,
  getEquivalentSwapVariantsInEngine,
  getInjuryZoneLabel,
  parseExerciseBiserieParts,
  resolveSafeAthleticProfile,
  resolveSequentialRotationDayKey,
  resolveSpecificMuscleGroups,
  selectOsvaldoMasterTemplate,
  splitExerciseSupersetParts,
} from '../utils/workoutEngine';
import {
  DEFAULT_GYM_ID,
  checkPortalLoginLockout,
  clearCoachSession,
  clearPortalLoginFailures,
  clearPortalSession,
  formatMXN,
  loadCoachSession,
  loadPortalSession,
  normalizePhone,
  purgeLegacyMobilePortalCache,
  recordPortalLoginFailure,
  resolveMemberPortalPin,
  sanitizeMemberForClientPortal,
  saveCoachSession,
  savePortalSession,
} from '../utils/storage';
import CoachPortalPage from './CoachPortalPage';
import SafeImage from './SafeImage';
import BlackHorseLogo from './BlackHorseLogo';
import { resolveZoneTheme } from '../utils/theme';
import { resolveTenantBrandName } from '../utils/brandUtils';

const ADVISORY_GOALS = [
  'Ganar Masa Muscular (Hipertrofia)',
  'Perder Grasa / Definición',
  'Fuerza General',
  'Rendimiento Deportivo',
];

const BH_ACTIVE_TIMER_KEY = 'bh_active_timer';
const BH_REST_TIMER_KEY = 'bh_rest_timer_end';
const BH_REST_DURATION_KEY = 'bh_rest_timer_duration_sec';
function formatRoutineDayPillLabels(day) {
  const raw = String(day?.dayLabel || '')
    .split('·')[0]
    .replace(/^\d+\s+/, '')
    .replace(/D[ií]a\s+\d+\s*\(([^)]+)\)/i, '$1')
    .trim();
  const key = String(day?.dayKey || '').toLowerCase();
  const norm = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  if (norm.startsWith('lun') || key === 'lunes') return { shortLabel: 'Lun', fullLabel: 'Lunes' };
  if (norm.startsWith('mar') || key === 'martes') return { shortLabel: 'Mar', fullLabel: 'Martes' };
  if (norm.startsWith('mie') || key === 'miercoles') return { shortLabel: 'Mié', fullLabel: 'Miércoles' };
  if (norm.startsWith('jue') || key === 'jueves') return { shortLabel: 'Jue', fullLabel: 'Jueves' };
  if (norm.startsWith('vie') || key === 'viernes') return { shortLabel: 'Vie', fullLabel: 'Viernes' };
  if (norm.startsWith('sab') || key === 'sabado') return { shortLabel: 'Sáb', fullLabel: 'Sábado' };
  if (norm.startsWith('dom') || key === 'domingo') return { shortLabel: 'Dom', fullLabel: 'Domingo' };
  const dayNumMatch = raw.match(/^d[ií]a\s*(\d+)/i) || key.match(/^dia-(\d+)$/i);
  if (dayNumMatch) {
    return { shortLabel: `D${dayNumMatch[1]}`, fullLabel: `Día ${dayNumMatch[1]}` };
  }
  return {
    shortLabel: raw.slice(0, 3) || 'Día',
    fullLabel: raw || 'Día',
  };
}

const BH_REST_MAX_EXPIRED_MS = 15 * 60 * 1000;
const BH_WORKOUT_DONE_PREFIX = 'bh_workout_done_';

function isRoutineDayCompletedForToday({
  activeDayKey = '',
  todayKey = '',
  completedDayKeysToday = [],
  legacyCompletedToday = false,
}) {
  const cleanActive = String(activeDayKey || '').trim();
  const keys = Array.isArray(completedDayKeysToday)
    ? completedDayKeysToday.map((k) => String(k || '').trim()).filter(Boolean)
    : [];
  if (keys.length > 0) {
    return Boolean(cleanActive && keys.includes(cleanActive));
  }
  if (legacyCompletedToday) {
    return Boolean(cleanActive && todayKey && cleanActive === todayKey);
  }
  return false;
}

function parseDefaultRepsTarget(repsText = '') {
  const nums = String(repsText || '').match(/\d+/g);
  if (!nums || nums.length === 0) return '10';
  if (nums.length >= 2) {
    const lo = Number(nums[0]) || 8;
    const hi = Number(nums[1]) || 12;
    return String(Math.round((lo + hi) / 2));
  }
  return String(Math.max(1, Math.min(100, Number(nums[0]) || 10)));
}

function computeMuscleDistributionPct(exercises = [], fallbackFocus = '') {
  const list = Array.isArray(exercises) ? exercises : [];
  if (list.length === 0) return [];
  const counts = new Map();
  let total = 0;
  list.forEach((ex) => {
    const label = normalizeCanonicalMuscleGroup(
      ex?.muscle_group || ex?.grupoMuscular || ex?.machine?.zonaMuscular || fallbackFocus,
      ex?.ejercicio || ex?.exercise_name || ex?.name || ''
    );
    const clean = String(label || 'General').trim() || 'General';
    const setsWeight = Math.max(1, Number(ex?.series ?? ex?.sets ?? 3) || 3);
    counts.set(clean, (counts.get(clean) || 0) + setsWeight);
    total += setsWeight;
  });
  if (total <= 0) return [];
  return Array.from(counts.entries())
    .map(([muscle, weight]) => ({
      muscle,
      pct: Math.max(1, Math.round((weight / total) * 100)),
    }))
    .sort((a, b) => b.pct - a.pct)
    .slice(0, 4);
}

function mapMuscleToBodyZone(rawMuscle = '', exerciseName = '') {
  const text = `${rawMuscle} ${exerciseName}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  if (/pecho|pector|chest|press plano|press inclinado|aperturas|peck deck/.test(text)) return 'Pecho';
  if (/espalda|dorsal|back|remo|jalon|dominada|lumbar|pullover|peso muerto/.test(text)) return 'Espalda';
  if (/hombro|deltoid|shoulder|militar|elevacion|lateral|face pull/.test(text)) return 'Hombros';
  if (/bicep|tricep|brazo|curl|copa|fondo|rompecraneos|martillo|antebrazo/.test(text)) return 'Brazos';
  if (/pierna|cuadricep|femoral|isquio|gluteo|pantorrilla|gemelo|sentadilla|prensa|zancada|hip thrust|leg/.test(text)) {
    return 'Piernas';
  }
  if (/core|abdom|abs|plancha|crunch|oblicuo/.test(text)) return 'Core';
  return 'Pecho';
}

function computeMemberMuscleRankOverview(exerciseLoadSummary = {}, remoteExerciseByKey = null) {
  const entries = Object.values(exerciseLoadSummary || {}).filter(
    (e) => e && (e.exercise_name || e.exercise_key)
  );
  const byZone = new Map();
  MUSCLE_RANK_ZONES.forEach((z) => byZone.set(z.id, []));

  entries.forEach((entry) => {
    const exName = String(entry.exercise_name || entry.exercise_key || '').trim();
    const normName = exName
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
    const remoteMeta = remoteExerciseByKey?.byName?.get(normName) || null;
    const zone = mapMuscleToBodyZone(remoteMeta?.muscle_group || entry.muscle_group || '', exName);
    const rankInfo = computeExerciseRank(entry);
    const item = {
      name: exName,
      entry,
      rankInfo,
      zone,
    };
    if (byZone.has(zone)) {
      byZone.get(zone).push(item);
    }
  });

  const zoneRanks = {};
  const ranked1RMs = [];
  MUSCLE_RANK_ZONES.forEach((z) => {
    const items = (byZone.get(z.id) || []).sort(
      (a, b) => (b.rankInfo.estimated1RM || 0) - (a.rankInfo.estimated1RM || 0)
    );
    const topItem = items[0] || null;
    if (topItem && topItem.rankInfo.estimated1RM > 0) {
      ranked1RMs.push(topItem.rankInfo.estimated1RM);
    }
    zoneRanks[z.id] = {
      zone: z.id,
      tierId: topItem?.rankInfo?.currentTierId || 'unranked',
      rankName: topItem?.rankInfo?.currentRank || 'Sin rango',
      colorClasses: topItem?.rankInfo?.colorClasses || EXERCISE_RANK_TIERS[0].colorClasses,
      estimated1RM: topItem?.rankInfo?.estimated1RM || 0,
      exercises: items,
    };
  });

  const avg1RM =
    ranked1RMs.length > 0
      ? Number((ranked1RMs.reduce((s, v) => s + v, 0) / ranked1RMs.length).toFixed(1))
      : 0;
  let globalTier = EXERCISE_RANK_TIERS[0];
  for (let i = EXERCISE_RANK_TIERS.length - 1; i >= 0; i -= 1) {
    if (avg1RM >= EXERCISE_RANK_TIERS[i].min1RM && avg1RM > 0) {
      globalTier = EXERCISE_RANK_TIERS[i];
      break;
    }
  }

  return {
    zoneRanks,
    globalTier,
    rankedExerciseCount: entries.filter((e) => Number(e.pr_weight_kg || e.last_weight_kg || 0) > 0)
      .length,
    avg1RM,
  };
}

function buildReadyGymTemplates(catalog = []) {
  const pool = Array.isArray(catalog) ? catalog.filter((ex) => ex && (ex.name || ex.nombre)) : [];

  const pickBySpecs = (specs = [], prefix = 'rt') => {
    const used = new Set();
    return specs.map((spec, idx) =>
      resolveExerciseWithAliases(spec, pool, used, prefix, idx)
    );
  };

  return [
    {
      id: 'ready-empuje',
      name: 'Empuje (Pecho, Hombro y Tríceps)',
      subtitle: 'Hipertrofia tren superior empuje',
      exercises: pickBySpecs(
        [
          { match: /press inclinado|press.*mancuerna|pecho/, muscle: 'Pecho', fallback: 'Press inclinado con mancuernas', series: 4, reps: '8–10 reps' },
          { match: /press plano|press de pecho|chest press|peck/, muscle: 'Pecho', fallback: 'Press plano en máquina o barra', series: 4, reps: '8–12 reps' },
          { match: /aperturas|peck deck|cruce/, muscle: 'Pecho', fallback: 'Aperturas en máquina (Peck Deck)', series: 3, reps: '12–15 reps' },
          { match: /press militar|press.*hombro/, muscle: 'Hombros', fallback: 'Press de hombro con mancuernas', series: 4, reps: '8–12 reps' },
          { match: /elevaciones laterales|lateral/, muscle: 'Hombros', fallback: 'Elevaciones laterales con mancuernas', series: 4, reps: '12–15 reps' },
          { match: /tricep|polea.*cuerda|fondo|rompecraneos/, muscle: 'Tríceps', fallback: 'Extensión de tríceps en polea con cuerda', series: 3, reps: '12–15 reps' },
        ],
        'empuje'
      ),
    },
    {
      id: 'ready-traccion',
      name: 'Tracción (Espalda y Bíceps)',
      subtitle: 'Amplitud, densidad de espalda y bíceps',
      exercises: pickBySpecs(
        [
          { match: /jalon|dominada|lat pulldown/, muscle: 'Espalda', fallback: 'Jalón al pecho en polea', series: 4, reps: '8–12 reps' },
          { match: /remo.*barra|remo.*t|t-bar/, muscle: 'Espalda', fallback: 'Remo en barra T o con barra', series: 4, reps: '8–10 reps' },
          { match: /remo sentado|remo.*polea|remo.*maquina/, muscle: 'Espalda', fallback: 'Remo sentado en polea baja', series: 4, reps: '10–12 reps' },
          { match: /face pull|deltoide posterior|pajaro/, muscle: 'Hombros', fallback: 'Face pull en polea alta', series: 3, reps: '12–15 reps' },
          { match: /curl.*barra|curl.*z|bicep/, muscle: 'Bíceps', fallback: 'Curl de bíceps con barra Z', series: 3, reps: '10–12 reps' },
          { match: /martillo|inclinado.*curl|predicador/, muscle: 'Bíceps', fallback: 'Curl martillo con mancuernas', series: 3, reps: '12 reps' },
        ],
        'traccion'
      ),
    },
    {
      id: 'ready-pierna',
      name: 'Pierna Completa (Cuádriceps, Femoral y Glúteo)',
      subtitle: 'Sesión integral de tren inferior',
      exercises: pickBySpecs(
        [
          { match: /sentadilla|hack|squat/, muscle: 'Cuádriceps', fallback: 'Sentadilla guiada o Hack', series: 4, reps: '8–10 reps' },
          { match: /prensa/, muscle: 'Cuádriceps', fallback: 'Prensa de piernas 45°', series: 4, reps: '10–12 reps' },
          { match: /peso muerto rumano|rumano|rdl/, muscle: 'Femoral', fallback: 'Peso muerto rumano con mancuernas', series: 4, reps: '10 reps' },
          { match: /extension.*cuadricep|extension de pierna/, muscle: 'Cuádriceps', fallback: 'Extensión de cuádriceps en máquina', series: 3, reps: '12–15 reps' },
          { match: /curl femoral|femoral acostado|femoral sentado/, muscle: 'Femoral', fallback: 'Curl femoral sentado o acostado', series: 3, reps: '12 reps' },
          { match: /pantorrilla|gemelo|talon/, muscle: 'Pantorrilla', fallback: 'Elevación de talones de pie', series: 4, reps: '15 reps' },
        ],
        'pierna'
      ),
    },
    {
      id: 'ready-gluteo',
      name: 'Glúteo y Femoral Enfoque',
      subtitle: 'Cadena posterior y volumen de glúteo',
      exercises: pickBySpecs(
        [
          { match: /hip thrust|puente/, muscle: 'Glúteo', fallback: 'Hip thrust con barra', series: 4, reps: '8–12 reps' },
          { match: /peso muerto rumano|rdl/, muscle: 'Femoral', fallback: 'Peso muerto rumano', series: 4, reps: '10 reps' },
          { match: /bulgara|zancada|desplante/, muscle: 'Glúteo', fallback: 'Sentadilla búlgara con mancuernas', series: 3, reps: '10–12 reps' },
          { match: /patada.*gluteo|polea.*gluteo|abductor/, muscle: 'Glúteo', fallback: 'Abducción de cadera en máquina', series: 4, reps: '15 reps' },
          { match: /curl femoral|femoral/, muscle: 'Femoral', fallback: 'Curl femoral acostado', series: 3, reps: '12 reps' },
        ],
        'gluteo'
      ),
    },
    {
      id: 'ready-torso',
      name: 'Torso Completo (Upper Body)',
      subtitle: 'Balance de pecho, espalda, hombro y brazo',
      exercises: pickBySpecs(
        [
          { match: /press.*pecho|press plano|press inclinado/, muscle: 'Pecho', fallback: 'Press plano con mancuernas', series: 4, reps: '8–12 reps' },
          { match: /jalon|dominada/, muscle: 'Espalda', fallback: 'Jalón al pecho en polea', series: 4, reps: '8–12 reps' },
          { match: /remo/, muscle: 'Espalda', fallback: 'Remo en polea sentado', series: 3, reps: '10–12 reps' },
          { match: /elevaciones laterales|press militar/, muscle: 'Hombros', fallback: 'Elevaciones laterales con mancuernas', series: 4, reps: '12–15 reps' },
          { match: /curl.*bicep|martillo/, muscle: 'Bíceps', fallback: 'Curl alterno con mancuernas', series: 3, reps: '12 reps' },
          { match: /tricep|polea/, muscle: 'Tríceps', fallback: 'Extensión de tríceps en polea', series: 3, reps: '12 reps' },
        ],
        'torso'
      ),
    },
    {
      id: 'ready-fullbody',
      name: 'Full Body Express (45 min)',
      subtitle: 'Cuerpo completo eficiente en 45 minutos',
      exercises: pickBySpecs(
        [
          { match: /prensa|sentadilla/, muscle: 'Piernas', fallback: 'Prensa de piernas', series: 3, reps: '10–12 reps', rest: 75 },
          { match: /press.*pecho|press plano/, muscle: 'Pecho', fallback: 'Press de pecho en máquina', series: 3, reps: '10–12 reps', rest: 75 },
          { match: /jalon|remo/, muscle: 'Espalda', fallback: 'Jalón al pecho en polea', series: 3, reps: '10–12 reps', rest: 75 },
          { match: /curl femoral|rumano/, muscle: 'Femoral', fallback: 'Curl femoral en máquina', series: 3, reps: '12 reps', rest: 60 },
          { match: /elevaciones laterales|hombro/, muscle: 'Hombros', fallback: 'Elevaciones laterales con mancuernas', series: 3, reps: '12–15 reps', rest: 60 },
          { match: /plancha|crunch|abdom/, muscle: 'Core', fallback: 'Crunch abdominal en polea o tapete', series: 3, reps: '15 reps', rest: 45 },
        ],
        'fullbody'
      ),
    },
  ];
}

const CUSTOM_WEEK_DAYS = [
  { key: 'lun', short: 'lun', full: 'lunes', pill: 'Lun', label: 'Lunes' },
  { key: 'mar', short: 'mar', full: 'martes', pill: 'Mar', label: 'Martes' },
  { key: 'mie', short: 'mie', full: 'miercoles', pill: 'Mié', label: 'Miércoles' },
  { key: 'jue', short: 'jue', full: 'jueves', pill: 'Jue', label: 'Jueves' },
  { key: 'vie', short: 'vie', full: 'viernes', pill: 'Vie', label: 'Viernes' },
  { key: 'sab', short: 'sab', full: 'sabado', pill: 'Sáb', label: 'Sábado' },
  { key: 'dom', short: 'dom', full: 'domingo', pill: 'Dom', label: 'Domingo' },
];

function normalizeWeekDayKey(raw = '', dayLabel = '') {
  const k = String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const l = String(dayLabel || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const hay = `${k} ${l}`;
  if (hay.includes('lunes') || /\blun\b/.test(hay)) return 'lun';
  if (hay.includes('martes') || /\bmar\b/.test(hay)) return 'mar';
  if (hay.includes('miercoles') || /\bmie\b/.test(hay)) return 'mie';
  if (hay.includes('jueves') || /\bjue\b/.test(hay)) return 'jue';
  if (hay.includes('viernes') || /\bvie\b/.test(hay)) return 'vie';
  if (hay.includes('sabado') || /\bsab\b/.test(hay)) return 'sab';
  if (hay.includes('domingo') || /\bdom\b/.test(hay)) return 'dom';
  const dayNum = k.match(/dia-(\d+)/)?.[1] || l.match(/dia\s*(\d+)/)?.[1];
  if (dayNum) {
    const idx = Math.max(0, Math.min(6, Number(dayNum) - 1));
    return CUSTOM_WEEK_DAYS[idx]?.key || 'lun';
  }
  return 'lun';
}

function resolveExerciseAnimationUrl(exercise, remoteExercises = [], altName = '') {
  const direct = String(exercise?.animation_url || '').trim();
  if (direct) return direct;
  const list = Array.isArray(remoteExercises) ? remoteExercises : [];
  if (list.length === 0) return '';
  const exId = exercise?.id || exercise?.machineId || exercise?.machine_id || '';
  if (exId) {
    const byId = list.find((r) => r && String(r.id) === String(exId) && r.animation_url);
    if (byId?.animation_url) return String(byId.animation_url).trim();
  }
  const candidates = [
    altName,
    exercise?.name,
    exercise?.ejercicio,
    exercise?.exercise_name,
  ]
    .map((s) => normalizeText(s || ''))
    .filter(Boolean);
  for (const target of candidates) {
    const byName = list.find((r) => r && normalizeText(r.name || r.nombre || '') === target && r.animation_url);
    if (byName?.animation_url) return String(byName.animation_url).trim();
  }
  return '';
}

const OSVALDO_SPECIALTIES = [
  'Pérdida de grasa y recomposición corporal',
  'Aumento de masa muscular',
  'Preparación física y deportiva',
  'Suplementación deportiva',
  'Seguimiento personalizado',
];

const OSVALDO_BIO_PARAGRAPHS = [
  'Soy Licenciado en Nutrición, apasionado por el fitness, el entrenamiento de fuerza y el culturismo. Mi objetivo es ayudar a las personas a transformar su físico, mejorar su salud y desarrollar una mejor versión de sí mismas a través de la alimentación y el entrenamiento.',
  'Cuento con un enfoque en nutrición clínica y deportiva, trabajando con objetivos como pérdida de grasa, aumento de masa muscular, recomposición corporal y preparación física.',
  'A través de una valoración personalizada, diseño estrategias de alimentación adaptadas a las necesidades, objetivos y gustos de cada persona, dando seguimiento a su progreso para lograr resultados reales y sostenibles.',
  'Mi filosofía va más allá de contar calorías o levantar pesas: se trata de construir disciplina, constancia y hábitos que puedan mantenerse a largo plazo. Creo firmemente que cada persona tiene un proceso diferente y que los grandes cambios se consiguen con trabajo, paciencia y compromiso. No se trata de buscar resultados de un día para otro, sino de trabajar todos los días por una mejor versión de ti.',
];

const VIP_SKINS_OPTIONS = [
  { id: 'gold_champion', label: 'Gold Champion', badge: '👑' },
  { id: 'obsidian_vip', label: 'Obsidian VIP', badge: '🖤' },
  { id: 'blood_crimson', label: 'Blood Crimson', badge: '🔥' },
  { id: 'black_horse_pro', label: 'Black Horse Pro', badge: '⚡' },
];

const SKIN_THEME_VARS = {
  default: {
    '--bh-accent': '#DC2626',
    '--bh-accent-rgb': '220, 38, 38',
    '--bh-accent-bright': '#EF4444',
    '--bh-accent-deep': '#991B1B',
  },
  gold_champion: {
    '--bh-accent': '#F59E0B',
    '--bh-accent-rgb': '245, 158, 11',
    '--bh-accent-bright': '#FBBF24',
    '--bh-accent-deep': '#92400E',
  },
  obsidian_vip: {
    '--bh-accent': '#64748B',
    '--bh-accent-rgb': '148, 163, 184',
    '--bh-accent-bright': '#94A3B8',
    '--bh-accent-deep': '#334155',
  },
  blood_crimson: {
    '--bh-accent': '#E10600',
    '--bh-accent-rgb': '225, 6, 0',
    '--bh-accent-bright': '#FF3B30',
    '--bh-accent-deep': '#7F1D1D',
  },
  black_horse_pro: {
    '--bh-accent': '#3B82F6',
    '--bh-accent-rgb': '59, 130, 246',
    '--bh-accent-bright': '#60A5FA',
    '--bh-accent-deep': '#1D4ED8',
  },
};

const VIP_SKIN_THEME_MAP = {
  gold_champion: {
    id: 'gold_champion',
    label: 'Campeón Dorado',
    badgeIcon: '👑',
    headerClass: 'border-amber-500/45 bg-gradient-to-r from-[#120F07]/95 via-[#0A0A0B]/95 to-[#0A0A0B]/95',
    avatarRingClass: 'border-2 border-amber-300 ring-2 ring-amber-400/75 shadow-[0_0_16px_rgba(251,191,36,0.45)]',
    avatarBgClass: 'bg-gradient-to-br from-amber-900/60 to-zinc-900',
    nameClass: 'text-transparent bg-clip-text bg-gradient-to-r from-amber-200 via-amber-400 to-white',
    badgeClass: 'border-amber-400/60 bg-amber-500/20 text-amber-200',
    pillClass: 'border-amber-400/60 bg-amber-500/15 text-amber-300',
    cardClass: 'border-amber-400/60 bg-gradient-to-br from-[#191306] via-[#121215] to-[#121215] shadow-[0_0_25px_rgba(251,191,36,0.14)]',
    dockGlassClass: 'border-amber-400/25 bg-[#120F07]/80 backdrop-blur-2xl shadow-[0_14px_40px_rgba(0,0,0,0.7),inset_0_1px_0_rgba(251,191,36,0.16)]',
    dockActiveTabClass: 'bg-amber-400/18 text-amber-200 shadow-[inset_0_1px_0_rgba(251,191,36,0.22)]',
    dockQrBtnActiveClass: 'bg-gradient-to-br from-amber-300 to-amber-500 text-zinc-950 border-amber-200 shadow-[0_0_24px_rgba(251,191,36,0.38)]',
    showCrown: true,
  },
  obsidian_vip: {
    id: 'obsidian_vip',
    label: 'Obsidian VIP',
    badgeIcon: '💎',
    headerClass: 'border-slate-300/40 bg-gradient-to-r from-[#16181D]/95 via-[#0A0A0C]/95 to-[#09090B]/95',
    avatarRingClass: 'border-2 border-slate-200 ring-2 ring-slate-400/70 shadow-[0_0_16px_rgba(226,232,240,0.35)]',
    avatarBgClass: 'bg-gradient-to-br from-slate-700/60 to-zinc-950',
    nameClass: 'text-transparent bg-clip-text bg-gradient-to-r from-white via-slate-200 to-slate-400',
    badgeClass: 'border-slate-300/50 bg-slate-500/20 text-slate-100',
    pillClass: 'border-slate-300/50 bg-slate-500/15 text-slate-200',
    cardClass: 'border-slate-300/45 bg-gradient-to-br from-[#17191F] via-[#101114] to-[#0B0B0D] shadow-[0_0_25px_rgba(226,232,240,0.12)]',
    dockGlassClass: 'border-slate-300/22 bg-[#13151A]/80 backdrop-blur-2xl shadow-[0_14px_40px_rgba(0,0,0,0.7),inset_0_1px_0_rgba(226,232,240,0.16)]',
    dockActiveTabClass: 'bg-slate-200/16 text-white shadow-[inset_0_1px_0_rgba(226,232,240,0.2)]',
    dockQrBtnActiveClass: 'bg-gradient-to-br from-slate-100 to-slate-300 text-zinc-950 border-white shadow-[0_0_24px_rgba(226,232,240,0.32)]',
    showCrown: false,
  },
  blood_crimson: {
    id: 'blood_crimson',
    label: 'Blood Crimson',
    badgeIcon: '🔥',
    headerClass: 'border-[#E10600]/60 bg-gradient-to-r from-[#220505]/95 via-[#110607]/95 to-[#0A0A0B]/95',
    avatarRingClass: 'border-2 border-red-400 ring-2 ring-[#E10600]/80 shadow-[0_0_18px_rgba(225,6,0,0.55)]',
    avatarBgClass: 'bg-gradient-to-br from-[#7F1D1D]/70 to-zinc-950',
    nameClass: 'text-transparent bg-clip-text bg-gradient-to-r from-red-200 via-[#FF3B30] to-white',
    badgeClass: 'border-[#E10600]/60 bg-[#E10600]/25 text-red-100',
    pillClass: 'border-[#E10600]/55 bg-[#E10600]/20 text-red-200',
    cardClass: 'border-[#E10600]/55 bg-gradient-to-br from-[#1E0707] via-[#140A0B] to-[#0E0E11] shadow-[0_0_25px_rgba(225,6,0,0.18)]',
    dockGlassClass: 'border-[#E10600]/35 bg-[#180708]/82 backdrop-blur-2xl shadow-[0_14px_40px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(225,6,0,0.2)]',
    dockActiveTabClass: 'bg-[#E10600]/28 text-red-100 shadow-[inset_0_1px_0_rgba(255,100,100,0.22)]',
    dockQrBtnActiveClass: 'bg-[#E10600] text-white border-red-400 shadow-[0_0_24px_rgba(225,6,0,0.45)]',
    showCrown: false,
  },
  black_horse_pro: {
    id: 'black_horse_pro',
    label: 'Black Horse Pro',
    badgeIcon: '⚡',
    headerClass: 'border-white/30 bg-gradient-to-r from-[#18181B]/95 via-[#0F0F12]/95 to-[#1F0707]/95',
    avatarRingClass: 'border-2 border-white ring-2 ring-[#E10600]/75 shadow-[0_0_16px_rgba(255,255,255,0.28)]',
    avatarBgClass: 'bg-gradient-to-br from-zinc-800 to-black',
    nameClass: 'text-transparent bg-clip-text bg-gradient-to-r from-white via-zinc-100 to-red-400',
    badgeClass: 'border-white/40 bg-zinc-800/80 text-white',
    pillClass: 'border-white/35 bg-zinc-800/70 text-white',
    cardClass: 'border-white/30 bg-gradient-to-br from-[#18181B] via-[#111114] to-[#1A0808] shadow-[0_0_25px_rgba(255,255,255,0.08)]',
    dockGlassClass: 'border-white/22 bg-[#141418]/82 backdrop-blur-2xl shadow-[0_14px_40px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(255,255,255,0.16)]',
    dockActiveTabClass: 'bg-white/16 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]',
    dockQrBtnActiveClass: 'bg-white text-zinc-950 border-[#E10600]/70 shadow-[0_0_24px_rgba(255,255,255,0.28)]',
    showCrown: false,
  },
};

const SWAP_EQUIPMENT_CHIPS = ['Todos', 'Mancuernas', 'Barra', 'Disco', 'Máquina', 'Polea', 'Peso Corporal'];

function deduceSpecificEquipmentLabel(variant) {
  const hay = `${variant?.equipment_type || ''} ${variant?.machine_name || ''} ${variant?.name || ''} ${variant?.ejercicio || ''}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  if (/polea|cable|jalon|crossover|cuerda|estribo/.test(hay)) return 'Polea';
  if (/mancuerna|dumbbell|db\b/.test(hay)) return 'Mancuernas';
  if (/disco|plate|placa/.test(hay)) return 'Disco';
  if (/barra|smith|olimpic|barbell|z\b|ez\b/.test(hay)) return 'Barra';
  if (/maquina|prensa|peck deck|hack|extens|curl femoral|leg press|contractora|multipower/.test(hay)) return 'Máquina';
  if (/corporal|lagartija|flexion|dominada|fondo|plancha|crunch|calistenia|peso corporal|burpee/.test(hay)) return 'Peso Corporal';
  return 'Máquina';
}

const SHORT_MONTHS_ES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

function formatReadableDateEs(isoStr) {
  const clean = String(isoStr || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean || '—';
  const [y, m, d] = clean.split('-');
  const monthIdx = Number(m) - 1;
  const monthLabel = SHORT_MONTHS_ES[monthIdx] || m;
  return `${d} ${monthLabel} ${y}`;
}

function resolveExerciseDisplayName(ex) {
  const candidates = [ex?.ejercicio, ex?.exercise_name, ex?.name, ex?.machine?.nombre];
  for (const candidate of candidates) {
    const clean = String(candidate || '').trim();
    if (clean) return clean;
  }
  return 'Ejercicio';
}

function isBodyweightExercise(ex, overrideName = '') {
  const machineKey = String(ex?.machine_key || ex?.machine?.id || '').toLowerCase().trim();
  if (machineKey === 'peso_corporal') return true;
  const text = [
    overrideName,
    ex?.equipment_type,
    ex?.machine_name,
    ex?.machineName,
    ex?.machine?.zona,
    ex?.machine?.equipoDetalle,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return /peso corporal|sin máquina|sin maquina|bodyweight/.test(text);
}

const AVATAR_CROP_VIEWPORT_PX = 260;

function clampAvatarCropOffset(offsetX, offsetY, imgWidth, imgHeight, zoom) {
  if (!imgWidth || !imgHeight) return { x: 0, y: 0 };
  const safeZoom = Math.max(1, Math.min(3, Number(zoom) || 1));
  const coverScale = Math.max(
    AVATAR_CROP_VIEWPORT_PX / imgWidth,
    AVATAR_CROP_VIEWPORT_PX / imgHeight
  );
  const dispW = imgWidth * coverScale * safeZoom;
  const dispH = imgHeight * coverScale * safeZoom;
  const maxX = Math.max(0, (dispW - AVATAR_CROP_VIEWPORT_PX) / 2);
  const maxY = Math.max(0, (dispH - AVATAR_CROP_VIEWPORT_PX) / 2);
  return {
    x: Math.max(-maxX, Math.min(maxX, Number(offsetX) || 0)),
    y: Math.max(-maxY, Math.min(maxY, Number(offsetY) || 0)),
  };
}

async function prepareAvatarEditorSource(file) {
  const rawUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('No se pudo leer la imagen.'));
      el.src = rawUrl;
    });
    const origW = Number(img.naturalWidth || img.width) || 0;
    const origH = Number(img.naturalHeight || img.height) || 0;
    if (origW <= 0 || origH <= 0) {
      throw new Error('Dimensiones de imagen inválidas.');
    }
    const maxDim = 1200;
    const maxSide = Math.max(origW, origH);
    const scale = maxSide > maxDim ? maxDim / maxSide : 1;
    const targetW = Math.max(1, Math.round(origW * scale));
    const targetH = Math.max(1, Math.round(origH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No se pudo inicializar el editor de imagen.');
    ctx.drawImage(img, 0, 0, targetW, targetH);
    const scaledBlob = await new Promise((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.92)
    );
    const finalBlob = scaledBlob || file;
    const previewUrl = URL.createObjectURL(finalBlob);
    return {
      previewUrl,
      imgWidth: targetW,
      imgHeight: targetH,
    };
  } finally {
    URL.revokeObjectURL(rawUrl);
  }
}

async function compressWorkoutPhotoJpeg(file) {
  if (!file || typeof document === 'undefined' || typeof URL === 'undefined') return file;
  const sourceUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = sourceUrl;
    });
    const origW = Number(img.naturalWidth || img.width) || 0;
    const origH = Number(img.naturalHeight || img.height) || 0;
    if (origW <= 0 || origH <= 0) return file;
    const maxWidth = 1080;
    const scale = origW > maxWidth ? maxWidth / origW : 1;
    const targetW = Math.max(1, Math.round(origW * scale));
    const targetH = Math.max(1, Math.round(origH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(img, 0, 0, targetW, targetH);
    const compressedBlob = await new Promise((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.72)
    );
    return compressedBlob || file;
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(sourceUrl);
  }
}

function buildBeepWavDataUri(tones = []) {
  const sampleRate = 22050;
  const list = Array.isArray(tones) && tones.length > 0 ? tones : [{ freq: 0, durationMs: 50, amplitude: 0 }];
  const segments = list.map((t) => {
    const durSamples = Math.max(1, Math.round(((Number(t?.durationMs) || 50) / 1000) * sampleRate));
    const pauseSamples = Math.max(0, Math.round(((Number(t?.pauseMs) || 0) / 1000) * sampleRate));
    return {
      freq: Number(t?.freq) || 0,
      amplitude: Number(t?.amplitude ?? 0.4),
      durSamples,
      pauseSamples,
    };
  });
  const totalSamples = segments.reduce((acc, s) => acc + s.durSamples + s.pauseSamples, 0);
  const dataSize = totalSamples * 2;
  const bytes = new Uint8Array(44 + dataSize);
  const view = new DataView(bytes.buffer);
  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i += 1) {
      bytes[offset + i] = str.charCodeAt(i);
    }
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let cursor = 0;
  const fadeInSamples = Math.round(0.006 * sampleRate);
  const fadeOutSamples = Math.round(0.025 * sampleRate);
  for (let sIdx = 0; sIdx < segments.length; sIdx += 1) {
    const seg = segments[sIdx];
    for (let i = 0; i < seg.durSamples; i += 1) {
      let sample = 0;
      if (seg.freq > 0 && seg.amplitude > 0) {
        let env = 1;
        if (i < fadeInSamples) env = i / Math.max(1, fadeInSamples);
        const rem = seg.durSamples - 1 - i;
        if (rem < fadeOutSamples) env = Math.min(env, rem / Math.max(1, fadeOutSamples));
        sample = Math.sin((2 * Math.PI * seg.freq * i) / sampleRate) * seg.amplitude * env;
      }
      const clamped = Math.max(-1, Math.min(1, sample));
      view.setInt16(44 + (cursor + i) * 2, Math.round(clamped * 32767), true);
    }
    cursor += seg.durSamples + seg.pauseSamples;
  }

  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  const encoded = typeof btoa === 'function' ? btoa(binary) : '';
  return encoded ? `data:audio/wav;base64,${encoded}` : '';
}

const SILENT_WAV_DATA_URI = buildBeepWavDataUri([{ freq: 0, durationMs: 50, amplitude: 0 }]);
const REST_DONE_WAV_DATA_URI = buildBeepWavDataUri([
  { freq: 880, durationMs: 140, pauseMs: 80, amplitude: 0.42 },
  { freq: 1174, durationMs: 220, amplitude: 0.45 },
]);
const TEST_PING_WAV_DATA_URI = buildBeepWavDataUri([
  { freq: 1046, durationMs: 90, amplitude: 0.35 },
]);

function playWebAudioFallbackCue(audioCtxRef) {
  try {
    if (typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        let ctx = audioCtxRef?.current;
        if (!ctx || ctx.state === 'closed') {
          ctx = new AudioCtx();
          if (audioCtxRef) audioCtxRef.current = ctx;
        }
        if (ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }
        const scheduleTone = (freq, startOffset, durationSec) => {
          const tStart = ctx.currentTime + startOffset;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, tStart);
          gain.gain.setValueAtTime(0.001, tStart);
          gain.gain.exponentialRampToValueAtTime(0.14, tStart + 0.015);
          gain.gain.exponentialRampToValueAtTime(0.001, tStart + durationSec);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(tStart);
          osc.stop(tStart + durationSec + 0.01);
        };
        scheduleTone(880, 0.01, 0.14);
        scheduleTone(1174, 0.23, 0.22);
      }
    }
  } catch {
    // ignore Web Audio failure
  }
}

function playRestFinishedCue(audioCtxRef, restAudioRef) {
  let playedHtmlAudio = false;
  try {
    const audioEl = restAudioRef?.current;
    if (audioEl && REST_DONE_WAV_DATA_URI) {
      if (audioEl.src !== REST_DONE_WAV_DATA_URI) {
        audioEl.src = REST_DONE_WAV_DATA_URI;
      }
      audioEl.volume = 1;
      audioEl.currentTime = 0;
      const playPromise = audioEl.play();
      playedHtmlAudio = true;
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          playWebAudioFallbackCue(audioCtxRef);
        });
      }
    }
  } catch {
    playedHtmlAudio = false;
  }
  if (!playedHtmlAudio) {
    playWebAudioFallbackCue(audioCtxRef);
  }
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([180, 90, 180]);
    }
  } catch {
    // ignore vibration failure
  }
}

function buildExerciseTechniqueGuide(exName = '', muscle = '', equipment = '') {
  const norm = (val) =>
    String(val || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  const nNorm = norm(exName);
  const mNorm = norm(muscle);
  const eqNorm = norm(equipment);

  // 1. Evaluar PRIMERO el nombre real del ejercicio
  if (/(caminadora|bici|bicicleta|eliptica|escaladora|cardio)/.test(nNorm)) {
    return {
      cues: [
        'Ajusta resistencia o inclinación para mantener un ritmo constante y sostenible.',
        'Mantén postura erguida, abdomen firme y mirada al frente sin encorvarte.',
        'Acompaña la zancada o pedaleo con respiración fluida sin colgarte de las barras.',
      ],
      breath: 'Ritmo nasal-bucal continuo y parejo sin contener el aire.',
      avoid: 'Encorvar la zona lumbar o recargar todo el peso sobre los barandales.',
    };
  }
  if (/(abdom|crunch|plancha|elevacion de piernas|core)/.test(nNorm)) {
    return {
      cues: [
        'Contrae primero el abdomen llevando las costillas hacia la pelvis (retroversión pélvica).',
        'Mantén el cuello neutro sin tirar de la cabeza con las manos en elevaciones o crunches.',
        'Realiza cada repetición de forma lenta con 1 segundo de contracción máxima abajo/arriba.',
      ],
      breath: 'Exhala fuerte al flexionar o sostener tensión; inhala al regresar sin soltar el core.',
      avoid: 'Arquear la espalda baja o usar impulso de cadera/flexores para completar repeticiones.',
    };
  }
  if (/(pantorrilla|gemelo|talon|soleo)/.test(nNorm)) {
    return {
      cues: [
        'Apoya las puntas de los pies firmemente y baja los talones por completo para estirar el gemelo.',
        'Haz una pausa de 1 segundo abajo para eliminar el rebote del tendón de Aquiles.',
        'Empuja hacia arriba hasta elevar los talones al máximo con 1 segundo de contracción.',
      ],
      breath: 'Inhala al descender el talón y exhala al subir a punta máxima.',
      avoid: 'Rebotar rápido en la parte baja o flexionar las rodillas si el ejercicio es de pie.',
    };
  }
  if (/aductor/.test(nNorm)) {
    return {
      cues: [
        'Ajusta el respaldo y la apertura inicial para sentir estiramiento cómodo en la cara interna del muslo.',
        'Junta los cojines cerrando de forma controlada con enfoque en aductores sin golpear los topes.',
        'Abre lentamente en 2–3 segundos manteniendo la espalda pegada al asiento.',
      ],
      breath: 'Exhala al cerrar las piernas e inhala durante la apertura controlada.',
      avoid: 'Dar tirones rápidos para cerrar o despegar los glúteos del asiento.',
    };
  }
  if (/abductor/.test(nNorm)) {
    return {
      cues: [
        'Mantén la pelvis estable contra el respaldo y empuja los cojines hacia afuera desde las caderas.',
        'Sostén 1 segundo en máxima apertura para activar el glúteo medio.',
        'Regresa despacio en 2–3 segundos sin dejar que las placas choquen.',
      ],
      breath: 'Exhala al abrir las piernas e inhala al controlar el cierre.',
      avoid: 'Inclinarte excesivamente con impulso del torso para ganar más apertura.',
    };
  }
  if (/(femoral|isquio|peso muerto)/.test(nNorm)) {
    const isHinge = /peso muerto/.test(nNorm);
    return isHinge
      ? {
          cues: [
            'Lleva la cadera hacia atrás como bisagra manteniendo la barra/mancuernas pegadas a las piernas.',
            'Conserva la espalda neutra con pecho firme y rodillas ligeramente semiflexionadas (sin sentadilla).',
            'Extiende la cadera contrayendo isquios y glúteos sin hiperextender la zona lumbar arriba.',
          ],
          breath: 'Inhala y bloquea el abdomen antes de bajar; exhala al subir y extender cadera.',
          avoid: 'Redondear la espalda baja o alejar la carga del centro de gravedad.',
        }
      : {
          cues: [
            'Alinea la articulación de tu rodilla exactamente con el eje de giro de la máquina.',
            'Mantén la cadera pegada al banco/asiento y jala los talones hacia los glúteos con control.',
            'Extiende las rodillas en 2–3 segundos sin soltar la tensión de los isquiosurales.',
          ],
          breath: 'Exhala al flexionar las rodillas e inhala al extender con control.',
          avoid: 'Levantar la cadera del banco o usar impulso lumbar en la salida.',
        };
  }
  if (/(gluteo|hip thrust|elevacion de pelvis|patada|sumo)/.test(nNorm)) {
    return {
      cues: [
        'Coloca las escápulas/pies estables y empuja desde los talones sin sobrecargar la espalda baja.',
        'Bloquea arriba con retroversión pélvica y apretón firme de glúteos durante 1 segundo.',
        'Desciende en 2–3 segundos manteniendo rodillas alineadas con las puntas de los pies.',
      ],
      breath: 'Inhala antes de iniciar y exhala con fuerza al extender la cadera arriba.',
      avoid: 'Hiperextender la zona lumbar en la parte alta o dejar caer la cadera de golpe.',
    };
  }
  if (/(cuadricep|extension de pierna|extensiones de pierna|extension a 1 pierna|extension de cuadricep|sentadilla|hack|prensa|desplante|bulgaro|sissy)/.test(nNorm)) {
    return {
      cues: [
        'Alinea las rodillas en dirección a las puntas de los pies durante todo el recorrido.',
        'Desciende en 2–3 segundos buscando profundidad segura sin despegar los talones ni el sacro.',
        'Empuja el suelo o plataforma con planta completa manteniendo el torso y core estables.',
      ],
      breath: 'Inhala y estabiliza el abdomen al bajar; exhala al completar el empuje.',
      avoid: 'Meter las rodillas hacia adentro (valgo) o bloquear de golpe las rodillas al extender.',
    };
  }
  if (/(peck|pec fly|cristo|crossover|cross over|apertura)/.test(nNorm)) {
    return {
      cues: [
        'Mantén escápulas retraídas atrás y codos ligeramente flexionados como ángulo fijo durante todo el arco.',
        'Abre sintiendo estiramiento en el pectoral hasta alinear brazos con el torso sin forzar el hombro.',
        'Cierra buscando juntar bíceps y codos frente al pecho (no solo las manos) apretando 1 segundo.',
      ],
      breath: 'Inhala profundo al abrir y exhala al juntar los brazos al frente.',
      avoid: 'Doblar y estirar los codos como press o adelantar los hombros al cerrar.',
    };
  }
  if (/(press inclinado|press horizontal|press declinado|press hammer|press de pecho|press banca|press con|lagartija)/.test(nNorm)) {
    return {
      cues: [
        'Retrae y deprime escápulas contra el banco para proteger tus hombros durante el empuje.',
        'Desciende la carga en 2–3 segundos llevando los codos a ~45° respecto al torso.',
        'Empuja de forma firme hacia arriba sin perder el apoyo de glúteos ni hombros.',
      ],
      breath: 'Inhala en la bajada controlada y exhala al superar la fase más difícil del empuje.',
      avoid: 'Rebotar la barra en el pecho, abrir codos a 90° o despegar la cadera del banco.',
    };
  }
  if (/(jalon|dominada|pull over|pullover)/.test(nNorm)) {
    return {
      cues: [
        'Inicia cada repetición bajando los hombros (depresión escapular) antes de flexionar los codos.',
        'Dirige los codos hacia abajo y hacia tu costado buscando conectar los dorsales.',
        'Extiende arriba en 2–3 segundos logrando estiramiento controlado sin encoger el cuello.',
      ],
      breath: 'Exhala al jalar hacia tu pecho/clavícula e inhala al subir con control.',
      avoid: 'Columpiar el torso hacia atrás o tirar únicamente con bíceps y antebrazos.',
    };
  }
  if (/remo/.test(nNorm)) {
    return {
      cues: [
        'Mantén la espalda recta y el pecho firme; evita redondear los hombros al estirar adelante.',
        'Lleva el agarre hacia el ombligo/cadera juntando las escápulas al final del tirón.',
        'Regresa despacio en 2 segundos manteniendo la tensión constante en espalda media.',
      ],
      breath: 'Exhala al jalar el peso hacia tu abdomen e inhala al extender al frente.',
      avoid: 'Dar tirones con la zona lumbar o encoger los trapecios hacia las orejas.',
    };
  }
  if (/(militar|lateral|frontal|posterior|pajaro|encogimiento|trapecio|hombro)/.test(nNorm)) {
    return {
      cues: [
        'Estabiliza el tronco apretando glúteos y abdomen para evitar balanceos al levantar.',
        'Sube con codos guiando el movimiento hasta la altura del hombro (o extensión controlada en press).',
        'Controla el descenso en 2–3 segundos evitando que el peso caiga por gravedad.',
      ],
      breath: 'Exhala al elevar la carga e inhala durante el descenso controlado.',
      avoid: 'Usar impulso de rodillas/espalda o elevar los trapecios en elevaciones laterales.',
    };
  }
  if (/(curl|predicador|martillo|bicep)/.test(nNorm)) {
    return {
      cues: [
        'Mantén los codos pegados a los costados o firmes sobre el banco predicador sin moverlos.',
        'Flexiona llevando la carga arriba con muñecas neutras y 1 segundo de contracción pico.',
        'Baja en 2–3 segundos hasta casi extender por completo sin balancear la espalda.',
      ],
      breath: 'Exhala al flexionar el brazo e inhala al controlar la bajada.',
      avoid: 'Adelantar los codos en exceso o impulsar el peso con la cadera.',
    };
  }
  if (/(tricep|copa|frances|fondo|extension de cuerda|extension con cuerda|patada de tricep|patada para tricep)/.test(nNorm)) {
    return {
      cues: [
        'Fija los brazos/codos pegados al torso o apuntando arriba para aislar el tríceps.',
        'Extiende por completo los codos apretando 1 segundo al final de cada repetición.',
        'Flexiona lentamente en 2–3 segundos manteniendo los codos inmóviles en su punto.',
      ],
      breath: 'Exhala al extender los codos e inhala al flexionar controladamente.',
      avoid: 'Abrir los codos hacia los lados o usar el peso del cuerpo para empujar abajo.',
    };
  }

  // 2. Fallback por grupo muscular (solo si el nombre no coincidió)
  if (/core|abdom/.test(mNorm)) {
    return {
      cues: [
        'Mantén la zona media contraída llevando el ombligo suavemente hacia la columna.',
        'Controla el movimiento sin tirar del cuello ni usar impulso de piernas.',
        'Haz una pausa breve en la contracción máxima en cada repetición.',
      ],
      breath: 'Exhala al contraer el abdomen e inhala al regresar.',
      avoid: 'Arquear la zona lumbar o acelerar las repeticiones sin control.',
    };
  }
  if (/pantorrilla|gemelo/.test(mNorm)) {
    return {
      cues: [
        'Baja los talones al máximo para estirar bien y pausa 1 segundo abajo.',
        'Sube en rango completo contrayendo arriba 1 segundo.',
        'Mantén la rodilla estable durante todo el recorrido.',
      ],
      breath: 'Inhala al bajar e inhala/exhala parejo al elevar el talón.',
      avoid: 'Rebotar rápido en la parte baja sin rango completo.',
    };
  }
  if (/femoral|isquio/.test(mNorm)) {
    return {
      cues: [
        'Controla el estiramiento en 2–3 segundos manteniendo la pelvis y espalda neutras.',
        'Flexiona o extiende desde el músculo objetivo sin impulso lumbar.',
        'Mantén tensión constante sin dejar caer la carga.',
      ],
      breath: 'Inhala al estirar y exhala al completar la contracción.',
      avoid: 'Despegar la cadera del apoyo o redondear la zona lumbar.',
    };
  }
  if (/gluteo/.test(mNorm)) {
    return {
      cues: [
        'Empuja desde los talones y estabiliza el core para proteger la espalda baja.',
        'Sostén 1 segundo de contracción firme en el punto de máxima extensión.',
        'Desciende en 2–3 segundos manteniendo la alineación de rodillas.',
      ],
      breath: 'Exhala al contraer el glúteo e inhala al descender.',
      avoid: 'Hiperextender la zona lumbar en lugar de completar con la cadera.',
    };
  }
  if (/pierna|cuadricep|aductor|abductor/.test(mNorm)) {
    return {
      cues: [
        'Alinea rodillas con las puntas de los pies durante todo el movimiento.',
        'Controla la fase negativa en 2–3 segundos manteniendo el core firme.',
        'Empuja de forma uniforme sin bloquear bruscamente las articulaciones.',
      ],
      breath: 'Inhala en el descenso y exhala al completar el empuje.',
      avoid: 'Meter las rodillas hacia adentro (valgo) o recortar el rango.',
    };
  }
  if (/espalda/.test(mNorm)) {
    return {
      cues: [
        'Deprime y junta las escápulas al iniciar cada tirón antes de doblar los codos.',
        'Dirige los codos hacia atrás o abajo buscando trabajo dorsal.',
        'Controla la fase de estiramiento en 2–3 segundos.',
      ],
      breath: 'Exhala al jalar hacia ti e inhala al extender.',
      avoid: 'Columpiar el torso o encoger los hombros hacia las orejas.',
    };
  }
  if (/pecho/.test(mNorm)) {
    return {
      cues: [
        'Fija los hombros hacia atrás y abajo para mantener estabilidad en el empuje o apertura.',
        'Controla la fase excéntrica en 2–3 segundos hasta un estiramiento cómodo.',
        'Completa la contracción al frente sin perder la postura escapular.',
      ],
      breath: 'Inhala al abrir o bajar e exhala al empujar o cerrar.',
      avoid: 'Adelantar los hombros o rebotar la carga al fondo.',
    };
  }
  if (/hombro|bicep|tricep|brazo/.test(mNorm)) {
    const controlPhrase = /mancuerna/.test(eqNorm)
      ? 'con mancuernas en cada repetición'
      : /polea/.test(eqNorm)
      ? 'controlando la polea en todo el rango'
      : /barra/.test(eqNorm)
      ? 'con barra en todo el recorrido'
      : /corporal/.test(eqNorm)
      ? 'con tu propio peso corporal'
      : 'en cada repetición';
    return {
      cues: [
        'Mantén los codos estables sin compensar la carga con impulso de espalda.',
        'Trabaja en rango completo con pausa breve en la contracción máxima.',
        `Controla el regreso ${controlPhrase} para aislar el músculo.`,
      ],
      breath: 'Exhala al vencer la carga e inhala al descender con control.',
      avoid: 'Balancear el torso o acortar el recorrido.',
    };
  }

  // 3. Fallback neutro general (nunca press de pecho para músculos desconocidos)
  return {
    cues: [
      'Colócate con postura estable, abdomen activo y alineación articular cómoda antes de mover la carga.',
      'Controla la fase de regreso en 2–3 segundos sin dejar caer el peso por gravedad.',
      'Completa el rango completo con ritmo fluido y pausa breve en el punto de máxima tensión.',
    ],
    breath: 'Exhala durante el esfuerzo principal e inhala de forma controlada al regresar.',
    avoid: 'Usar balanceos de impulso o sacrificar la postura para mover más peso.',
  };
}

function formatCountdown(ms) {
  const totalSec = Math.max(1, Math.ceil(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return min > 0 ? `${min}m ${sec}s` : `${sec}s`;
}

function phoneMatches(a = '', b = '') {
  const na = normalizePhone(a);
  const nb = normalizePhone(b);
  return Boolean(na && nb && na === nb);
}

function getFirstName(fullName = '') {
  const parts = String(fullName || '').trim().split(/\s+/).filter(Boolean);
  return parts[0] || 'Socio';
}

function urlBase64ToUint8Array(base64String = '') {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = typeof window !== 'undefined' ? window.atob(base64) : '';
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

const PROGRESS_MONTHS_ES = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
];

function extractIsoDateKey(rawVal) {
  if (!rawVal) return '';
  const str = String(rawVal).trim();
  const match = str.match(/^(\d{4}-\d{2}-\d{2})/);
  if (match) return match[1];
  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return '';
  return getMexicoDateString(parsed);
}

function formatShortDateEs(rawVal) {
  const iso = extractIsoDateKey(rawVal);
  if (!iso) return 'Reciente';
  const [, m, d] = iso.split('-').map((n) => parseInt(n, 10));
  if (!m || !d || m < 1 || m > 12) return iso;
  return `${d} ${PROGRESS_MONTHS_ES[m - 1]}`;
}

function formatHumanDateEs(rawVal) {
  const iso = extractIsoDateKey(rawVal);
  if (!iso) return 'Reciente';
  const [y, m, d] = iso.split('-').map((n) => parseInt(n, 10));
  if (!y || !m || !d || m < 1 || m > 12) return iso;
  return `${d} ${PROGRESS_MONTHS_ES[m - 1]} ${y}`;
}

function addDaysToIsoString(baseIso, deltaDays) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(baseIso || ''))) return '';
  const dt = new Date(`${baseIso}T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) return '';
  dt.setUTCDate(dt.getUTCDate() + Math.round(Number(deltaDays) || 0));
  return dt.toISOString().slice(0, 10);
}

function filterSeriesByRange(items, range, todayIso) {
  const list = Array.isArray(items) ? items : [];
  if (range === 'semana') {
    const cutoff = addDaysToIsoString(todayIso, -6);
    return cutoff ? list.filter((it) => String(it.fecha || '') >= cutoff) : list;
  }
  if (range === 'mes') {
    const cutoff = addDaysToIsoString(todayIso, -29);
    return cutoff ? list.filter((it) => String(it.fecha || '') >= cutoff) : list;
  }
  return list;
}

function buildAreaChartCoords(items, valueKey = 'pesoKg', minFloor = null) {
  const list = Array.isArray(items) ? items : [];
  if (list.length === 0) {
    return {
      pointsStr: '',
      areaPointsStr: '',
      smoothLinePath: '',
      smoothAreaPath: '',
      dots: [],
      guidesY: [],
      baselineY: 96,
    };
  }
  const vals = list.map((it) => Number(it?.[valueKey] ?? 0));
  const rawMin = Math.min(...vals);
  const rawMax = Math.max(...vals);
  const padVal = Math.max(1, (rawMax - rawMin) * 0.22);
  let minV = rawMin - padVal;
  if (minFloor !== null && minV < minFloor) minV = minFloor;
  const maxV = rawMax + padVal;
  const span = Math.max(2, maxV - minV);
  const width = 320;
  const height = 118;
  const padX = 24;
  const padTop = 18;
  const padBottom = 22;
  const plotH = height - padTop - padBottom;
  const baselineY = height - padBottom;
  const dots = list.map((it, idx) => {
    const val = Number(it?.[valueKey] ?? 0);
    const x =
      list.length === 1
        ? width / 2
        : padX + (idx / (list.length - 1)) * (width - padX * 2);
    const y = padTop + (1 - (val - minV) / span) * plotH;
    return {
      x: Number(x.toFixed(1)),
      y: Number(y.toFixed(1)),
      fecha: String(it?.fecha || ''),
      shortDate: formatShortDateEs(it?.fecha),
      value: Math.round(val * 10) / 10,
    };
  });
  const pointsStr = dots.map((d) => `${d.x},${d.y}`).join(' ');
  const areaPointsStr =
    dots.length > 1
      ? `${dots[0].x},${baselineY} ${pointsStr} ${dots[dots.length - 1].x},${baselineY}`
      : '';
  let smoothLinePath = '';
  let smoothAreaPath = '';
  if (dots.length > 1) {
    smoothLinePath = `M ${dots[0].x} ${dots[0].y}`;
    for (let i = 0; i < dots.length - 1; i += 1) {
      const p0 = dots[i];
      const p1 = dots[i + 1];
      const midX = Number(((p0.x + p1.x) / 2).toFixed(1));
      smoothLinePath += ` C ${midX} ${p0.y}, ${midX} ${p1.y}, ${p1.x} ${p1.y}`;
    }
    smoothAreaPath = `${smoothLinePath} L ${dots[dots.length - 1].x} ${baselineY} L ${dots[0].x} ${baselineY} Z`;
  }
  const guidesY = [
    Number((padTop + plotH * 0.2).toFixed(1)),
    Number((padTop + plotH * 0.55).toFixed(1)),
    Number((padTop + plotH * 0.9).toFixed(1)),
  ];
  return {
    pointsStr,
    areaPointsStr,
    smoothLinePath,
    smoothAreaPath,
    dots,
    guidesY,
    baselineY,
  };
}

export default function MemberPortalPage({
  gymState,
  tenantSlug = '',
  theme,
  liveOccupancy,
  isOfflineEffective = false,
  initialTab = 'inicio',
  initialRoutineSubTab = 'hoy',
  onSubmitPaymentNotice,
  onCancelPaymentNotice,
  onSaveWeight,
  onLogExercise,
  onSubmitFrequencyRequest,
  onSaveManualCoachRoutine,
  onSaveMemberRoutine,
  onResolveFrequencyRequest,
  onRemoteSyncPatch,
  onToggleRestDay,
  onPortalSelfExit,
  onPortalSessionChange,
}) {
  const gymConfig = gymState?.gymConfig || {};
  const gymId = gymConfig?.gym_id || DEFAULT_GYM_ID;
  const [remoteMachines, setRemoteMachines] = useState([]);
  const [remoteMemberRoutine, setRemoteMemberRoutine] = useState(null);
  const [remoteMemberRoutinesList, setRemoteMemberRoutinesList] = useState([]);
  const [cloudRoutinesLoaded, setCloudRoutinesLoaded] = useState(false);
  const [rpcAutoRoutineState, setRpcAutoRoutineState] = useState({
    memberId: '',
    dateISO: '',
    splitDayName: '',
    slots: null,
  });
  const [rpcAutoRoutineResolvedKey, setRpcAutoRoutineResolvedKey] = useState('');
  const rpcAutoRequestedRef = useRef('');
  const rpcSyncedSlotsSignatureRef = useRef(new Set());
  const [selectedMemberRoutineId, setSelectedMemberRoutineId] = useState('');
  const [swapPickerState, setSwapPickerState] = useState(null);
  const [selectedSwapCandidate, setSelectedSwapCandidate] = useState(null);
  const [isApplyingSwap, setIsApplyingSwap] = useState(false);
  const [swapEquipmentFilter, setSwapEquipmentFilter] = useState('Todos');
  const [swapRpcAlternatives, setSwapRpcAlternatives] = useState({
    loading: false,
    requestKey: '',
    equipmentFilter: 'Todos',
    variants: null,
  });
  const [swapFeedbackMsg, setSwapFeedbackMsg] = useState('');
  const [osvaldoCoachModalOpen, setOsvaldoCoachModalOpen] = useState(false);
  const [osvaldoBioExpanded, setOsvaldoBioExpanded] = useState(false);
  const [isUpdatingSkin, setIsUpdatingSkin] = useState(false);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [avatarUploadMsg, setAvatarUploadMsg] = useState('');
  const avatarFileInputRef = useRef(null);
  const [avatarCropper, setAvatarCropper] = useState(null);
  const [avatarCropZoom, setAvatarCropZoom] = useState(1);
  const [avatarCropOffset, setAvatarCropOffset] = useState({ x: 0, y: 0 });
  const avatarCropDragRef = useRef(null);
  const avatarCropImgRef = useRef(null);

  useEffect(() => {
    const urlToRevoke = avatarCropper?.previewUrl;
    return () => {
      if (urlToRevoke) {
        try {
          URL.revokeObjectURL(urlToRevoke);
        } catch {
          // ignore
        }
      }
    };
  }, [avatarCropper?.previewUrl]);
  const membersList = useMemo(
    () => filterCollectionByGymId(gymState?.members || [], gymId),
    [gymState?.members, gymId]
  );
  const machinesList = useMemo(() => {
    const base = filterCollectionByGymId(gymState?.machines || [], gymId);
    const list = remoteMachines.length > 0 ? remoteMachines : base;
    return [...list].sort(
      (a, b) => Number(a?.sort_order ?? 999) - Number(b?.sort_order ?? 999)
    );
  }, [gymState?.machines, remoteMachines, gymId]);
  const noticesList = useMemo(
    () => filterCollectionByGymId(gymState?.paymentNotices || [], gymId),
    [gymState?.paymentNotices, gymId]
  );
  const accessLogsList = useMemo(
    () => filterCollectionByGymId(gymState?.accessLogs || [], gymId),
    [gymState?.accessLogs, gymId]
  );

  const [portalSession, setPortalSession] = useState(() => {
    purgeLegacyMobilePortalCache();
    return loadPortalSession();
  });
  const [activeCoachAccount, setActiveCoachAccount] = useState(() => {
    const savedCoach = loadCoachSession();
    if (!savedCoach) return null;
    const savedPortal = loadPortalSession();
    if (!savedPortal?.memberId) return savedCoach;
    if (phoneMatches(savedCoach.phone, savedPortal.telefono)) return savedCoach;
    return null;
  });
  const [portalViewMode, setPortalViewMode] = useState(() => {
    const savedCoach = loadCoachSession();
    const savedPortal = loadPortalSession();
    if (savedCoach && (!savedPortal?.memberId || phoneMatches(savedCoach.phone, savedPortal.telefono))) {
      return 'coach';
    }
    return 'member';
  });
  const hasCloudPortal = !isOfflineEffective && isSupabaseConfigured();
  const [sessionMemberId, setSessionMemberId] = useState(() => portalSession?.memberId || '');
  const [isLoadingPortalData, setIsLoadingPortalData] = useState(
    () => Boolean(portalSession?.memberId) && !isOfflineEffective && isSupabaseConfigured()
  );
  const [remoteMember, setRemoteMember] = useState(() =>
    !isOfflineEffective && isSupabaseConfigured() ? null : portalSession?.memberSnapshot || null
  );
  const [remoteNotices, setRemoteNotices] = useState(() => portalSession?.paymentNotices || null);
  const [remoteFrequencyRequests, setRemoteFrequencyRequests] = useState(
    () => (!isOfflineEffective && isSupabaseConfigured() ? [] : portalSession?.frequencyRequests || [])
  );
  const [remoteGym, setRemoteGym] = useState(() => portalSession?.portalGym || null);
  const [remoteAttendance, setRemoteAttendance] = useState(
    () => (!isOfflineEffective && isSupabaseConfigured() ? null : portalSession?.attendanceSummary || null)
  );
  const [remoteMembersPool, setRemoteMembersPool] = useState(() =>
    !isOfflineEffective && isSupabaseConfigured()
      ? []
      : Array.isArray(portalSession?.gymMembers)
      ? portalSession.gymMembers
      : []
  );
  const [remoteAccessLogs, setRemoteAccessLogs] = useState(() =>
    !isOfflineEffective && isSupabaseConfigured()
      ? []
      : Array.isArray(portalSession?.accessLogs)
      ? portalSession.accessLogs
      : []
  );

  const effectiveMembersList = useMemo(() => {
    if (hasCloudPortal) {
      return remoteMembersPool;
    }
    return remoteMembersPool.length > 0 ? remoteMembersPool : membersList;
  }, [hasCloudPortal, membersList, remoteMembersPool]);

  const effectiveAccessLogsList = useMemo(() => {
    if (hasCloudPortal) {
      return remoteAccessLogs;
    }
    return remoteAccessLogs.length > 0 ? remoteAccessLogs : accessLogsList;
  }, [hasCloudPortal, accessLogsList, remoteAccessLogs]);

  const [activeTab, setActiveTab] = useState(initialTab); // 'inicio' | 'rutinas' | 'qr' | 'comunidad' | 'perfil'
  const [routineSubTab, setRoutineSubTab] = useState(() =>
    initialRoutineSubTab === 'progreso' || initialRoutineSubTab === 'peso' ? 'progreso' : 'hoy'
  ); // 'hoy' | 'progreso'
  const [communityScope, setCommunityScope] = useState('mes'); // 'mes' | 'historico'
  const [communityTabMode, setCommunityTabMode] = useState('ranking'); // 'ranking' | 'muro'
  const [workoutWallSessions, setWorkoutWallSessions] = useState([]);
  const [communityPosts, setCommunityPosts] = useState([]);
  const [isLoadingWorkoutWall, setIsLoadingWorkoutWall] = useState(false);
  const [likedCommunityPostIds, setLikedCommunityPostIds] = useState(() => {
    try {
      const raw =
        typeof window !== 'undefined' && window.localStorage
          ? window.localStorage.getItem('bh_liked_community_posts_v1')
          : null;
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [reportedCommunityPostIds, setReportedCommunityPostIds] = useState(() => {
    try {
      const raw =
        typeof window !== 'undefined' && window.localStorage
          ? window.localStorage.getItem('bh_reported_community_posts_v1')
          : null;
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [postComposerOpen, setPostComposerOpen] = useState(false);
  const [postComposerText, setPostComposerText] = useState('');
  const [postComposerPhotoFile, setPostComposerPhotoFile] = useState(null);
  const [postComposerPhotoPreview, setPostComposerPhotoPreview] = useState('');
  const [postComposerIsAnonymous, setPostComposerIsAnonymous] = useState(false);
  const [postComposerError, setPostComposerError] = useState('');
  const [isSubmittingCommunityPost, setIsSubmittingCommunityPost] = useState(false);
  const [sharedRoutines, setSharedRoutines] = useState([]);
  const [isLoadingSharedRoutines, setIsLoadingSharedRoutines] = useState(false);
  const [shareRoutineModalState, setShareRoutineModalState] = useState(null);
  const [isPublishingSharedRoutine, setIsPublishingSharedRoutine] = useState(false);
  const [shareRoutineError, setShareRoutineError] = useState('');
  const [usingSharedRoutineId, setUsingSharedRoutineId] = useState(null);
  const [memberRecentWorkoutSessions, setMemberRecentWorkoutSessions] = useState([]);
  const userPickedDayRef = useRef(false);

  const loadWorkoutWall = useCallback(async () => {
    if (!hasCloudPortal) return;
    const currentGymId = remoteMember?.gym_id || gymId || 'black-horse';
    setIsLoadingWorkoutWall(true);
    try {
      const [sessionsRes, postsRes] = await Promise.allSettled([
        fetchWorkoutSessionsWallFromCloud(currentGymId),
        fetchCommunityPostsFromCloud(currentGymId, 30),
      ]);
      if (sessionsRes.status === 'fulfilled' && sessionsRes.value?.ok) {
        setWorkoutWallSessions(
          Array.isArray(sessionsRes.value.sessions) ? sessionsRes.value.sessions : []
        );
      }
      if (postsRes.status === 'fulfilled' && postsRes.value?.ok) {
        setCommunityPosts(Array.isArray(postsRes.value.posts) ? postsRes.value.posts : []);
      }
    } catch {
      setWorkoutWallSessions([]);
    } finally {
      setIsLoadingWorkoutWall(false);
    }
  }, [hasCloudPortal, remoteMember?.gym_id, gymId]);

  const loadSharedRoutines = useCallback(async () => {
    if (!hasCloudPortal) return;
    const currentGymId = remoteMember?.gym_id || gymId || 'black-horse';
    setIsLoadingSharedRoutines(true);
    try {
      const res = await fetchSharedRoutinesFromCloud(currentGymId, 40);
      if (res?.ok) {
        setSharedRoutines(Array.isArray(res.routines) ? res.routines : []);
      }
    } catch {
      setSharedRoutines([]);
    } finally {
      setIsLoadingSharedRoutines(false);
    }
  }, [hasCloudPortal, remoteMember?.gym_id, gymId]);

  useEffect(() => {
    if (!hasCloudPortal || !sessionMemberId) return undefined;
    loadWorkoutWall();
    loadSharedRoutines();
    const timer = setInterval(loadWorkoutWall, 45000);
    return () => clearInterval(timer);
  }, [hasCloudPortal, sessionMemberId, loadWorkoutWall, loadSharedRoutines]);

  const handleToggleCommunityPostLike = async (postItem) => {
    const pid = String(postItem?.id || '');
    if (!pid) return;
    const alreadyLiked = likedCommunityPostIds.includes(pid);
    const currLikes = Math.max(0, Number(postItem?.likes_count) || 0);
    const nextLikes = alreadyLiked ? Math.max(0, currLikes - 1) : currLikes + 1;
    const nextLikedIds = alreadyLiked
      ? likedCommunityPostIds.filter((id) => id !== pid)
      : Array.from(new Set([...likedCommunityPostIds, pid]));

    setLikedCommunityPostIds(nextLikedIds);
    try {
      window.localStorage?.setItem('bh_liked_community_posts_v1', JSON.stringify(nextLikedIds));
    } catch {
      // ignore storage errors
    }
    setCommunityPosts((prev) =>
      prev.map((p) => (String(p.id) === pid ? { ...p, likes_count: nextLikes } : p))
    );
    await likeCommunityPostInCloud(pid, nextLikes);
  };

  const handleReportCommunityPost = async (postItem) => {
    const pid = String(postItem?.id || '');
    if (!pid || reportedCommunityPostIds.includes(pid)) return;
    const nextReportedIds = Array.from(new Set([...reportedCommunityPostIds, pid]));
    setReportedCommunityPostIds(nextReportedIds);
    try {
      window.localStorage?.setItem(
        'bh_reported_community_posts_v1',
        JSON.stringify(nextReportedIds)
      );
    } catch {
      // ignore storage errors
    }
    const res = await reportCommunityPostInCloud(pid, Number(postItem?.reports_count) || 0);
    if (res?.ok && res.flagged) {
      setCommunityPosts((prev) => prev.filter((p) => String(p.id) !== pid));
    } else if (res?.ok) {
      setCommunityPosts((prev) =>
        prev.map((p) =>
          String(p.id) === pid
            ? { ...p, reports_count: res.reportsCount ?? (Number(p.reports_count) || 0) + 1 }
            : p
        )
      );
    }
  };

  const handleSelectComposerPhoto = async (file) => {
    if (!file) return;
    setPostComposerError('');
    try {
      const compressed = await compressWorkoutPhotoJpeg(file);
      const previewUrl = URL.createObjectURL(compressed);
      setPostComposerPhotoFile(compressed);
      setPostComposerPhotoPreview((prev) => {
        if (prev) {
          try {
            URL.revokeObjectURL(prev);
          } catch {
            // ignore
          }
        }
        return previewUrl;
      });
    } catch {
      setPostComposerError('No pudimos procesar la imagen seleccionada.');
    }
  };

  const closePostComposerModal = () => {
    if (isSubmittingCommunityPost) return;
    setPostComposerOpen(false);
    setPostComposerText('');
    setPostComposerPhotoFile(null);
    setPostComposerError('');
    setPostComposerIsAnonymous(false);
    setPostComposerPhotoPreview((prev) => {
      if (prev) {
        try {
          URL.revokeObjectURL(prev);
        } catch {
          // ignore
        }
      }
      return '';
    });
  };

  const handleSubmitCommunityPost = async (e) => {
    if (e?.preventDefault) e.preventDefault();
    if (isSubmittingCommunityPost) return;
    const rawText = String(postComposerText || '');
    const validation = validateCommunityText(rawText, {
      allowEmpty: Boolean(postComposerPhotoFile),
    });
    if (!validation.ok) {
      setPostComposerError(
        validation.reason ||
          'Mantengamos el Muro positivo y respetuoso. Evita insultos, nombres o datos personales.'
      );
      return;
    }
    setPostComposerError('');
    setIsSubmittingCommunityPost(true);
    try {
      const currentGymId = remoteMember?.gym_id || gymId || 'black-horse';
      let uploadedPhotoUrl = '';
      if (postComposerPhotoFile) {
        const upRes = await uploadCommunityPhotoToStorage(
          postComposerPhotoFile,
          rawMember?.id || sessionMemberId,
          currentGymId
        );
        if (!upRes?.ok || !upRes.publicUrl) {
          setPostComposerError(upRes?.message || 'No se pudo subir tu foto. Intenta de nuevo.');
          setIsSubmittingCommunityPost(false);
          return;
        }
        uploadedPhotoUrl = upRes.publicUrl;
      }

      const res = await createCommunityPostInCloud({
        gymId: currentGymId,
        memberId: rawMember?.id || sessionMemberId || null,
        authorName: rawMember?.nombre || rawMember?.name || 'Socio',
        authorPhotoUrl: rawMember?.fotoUrl || rawMember?.photo_url || '',
        isAnonymous: Boolean(postComposerIsAnonymous),
        postType: uploadedPhotoUrl ? (rawText.trim() ? 'mixed' : 'photo') : 'text',
        content: rawText.trim(),
        photoUrl: uploadedPhotoUrl,
      });
      if (!res?.ok) {
        setPostComposerError(res?.message || 'No se pudo publicar en el Muro.');
        return;
      }
      if (res.data) {
        setCommunityPosts((prev) => [res.data, ...prev]);
      }
      setPostComposerOpen(false);
      setPostComposerText('');
      setPostComposerPhotoFile(null);
      setPostComposerIsAnonymous(false);
      setPostComposerPhotoPreview((prev) => {
        if (prev) {
          try {
            URL.revokeObjectURL(prev);
          } catch {
            // ignore
          }
        }
        return '';
      });
      setWorkoutPhotoStatusMsg('¡Publicación compartida en el Muro! ✓');
      setTimeout(() => setWorkoutPhotoStatusMsg(''), 3500);
    } finally {
      setIsSubmittingCommunityPost(false);
    }
  };

  const handleToggleWorkoutWallFire = async (sessionItem) => {
    const sid = String(sessionItem?.id || '');
    const actorId = String(rawMember?.id || sessionMemberId || '');
    if (!sid || !actorId) return;
    const actorsList = Array.isArray(sessionItem?.fireActors) ? sessionItem.fireActors : [];
    const alreadyReacted = actorsList.includes(actorId);
    setWorkoutWallSessions((prev) =>
      prev.map((row) => {
        if (String(row.id) !== sid) return row;
        const curr = Array.isArray(row.fireActors) ? row.fireActors : [];
        const nextActors = alreadyReacted
          ? curr.filter((x) => x !== actorId)
          : Array.from(new Set([...curr, actorId]));
        return {
          ...row,
          fireActors: nextActors,
          fireCount: nextActors.length,
        };
      })
    );
    await toggleWorkoutSessionFireInCloud({
      sessionId: sid,
      gymId,
      memberId: actorId,
      memberName: rawMember?.nombre || rawMember?.name || 'Socio',
      remove: alreadyReacted,
    });
  };
  const [restDurationSecs, setRestDurationSecs] = useState(() => {
    try {
      const saved =
        typeof window !== 'undefined' && window.localStorage
          ? Number(window.localStorage.getItem(BH_REST_DURATION_KEY))
          : 90;
      return Number.isFinite(saved) && saved >= 15 && saved <= 600 ? Math.round(saved) : 90;
    } catch {
      return 90;
    }
  });
  const [activeTimerState, setActiveTimerState] = useState(() => {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return null;
      const rawJson = window.localStorage.getItem(BH_ACTIVE_TIMER_KEY);
      if (rawJson) {
        const parsed = JSON.parse(rawJson);
        const endTs = Number(parsed?.endTs);
        if (Number.isFinite(endTs) && endTs > 0 && Date.now() - endTs <= BH_REST_MAX_EXPIRED_MS) {
          return {
            endTs,
            mode: parsed?.mode === 'warmup' ? 'warmup' : 'rest',
            label: String(parsed?.label || (parsed?.mode === 'warmup' ? 'Calentamiento' : 'Descanso')),
          };
        }
        window.localStorage.removeItem(BH_ACTIVE_TIMER_KEY);
      }
      const legacyRaw = window.localStorage.getItem(BH_REST_TIMER_KEY);
      if (legacyRaw) {
        const legacyEnd = Number(legacyRaw);
        window.localStorage.removeItem(BH_REST_TIMER_KEY);
        if (Number.isFinite(legacyEnd) && legacyEnd > 0 && Date.now() - legacyEnd <= BH_REST_MAX_EXPIRED_MS) {
          const migrated = { endTs: legacyEnd, mode: 'rest', label: 'Descanso' };
          window.localStorage.setItem(BH_ACTIVE_TIMER_KEY, JSON.stringify(migrated));
          return migrated;
        }
      }
      return null;
    } catch {
      return null;
    }
  });
  const restTimerEndTs = activeTimerState?.endTs ?? null;
  const [restNowTs, setRestNowTs] = useState(() => Date.now());
  const audioCtxRef = useRef(null);
  const restAudioRef = useRef(null);
  const lastAlertedTimerEndTsRef = useRef(null);
  const [restSoundMuted, setRestSoundMuted] = useState(() => {
    try {
      return typeof window !== 'undefined' && window.localStorage?.getItem('bh_rest_sound_muted') === '1';
    } catch {
      return false;
    }
  });
  const unlockIosRestAudio = useCallback((playPing = false) => {
    try {
      if (typeof navigator !== 'undefined' && navigator.audioSession) {
        navigator.audioSession.type = 'playback';
      }
    } catch {
      // ignore unsupported audioSession
    }
    try {
      if (typeof window !== 'undefined') {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
            audioCtxRef.current = new AudioCtx();
          }
          if (audioCtxRef.current.state === 'suspended') {
            audioCtxRef.current.resume().catch(() => {});
          }
        }
      }
    } catch {
      // ignore Web Audio unlock failure
    }
    try {
      const audioEl = restAudioRef.current;
      const targetUri = playPing ? TEST_PING_WAV_DATA_URI : SILENT_WAV_DATA_URI;
      if (audioEl && targetUri) {
        audioEl.src = targetUri;
        audioEl.volume = 1;
        audioEl.currentTime = 0;
        const preloadDoneAudio = () => {
          try {
            if (restAudioRef.current && REST_DONE_WAV_DATA_URI) {
              restAudioRef.current.src = REST_DONE_WAV_DATA_URI;
              restAudioRef.current.load();
            }
          } catch {
            // ignore preload failure
          }
        };
        const p = audioEl.play();
        if (p && typeof p.then === 'function') {
          p.then(() => {
            if (playPing) {
              setTimeout(preloadDoneAudio, 130);
            } else {
              preloadDoneAudio();
            }
          }).catch(() => {});
        } else if (!playPing) {
          preloadDoneAudio();
        }
      }
    } catch {
      // ignore HTMLAudio unlock failure
    }
  }, []);
  const toggleRestSoundMuted = useCallback(() => {
    const nextMuted = !restSoundMuted;
    setRestSoundMuted(nextMuted);
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem('bh_rest_sound_muted', nextMuted ? '1' : '0');
      }
    } catch {
      // ignore
    }
    if (!nextMuted) {
      unlockIosRestAudio(true);
    }
  }, [restSoundMuted, unlockIosRestAudio]);
  const [exerciseLoadSummary, setExerciseLoadSummary] = useState({});
  const [loadDrafts, setLoadDrafts] = useState({});
  const [activeExerciseIdx, setActiveExerciseIdx] = useState(0);
  const [showAllExercisesList, setShowAllExercisesList] = useState(false);
  const [activeSupersetPartIdx, setActiveSupersetPartIdx] = useState(0);
  const [workoutRowsByEx, setWorkoutRowsByEx] = useState({});
  const [sessionStartedAt, setSessionStartedAt] = useState(null);
  const [sessionElapsedSecs, setSessionElapsedSecs] = useState(0);
  const [rankSheetInfo, setRankSheetInfo] = useState(null);
  const [savingLoadUid, setSavingLoadUid] = useState('');
  const [sessionPrBadges, setSessionPrBadges] = useState({});
  const [prCelebrationMsg, setPrCelebrationMsg] = useState('');
  const prToastTimerRef = useRef(null);
  const [selectedProgressExercise, setSelectedProgressExercise] = useState(null);
  const [progressHistoryRows, setProgressHistoryRows] = useState([]);
  const [isLoadingProgressHistory, setIsLoadingProgressHistory] = useState(false);
  const [progressChartMetric, setProgressChartMetric] = useState('weight'); // 'weight' | '1rm'
  const [swappedDayExercises, setSwappedDayExercises] = useState({});
  const [coachTipsModalOpen, setCoachTipsModalOpen] = useState(false);
  const [selectedNoticeModal, setSelectedNoticeModal] = useState(null);
  const [selectedNoticePhotoIdx, setSelectedNoticePhotoIdx] = useState(0);
  const noticeSwipeStartXRef = useRef(null);
  const [selectedTechniqueExercise, setSelectedTechniqueExercise] = useState(null);
  const [techniquePrepCountdown, setTechniquePrepCountdown] = useState(null);
  const directWorkoutPhotoInputRef = useRef(null);
  const [isUploadingWorkoutPhoto, setIsUploadingWorkoutPhoto] = useState(false);
  const [workoutPhotoStatusMsg, setWorkoutPhotoStatusMsg] = useState('');

  const startRestTimer = useCallback(
    (seconds, mode = 'rest', label = 'Descanso') => {
      unlockIosRestAudio(false);
      const secs = Math.max(15, Number(seconds) || 90);
      const endTs = Date.now() + secs * 1000;
      lastAlertedTimerEndTsRef.current = null;
      const nextTimer = {
        endTs,
        totalSecs: secs,
        mode: mode === 'warmup' ? 'warmup' : 'rest',
        label: label || (mode === 'warmup' ? 'Calentamiento' : 'Descanso'),
      };
      setActiveTimerState(nextTimer);
      setRestNowTs(Date.now());
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(BH_ACTIVE_TIMER_KEY, JSON.stringify(nextTimer));
          window.localStorage.removeItem(BH_REST_TIMER_KEY);
        }
      } catch {
        // ignore
      }
    },
    [unlockIosRestAudio]
  );

  const extendRestTimer = useCallback((addSecs = 15) => {
    const delta = Math.max(5, Number(addSecs) || 15);
    setActiveTimerState((prev) => {
      if (!prev) return prev;
      const baseEnd = Math.max(Date.now(), Number(prev.endTs) || Date.now());
      const nextTimer = {
        ...prev,
        endTs: baseEnd + delta * 1000,
        totalSecs: (Number(prev.totalSecs) || 90) + delta,
      };
      lastAlertedTimerEndTsRef.current = null;
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(BH_ACTIVE_TIMER_KEY, JSON.stringify(nextTimer));
        }
      } catch {
        // ignore
      }
      return nextTimer;
    });
    setRestNowTs(Date.now());
  }, []);

  const stopRestTimer = useCallback(() => {
    lastAlertedTimerEndTsRef.current = null;
    setActiveTimerState(null);
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(BH_ACTIVE_TIMER_KEY);
        window.localStorage.removeItem(BH_REST_TIMER_KEY);
      }
    } catch {
      // ignore
    }
  }, []);

  const handleSelectRestDuration = useCallback(
    (secs) => {
      unlockIosRestAudio(false);
      setRestDurationSecs(secs);
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(BH_REST_DURATION_KEY, String(secs));
        }
      } catch {
        // ignore
      }
      if (activeTimerState && activeTimerState.mode === 'rest') {
        startRestTimer(secs, 'rest', 'Descanso');
      }
    },
    [activeTimerState, startRestTimer, unlockIosRestAudio]
  );

  useEffect(() => {
    if (restTimerEndTs === null) return undefined;
    const syncRestClock = () => {
      const now = Date.now();
      if (now - restTimerEndTs > BH_REST_MAX_EXPIRED_MS) {
        stopRestTimer();
        return;
      }
      setRestNowTs(now);
    };
    syncRestClock();
    const t = setInterval(syncRestClock, 500);
    const onVisibility = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        syncRestClock();
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibility);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', syncRestClock);
    }
    return () => {
      clearInterval(t);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibility);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', syncRestClock);
      }
    };
  }, [restTimerEndTs, stopRestTimer]);

  useEffect(() => {
    if (
      restTimerEndTs !== null &&
      restNowTs >= restTimerEndTs &&
      lastAlertedTimerEndTsRef.current !== restTimerEndTs
    ) {
      lastAlertedTimerEndTsRef.current = restTimerEndTs;
      if (!restSoundMuted) {
        playRestFinishedCue(audioCtxRef, restAudioRef);
      }
    }
  }, [restTimerEndTs, restNowTs, restSoundMuted]);

  useEffect(() => {
    if (techniquePrepCountdown === null || techniquePrepCountdown <= 0) return undefined;
    const t = setTimeout(() => {
      setTechniquePrepCountdown((prev) => (prev === null || prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearTimeout(t);
  }, [techniquePrepCountdown]);

  const [athleticWizardOpen, setAthleticWizardOpen] = useState(false);
  const [athleticStep, setAthleticStep] = useState(1);
  const [onboardingDismissed, setOnboardingDismissed] = useState(false);
  const [formDiscipline, setFormDiscipline] = useState('bodybuilding');
  const [formSubGoal, setFormSubGoal] = useState('hypertrophy');
  const [formBirthDate, setFormBirthDate] = useState('');
  const [formInjuryZone, setFormInjuryZone] = useState('none');
  const [formInjurySeverity, setFormInjurySeverity] = useState('none');
  const [isSavingAthleticProfile, setIsSavingAthleticProfile] = useState(false);
  const [athleticSaveFeedback, setAthleticSaveFeedback] = useState('');

  const [studentMeasurementsMap, setStudentMeasurementsMap] = useState({});
  const [coachSelectedStudentId, setCoachSelectedStudentId] = useState('');
  const [coachStudentSearch, setCoachStudentSearch] = useState('');
  const [coachEditTab, setCoachEditTab] = useState('perfil'); // 'perfil' | 'rutina'
  const [coachStudentForm, setCoachStudentForm] = useState(null);
  const [coachStudentRoutineDraft, setCoachStudentRoutineDraft] = useState(null);
  const [coachRoutineDayIdx, setCoachRoutineDayIdx] = useState(0);
  const [coachExerciseQuery, setCoachExerciseQuery] = useState('');
  const [coachStudentSaveMsg, setCoachStudentSaveMsg] = useState('');
  const [isSavingCoachStudent, setIsSavingCoachStudent] = useState(false);

  const [whatsappInput, setWhatsappInput] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [authError, setAuthError] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [lockTick, setLockTick] = useState(0);
  const cleanPhoneTyped = useMemo(() => normalizePhone(whatsappInput), [whatsappInput]);
  const liveLockStatus = useMemo(() => {
    if (!cleanPhoneTyped || cleanPhoneTyped.length < 10) {
      return { locked: false, remainingMs: 0 };
    }
    return checkPortalLoginLockout(gymId, cleanPhoneTyped);
  }, [gymId, cleanPhoneTyped, lockTick, authError]);

  useEffect(() => {
    if (!liveLockStatus.locked) return undefined;
    const t = setInterval(() => setLockTick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [liveLockStatus.locked]);

  const [selectedDayKey, setSelectedDayKey] = useState(() => {
    const keys = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
    return keys[new Date().getDay()] || getWeekdayKey();
  });
  const [completedExercises, setCompletedExercises] = useState({});
  const completedExercisesRef = useRef({});
  completedExercisesRef.current = completedExercises;
  const [localRoutineCompletedToday, setLocalRoutineCompletedToday] = useState(false);
  const [completedDayKeysToday, setCompletedDayKeysToday] = useState([]);
  const [reopenedDayKeysToday, setReopenedDayKeysToday] = useState([]);
  const [isCompletingRoutine, setIsCompletingRoutine] = useState(false);
  const [routineCompleteMessage, setRoutineCompleteMessage] = useState('');
  const [qrSubTab, setQrSubTab] = useState('escanear'); // 'escanear' | 'pase'
  const [qrCameraStatus, setQrCameraStatus] = useState('idle'); // 'idle' | 'starting' | 'active' | 'error'
  const qrScannerInstanceRef = useRef(null);
  const qrScannerSessionRef = useRef(0);
  const [scannerStatus, setScannerStatus] = useState('');
  const [scannerError, setScannerError] = useState('');
  const [isSubmittingQrCheckin, setIsSubmittingQrCheckin] = useState(false);
  const [qrScanFeedback, setQrScanFeedback] = useState(null);
  const [routineAdjustmentMode, setRoutineAdjustmentMode] = useState('normal');
  const [advisoryGoal, setAdvisoryGoal] = useState(ADVISORY_GOALS[0]);
  const [freqNote, setFreqNote] = useState('');
  const [freqStatusMsg, setFreqStatusMsg] = useState('');
  const [freqErrorMsg, setFreqErrorMsg] = useState('');
  const [isSubmittingFreq, setIsSubmittingFreq] = useState(false);
  const [lastSubmittedCoachReq, setLastSubmittedCoachReq] = useState(null);
  const [isCoachRequestExpanded, setIsCoachRequestExpanded] = useState(false);
  const [dismissedProgressHint, setDismissedProgressHint] = useState(false);
  const [latestCloudCoachReq, setLatestCloudCoachReq] = useState(null);
  const [remoteCoaches, setRemoteCoaches] = useState([]);
  const [remoteAnnouncements, setRemoteAnnouncements] = useState([]);
  const [remoteExercises, setRemoteExercises] = useState([]);
  const remoteExerciseByKey = useMemo(() => {
    const byId = new Map();
    const byName = new Map();
    (Array.isArray(remoteExercises) ? remoteExercises : []).forEach((re) => {
      if (!re) return;
      if (re.id) byId.set(String(re.id), re);
      if (re.name) byName.set(normalizeText(re.name), re);
    });
    return { byId, byName };
  }, [remoteExercises]);

  useEffect(() => {
    if (!sessionStartedAt) return undefined;
    const tick = setInterval(() => {
      setSessionElapsedSecs(Math.max(0, Math.floor((Date.now() - sessionStartedAt) / 1000)));
    }, 1000);
    return () => clearInterval(tick);
  }, [sessionStartedAt]);

  useEffect(() => {
    setActiveExerciseIdx(0);
    setActiveSupersetPartIdx(0);
  }, [selectedDayKey]);
  const [isSavingExternalWorkout, setIsSavingExternalWorkout] = useState(false);
  const [externalWorkoutMsg, setExternalWorkoutMsg] = useState('');
  const [ownRoutineMode, setOwnRoutineMode] = useState(false);
  const [workoutViewState, setWorkoutViewState] = useState('preview'); // 'preview' | 'active'
  const [warmupExpandedInFocus, setWarmupExpandedInFocus] = useState(false);
  const [stretchExpandedInFocus, setStretchExpandedInFocus] = useState(false);
  const [balanceExpandedInCreator, setBalanceExpandedInCreator] = useState(true);
  const [supersetNoticeMsg, setSupersetNoticeMsg] = useState('');
  const [rankBodyView, setRankBodyView] = useState('frontal'); // 'frontal' | 'posterior'
  const [activeWorkoutContext, setActiveWorkoutContext] = useState(null);
  const [workoutConflictPrompt, setWorkoutConflictPrompt] = useState(null);
  const [customTemplates, setCustomTemplates] = useState([]);
  const [templateModalState, setTemplateModalState] = useState(null);
  const [isSavingTemplate, setIsSavingTemplate] = useState(false);
  const [templateMenuOpenId, setTemplateMenuOpenId] = useState(null);
  const [activeCustomTemplateId, setActiveCustomTemplateId] = useState('');
  const [selectedRankZone, setSelectedRankZone] = useState('Pecho');
  const [planCooldownNotice, setPlanCooldownNotice] = useState('');
  const [customWeekSchedule, setCustomWeekSchedule] = useState({});
  const [useCustomWeek, setUseCustomWeek] = useState(false);
  const [editingWeekDayKey, setEditingWeekDayKey] = useState(null);
  const [showWeekTemplatePicker, setShowWeekTemplatePicker] = useState(false);
  const [plantillasCatalogTab, setPlantillasCatalogTab] = useState('planes');
  const [plantillasSearchQuery, setPlantillasSearchQuery] = useState('');
  const [plantillasDaysFilter, setPlantillasDaysFilter] = useState('todos');
  const [plantillasFocusFilter, setPlantillasFocusFilter] = useState('todos');
  const [expandedWeeklyPlanId, setExpandedWeeklyPlanId] = useState(null);
  const [assignMenuTplId, setAssignMenuTplId] = useState(null);
  const [plantillasToastMsg, setPlantillasToastMsg] = useState('');
  const [plantillasErrorMsg, setPlantillasErrorMsg] = useState('');
  const [todayOverrideWorkout, setTodayOverrideWorkout] = useState(null);
  const [todaySwapModalOpen, setTodaySwapModalOpen] = useState(false);
  const [pushUiState, setPushUiState] = useState({
    supported: false,
    isIosSafariPrompt: false,
    isSubscribed: false,
    checked: false,
  });
  const [isSubscribingPush, setIsSubscribingPush] = useState(false);
  const [pushErrorMsg, setPushErrorMsg] = useState('');
  const [pushSuccessMsg, setPushSuccessMsg] = useState('');
  const [cloudBranding, setCloudBranding] = useState(() =>
    loadCachedGymBranding(tenantSlug || gymConfig?.gym_id || 'default')
  );
  const tenantBrandName = resolveTenantBrandName(
    cloudBranding?.gym_name,
    remoteGym?.nombreGym,
    remoteGym?.name,
    gymConfig?.nombreGym
  );
  const [selectedCoachId, setSelectedCoachId] = useState('');
  const [autoClosedIncompleteDate, setAutoClosedIncompleteDate] = useState('');
  const [restDayFeedback, setRestDayFeedback] = useState('');
  const [streakRoulettes, setStreakRoulettes] = useState(() =>
    Array.isArray(gymState?.streakRoulettes) ? gymState.streakRoulettes : []
  );
  const [memberVouchers, setMemberVouchers] = useState([]);
  const [exitFeedback, setExitFeedback] = useState('');

  // Payment notice form state
  const [showNoticeForm, setShowNoticeForm] = useState(false);
  const [cuandoPaga, setCuandoPaga] = useState('Hoy');
  const [horaLlegada, setHoraLlegada] = useState('18:00');
  const [metodoPago, setMetodoPago] = useState('Efectivo');
  const [gymSchedules, setGymSchedules] = useState(() =>
    normalizeGymSchedules(gymConfig?.schedules, gymConfig?.diasApertura, gymConfig?.horarioOperacion)
  );
  const [membershipPlans, setMembershipPlans] = useState(() =>
    normalizeMembershipPlans(gymConfig?.membershipPlans, gymConfig?.preciosPlanes)
  );
  const [tarifaNotice, setTarifaNotice] = useState('Mensualidad');
  const [noticeMessage, setNoticeMessage] = useState('');
  const [noticeError, setNoticeError] = useState('');
  const [isSendingNotice, setIsSendingNotice] = useState(false);
  const [confirmingCancelNoticeId, setConfirmingCancelNoticeId] = useState(null);
  const [isCancellingNotice, setIsCancellingNotice] = useState(false);
  const [missedWorkoutChoice, setMissedWorkoutChoice] = useState('seguir');
  const [missedWorkoutConfirmedDate, setMissedWorkoutConfirmedDate] = useState('');
  const [missedConfirmFeedback, setMissedConfirmFeedback] = useState('');

  // Daily weight & body measurements state (public.member_measurements)
  const [remoteMeasurements, setRemoteMeasurements] = useState([]);
  const [weightInput, setWeightInput] = useState('');
  const [heightInput, setHeightInput] = useState('');
  const [bicepsInput, setBicepsInput] = useState('');
  const [chestInput, setChestInput] = useState('');
  const [waistInput, setWaistInput] = useState('');
  const [thighInput, setThighInput] = useState('');
  const [weightMessage, setWeightMessage] = useState('');
  const [weightError, setWeightError] = useState('');
  const [isSavingWeight, setIsSavingWeight] = useState(false);
  const [showMeasurementsForm, setShowMeasurementsForm] = useState(false);
  const [weightRange, setWeightRange] = useState('mes'); // 'semana' | 'mes' | 'todo'
  const [strengthRange, setStrengthRange] = useState('mes'); // 'semana' | 'mes' | 'todo'
  const [selectedStrengthExercise, setSelectedStrengthExercise] = useState('');
  const [strengthHistoryRows, setStrengthHistoryRows] = useState([]);
  const [isLoadingStrengthHistory, setIsLoadingStrengthHistory] = useState(false);

  // Buzón de Quejas y Sugerencias (solo socios, sin reporte de máquinas)
  const [feedbackCategory, setFeedbackCategory] = useState('Sugerencia');
  const [feedbackAnonymous, setFeedbackAnonymous] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState('');
  const [isSubmittingFeedback, setIsSubmittingFeedback] = useState(false);
  const [feedbackStatusMsg, setFeedbackStatusMsg] = useState('');
  const [feedbackErrorMsg, setFeedbackErrorMsg] = useState('');

  // Consulta directa a Supabase y suscripción Realtime (`mobile-gym-realtime`) sin pintar caché viejo
  useEffect(() => {
    const activeSession = portalSession || loadPortalSession();
    if (!activeSession?.memberId) {
      setIsLoadingPortalData(false);
      return undefined;
    }

    if (!sessionMemberId) {
      setSessionMemberId(activeSession.memberId);
    }

    if (!isOfflineEffective && isSupabaseConfigured()) {
      const targetGymId = activeSession.gym_id || gymId;
      let active = true;
      let lastRoutineRefreshAt = 0;

      const syncMemberRoutineStateFromCloud = () => {
        fetchMemberEffectiveRoutineFromCloud(activeSession.memberId, targetGymId)
          .then((rRes) => {
            if (!active || !rRes?.ok) return;
            setRemoteMemberRoutine(rRes.routine || null);
            if (Array.isArray(rRes.allRoutines)) {
              setRemoteMemberRoutinesList(rRes.allRoutines);
            }
            const nextRoutineId =
              rRes.routine && !rRes.routine.is_general ? String(rRes.routine.id || '') : '';
            setSelectedMemberRoutineId((prevId) =>
              prevId !== nextRoutineId ? nextRoutineId : prevId
            );
          })
          .catch(() => {});
      };

      const handleRoutineResumeSync = () => {
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
        const now = Date.now();
        if (now - lastRoutineRefreshAt < 5000) return;
        lastRoutineRefreshAt = now;
        syncMemberRoutineStateFromCloud();
      };

      const handleVisibilityChange = () => {
        if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
          handleRoutineResumeSync();
        }
      };

      if (typeof window !== 'undefined') {
        window.addEventListener('focus', handleRoutineResumeSync);
      }
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', handleVisibilityChange);
      }

      setCloudRoutinesLoaded(false);
      setIsLoadingPortalData((prev) => prev || !remoteMember);

      fetchLiveMemberPortalSnapshot({
        memberId: activeSession.memberId,
        gymId: targetGymId,
      })
        .then((snapshot) => {
          if (!active) return;
          if (snapshot?.ok) {
            setGymSchedules(snapshot.schedules || []);
            setMembershipPlans(snapshot.plans || []);
            setStreakRoulettes(snapshot.streakRoulettes || []);
            setRemoteCoaches(snapshot.coaches || []);
            setRemoteMachines(snapshot.machines || []);
            setRemoteExercises(snapshot.gymExercises || []);
            setRemoteAnnouncements(snapshot.announcements || []);
            setRemoteMeasurements(snapshot.memberMeasurements || []);
            setRemoteMemberRoutine(snapshot.memberRoutine || null);
            fetchMemberEffectiveRoutineFromCloud(activeSession.memberId, targetGymId)
              .then((rRes) => {
                if (active && rRes?.ok && Array.isArray(rRes.allRoutines)) {
                  setRemoteMemberRoutinesList(rRes.allRoutines);
                }
              })
              .catch(() => {})
              .finally(() => {
                if (active) setCloudRoutinesLoaded(true);
              });
            fetchMemberRecentWorkoutSessionsFromCloud(activeSession.memberId, 14)
              .then((wsRes) => {
                if (active && wsRes?.ok && Array.isArray(wsRes.sessions)) {
                  setMemberRecentWorkoutSessions(wsRes.sessions);
                }
              })
              .catch(() => {});
            setLatestCloudCoachReq(snapshot.latestCoachRequest || null);
            if (Array.isArray(snapshot.coachRequests)) {
              setRemoteFrequencyRequests(snapshot.coachRequests);
            }
            if (snapshot.gymRecord) {
              setRemoteGym(snapshot.gymRecord);
            }
            setRemoteMembersPool(snapshot.members || []);
            setRemoteAccessLogs(snapshot.accessLogs || []);

            const freshMe = (snapshot.members || []).find((m) => m.id === activeSession.memberId);
            if (freshMe) {
              const sanitized = sanitizeMemberForClientPortal(enrichMember(freshMe));
              setRemoteMember(sanitized);
            }
          } else {
            setCloudRoutinesLoaded(true);
          }
        })
        .catch(() => {
          // Mantener intento limpio sin inyectar datos ficticios
          if (active) setCloudRoutinesLoaded(true);
        })
        .finally(() => {
          if (active) setIsLoadingPortalData(false);
        });

      const unsubRealtime = subscribeRealtimeMemberPortal(
        targetGymId,
        (evt) => {
        if (!active || !evt) return;
        const { table, eventType, newRow, oldRow, hydratedMember, hydratedCheckin } = evt;

        if (table === 'members') {
          if (eventType === 'DELETE' && oldRow?.id) {
            setRemoteMembersPool((prev) => (prev || []).filter((m) => m.id !== oldRow.id));
            return;
          }
          if (hydratedMember?.id) {
            setRemoteMembersPool((prev) => {
              const list = Array.isArray(prev) ? prev : [];
              const exists = list.some((m) => m.id === hydratedMember.id);
              return exists
                ? list.map((m) => (m.id === hydratedMember.id ? hydratedMember : m))
                : [hydratedMember, ...list];
            });
            if (hydratedMember.id === activeSession.memberId) {
              const sanitized = sanitizeMemberForClientPortal(enrichMember(hydratedMember));
              setRemoteMember(sanitized);
            }
          }
          return;
        }

        if (table === 'checkins') {
          if (eventType === 'DELETE' && oldRow?.id) {
            setRemoteAccessLogs((prev) => (prev || []).filter((l) => l.id !== oldRow.id));
            return;
          }
          if (hydratedCheckin?.id) {
            setRemoteAccessLogs((prev) => {
              const list = Array.isArray(prev) ? prev : [];
              if (list.some((l) => l.id === hydratedCheckin.id)) {
                return list.map((l) => (l.id === hydratedCheckin.id ? hydratedCheckin : l));
              }
              return [hydratedCheckin, ...list];
            });
          }
          return;
        }

        if (table === 'streak_roulettes') {
          if (eventType === 'DELETE' && oldRow?.id) {
            setStreakRoulettes((prev) => (prev || []).filter((r) => r.id !== oldRow.id));
          } else if (newRow?.id) {
            setStreakRoulettes((prev) => {
              const list = Array.isArray(prev) ? prev : [];
              const exists = list.some((r) => r.id === newRow.id);
              return exists
                ? list.map((r) => (r.id === newRow.id ? newRow : r))
                : [...list, newRow];
            });
          }
          return;
        }

        if (table === 'gym_coaches') {
          fetchCoachesFromCloud(targetGymId, { activeOnly: true }).then((coachesRes) => {
            if (active && coachesRes?.ok && Array.isArray(coachesRes.coaches)) {
              setRemoteCoaches(coachesRes.coaches);
            }
          });
          return;
        }

        if (table === 'member_routines') {
          syncMemberRoutineStateFromCloud();
          return;
        }

        if (table === 'coach_requests') {
          Promise.all([
            fetchCoachRequestsFromCloud(targetGymId),
            fetchLatestMemberCoachRequestFromCloud({
              memberId: activeSession.memberId,
              gymId: targetGymId,
            }),
          ]).then(([reqsRes, latestReqRes]) => {
            if (!active) return;
            if (reqsRes?.ok && Array.isArray(reqsRes.requests)) {
              setRemoteFrequencyRequests(reqsRes.requests);
            }
            if (latestReqRes?.latestRequest) {
              setLatestCloudCoachReq(latestReqRes.latestRequest);
            }
          });
          return;
        }

        if (table === 'announcements') {
          if (eventType === 'DELETE' && oldRow?.id) {
            setRemoteAnnouncements((prev) => (prev || []).filter((a) => a.id !== oldRow.id));
          } else {
            fetchAnnouncementsFromCloud(targetGymId, { activeOnly: true }).then((annRes) => {
              if (active && annRes?.ok && Array.isArray(annRes.announcements)) {
                setRemoteAnnouncements(annRes.announcements);
              }
            });
          }
        }
      }, activeSession.memberId);

      return () => {
        active = false;
        unsubRealtime();
        if (typeof window !== 'undefined') {
          window.removeEventListener('focus', handleRoutineResumeSync);
        }
        if (typeof document !== 'undefined') {
          document.removeEventListener('visibilitychange', handleVisibilityChange);
        }
      };
    }

    if (!remoteMember && activeSession.memberSnapshot) {
      setRemoteMember(sanitizeMemberForClientPortal(activeSession.memberSnapshot));
    }

    if (activeSession.portalToken && !isOfflineEffective && hasRemoteBackendApi()) {
      let active = true;
      setIsLoadingPortalData(true);
      backendSync
        .portalMe(activeSession.portalToken, gymId)
        .then((res) => {
          if (!active || !res?.ok || !res.member) return;
          setRemoteMember(sanitizeMemberForClientPortal(res.member));
          if (res.gym) setRemoteGym(res.gym);
          if (res.attendanceSummary) setRemoteAttendance(res.attendanceSummary);
          if (Array.isArray(res.paymentNotices)) setRemoteNotices(res.paymentNotices);
          if (Array.isArray(res.frequencyRequests)) setRemoteFrequencyRequests(res.frequencyRequests);
        })
        .catch(() => {
          // Mantener sesión estable
        })
        .finally(() => {
          if (active) setIsLoadingPortalData(false);
        });
      return () => {
        active = false;
      };
    }
    setIsLoadingPortalData(false);
    return undefined;
  }, [gymId, isOfflineEffective, sessionMemberId]);

  const rawMember = useMemo(() => {
    if (!sessionMemberId) return null;
    if (hasCloudPortal) {
      if (remoteMember && remoteMember.id === sessionMemberId) {
        return sanitizeMemberForClientPortal(remoteMember);
      }
      const cloudHit = remoteMembersPool.find((m) => m.id === sessionMemberId);
      if (cloudHit) {
        return sanitizeMemberForClientPortal(enrichMember(cloudHit));
      }
      if (isLoadingPortalData) return null;
      return portalSession?.memberSnapshot?.id === sessionMemberId
        ? sanitizeMemberForClientPortal(portalSession.memberSnapshot)
        : null;
    }
    const localHit = membersList.find((m) => m.id === sessionMemberId);
    if (localHit) {
      const sanitizedLocal = sanitizeMemberForClientPortal(enrichMember(localHit));
      return remoteMember && remoteMember.id === sessionMemberId
        ? { ...remoteMember, ...sanitizedLocal }
        : sanitizedLocal;
    }
    if (remoteMember && remoteMember.id === sessionMemberId) {
      return sanitizeMemberForClientPortal(remoteMember);
    }
    if (portalSession?.memberSnapshot?.id === sessionMemberId) {
      return sanitizeMemberForClientPortal(portalSession.memberSnapshot);
    }
    return null;
  }, [
    hasCloudPortal,
    isLoadingPortalData,
    membersList,
    sessionMemberId,
    portalSession,
    remoteMember,
    remoteMembersPool,
  ]);
  const member = useMemo(() => (rawMember ? enrichMember(rawMember) : null), [rawMember]);
  const athleticProfile = useMemo(
    () => resolveSafeAthleticProfile(rawMember || member || {}),
    [rawMember, member]
  );

  useEffect(() => {
    if (!member?.id) return;
    setFormDiscipline(athleticProfile.discipline);
    setFormSubGoal(athleticProfile.subGoal);
    setFormBirthDate(athleticProfile.birthDate || '');
    setFormInjuryZone(athleticProfile.injuryZone);
    setFormInjurySeverity(athleticProfile.injurySeverity);
  }, [
    member?.id,
    athleticProfile.discipline,
    athleticProfile.subGoal,
    athleticProfile.birthDate,
    athleticProfile.experienceLevel,
    athleticProfile.injuryZone,
    athleticProfile.injurySeverity,
  ]);

  useEffect(() => {
    if (!member?.id || !hasCloudPortal) {
      setMemberVouchers([]);
      return undefined;
    }
    let active = true;
    fetchMemberSeasonVouchersFromCloud(member?.gym_id || gymId || 'default', member.id).then(
      (res) => {
        if (active && res?.ok && Array.isArray(res.vouchers)) {
          setMemberVouchers(res.vouchers);
        }
      }
    );
    return () => {
      active = false;
    };
  }, [member?.id, member?.gym_id, gymId, hasCloudPortal]);

  const todayISO = getMexicoDateString();
  useEffect(() => {
    if (!member?.id) {
      setExerciseLoadSummary({});
      return undefined;
    }
    const cacheKey = `bh_ex_summary_${member.id}`;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const cachedRaw = window.localStorage.getItem(cacheKey);
        if (cachedRaw) {
          const parsed = JSON.parse(cachedRaw);
          if (parsed && typeof parsed === 'object') {
            setExerciseLoadSummary(parsed);
          }
        }
      }
    } catch {
      // ignore corrupted local cache
    }
    if (!hasCloudPortal) return undefined;
    let active = true;
    fetchMemberExerciseSummaryRpc(member?.gym_id || gymId, member.id).then((res) => {
      if (!active || !res?.ok || !res.summary) return;
      setExerciseLoadSummary(res.summary);
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(cacheKey, JSON.stringify(res.summary));
        }
      } catch {
        // ignore storage quota errors
      }
    });
    return () => {
      active = false;
    };
  }, [member?.id, member?.gym_id, gymId, hasCloudPortal]);

  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const confirmed = window.localStorage.getItem(
          `bh_missed_confirmed_${member?.id || 'guest'}`
        );
        setMissedWorkoutConfirmedDate(confirmed || '');
      }
    } catch {
      setMissedWorkoutConfirmedDate('');
    }
  }, [member?.id]);

  useEffect(() => {
    if (!member?.id) return;
    if (typeof window !== 'undefined' && window.localStorage) {
      const doneKey = `gymflow_portal_done_${member.id}_${todayISO}`;
      const adjKey = `gymflow_portal_adj_${member.id}_${todayISO}`;
      try {
        const parsed = JSON.parse(window.localStorage.getItem(doneKey) || '{}');
        const safeParsed = parsed && typeof parsed === 'object' ? parsed : {};
        completedExercisesRef.current = safeParsed;
        setCompletedExercises(safeParsed);
      } catch {
        completedExercisesRef.current = {};
        setCompletedExercises({});
      }
      try {
        const savedAdj = window.localStorage.getItem(adjKey);
        setRoutineAdjustmentMode(savedAdj === 'recuperar' ? 'recuperar' : 'normal');
        setMissedWorkoutChoice(savedAdj === 'recuperar' ? 'recuperar' : 'seguir');
      } catch {
        setRoutineAdjustmentMode('normal');
        setMissedWorkoutChoice('seguir');
      }
    }
    const histArr = Array.isArray(member?.pesoHistorial ?? member?.weight_history)
      ? member?.pesoHistorial ?? member?.weight_history
      : [];
    const latestHist = histArr.length > 0 ? histArr[histArr.length - 1] : null;
    const latestCloudMeas =
      Array.isArray(remoteMeasurements) && remoteMeasurements.length > 0
        ? remoteMeasurements[remoteMeasurements.length - 1]
        : null;
    const todayWeight = histArr.find((w) => w?.fecha === todayISO) || null;
    const resolvedWeight =
      latestCloudMeas?.weight_kg ?? todayWeight?.pesoKg ?? latestHist?.pesoKg ?? null;
    setWeightInput(resolvedWeight !== null && Number(resolvedWeight) > 0 ? String(resolvedWeight) : '');
    const initHeight =
      latestCloudMeas?.height_cm ?? member?.estaturaCm ?? todayWeight?.estaturaCm ?? latestHist?.estaturaCm ?? null;
    setHeightInput(initHeight !== null && Number(initHeight) > 0 ? String(initHeight) : '');
    setBicepsInput(
      latestCloudMeas?.biceps_cm != null && Number(latestCloudMeas.biceps_cm) > 0
        ? String(latestCloudMeas.biceps_cm)
        : ''
    );
    setChestInput(
      latestCloudMeas?.chest_cm != null && Number(latestCloudMeas.chest_cm) > 0
        ? String(latestCloudMeas.chest_cm)
        : ''
    );
    setWaistInput(
      latestCloudMeas?.waist_cm != null && Number(latestCloudMeas.waist_cm) > 0
        ? String(latestCloudMeas.waist_cm)
        : ''
    );
    setThighInput(
      latestCloudMeas?.thigh_cm != null && Number(latestCloudMeas.thigh_cm) > 0
        ? String(latestCloudMeas.thigh_cm)
        : ''
    );
    try {
      const bhDone =
        typeof window !== 'undefined' && window.localStorage
          ? window.localStorage.getItem(`${BH_WORKOUT_DONE_PREFIX}${member?.id}_${todayISO}`)
          : '';
      const storedDone =
        typeof window !== 'undefined' && window.localStorage
          ? window.localStorage.getItem(`gymflow_portal_routine_done_${member?.id}_${todayISO}`)
          : '';
      let storedDayKeys = [];
      if (typeof window !== 'undefined' && window.localStorage && member?.id) {
        const rawKeys = window.localStorage.getItem(
          `gymflow_portal_routine_done_keys_${member.id}_${todayISO}`
        );
        if (rawKeys) {
          const parsedKeys = JSON.parse(rawKeys);
          if (Array.isArray(parsedKeys)) {
            storedDayKeys = parsedKeys;
          }
        }
      }
      const cloudDayEntry = member?.routine?.completedDays?.[todayISO];
      const cloudDone = cloudDayEntry?.status === 'completed';
      const cloudDayKeys = [
        ...(Array.isArray(cloudDayEntry?.completedDayKeys) ? cloudDayEntry.completedDayKeys : []),
        ...(cloudDone && cloudDayEntry?.dayKey ? [cloudDayEntry.dayKey] : []),
      ];
      const mergedKeys = Array.from(
        new Set(
          [...storedDayKeys, ...cloudDayKeys]
            .map((k) => String(k || '').trim())
            .filter(Boolean)
        )
      );
      setCompletedDayKeysToday(mergedKeys);
      setLocalRoutineCompletedToday(
        Boolean(bhDone === '1' || storedDone === '1' || cloudDone || mergedKeys.length > 0)
      );
    } catch {
      const cloudDayEntry = member?.routine?.completedDays?.[todayISO];
      const cloudDone = cloudDayEntry?.status === 'completed';
      const cloudDayKeys = Array.from(
        new Set(
          [
            ...(Array.isArray(cloudDayEntry?.completedDayKeys) ? cloudDayEntry.completedDayKeys : []),
            ...(cloudDone && cloudDayEntry?.dayKey ? [cloudDayEntry.dayKey] : []),
          ]
            .map((k) => String(k || '').trim())
            .filter(Boolean)
        )
      );
      setCompletedDayKeysToday(cloudDayKeys);
      setLocalRoutineCompletedToday(Boolean(cloudDone || cloudDayKeys.length > 0));
    }
  }, [member?.id, member?.estaturaCm, member?.pesoHistorial, member?.weight_history, member?.routine, remoteMeasurements, todayISO]);

  useEffect(() => {
    if (!member?.id) {
      setCustomTemplates([]);
      setCustomWeekSchedule({});
      setUseCustomWeek(false);
      return;
    }
    const cloudTpls = Array.isArray(member?.routine?.customTemplates)
      ? member.routine.customTemplates
      : null;
    const cloudWeekSchedule =
      member?.routine?.customWeekSchedule &&
      typeof member.routine.customWeekSchedule === 'object' &&
      !Array.isArray(member.routine.customWeekSchedule)
        ? member.routine.customWeekSchedule
        : null;
    const cloudUseCustomWeek =
      typeof member?.routine?.useCustomWeek === 'boolean'
        ? member.routine.useCustomWeek
        : null;

    let localTpls = [];
    let localWeekSchedule = {};
    let localUseCustomWeek = false;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(`bh_custom_templates_${member.id}`);
        const parsed = raw ? JSON.parse(raw) : [];
        if (Array.isArray(parsed)) localTpls = parsed;

        const rawWeek = window.localStorage.getItem(`bh_custom_week_schedule_${member.id}`);
        const parsedWeek = rawWeek ? JSON.parse(rawWeek) : {};
        if (parsedWeek && typeof parsedWeek === 'object' && !Array.isArray(parsedWeek)) {
          localWeekSchedule = parsedWeek;
        }

        const rawUseWeek = window.localStorage.getItem(`bh_use_custom_week_${member.id}`);
        if (rawUseWeek === 'true' || rawUseWeek === 'false') {
          localUseCustomWeek = rawUseWeek === 'true';
        }
      }
    } catch {
      // ignore
    }
    const chosen = cloudTpls !== null ? cloudTpls : localTpls;
    const chosenSchedule = cloudWeekSchedule !== null ? cloudWeekSchedule : localWeekSchedule;
    const chosenUseWeek = cloudUseCustomWeek !== null ? cloudUseCustomWeek : localUseCustomWeek;

    setCustomTemplates(chosen);
    setCustomWeekSchedule(chosenSchedule);
    setUseCustomWeek(chosenUseWeek);

    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        if (cloudTpls !== null) {
          window.localStorage.setItem(`bh_custom_templates_${member.id}`, JSON.stringify(cloudTpls));
        }
        if (cloudWeekSchedule !== null) {
          window.localStorage.setItem(
            `bh_custom_week_schedule_${member.id}`,
            JSON.stringify(cloudWeekSchedule)
          );
        }
        if (cloudUseCustomWeek !== null) {
          window.localStorage.setItem(
            `bh_use_custom_week_${member.id}`,
            String(cloudUseCustomWeek)
          );
        }
      }
    } catch {
      // ignore
    }
  }, [
    member?.id,
    member?.routine?.customTemplates,
    member?.routine?.customWeekSchedule,
    member?.routine?.useCustomWeek,
  ]);

  useEffect(() => {
    if (!member?.id || !todayISO) {
      setTodayOverrideWorkout(null);
      return;
    }
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(
          `bh_today_workout_override_${member.id}_${todayISO}`
        );
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.dateISO === todayISO) {
            setTodayOverrideWorkout(parsed);
            return;
          }
        }
      }
    } catch {
      // ignore storage errors
    }
    setTodayOverrideWorkout(null);
  }, [member?.id, todayISO]);

  const workoutProgressStatus = useMemo(
    () =>
      analyzeWorkoutProgressAndStaleSessions({
        member: rawMember || member,
        accessLogs: effectiveAccessLogsList,
      }),
    [rawMember, member, effectiveAccessLogsList]
  );

  // Cerrar automáticamente rutinas abiertas de días anteriores como "Incompleta" para no sumar racha falsa
  useEffect(() => {
    if (!member?.id || !rawMember) return;
    const localStaleDates = [];
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const prefix = `gymflow_portal_done_${member.id}_`;
        for (let i = 0; i < window.localStorage.length; i += 1) {
          const k = window.localStorage.key(i);
          if (!k || !k.startsWith(prefix)) continue;
          const datePart = k.slice(prefix.length).slice(0, 10);
          if (/^\d{4}-\d{2}-\d{2}$/.test(datePart) && datePart < todayISO) {
            const wasDone = window.localStorage.getItem(`gymflow_portal_routine_done_${member.id}_${datePart}`) === '1';
            if (!wasDone) localStaleDates.push(datePart);
          }
        }
      }
    } catch {
      // ignore localStorage scan errors
    }

    const combinedStale = [
      ...new Set([...(workoutProgressStatus?.staleIncompleteDates || []), ...localStaleDates]),
    ].sort();
    if (combinedStale.length === 0) return;

    const patchedRoutine = buildAutoClosedIncompleteRoutine(
      rawMember.routine ?? rawMember.rutinaSemanal,
      combinedStale,
      todayISO
    );
    if (!patchedRoutine) return;

    setAutoClosedIncompleteDate(combinedStale[combinedStale.length - 1]);
    const nextMember = sanitizeMemberForClientPortal({
      ...rawMember,
      routine: patchedRoutine,
    });
    setRemoteMember(nextMember);
    if (portalSession && nextMember) {
      savePortalSession({ ...portalSession, memberSnapshot: nextMember });
    }
    if (isSupabaseConfigured()) {
      autoCloseStaleMemberRoutineInCloud({
        memberId: member.id,
        gymId,
        routine: patchedRoutine,
      }).catch(() => {});
    }
  }, [member?.id, todayISO, workoutProgressStatus?.staleIncompleteDates?.join(',')]);

  // Escáner de cámara trasera en Tab 1 ("Escanear QR del Gym")
  const handleProcessGymQrCode = React.useCallback(
    async (decodedText) => {
      if (!member?.id || isSubmittingQrCheckin) return;
      const cleanRaw = String(decodedText || '').trim();
      if (!cleanRaw) return;
      setIsSubmittingQrCheckin(true);
      setScannerError('');
      try {
        const res = await registerMemberQrCheckinInCloud({
          memberId: member.id,
          memberName: member.nombre || member.name || 'Socio',
          gymId: member.gym_id || gymId || 'default',
          dateISO: todayISO,
          memberSnapshot: rawMember || member,
        });
        setQrScanFeedback({
          ok: Boolean(res?.ok),
          message: res?.message || 'Asistencia procesada.',
        });
        if (res?.ok && !res.alreadyCheckedIn && res.checkin) {
          setRemoteAccessLogs((prev) => [
            {
              id: res.checkin.id,
              gym_id: res.checkin.gym_id,
              memberId: member.id,
              nombre: member.nombre || 'Socio',
              tipo: 'entrada',
              metodo: 'QR Monitor Recepción',
              permitido: true,
              motivo: 'Acceso concedido',
              fecha: todayISO,
              hora: new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' }),
            },
            ...(prev || []),
          ]);
        }
      } catch (err) {
        setQrScanFeedback({
          ok: false,
          message: err?.message || 'No se pudo registrar la asistencia con QR.',
        });
      } finally {
        setIsSubmittingQrCheckin(false);
      }
    },
    [member, rawMember, gymId, todayISO, isSubmittingQrCheckin]
  );

  const stopQrCamera = useCallback(async () => {
    qrScannerSessionRef.current += 1;
    const inst = qrScannerInstanceRef.current;
    qrScannerInstanceRef.current = null;
    if (inst) {
      try {
        await inst.stop();
      } catch {
        // ignore if already stopped
      }
      try {
        inst.clear?.();
      } catch {
        // ignore clear error
      }
    }
    if (typeof document !== 'undefined') {
      const readerEl = document.getElementById('jso-member-qr-reader');
      readerEl?.querySelectorAll('video').forEach((video) => {
        const src = video.srcObject;
        if (src && typeof src.getTracks === 'function') {
          src.getTracks().forEach((t) => {
            try {
              t.stop();
            } catch {
              // ignore track stop error
            }
          });
        }
        try {
          video.srcObject = null;
        } catch {
          // ignore
        }
      });
    }
    setQrCameraStatus('idle');
  }, []);

  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      !member?.id ||
      activeTab !== 'qr' ||
      qrSubTab !== 'escanear'
    ) {
      stopQrCamera();
    }
    return () => {
      stopQrCamera();
    };
  }, [member?.id, activeTab, qrSubTab, stopQrCamera]);

  const handleStartQrCamera = useCallback(async () => {
    if (typeof window === 'undefined' || !member?.id) return;

    if (!window.isSecureContext || !navigator?.mediaDevices?.getUserMedia) {
      setScannerError("La cámara requiere conexión segura (HTTPS). Puedes usar 'Mi Pase QR'.");
      setScannerStatus('');
      setQrCameraStatus('error');
      return;
    }

    const sessionId = ++qrScannerSessionRef.current;
    const prevInst = qrScannerInstanceRef.current;
    qrScannerInstanceRef.current = null;
    if (prevInst) {
      try {
        await prevInst.stop();
      } catch {
        // ignore stop error
      }
      try {
        prevInst.clear?.();
      } catch {
        // ignore clear error
      }
    }

    setQrCameraStatus('starting');
    setScannerError('');
    setQrScanFeedback(null);
    setScannerStatus('Iniciando cámara...');

    const isPermissionError = (err) => {
      const text = `${err?.name || ''} ${err?.message || ''} ${String(err || '')}`;
      return /NotAllowed|PermissionDenied|Permission/i.test(text);
    };

    try {
      await new Promise((resolve) => window.requestAnimationFrame(() => resolve()));
      if (qrScannerSessionRef.current !== sessionId) return;

      const container = document.getElementById('jso-member-qr-reader');
      if (!container) {
        setScannerError("No se pudo preparar el visor de cámara. Toca Reintentar o usa 'Mi Pase QR'.");
        setScannerStatus('');
        setQrCameraStatus('error');
        return;
      }

      const { Html5Qrcode } = await import('html5-qrcode');
      if (qrScannerSessionRef.current !== sessionId) return;

      const scanner = new Html5Qrcode('jso-member-qr-reader');
      qrScannerInstanceRef.current = scanner;
      const config = { fps: 10, qrbox: { width: 230, height: 230 }, aspectRatio: 1.0 };

      const onScanSuccess = (decodedText) => {
        if (qrScannerSessionRef.current !== sessionId) return;
        stopQrCamera();
        setScannerStatus('QR detectado · Registrando entrada...');
        handleProcessGymQrCode(decodedText);
      };

      let started = false;
      let lastErr = null;

      // Intento 1: Cámara trasera vía facingMode
      try {
        await scanner.start({ facingMode: 'environment' }, config, onScanSuccess, () => {});
        started = true;
      } catch (err1) {
        lastErr = err1;
      }

      // Intento 2: Enumerar cámaras disponibles con Html5Qrcode.getCameras()
      if (!started && !isPermissionError(lastErr) && qrScannerSessionRef.current === sessionId) {
        try {
          const cameras = await Html5Qrcode.getCameras();
          if (qrScannerSessionRef.current !== sessionId) {
            try {
              scanner.clear?.();
            } catch {
              // ignore
            }
            return;
          }
          if (Array.isArray(cameras) && cameras.length > 0) {
            const backCam =
              cameras.find((c) => /back|rear|environment|trasera/i.test(String(c?.label || ''))) ||
              cameras[0];
            if (backCam?.id) {
              await scanner.start(backCam.id, config, onScanSuccess, () => {});
              started = true;
            }
          }
        } catch (err2) {
          lastErr = err2;
        }
      }

      // Intento 3: Fallback cámara frontal si la trasera no respondió
      if (!started && !isPermissionError(lastErr) && qrScannerSessionRef.current === sessionId) {
        try {
          await scanner.start({ facingMode: 'user' }, config, onScanSuccess, () => {});
          started = true;
        } catch (err3) {
          lastErr = err3;
        }
      }

      if (qrScannerSessionRef.current !== sessionId) {
        if (started) {
          try {
            await scanner.stop();
            scanner.clear?.();
          } catch {
            // ignore
          }
        }
        return;
      }

      if (!started) {
        qrScannerInstanceRef.current = null;
        try {
          await scanner.stop();
        } catch {
          // ignore
        }
        try {
          scanner.clear?.();
        } catch {
          // ignore
        }
        throw lastErr || new Error('CameraStartFailed');
      }

      // Forzar atributos inline requeridos por iOS Safari/PWA para evitar pantalla negra
      const readerEl = document.getElementById('jso-member-qr-reader');
      readerEl?.querySelectorAll('video').forEach((video) => {
        video.setAttribute('playsinline', 'true');
        video.setAttribute('webkit-playsinline', 'true');
        video.muted = true;
        video.play?.().catch(() => {});
      });

      setQrCameraStatus('active');
      setScannerStatus('Apunta la cámara al código QR en el monitor del gimnasio.');
    } catch (err) {
      if (qrScannerSessionRef.current !== sessionId) return;
      const errText = `${err?.name || ''} ${err?.message || ''} ${String(err || '')}`;
      if (isPermissionError(err)) {
        setScannerError(
          'Permiso de cámara denegado. En iPhone ve a Configuración → Safari → Cámara, permite el acceso y toca Reintentar.'
        );
      } else if (/NotReadable|TrackStart/i.test(errText)) {
        setScannerError(
          'La cámara está en uso por otra aplicación. Ciérrala y toca Reintentar.'
        );
      } else if (/NotFound|DevicesNotFound/i.test(errText)) {
        setScannerError(
          "No se encontró cámara disponible en este dispositivo. Usa 'Mi Pase QR'."
        );
      } else {
        setScannerError(
          `No se pudo iniciar la cámara (${err?.name || 'Error'}). Toca Reintentar o usa 'Mi Pase QR'.`
        );
      }
      setScannerStatus('');
      setQrCameraStatus('error');
    }
  }, [member?.id, stopQrCamera, handleProcessGymQrCode]);

  const getExerciseStatus = (ex, dayKey, exIdx) => {
    const hasExplicitName = Boolean(
      ex?.ejercicio || ex?.exercise_name || ex?.name || ex?.machine?.nombre
    );
    const exName = hasExplicitName
      ? resolveExerciseDisplayName(ex)
      : exIdx !== undefined
      ? `Ejercicio ${exIdx + 1}`
      : '';
    const uidKey = ex?.uid || (exIdx !== undefined ? `${dayKey}-${exIdx}` : `${dayKey}-${exName}`);
    const uidVal = completedExercises?.[uidKey];
    if (uidVal === 'hecho' || uidVal === true) return 'hecho';
    if (uidVal === 'saltado') return 'saltado';
    if (uidVal === 'pendiente') return 'pendiente';

    const legacyKeys = [
      ex?.machine?.id,
      exName ? `${dayKey}-${exName}` : '',
    ].filter(Boolean);
    for (const lk of legacyKeys) {
      const legacyVal = completedExercises?.[lk];
      if (legacyVal === 'hecho' || legacyVal === true) return 'hecho';
      if (legacyVal === 'saltado') return 'saltado';
    }

    const fromLogs = (member?.exerciseLogs ?? []).find(
      (item) => item?.fecha === todayISO && item?.diaKey === dayKey && exName && item?.ejercicio === exName
    );
    if (fromLogs?.status === 'hecho' || fromLogs?.status === 'saltado') {
      return fromLogs.status;
    }
    return 'pendiente';
  };

  const openExerciseProgressModal = async (exerciseName, muscle = '') => {
    const cleanName = String(exerciseName || '').trim();
    if (!cleanName || !member?.id) return;
    setSelectedProgressExercise({ name: cleanName, muscle });
    setProgressChartMetric('weight');
    setProgressHistoryRows([]);
    setIsLoadingProgressHistory(true);
    try {
      const res = await fetchMemberExerciseHistoryFromCloud(
        member?.gym_id || gymId,
        member.id,
        cleanName
      );
      if (res?.ok && Array.isArray(res.history)) {
        setProgressHistoryRows(res.history);
      }
    } finally {
      setIsLoadingProgressHistory(false);
    }
  };

  const handleSaveExerciseLoad = async (
    ex,
    uidKey,
    muscleGroup = null,
    overrideDraft = null,
    targetExerciseName = null
  ) => {
    if (!member?.id || !uidKey) return { ok: false };
    const hasExplicitName = Boolean(
      targetExerciseName || ex?.ejercicio || ex?.exercise_name || ex?.name || ex?.machine?.nombre
    );
    const exName = String(
      targetExerciseName || (hasExplicitName ? resolveExerciseDisplayName(ex) : '')
    ).trim();
    if (!exName) return { ok: false };
    const draft = overrideDraft || loadDrafts[uidKey] || {};
    const isBodyweight = isBodyweightExercise(ex, exName);
    const rawKgStr = String(draft.kg ?? '').replace(',', '.').trim();
    const parsedWeightKg = rawKgStr === '' && isBodyweight ? 0 : Number(rawKgStr);
    const parsedReps = Number(String(draft.reps ?? '').trim());
    if (
      !Number.isFinite(parsedWeightKg) ||
      (isBodyweight ? parsedWeightKg < 0 : parsedWeightKg <= 0) ||
      !Number.isFinite(parsedReps) ||
      parsedReps <= 0
    ) {
      return { ok: false, invalid: true };
    }
    if (savingLoadUid === uidKey) return { ok: false };

    const weightKg = Math.min(1500, Math.max(0, parsedWeightKg || 0));
    const repsNum = Math.min(500, Math.max(1, Math.round(parsedReps || 1)));

    setSavingLoadUid(uidKey);
    try {
      const rawSets = Number(ex?.series ?? ex?.sets ?? 1);
      const setsNum = Math.min(
        50,
        Math.max(1, Math.round(Number.isFinite(rawSets) && rawSets > 0 ? rawSets : 1))
      );
      const res = await logMemberExerciseSetRpc({
        gymId: member?.gym_id || gymId,
        memberId: member.id,
        exerciseName: exName,
        weightKg,
        reps: repsNum,
        setsDone: setsNum,
        muscleGroup: muscleGroup || null,
      });

      if (!res?.ok) {
        return { ok: false, message: res?.message };
      }

      const exKey = String(res.exercise_key || normalizeExerciseLogKey(exName)).trim();
      const prevRankInfo = computeExerciseRank(exerciseLoadSummary?.[exKey] || null);
      const savedWeight = Number(res.weight_kg ?? weightKg);
      const savedReps = Number(res.reps ?? repsNum);
      const nextPrWeight = Number(res.pr_weight_kg ?? savedWeight);
      const nextPrReps = Number(res.pr_reps ?? savedReps);
      const nextSummaryEntry = {
        ...(exerciseLoadSummary?.[exKey] || {}),
        exercise_key: exKey,
        exercise_name: exName,
        last_weight_kg: savedWeight,
        last_reps: savedReps,
        pr_weight_kg: nextPrWeight,
        pr_reps: nextPrReps,
      };
      const nextRankInfo = computeExerciseRank(nextSummaryEntry);
      const didRankUp =
        nextRankInfo.currentTierId !== prevRankInfo.currentTierId &&
        nextRankInfo.estimated1RM > prevRankInfo.estimated1RM;

      setExerciseLoadSummary((prev) => {
        const nextMap = {
          ...(prev && typeof prev === 'object' ? prev : {}),
          [exKey]: {
            ...(prev?.[exKey] || {}),
            ...nextSummaryEntry,
          },
        };
        try {
          if (typeof window !== 'undefined' && window.localStorage) {
            window.localStorage.setItem(`bh_ex_summary_${member.id}`, JSON.stringify(nextMap));
          }
        } catch {
          // ignore
        }
        return nextMap;
      });

      setLoadDrafts((prev) => {
        const copy = { ...(prev || {}) };
        delete copy[uidKey];
        return copy;
      });

      if (res.is_pr === true || didRankUp) {
        if (res.is_pr === true) {
          setSessionPrBadges((prev) => ({
            ...(prev || {}),
            [uidKey]: { weightKg: nextPrWeight, reps: nextPrReps },
          }));
        }
        setPrCelebrationMsg(
          didRankUp && res.is_pr === true
            ? `🏆 ¡NUEVO PR y subiste a ${nextRankInfo.currentRank} en ${exName}! ${
                nextPrWeight === 0
                  ? `Peso corporal × ${nextPrReps} reps`
                  : `${nextPrWeight} kg × ${nextPrReps} reps`
              }`
            : didRankUp
            ? `◆ ¡Subiste a rango ${nextRankInfo.currentRank} en ${exName}!`
            : `🏆 ¡NUEVO PR en ${exName}! ${
                nextPrWeight === 0
                  ? `Peso corporal × ${nextPrReps} reps`
                  : `${nextPrWeight} kg × ${nextPrReps} reps`
              }`
        );
        if (prToastTimerRef.current) clearTimeout(prToastTimerRef.current);
        prToastTimerRef.current = setTimeout(() => setPrCelebrationMsg(''), 4500);
        try {
          if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            navigator.vibrate([80, 50, 120]);
          }
        } catch {
          // ignore
        }
      }
      return { ok: true, isPr: Boolean(res.is_pr), rankUp: didRankUp, rankName: nextRankInfo.currentRank };
    } finally {
      setSavingLoadUid((curr) => (curr === uidKey ? '' : curr));
    }
  };

  const handleLogExerciseStatus = async (ex, dayPlan, desiredStatus, exIdx) => {
    if (!member?.id || !dayPlan) return;
    const dayKey = dayPlan?.dayKey || 'lunes';
    const fallbackTodayKey = getWeekdayKey(new Date(`${todayISO}T18:00:00.000Z`));
    const legacyCompletedToday =
      localRoutineCompletedToday || member?.routine?.completedDays?.[todayISO]?.status === 'completed';
    const isCompletedToday = isRoutineDayCompletedForToday({
      activeDayKey: dayKey,
      todayKey: fallbackTodayKey,
      completedDayKeysToday,
      legacyCompletedToday,
    });
    if (isCompletedToday) {
      return;
    }
    const hasExplicitName = Boolean(
      ex?.ejercicio || ex?.exercise_name || ex?.name || ex?.machine?.nombre
    );
    const exName = hasExplicitName
      ? resolveExerciseDisplayName(ex)
      : exIdx !== undefined
      ? `Ejercicio ${exIdx + 1}`
      : '';
    const uidKey = ex?.uid || (exIdx !== undefined ? `${dayKey}-${exIdx}` : `${dayKey}-${exName}`);
    const currentStatus = getExerciseStatus(ex, dayKey, exIdx);
    const nextStatus = currentStatus === desiredStatus ? 'pendiente' : desiredStatus;
    if (nextStatus === 'hecho') {
      unlockIosRestAudio(false);
      const exRecommended = Number(ex?.rest_seconds ?? ex?.descansoSeg);
      startRestTimer(
        Number.isFinite(exRecommended) && exRecommended > 0 ? exRecommended : restDurationSecs,
        'rest',
        'Descanso'
      );
    } else if (nextStatus === 'pendiente' && desiredStatus === 'hecho') {
      stopRestTimer();
    }
    const grupoMuscular = normalizeCanonicalMuscleGroup(
      ex?.muscle_group || ex?.grupoMuscular || ex?.machine?.zonaMuscular || dayPlan?.focusLabel || '',
      exName
    );
    if (nextStatus === 'hecho') {
      const supersetParts = splitExerciseSupersetParts(exName, ex?.reps || '12');
      if (supersetParts.length > 1) {
        supersetParts.forEach((part, partIdx) => {
          const partUidKey = `${uidKey}__p${partIdx}`;
          const partDraft = loadDrafts[partUidKey];
          const pKg = Number(String(partDraft?.kg ?? '').replace(',', '.').trim());
          const pReps = parseInt(String(partDraft?.reps ?? '').trim(), 10);
          if (Number.isFinite(pKg) && pKg > 0 && Number.isFinite(pReps) && pReps > 0) {
            void handleSaveExerciseLoad(ex, partUidKey, grupoMuscular, partDraft, part.name);
          }
        });
      } else {
        const pendingDraft = loadDrafts[uidKey];
        const draftKg = Number(String(pendingDraft?.kg ?? '').replace(',', '.').trim());
        const draftReps = parseInt(String(pendingDraft?.reps ?? '').trim(), 10);
        if (Number.isFinite(draftKg) && draftKg > 0 && Number.isFinite(draftReps) && draftReps > 0) {
          void handleSaveExerciseLoad(ex, uidKey, grupoMuscular, pendingDraft);
        }
      }
    }

    const legacyKeysToClear = [
      ex?.machine?.id && ex.machine.id !== uidKey ? ex.machine.id : '',
      exName && `${dayKey}-${exName}` !== uidKey ? `${dayKey}-${exName}` : '',
    ].filter(Boolean);

    const prevSnapshot =
      completedExercisesRef.current && typeof completedExercisesRef.current === 'object'
        ? completedExercisesRef.current
        : completedExercises;
    const nextCompletedMap = { ...prevSnapshot, [uidKey]: nextStatus };
    legacyKeysToClear.forEach((lk) => {
      delete nextCompletedMap[lk];
    });
    completedExercisesRef.current = nextCompletedMap;

    setCompletedExercises((prev) => {
      const next = { ...(prev && typeof prev === 'object' ? prev : {}), [uidKey]: nextStatus };
      legacyKeysToClear.forEach((lk) => {
        delete next[lk];
      });
      completedExercisesRef.current = next;
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(
            `gymflow_portal_done_${member.id}_${todayISO}`,
            JSON.stringify(next)
          );
        }
      } catch {
        // ignore
      }
      return next;
    });

    const nowIso = new Date().toISOString();
    let latestBaseRoutine =
      rawMember?.routine && typeof rawMember.routine === 'object' ? rawMember.routine : {};

    setRemoteMember((prevMember) => {
      const baseSource =
        prevMember && typeof prevMember === 'object' ? prevMember : rawMember || {};
      const baseLogs = Array.isArray(baseSource?.exerciseLogs) ? baseSource.exerciseLogs : [];
      const nextLogs = baseLogs.filter(
        (item) => !(item?.fecha === todayISO && item?.diaKey === dayKey && exName && item?.ejercicio === exName)
      );
      if (nextStatus !== 'pendiente') {
        nextLogs.unshift({
          uuid: `exlog-${Date.now().toString().slice(-6)}`,
          fecha: todayISO,
          diaKey: dayKey,
          ejercicio: exName,
          grupoMuscular,
          status: nextStatus,
          updated_at: nowIso,
        });
      }
      const baseRoutine =
        baseSource?.routine && typeof baseSource.routine === 'object' ? baseSource.routine : {};
      latestBaseRoutine = baseRoutine;
      const prevDayEntry = baseRoutine.completedDays?.[todayISO];
      const nextRoutine = {
        ...baseRoutine,
        activeSessionDate: prevDayEntry?.status === 'completed' ? null : todayISO,
        completedDays: {
          ...(baseRoutine.completedDays && typeof baseRoutine.completedDays === 'object'
            ? baseRoutine.completedDays
            : {}),
          [todayISO]:
            prevDayEntry?.status === 'completed'
              ? prevDayEntry
              : {
                  dayKey,
                  status: 'in_progress',
                  updatedAt: nowIso,
                  exercises: nextCompletedMap,
                },
        },
      };
      const optimisticMember = sanitizeMemberForClientPortal({
        ...baseSource,
        exerciseLogs: nextLogs.slice(0, 300),
        routine: nextRoutine,
      });
      if (portalSession && optimisticMember) {
        savePortalSession({ ...portalSession, memberSnapshot: optimisticMember });
      }
      return optimisticMember;
    });

    try {
      if (hasCloudPortal && member?.id) {
        const baseSlotKey = String(
          ex?.slotKey || ex?.uid || (exIdx !== undefined ? `slot_${exIdx + 1}` : uidKey)
        );
        const parsedSlotParts = parseExerciseBiserieParts(exName, ex?.reps || '12');
        const targetSlotKeys =
          parsedSlotParts.isBiserie || parsedSlotParts.isTriserie
            ? parsedSlotParts.parts.map((_, pIdx) => `${baseSlotKey}_part${pIdx + 1}`)
            : [baseSlotKey];
        Promise.all(
          targetSlotKeys.map((sk) =>
            updateActiveSlotStatusRpc({
              gymId,
              memberId: member.id,
              slotKey: sk,
              status: nextStatus,
            })
          )
        ).catch(() => {});
      }
      if (!onLogExercise && isSupabaseConfigured()) {
        saveMemberExerciseProgressInCloud({
          memberId: member.id,
          gymId,
          routine: latestBaseRoutine,
          dayKey,
          dateISO: todayISO,
          completedExercises: nextCompletedMap,
          markLastWorkoutCompleted: false,
        }).catch(() => {});
      }
      const res = onLogExercise
        ? await onLogExercise(
            {
              memberId: member.id,
              fecha: todayISO,
              diaKey: dayKey,
              ejercicio: exName,
              grupoMuscular,
              status: nextStatus,
            },
            portalSession?.portalToken || ''
          )
        : await backendSync.logPortalExercise(
            {
              memberId: member.id,
              fecha: todayISO,
              diaKey: dayKey,
              ejercicio: exName,
              grupoMuscular,
              status: nextStatus,
            },
            portalSession?.portalToken || ''
          );
      if (res?.ok && res.member) {
        const syncedMember = sanitizeMemberForClientPortal(res.member);
        setRemoteMember(syncedMember);
        if (portalSession) {
          savePortalSession({ ...portalSession, memberSnapshot: syncedMember });
        }
      }
    } catch {
      // Optimistic + syncQueue handles offline seamlessly
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    if (isLoggingIn) return;
    setAuthError('');

    const cleanPhone = normalizePhone(whatsappInput);
    const cleanPin = String(pinInput || '').trim();
    if (!cleanPhone || cleanPhone.length < 10) {
      setAuthError('Ingresa un número de teléfono válido a 10 dígitos (ej. 971 123 4567).');
      return;
    }
    if (!/^\d{4}$/.test(cleanPin)) {
      setAuthError('El PIN debe tener exactamente 4 dígitos numéricos.');
      return;
    }

    const lockStatus = checkPortalLoginLockout(gymId, cleanPhone);
    if (lockStatus.locked) {
      setAuthError(
        `Bloqueo temporal del Portal Móvil de Socios (/mi-gym) para este teléfono por demasiados intentos fallidos (restan ${formatCountdown(
          lockStatus.remainingMs
        )}).`
      );
      return;
    }

    setIsLoggingIn(true);
    try {
      const checkCoachRolePromise = (async () => {
        let hit = null;
        if (!isOfflineEffective && isSupabaseConfigured()) {
          const cloudCoachRes = await authenticateCoachPortalInSupabase({
            phone: cleanPhone,
            pin: cleanPin,
            gymId,
          });
          if (cloudCoachRes?.ok && cloudCoachRes.coach) {
            hit = cloudCoachRes.coach;
          }
        }
        if (!hit) {
          hit =
            activeCoachesList.find((c) => {
              const cPhone = normalizePhone(c.phone || '');
              const cPin = String(c.pin || '').replace(/\D/g, '').slice(0, 4);
              return (
                c.is_active !== false &&
                cPhone === cleanPhone &&
                (cPin === cleanPin || (cPhone.length >= 4 && cPhone.slice(-4) === cleanPin))
              );
            }) || null;
        }
        return hit;
      })();

      const checkMemberRolePromise = (async () => {
        let matchedId = '';
        let matchedGymId = gymId;
        let matchedName = '';
        let portalToken = '';
        let memberSnapshot = null;
        let monthlyPlan = null;
        let memberNotices = null;
        let memberFreqRequests = [];
        let portalGym = null;
        let attendanceSummary = null;
        let cloudMembersPool = [];
        let cloudLogsList = [];
        let cloudDiagError = null;
        let serverUnreachable = false;
        let gymSuspended = false;
        let wrongPin = false;
        let backendError = null;

        if (!isOfflineEffective && isSupabaseConfigured()) {
          const supaRes = await authenticateMemberPortalInSupabase({
            gymId,
            slug: tenantSlug || gymConfig?.slug,
            phone: cleanPhone,
            pin: cleanPin,
          });
          if (supaRes?.gymSuspended) {
            gymSuspended = true;
          } else if (supaRes?.ok && supaRes.member?.id) {
            matchedId = supaRes.member.id;
            matchedGymId = supaRes.member.gym_id || gymId;
            matchedName = supaRes.member.nombre || '';
            memberSnapshot = sanitizeMemberForClientPortal(enrichMember(supaRes.member));
            portalGym = supaRes.gym || null;
            cloudMembersPool = Array.isArray(supaRes.gymMembers) ? supaRes.gymMembers : [];
            cloudLogsList = Array.isArray(supaRes.accessLogs) ? supaRes.accessLogs : [];
          } else if (supaRes?.wrongPin) {
            wrongPin = true;
          } else if (supaRes?.cloudError) {
            cloudDiagError = {
              code: supaRes.errorCode || 'SUPABASE_ERROR',
              message: supaRes.message || 'Error consultando base de datos en la nube.',
            };
          } else if (supaRes?.unreachable) {
            serverUnreachable = true;
            cloudDiagError = supaRes?.message
              ? { code: supaRes.errorCode || 'SUPABASE_UNREACHABLE', message: supaRes.message }
              : null;
          }
        }

        if (!gymSuspended && !wrongPin && !matchedId && !isOfflineEffective && !cloudDiagError && hasRemoteBackendApi()) {
          const res = await backendSync.portalLogin({
            gym_id: gymId,
            whatsapp: cleanPhone,
            pin: cleanPin,
          });
          if (res?.ok && res.member?.id) {
            matchedId = res.member.id;
            matchedGymId = res.member.gym_id || gymId;
            matchedName = res.member.nombre || '';
            portalToken = res.portalToken || '';
            memberSnapshot = sanitizeMemberForClientPortal(res.member);
            monthlyPlan = res.monthlyPlan || null;
            memberNotices = Array.isArray(res.paymentNotices) ? res.paymentNotices : null;
            memberFreqRequests = Array.isArray(res.frequencyRequests) ? res.frequencyRequests : [];
            portalGym = res.gym || null;
            attendanceSummary = res.attendanceSummary || null;
          } else if (res && res.ok === false && !res.offlineForced) {
            backendError = res.error || { message: 'Teléfono o PIN incorrecto.' };
          } else {
            serverUnreachable = true;
          }
        }

        let phoneMatch = null;
        if (!gymSuspended && !wrongPin && !backendError && !matchedId) {
          phoneMatch = effectiveMembersList.find((m) => phoneMatches(m.telefono, cleanPhone)) || null;
          const localHit =
            phoneMatch && String(resolveMemberPortalPin(phoneMatch)).trim() === cleanPin
              ? phoneMatch
              : null;
          if (localHit) {
            matchedId = localHit.id;
            matchedGymId = localHit.gym_id || gymId;
            matchedName = localHit.nombre || '';
            memberSnapshot = sanitizeMemberForClientPortal(enrichMember(localHit));
            memberFreqRequests = filterCollectionByGymId(
              gymState?.frequencyRequests || [],
              gymId
            ).filter((r) => r.memberId === localHit.id);
          }
        }

        return {
          matchedId,
          matchedGymId,
          matchedName,
          portalToken,
          memberSnapshot,
          monthlyPlan,
          memberNotices,
          memberFreqRequests,
          portalGym,
          attendanceSummary,
          cloudMembersPool,
          cloudLogsList,
          cloudDiagError,
          serverUnreachable,
          gymSuspended,
          wrongPin,
          backendError,
          phoneMatch,
        };
      })();

      const [matchedCoach, memberRes] = await Promise.all([
        checkCoachRolePromise,
        checkMemberRolePromise,
      ]);

      if (memberRes.gymSuspended && !matchedCoach) {
        setRemoteGym((prev) => ({ ...(prev || {}), status: 'suspended', suspended: true }));
        setAuthError('Suscripción suspendida · Contacta a administración');
        return;
      }

      if (!matchedCoach && !memberRes.matchedId) {
        if (memberRes.wrongPin) {
          const failState = recordPortalLoginFailure(gymId, cleanPhone);
          setAuthError(
            failState.locked
              ? 'Demasiados intentos fallidos en el Portal de Socios (/mi-gym). Bloqueado temporalmente 5 minutos.'
              : `PIN incorrecto. Te quedan ${failState.remainingAttempts} intento(s) antes del bloqueo de 5 minutos.`
          );
          return;
        }
        if (memberRes.backendError) {
          const failState =
            memberRes.backendError?.code === 'PORTAL_RATE_LIMITED'
              ? recordPortalLoginFailure(
                  gymId,
                  cleanPhone,
                  Date.now() + (Number(memberRes.backendError?.details?.remainingMs) || 5 * 60 * 1000)
                )
              : recordPortalLoginFailure(gymId, cleanPhone);
          setAuthError(
            memberRes.backendError?.message ||
              (failState.locked
                ? 'Demasiados intentos fallidos. Bloqueado temporalmente por 5 minutos.'
                : `Teléfono o PIN incorrecto. Te quedan ${failState.remainingAttempts} intento(s).`)
          );
          return;
        }
        if (memberRes.cloudDiagError && effectiveMembersList.length === 0) {
          setAuthError(
            `Error de base de datos en la nube [${memberRes.cloudDiagError.code}]: ${memberRes.cloudDiagError.message}`
          );
          return;
        }
        if (memberRes.cloudDiagError) {
          setAuthError(
            `Error de base de datos en la nube [${memberRes.cloudDiagError.code}]: ${memberRes.cloudDiagError.message}`
          );
          return;
        }
        if (memberRes.serverUnreachable && effectiveMembersList.length === 0) {
          setAuthError(
            'No se pudo validar en el servidor local ni se encontró copia local para este dispositivo.'
          );
          return;
        }
        const failState = recordPortalLoginFailure(gymId, cleanPhone);
        if (failState.locked) {
          setAuthError(
            'Demasiados intentos fallidos (5) en el Portal Móvil (/mi-gym). Acceso bloqueado temporalmente 5 minutos para este teléfono.'
          );
          return;
        }
        setAuthError(
          memberRes.phoneMatch
            ? `PIN incorrecto. Te quedan ${failState.remainingAttempts} intento(s) antes del bloqueo de 5 minutos.`
            : `Teléfono (${cleanPhone}) no encontrado o PIN incorrecto para este gimnasio. Te quedan ${failState.remainingAttempts} intento(s).`
        );
        return;
      }

      clearPortalLoginFailures(gymId, cleanPhone);
      if (memberRes.matchedGymId) {
        clearPortalLoginFailures(memberRes.matchedGymId, cleanPhone);
      }

      // Caso A y C: tiene rol de Coach activo -> iniciar en Modo Coach por defecto
      if (matchedCoach) {
        const savedCoach = saveCoachSession(matchedCoach);
        setActiveCoachAccount(savedCoach);
        setPortalViewMode('coach');
      } else {
        clearCoachSession();
        setActiveCoachAccount(null);
        setPortalViewMode('member');
      }

      // Caso B y C: tiene rol de Socio -> guardar sesión de socio
      if (memberRes.matchedId) {
        setSessionMemberId(memberRes.matchedId);
        setRemoteMember(memberRes.memberSnapshot);
        setRemoteNotices(memberRes.memberNotices);
        setRemoteFrequencyRequests(memberRes.memberFreqRequests);
        setRemoteGym(memberRes.portalGym);
        setRemoteAttendance(memberRes.attendanceSummary);
        if (memberRes.cloudMembersPool.length > 0) setRemoteMembersPool(memberRes.cloudMembersPool);
        if (memberRes.cloudLogsList.length > 0) setRemoteAccessLogs(memberRes.cloudLogsList);

        let savedSession = {
          gym_id: memberRes.matchedGymId,
          memberId: memberRes.matchedId,
          nombre: memberRes.matchedName,
          telefono: cleanPhone,
          pin: cleanPin,
          portalToken: memberRes.portalToken,
          memberSnapshot: memberRes.memberSnapshot,
          monthlyPlan: memberRes.monthlyPlan,
          portalGym: memberRes.portalGym,
          attendanceSummary: memberRes.attendanceSummary,
          gymMembers: memberRes.cloudMembersPool,
          accessLogs: memberRes.cloudLogsList,
          paymentNotices: memberRes.memberNotices,
          frequencyRequests: memberRes.memberFreqRequests,
          role: 'socio',
          tipo: 'cliente',
        };
        try {
          savedSession = savePortalSession(savedSession) || savedSession;
        } catch {
          // Conservar sesión en memoria aunque localStorage esté restringido
        }
        setPortalSession(savedSession);
        setApiUserRole(matchedCoach ? 'coach' : 'socio', memberRes.matchedName || matchedCoach?.name || 'Socio', false);
        onPortalSessionChange?.(savedSession);
      } else {
        // Caso A (Solo Coach): limpiar sesión previa de socio para no mezclar vistas
        clearPortalSession();
        setSessionMemberId('');
        setPortalSession(null);
        setRemoteMember(null);
        setRemoteNotices(null);
        setRemoteFrequencyRequests([]);
        setRemoteGym(null);
        setRemoteAttendance(null);
        setPinInput('');
        onPortalSessionChange?.(null);
      }
    } catch (err) {
      setAuthError(
        err?.message
          ? `Error al validar acceso: ${err.message}`
          : 'Error inesperado al iniciar sesión.'
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = () => {
    setSessionMemberId('');
    setIsLoadingPortalData(false);
    setPortalSession(null);
    setActiveCoachAccount(null);
    setPortalViewMode('member');
    setRemoteMember(null);
    setRemoteMembersPool([]);
    setRemoteAccessLogs([]);
    setRemoteNotices(null);
    setRemoteFrequencyRequests([]);
    setRemoteGym(null);
    setRemoteAttendance(null);
    setPinInput('');
    setNoticeMessage('');
    setNoticeError('');
    setWeightMessage('');
    setWeightError('');
    setActiveTab('inicio');
    clearPortalSession();
    clearCoachSession();
    onPortalSessionChange?.(null);
  };

  const effectiveSchedules = useMemo(
    () =>
      normalizeGymSchedules(
        gymSchedules,
        remoteGym?.diasApertura || gymConfig?.diasApertura,
        gymConfig?.horarioOperacion
      ),
    [gymSchedules, remoteGym?.diasApertura, gymConfig?.diasApertura, gymConfig?.horarioOperacion]
  );

  const effectiveOpeningDays = useMemo(
    () =>
      normalizeOpeningDays({
        ...schedulesToDiasApertura(effectiveSchedules),
        ...(remoteGym?.diasApertura || {}),
      }),
    [effectiveSchedules, remoteGym?.diasApertura]
  );

  const activeMembershipPlans = useMemo(
    () => normalizeMembershipPlans(membershipPlans, gymConfig?.preciosPlanes),
    [membershipPlans, gymConfig?.preciosPlanes]
  );

  const attendanceStats = useMemo(() => {
    if (!member) return null;
    const remoteDates = Array.isArray(remoteAttendance?.checkedInDates)
      ? remoteAttendance.checkedInDates.map((d) => ({
          id: `REM-${d}`,
          memberId: member.id,
          fecha: d,
          permitido: true,
        }))
      : [];
    return computeMemberAttendanceStats({
      member,
      accessLogs: [...effectiveAccessLogsList, ...remoteDates],
      diasApertura: effectiveOpeningDays,
      announcements: remoteAnnouncements,
    });
  }, [member, effectiveAccessLogsList, remoteAttendance, effectiveOpeningDays, remoteAnnouncements]);

  const weeklySummary = useMemo(() => {
    if (!member) return null;
    const remoteDates = Array.isArray(remoteAttendance?.checkedInDates)
      ? remoteAttendance.checkedInDates.map((d) => ({
          id: `REM-${d}`,
          memberId: member.id,
          fecha: d,
          permitido: true,
        }))
      : [];
    return buildMemberWeeklySummary({
      member,
      accessLogs: [...effectiveAccessLogsList, ...remoteDates],
      diasApertura: effectiveOpeningDays,
    });
  }, [member, effectiveAccessLogsList, remoteAttendance, effectiveOpeningDays]);

  const activeCoachesList = useMemo(() => {
    const localActive = hasCloudPortal
      ? []
      : filterCollectionByGymId(gymState?.coaches || [], gymId).filter(
          (c) => c && c.is_active !== false && !/^coach principal$/i.test(String(c.name || '').trim())
        );
    const byName = new Map();
    remoteCoaches.forEach((c) => {
      if (c?.id && c.is_active !== false && !/^coach principal$/i.test(String(c.name || '').trim())) {
        byName.set(normalizeText(c.name || c.id), c);
      }
    });
    localActive.forEach((c) => {
      const k = normalizeText(c.name || c.id);
      if (c?.id && !byName.has(k)) byName.set(k, c);
    });
    if (byName.size === 0) {
      byName.set('osvaldo sanchez', {
        id: 'coach-osvaldo-default',
        name: 'Lic. Nutrición Osvaldo Sánchez',
        phone: '5219711160394',
        specialty: 'Nutrición Clínica y Deportiva',
        is_active: true,
        active: true,
      });
    }
    return Array.from(byName.values());
  }, [hasCloudPortal, remoteCoaches, gymState?.coaches, gymId]);

  const matchedCoachProfile = useMemo(() => {
    if (!member || activeCoachesList.length === 0) return null;
    const memberPhoneClean = normalizePhone(member.telefono || member.phone || '');
    const memberNameClean = normalizeText(member.nombre || member.name || '');
    return (
      activeCoachesList.find((c) => {
        const cPhone = normalizePhone(c.phone || c.telefono || '');
        const cName = normalizeText(c.name || '');
        return (
          (memberPhoneClean && cPhone && memberPhoneClean === cPhone) ||
          (memberNameClean && cName && (memberNameClean === cName || memberNameClean.includes(cName) || cName.includes(memberNameClean)))
        );
      }) || null
    );
  }, [member, activeCoachesList]);

  const coachPendingRequestsCount = useMemo(() => {
    if (!matchedCoachProfile) return 0;
    const cNameLow = normalizeText(matchedCoachProfile.name || '');
    const mergedReqs = [
      ...(remoteFrequencyRequests || []),
      ...filterCollectionByGymId(gymState?.frequencyRequests || [], gymId),
    ];
    const seen = new Set();
    let count = 0;
    mergedReqs.forEach((r) => {
      if (!r?.id || seen.has(r.id)) return;
      seen.add(r.id);
      if (String(r.status || r.estado || 'pendiente').toLowerCase() !== 'pendiente') return;
      const targetId = String(r.coach_id || r.coachId || '').trim();
      const targetName = normalizeText(r.coach_name || r.coachName || r.coachAsignado || '');
      if (!targetId && !targetName) {
        count += 1;
      } else if (targetId === matchedCoachProfile.id || (cNameLow && targetName === cNameLow)) {
        count += 1;
      }
    });
    return count;
  }, [matchedCoachProfile, remoteFrequencyRequests, gymState?.frequencyRequests, gymId]);

  const coachStudentsList = useMemo(() => {
    if (!member?.id) return [];
    const meId = String(member.id);
    const matchedCoachId = String(matchedCoachProfile?.id || '');
    const matchedCoachNameLow = normalizeText(matchedCoachProfile?.name || member.nombre || '');
    const requestingIds = new Set();
    (remoteFrequencyRequests || []).forEach((r) => {
      if (!r) return;
      const targetCId = String(r.coach_id || r.coachId || '').trim();
      const targetCName = normalizeText(r.coach_name || r.coachName || r.coachAsignado || '');
      const mId = String(r.member_id || r.memberId || '').trim();
      if (!mId) return;
      if (
        (matchedCoachId && targetCId === matchedCoachId) ||
        targetCId === meId ||
        (matchedCoachNameLow && targetCName === matchedCoachNameLow)
      ) {
        requestingIds.add(mId);
      }
    });
    return effectiveMembersList.filter((m) => {
      if (!m?.id || String(m.id) === meId) return false;
      const assignedCoachId = String(m.coach_id || '').trim();
      const assignedCoachName = normalizeText(m.coachAsignado || '');
      return (
        assignedCoachId === meId ||
        (matchedCoachId && assignedCoachId === matchedCoachId) ||
        requestingIds.has(String(m.id)) ||
        (matchedCoachNameLow && assignedCoachName === matchedCoachNameLow)
      );
    });
  }, [member?.id, member?.nombre, matchedCoachProfile, effectiveMembersList, remoteFrequencyRequests]);

  const isCoachMember = useMemo(() => {
    if (!member?.id) return false;
    if (String(rawMember?.member_role || member?.member_role || '').toLowerCase() === 'coach') {
      return true;
    }
    if (matchedCoachProfile) return true;
    return coachStudentsList.length > 0;
  }, [member?.id, rawMember?.member_role, member?.member_role, matchedCoachProfile, coachStudentsList.length]);

  useEffect(() => {
    if (!isCoachMember || activeTab !== 'alumnos' || coachStudentsList.length === 0) return;
    let active = true;
    fetchLatestMeasurementsForMembers(coachStudentsList.map((s) => s.id)).then((res) => {
      if (!active || !res?.ok) return;
      setStudentMeasurementsMap(res.byMemberId || {});
    });
    return () => {
      active = false;
    };
  }, [isCoachMember, activeTab, coachStudentsList]);

  const handleSaveAthleticProfile = async (e) => {
    if (e?.preventDefault) e.preventDefault();
    if (!member?.id || isSavingAthleticProfile) return;
    setIsSavingAthleticProfile(true);
    setAthleticSaveFeedback('');
    const effectiveSeverity = formInjuryZone === 'none' ? 'none' : formInjurySeverity === 'none' ? 'mild' : formInjurySeverity;
    const immutableGender = /mujer|fem|^\s*f\s*$/i.test(
      String(rawMember?.gender || member?.sexo || '')
    )
      ? 'mujer'
      : 'hombre';
    const immutableExperienceLevel =
      athleticProfile.experienceLevel === 'beginner'
        ? 'beginner'
        : athleticProfile.experienceLevel === 'advanced'
        ? 'advanced'
        : 'intermediate';
    const immutableDisplayNivel =
      athleticProfile.experienceLevel === 'beginner'
        ? 'Principiante'
        : athleticProfile.experienceLevel === 'advanced'
        ? 'Avanzado'
        : 'Intermedio';
    try {
      const res = isSupabaseConfigured()
        ? await saveMemberAthleticProfileToCloud({
            memberId: member.id,
            gymId: member.gym_id || gymId,
            birth_date: formBirthDate || null,
            gender: immutableGender,
            experience_level: immutableExperienceLevel,
            discipline: formDiscipline,
            sub_goal: formSubGoal,
            injury_zone: formInjuryZone,
            injury_severity: effectiveSeverity,
          })
        : { ok: true };

      if (res?.ok === false) {
        setAthleticSaveFeedback(res.message || 'No se pudo actualizar tu perfil atlético.');
        return;
      }

      const nextMember = sanitizeMemberForClientPortal({
        ...(res?.updatedMember || rawMember),
        birth_date: formBirthDate || null,
        gender: immutableGender,
        sexo: immutableGender,
        experience_level: immutableExperienceLevel,
        discipline: formDiscipline,
        sub_goal: formSubGoal,
        injury_zone: formInjuryZone,
        injury_severity: effectiveSeverity,
        objetivo: getDisciplineLabel(formDiscipline, formSubGoal),
        nivel: immutableDisplayNivel,
      });
      setRemoteMember(nextMember);
      if (portalSession && nextMember) {
        savePortalSession({ ...portalSession, memberSnapshot: nextMember });
      }
      setSwappedDayExercises({});

      const hasFixedCoachRoutine = Boolean(
        (rawMember?.routine?.manualCoachRoutine && rawMember?.routine?.days?.length) ||
          (remoteMemberRoutine && !remoteMemberRoutine.is_general && remoteMemberRoutine.days?.length)
      );

      if (hasFixedCoachRoutine) {
        setAthleticSaveFeedback(
          '✓ Perfil actualizado. Se conserva tu rutina fija del Coach y se le notificó el ajuste en su bandeja.'
        );
      } else {
        completedExercisesRef.current = {};
        setCompletedExercises({});
        try {
          if (typeof window !== 'undefined' && window.localStorage) {
            window.localStorage.removeItem(`gymflow_portal_done_${member.id}_${todayISO}`);
          }
        } catch {
          // ignore
        }
        setAthleticSaveFeedback('✓ Perfil guardado. Tu rutina y progreso de hoy (0/N) se recalcularon.');
      }

      setTimeout(() => {
        setAthleticWizardOpen(false);
        setAthleticStep(1);
      }, 750);
    } finally {
      setIsSavingAthleticProfile(false);
    }
  };

  const openCoachStudentDetail = (student) => {
    if (!student?.id) return;
    const prof = resolveSafeAthleticProfile(student);
    setCoachSelectedStudentId(student.id);
    setCoachEditTab('perfil');
    setCoachStudentSaveMsg('');
    setCoachStudentForm({
      gender: /mujer|fem|^\s*f\s*$/i.test(String(student?.gender || student?.sexo || ''))
        ? 'mujer'
        : 'hombre',
      birth_date: prof.birthDate || '',
      experience_level: prof.experienceLevel,
      discipline: prof.discipline,
      sub_goal: prof.subGoal,
      injury_zone: prof.injuryZone,
      injury_severity: prof.injurySeverity,
    });
    const existingDays =
      student?.routine && Array.isArray(student.routine.days) && student.routine.days.length > 0
        ? student.routine.days
        : [
            { label: 'Día 1', focus: 'Torso / Empuje', exercises: [] },
            { label: 'Día 2', focus: 'Pierna Completa', exercises: [] },
            { label: 'Día 3', focus: 'Espalda y Brazos', exercises: [] },
          ];
    setCoachStudentRoutineDraft({
      title: student?.routine?.title || `Rutina Coach ${member?.nombre || ''}`,
      days: existingDays.map((d) => ({
        ...d,
        exercises: Array.isArray(d.exercises) ? [...d.exercises] : [],
      })),
    });
    setCoachRoutineDayIdx(0);
    setCoachExerciseQuery('');
  };

  const handleSaveCoachStudentProfile = async () => {
    if (!coachSelectedStudentId || !coachStudentForm || isSavingCoachStudent) return;
    setIsSavingCoachStudent(true);
    setCoachStudentSaveMsg('');
    const sev =
      coachStudentForm.injury_zone === 'none'
        ? 'none'
        : coachStudentForm.injury_severity === 'none'
        ? 'mild'
        : coachStudentForm.injury_severity;
    try {
      const res = await saveMemberAthleticProfileToCloud({
        memberId: coachSelectedStudentId,
        gymId,
        gender: coachStudentForm.gender === 'mujer' ? 'mujer' : 'hombre',
        birth_date: coachStudentForm.birth_date || null,
        experience_level: coachStudentForm.experience_level,
        discipline: coachStudentForm.discipline,
        sub_goal: coachStudentForm.sub_goal,
        injury_zone: coachStudentForm.injury_zone,
        injury_severity: sev,
        coach_id: member?.id || undefined,
      });
      if (!res?.ok) {
        setCoachStudentSaveMsg(res?.message || 'Error al guardar ficha del alumno.');
        return;
      }
      if (res.updatedMember) {
        setRemoteMembersPool((prev) =>
          (prev || []).map((item) => (item.id === coachSelectedStudentId ? res.updatedMember : item))
        );
      }
      setCoachStudentSaveMsg('✓ Parámetros atléticos y lesiones del alumno actualizados.');
    } finally {
      setIsSavingCoachStudent(false);
    }
  };

  const handleSaveCoachStudentRoutine = async (resetToAuto = false) => {
    if (!coachSelectedStudentId || isSavingCoachStudent) return;
    setIsSavingCoachStudent(true);
    setCoachStudentSaveMsg('');
    const targetStudent = coachStudentsList.find((s) => s.id === coachSelectedStudentId);
    const prevRoutine =
      targetStudent?.routine && typeof targetStudent.routine === 'object' ? targetStudent.routine : {};
    const nextRoutinePayload = resetToAuto
      ? {
          ...prevRoutine,
          manualCoachRoutine: false,
          days: [],
        }
      : {
          ...prevRoutine,
          manualCoachRoutine: true,
          assignedByCoachId: member?.id || '',
          assignedByCoachName: member?.nombre || 'Coach',
          updatedAt: new Date().toISOString(),
          title: coachStudentRoutineDraft?.title || `Rutina Coach ${member?.nombre || ''}`,
          days: coachStudentRoutineDraft?.days || [],
        };
    try {
      const res = await saveCoachAssignedRoutineToCloud({
        memberId: coachSelectedStudentId,
        gymId,
        routine: nextRoutinePayload,
        coachId: member?.id || undefined,
      });
      if (!res?.ok) {
        setCoachStudentSaveMsg(res?.message || 'No se pudo guardar la rutina del alumno.');
        return;
      }
      if (res.updatedMember) {
        setRemoteMembersPool((prev) =>
          (prev || []).map((item) => (item.id === coachSelectedStudentId ? res.updatedMember : item))
        );
      }
      setCoachStudentSaveMsg(
        resetToAuto
          ? `✓ Rutina automática ${tenantBrandName} reactivada para este alumno.`
          : '✓ Rutina personalizada guardada y activada en el celular del alumno.'
      );
    } finally {
      setIsSavingCoachStudent(false);
    }
  };

  const selectedCoachObj = useMemo(() => {
    if (selectedCoachId === '__general__') {
      return {
        id: '__general__',
        name: `Rutina General ${tenantBrandName}`,
        phone: '5219711160394',
        specialty: 'Programa integral automatizado por objetivo',
      };
    }
    if (activeCoachesList.length === 0) return null;
    return (
      activeCoachesList.find((c) => c.id === selectedCoachId) ||
      activeCoachesList.find(
        (c) =>
          rawMember?.coachAsignado &&
          String(c.name || '').toLowerCase() === String(rawMember.coachAsignado).toLowerCase()
      ) ||
      activeCoachesList[0]
    );
  }, [activeCoachesList, selectedCoachId, rawMember?.coachAsignado, tenantBrandName]);

  const coachNombre =
    selectedCoachObj?.name || rawMember?.coachAsignado || gymConfig?.coachPrincipal || 'Osvaldo Sánchez';

  const coachWaHref = useMemo(() => {
    const rawDigits = String(gymConfig?.whatsappNumero || '').replace(/\D/g, '');
    const formattedEnv = rawDigits.length === 10 ? `521${rawDigits}` : rawDigits;
    const recipient =
      /osvaldo/i.test(coachNombre) || !formattedEnv ? '5219711160394' : formattedEnv;
    const text = `Hola ${coachNombre}, soy ${member?.nombre || 'socio'} (${
      tenantBrandName
    }) y me gustaría pedir asesoría sobre mi rutina.`;
    return `https://wa.me/${recipient}?text=${encodeURIComponent(text)}`;
  }, [gymConfig?.whatsappNumero, tenantBrandName, coachNombre, member?.nombre]);

  const memberFrequencyRequests = useMemo(() => {
    if (!member) return [];
    const byId = new Map();
    const memberNameLow = normalizeText(member.nombre || member.name || '');
    [
      ...(latestCloudCoachReq ? [latestCloudCoachReq] : []),
      ...(remoteFrequencyRequests || []),
      ...filterCollectionByGymId(gymState?.frequencyRequests || [], gymId),
    ].forEach((r) => {
      if (!r || !r.id) return;
      const rid = String(r.member_id || r.memberId || '').trim();
      const rname = normalizeText(r.member_name || r.memberNombre || '');
      if (rid === String(member.id) || (memberNameLow && rname && rname === memberNameLow)) {
        byId.set(r.id, r);
      }
    });
    return [...byId.values()].sort((a, b) =>
      String(b.created_at || b.createdAt || '').localeCompare(String(a.created_at || a.createdAt || ''))
    );
  }, [latestCloudCoachReq, remoteFrequencyRequests, gymState?.frequencyRequests, gymId, member]);

  const coachRequestCooldown = useMemo(() => {
    let cachedLockReq = null;
    try {
      if (member?.id && typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(`jso_coach_req_lock_${member.id}`);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') cachedLockReq = parsed;
        }
      }
    } catch {
      // ignore storage errors
    }
    const pool = [
      ...(latestCloudCoachReq ? [latestCloudCoachReq] : []),
      ...(lastSubmittedCoachReq ? [lastSubmittedCoachReq] : []),
      ...(cachedLockReq ? [cachedLockReq] : []),
      ...(memberFrequencyRequests || []),
    ];
    return evaluateCoachRequestCooldown(pool, member?.id || '', member?.nombre || member?.name || '');
  }, [latestCloudCoachReq, lastSubmittedCoachReq, memberFrequencyRequests, member?.id, member?.nombre, member?.name]);

  const personalMemberRoutines = useMemo(() => {
    const cleanId = String(member?.id || '').trim();
    if (!cleanId) return [];
    const maxAllowed = Math.max(1, Math.min(4, Number(member?.max_routines) || 1));
    const localList = filterCollectionByGymId(gymState?.memberRoutines || [], gymId);
    const byId = new Map();
    [...remoteMemberRoutinesList, ...(remoteMemberRoutine ? [remoteMemberRoutine] : []), ...localList].forEach(
      (r) => {
        if (!r || r.is_general || String(r.member_id || '').trim() !== cleanId) return;
        const k = String(r.id || `LOCAL-${byId.size}`);
        const prev = byId.get(k);
        if (!prev) {
          byId.set(k, r);
          return;
        }
        const prevTs = new Date(prev.updated_at || 0).getTime();
        const nextTs = new Date(r.updated_at || 0).getTime();
        if (nextTs > prevTs) {
          byId.set(k, r);
        }
      }
    );
    return Array.from(byId.values())
      .sort((a, b) => new Date(b?.updated_at || 0).getTime() - new Date(a?.updated_at || 0).getTime())
      .slice(0, maxAllowed);
  }, [remoteMemberRoutinesList, remoteMemberRoutine, gymState?.memberRoutines, gymId, member?.id, member?.max_routines]);

  const personalCoachRoutine = useMemo(() => {
    if (personalMemberRoutines.length > 0) {
      const picked = selectedMemberRoutineId
        ? personalMemberRoutines.find((r) => String(r.id) === String(selectedMemberRoutineId))
        : null;
      return picked || personalMemberRoutines[0];
    }

    const memberDirectRoutine =
      rawMember?.routine &&
      typeof rawMember.routine === 'object' &&
      rawMember.routine.manualCoachRoutine === true &&
      Array.isArray(rawMember.routine.days) &&
      rawMember.routine.days.length > 0
        ? {
            ...rawMember.routine,
            is_general: false,
            assigned_by_name:
              rawMember.routine.assignedByCoachName || rawMember.coachAsignado || 'Coach',
          }
        : null;
    return memberDirectRoutine;
  }, [
    personalMemberRoutines,
    selectedMemberRoutineId,
    rawMember?.routine,
    rawMember?.coachAsignado,
  ]);

  const generalFallbackTemplate = useMemo(() => {
    const localList = filterCollectionByGymId(gymState?.memberRoutines || [], gymId);
    const generalById = new Map();
    [
      ...(Array.isArray(remoteMemberRoutinesList) ? remoteMemberRoutinesList : []),
      ...(remoteMemberRoutine ? [remoteMemberRoutine] : []),
      ...localList,
    ].forEach((r) => {
      if (r && r.is_general && r.id) generalById.set(String(r.id), r);
    });
    const resolvedGender = /mujer|fem|^\s*f\s*$/i.test(
      String(rawMember?.gender || member?.sexo || '')
    )
      ? 'mujer'
      : 'hombre';
    const matchedMaster = selectOsvaldoMasterTemplate({
      routines: Array.from(generalById.values()),
      gender: resolvedGender,
      experienceLevel: athleticProfile.experienceLevel,
      subGoal: athleticProfile.subGoal,
      daysPerWeek: Number(rawMember?.diasPorSemana) || undefined,
    });
    if (matchedMaster) return matchedMaster;

    const localGeneral = localList.find((r) => Boolean(r?.is_general)) || null;
    if (remoteMemberRoutine?.is_general) return remoteMemberRoutine;
    return localGeneral;
  }, [
    remoteMemberRoutinesList,
    remoteMemberRoutine,
    gymState?.memberRoutines,
    gymId,
    rawMember?.gender,
    rawMember?.diasPorSemana,
    member?.sexo,
    athleticProfile.experienceLevel,
    athleticProfile.subGoal,
  ]);

  const effectiveMemberRoutine = useMemo(
    () => personalCoachRoutine || generalFallbackTemplate || null,
    [personalCoachRoutine, generalFallbackTemplate]
  );

  const hasLiveAutoRpcData = Boolean(
    !personalCoachRoutine &&
      rawMember?.id &&
      rpcAutoRoutineState.memberId === rawMember.id &&
      rpcAutoRoutineState.dateISO === todayISO &&
      Array.isArray(rpcAutoRoutineState.slots) &&
      rpcAutoRoutineState.slots.length > 0
  );

  const todayKey = getWeekdayKey(new Date(`${todayISO}T18:00:00.000Z`));
  const baseMonthlyDays = useMemo(() => {
    if (!rawMember) return [];

    // Prioridad 1: Rutina asignada personalmente por Coach/Admin (is_general = false o manualCoachRoutine)
    const hasPersonalCoachRoutine = Boolean(
      personalCoachRoutine &&
        Array.isArray(personalCoachRoutine.days) &&
        personalCoachRoutine.days.length > 0
    );

    if (hasPersonalCoachRoutine) {
      return personalCoachRoutine.days.map((day, dIdx) => {
        const dayKey = `dia-${dIdx + 1}`;
        const dayLabel = day?.label || day?.day || `Día ${dIdx + 1}`;
        const usedDayUids = new Set();
        const rawExercises = (Array.isArray(day?.exercises) ? day.exercises : []).map((ex, idx) => {
          const rawName = ex?.name || ex?.nombre || ex?.ejercicio || `Ejercicio ${idx + 1}`;
          const matchedMachine = (ex?.machineId || ex?.machine_id)
            ? machinesList.find((mc) => mc.id === (ex.machineId || ex.machine_id))
            : null;
          const enMantenimiento = Boolean(
            matchedMachine
              ? matchedMachine.is_active === false ||
                  (matchedMachine.estado && matchedMachine.estado !== 'activa') ||
                  Number(matchedMachine.unidadesDisponibles) === 0
              : ex?.enMantenimiento || ex?.machine?.is_active === false
          );
          const parsedVs = parseExerciseBiserieParts(rawName, ex?.reps);
          const isTri = parsedVs.isTriserie;
          const isBi = parsedVs.isBiserie;
          const baseUid = String(ex?.uid || `MR-${dayKey}-${idx + 1}`).trim();
          let uniqueUid = baseUid;
          if (usedDayUids.has(uniqueUid)) {
            uniqueUid = `${baseUid}-${idx}`;
            let bump = 1;
            while (usedDayUids.has(uniqueUid)) {
              uniqueUid = `${baseUid}-${idx}-${bump++}`;
            }
          }
          usedDayUids.add(uniqueUid);
          return {
            uid: uniqueUid,
            ejercicio: rawName,
            name: rawName,
            muscle_group: ex?.muscle_group || ex?.category || 'Entrenamiento',
            category: ex?.category || ex?.muscle_group || 'Entrenamiento',
            equipment_type: ex?.equipment_type || matchedMachine?.zona || 'Máquina',
            machine_name: ex?.machine_name || '',
            series: ex?.series ?? ex?.sets ?? '4',
            reps: isTri || isBi ? ex?.reps || '12' : parsedVs.repsA || '12',
            methodBadge: isTri ? 'TRISERIE VS' : isBi ? 'BISERIE VS' : '',
            supersetGroup: isTri ? 'TRISERIE' : isBi ? 'BISERIE' : null,
            descansoSeg:
              Number(
                ex?.rest_seconds ??
                  ex?.descansoSeg ??
                  parseInt(String(ex?.rest || ex?.descanso || '90'), 10)
              ) || 90,
            rest_seconds:
              Number(
                ex?.rest_seconds ??
                  ex?.descansoSeg ??
                  parseInt(String(ex?.rest || ex?.descanso || '90'), 10)
              ) || 90,
            notas: ex?.notes || ex?.notas || '',
            enMantenimiento,
            machine: {
              ...(matchedMachine || {}),
              id: ex?.machineId || ex?.machine_id || `CAL-${dayKey}-${idx + 1}`,
              nombre: rawName,
              zonaMuscular: ex?.muscle_group || ex?.category || 'Entrenamiento',
            },
          };
        });
        const annotated = annotateManualRoutineWithInjuryWarning(rawExercises, athleticProfile);
        return {
          dayKey,
          dayLabel,
          focusLabel: day?.focus || personalCoachRoutine.title || 'Entrenamiento',
          fromMemberRoutines: true,
          profileSummary: `Asignada por Coach · ${getDisciplineLabel(
            athleticProfile.discipline,
            athleticProfile.subGoal
          )}`,
          medicalAlert:
            athleticProfile.injuryZone !== 'none' && annotated.some((e) => e.injuryWarning)
              ? `⚠ Precaución activa por lesión en ${getInjuryZoneLabel(
                  athleticProfile.injuryZone
                )} en algunos ejercicios de esta rutina.`
              : '',
          exercises: annotated,
        };
      });
    }

    const hasGeneralFallback = Boolean(
      generalFallbackTemplate &&
        Array.isArray(generalFallbackTemplate.days) &&
        generalFallbackTemplate.days.length > 0
    );

    const daysCount = Math.min(7, Math.max(1, Number(rawMember.diasPorSemana) || 5));
    const expertPool =
      remoteExercises.length > 0
        ? remoteExercises
        : machinesList.map((mc, idx) => ({
            id: mc.id || `MC-${idx + 1}`,
            name: mc.name || mc.nombre || 'Ejercicio',
            muscle_group: mc.zonaMuscular || mc.grupoMuscular || 'General',
            equipment_type: mc.zona || 'Máquina',
            machine_name: mc.name || mc.nombre || '',
            is_active: mc.is_active !== false && mc.estado !== 'mantenimiento',
          }));

    // Prioridad 2: Motor vivo de 3 capas (`rpc_generate_daily_routine` con `fromLiveRpc: true`)
    if (hasLiveAutoRpcData) {
      const adaptedFallbackDays = hasGeneralFallback
        ? adaptTemplateDaysForLevel({
            template: generalFallbackTemplate,
            athleticProfile,
            machines: machinesList,
          })
        : [];
      return WEEKDAY_ORDER.map((dayKey, dayIdx) => {
        if (dayKey === todayKey) {
          return {
            dayKey,
            dayLabel: WEEKDAY_LABELS[dayKey],
            focusLabel: rpcAutoRoutineState.splitDayName || 'Rutina del día',
            fromLiveRpc: true,
            exercises: annotateManualRoutineWithInjuryWarning(
              rpcAutoRoutineState.slots,
              athleticProfile
            ),
          };
        }
        const tplPreviewDay = adaptedFallbackDays.find(
          (td) => Array.isArray(td?.matchedWeekdays) && td.matchedWeekdays.includes(dayKey)
        );
        if (tplPreviewDay) {
          return {
            ...tplPreviewDay,
            dayKey,
            dayLabel: WEEKDAY_LABELS[dayKey],
            fromMemberRoutines: false,
          };
        }
        if (dayIdx >= daysCount) {
          return {
            dayKey,
            dayLabel: WEEKDAY_LABELS[dayKey],
            focusLabel: 'Recuperación / Descanso activo',
            exercises: [],
          };
        }
        return generateExpertWorkoutDay({
          dayKey,
          sexo: rawMember.sexo === 'mujer' ? 'mujer' : 'hombre',
          gymExercises: expertPool,
          athleticProfile,
        });
      });
    }

    // Prioridad 3 (solo fallback offline/error): plantilla general (`is_general = true`) o motor local
    if (hasGeneralFallback) {
      return adaptTemplateDaysForLevel({
        template: generalFallbackTemplate,
        athleticProfile,
        machines: machinesList,
      });
    }

    return WEEKDAY_ORDER.map((dayKey, dayIdx) => {
      const customDay = rawMember?.rutinaSemanal?.[dayKey];
      if (customDay && Array.isArray(customDay.ejercicios) && customDay.ejercicios.length > 0) {
        const mappedCustom = customDay.ejercicios.map((ex, idx) => {
          const matchedMachine = machinesList.find(
            (mc) => mc.id === (ex.machineId || ex.machine?.id)
          );
          const enMantenimiento = Boolean(
            matchedMachine
              ? matchedMachine.is_active === false ||
                  (matchedMachine.estado && matchedMachine.estado !== 'activa') ||
                  Number(matchedMachine.unidadesDisponibles) === 0
              : ex?.enMantenimiento || ex?.machine?.is_active === false
          );
          return {
            uid: ex.uid || `SEED-${dayKey}-${idx + 1}`,
            ejercicio: ex.nombre || ex.ejercicio || ex.name || `Ejercicio ${idx + 1}`,
            muscle_group: ex.grupoMuscular || customDay.grupos?.[0] || 'Fuerza',
            equipment_type: matchedMachine?.zona || 'Máquina',
            series: Number(ex.series) || 3,
            reps: ex.reps || '10–12 reps',
            descansoSeg: Number(ex.descansoSeg) || 75,
            notas: ex.notas || '',
            enMantenimiento,
            machine: {
              ...(matchedMachine || {}),
              id: ex.machineId || `SEED-${dayKey}-${idx + 1}`,
              nombre: ex.nombre || ex.ejercicio || ex.name || `Ejercicio ${idx + 1}`,
              zonaMuscular: ex.grupoMuscular || customDay.grupos?.[0] || 'Fuerza',
            },
          };
        });
        return {
          dayKey,
          dayLabel: WEEKDAY_LABELS[dayKey],
          focusLabel: customDay.label || 'Rutina personalizada',
          exercises: annotateManualRoutineWithInjuryWarning(mappedCustom, athleticProfile),
        };
      }
      if (dayIdx >= daysCount) {
        return {
          dayKey,
          dayLabel: WEEKDAY_LABELS[dayKey],
          focusLabel: 'Recuperación / Descanso activo',
          exercises: [],
        };
      }
      const expertDay = generateExpertWorkoutDay({
        dayKey,
        sexo: rawMember.sexo === 'mujer' ? 'mujer' : 'hombre',
        gymExercises: expertPool,
        athleticProfile,
      });
      if (expertDay.exercises.length === 0) {
        const legacyFallback = generateSmartRoutine({
          machines: machinesList,
          gymExercises: remoteExercises,
          timeSlot: gymState?.timeSlot || 'pico',
          goal: rawMember.objetivo || 'Hipertrofia',
          level: rawMember.nivel || 'Intermedio',
          daysPerWeek: daysCount,
          memberName: rawMember.nombre,
          sexo: rawMember.sexo === 'mujer' ? 'mujer' : 'hombre',
          dayKey,
          plantillasRutina: gymConfig?.plantillasRutina,
          memberSchedule: rawMember.rutinaSemanal,
          coachNombre: rawMember.coachAsignado || gymConfig?.coachPrincipal || 'Osvaldo Sánchez',
        });
        return {
          dayKey,
          dayLabel: WEEKDAY_LABELS[dayKey],
          focusLabel: legacyFallback.dayContext?.focusLabel || expertDay.focusLabel,
          grupos: legacyFallback.dayContext?.grupos || expertDay.grupos,
          exercises: legacyFallback.exercises || [],
          medicalAlert: expertDay.medicalAlert,
          profileSummary: expertDay.profileSummary,
        };
      }
      return expertDay;
    });
  }, [
    rawMember,
    machinesList,
    remoteExercises,
    gymState?.timeSlot,
    gymConfig,
    personalCoachRoutine,
    generalFallbackTemplate,
    hasLiveAutoRpcData,
    athleticProfile,
    rpcAutoRoutineState,
    todayKey,
  ]);

  const hasLiveAutoRpc = baseMonthlyDays.some((d) => Boolean(d?.fromLiveRpc));
  const monthlyDays = useMemo(() => {
    const missedDayKey = attendanceStats?.missedLastWorkout?.dayKey;
    const missedDayHasExercises = Boolean(
      missedDayKey &&
        baseMonthlyDays.find((d) => d.dayKey === missedDayKey)?.exercises?.length > 0
    );
    if (routineAdjustmentMode === 'recuperar' && missedDayHasExercises) {
      return applyMissedWorkoutAdjustment({
        days: baseMonthlyDays,
        todayKey,
        missedLastWorkout: attendanceStats?.missedLastWorkout || null,
        mode: routineAdjustmentMode,
      });
    }
    return (personalCoachRoutine &&
      Array.isArray(personalCoachRoutine.days) &&
      personalCoachRoutine.days.length > 0) ||
      hasLiveAutoRpc ||
      (generalFallbackTemplate &&
        Array.isArray(generalFallbackTemplate.days) &&
        generalFallbackTemplate.days.length > 0)
      ? baseMonthlyDays
      : applyMissedWorkoutAdjustment({
          days: baseMonthlyDays,
          todayKey,
          missedLastWorkout: attendanceStats?.missedLastWorkout || null,
          mode: routineAdjustmentMode,
        });
  }, [
    personalCoachRoutine,
    generalFallbackTemplate,
    hasLiveAutoRpc,
    baseMonthlyDays,
    todayKey,
    attendanceStats?.missedLastWorkout,
    routineAdjustmentMode,
  ]);

  const consecutiveWorkoutDays = useMemo(
    () =>
      computeConsecutiveWorkoutDays(
        memberRecentWorkoutSessions,
        todayISO,
        getMexicoDateString
      ),
    [memberRecentWorkoutSessions, todayISO]
  );

  const liveRpcDayKey = monthlyDays.find((d) => Boolean(d?.fromLiveRpc))?.dayKey || '';
  const sequentialDefaultDayKey = useMemo(
    () =>
      liveRpcDayKey ||
      resolveSequentialRotationDayKey({
        monthlyDays,
        recentSessions: memberRecentWorkoutSessions,
        completedDaysMap: rawMember?.routine?.completedDays || {},
        todayISO,
        getDateFn: getMexicoDateString,
      }),
    [
      liveRpcDayKey,
      monthlyDays,
      memberRecentWorkoutSessions,
      rawMember?.routine?.completedDays,
      todayISO,
    ]
  );

  useEffect(() => {
    userPickedDayRef.current = false;
  }, [member?.id, selectedMemberRoutineId]);

  useEffect(() => {
    if (
      !useCustomWeek &&
      !userPickedDayRef.current &&
      sequentialDefaultDayKey &&
      monthlyDays.some((d) => d.dayKey === sequentialDefaultDayKey) &&
      selectedDayKey !== sequentialDefaultDayKey
    ) {
      setSelectedDayKey(sequentialDefaultDayKey);
    }
  }, [useCustomWeek, sequentialDefaultDayKey, monthlyDays, selectedDayKey]);

  const memberPendingNotices = useMemo(() => {
    if (!member) return [];
    const byId = new Map();
    [...(remoteNotices || []), ...noticesList].forEach((n) => {
      if (n && n.id) byId.set(n.id, n);
    });
    return [...byId.values()].filter((n) => n.memberId === member.id && n.estado === 'pendiente');
  }, [noticesList, remoteNotices, member]);

  const memberLogsToday = useMemo(() => {
    if (!member?.id) return [];
    return effectiveAccessLogsList.filter(
      (l) => (l?.memberId === member.id || l?.socioId === member.id) && l?.fecha === todayISO
    );
  }, [effectiveAccessLogsList, member?.id, todayISO]);

  const memberRecentAttendances = useMemo(() => {
    if (!member?.id) return [];
    const normalizeAttMethod = (raw) => {
      const s = String(raw || 'Check-in').trim();
      if (/digitalpersona|u\.?are\.?u|biom[eé]tric|huella/i.test(s)) return 'Huella Biométrica';
      return s;
    };
    const fromLogs = effectiveAccessLogsList
      .filter(
        (l) =>
          l &&
          (l.memberId === member.id || l.member_id === member.id || l.socioId === member.id) &&
          l.tipo !== 'salida' &&
          l.tipoEvento !== 'salida'
      )
      .map((l, idx) => ({
        id: l.id || `ATT-${idx}`,
        fecha:
          l.fecha ||
          (l.created_at || l.timestamp ? getMexicoDateString(l.created_at || l.timestamp) : todayISO),
        hora: l.hora || '—',
        metodo: normalizeAttMethod(l.metodo || l.method),
        permitido: l.permitido !== false,
      }));
    const byDate = new Map();
    for (const att of fromLogs) {
      if (att.fecha && !byDate.has(att.fecha)) {
        byDate.set(att.fecha, att);
      }
    }
    if (member?.last_checkin) {
      const lastIso = getMexicoDateString(member.last_checkin);
      if (lastIso && !byDate.has(lastIso)) {
        byDate.set(lastIso, {
          id: `LAST-${lastIso}`,
          fecha: lastIso,
          hora: 'Registrado',
          metodo: 'Huella Biométrica',
          permitido: true,
        });
      }
    }
    if (Array.isArray(remoteAttendance?.checkedInDates)) {
      for (const d of remoteAttendance.checkedInDates) {
        if (d && !byDate.has(d)) {
          byDate.set(d, {
            id: `REM-${d}`,
            fecha: d,
            hora: 'Registrado',
            metodo: 'Huella Biométrica',
            permitido: true,
          });
        }
      }
    }
    return Array.from(byDate.values())
      .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)))
      .slice(0, 15);
  }, [effectiveAccessLogsList, remoteAttendance?.checkedInDates, member?.id, member?.last_checkin, todayISO]);

  const normalizedRemoteMeasurements = useMemo(() => {
    if (!Array.isArray(remoteMeasurements) || remoteMeasurements.length === 0) return [];
    return [...remoteMeasurements]
      .filter((m) => m && (m.fecha || m.measured_at || m.created_at))
      .map((m) => {
        const fecha = extractIsoDateKey(m.fecha || m.measured_at || m.created_at) || '';
        const sortTs = Date.parse(m.created_at || m.measured_at || `${fecha}T12:00:00Z`) || 0;
        return { ...m, fecha, sortTs };
      })
      .filter((m) => m.fecha)
      .sort((a, b) => {
        const byFecha = String(a.fecha).localeCompare(String(b.fecha));
        if (byFecha !== 0) return byFecha;
        return a.sortTs - b.sortTs;
      });
  }, [remoteMeasurements]);

  const weightHistory = useMemo(() => {
    const byDate = new Map();
    if (normalizedRemoteMeasurements.length > 0) {
      normalizedRemoteMeasurements.forEach((m) => {
        if (m.fecha && Number(m.weight_kg) > 0) {
          byDate.set(m.fecha, {
            fecha: m.fecha,
            pesoKg: Number(m.weight_kg),
            estaturaCm: Number(m.height_cm) || member?.estaturaCm || null,
            bicepsCm: m.biceps_cm,
            chestCm: m.chest_cm,
            waistCm: m.waist_cm,
            thighCm: m.thigh_cm,
          });
        }
      });
    } else {
      const rawHist =
        Array.isArray(rawMember?.weight_history) && rawMember.weight_history.length > 0
          ? rawMember.weight_history
          : Array.isArray(member?.pesoHistorial)
          ? member.pesoHistorial
          : [];
      rawHist.forEach((w) => {
        const fecha = extractIsoDateKey(w?.fecha);
        if (fecha && Number(w?.pesoKg) > 0) {
          byDate.set(fecha, {
            ...w,
            fecha,
            pesoKg: Number(w.pesoKg),
          });
        }
      });
    }
    return Array.from(byDate.values()).sort((a, b) =>
      String(a.fecha).localeCompare(String(b.fecha))
    );
  }, [
    normalizedRemoteMeasurements,
    rawMember?.weight_history,
    member?.pesoHistorial,
    member?.estaturaCm,
  ]);

  const latestMeasurementEntry = useMemo(() => {
    if (normalizedRemoteMeasurements.length > 0) {
      return normalizedRemoteMeasurements[normalizedRemoteMeasurements.length - 1];
    }
    return null;
  }, [normalizedRemoteMeasurements]);

  const strengthExercisesList = useMemo(() => {
    const entries = Object.values(exerciseLoadSummary || {}).filter(
      (entry) => entry && (entry.exercise_name || entry.exercise_key)
    );
    return entries
      .map((entry) => ({
        key: String(entry.exercise_key || normalizeExerciseLogKey(entry.exercise_name || '')),
        name: String(entry.exercise_name || entry.exercise_key || '').trim(),
        lastWeight: Number(entry.last_weight_kg ?? 0),
        lastReps: Number(entry.last_reps ?? 0),
        prWeight: Number(entry.pr_weight_kg ?? 0),
        prReps: Number(entry.pr_reps ?? 0),
      }))
      .filter((x) => x.name)
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }, [exerciseLoadSummary]);

  useEffect(() => {
    if (strengthExercisesList.length === 0) {
      if (selectedStrengthExercise) setSelectedStrengthExercise('');
      return;
    }
    const stillExists = strengthExercisesList.some(
      (item) => item.name === selectedStrengthExercise
    );
    if (!selectedStrengthExercise || !stillExists) {
      setSelectedStrengthExercise(strengthExercisesList[0].name);
    }
  }, [strengthExercisesList, selectedStrengthExercise]);

  useEffect(() => {
    if (!member?.id || !selectedStrengthExercise || !hasCloudPortal) {
      setStrengthHistoryRows([]);
      return undefined;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return undefined;
    }
    let active = true;
    setIsLoadingStrengthHistory(true);
    fetchMemberExerciseHistoryFromCloud(
      member?.gym_id || gymId,
      member.id,
      selectedStrengthExercise
    )
      .then((res) => {
        if (!active) return;
        if (res?.ok && Array.isArray(res.history)) {
          setStrengthHistoryRows(res.history);
        } else {
          setStrengthHistoryRows([]);
        }
      })
      .catch(() => {
        if (active) setStrengthHistoryRows([]);
      })
      .finally(() => {
        if (active) setIsLoadingStrengthHistory(false);
      });
    return () => {
      active = false;
    };
  }, [member?.id, member?.gym_id, gymId, selectedStrengthExercise, hasCloudPortal, exerciseLoadSummary]);

  const goalRecommendations = useMemo(
    () =>
      buildGoalRecommendations({
        objetivo: member?.objetivo,
        notasRecomendacion: member?.notasRecomendacion,
        coachExtras:
          remoteGym?.recomendacionesObjetivo || gymConfig?.recomendacionesObjetivo,
      }),
    [
      member?.objetivo,
      member?.notasRecomendacion,
      remoteGym?.recomendacionesObjetivo,
      gymConfig?.recomendacionesObjetivo,
    ]
  );

  const communityRanking = useMemo(() => {
    if (!member) return { ranking: [], top3: [], rest: [], currentUserEntry: { rank: 1, streakDays: 0 } };
    const membersPool = effectiveMembersList.some((m) => m.id === member.id)
      ? effectiveMembersList
      : [member, ...effectiveMembersList];
    return buildCommunityStreakRanking({
      members: membersPool,
      accessLogs: effectiveAccessLogsList,
      diasApertura: effectiveOpeningDays,
      announcements: remoteAnnouncements,
      currentMemberId: member.id,
      scope: communityScope,
    });
  }, [member, effectiveMembersList, effectiveAccessLogsList, effectiveOpeningDays, remoteAnnouncements, communityScope]);

  const rouletteSelection = useMemo(
    () => pickActiveNextAndLastRoulettes(streakRoulettes),
    [streakRoulettes]
  );

  const seasonTop100 = useMemo(() => {
    const membersPool =
      member && !effectiveMembersList.some((m) => m.id === member.id)
        ? [member, ...effectiveMembersList]
        : effectiveMembersList;
    return computeSeasonTop100Ranking({
      members: membersPool,
      accessLogs: effectiveAccessLogsList,
      diasApertura: effectiveOpeningDays,
      currentMemberId: member?.id || '',
    });
  }, [member, effectiveMembersList, effectiveAccessLogsList, effectiveOpeningDays]);

  const rouletteEligibleParticipants = seasonTop100.top100Participants;

  const qrMatrix = useMemo(() => {
    if (!member?.id) return [];
    const payload = `JSO|${gymId}|${member.id}|${normalizePhone(member.telefono) || member.huellaId || member.id}`;
    return buildMemberQrMatrix(payload, 25);
  }, [gymId, member?.id, member?.telefono, member?.huellaId]);

  const gymNotices = useMemo(
    () => resolveGymPortalNotices(remoteGym || gymConfig, remoteAnnouncements),
    [remoteGym, gymConfig, remoteAnnouncements]
  );

  const todayClosedAnnouncement = useMemo(
    () =>
      (remoteAnnouncements || []).find(
        (a) =>
          a &&
          a.active !== false &&
          String(a.day_status || '').toLowerCase() === 'closed' &&
          String(a.event_date || '') === todayISO
      ) || null,
    [remoteAnnouncements, todayISO]
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !member?.id) return undefined;
    const ua = window.navigator?.userAgent || '';
    const isIos =
      /iPad|iPhone|iPod/i.test(ua) ||
      (window.navigator?.platform === 'MacIntel' && (window.navigator?.maxTouchPoints || 0) > 1);
    const isStandalone =
      Boolean(window.navigator?.standalone) ||
      (typeof window.matchMedia === 'function' &&
        window.matchMedia('(display-mode: standalone)').matches);

    if (isIos && !isStandalone) {
      setPushUiState({
        supported: true,
        isIosSafariPrompt: true,
        isSubscribed: false,
        checked: true,
      });
      return undefined;
    }

    const canPush =
      'Notification' in window &&
      'serviceWorker' in window.navigator &&
      'PushManager' in window &&
      Boolean(import.meta.env.VITE_VAPID_PUBLIC_KEY);

    if (!canPush) {
      setPushUiState({
        supported: false,
        isIosSafariPrompt: false,
        isSubscribed: false,
        checked: true,
      });
      return undefined;
    }

    let active = true;
    window.navigator.serviceWorker
      .register('/sw.js')
      .then((reg) => reg.pushManager.getSubscription())
      .then(async (sub) => {
        if (!active) return;
        if (!sub || window.Notification?.permission === 'denied') {
          setPushUiState({
            supported: true,
            isIosSafariPrompt: false,
            isSubscribed: false,
            checked: true,
          });
          return;
        }
        const existsInCloud = await checkPushSubscriptionExistsInCloud({
          memberId: member.id,
          endpoint: sub.endpoint,
        });
        if (!active) return;
        setPushUiState({
          supported: true,
          isIosSafariPrompt: false,
          isSubscribed: Boolean(existsInCloud),
          checked: true,
        });
      })
      .catch(() => {
        if (active) {
          setPushUiState({
            supported: true,
            isIosSafariPrompt: false,
            isSubscribed: false,
            checked: true,
          });
        }
      });

    return () => {
      active = false;
    };
  }, [member?.id]);

  const handleEnablePushNotifications = async () => {
    if (!member?.id || isSubscribingPush) return;
    setPushErrorMsg('');
    setPushSuccessMsg('');
    setIsSubscribingPush(true);
    try {
      const vapidKey = String(import.meta.env.VITE_VAPID_PUBLIC_KEY || '').trim();
      if (!vapidKey) {
        setPushErrorMsg('Falta configurar la llave pública VAPID del servidor.');
        return;
      }
      const permission = await window.Notification.requestPermission();
      if (permission !== 'granted') {
        setPushErrorMsg(
          'Permiso de notificaciones denegado. Habilítalo en ajustes del navegador para recibir recordatorios.'
        );
        return;
      }
      await window.navigator.serviceWorker.register('/sw.js');
      const readyReg = await window.navigator.serviceWorker.ready;
      let subscription = await readyReg.pushManager.getSubscription();
      if (!subscription) {
        subscription = await readyReg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidKey),
        });
      }
      const res = await savePushSubscriptionInCloud({
        memberId: member.id,
        subscription: subscription.toJSON(),
      });
      if (!res?.ok) {
        setPushErrorMsg(res?.message || 'No se pudo guardar la suscripción en la nube.');
        return;
      }
      setPushSuccessMsg('Recordatorios activados correctamente ✓');
      setPushUiState((prev) => ({
        ...prev,
        isSubscribed: true,
        checked: true,
      }));
    } catch (err) {
      setPushErrorMsg(err?.message || 'No se pudieron activar las notificaciones en este dispositivo.');
    } finally {
      setIsSubscribingPush(false);
    }
  };

  const handleLogExternalHomeWorkout = async () => {
    if (!member?.id || isSavingExternalWorkout) return;
    setIsSavingExternalWorkout(true);
    setExternalWorkoutMsg('');
    try {
      const res = await saveExternalHomeWorkoutInCloud({
        memberId: member.id,
        gymId: member.gym_id || gymId,
        dateISO: todayISO,
        existingRoutine: rawMember?.routine || member?.routine || {},
        existingStreak: attendanceStats?.rachaActual ?? member?.streak ?? 0,
      });
      if (res?.routine) {
        setRemoteMember((prev) =>
          prev
            ? sanitizeMemberForClientPortal({
                ...prev,
                routine: res.routine,
                streak: res.streak ?? prev.streak,
                rachaActual: res.streak ?? prev.rachaActual,
              })
            : prev
        );
      }
      setExternalWorkoutMsg(res?.message || 'Entreno externo guardado hoy.');
    } finally {
      setIsSavingExternalWorkout(false);
    }
  };

  const handleFrequencySubmit = async () => {
    if (!member || isSubmittingFreq) return;
    setFreqErrorMsg('');
    setFreqStatusMsg('');

    if (coachRequestCooldown.isLocked) {
      setFreqErrorMsg(
        `Coach solicitado · Podrás pedir un nuevo cambio en ${coachRequestCooldown.daysRemaining} ${
          coachRequestCooldown.daysRemaining === 1 ? 'día' : 'días'
        }`
      );
      return;
    }

    setLastSubmittedCoachReq(null);
    setIsSubmittingFreq(true);
    try {
      if (isSupabaseConfigured()) {
        const freshCheck = await fetchLatestMemberCoachRequestFromCloud({
          memberId: member.id,
          memberName: member.nombre || member.name || '',
          gymId,
        });
        if (freshCheck.latestRequest) {
          setLatestCloudCoachReq(freshCheck.latestRequest);
          const freshCooldown = evaluateCoachRequestCooldown(
            [freshCheck.latestRequest],
            member.id,
            member.nombre || member.name || ''
          );
          if (freshCooldown.isLocked) {
            setFreqErrorMsg(
              `Coach solicitado · Podrás pedir un nuevo cambio en ${freshCooldown.daysRemaining} ${
                freshCooldown.daysRemaining === 1 ? 'día' : 'días'
              }`
            );
            return;
          }
        }
      }

      const chosenGoal = String(advisoryGoal || ADVISORY_GOALS[0]).trim();
      const requestType = `Asesoría · ${chosenGoal}`;
      const isGeneralOption = selectedCoachObj?.id === '__general__';
      const chosenCoachId = isGeneralOption ? '' : selectedCoachObj?.id || '';
      const chosenCoachName = selectedCoachObj?.name || coachNombre;
      const chosenCoachPhone =
        selectedCoachObj?.phone || gymConfig?.whatsappNumero || '5219711160394';
      const nowIso = new Date().toISOString();
      const nextAllowedIso = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
      const payload = {
        memberId: member.id,
        memberName: member.nombre || member.name || 'Socio',
        memberPhone: member.telefono || member.phone || '',
        coachId: chosenCoachId,
        coachName: chosenCoachName,
        coachPhone: chosenCoachPhone,
        requestType,
        muscle: chosenGoal,
        frequency: Number(member.diasPorSemana || 4),
        autoApply: false,
        nota: freqNote.trim(),
        coachAsignado: chosenCoachName,
        nextAllowedAt: nextAllowedIso,
      };
      let res = null;
      if (onSubmitFrequencyRequest) {
        res = await onSubmitFrequencyRequest(payload, portalSession?.portalToken || '');
      } else if (isSupabaseConfigured()) {
        res = await createCoachRequestInCloud({
          gymId,
          memberId: member.id,
          memberName: payload.memberName,
          memberPhone: payload.memberPhone,
          coachId: chosenCoachId,
          coachName: chosenCoachName,
          requestType,
          notes: payload.nota,
        });
        if (!res?.ok && !res?.blockedByCooldown) {
          const fallbackApi = await backendSync.createFrequencyRequest(
            payload,
            portalSession?.portalToken || ''
          );
          if (fallbackApi?.ok !== false) res = fallbackApi;
        }
      } else {
        res = await backendSync.createFrequencyRequest(
          payload,
          portalSession?.portalToken || ''
        );
      }

      if (res && res.blockedByCooldown) {
        if (res.request) setLatestCloudCoachReq(res.request);
        setFreqErrorMsg(
          res.message ||
            `Coach solicitado · Podrás pedir un nuevo cambio en ${res.daysRemaining || 30} días`
        );
        return;
      }

      if (res && res.ok === false && !res.offlineQueued && !res.request) {
        setFreqErrorMsg(res.error || res.message || 'No se pudo enviar tu solicitud al coach.');
        return;
      }

      const savedReq = res?.request || {
        id: `CREQ-${Date.now()}`,
        memberId: member.id,
        member_id: member.id,
        memberNombre: payload.memberName,
        member_name: payload.memberName,
        memberPhone: payload.memberPhone,
        coachId: chosenCoachId,
        coach_id: chosenCoachId,
        coachName: chosenCoachName,
        coach_name: chosenCoachName,
        coachPhone: chosenCoachPhone,
        request_type: requestType,
        muscle: chosenGoal,
        nota: payload.nota,
        notes: payload.nota,
        estado: 'pendiente',
        status: 'pendiente',
        created_at: nowIso,
        createdAt: nowIso,
        next_allowed_at: res?.nextAllowedAt || nextAllowedIso,
      };
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(
            `jso_coach_req_lock_${member.id}`,
            JSON.stringify(savedReq)
          );
        }
      } catch {
        // ignore storage errors
      }
      setLatestCloudCoachReq(savedReq);
      setRemoteFrequencyRequests((prev) => [
        savedReq,
        ...(prev || []).filter((x) => x.id !== savedReq.id),
      ]);
      setLastSubmittedCoachReq({ ...savedReq, coachPhone: chosenCoachPhone, coachName: chosenCoachName });
      setFreqNote('');
      setFreqStatusMsg(
        `✅ Solicitud enviada a ${chosenCoachName} (${chosenGoal}). Ya aparece en su bandeja pendiente.`
      );
    } catch (err) {
      setFreqErrorMsg(err?.message || 'Error al enviar solicitud al coach.');
    } finally {
      setIsSubmittingFreq(false);
    }
  };

  const handleSelectRoutineAdjustment = (mode) => {
    setRoutineAdjustmentMode(mode);
    if (mode === 'recuperar') {
      setSelectedDayKey(todayKey);
    }
    try {
      if (member?.id && typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(`gymflow_portal_adj_${member.id}_${todayISO}`, mode);
      }
    } catch {
      // ignore
    }
  };

  const handleConfirmMissedWorkoutChoice = () => {
    const mode = missedWorkoutChoice === 'recuperar' ? 'recuperar' : 'normal';
    const dayLabel = attendanceStats?.missedLastWorkout?.dayLabel || '';
    handleSelectRoutineAdjustment(mode);
    userPickedDayRef.current = true;
    setSelectedDayKey(todayKey);
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(`bh_missed_confirmed_${member?.id || 'guest'}`, todayISO);
      }
    } catch {
      // ignore
    }
    setMissedWorkoutConfirmedDate(todayISO);
    setMissedConfirmFeedback(
      mode === 'recuperar' && dayLabel
        ? `✓ Rutina del ${dayLabel} cargada para entrenar hoy.`
        : '✓ Continuarás con tu rutina de hoy.'
    );
    setTimeout(() => {
      setMissedConfirmFeedback('');
    }, 3500);
  };

  const handleSubmitNotice = async (e) => {
    e.preventDefault();
    if (!member || isSendingNotice) return;
    setNoticeError('');
    setNoticeMessage('');

    if (memberPendingNotices.length > 0) {
      setNoticeError('Ya tienes un aviso pendiente de confirmación en recepción.');
      return;
    }
    if (!/^\d{2}:\d{2}$/.test(String(horaLlegada || ''))) {
      setNoticeError('Indica una hora aproximada de llegada válida.');
      return;
    }

    setIsSendingNotice(true);
    try {
      const result = await onSubmitPaymentNotice?.(
        {
          memberId: member.id,
          memberNombre: member.nombre,
          telefono: member.telefono,
          cuandoPaga,
          horaLlegada,
          metodoPago,
          tarifa: tarifaNotice,
        },
        portalSession?.portalToken || ''
      );
      if (result && result.ok === false) {
        setNoticeError(result.error || 'No se pudo enviar el aviso de pago.');
        return;
      }
      if (result === false) {
        setNoticeError('No se pudo registrar tu aviso de pago. Intenta nuevamente.');
        return;
      }

      const createdNotice = result?.notice || result;
      setShowNoticeForm(false);
      if (createdNotice && typeof createdNotice === 'object') {
        const baseNotices = Array.isArray(remoteNotices) ? remoteNotices : [];
        const nextRemoteNotices = createdNotice.id
          ? [createdNotice, ...baseNotices.filter((n) => n.id !== createdNotice.id)]
          : [createdNotice, ...baseNotices];
        setRemoteNotices(nextRemoteNotices);
        try {
          if (portalSession) {
            savePortalSession({ ...portalSession, paymentNotices: nextRemoteNotices });
          }
        } catch {
          // ignore
        }
      }
      setNoticeMessage(
        `Aviso enviado a recepción para ${cuandoPaga} (${horaLlegada} · ${metodoPago}).`
      );
    } catch (err) {
      setNoticeError(err?.message || 'Error al enviar el aviso de pago.');
    } finally {
      setIsSendingNotice(false);
    }
  };

  const handleConfirmCancelPaymentNotice = async (notice) => {
    if (!notice?.id || isCancellingNotice) return;
    setNoticeError('');
    setNoticeMessage('');
    setIsCancellingNotice(true);
    try {
      const res = await onCancelPaymentNotice?.(notice.id);
      if (res && res.ok === false) {
        setNoticeError(res.error || 'No se pudo cancelar el aviso de pago.');
        return;
      }
      const nowIso = new Date().toISOString();
      const baseNotices = Array.isArray(remoteNotices) ? remoteNotices : [];
      const nextRemoteNotices = baseNotices.map((n) =>
        n?.id === notice.id ? { ...n, estado: 'cancelado', cancelledAt: nowIso } : n
      );
      setRemoteNotices(nextRemoteNotices);
      try {
        if (portalSession) {
          savePortalSession({ ...portalSession, paymentNotices: nextRemoteNotices });
        } else if (typeof window !== 'undefined' && window.localStorage) {
          const rawSess = window.localStorage.getItem('jso_member_session');
          if (rawSess) {
            const parsed = JSON.parse(rawSess);
            if (parsed && typeof parsed === 'object') {
              const updatedList = Array.isArray(parsed.paymentNotices)
                ? parsed.paymentNotices.map((n) =>
                    n?.id === notice.id ? { ...n, estado: 'cancelado', cancelledAt: nowIso } : n
                  )
                : nextRemoteNotices;
              window.localStorage.setItem(
                'jso_member_session',
                JSON.stringify({ ...parsed, paymentNotices: updatedList })
              );
            }
          }
        }
      } catch {
        // ignore localStorage errors
      }
      setConfirmingCancelNoticeId(null);
      setNoticeMessage('Aviso de pago cancelado. Ya puedes enviar uno nuevo si lo necesitas.');
    } catch (err) {
      setNoticeError(err?.message || 'No se pudo cancelar el aviso de pago.');
    } finally {
      setIsCancellingNotice(false);
    }
  };

  const sanitizeMeasurementInput = (raw) => {
    let cleaned = String(raw ?? '')
      .replace(/,/g, '.')
      .replace(/[^0-9.]/g, '');
    const dotIdx = cleaned.indexOf('.');
    if (dotIdx !== -1) {
      const intPart = cleaned.slice(0, dotIdx);
      const decPart = cleaned.slice(dotIdx + 1).replace(/\./g, '').slice(0, 1);
      cleaned = `${intPart}.${decPart}`;
    }
    return cleaned.slice(0, 5);
  };

  const handleSaveWeight = async (e) => {
    e.preventDefault();
    if (!member || isSavingWeight) return;
    setWeightError('');
    setWeightMessage('');

    const rawW = String(weightInput ?? '').trim();
    const rawH = String(heightInput ?? '').trim() || (member?.estaturaCm ? String(member.estaturaCm) : '');
    const parsedKg = rawW !== '' ? Number(rawW) : Number.NaN;
    const parsedHeight = rawH !== '' ? Number(rawH) : Number.NaN;

    if (!Number.isFinite(parsedKg) || parsedKg < 25 || parsedKg > 250) {
      setWeightError('El peso debe estar entre 25 y 250 kg.');
      return;
    }
    if (!Number.isFinite(parsedHeight) || parsedHeight < 100 || parsedHeight > 230) {
      setWeightError('La estatura debe estar entre 100 y 230 cm.');
      return;
    }

    const validateOptionalCm = (rawVal, label, min, max) => {
      const cleaned = String(rawVal ?? '').trim();
      if (!cleaned) return { ok: true, value: null };
      const n = Number(cleaned);
      if (!Number.isFinite(n) || n < min || n > max) {
        return {
          ok: false,
          error: `${label} debe estar entre ${min} y ${max} cm.`,
        };
      }
      return { ok: true, value: Math.round(n * 10) / 10 };
    };

    const bicepsCheck = validateOptionalCm(bicepsInput, 'El bíceps', 15, 180);
    if (!bicepsCheck.ok) {
      setWeightError(bicepsCheck.error);
      return;
    }
    const chestCheck = validateOptionalCm(chestInput, 'El pecho', 15, 180);
    if (!chestCheck.ok) {
      setWeightError(chestCheck.error);
      return;
    }
    const waistCheck = validateOptionalCm(waistInput, 'La cintura', 40, 180);
    if (!waistCheck.ok) {
      setWeightError(waistCheck.error);
      return;
    }
    const thighCheck = validateOptionalCm(thighInput, 'El muslo', 15, 180);
    if (!thighCheck.ok) {
      setWeightError(thighCheck.error);
      return;
    }

    const roundedKg = Math.round(parsedKg * 10) / 10;
    const roundedCm = Math.round(parsedHeight);
    const bicepsCm = bicepsCheck.value;
    const chestCm = chestCheck.value;
    const waistCm = waistCheck.value;
    const thighCm = thighCheck.value;

    setIsSavingWeight(true);
    try {
      const cloudRes = isSupabaseConfigured()
        ? await saveMemberBiometricsToCloud({
            memberId: member.id,
            gymId,
            pesoKg: roundedKg,
            estaturaCm: roundedCm,
            fecha: todayISO,
            existingHistory: rawMember?.weight_history ?? rawMember?.pesoHistorial ?? [],
          })
        : null;

      if (cloudRes && cloudRes.ok === false && !cloudRes.isNetworkError) {
        setWeightError(cloudRes.message || 'No se pudo guardar en Supabase.');
        return;
      }

      const localRes = await onSaveWeight?.(
        {
          memberId: member.id,
          pesoKg: roundedKg,
          estaturaCm: roundedCm,
          fecha: todayISO,
        },
        portalSession?.portalToken || ''
      );

      if (isSupabaseConfigured()) {
        const measRes = await saveMemberMeasurementInCloud({
          memberId: member.id,
          weight_kg: roundedKg,
          height_cm: roundedCm,
          biceps_cm: bicepsCm,
          chest_cm: chestCm,
          waist_cm: waistCm,
          thigh_cm: thighCm,
          dateISO: todayISO,
        });
        if (measRes?.ok && measRes.measurement) {
          setRemoteMeasurements((prev) => [...(prev || []), measRes.measurement]);
        }
      }

      const nextWeightHistory =
        cloudRes?.weight_history ||
        localRes?.member?.pesoHistorial || [
          ...(rawMember?.weight_history || rawMember?.pesoHistorial || []).filter(
            (w) => w.fecha !== todayISO
          ),
          {
            fecha: todayISO,
            pesoKg: roundedKg,
            estaturaCm: roundedCm,
            bmi: Number((roundedKg / ((roundedCm / 100) ** 2)).toFixed(1)),
            updated_at: new Date().toISOString(),
          },
        ].sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));

      const nextMember = sanitizeMemberForClientPortal({
        ...(localRes?.member || rawMember),
        estaturaCm: roundedCm,
        pesoHistorial: nextWeightHistory,
        weight_history: nextWeightHistory,
      });

      setRemoteMember(nextMember);
      setWeightMessage('✅ Peso y medidas guardados en tu perfil');
    } catch (err) {
      setWeightError(err?.message || 'Error al guardar las medidas de hoy.');
    } finally {
      setIsSavingWeight(false);
    }
  };

  const handleFinishDailyRoutine = async (dayPlan, options = {}) => {
    const skipWorkoutSessionInsert = Boolean(options?.skipWorkoutSessionInsert);
    if (!member?.id || isCompletingRoutine) return;
    const isOwnRoutine = Boolean(ownRoutineMode);
    const targetDayKey = String(dayPlan?.dayKey || todayKey || '').trim();
    if (
      skipWorkoutSessionInsert &&
      ((isOwnRoutine && member?.routine?.completedDays?.[todayISO]?.status === 'external') ||
        (!isOwnRoutine && targetDayKey && completedDayKeysToday.includes(targetDayKey)))
    ) {
      return;
    }
    setIsCompletingRoutine(true);
    setRoutineCompleteMessage('');
    try {
      if (isOwnRoutine) {
        const extRes = await saveExternalHomeWorkoutInCloud({
          memberId: member.id,
          gymId: member?.gym_id || gymId,
          dateISO: todayISO,
          existingRoutine: rawMember?.routine || member?.routine || {},
          existingStreak: attendanceStats?.rachaActual ?? member?.streak ?? 0,
        });
        const nextStreakVal = Math.max(
          1,
          Number(extRes?.streak ?? currentStreak ?? member?.streak ?? 1) || 1
        );
        if (isSupabaseConfigured() && !skipWorkoutSessionInsert) {
          await finalizeWorkoutSessionInCloud({
            memberId: member.id,
            memberName: member.nombre || member.name || 'Socio',
            gymId: member?.gym_id || gymId || 'black-horse',
            dayLabel: 'Rutina propia',
            exercisesCompleted: [],
            streakAfter: nextStreakVal,
          }).catch(() => null);
          setMemberRecentWorkoutSessions((prev) => [
            {
              id: `LOCAL-${Date.now()}`,
              day_label: 'Rutina propia',
              exercises_completed: 0,
              completed_at: new Date().toISOString(),
            },
            ...(Array.isArray(prev) ? prev : []),
          ]);
        }
        const nowIso = new Date().toISOString();
        try {
          if (typeof window !== 'undefined' && window.localStorage) {
            window.localStorage.setItem(`${BH_WORKOUT_DONE_PREFIX}${member.id}_${todayISO}`, '1');
            window.localStorage.setItem(`gymflow_portal_routine_done_${member.id}_${todayISO}`, '1');
          }
        } catch {
          // ignore
        }
        stopRestTimer();
        setSessionStartedAt(null);
        setOwnRoutineMode(false);
        setActiveWorkoutContext(null);
        setWorkoutViewState('preview');
        setReopenedDayKeysToday((prev) =>
          (prev || []).filter((k) => String(k || '').trim() !== targetDayKey)
        );
        setLocalRoutineCompletedToday(true);
        setExternalWorkoutMsg(extRes?.message || 'Entreno con rutina propia guardado hoy.');
        setRoutineCompleteMessage('✓ Rutina propia finalizada hoy');
        const nextMember = sanitizeMemberForClientPortal({
          ...(rawMember || member),
          routine: extRes?.routine || (rawMember?.routine ?? member?.routine),
          streak: extRes?.streak ?? (rawMember?.streak ?? member?.streak),
          rachaActual: extRes?.streak ?? (rawMember?.rachaActual ?? member?.rachaActual),
          last_workout_completed_at: nowIso,
          lastWorkoutCompletedAt: nowIso,
        });
        setRemoteMember(nextMember);
        if (portalSession && nextMember) {
          savePortalSession({ ...portalSession, memberSnapshot: nextMember });
        }
        return;
      }

      const baseRoutine = rawMember?.routine ?? rawMember?.rutinaSemanal ?? {};
      const prevCloudEntry = baseRoutine?.completedDays?.[todayISO];
      const nextCompletedDayKeys = Array.from(
        new Set(
          [
            ...completedDayKeysToday,
            ...(Array.isArray(prevCloudEntry?.completedDayKeys) ? prevCloudEntry.completedDayKeys : []),
            ...(prevCloudEntry?.dayKey ? [prevCloudEntry.dayKey] : []),
            targetDayKey,
          ]
            .map((k) => String(k || '').trim())
            .filter(Boolean)
        )
      );
      const doneTotal = doneCount > 0 ? doneCount : Math.max(1, activeExercises.length);
      const cloudRes = isSupabaseConfigured()
        ? await completeMemberDailyRoutineInCloud({
            memberId: member.id,
            gymId,
            routine: baseRoutine,
            dayKey: targetDayKey,
            dateISO: todayISO,
            completedExercises,
          })
        : null;

      if (isSupabaseConfigured() && !skipWorkoutSessionInsert) {
        await finalizeWorkoutSessionInCloud({
          memberId: member.id,
          memberName: member.nombre || member.name || 'Socio',
          gymId: member?.gym_id || gymId || 'black-horse',
          dayLabel: dayPlan?.dayLabel || dayPlan?.focusLabel || 'Hoy',
          exercisesCompleted: doneTotal,
          streakAfter: Math.max(1, Number(currentStreak) || 1),
        }).catch(() => null);
        setMemberRecentWorkoutSessions((prev) => [
          {
            id: `LOCAL-${Date.now()}`,
            day_label: dayPlan?.dayLabel || dayPlan?.focusLabel || 'Hoy',
            exercises_completed: doneTotal,
            completed_at: new Date().toISOString(),
          },
          ...(Array.isArray(prev) ? prev : []),
        ]);
      }

      const nowIso = new Date().toISOString();
      const baseUpdatedRoutine = cloudRes?.routine || {
        ...(typeof baseRoutine === 'object' ? baseRoutine : {}),
        lastCompletedDate: todayISO,
        lastWorkoutCompletedAt: nowIso,
        activeSessionDate: null,
      };
      const updatedRoutine = {
        ...baseUpdatedRoutine,
        completedDays: {
          ...(baseUpdatedRoutine?.completedDays || baseRoutine?.completedDays || {}),
          [todayISO]: {
            ...(baseUpdatedRoutine?.completedDays?.[todayISO] || {}),
            dayKey: targetDayKey,
            completedDayKeys: nextCompletedDayKeys,
            status: 'completed',
            completedAt: nowIso,
            exercises: completedExercises,
          },
        },
      };

      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(`${BH_WORKOUT_DONE_PREFIX}${member.id}_${todayISO}`, '1');
          window.localStorage.setItem(`gymflow_portal_routine_done_${member.id}_${todayISO}`, '1');
          window.localStorage.setItem(
            `gymflow_portal_routine_done_keys_${member.id}_${todayISO}`,
            JSON.stringify(nextCompletedDayKeys)
          );
        }
      } catch {
        // ignore
      }
      stopRestTimer();
      setSessionStartedAt(null);
      setActiveWorkoutContext(null);
      setWorkoutViewState('preview');
      setReopenedDayKeysToday((prev) =>
        (prev || []).filter((k) => String(k || '').trim() !== targetDayKey)
      );
      setCompletedDayKeysToday(nextCompletedDayKeys);
      setLocalRoutineCompletedToday(true);
      setRoutineCompleteMessage('✓ Entrenamiento de hoy finalizado');
      const nextMember = sanitizeMemberForClientPortal({
        ...rawMember,
        routine: updatedRoutine,
        last_workout_completed_at: nowIso,
        lastWorkoutCompletedAt: nowIso,
      });
      setRemoteMember(nextMember);
      if (portalSession && nextMember) {
        savePortalSession({ ...portalSession, memberSnapshot: nextMember });
      }
    } finally {
      setIsCompletingRoutine(false);
    }
  };

  const handleReopenDailySession = (dayKey) => {
    const cleanKey = String(dayKey || todayKey || '').trim();
    const nextKeys = (completedDayKeysToday || []).filter(
      (k) => String(k || '').trim() !== cleanKey
    );
    setCompletedDayKeysToday(nextKeys);
    if (cleanKey) {
      setReopenedDayKeysToday((prev) =>
        Array.from(new Set([...(prev || []), cleanKey].filter(Boolean)))
      );
    }
    if (nextKeys.length === 0) {
      setLocalRoutineCompletedToday(false);
    }
    setRoutineCompleteMessage('');
    try {
      if (typeof window !== 'undefined' && window.localStorage && member?.id) {
        if (nextKeys.length > 0) {
          window.localStorage.setItem(
            `gymflow_portal_routine_done_keys_${member.id}_${todayISO}`,
            JSON.stringify(nextKeys)
          );
        } else {
          window.localStorage.removeItem(`${BH_WORKOUT_DONE_PREFIX}${member.id}_${todayISO}`);
          window.localStorage.removeItem(`gymflow_portal_routine_done_${member.id}_${todayISO}`);
          window.localStorage.removeItem(
            `gymflow_portal_routine_done_keys_${member.id}_${todayISO}`
          );
        }
      }
    } catch {
      // ignore
    }
    const baseRoutine = rawMember?.routine ?? member?.routine;
    if (baseRoutine && typeof baseRoutine === 'object') {
      const prevEntry = baseRoutine?.completedDays?.[todayISO];
      if (prevEntry && typeof prevEntry === 'object') {
        const filteredCloudKeys = (
          Array.isArray(prevEntry.completedDayKeys) ? prevEntry.completedDayKeys : []
        ).filter((k) => String(k || '').trim() !== cleanKey);
        const nextRoutine = {
          ...baseRoutine,
          completedDays: {
            ...(baseRoutine.completedDays || {}),
            [todayISO]: {
              ...prevEntry,
              completedDayKeys: filteredCloudKeys,
              ...(filteredCloudKeys.length === 0 ? { status: 'reopened', dayKey: '' } : {}),
            },
          },
        };
        const nextMember = sanitizeMemberForClientPortal({
          ...(rawMember || member),
          routine: nextRoutine,
        });
        setRemoteMember(nextMember);
      }
    }
  };

  const persistRoutinePreferences = async ({
    nextTemplates,
    nextSchedule,
    nextUseCustomWeek,
  } = {}) => {
    const cleanTemplates = Array.isArray(nextTemplates) ? nextTemplates : customTemplates;
    const cleanSchedule =
      nextSchedule && typeof nextSchedule === 'object' && !Array.isArray(nextSchedule)
        ? nextSchedule
        : customWeekSchedule;
    const cleanUseWeek =
      typeof nextUseCustomWeek === 'boolean' ? nextUseCustomWeek : useCustomWeek;

    if (Array.isArray(nextTemplates)) setCustomTemplates(cleanTemplates);
    if (nextSchedule !== undefined) setCustomWeekSchedule(cleanSchedule);
    if (typeof nextUseCustomWeek === 'boolean') setUseCustomWeek(cleanUseWeek);

    if (member?.id) {
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(
            `bh_custom_templates_${member.id}`,
            JSON.stringify(cleanTemplates)
          );
          window.localStorage.setItem(
            `bh_custom_week_schedule_${member.id}`,
            JSON.stringify(cleanSchedule)
          );
          window.localStorage.setItem(
            `bh_use_custom_week_${member.id}`,
            String(cleanUseWeek)
          );
        }
      } catch {
        // ignore storage quota errors
      }
    }
    const baseRoutine = rawMember?.routine ?? member?.routine ?? {};
    const nextBaseRoutine = {
      ...(typeof baseRoutine === 'object' && baseRoutine ? baseRoutine : {}),
      customWeekSchedule: cleanSchedule,
      useCustomWeek: cleanUseWeek,
    };
    const nextRoutine = {
      ...nextBaseRoutine,
      customTemplates: cleanTemplates,
    };
    const nextMember = sanitizeMemberForClientPortal({
      ...(rawMember || member),
      routine: nextRoutine,
    });
    if (nextMember) {
      setRemoteMember(nextMember);
      if (portalSession) {
        savePortalSession({ ...portalSession, memberSnapshot: nextMember });
      }
    }
    setPlantillasErrorMsg('');
    if (!hasCloudPortal || !member?.id) {
      const localOnlyMsg = 'Guardado solo en este dispositivo. Sin conexión con la nube, reintenta.';
      setPlantillasErrorMsg(localOnlyMsg);
      setPlantillasToastMsg('');
      return { ok: false, message: localOnlyMsg };
    }
    const res = await saveMemberCustomTemplatesInCloud({
      memberId: member.id,
      gymId: member?.gym_id || gymId,
      existingRoutine: nextBaseRoutine,
      customTemplates: cleanTemplates,
    });
    if (!res?.ok) {
      const failMsg =
        res?.message && !/sin conexión/i.test(res.message)
          ? `Guardado solo en este dispositivo. Error en la nube: ${res.message}`
          : 'Guardado solo en este dispositivo. Sin conexión con la nube, reintenta.';
      setPlantillasErrorMsg(failMsg);
      setPlantillasToastMsg('');
      return { ok: false, message: failMsg };
    }
    return { ok: true, message: res?.message || 'Plantillas guardadas en la nube ✓' };
  };

  const persistCustomTemplates = async (nextTemplates) => {
    return await persistRoutinePreferences({ nextTemplates });
  };

  const handleSaveTemplateModal = async () => {
    if (!templateModalState || isSavingTemplate) return;
    const cleanName = String(templateModalState.name || '').trim();
    const validExercises = Array.isArray(templateModalState.exercises)
      ? templateModalState.exercises.filter((ex) => ex && (ex.name || ex.ejercicio))
      : [];
    if (!cleanName || validExercises.length === 0) return;

    setIsSavingTemplate(true);
    try {
      const normalizedExs = normalizeSupersetGroups(
        validExercises.map((ex, idx) => ({
          uid: ex.uid || `TPL-EX-${Date.now()}-${idx}`,
          id: ex.id || undefined,
          name: ex.name || ex.ejercicio,
          ejercicio: ex.name || ex.ejercicio,
          muscle_group: ex.muscle_group || 'General',
          equipment_type: ex.equipment_type || 'Máquina',
          animation_url: ex.animation_url || '',
          series: Math.max(1, Math.min(10, Number(ex.series) || 4)),
          reps: String(ex.reps || '10–12 reps').trim() || '10–12 reps',
          descansoSeg: Number(ex.descansoSeg) || 90,
          ...(ex.supersetGroup ? { supersetGroup: String(ex.supersetGroup).trim() } : {}),
        }))
      );
      const tplId =
        templateModalState.mode === 'edit' && templateModalState.id
          ? templateModalState.id
          : `tpl-${Date.now()}`;
      const nextItem = {
        id: tplId,
        name: cleanName,
        includeWarmupStretch: templateModalState.includeWarmupStretch !== false,
        updatedAt: new Date().toISOString(),
        exercises: normalizedExs,
      };
      const existsIdx = customTemplates.findIndex((t) => String(t.id) === String(tplId));
      const nextList =
        existsIdx >= 0
          ? customTemplates.map((t, idx) => (idx === existsIdx ? nextItem : t))
          : [nextItem, ...customTemplates];
      const assignDayKey = templateModalState.assignToWeekDayKey || '';
      let saveRes;
      if (assignDayKey) {
        const nextSched = {
          ...(customWeekSchedule || {}),
          [assignDayKey]: nextItem.id,
        };
        setActiveCustomTemplateId('');
        applyTodayOverrideWorkout(null);
        saveRes = await persistRoutinePreferences({
          nextTemplates: nextList,
          nextSchedule: nextSched,
          nextUseCustomWeek: true,
        });
      } else {
        saveRes = await persistCustomTemplates(nextList);
      }
      if (saveRes?.ok) {
        setPlantillasToastMsg(`✓ "${cleanName}" guardada en la nube`);
        setTimeout(() => setPlantillasToastMsg(''), 3500);
      }
      setTemplateModalState(null);
    } finally {
      setIsSavingTemplate(false);
    }
  };

  const handleUseTemplateToday = (tplTarget) => {
    if (!tplTarget) return;
    const exList = Array.isArray(tplTarget.exercises) ? tplTarget.exercises : [];
    setOwnRoutineMode(false);
    setActiveCustomTemplateId('');
    setActiveExerciseIdx(0);
    setActiveSupersetPartIdx(0);
    applyTodayOverrideWorkout({
      kind: 'template',
      sourceId: tplTarget.templateId || tplTarget.id,
      dayKey: tplTarget.dayKey || `tpl-${tplTarget.templateId || tplTarget.id}`,
      label: tplTarget.title || tplTarget.name || 'Entreno de hoy',
      focusLabel: tplTarget.title || tplTarget.name || 'Entreno de hoy',
      isCustomTemplate: true,
      exercises: exList,
    });
    setActiveTab('rutinas');
    setRoutineSubTab('entrenar');
    setWorkoutViewState('preview');
  };

  const handleApplyWeeklyPlan = async (plan) => {
    if (!plan || isSavingTemplate) return;
    setIsSavingTemplate(true);
    try {
      const catalog =
        Array.isArray(remoteExercises) && remoteExercises.length > 0
          ? remoteExercises
          : machinesList;
      const { nextTemplates, nextSchedule } = buildWeeklyPlanApplicationPayload(
        plan,
        catalog,
        customTemplates
      );
      setActiveCustomTemplateId('');
      applyTodayOverrideWorkout(null);
      setActiveExerciseIdx(0);
      setActiveSupersetPartIdx(0);
      setEditingWeekDayKey(realTodayKey || 'lun');
      setWorkoutViewState('preview');
      const saveRes = await persistRoutinePreferences({
        nextTemplates,
        nextSchedule,
        nextUseCustomWeek: true,
      });
      if (saveRes?.ok) {
        setPlantillasToastMsg(
          `✓ Plan "${plan.title}" (${plan.daysPerWeek}d) aplicado a Mi Semana y guardado en la nube`
        );
        setTimeout(() => setPlantillasToastMsg(''), 4500);
      }
    } finally {
      setIsSavingTemplate(false);
    }
  };

  const openShareCustomRoutineModal = (tpl) => {
    if (!tpl) return;
    const exList = Array.isArray(tpl.exercises) ? tpl.exercises : [];
    if (exList.length === 0) {
      setPlantillasErrorMsg('Agrega al menos 1 ejercicio antes de compartir esta rutina.');
      setTimeout(() => setPlantillasErrorMsg(''), 3000);
      return;
    }
    const normalizedExs = normalizeSupersetGroups(
      exList.map((ex, idx) => ({
        uid: ex.uid || `SR-EX-${Date.now()}-${idx}`,
        id: ex.id || undefined,
        name: ex.name || ex.ejercicio || `Ejercicio ${idx + 1}`,
        ejercicio: ex.name || ex.ejercicio || `Ejercicio ${idx + 1}`,
        muscle_group: ex.muscle_group || 'General',
        equipment_type: ex.equipment_type || 'Máquina',
        animation_url: ex.animation_url || '',
        series: Math.max(1, Math.min(10, Number(ex.series) || 4)),
        reps: String(ex.reps || '10–12 reps').trim() || '10–12 reps',
        descansoSeg: Number(ex.descansoSeg) || 90,
        ...(ex.supersetGroup ? { supersetGroup: String(ex.supersetGroup).trim() } : {}),
      }))
    );
    const primaryMuscle = String(normalizedExs[0]?.muscle_group || 'Hipertrofia').trim();
    setShareRoutineError('');
    setShareRoutineModalState({
      routineType: 'single',
      sourceId: tpl.id,
      title: String(tpl.name || 'Mi Rutina').trim(),
      description: '',
      focus: primaryMuscle || 'Hipertrofia',
      daysPerWeek: 1,
      payload: {
        name: String(tpl.name || 'Mi Rutina').trim(),
        includeWarmupStretch: tpl.includeWarmupStretch !== false,
        exercises: normalizedExs,
      },
    });
  };

  const openShareWeeklyScheduleModal = () => {
    const scheduleSnapshot = {};
    let activeDaysCount = 0;
    const allMuscles = [];
    CUSTOM_WEEK_DAYS.forEach((wd) => {
      const assignedId = customWeekSchedule?.[wd.key];
      if (!assignedId || assignedId === 'rest') {
        scheduleSnapshot[wd.key] = null;
        return;
      }
      const foundTpl =
        customTemplates.find((t) => String(t.id) === String(assignedId)) ||
        readyGymTemplates.find((t) => String(t.id) === String(assignedId)) ||
        null;
      const exList = Array.isArray(foundTpl?.exercises) ? foundTpl.exercises : [];
      if (!foundTpl || exList.length === 0) {
        scheduleSnapshot[wd.key] = null;
        return;
      }
      activeDaysCount += 1;
      exList.forEach((ex) => {
        if (ex?.muscle_group) allMuscles.push(String(ex.muscle_group));
      });
      scheduleSnapshot[wd.key] = {
        name: foundTpl.name || wd.label,
        includeWarmupStretch: foundTpl.includeWarmupStretch !== false,
        exercises: normalizeSupersetGroups(
          exList.map((ex, idx) => ({
            uid: ex.uid || `SRW-${wd.key}-${Date.now()}-${idx}`,
            id: ex.id || undefined,
            name: ex.name || ex.ejercicio || `Ejercicio ${idx + 1}`,
            ejercicio: ex.name || ex.ejercicio || `Ejercicio ${idx + 1}`,
            muscle_group: ex.muscle_group || 'General',
            equipment_type: ex.equipment_type || 'Máquina',
            animation_url: ex.animation_url || '',
            series: Math.max(1, Math.min(10, Number(ex.series) || 4)),
            reps: String(ex.reps || '10–12 reps').trim() || '10–12 reps',
            descansoSeg: Number(ex.descansoSeg) || 90,
            ...(ex.supersetGroup ? { supersetGroup: String(ex.supersetGroup).trim() } : {}),
          }))
        ),
      };
    });

    if (activeDaysCount === 0) {
      setPlantillasErrorMsg('Asigna al menos 1 día de entrenamiento en Mi Semana para compartirla.');
      setTimeout(() => setPlantillasErrorMsg(''), 3500);
      return;
    }

    const combinedText = normalizeExerciseText(allMuscles.join(' '));
    let inferredFocus = 'Hipertrofia';
    if (/glute|femoral|cuadricep|pierna/.test(combinedText) && !/pecho|espalda/.test(combinedText)) {
      inferredFocus = 'Glúteo y Pierna';
    } else if (/pecho|espalda|hombro/.test(combinedText) && !/cuadricep|femoral/.test(combinedText)) {
      inferredFocus = 'Tren Superior';
    }
    setShareRoutineError('');
    setShareRoutineModalState({
      routineType: 'weekly',
      title: `Plan ${activeDaysCount} Días`,
      description: '',
      focus: inferredFocus,
      daysPerWeek: activeDaysCount,
      payload: {
        schedule: scheduleSnapshot,
      },
    });
  };

  const handlePublishSharedRoutine = async (e) => {
    if (e?.preventDefault) e.preventDefault();
    if (!shareRoutineModalState || isPublishingSharedRoutine) return;
    const cleanTitle = String(shareRoutineModalState.title || '').trim();
    const cleanDesc = String(shareRoutineModalState.description || '').trim();
    const titleCheck = validateCommunityText(cleanTitle);
    if (!titleCheck.ok) {
      setShareRoutineError(titleCheck.reason || 'Título inválido.');
      return;
    }
    if (cleanDesc) {
      const descCheck = validateCommunityText(cleanDesc, { allowEmpty: true });
      if (!descCheck.ok) {
        setShareRoutineError(descCheck.reason || 'Descripción inválida.');
        return;
      }
    }
    setShareRoutineError('');
    setIsPublishingSharedRoutine(true);
    try {
      const currentGymId = member?.gym_id || gymId || 'black-horse';
      const authorRole = isCoachMember ? 'coach' : 'member';
      const res = await publishSharedRoutineInCloud({
        gymId: currentGymId,
        authorId: member?.id || sessionMemberId || null,
        authorName: member?.nombre || member?.name || 'Socio',
        authorRole,
        routineType: shareRoutineModalState.routineType,
        title: cleanTitle,
        description: cleanDesc,
        focus: shareRoutineModalState.focus || 'Hipertrofia',
        daysPerWeek: shareRoutineModalState.daysPerWeek || 1,
        payload: shareRoutineModalState.payload || {},
      });
      if (!res?.ok) {
        setShareRoutineError(res?.message || 'No se pudo compartir tu rutina.');
        return;
      }
      if (res.data) {
        setSharedRoutines((prev) => [res.data, ...prev]);
      }
      setShareRoutineModalState(null);
      setPlantillasCatalogTab('comunidad');
      setPlantillasToastMsg('¡Rutina compartida con la comunidad! ✓');
      setTimeout(() => setPlantillasToastMsg(''), 4000);
    } finally {
      setIsPublishingSharedRoutine(false);
    }
  };

  const handleUseSharedRoutine = async (sharedItem) => {
    if (!sharedItem || usingSharedRoutineId) return;
    setUsingSharedRoutineId(sharedItem.id);
    setPlantillasErrorMsg('');
    try {
      const catalog =
        Array.isArray(remoteExercises) && remoteExercises.length > 0
          ? remoteExercises
          : machinesList;
      const resolveExList = (rawList, prefixKey) =>
        normalizeSupersetGroups(
          (Array.isArray(rawList) ? rawList : []).map((rawEx, idx) => {
            const matched = resolveExerciseWithAliases(rawEx, catalog, null, prefixKey, idx);
            return {
              ...matched,
              uid: `SH-${Date.now()}-${idx}`,
              series: Math.max(1, Math.min(10, Number(rawEx?.series ?? matched?.series ?? 4) || 4)),
              reps: String(rawEx?.reps || matched?.reps || '10–12 reps').trim(),
              descansoSeg: Number(rawEx?.descansoSeg ?? matched?.descansoSeg ?? 90) || 90,
              ...(rawEx?.supersetGroup ? { supersetGroup: String(rawEx.supersetGroup).trim() } : {}),
            };
          })
        );

      const routineType = String(sharedItem.routine_type || 'single').toLowerCase();

      if (routineType === 'weekly' && sharedItem.payload?.schedule) {
        const incomingSchedule = sharedItem.payload.schedule || {};
        const nextTemplates = [...customTemplates];
        const nextSchedule = {};
        const stamp = Date.now();
        CUSTOM_WEEK_DAYS.forEach((wd) => {
          const dayObj = incomingSchedule?.[wd.key];
          if (!dayObj || !Array.isArray(dayObj.exercises) || dayObj.exercises.length === 0) {
            nextSchedule[wd.key] = 'rest';
            return;
          }
          const tplId = `tpl-sh-${sharedItem.id.slice(0, 6)}-${wd.key}-${stamp}`;
          const clonedDayTpl = {
            id: tplId,
            sourceSharedId: sharedItem.id,
            name: String(dayObj.name || `${sharedItem.title} · ${wd.pill}`).trim(),
            includeWarmupStretch: dayObj.includeWarmupStretch !== false,
            updatedAt: new Date().toISOString(),
            exercises: resolveExList(dayObj.exercises, `${sharedItem.id}-${wd.key}`),
          };
          const existingIdx = nextTemplates.findIndex(
            (t) =>
              t?.sourceSharedId === sharedItem.id &&
              normalizeExerciseText(t?.name || '') === normalizeExerciseText(clonedDayTpl.name)
          );
          if (existingIdx >= 0) {
            nextSchedule[wd.key] = nextTemplates[existingIdx].id;
            nextTemplates[existingIdx] = {
              ...clonedDayTpl,
              id: nextTemplates[existingIdx].id,
            };
          } else {
            nextTemplates.unshift(clonedDayTpl);
            nextSchedule[wd.key] = tplId;
          }
        });

        setActiveCustomTemplateId('');
        applyTodayOverrideWorkout(null);
        setActiveExerciseIdx(0);
        setActiveSupersetPartIdx(0);
        setEditingWeekDayKey(realTodayKey || 'lun');
        setWorkoutViewState('preview');
        const saveRes = await persistRoutinePreferences({
          nextTemplates,
          nextSchedule,
          nextUseCustomWeek: true,
        });
        setSharedRoutines((prev) =>
          prev.map((r) =>
            String(r.id) === String(sharedItem.id)
              ? { ...r, copies_count: (Number(r.copies_count) || 0) + 1 }
              : r
          )
        );
        incrementSharedRoutineCopyInCloud(sharedItem.id, sharedItem.copies_count || 0).catch(
          () => {}
        );
        if (saveRes?.ok) {
          setPlantillasToastMsg(
            `✓ Plan "${sharedItem.title}" aplicado a Mi Semana y activado en Entrenar`
          );
          setTimeout(() => setPlantillasToastMsg(''), 4500);
        }
      } else {
        const rawExercises = Array.isArray(sharedItem.payload?.exercises)
          ? sharedItem.payload.exercises
          : [];
        if (rawExercises.length === 0) {
          setPlantillasErrorMsg('Esta rutina compartida no contiene ejercicios válidos.');
          return;
        }
        const resolvedExercises = resolveExList(rawExercises, sharedItem.id);
        const clonedTpl = {
          id: `tpl-sh-${Date.now()}`,
          sourceSharedId: sharedItem.id,
          name: String(sharedItem.title || sharedItem.payload?.name || 'Rutina de Comunidad').trim(),
          includeWarmupStretch: sharedItem.payload?.includeWarmupStretch !== false,
          updatedAt: new Date().toISOString(),
          exercises: resolvedExercises,
        };
        const saveRes = await persistCustomTemplates([clonedTpl, ...customTemplates]);
        setSharedRoutines((prev) =>
          prev.map((r) =>
            String(r.id) === String(sharedItem.id)
              ? { ...r, copies_count: (Number(r.copies_count) || 0) + 1 }
              : r
          )
        );
        incrementSharedRoutineCopyInCloud(sharedItem.id, sharedItem.copies_count || 0).catch(
          () => {}
        );
        handleUseTemplateToday({
          source: 'template',
          key: `tpl:${clonedTpl.id}`,
          templateId: clonedTpl.id,
          dayKey: `tpl-${clonedTpl.id}`,
          title: clonedTpl.name,
          exercises: clonedTpl.exercises,
        });
        if (saveRes?.ok) {
          setPlantillasToastMsg(`✓ "${clonedTpl.name}" guardada en Mis Rutinas y cargada para hoy`);
          setTimeout(() => setPlantillasToastMsg(''), 4000);
        }
      }
    } finally {
      setUsingSharedRoutineId(null);
    }
  };

  const applyTodayOverrideWorkout = (nextOverride) => {
    const cleanOverride =
      nextOverride && typeof nextOverride === 'object'
        ? { ...nextOverride, dateISO: todayISO }
        : null;
    setTodayOverrideWorkout(cleanOverride);
    if (member?.id && todayISO) {
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          const storageKey = `bh_today_workout_override_${member.id}_${todayISO}`;
          if (cleanOverride) {
            window.localStorage.setItem(storageKey, JSON.stringify(cleanOverride));
          } else {
            window.localStorage.removeItem(storageKey);
          }
        }
      } catch {
        // ignore storage quota errors
      }
    }
  };

  const handleDeleteCustomTemplate = async (tplId) => {
    const cleanId = String(tplId || '').trim();
    if (!cleanId) return;
    setTemplateMenuOpenId(null);
    const nextList = customTemplates.filter((t) => String(t.id) !== cleanId);
    if (String(activeCustomTemplateId) === cleanId) {
      setActiveCustomTemplateId('');
    }
    if (activeWorkoutContext?.source === 'template' && String(activeWorkoutContext.templateId) === cleanId) {
      setActiveWorkoutContext(null);
      setWorkoutViewState('preview');
    }
    await persistCustomTemplates(nextList);
  };

  const startWorkoutSessionDirect = (target) => {
    if (!target) return;
    setOwnRoutineMode(false);
    setActiveCustomTemplateId(target.source === 'template' ? String(target.templateId || '') : '');
    if (target.source === 'day' && target.dayKey) {
      userPickedDayRef.current = true;
      setSelectedDayKey(target.dayKey);
    }
    setActiveWorkoutContext({
      ...target,
      startedAt: Date.now(),
    });
    setActiveExerciseIdx(0);
    setActiveSupersetPartIdx(0);
    setSessionStartedAt(Date.now());
    setActiveTab('rutinas');
    setRoutineSubTab('entrenar');
    setWorkoutViewState('active');
  };

  const handleRequestStartWorkout = (target) => {
    if (!target) return;
    if (activeWorkoutContext && activeWorkoutContext.key !== target.key) {
      setWorkoutConflictPrompt({ target });
      return;
    }
    if (activeWorkoutContext && activeWorkoutContext.key === target.key) {
      setActiveCustomTemplateId(
        activeWorkoutContext.source === 'template' ? String(activeWorkoutContext.templateId || '') : ''
      );
      if (activeWorkoutContext.dayKey) {
        setSelectedDayKey(activeWorkoutContext.dayKey);
      }
      setActiveTab('rutinas');
      setRoutineSubTab('entrenar');
      setWorkoutViewState('active');
      return;
    }
    startWorkoutSessionDirect(target);
  };

  const handleResumeActiveWorkout = () => {
    if (!activeWorkoutContext) {
      setWorkoutConflictPrompt(null);
      return;
    }
    setActiveCustomTemplateId(
      activeWorkoutContext.source === 'template'
        ? String(activeWorkoutContext.templateId || '')
        : ''
    );
    if (activeWorkoutContext.source === 'day' && activeWorkoutContext.dayKey) {
      setSelectedDayKey(activeWorkoutContext.dayKey);
    }
    setActiveTab('rutinas');
    setRoutineSubTab('entrenar');
    setWorkoutViewState('active');
    setWorkoutConflictPrompt(null);
  };

  const handleConfirmStartNewWorkout = () => {
    const nextTarget = workoutConflictPrompt?.target;
    setWorkoutConflictPrompt(null);
    if (nextTarget) {
      startWorkoutSessionDirect(nextTarget);
    }
  };

  const handleDiscardActiveWorkout = () => {
    stopRestTimer();
    setSessionStartedAt(null);
    setActiveWorkoutContext(null);
    setActiveCustomTemplateId('');
    setWorkoutViewState('preview');
  };

  const handleToggleDayRest = (dateISO) => {
    if (!onToggleRestDay || !member?.id) return;
    setRestDayFeedback('');
    try {
      const res = onToggleRestDay({ memberId: member.id, fecha: dateISO });
      if (res?.member) {
        const synced = sanitizeMemberForClientPortal(res.member);
        setRemoteMember(synced);
        if (portalSession && synced) {
          savePortalSession({ ...portalSession, memberSnapshot: synced });
        }
      }
      if (res?.message) setRestDayFeedback(res.message);
    } catch (err) {
      setRestDayFeedback(err?.message || 'No se pudo actualizar el día de descanso.');
    }
  };

  const handleSelfExitClick = () => {
    if (!member?.id) return;
    setExitFeedback('');
    try {
      const ok = onPortalSelfExit?.({
        memberId: member.id,
        huellaId: member.huellaId,
        method: 'Salida desde Portal /mi-gym',
      });
      if (ok) {
        const updated = sanitizeMemberForClientPortal({
          ...rawMember,
          enPiso: false,
          ultimaSalidaHora: new Date().toLocaleTimeString('es-MX', {
            hour: '2-digit',
            minute: '2-digit',
          }),
        });
        setRemoteMember(updated);
        if (portalSession && updated) {
          savePortalSession({ ...portalSession, memberSnapshot: updated });
        }
        setExitFeedback('Salida registrada correctamente (-1 al aforo). ¡Buen entreno!');
      }
    } catch {
      setExitFeedback('No se pudo registrar tu salida en este momento.');
    }
  };

  const handleSubmitMemberFeedback = async (e) => {
    e.preventDefault();
    if (isSubmittingFeedback || !member?.id) return;
    setFeedbackErrorMsg('');
    setFeedbackStatusMsg('');
    const cleanMessage = String(feedbackMessage || '').trim();
    if (cleanMessage.length < 4) {
      setFeedbackErrorMsg('Escribe tu queja o sugerencia antes de enviarla.');
      return;
    }

    setIsSubmittingFeedback(true);
    try {
      const safeType = feedbackCategory === 'Queja' ? 'Queja' : 'Sugerencia';
      await createGymFeedbackInCloud({
        gym_id: gymId,
        sender_role: 'socio',
        sender_name: feedbackAnonymous ? 'Anónimo' : member?.nombre || 'Socio',
        member_id: feedbackAnonymous ? null : member.id,
        is_anonymous: feedbackAnonymous,
        category: safeType,
        feedback_type: safeType,
        message: cleanMessage,
      });
      setFeedbackMessage('');
      setFeedbackStatusMsg(
        `Tu ${safeType.toLowerCase()} se envió correctamente${
          feedbackAnonymous ? ' de forma anónima' : ''
        } a Administración.`
      );
    } catch (err) {
      setFeedbackErrorMsg(err?.message || 'No se pudo enviar tu mensaje en este momento.');
    } finally {
      setIsSubmittingFeedback(false);
    }
  };

  const brandingTargetId = useMemo(
    () =>
      resolveBrandingGymId(
        remoteGym?.gym_id ||
          (tenantSlug && tenantSlug !== 'default' ? tenantSlug : gymConfig?.gym_id || 'default')
      ),
    [remoteGym?.gym_id, tenantSlug, gymConfig?.gym_id]
  );

  useEffect(() => {
    let active = true;
    const cached = loadCachedGymBranding(brandingTargetId);
    if (cached) setCloudBranding(cached);
    if (!isSupabaseConfigured()) return undefined;
    fetchGymBrandingFromCloud(brandingTargetId).then((res) => {
      if (active && res?.branding) {
        setCloudBranding(res.branding);
      }
    });
    return () => {
      active = false;
    };
  }, [brandingTargetId]);

  const portalTheme = useMemo(
    () =>
      resolveZoneTheme({
        ...(gymConfig || {}),
        ...(remoteGym || {}),
        ...(cloudBranding
          ? {
              nombreGym: cloudBranding.gym_name || remoteGym?.nombreGym || gymConfig?.nombreGym,
              eslogan: cloudBranding.tagline ?? remoteGym?.eslogan ?? gymConfig?.eslogan,
              logoUrl:
                cloudBranding.logo_mobile_url ||
                gymConfig?.logoMobileUrl ||
                remoteGym?.logoMobileUrl ||
                cloudBranding.logo_url ||
                gymConfig?.logoUrl ||
                remoteGym?.logoUrl ||
                '',
              brandPrimary: cloudBranding.primary_color || '#E10600',
              brandAccent: cloudBranding.accent_color || '#FFFFFF',
              bgColor: cloudBranding.bg_color || '#09090B',
            }
          : {}),
      }),
    [gymConfig, remoteGym, cloudBranding]
  );

  useEffect(() => {
    if (typeof document === 'undefined' || !portalTheme?.cssVars) return;
    document.documentElement.style.setProperty(
      '--brand-primary',
      portalTheme.brandPrimary || '#E10600'
    );
    document.documentElement.style.setProperty(
      '--brand-accent',
      portalTheme.brandAccent || '#FFFFFF'
    );
    document.documentElement.style.setProperty(
      '--brand-bg',
      cloudBranding?.bg_color || portalTheme.headerBg || '#09090B'
    );
  }, [portalTheme, cloudBranding?.bg_color]);

  // Sesión diaria activa y hooks del Radar en Vivo / Modal Cambiar Ejercicio (estrictamente arriba de cualquier return temprano)
  const realTodayKey = getWeekdayKey(new Date(`${todayISO}T18:00:00.000Z`));
  const isSelectedShortWeekKey = CUSTOM_WEEK_DAYS.some((w) => w.key === selectedDayKey);
  const selectedPlanDay =
    monthlyDays.find((d) => d.dayKey === selectedDayKey) ||
    (isSelectedShortWeekKey
      ? monthlyDays.find(
          (d) =>
            normalizeWeekDayKey(d.dayKey, d.dayLabel) === selectedDayKey ||
            (Array.isArray(d.matchedWeekdays) &&
              d.matchedWeekdays.some((mk) => normalizeWeekDayKey(mk) === selectedDayKey))
        )
      : null) ||
    monthlyDays.find((d) => d.dayKey === sequentialDefaultDayKey) ||
    monthlyDays.find((d) => Array.isArray(d.matchedWeekdays) && d.matchedWeekdays.includes(realTodayKey)) ||
    monthlyDays[0] ||
    null;
  const readyGymTemplates = useMemo(() => {
    const catalog =
      Array.isArray(remoteExercises) && remoteExercises.length > 0
        ? remoteExercises
        : machinesList;
    return buildReadyGymTemplates(catalog);
  }, [remoteExercises, machinesList]);
  const activeCustomTemplate = activeCustomTemplateId
    ? customTemplates.find((t) => String(t.id) === String(activeCustomTemplateId)) ||
      readyGymTemplates.find((t) => String(t.id) === String(activeCustomTemplateId)) ||
      null
    : null;
  const activeCustomWeekShortKey = normalizeWeekDayKey(
    userPickedDayRef.current
      ? selectedDayKey || realTodayKey || 'lun'
      : realTodayKey || selectedDayKey || 'lun',
    userPickedDayRef.current && !isSelectedShortWeekKey ? selectedPlanDay?.dayLabel : ''
  );
  const customWeekResolvedDay = (() => {
    if (!useCustomWeek) return null;
    const weekMeta =
      CUSTOM_WEEK_DAYS.find((d) => d.key === activeCustomWeekShortKey) || CUSTOM_WEEK_DAYS[0];
    const assignedId = customWeekSchedule?.[weekMeta.key] || null;
    if (!assignedId || assignedId === 'rest') {
      return {
        dayKey: `week-${weekMeta.key}`,
        shortKey: weekMeta.key,
        dayLabel: weekMeta.label,
        focusLabel: 'Descanso / Recuperación',
        fromCustomWeek: true,
        isRestDay: true,
        exercises: [],
      };
    }
    const matchedTemplate =
      customTemplates.find((t) => String(t.id) === String(assignedId)) ||
      readyGymTemplates.find((t) => String(t.id) === String(assignedId)) ||
      null;
    if (!matchedTemplate) {
      return {
        dayKey: `week-${weekMeta.key}`,
        shortKey: weekMeta.key,
        dayLabel: weekMeta.label,
        focusLabel: 'Día sin plantilla asignada',
        fromCustomWeek: true,
        isRestDay: true,
        exercises: [],
      };
    }
    return {
      dayKey: `week-${weekMeta.key}-${matchedTemplate.id}`,
      shortKey: weekMeta.key,
      dayLabel: weekMeta.label,
      focusLabel: matchedTemplate.name || weekMeta.label,
      templateName: matchedTemplate.name || weekMeta.label,
      templateId: matchedTemplate.id,
      fromCustomWeek: true,
      isCustomTemplate: true,
      includeWarmupStretch: matchedTemplate.includeWarmupStretch !== false,
      exercises: Array.isArray(matchedTemplate.exercises) ? matchedTemplate.exercises : [],
    };
  })();
  const isFocusWorkoutMode = Boolean(
    activeTab === 'rutinas' &&
      routineSubTab !== 'plantillas' &&
      routineSubTab !== 'rangos' &&
      routineSubTab !== 'progreso' &&
      workoutViewState === 'active'
  );
  const isFloatingWorkoutBarVisible = Boolean(
    activeWorkoutContext && !isFocusWorkoutMode
  );
  const isRestBarVisible = Boolean(
    restTimerEndTs !== null && activeTimerState?.mode !== 'warmup'
  );
  const routineBottomPadClass = isFocusWorkoutMode
    ? isRestBarVisible
      ? 'pb-44'
      : 'pb-36'
    : isFloatingWorkoutBarVisible
    ? 'pb-48'
    : 'pb-32';
  const todayOverrideResolvedDay = (() => {
    if (!todayOverrideWorkout || todayOverrideWorkout.dateISO !== todayISO) return null;
    if (todayOverrideWorkout.kind === 'template') {
      const tplMatch =
        customTemplates.find((t) => String(t.id) === String(todayOverrideWorkout.sourceId)) ||
        readyGymTemplates.find((t) => String(t.id) === String(todayOverrideWorkout.sourceId)) ||
        null;
      const resolvedExercises = Array.isArray(tplMatch?.exercises)
        ? tplMatch.exercises
        : Array.isArray(todayOverrideWorkout.exercises)
        ? todayOverrideWorkout.exercises
        : [];
      const titleName =
        tplMatch?.name || todayOverrideWorkout.focusLabel || todayOverrideWorkout.label || 'Entreno de hoy';
      return {
        dayKey: `ovr-${todayISO}-tpl-${todayOverrideWorkout.sourceId || 'custom'}`,
        dayLabel: todayOverrideWorkout.label || titleName,
        focusLabel: titleName,
        templateName: titleName,
        overrideLabel: titleName,
        isTodayOverride: true,
        isCustomTemplate: true,
        includeWarmupStretch: tplMatch?.includeWarmupStretch !== false,
        exercises: resolvedExercises,
      };
    }
    const dayMatch =
      monthlyDays.find((d) => String(d.dayKey) === String(todayOverrideWorkout.sourceId)) || null;
    const resolvedExercises = Array.isArray(dayMatch?.exercises)
      ? dayMatch.exercises
      : Array.isArray(todayOverrideWorkout.exercises)
      ? todayOverrideWorkout.exercises
      : [];
    return {
      ...(dayMatch || {}),
      dayKey: `ovr-${todayISO}-day-${todayOverrideWorkout.sourceId || 'alt'}`,
      dayLabel: dayMatch?.dayLabel || todayOverrideWorkout.label || 'Entreno de hoy',
      focusLabel:
        dayMatch?.focusLabel || todayOverrideWorkout.focusLabel || todayOverrideWorkout.label || 'Entreno de hoy',
      overrideLabel:
        dayMatch?.focusLabel ||
        dayMatch?.dayLabel ||
        todayOverrideWorkout.focusLabel ||
        todayOverrideWorkout.label ||
        'Entreno alterno',
      isTodayOverride: true,
      isCustomTemplate: Boolean(todayOverrideWorkout.isCustomTemplate),
      exercises: resolvedExercises,
    };
  })();

  const activeDayPlan = activeCustomTemplate
    ? {
        dayKey: `tpl-${activeCustomTemplate.id}`,
        dayLabel: activeCustomTemplate.name,
        focusLabel: activeCustomTemplate.name,
        isCustomTemplate: true,
        includeWarmupStretch: activeCustomTemplate.includeWarmupStretch !== false,
        exercises: Array.isArray(activeCustomTemplate.exercises)
          ? activeCustomTemplate.exercises
          : [],
      }
    : todayOverrideResolvedDay || customWeekResolvedDay || selectedPlanDay;
  const activeDayKey = activeDayPlan?.dayKey || '';
  const isViewingToday = Boolean(activeDayPlan);
  const isDayExplicitlyReopened = Boolean(
    activeDayKey &&
      reopenedDayKeysToday.includes(activeDayKey) &&
      !completedDayKeysToday.includes(activeDayKey)
  );
  const legacyRoutineCompletedToday =
    localRoutineCompletedToday ||
    member?.routine?.completedDays?.[todayISO]?.status === 'completed';
  const isTodayRoutineCompleted =
    !isDayExplicitlyReopened &&
    isRoutineDayCompletedForToday({
      activeDayKey,
      todayKey,
      completedDayKeysToday,
      legacyCompletedToday: legacyRoutineCompletedToday,
    });
  const baseActiveExercises = activeDayPlan?.exercises ?? [];
  const activeExercises =
    activeDayPlan?.dayKey && Array.isArray(swappedDayExercises[activeDayPlan.dayKey])
      ? swappedDayExercises[activeDayPlan.dayKey]
      : baseActiveExercises;
  const doneCount = activeExercises.filter(
    (ex, idx) => getExerciseStatus(ex, activeDayPlan?.dayKey, idx) === 'hecho'
  ).length;
  const muscleRankOverview = useMemo(
    () => computeMemberMuscleRankOverview(exerciseLoadSummary, remoteExerciseByKey),
    [exerciseLoadSummary, remoteExerciseByKey]
  );
  const isOnlineForRoutine =
    !isOfflineEffective && (typeof navigator === 'undefined' || navigator.onLine !== false);
  const hasManualRoutineFallback = Boolean(
    Array.isArray(rawMember?.rutinaManual?.bloques) && rawMember.rutinaManual.bloques.length > 0
  );
  const todayRoutineTargetKey = member?.id ? `${member.id}:${todayISO}` : '';
  const isTodayRoutineHydrating = Boolean(
    hasCloudPortal &&
      isOnlineForRoutine &&
      member?.id &&
      (!cloudRoutinesLoaded ||
        (!personalCoachRoutine &&
          !hasManualRoutineFallback &&
          !hasLiveAutoRpcData &&
          rpcAutoRoutineResolvedKey !== todayRoutineTargetKey))
  );

  // Capa 1: Generación automática diaria desde Motor Vivo de 3 Capas (`rpc_generate_daily_routine`)
  useEffect(() => {
    if (!hasCloudPortal || !member?.id || isLoadingPortalData || !cloudRoutinesLoaded) {
      return undefined;
    }
    const targetKey = `${member.id}:${todayISO}`;
    const hasManualFallback = Boolean(
      Array.isArray(rawMember?.rutinaManual?.bloques) && rawMember.rutinaManual.bloques.length > 0
    );
    if (personalCoachRoutine || hasManualFallback) {
      return undefined;
    }
    const genderKey = /mujer|fem|^\s*f\s*$/i.test(String(rawMember?.gender || member?.sexo || ''))
      ? 'mujer'
      : 'hombre';
    const profileSignature = [
      genderKey,
      athleticProfile.experienceLevel,
      athleticProfile.discipline,
      athleticProfile.subGoal,
      athleticProfile.injuryZone,
      athleticProfile.injurySeverity,
    ].join('|');
    const reqKey = `${targetKey}:${profileSignature}`;
    if (rpcAutoRequestedRef.current === reqKey) return undefined;
    const prevPrefix = `${targetKey}:`;
    const isProfileChangeRegen =
      typeof rpcAutoRequestedRef.current === 'string' &&
      rpcAutoRequestedRef.current.startsWith(prevPrefix);
    rpcAutoRequestedRef.current = reqKey;

    let active = true;
    generateDailyRoutineRpc({
      gymId,
      memberId: member.id,
      forceRegenerate: isProfileChangeRegen,
    })
      .then(({ data, error }) => {
        if (!active || error || !data) return;
        const rawSlots = Array.isArray(data?.slots)
          ? data.slots
          : Array.isArray(data)
          ? data
          : [];
        if (rawSlots.length === 0) return;
        const mappedSlots = rawSlots.map((slot, sIdx) => {
          const slotName = String(
            slot?.exercise_name || slot?.name || slot?.ejercicio || `Ejercicio ${sIdx + 1}`
          ).trim();
          const slotMuscle = String(slot?.muscle_group || 'Entrenamiento').trim();
          const slotEquip = String(slot?.equipment_type || 'Máquina').trim();
          const slotMachineName = String(slot?.machine_name || '').trim();
          const slotOcc = slot?.ocupacionActual ?? slot?.saturation_pct ?? 0;
          const slotKey = String(slot?.slot_key || `slot_${sIdx + 1}`);
          return {
            uid: slotKey,
            slotKey,
            id: slot?.exercise_id,
            ejercicio: slotName,
            exercise_name: slotName,
            name: slotName,
            muscle_group: slotMuscle,
            movement_pattern: slot?.movement_pattern || null,
            equipment_type: slotEquip,
            machine_key: slot?.machine_key || '',
            machine_name: slotMachineName,
            machineName: slotMachineName,
            series: slot?.series ?? 4,
            reps: slot?.reps || '8–12 reps',
            descansoSeg: Number(slot?.rest_seconds ?? slot?.descansoSeg) || 75,
            rest_seconds: Number(slot?.rest_seconds ?? slot?.descansoSeg) || 75,
            ocupacionActual: slotOcc,
            machine: {
              id: slot?.machine_key || slotKey,
              nombre: slotName,
              equipoDetalle: slotMachineName,
              zonaMuscular: slotMuscle,
              grupoMuscular: slotMuscle,
              zona: slotEquip,
              estado: 'activa',
              is_active: true,
              ocupacionActual: slotOcc,
            },
          };
        });
        setRpcAutoRoutineState({
          memberId: member.id,
          dateISO: todayISO,
          splitDayName: String(data?.split_day_name || data?.focus_label || '').trim(),
          slots: mappedSlots,
        });
      })
      .catch(() => {})
      .finally(() => {
        if (active) {
          setRpcAutoRoutineResolvedKey(targetKey);
        }
      });

    return () => {
      active = false;
    };
  }, [
    hasCloudPortal,
    member?.id,
    gymId,
    todayISO,
    todayKey,
    isLoadingPortalData,
    cloudRoutinesLoaded,
    personalCoachRoutine,
    rawMember?.rutinaManual,
    rawMember?.gender,
    member?.sexo,
    athleticProfile.experienceLevel,
    athleticProfile.discipline,
    athleticProfile.subGoal,
    athleticProfile.injuryZone,
    athleticProfile.injurySeverity,
  ]);

  // Capa 2: Sincronización silenciosa de rutinas de Coach y Plantillas (solo si no corre RPC 3 capas)
  useEffect(() => {
    if (
      !hasCloudPortal ||
      !member?.id ||
      isLoadingPortalData ||
      !cloudRoutinesLoaded ||
      !activeDayPlan?.dayKey ||
      baseActiveExercises.length === 0
    ) {
      return undefined;
    }
    const isCoachRoutine = Boolean(personalCoachRoutine);
    const isGeneralTemplate = Boolean(
      !hasLiveAutoRpc && !personalCoachRoutine && generalFallbackTemplate?.is_general
    );
    if (!isCoachRoutine && !isGeneralTemplate) {
      return undefined;
    }
    const syncSource = isCoachRoutine ? 'coach' : 'template';
    const syncSignature = `${member.id}:${todayISO}:${syncSource}:${activeDayPlan.dayKey}`;
    if (rpcSyncedSlotsSignatureRef.current.has(syncSignature)) {
      return undefined;
    }
    rpcSyncedSlotsSignatureRef.current.add(syncSignature);

    const exerciseIdByNormName = new Map();
    (Array.isArray(remoteExercises) ? remoteExercises : []).forEach((re) => {
      if (!re?.id || !re?.name) return;
      exerciseIdByNormName.set(normalizeText(re.name), re.id);
    });

    const slotsPayload = [];
    let orderCounter = 1;
    baseActiveExercises.forEach((ex, idx) => {
      const baseSlotKey = String(ex?.slotKey || ex?.uid || `slot_${idx + 1}`);
      const rawName = String(ex?.ejercicio || ex?.name || ex?.machine?.nombre || '').trim();
      const parsed = parseExerciseBiserieParts(rawName, ex?.reps || '12');
      const baseMuscle = String(
        ex?.muscle_group || ex?.category || ex?.grupoMuscular || ex?.machine?.zonaMuscular || ''
      ).trim();

      if (parsed.isBiserie || parsed.parts.length > 1) {
        parsed.parts.forEach((part, pIdx) => {
          const partName = String(part?.name || rawName).trim();
          const matchedId = exerciseIdByNormName.get(normalizeText(partName)) || ex?.id || null;
          slotsPayload.push({
            slot_key: `${baseSlotKey}_part${pIdx + 1}`,
            slot_order: orderCounter++,
            exercise_id: matchedId,
            name: partName,
            muscle_group: baseMuscle,
            movement_pattern: ex?.movement_pattern || null,
            equipment_type: ex?.equipment_type || ex?.machine?.zona || 'Máquina',
            machine_name: ex?.machine_name || '',
            machine_key: ex?.machine?.id || ex?.machineId || null,
            series: Number(ex?.series ?? ex?.sets) || 4,
            reps: String(part?.reps || ex?.reps || '12'),
            status: getExerciseStatus(ex, activeDayPlan.dayKey, idx),
          });
        });
      } else {
        const matchedId = ex?.id || exerciseIdByNormName.get(normalizeText(rawName)) || null;
        slotsPayload.push({
          slot_key: baseSlotKey,
          slot_order: orderCounter++,
          exercise_id: matchedId,
          name: rawName || `Ejercicio ${idx + 1}`,
          muscle_group: baseMuscle,
          movement_pattern: ex?.movement_pattern || null,
          equipment_type: ex?.equipment_type || ex?.machine?.zona || 'Máquina',
          machine_name: ex?.machine_name || ex?.machine?.nombre || '',
          machine_key: ex?.machine?.id || ex?.machineId || null,
          series: Number(ex?.series ?? ex?.sets) || 4,
          reps: String(ex?.reps || '12'),
          status: getExerciseStatus(ex, activeDayPlan.dayKey, idx),
        });
      }
    });

    if (slotsPayload.length === 0) return undefined;
    syncMemberActiveSlotsRpc({
      gymId,
      memberId: member.id,
      source: syncSource,
      slots: slotsPayload,
    }).catch(() => {});
    return undefined;
  }, [
    hasCloudPortal,
    member?.id,
    gymId,
    todayISO,
    isLoadingPortalData,
    cloudRoutinesLoaded,
    activeDayPlan?.dayKey,
    baseActiveExercises,
    personalCoachRoutine,
    hasLiveAutoRpc,
    generalFallbackTemplate?.is_general,
    remoteExercises,
  ]);

  // Capa 3: Alternativas inteligentes desde Radar en Vivo (`rpc_get_exercise_alternatives`)
  useEffect(() => {
    if (!swapPickerState || !hasCloudPortal || !member?.id) {
      setSwapRpcAlternatives((prev) =>
        prev.loading || prev.variants !== null || prev.requestKey
          ? { loading: false, requestKey: '', equipmentFilter: 'Todos', variants: null }
          : prev
      );
      return undefined;
    }

    const targetPartName =
      swapPickerState.swapMode === 'part1'
        ? swapPickerState.partA
        : swapPickerState.swapMode === 'part2'
        ? swapPickerState.partB
        : swapPickerState.partA || swapPickerState.currentName;

    const rawMuscle = String(
      swapPickerState.originalExercise?.muscle_group ||
        swapPickerState.originalExercise?.category ||
        swapPickerState.originalExercise?.grupoMuscular ||
        swapPickerState.muscleLabel ||
        ''
    ).trim();
    const resolvedSpecific = resolveSpecificMuscleGroups(rawMuscle, targetPartName);
    const MUSCLE_CANONICAL_LABEL = {
      pecho: 'Pecho',
      espalda: 'Espalda',
      hombro: 'Hombro',
      biceps: 'Bíceps',
      triceps: 'Tríceps',
      cuadriceps: 'Cuádriceps',
      femoral: 'Femoral',
      gluteos: 'Glúteos',
      pantorrilla: 'Pantorrilla',
      abdomen: 'Abdomen',
      cardio: 'Cardio',
    };
    const muscleGroup =
      (resolvedSpecific[0] && MUSCLE_CANONICAL_LABEL[resolvedSpecific[0]]) ||
      rawMuscle ||
      swapPickerState.muscleLabel ||
      'Entrenamiento';

    const excludeSet = new Set();
    (Array.isArray(swapPickerState.currentList) ? swapPickerState.currentList : []).forEach((item) => {
      const nm = String(item?.machine?.nombre || item?.ejercicio || item?.name || '').trim();
      if (!nm) return;
      excludeSet.add(nm);
      splitExerciseSupersetParts(nm).forEach((p) => {
        if (p?.name) excludeSet.add(p.name);
      });
    });
    (Array.isArray(swapPickerState.rejectedIds) ? swapPickerState.rejectedIds : []).forEach((tok) => {
      const cleanTok = String(tok || '').trim();
      if (cleanTok && !/^\d+$/.test(cleanTok) && !/^[0-9a-f-]{32,36}$/i.test(cleanTok)) {
        excludeSet.add(cleanTok);
      }
    });

    const equipmentFilter =
      swapEquipmentFilter && swapEquipmentFilter !== 'Todos' ? swapEquipmentFilter : null;
    const excludeNames = Array.from(excludeSet);
    const reqKey = JSON.stringify([
      member.id,
      swapPickerState.dayKey,
      swapPickerState.exIdx,
      swapPickerState.swapMode,
      muscleGroup,
      equipmentFilter,
      excludeNames,
    ]);

    let active = true;
    setSwapRpcAlternatives({
      loading: true,
      requestKey: reqKey,
      equipmentFilter: swapEquipmentFilter || 'Todos',
      variants: null,
    });

    getExerciseAlternativesRpc({
      gymId,
      memberId: member.id,
      muscleGroup,
      movementPattern: swapPickerState.originalExercise?.movement_pattern || null,
      excludeNames,
      equipmentFilter,
      limit: 4,
    })
      .then(({ data, error }) => {
        if (!active) return;
        if (error || !data) {
          setSwapRpcAlternatives({
            loading: false,
            requestKey: reqKey,
            equipmentFilter: swapEquipmentFilter || 'Todos',
            variants: null,
          });
          return;
        }
        const rows = Array.isArray(data)
          ? data
          : Array.isArray(data?.alternatives)
          ? data.alternatives
          : [];
        if (rows.length === 0) {
          setSwapRpcAlternatives({
            loading: false,
            requestKey: reqKey,
            equipmentFilter: swapEquipmentFilter || 'Todos',
            variants: null,
          });
          return;
        }
        const rejectedSet = new Set(
          (swapPickerState.rejectedIds || []).map((v) => String(v || '').trim().toLowerCase())
        );
        const mapped = rows
          .map((alt) => {
            const altId = alt?.exercise_id ?? alt?.id;
            const altName = String(alt?.name || alt?.ejercicio || '').trim();
            return {
              id: altId,
              exercise_id: altId,
              name: altName,
              ejercicio: altName,
              muscle_group: alt?.muscle_group || muscleGroup,
              movement_pattern: alt?.movement_pattern || null,
              equipment_type: alt?.equipment_type || 'Máquina',
              machine_name: alt?.machine_name || '',
              machine_key: alt?.machine_key || null,
              ocupacionActual: alt?.ocupacionActual ?? alt?.saturation_pct ?? null,
              saturation_pct: alt?.saturation_pct ?? alt?.ocupacionActual ?? null,
              series: swapPickerState.originalExercise?.series ?? 4,
              reps: swapPickerState.originalExercise?.reps || '12',
            };
          })
          .filter((alt) => {
            if (!alt?.name) return false;
            const idLow = String(alt.id || '').trim().toLowerCase();
            const nameLow = (alt?.name || '').toLowerCase();
            return !rejectedSet.has(idLow) && !rejectedSet.has(nameLow);
          });
        setSwapRpcAlternatives({
          loading: false,
          requestKey: reqKey,
          equipmentFilter: swapEquipmentFilter || 'Todos',
          variants: mapped.length > 0 ? mapped : null,
        });
      })
      .catch(() => {
        if (active) {
          setSwapRpcAlternatives({
            loading: false,
            requestKey: reqKey,
            equipmentFilter: swapEquipmentFilter || 'Todos',
            variants: null,
          });
        }
      });

    return () => {
      active = false;
    };
  }, [swapPickerState, swapEquipmentFilter, hasCloudPortal, member?.id, gymId]);

  const isSwapModalOpen = Boolean(swapPickerState);
  useEffect(() => {
    if (!isSwapModalOpen || typeof document === 'undefined' || typeof window === 'undefined') {
      return undefined;
    }
    const scrollY = window.scrollY || window.pageYOffset || 0;
    const htmlEl = document.documentElement;
    const bodyEl = document.body;

    const prevHtmlOverflow = htmlEl.style.overflow;
    const prevBodyStyle = {
      position: bodyEl.style.position,
      top: bodyEl.style.top,
      left: bodyEl.style.left,
      right: bodyEl.style.right,
      width: bodyEl.style.width,
      overflow: bodyEl.style.overflow,
    };

    htmlEl.style.overflow = 'hidden';
    bodyEl.style.position = 'fixed';
    bodyEl.style.top = `-${scrollY}px`;
    bodyEl.style.left = '0';
    bodyEl.style.right = '0';
    bodyEl.style.width = '100%';
    bodyEl.style.overflow = 'hidden';

    const lockedContainers = [];
    const allEls = document.querySelectorAll('*');
    for (let i = 0; i < allEls.length; i += 1) {
      const el = allEls[i];
      if (!el || el === htmlEl || el === bodyEl) continue;
      if (el.closest('[data-swap-modal="true"]')) continue;
      const cs = window.getComputedStyle(el);
      if (
        (cs.overflowY === 'auto' || cs.overflowY === 'scroll') &&
        el.scrollHeight > el.clientHeight
      ) {
        lockedContainers.push({
          el,
          overflowY: el.style.overflowY,
          touchAction: el.style.touchAction,
        });
        el.style.overflowY = 'hidden';
        el.style.touchAction = 'none';
      }
    }

    let startX = 0;
    let startY = 0;

    const handleTouchStart = (e) => {
      const touch = e.touches?.[0];
      if (!touch) return;
      startX = touch.clientX;
      startY = touch.clientY;
    };

    const handleTouchMove = (e) => {
      if (e.touches && e.touches.length > 1) return;
      const touch = e.touches?.[0];
      const dx = touch ? touch.clientX - startX : 0;
      const dy = touch ? touch.clientY - startY : 0;
      const rawTarget = e.target;
      const targetEl =
        rawTarget && rawTarget.nodeType === 1 ? rawTarget : rawTarget?.parentElement || null;

      if (!targetEl || !targetEl.closest('[data-swap-modal="true"]')) {
        e.preventDefault();
        return;
      }

      const scrollXEl = targetEl.closest('[data-swap-scroll-x="true"]');
      if (scrollXEl && Math.abs(dx) > Math.abs(dy)) {
        return;
      }

      const scrollYEl = targetEl.closest('[data-swap-scroll-y="true"]');
      if (scrollYEl && scrollYEl.scrollHeight > scrollYEl.clientHeight + 1) {
        const atTop = scrollYEl.scrollTop <= 0 && dy > 0;
        const atBottom =
          scrollYEl.scrollTop + scrollYEl.clientHeight >= scrollYEl.scrollHeight - 1 && dy < 0;
        if (!atTop && !atBottom) {
          return;
        }
      }

      e.preventDefault();
    };

    document.addEventListener('touchstart', handleTouchStart, { passive: true });
    document.addEventListener('touchmove', handleTouchMove, { passive: false });

    return () => {
      document.removeEventListener('touchstart', handleTouchStart);
      document.removeEventListener('touchmove', handleTouchMove, { passive: false });

      for (let i = 0; i < lockedContainers.length; i += 1) {
        const item = lockedContainers[i];
        item.el.style.overflowY = item.overflowY;
        item.el.style.touchAction = item.touchAction;
      }

      htmlEl.style.overflow = prevHtmlOverflow;
      bodyEl.style.position = prevBodyStyle.position;
      bodyEl.style.top = prevBodyStyle.top;
      bodyEl.style.left = prevBodyStyle.left;
      bodyEl.style.right = prevBodyStyle.right;
      bodyEl.style.width = prevBodyStyle.width;
      bodyEl.style.overflow = prevBodyStyle.overflow;
      window.scrollTo(0, scrollY);
    };
  }, [isSwapModalOpen]);

  const effectiveGymName = tenantBrandName;
  const effectiveGymSlogan = String(
    cloudBranding?.tagline ?? remoteGym?.eslogan ?? gymConfig?.eslogan ?? 'WE MAKE PRO ATHLETES'
  ).trim();
  const effectiveLogoUrl =
    cloudBranding?.logo_mobile_url ||
    gymConfig?.logoMobileUrl ||
    remoteGym?.logoMobileUrl ||
    cloudBranding?.logo_url ||
    gymConfig?.logoUrl ||
    remoteGym?.logoUrl ||
    '';
  const effectiveExitMode = remoteGym?.modoSalida || gymConfig?.modoSalida || 'boton';
  const maxGymCapacity = Math.max(
    1,
    Number(remoteGym?.capacidadMaxima || gymConfig?.capacidadMaxima) || 120
  );
  const currentOccupancyCount = Math.min(
    maxGymCapacity,
    Math.max(
      0,
      Number.isFinite(Number(liveOccupancy))
        ? Number(liveOccupancy)
        : effectiveMembersList.filter((m) => m?.enPiso).length
    )
  );
  const isPortalGymSuspended = Boolean(
    remoteGym?.status === 'suspended' ||
      remoteGym?.suspended === true ||
      gymConfig?.status === 'suspended' ||
      gymConfig?.suspended === true
  );

  if (isPortalGymSuspended) {
    return (
      <div
        style={portalTheme.cssVars}
        className="min-h-screen bg-[#09090B] text-zinc-100 flex items-center justify-center p-6"
      >
        <div className="w-full max-w-md rounded-3xl border border-red-500/50 bg-[#121215] p-6 sm:p-8 text-center space-y-4 shadow-2xl">
          <div className="flex justify-center">
            <BlackHorseLogo
              variant="horizontal"
              brandName={effectiveGymName}
              slogan={effectiveGymSlogan}
              logoUrl={effectiveLogoUrl}
              accentColor={portalTheme.brandAccent}
              lightText
              size="md"
            />
          </div>
          <h1 className="text-xl font-black text-red-400">
            Suscripción suspendida · Contacta a soporte
          </h1>
          <p className="text-xs text-zinc-400 leading-relaxed">
            El portal para socios de <strong className="text-white">{effectiveGymName}</strong> se
            encuentra temporalmente suspendido. Comunícate con la administración del gimnasio.
          </p>
        </div>
      </div>
    );
  }

  const effectiveCoachSession =
    activeCoachAccount || (member && matchedCoachProfile ? matchedCoachProfile : null);
  const hasCoachRole = Boolean(effectiveCoachSession?.id);
  const hasMemberRole = Boolean(member?.id);

  // Caso A (Solo Coach) y Caso C (Coach + Socio en Modo Coach): mostrar Vista Móvil de Coach
  if (hasCoachRole && (!hasMemberRole || portalViewMode === 'coach')) {
    return (
      <CoachPortalPage
        gymState={gymState}
        tenantSlug={tenantSlug}
        theme={theme}
        onSaveManualCoachRoutine={onSaveManualCoachRoutine}
        onSaveMemberRoutine={onSaveMemberRoutine}
        onResolveFrequencyRequest={onResolveFrequencyRequest}
        onRemoteSyncPatch={onRemoteSyncPatch}
        initialCoachSession={effectiveCoachSession}
        hasMemberRole={hasMemberRole}
        onSwitchToMemberView={() => setPortalViewMode('member')}
        onExternalLogout={handleLogout}
        onCoachSessionUpdated={(updatedCoach) => {
          if (!updatedCoach?.id) return;
          setActiveCoachAccount(updatedCoach);
          setRemoteCoaches((prev) =>
            (prev || []).map((c) =>
              String(c.id) === String(updatedCoach.id) ? { ...c, ...updatedCoach } : c
            )
          );
        }}
      />
    );
  }

  // Skeleton limpio mientras llegan datos en vivo desde public.members y public.checkins
  if (sessionMemberId && isLoadingPortalData && !member) {
    return (
      <div
        style={portalTheme.cssVars}
        className="min-h-screen bg-[#09090B] text-zinc-100 p-4 sm:p-6 pb-20"
      >
        <div className="max-w-3xl mx-auto space-y-4">
          <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
            <BlackHorseLogo
              variant="horizontal"
              brandName={effectiveGymName}
              slogan={effectiveGymSlogan}
              logoUrl={effectiveLogoUrl}
              primaryColor={portalTheme.brandPrimary}
              accentColor={portalTheme.brandAccent}
              lightText
              size="sm"
            />
            <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-800 bg-zinc-900 px-3 py-1 text-[11px] font-bold text-zinc-300">
              <RefreshCw className="h-3 w-3 animate-spin text-[#E10600]" />
              Sincronizando...
            </span>
          </div>

          <div className="rounded-3xl border border-zinc-800 bg-[#121215] p-5 space-y-4 animate-pulse">
            <div className="flex items-center gap-3">
              <div className="h-12 w-12 rounded-full bg-zinc-800" />
              <div className="space-y-2 flex-1">
                <div className="h-4 w-44 rounded bg-zinc-800" />
                <div className="h-3 w-28 rounded bg-zinc-800/80" />
              </div>
            </div>
            <div className="h-24 rounded-2xl bg-zinc-900/90 border border-zinc-800" />
            <div className="grid grid-cols-2 gap-3">
              <div className="h-20 rounded-2xl bg-zinc-900/90 border border-zinc-800" />
              <div className="h-20 rounded-2xl bg-zinc-900/90 border border-zinc-800" />
            </div>
            <div className="h-32 rounded-2xl bg-zinc-900/90 border border-zinc-800" />
          </div>
        </div>
      </div>
    );
  }

  // Unauthenticated login gate (/mi-gym) — cleanly separated from staff Panel de Recepción (/)
  if (!member) {
    return (
      <div
        style={portalTheme.cssVars}
        className="min-h-screen bg-[#0A0A0B] text-zinc-100 flex flex-col justify-between p-4 sm:p-6"
      >
        <MobileOfflineBanner />
        <div className="w-full max-w-md mx-auto my-auto space-y-5">
          <div className="flex items-center justify-between gap-2">
            <BlackHorseLogo
              variant="horizontal"
              brandName={effectiveGymName}
              slogan={effectiveGymSlogan}
              logoUrl={effectiveLogoUrl}
              primaryColor={portalTheme.brandPrimary}
              accentColor={portalTheme.brandAccent}
              lightText
              size="md"
            />
            <span
              style={{
                borderColor: 'var(--brand-primary, #DC2626)',
                color: 'var(--brand-accent, #FFFFFF)',
                backgroundColor: 'rgba(220, 38, 38, 0.14)',
              }}
              className="rounded-full border px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider"
            >
              Socios
            </span>
          </div>

          <form
            onSubmit={handleLogin}
            className="rounded-3xl border border-zinc-800 bg-[#141417] p-6 space-y-4 shadow-2xl"
          >
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-zinc-800 bg-zinc-900/90 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#DC2626]">
                <Smartphone className="h-3.5 w-3.5" /> Portal Móvil de Socios (/mi-gym)
              </div>
              <h1 className="text-2xl font-black tracking-tight text-white">
                Mi membresía y rutina
              </h1>
              <p className="text-xs text-zinc-400">
                Consulta tu racha, aforo en vivo, rutina personalizada y pase digital QR.
              </p>
            </div>

            {isOfflineEffective && (
              <div className="rounded-xl border border-zinc-700 border-dashed bg-zinc-900/80 px-3 py-2 text-xs font-semibold text-zinc-200 flex items-center gap-2">
                <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                Modo sin internet: validación con copia local.
              </div>
            )}

            {liveLockStatus.locked && (
              <div
                role="status"
                className="rounded-xl border border-amber-500/60 bg-amber-950/60 px-3.5 py-2.5 text-xs font-semibold text-amber-200"
              >
                Bloqueo activo en <strong>Portal Móvil de Socios (/mi-gym)</strong> para este teléfono: restan{' '}
                <span className="font-mono font-bold text-white">{formatCountdown(liveLockStatus.remainingMs)}</span>.
              </div>
            )}

            {authError && (
              <div
                role="alert"
                className="rounded-xl border border-red-500/70 bg-red-950/60 px-3.5 py-2.5 text-xs font-semibold text-red-200"
              >
                {authError}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                Número de WhatsApp
              </label>
              <input
                type="tel"
                value={whatsappInput}
                onChange={(e) => setWhatsappInput(e.target.value)}
                placeholder="Ej. 971 116 0394"
                className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-3 text-base font-mono text-white placeholder-zinc-500 focus:border-[#DC2626] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                PIN de 4 dígitos
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="••••"
                className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-3 text-lg font-mono tracking-widest text-white placeholder-zinc-500 focus:border-[#DC2626] focus:outline-none"
              />
              <p className="text-[11px] text-zinc-400 mt-1">
                Ingresa el PIN de 4 dígitos asignado en recepción.
              </p>
            </div>

            <button
              type="submit"
              disabled={isLoggingIn}
              className="w-full rounded-xl bg-[#DC2626] text-white py-3.5 text-sm font-black hover:bg-red-700 disabled:opacity-50 transition cursor-pointer shadow-lg shadow-[#DC2626]/20"
            >
              {isLoggingIn ? 'Verificando...' : 'Entrar a mi portal'}
            </button>
          </form>

          <a
            href={tenantSlug && tenantSlug !== 'default' ? `/gym/${tenantSlug}/registro` : '/registro'}
            onClick={(e) => {
              e.preventDefault();
              const targetPath =
                tenantSlug && tenantSlug !== 'default'
                  ? `/gym/${tenantSlug}/registro`
                  : '/registro';
              if (typeof window !== 'undefined' && window.history?.pushState) {
                window.history.pushState({}, '', targetPath);
                window.dispatchEvent(new PopStateEvent('popstate'));
              }
            }}
            className="w-full flex flex-col items-center justify-center gap-0.5 rounded-2xl border border-white/15 bg-zinc-900/90 px-4 py-3.5 text-center transition hover:border-white/30 hover:bg-zinc-800/90 cursor-pointer"
          >
            <span className="text-[11px] font-medium text-zinc-400">
              ¿Aún no tienes acceso?
            </span>
            <span className="text-sm font-semibold text-white">
              Pre-regístrate aquí →
            </span>
          </a>
        </div>
        <footer className="text-center text-xs font-mono text-zinc-500 pt-4">
          {effectiveGymName} · {effectiveGymSlogan}
        </footer>
      </div>
    );
  }

  // Authenticated computed values (pure JS, zero hooks below early return)
  const isExpired = member.estadoVencimiento === 'vencido';
  const isExpiring = member.estadoVencimiento === 'por_vencer';
  const activeMemberPlanName = member?.plan || member?.tarifaHabitual || 'Mensualidad';

  const latestEntryToday = memberLogsToday.find(
    (l) => l?.tipo !== 'salida' && l?.tipoEvento !== 'salida' && l?.permitido !== false
  );
  const latestExitToday = memberLogsToday.find(
    (l) => l?.tipo === 'salida' || l?.tipoEvento === 'salida'
  );
  const entryTimeLabel =
    latestEntryToday?.hora ||
    member.ultimaEntradaHora ||
    (member.ultimaVisita && String(member.ultimaVisita).includes('·')
      ? String(member.ultimaVisita).split('·')[1].trim()
      : '') ||
    'Hoy';
  const recordedExitTime = latestExitToday?.hora || member.ultimaSalidaHora || '';
  const recordedStayLabel = latestExitToday?.tiempoEstancia || '';

  const persistSwappedExerciseToCloud = async (dayKey, nextDayExercises, swappedEx) => {
    if (!hasCloudPortal || !member?.id) return;
    try {
      const serializeDayExercises = (list, dIdx) =>
        (Array.isArray(list) ? list : []).map((item, eIdx) => {
          const restSecs =
            Number(item?.rest_seconds ?? item?.descansoSeg ?? parseInt(String(item?.rest || '90'), 10)) ||
            90;
          return {
            uid: item?.uid || `EX-${dIdx + 1}-${eIdx + 1}`,
            sourceType: item?.sourceType || 'machine',
            machineId: item?.machine?.id || item?.id || null,
            muscle_group: item?.muscle_group || item?.category || item?.grupoMuscular || '',
            category: item?.category || item?.muscle_group || item?.grupoMuscular || '',
            equipment_type: item?.equipment_type || '',
            machine_name: item?.machine_name || '',
            name: item?.ejercicio || item?.name || 'Ejercicio',
            series: String(item?.series ?? item?.sets ?? '4'),
            sets: String(item?.sets ?? item?.series ?? '4'),
            reps: String(item?.reps || '12'),
            rest_seconds: restSecs,
            rest: `${restSecs}s`,
            notes: item?.notas || item?.notes || '',
          };
        });

      if (effectiveMemberRoutine?.id && !effectiveMemberRoutine.is_general) {
        const nextDaysConfig = (effectiveMemberRoutine.days_config || effectiveMemberRoutine.days || []).map(
          (d, dIdx) => {
            const dk = d?.dayKey || `dia-${dIdx + 1}`;
            if (dk !== dayKey) return d;
            return {
              ...d,
              exercises: serializeDayExercises(nextDayExercises, dIdx),
            };
          }
        );
        const flatExercises = nextDaysConfig.flatMap((d, dIdx) =>
          (d.exercises || []).map((ex) => ({
            ...ex,
            dayIndex: d.dayIndex || dIdx + 1,
            dayLabel: d.label || d.day || `Día ${dIdx + 1}`,
            dayFocus: d.focus || '',
          }))
        );
        const upRes = await upsertMemberRoutineInCloud(
          {
            ...effectiveMemberRoutine,
            member_id: member.id,
            member_name: member.nombre || member.name || 'Socio',
            days_per_week: nextDaysConfig.length,
            days_config: nextDaysConfig,
            exercises: flatExercises,
          },
          gymId
        );
        if (upRes?.ok && upRes.routine) {
          setRemoteMemberRoutine(upRes.routine);
          setRemoteMemberRoutinesList((prev) =>
            prev.map((r) => (String(r.id) === String(upRes.routine.id) ? upRes.routine : r))
          );
        }
      } else if (monthlyDays.length > 0) {
        // Si es plantilla general (is_general = true), clonar primero como rutina propia (is_general = false)
        const nextDaysConfig = monthlyDays.map((d, dIdx) => {
          const dk = d?.dayKey || `dia-${dIdx + 1}`;
          const dayList = dk === dayKey ? nextDayExercises : d?.exercises || [];
          return {
            dayIndex: dIdx + 1,
            dayKey: dk,
            day: d?.dayLabel || `Día ${dIdx + 1}`,
            label: d?.dayLabel || `Día ${dIdx + 1}`,
            focus: d?.focusLabel || '',
            exercises: serializeDayExercises(dayList, dIdx),
          };
        });
        const flatExercises = nextDaysConfig.flatMap((d, dIdx) =>
          (d.exercises || []).map((ex) => ({
            ...ex,
            dayIndex: d.dayIndex || dIdx + 1,
            dayLabel: d.label || `Día ${dIdx + 1}`,
            dayFocus: d.focus || '',
          }))
        );
        const clonedRes = await upsertMemberRoutineInCloud(
          {
            gym_id: member?.gym_id || gymId || 'black-horse',
            member_id: member.id,
            member_name: member.nombre || member.name || 'Socio',
            is_general: false,
            assigned_by_name: effectiveMemberRoutine?.assigned_by_name || coachNombre || 'Osvaldo Sánchez',
            assigned_by_role: 'Coach',
            coach_name: effectiveMemberRoutine?.coach_name || coachNombre || 'Osvaldo Sánchez',
            goal: effectiveMemberRoutine?.goal || getDisciplineLabel(athleticProfile.discipline, athleticProfile.subGoal),
            methodology: effectiveMemberRoutine?.methodology || 'Adaptada por socio',
            title: `${effectiveMemberRoutine?.title || `Rutina ${tenantBrandName}`} (Personalizada)`,
            days_per_week: nextDaysConfig.length,
            days_config: nextDaysConfig,
            exercises: flatExercises,
            notes: effectiveMemberRoutine?.notes || '',
          },
          gymId
        );
        if (clonedRes?.ok && clonedRes.routine) {
          setRemoteMemberRoutine(clonedRes.routine);
          setSelectedMemberRoutineId(String(clonedRes.routine.id));
          setRemoteMemberRoutinesList((prev) => [
            clonedRes.routine,
            ...(Array.isArray(prev) ? prev : []),
          ]);
        }
      } else {
        const exName = swappedEx?.ejercicio || swappedEx?.name || '';
        const grupo = swappedEx?.muscle_group || swappedEx?.grupoMuscular || '';
        await saveMemberExerciseProgressInCloud({
          memberId: member.id,
          gymId,
          routine: rawMember?.routine ?? rawMember?.rutinaSemanal ?? {},
          logEntry: {
            uuid: `swap-${Date.now().toString(36)}`,
            fecha: todayISO,
            diaKey: dayKey,
            ejercicio: exName,
            grupoMuscular: grupo,
            status: 'pendiente',
          },
          markLastWorkoutCompleted: false,
        });
      }
      setSwapFeedbackMsg('✅ Rutina personalizada y ejercicio guardado en Supabase.');
      setTimeout(() => setSwapFeedbackMsg(''), 3000);
    } catch {
      // keep optimistic UI swap
    }
  };

  const applySwapCandidate = async (dayKey, exIdx, candidate, options = {}) => {
    const prevList = Array.isArray(swappedDayExercises[dayKey])
      ? swappedDayExercises[dayKey]
      : baseActiveExercises;
    const origEx = options?.originalExercise || prevList[exIdx] || {};
    const swapMode = options?.swapMode || 'single';
    const applyScope = options?.applyScope === 'persist' ? 'persist' : 'today';

    const origName = String(origEx?.machine?.nombre || origEx?.ejercicio || origEx?.name || '').trim();
    const parsedOrig = parseExerciseBiserieParts(origName, origEx?.reps || '12');
    const candidateName = String(candidate?.ejercicio || candidate?.name || 'Ejercicio').trim();
    const chosenExerciseId = candidate?.exercise_id ?? candidate?.id ?? null;
    const baseSlotKey = String(origEx?.slotKey || origEx?.uid || `slot_${exIdx + 1}`);
    const rpcSlotKey =
      parsedOrig.isBiserie && swapMode === 'part1'
        ? `${baseSlotKey}_part1`
        : parsedOrig.isBiserie && swapMode === 'part2'
        ? `${baseSlotKey}_part2`
        : baseSlotKey;
    const candidateCleanNote = String(
      candidate?.notas || candidate?.notes || candidate?.tip || candidate?.description || ''
    ).trim();
    const singleReps =
      String(parsedOrig.repsA || candidate?.reps || '12')
        .split(/\s+VS\s+/i)[0]
        .trim() || '12';

    let finalExercise;
    if (parsedOrig.isBiserie && swapMode === 'part1') {
      const nextName = `${candidateName} VS ${parsedOrig.partB}`.trim();
      const nextReps = `${parsedOrig.repsA || '12'} VS ${parsedOrig.repsB || parsedOrig.repsA || '12'}`;
      finalExercise = {
        ...origEx,
        uid: `SWAP-${Date.now().toString(36)}-${chosenExerciseId || exIdx}`,
        slotKey: baseSlotKey,
        id: chosenExerciseId || origEx?.id,
        ejercicio: nextName,
        name: nextName,
        reps: nextReps,
        muscle_group: origEx?.muscle_group || candidate?.muscle_group || 'Entrenamiento',
        category: origEx?.category || candidate?.muscle_group || 'Entrenamiento',
        movement_pattern: candidate?.movement_pattern ?? origEx?.movement_pattern ?? null,
        equipment_type: candidate?.equipment_type || origEx?.equipment_type || 'Máquina',
        machine_name: candidate?.machine_name || origEx?.machine_name || '',
        notas: candidateCleanNote,
        notes: candidateCleanNote,
        methodBadge: 'BISERIE VS',
        supersetGroup: 'BISERIE',
        supersetLabel: null,
        machine: {
          ...(origEx?.machine || {}),
          nombre: nextName,
          zona: candidate?.equipment_type || origEx?.equipment_type || 'Máquina',
          is_active: true,
          estado: 'activa',
        },
      };
    } else if (parsedOrig.isBiserie && swapMode === 'part2') {
      const nextName = `${parsedOrig.partA} VS ${candidateName}`.trim();
      const nextReps = `${parsedOrig.repsA || '12'} VS ${parsedOrig.repsB || parsedOrig.repsA || '12'}`;
      finalExercise = {
        ...origEx,
        uid: `SWAP-${Date.now().toString(36)}-${chosenExerciseId || exIdx}`,
        slotKey: baseSlotKey,
        id: chosenExerciseId || origEx?.id,
        ejercicio: nextName,
        name: nextName,
        reps: nextReps,
        muscle_group: origEx?.muscle_group || candidate?.muscle_group || 'Entrenamiento',
        category: origEx?.category || candidate?.muscle_group || 'Entrenamiento',
        movement_pattern: candidate?.movement_pattern ?? origEx?.movement_pattern ?? null,
        equipment_type: candidate?.equipment_type || origEx?.equipment_type || 'Máquina',
        machine_name: candidate?.machine_name || origEx?.machine_name || '',
        notas: candidateCleanNote,
        notes: candidateCleanNote,
        methodBadge: 'BISERIE VS',
        supersetGroup: 'BISERIE',
        supersetLabel: null,
        machine: {
          ...(origEx?.machine || {}),
          nombre: nextName,
          zona: candidate?.equipment_type || origEx?.equipment_type || 'Máquina',
          is_active: true,
          estado: 'activa',
        },
      };
    } else {
      // Ejercicio normal o conversión de biserie a ejercicio individual limpio (sin VS ni notas viejas)
      finalExercise = {
        ...origEx,
        ...candidate,
        uid: `SWAP-${Date.now().toString(36)}-${chosenExerciseId || exIdx}`,
        slotKey: baseSlotKey,
        id: chosenExerciseId || origEx?.id,
        ejercicio: candidateName,
        name: candidateName,
        reps: singleReps,
        notas: candidateCleanNote,
        notes: candidateCleanNote,
        methodBadge: '',
        supersetGroup: null,
        supersetLabel: null,
        machine: {
          ...(candidate?.machine || {}),
          id: String(candidate?.machine_key || chosenExerciseId || origEx?.machine?.id || `SWAP-${exIdx}`),
          nombre: candidateName,
          zonaMuscular: candidate?.muscle_group || origEx?.muscle_group || 'General',
          grupoMuscular: candidate?.muscle_group || origEx?.muscle_group || 'General',
          zona: candidate?.equipment_type || origEx?.equipment_type || 'Máquina',
          estado: 'activa',
          is_active: true,
          ...(candidate?.ocupacionActual !== undefined && candidate?.ocupacionActual !== null
            ? { ocupacionActual: candidate.ocupacionActual }
            : {}),
        },
      };
    }

    const nextList = prevList.map((item, idx) => (idx === exIdx ? finalExercise : item));
    setSwappedDayExercises((prev) => ({
      ...prev,
      [dayKey]: nextList,
    }));

    // Limpiar cualquier estado previo en completedExercises / exerciseLogs para que el ejercicio nuevo no herede ✓ Hecho o ✕ Saltar
    const keysToClear = [
      origEx?.uid,
      origEx?.machine?.id,
      `${dayKey}-${exIdx}`,
      origName ? `${dayKey}-${origName}` : '',
    ].filter(Boolean);
    if (keysToClear.length > 0 || origName) {
      setCompletedExercises((prev) => {
        const next = { ...(prev && typeof prev === 'object' ? prev : {}) };
        keysToClear.forEach((k) => {
          delete next[k];
        });
        completedExercisesRef.current = next;
        try {
          if (member?.id && typeof window !== 'undefined' && window.localStorage) {
            window.localStorage.setItem(
              `gymflow_portal_done_${member.id}_${todayISO}`,
              JSON.stringify(next)
            );
          }
        } catch {
          // ignore
        }
        return next;
      });
      if (origName) {
        setRemoteMember((prevMember) => {
          const baseSource =
            prevMember && typeof prevMember === 'object' ? prevMember : rawMember || {};
          if (!Array.isArray(baseSource?.exerciseLogs)) return prevMember;
          const cleanedLogs = baseSource.exerciseLogs.filter(
            (item) => !(item?.fecha === todayISO && item?.diaKey === dayKey && item?.ejercicio === origName)
          );
          if (cleanedLogs.length === baseSource.exerciseLogs.length) return prevMember;
          const nextMember = sanitizeMemberForClientPortal({
            ...baseSource,
            exerciseLogs: cleanedLogs,
          });
          if (portalSession && nextMember) {
            savePortalSession({ ...portalSession, memberSnapshot: nextMember });
          }
          return nextMember;
        });
      }
    }

    // Actualizar Radar en Vivo en Supabase (`rpc_swap_active_exercise`) tanto para 'today' como para 'persist'
    if (hasCloudPortal && member?.id && chosenExerciseId) {
      const rpcSource = personalCoachRoutine
        ? 'coach'
        : hasLiveAutoRpc
        ? 'auto'
        : generalFallbackTemplate?.is_general
        ? 'template'
        : 'auto';
      swapActiveExerciseRpc({
        gymId,
        memberId: member.id,
        slotKey: rpcSlotKey,
        newExerciseId: chosenExerciseId,
        expectedMuscleGroup: finalExercise?.muscle_group || candidate?.muscle_group || null,
        slotOrder: exIdx + 1,
        source: rpcSource,
      }).catch(() => {});
    }

    if (applyScope === 'persist') {
      await persistSwappedExerciseToCloud(dayKey, nextList, finalExercise);
    } else {
      setSwapFeedbackMsg('🔄 Cambio aplicado solo para tu sesión de hoy.');
      setTimeout(() => setSwapFeedbackMsg(''), 3000);
    }

    setSelectedSwapCandidate(null);
    setSwapPickerState(null);
  };

  const handleSwapExercise = (ex, exIdx) => {
    if (!activeDayPlan?.dayKey) return;
    const dayKey = activeDayPlan.dayKey;
    const currentList = Array.isArray(swappedDayExercises[dayKey])
      ? swappedDayExercises[dayKey]
      : baseActiveExercises;
    const currentName = resolveExerciseDisplayName(ex);
    const parsedVs = parseExerciseBiserieParts(currentName, ex?.reps || '12');
    const exMuscle = String(
      ex?.muscle_group || ex?.category || ex?.grupoMuscular || ex?.machine?.zonaMuscular || ''
    ).trim();
    const allowedGroups = exMuscle
      ? [exMuscle]
      : activeDayPlan.focusLabel
      ? String(activeDayPlan.focusLabel)
          .split(/\s*(?:,|y|\/|-)\s*/i)
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

    setSwapEquipmentFilter('Todos');
    setSelectedSwapCandidate(null);
    setIsApplyingSwap(false);
    setSwapPickerState({
      dayKey,
      exIdx,
      originalExercise: ex,
      currentName,
      muscleLabel: exMuscle || allowedGroups[0] || 'Músculo',
      allowedGroups,
      currentList,
      isBiserie: parsedVs.isBiserie,
      isTriserie: parsedVs.isTriserie,
      partA: parsedVs.partA,
      partB: parsedVs.partB,
      repsA: parsedVs.repsA,
      repsB: parsedVs.repsB,
      swapMode: parsedVs.isBiserie ? 'part1' : 'single',
      rejectedIds: [],
      applyScope: 'today',
    });
  };

  const todayWeightEntry = weightHistory.find((w) => w.fecha === todayISO) || null;
  const latestWeightKg =
    weightHistory.length > 0 ? Number(weightHistory[weightHistory.length - 1].pesoKg) : null;
  const previousWeightKg =
    weightHistory.length >= 2 ? Number(weightHistory[weightHistory.length - 2].pesoKg) : null;
  const weightDeltaPrevKg =
    latestWeightKg !== null && previousWeightKg !== null
      ? Math.round((latestWeightKg - previousWeightKg) * 10) / 10
      : null;
  const effectiveBmiWeightKg = (() => {
    const typed = Number(weightInput);
    if (Number.isFinite(typed) && typed > 0) return typed;
    return Number.isFinite(latestWeightKg) && latestWeightKg > 0 ? latestWeightKg : null;
  })();
  const effectiveBmiHeightCm = (() => {
    const typed = Number(heightInput);
    if (Number.isFinite(typed) && typed > 0) return typed;
    const rec = Number(latestMeasurementEntry?.height_cm ?? member?.estaturaCm);
    return Number.isFinite(rec) && rec > 0 ? rec : null;
  })();
  const heightMeters = effectiveBmiHeightCm ? effectiveBmiHeightCm / 100 : null;
  const bmiRaw =
    effectiveBmiWeightKg && heightMeters
      ? effectiveBmiWeightKg / (heightMeters * heightMeters)
      : null;
  const bmiValue = bmiRaw && Number.isFinite(bmiRaw) ? bmiRaw.toFixed(1) : null;

  const filteredWeightSeries = filterSeriesByRange(weightHistory, weightRange, todayISO);
  const recentWeightSeries =
    weightRange === 'todo' ? filteredWeightSeries.slice(-24) : filteredWeightSeries;
  const weightChartCoords = buildAreaChartCoords(recentWeightSeries, 'pesoKg', null);

  const hasPendingNotice = memberPendingNotices.length > 0;
  const currentStreak = resolveCanonicalMemberStreak(member, attendanceStats?.rachaActual ?? 0);
  const streakRank = getBlackHorseStreakRank(currentStreak, tenantBrandName);

  const closeAvatarCropper = () => {
    setAvatarCropper((prev) => {
      if (prev?.previewUrl) {
        try {
          URL.revokeObjectURL(prev.previewUrl);
        } catch {
          // ignore
        }
      }
      return null;
    });
    avatarCropDragRef.current = null;
    setAvatarCropZoom(1);
    setAvatarCropOffset({ x: 0, y: 0 });
  };

  const handleSelectAvatarFile = async (file) => {
    if (!file || !member?.id || isUploadingAvatar) return;
    setAvatarUploadMsg('');
    try {
      const prepared = await prepareAvatarEditorSource(file);
      setAvatarCropper(prepared);
      setAvatarCropZoom(1);
      setAvatarCropOffset({ x: 0, y: 0 });
    } catch (err) {
      setAvatarUploadMsg(err?.message || 'No se pudo abrir la imagen seleccionada.');
    }
  };

  const handleConfirmAvatarCrop = async () => {
    if (!avatarCropper || !member?.id || isUploadingAvatar) return;
    const { previewUrl, imgWidth, imgHeight } = avatarCropper;
    setIsUploadingAvatar(true);
    setAvatarUploadMsg('');
    try {
      const imgEl =
        avatarCropImgRef.current && avatarCropImgRef.current.complete
          ? avatarCropImgRef.current
          : await new Promise((resolve, reject) => {
              const el = new Image();
              el.onload = () => resolve(el);
              el.onerror = () => reject(new Error('No se pudo cargar la imagen recortada.'));
              el.src = previewUrl;
            });

      const coverScale = Math.max(
        AVATAR_CROP_VIEWPORT_PX / imgWidth,
        AVATAR_CROP_VIEWPORT_PX / imgHeight
      );
      const totalScale = coverScale * Math.max(1, Math.min(3, avatarCropZoom));
      const dispW = imgWidth * totalScale;
      const dispH = imgHeight * totalScale;
      const clamped = clampAvatarCropOffset(
        avatarCropOffset.x,
        avatarCropOffset.y,
        imgWidth,
        imgHeight,
        avatarCropZoom
      );
      const left = (AVATAR_CROP_VIEWPORT_PX - dispW) / 2 + clamped.x;
      const top = (AVATAR_CROP_VIEWPORT_PX - dispH) / 2 + clamped.y;
      const srcSize = AVATAR_CROP_VIEWPORT_PX / totalScale;
      const srcX = Math.max(0, Math.min(imgWidth - srcSize, -left / totalScale));
      const srcY = Math.max(0, Math.min(imgHeight - srcSize, -top / totalScale));

      const canvas = document.createElement('canvas');
      canvas.width = 400;
      canvas.height = 400;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('No se pudo procesar el recorte.');
      ctx.drawImage(imgEl, srcX, srcY, srcSize, srcSize, 0, 0, 400, 400);

      const jpegBlob = await new Promise((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.82)
      );
      if (!jpegBlob) throw new Error('No se pudo generar el archivo JPEG.');

      const res = await uploadMemberAvatarToStorageAndCloud({
        blobOrFile: jpegBlob,
        memberId: member.id,
        gymId,
      });
      if (!res?.ok || !res.photoUrl) {
        setAvatarUploadMsg(res?.message || 'No se pudo subir la foto.');
        return;
      }
      const nextMember = sanitizeMemberForClientPortal({
        ...(rawMember || member),
        photo_url: res.photoUrl,
        fotoUrl: res.photoUrl,
      });
      setRemoteMember(nextMember);
      setRemoteMembersPool((prev) =>
        (prev || []).map((m) =>
          m.id === member.id ? { ...m, photo_url: res.photoUrl, fotoUrl: res.photoUrl } : m
        )
      );
      if (portalSession) {
        savePortalSession({ ...portalSession, memberSnapshot: nextMember });
      }
      setAvatarUploadMsg('Foto de perfil actualizada ✓');
      setTimeout(() => setAvatarUploadMsg(''), 3000);
    } catch (err) {
      setAvatarUploadMsg(err?.message || 'Error procesando avatar.');
    } finally {
      closeAvatarCropper();
      setIsUploadingAvatar(false);
    }
  };

  const handleDirectWorkoutPhotoSelect = async (file) => {
    if (!file) return;
    setIsUploadingWorkoutPhoto(true);
    setWorkoutPhotoStatusMsg('');
    const isOwnRoutine = Boolean(ownRoutineMode);
    try {
      const doneTotal = doneCount > 0 ? doneCount : Math.max(1, activeExercises.length);
      const alreadyDoneToday =
        Boolean(isTodayRoutineCompleted) ||
        (isOwnRoutine && member?.routine?.completedDays?.[todayISO]?.status === 'external');
      if (!alreadyDoneToday) {
        await handleFinishDailyRoutine(activeDayPlan, { skipWorkoutSessionInsert: true });
      }
      if (hasCloudPortal && member?.id) {
        const compressed = await compressWorkoutPhotoJpeg(file);
        const res = await saveWorkoutSessionWithPhotoToCloud({
          blobOrFile: compressed,
          memberId: member.id,
          memberName: member.nombre || member.name || 'Socio',
          gymId: member?.gym_id || gymId || 'black-horse',
          dayLabel: isOwnRoutine
            ? 'Rutina propia'
            : activeDayPlan?.dayLabel || activeDayPlan?.focusLabel || 'Hoy',
          exercisesCompleted: isOwnRoutine ? [] : doneTotal,
          streakAfter: Math.max(1, Number(currentStreak) || 1),
        });
        if (res?.ok) {
          setWorkoutPhotoStatusMsg('¡Foto del día publicada en el Muro! ✓');
          loadWorkoutWall().catch(() => {});
        } else {
          setWorkoutPhotoStatusMsg(
            res?.message || 'Tu rutina se guardó, pero la foto no pudo subirse ahora.'
          );
        }
      } else {
        setWorkoutPhotoStatusMsg('✓ Rutina completada localmente.');
      }
    } catch {
      setWorkoutPhotoStatusMsg('Rutina guardada; intenta subir tu foto nuevamente.');
    } finally {
      setIsUploadingWorkoutPhoto(false);
    }
  };

  const firstName = getFirstName(member?.nombre);
  const rawCodeToken = String(member?.huellaId || member?.id || 'SOCIO').trim();
  const cleanMemberIdToken = String(member?.id || '').trim();
  const memberCodeLabel = rawCodeToken.startsWith('#') ? rawCodeToken : `#${rawCodeToken}`;
  const memberDisplayCodeLine =
    cleanMemberIdToken &&
    rawCodeToken.toUpperCase() !== cleanMemberIdToken.toUpperCase() &&
    rawCodeToken !== 'SOCIO'
      ? `${memberCodeLabel} · ${cleanMemberIdToken}`
      : memberCodeLabel;

  const top3 = communityRanking?.top3 ?? [];
  const myPosition = communityRanking?.currentUserEntry ?? {
    rank: 1,
    totalMembers: 1,
    streakDays: currentStreak,
    inTop10: true,
    daysToNextRank: 0,
    daysToTop10: 0,
    nextTargetName: '',
  };

  const championSeasons = normalizeChampionSeasons(
    member?.champion_seasons || member?.championSeasons
  );
  const explicitActiveSkin = String(member?.active_skin || '').trim();
  const resolvedSkinKey = VIP_SKIN_THEME_MAP[explicitActiveSkin]
    ? explicitActiveSkin
    : championSeasons.length > 0
    ? 'gold_champion'
    : '';
  const activeVipSkinTheme = resolvedSkinKey ? VIP_SKIN_THEME_MAP[resolvedSkinKey] : null;
  const activeSkinVars = SKIN_THEME_VARS[resolvedSkinKey] || SKIN_THEME_VARS.default;
  const activeSkinCssVars = {
    ...(portalTheme?.cssVars || {}),
    ...activeSkinVars,
    '--bh-bg-base': '#050507',
  };
  const isSeasonChampion = championSeasons.length > 0 || resolvedSkinKey === 'gold_champion';
  const pendingSeasonVouchers = (memberVouchers || []).filter((v) => v && v.status === 'pending');

  const handleSelectVipSkin = async (skinId) => {
    if (!member?.id || isUpdatingSkin) return;
    setIsUpdatingSkin(true);
    try {
      const nextMember = sanitizeMemberForClientPortal({
        ...(rawMember || member),
        active_skin: skinId || null,
      });
      setRemoteMember(nextMember);
      if (portalSession) {
        savePortalSession({ ...portalSession, memberSnapshot: nextMember });
      }
      if (hasCloudPortal) {
        const res = await updateMemberPrivilegesInCloud({
          memberId: member.id,
          gymId: member?.gym_id || gymId || portalSession?.gym_id || 'black-horse',
          active_skin: skinId || null,
        });
        if (res && !res.ok) {
          console.warn('[VIP Skin] No se pudo guardar active_skin en Supabase:', res.message);
        }
      }
    } catch (err) {
      console.warn('[VIP Skin] Error actualizando active_skin en Supabase:', err);
    } finally {
      setIsUpdatingSkin(false);
    }
  };

  const streakRouletteWidgetProps = {
    gymName: tenantBrandName,
    activeRoulette: rouletteSelection.activeRoulette,
    nextRoulette: rouletteSelection.nextRoulette,
    lastFinishedRoulette: rouletteSelection.lastFinishedRoulette,
    eligibleParticipants: rouletteEligibleParticipants,
    currentMember: member,
    currentMemberStreak: currentStreak,
    currentMemberRank: seasonTop100.currentMemberRank || myPosition?.rank || 0,
    currentMemberInTop100: seasonTop100.currentMemberInTop100,
    onAutoTriggerSpin: async (roul, pool) => {
      if (!roul?.id || isOfflineEffective) return;
      const spinRes = await spinStreakRouletteInCloud({
        roulette: roul,
        eligibleParticipants: (pool || []).slice(0, 100),
        rank1Winner: seasonTop100.rank1Winner,
        gymId: member?.gym_id || gymId,
      });
      if (spinRes?.ok && spinRes.roulette) {
        setStreakRoulettes((prev) =>
          prev.map((r) => (r.id === spinRes.roulette.id ? spinRes.roulette : r))
        );
      }
    },
    onSpinAnimationComplete: async (roul) => {
      if (!roul?.id || isOfflineEffective) return;
      await finalizeStreakRouletteSpinInCloud({
        rouletteId: roul.id,
        gymId: member?.gym_id || gymId,
      });
      const fresh = await fetchStreakRoulettesFromCloud(member?.gym_id || gymId);
      if (fresh?.ok && Array.isArray(fresh.roulettes)) {
        setStreakRoulettes(fresh.roulettes);
      }
    },
  };

  const renderWorkoutWallSection = ({ compactForInicio = false } = {}) => {
    const currentGymId = member?.gym_id || gymId || 'black-horse';
    const matchesCurrentGym = (g) =>
      !g || String(g) === String(currentGymId) || (currentGymId === 'default' && g === 'default');

    const safeSessions = Array.isArray(workoutWallSessions) ? workoutWallSessions : [];
    const safeCommunityPosts = Array.isArray(communityPosts) ? communityPosts : [];

    const unifiedFeed = [
      ...safeCommunityPosts
        .filter((p) => p && matchesCurrentGym(p.gym_id))
        .map((p) => ({
          ...p,
          _wallKind: 'community_post',
          _rawDate: p.created_at,
          _sortTs: p.created_at ? new Date(p.created_at).getTime() || 0 : 0,
        })),
      ...safeSessions
        .filter((s) => s && matchesCurrentGym(s.gym_id))
        .map((s) => ({
          ...s,
          _wallKind: 'workout_session',
          _rawDate: s.completed_at || s.created_at,
          _sortTs: (s.completed_at || s.created_at) ? new Date(s.completed_at || s.created_at).getTime() || 0 : 0,
        })),
    ].sort((a, b) => b._sortTs - a._sortTs);

    const todayPosts = unifiedFeed.filter(
      (item) => getMexicoDateString(item?._rawDate) === todayISO
    );
    const displayPosts = compactForInicio
      ? todayPosts
      : todayPosts.length > 0
      ? todayPosts
      : unifiedFeed;
    const viewerId = String(member?.id || sessionMemberId || '');

    return (
      <section key={compactForInicio ? 'muro-inicio' : 'muro'} className="space-y-3.5 animate-bh-tab">
        <input
          id="bh-muro-photo-input"
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) handleDirectWorkoutPhotoSelect(file);
          }}
        />

        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2 min-w-0">
            <span className="h-2 w-2 rounded-full bg-[var(--bh-accent-bright)] animate-pulse shrink-0" />
            <h2 className="bh-kicker text-zinc-200 truncate">
              {compactForInicio ? 'MURO DEL DÍA' : 'Muro Social Post-Entreno'}
            </h2>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="hidden sm:inline-flex rounded-full border border-white/[0.09] bg-white/[0.04] px-2.5 py-1 font-mono text-[10px] font-bold text-zinc-300 bh-tabular">
              {todayPosts.length} hoy
            </span>
            <button
              type="button"
              onClick={() => {
                setPostComposerError('');
                setPostComposerOpen(true);
              }}
              className="bh-cta-skin bh-press inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-bold text-white cursor-pointer"
            >
              <Plus className="h-3 w-3 shrink-0 stroke-[2.75]" />
              <span>Publicar</span>
            </button>
            <button
              type="button"
              disabled={isUploadingWorkoutPhoto}
              onClick={() => document.getElementById('bh-muro-photo-input')?.click()}
              className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] px-2.5 py-1 text-[11px] font-bold text-zinc-100 bh-press cursor-pointer disabled:opacity-50"
            >
              <span>{isUploadingWorkoutPhoto ? 'Subiendo...' : '📸 Foto'}</span>
            </button>
            <button
              type="button"
              onClick={loadWorkoutWall}
              disabled={isLoadingWorkoutWall}
              className="h-7 w-7 rounded-full border border-white/12 bg-white/[0.04] flex items-center justify-center text-zinc-300 hover:text-white bh-press cursor-pointer"
              aria-label="Actualizar muro social"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isLoadingWorkoutWall ? 'animate-spin text-[var(--bh-accent-bright)]' : ''}`}
              />
            </button>
          </div>
        </div>

        {workoutPhotoStatusMsg && (
          <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2 text-xs font-semibold text-emerald-200 text-center">
            {workoutPhotoStatusMsg}
          </div>
        )}

        {displayPosts.length === 0 ? (
          <div className="relative overflow-hidden bh-glass rounded-[28px] p-6 text-center space-y-4">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-10 left-1/2 -translate-x-1/2 h-24 w-44 rounded-full bg-[rgba(var(--bh-accent-rgb),0.22)] blur-2xl bh-pulse-glow"
            />
            <div className="relative h-12 w-12 rounded-2xl border border-white/10 bg-white/[0.05] mx-auto flex items-center justify-center">
              <Camera className="h-6 w-6 text-zinc-200" />
            </div>
            <div className="relative space-y-1">
              <div className="text-sm font-black text-white">
                {compactForInicio ? 'Sé el primero en prender el Muro hoy' : 'Aún no hay publicaciones hoy'}
              </div>
              <p className="text-xs text-zinc-400">
                Comparte una frase, reflexión anónima o tu foto post-entreno en {effectiveGymName || 'BLACK HORSE'}.
              </p>
            </div>
            <div className="relative flex items-center justify-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  setPostComposerError('');
                  setPostComposerOpen(true);
                }}
                className="bh-cta-skin bh-press relative inline-flex items-center justify-center gap-1.5 rounded-2xl px-4 py-3 text-xs font-black text-white cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5 shrink-0 stroke-[2.75]" />
                <span>+ Publicar</span>
              </button>
              <button
                type="button"
                disabled={isUploadingWorkoutPhoto}
                onClick={() => document.getElementById('bh-muro-photo-input')?.click()}
                className="inline-flex items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] px-4 py-3 text-xs font-bold text-white bh-press cursor-pointer disabled:opacity-50"
              >
                <span>{isUploadingWorkoutPhoto ? 'Subiendo foto...' : '📸 Subir foto'}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {displayPosts.map((post) => {
              if (post._wallKind === 'community_post') {
                const isAnon = Boolean(post.is_anonymous);
                const postDate = getMexicoDateString(post.created_at);
                const isTodayPost = postDate === todayISO;
                const postAuthor = !isAnon
                  ? (effectiveMembersList ?? []).find(
                      (m) => String(m.id) === String(post.member_id)
                    )
                  : null;
                const authorDisplayName = isAnon
                  ? 'Socio Anónimo 🥷'
                  : String(post.author_name || postAuthor?.nombre || `Atleta ${tenantBrandName}`).trim();
                const authorAvatarSrc = isAnon
                  ? ''
                  : String(post.author_photo_url || postAuthor?.fotoUrl || postAuthor?.photo_url || '').trim();
                const pid = String(post.id || '');
                const likedByMe = likedCommunityPostIds.includes(pid);
                const reportedByMe = reportedCommunityPostIds.includes(pid);
                const likesTotal = Math.max(0, Number(post.likes_count) || 0);
                const timeLabel = post.created_at
                  ? new Intl.DateTimeFormat('es-MX', {
                      timeZone: 'America/Mexico_City',
                      hour: '2-digit',
                      minute: '2-digit',
                      hour12: true,
                    }).format(new Date(post.created_at))
                  : '';

                return (
                  <article
                    key={`cp-${post.id}`}
                    className="bh-glass rounded-[28px] overflow-hidden"
                  >
                    <div className="px-4 pt-4 pb-3 flex items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {isAnon ? (
                          <div className="h-9 w-9 rounded-full ring-1 ring-white/20 bg-zinc-900 flex items-center justify-center text-base shrink-0">
                            🥷
                          </div>
                        ) : authorAvatarSrc ? (
                          <SafeImage
                            src={authorAvatarSrc}
                            fallbackLabel={authorDisplayName}
                            className="h-9 w-9 rounded-full ring-1 ring-white/20 object-cover shrink-0"
                          />
                        ) : (
                          <div className="h-9 w-9 rounded-full ring-1 ring-white/20 bg-zinc-900 flex items-center justify-center text-xs font-black text-white shrink-0">
                            {authorDisplayName.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-black text-white truncate">
                            {authorDisplayName}
                          </div>
                          <div className="text-[11px] text-zinc-400 truncate bh-tabular">
                            {isTodayPost
                              ? `Hoy · ${timeLabel}`
                              : `${formatReadableDateEs(postDate)} · ${timeLabel}`}
                          </div>
                        </div>
                      </div>

                      {isAnon && (
                        <span className="shrink-0 rounded-full border border-white/12 bg-white/[0.05] px-2.5 py-0.5 text-[10px] font-bold text-zinc-300">
                          Anónimo
                        </span>
                      )}
                    </div>

                    {post.content && (
                      <div className="px-4 pb-3">
                        <p className="text-[13px] sm:text-sm text-zinc-100 leading-relaxed whitespace-pre-wrap break-words">
                          {post.content}
                        </p>
                      </div>
                    )}

                    {post.photo_url && (
                      <div className="px-4 pb-3">
                        <img
                          src={post.photo_url}
                          alt="Publicación del Muro"
                          loading="lazy"
                          className="w-full max-h-[380px] object-cover rounded-2xl border border-white/10 bg-black"
                        />
                      </div>
                    )}

                    <div className="px-4 py-2.5 border-t border-white/[0.06] flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleCommunityPostLike(post)}
                        className={`inline-flex items-center justify-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold bh-press cursor-pointer ${
                          likedByMe
                            ? 'bh-cta-skin border-white/25 text-white'
                            : 'border-white/12 bg-white/[0.05] text-zinc-200 hover:border-white/25 hover:text-white'
                        }`}
                      >
                        <Flame
                          className={`h-3.5 w-3.5 ${likedByMe ? 'text-amber-300' : 'text-orange-400'}`}
                        />
                        <span className="bh-tabular">{likesTotal}</span>
                      </button>

                      <button
                        type="button"
                        disabled={reportedByMe}
                        onClick={() => handleReportCommunityPost(post)}
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                          reportedByMe
                            ? 'text-amber-300/80 cursor-default'
                            : 'text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.05]'
                        }`}
                      >
                        <Flag className="h-3 w-3 shrink-0" />
                        <span>{reportedByMe ? 'Reportado' : 'Reportar'}</span>
                      </button>
                    </div>
                  </article>
                );
              }

              const postDate = getMexicoDateString(post.completed_at);
              const isTodayPost = postDate === todayISO;
              const postAuthor = (effectiveMembersList ?? []).find(
                (m) => String(m.id) === String(post.member_id)
              );
              const matchedLiveMember =
                (member && String(member.id) === String(post.member_id) ? member : null) ||
                postAuthor ||
                (Array.isArray(gymState?.members)
                  ? gymState.members.find((m) => String(m?.id) === String(post.member_id))
                  : null);
              const liveStreak = matchedLiveMember
                ? resolveCanonicalMemberStreak(matchedLiveMember, 0)
                : 0;
              const displayPostStreak = isTodayPost
                ? Math.max(Number(post.streak_after || 0), liveStreak)
                : Number(post.streak_after || 0);
              const fireActors = Array.isArray(post.fireActors) ? post.fireActors : [];
              const reactedByMe = fireActors.includes(viewerId);
              const fireTotal = Number(post.fireCount ?? fireActors.length) || 0;
              const timeLabel = post.completed_at
                ? new Intl.DateTimeFormat('es-MX', {
                    timeZone: 'America/Mexico_City',
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: true,
                  }).format(new Date(post.completed_at))
                : '';

              return (
                <article
                  key={post.id}
                  className="bh-glass rounded-[28px] overflow-hidden"
                >
                  {post.photo_url ? (
                    <div className="relative bg-black">
                      <img
                        src={post.photo_url}
                        alt={`Entreno de ${post.member_name || 'Atleta'}`}
                        loading="lazy"
                        className="w-full aspect-[4/5] max-h-[420px] object-cover"
                      />
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-[#050507]/80 via-[#050507]/30 to-transparent"
                      />
                      <div className="absolute inset-x-0 top-0 px-4 py-3 flex items-center justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {postAuthor?.fotoUrl || postAuthor?.photo_url ? (
                            <SafeImage
                              src={postAuthor.fotoUrl || postAuthor.photo_url}
                              fallbackLabel={post.member_name}
                              className="h-9 w-9 rounded-full ring-1 ring-white/30 object-cover shrink-0 shadow"
                            />
                          ) : (
                            <div className="h-9 w-9 rounded-full ring-1 ring-white/30 bg-zinc-900/90 flex items-center justify-center text-xs font-black text-white shrink-0">
                              {String(post.member_name || 'AT').slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0 drop-shadow">
                            <div className="text-xs font-black text-white truncate">
                              {post.member_name || `Atleta ${tenantBrandName}`}
                            </div>
                            <div className="text-[11px] text-zinc-200/90 truncate bh-tabular">
                              {isTodayPost
                                ? `Hoy · ${timeLabel}`
                                : `${formatReadableDateEs(postDate)} · ${timeLabel}`}
                            </div>
                          </div>
                        </div>

                        {displayPostStreak > 0 && (
                          <span className="shrink-0 inline-flex items-center gap-1 rounded-full border border-white/20 bg-black/60 backdrop-blur-md px-2.5 py-1 text-[11px] font-black text-white bh-tabular shadow">
                            🔥 {displayPostStreak}d
                          </span>
                        )}
                      </div>

                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-[#050507] via-[#050507]/40 to-transparent"
                      />
                      <div className="absolute inset-x-0 bottom-0 px-4 pb-3.5 pt-8 flex items-end justify-between gap-3">
                        <div className="min-w-0 drop-shadow">
                          <div className="text-xs font-black text-white truncate">
                            {post.day_label || 'Sesión completada'}
                          </div>
                          <div className="text-[11px] text-zinc-300 bh-tabular">
                            {Number(post.exercises_completed) || 0} ej. completados
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleToggleWorkoutWallFire(post)}
                          className={`shrink-0 inline-flex items-center justify-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold bh-press cursor-pointer backdrop-blur-md ${
                            reactedByMe
                              ? 'bh-cta-skin border-white/25 text-white'
                              : 'border-white/20 bg-[#050507]/70 text-zinc-100 hover:border-white/35 hover:text-white'
                          }`}
                        >
                          <Flame
                            className={`h-3.5 w-3.5 ${reactedByMe ? 'text-amber-300' : 'text-orange-400'}`}
                          />
                          <span className="bh-tabular">{fireTotal}</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="px-4 pt-4 pb-1 flex items-center justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {postAuthor?.fotoUrl || postAuthor?.photo_url ? (
                            <SafeImage
                              src={postAuthor.fotoUrl || postAuthor.photo_url}
                              fallbackLabel={post.member_name}
                              className="h-9 w-9 rounded-full ring-1 ring-white/20 object-cover shrink-0"
                            />
                          ) : (
                            <div className="h-9 w-9 rounded-full ring-1 ring-white/20 bg-zinc-900 flex items-center justify-center text-xs font-black text-white shrink-0">
                              {String(post.member_name || 'AT').slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-black text-white truncate">
                              {post.member_name || `Atleta ${tenantBrandName}`}
                            </div>
                            <div className="text-[11px] text-zinc-400 truncate bh-tabular">
                              {isTodayPost
                                ? `Hoy · ${timeLabel}`
                                : `${formatReadableDateEs(postDate)} · ${timeLabel}`}
                            </div>
                          </div>
                        </div>

                        {displayPostStreak > 0 && (
                          <span className="shrink-0 inline-flex items-center gap-1 rounded-full border border-white/12 bg-white/[0.06] px-2.5 py-1 text-[11px] font-black text-zinc-100 bh-tabular">
                            🔥 {displayPostStreak}d
                          </span>
                        )}
                      </div>

                      <div className="px-4 py-3 flex items-center justify-between gap-3 border-t border-white/[0.06]">
                        <div className="min-w-0 text-xs text-zinc-300 truncate">
                          {post.day_label ? (
                            <strong className="text-white font-bold">{post.day_label}</strong>
                          ) : (
                            <strong className="text-white font-bold">Sesión completada</strong>
                          )}
                          <span className="text-zinc-500"> · </span>
                          <span className="text-zinc-400 bh-tabular">
                            {Number(post.exercises_completed) || 0} ej.
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleToggleWorkoutWallFire(post)}
                          className={`shrink-0 inline-flex items-center justify-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold bh-press cursor-pointer ${
                            reactedByMe
                              ? 'bh-cta-skin border-white/25 text-white'
                              : 'border-white/12 bg-white/[0.05] text-zinc-200 hover:border-white/25 hover:text-white'
                          }`}
                        >
                          <Flame
                            className={`h-3.5 w-3.5 ${reactedByMe ? 'text-amber-300' : 'text-orange-400'}`}
                          />
                          <span className="bh-tabular">{fireTotal}</span>
                        </button>
                      </div>
                    </>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    );
  };

  return (
    <div
      style={activeSkinCssVars}
      className="relative min-h-screen bg-[#050507] text-zinc-100 pb-32 overflow-x-clip"
    >
      <MobileOfflineBanner />
      <audio ref={restAudioRef} playsInline preload="auto" className="hidden" />
      {/* Grano cinematográfico + Luz ambiental dinámica por Skin activa (V3.5) */}
      <div aria-hidden="true" className="bh-noise-overlay fixed inset-0 z-[1]" />
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        <div className="bh-ambient-skin absolute -top-28 left-1/2 -translate-x-1/2 h-96 w-[38rem] max-w-[140vw] rounded-full blur-3xl" />
      </div>
      {/* Escudo Safe-Area Superior iOS */}
      <div
        aria-hidden="true"
        style={{ height: 'env(safe-area-inset-top, 0px)' }}
        className="fixed top-0 inset-x-0 z-50 pointer-events-none bg-[#050507]/85 backdrop-blur-2xl"
      />
      {/* Compact Sticky Top Bar / Focus Mode Control Bar */}
      <input
        ref={avatarFileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleSelectAvatarFile(file);
          e.target.value = '';
        }}
      />
      {isFocusWorkoutMode ? (
        <header
          style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top, 0px))' }}
          className="sticky top-0 z-30 bg-[#050507]/85 backdrop-blur-2xl border-b border-white/[0.08] px-4 py-3"
        >
          <div className="max-w-md mx-auto flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setWorkoutViewState('preview')}
              className="shrink-0 inline-flex items-center gap-1 rounded-full border border-white/12 bg-white/[0.06] px-3 py-1.5 text-xs font-bold text-zinc-100 hover:bg-white/[0.12] bh-press cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5 shrink-0" />
              <span>Salir</span>
            </button>

            <div className="min-w-0 flex-1 text-center px-1">
              <div className="bh-kicker text-zinc-400 truncate">
                {String(
                  activeDayPlan?.focusLabel ||
                    activeWorkoutContext?.title ||
                    activeDayPlan?.dayLabel ||
                    'Entreno'
                ).trim()}
              </div>
              <div className="mt-0.5 font-mono text-lg font-black text-white bh-tabular leading-none">
                {String(Math.floor(sessionElapsedSecs / 3600)).padStart(2, '0')}:
                {String(Math.floor((sessionElapsedSecs % 3600) / 60)).padStart(2, '0')}:
                {String(sessionElapsedSecs % 60).padStart(2, '0')}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowAllExercisesList((prev) => !prev)}
              className={`shrink-0 inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-bold bh-press cursor-pointer ${
                showAllExercisesList
                  ? 'bh-cta-skin text-white font-black border-white/25'
                  : 'border-white/12 bg-white/[0.06] text-zinc-100 hover:bg-white/[0.12]'
              }`}
            >
              <List className="h-3.5 w-3.5 shrink-0" />
              <span>Ver lista</span>
            </button>
          </div>
        </header>
      ) : (
      <header
        style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top, 0px))' }}
        className={`sticky top-0 z-30 bg-[#050507]/75 backdrop-blur-2xl border-b border-white/[0.06] px-4 py-3 ${
          activeVipSkinTheme ? activeVipSkinTheme.headerClass : ''
        }`}
      >
        <div className="max-w-md mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => avatarFileInputRef.current?.click()}
              disabled={isUploadingAvatar}
              title="Cambiar foto de perfil"
              className="relative shrink-0 group cursor-pointer focus:outline-none bh-press"
            >
              {member?.fotoUrl ? (
                <SafeImage
                  src={member.fotoUrl}
                  fallbackLabel={member?.nombre}
                  className={`h-10 w-10 rounded-full shrink-0 object-cover ${
                    activeVipSkinTheme
                      ? activeVipSkinTheme.avatarRingClass
                      : 'border-2 border-[var(--bh-accent)]/60 shadow-[0_0_16px_rgba(var(--bh-accent-rgb),0.26)]'
                  }`}
                />
              ) : (
                <div
                  className={`h-10 w-10 rounded-full flex items-center justify-center font-black text-xs text-white shrink-0 ${
                    activeVipSkinTheme
                      ? `${activeVipSkinTheme.avatarBgClass} ${activeVipSkinTheme.avatarRingClass}`
                      : 'bg-white/[0.06] border-2 border-[var(--bh-accent)]/60'
                  }`}
                >
                  {firstName.slice(0, 2).toUpperCase()}
                </div>
              )}
              {isSeasonChampion ? (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-1 -right-1 rounded-full bg-[#050507] p-0.5 border border-amber-400/70 shadow"
                >
                  <Crown className="h-2.5 w-2.5 text-amber-400 fill-amber-400" />
                </span>
              ) : (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -bottom-0.5 -right-0.5 rounded-full bg-[#050507] p-0.5 border border-white/15 text-zinc-300"
                >
                  <Camera className={`h-2.5 w-2.5 ${isUploadingAvatar ? 'animate-spin text-white' : ''}`} />
                </span>
              )}
            </button>
            <div className="min-w-0">
              {avatarUploadMsg && (
                <div className="text-[10px] font-semibold text-zinc-300 truncate">{avatarUploadMsg}</div>
              )}
              <span
                className={`text-sm font-black tracking-tight truncate block ${
                  activeVipSkinTheme ? activeVipSkinTheme.nameClass : 'text-white'
                }`}
              >
                Hola, {firstName}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="inline-flex items-center gap-1 rounded-full bg-[rgba(var(--bh-accent-rgb),0.14)] border border-[rgba(var(--bh-accent-rgb),0.36)] px-2.5 py-1 text-[11px] font-black text-white bh-tabular">
              🔥 {currentStreak}d
            </span>
            <BlackHorseLogo
              variant="compact"
              brandName={effectiveGymName}
              slogan={effectiveGymSlogan}
              logoUrl={effectiveLogoUrl}
              primaryColor={portalTheme.brandPrimary}
              accentColor={portalTheme.brandAccent}
              lightText
              size="sm"
            />
          </div>
        </div>
        {hasCoachRole && hasMemberRole && (
          <div className="max-w-md mx-auto pt-2.5">
            <div className="inline-flex w-full sm:w-auto rounded-2xl border border-white/10 bg-white/[0.04] p-1 gap-1">
              <button
                type="button"
                onClick={() => {
                  saveCoachSession(effectiveCoachSession);
                  setActiveCoachAccount(effectiveCoachSession);
                  setPortalViewMode('coach');
                }}
                className="flex-1 sm:flex-initial whitespace-nowrap inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold text-zinc-300 hover:bg-white/[0.08] hover:text-white transition cursor-pointer bh-press"
              >
                <Dumbbell className="h-3.5 w-3.5 text-[#EF4444]" />
                <span>Panel Coach</span>
                {coachPendingRequestsCount > 0 && (
                  <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#DC2626] px-1 font-mono text-[10px] font-extrabold text-white bh-tabular">
                    {coachPendingRequestsCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                className="flex-1 sm:flex-initial whitespace-nowrap inline-flex items-center justify-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-black text-zinc-950 shadow-xs cursor-default"
              >
                <QrCode className="h-3.5 w-3.5" />
                <span>Mi Entreno / QR</span>
              </button>
            </div>
          </div>
        )}
      </header>
      )}

      <main
        style={{
          paddingBottom: isFocusWorkoutMode
            ? 'calc(env(safe-area-inset-bottom, 0px) + 2rem)'
            : 'calc(env(safe-area-inset-bottom, 0px) + 6.5rem)',
        }}
        className="relative z-10 max-w-md mx-auto px-4 pt-4 space-y-5"
      >
        {/* Selector rápido de Coach dentro de /mi-gym: Vista Socio vs Mis Alumnos */}
        {isCoachMember && !isFocusWorkoutMode && (
          <div className="rounded-2xl border border-[#DC2626]/50 bg-[#141417] p-2 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setActiveTab((prev) => (prev === 'alumnos' ? 'inicio' : prev))}
              className={`flex-1 rounded-xl py-2 px-3 text-xs font-black transition cursor-pointer ${
                activeTab !== 'alumnos'
                  ? 'bg-[#DC2626] text-white'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              Mi Entreno
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('alumnos');
                setCoachSelectedStudentId('');
              }}
              className={`flex-1 rounded-xl py-2 px-3 text-xs font-black transition inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                activeTab === 'alumnos'
                  ? 'bg-[#DC2626] text-white'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              <span>Mis Alumnos ({coachStudentsList.length})</span>
            </button>
          </div>
        )}

        {/* Acceso directo a Vista Móvil de Coach si el perfil coincide con un Coach activo */}
        {matchedCoachProfile && (
          <div className="rounded-2xl border border-[#E10600]/60 bg-gradient-to-r from-[#231012] via-[#171216] to-[#121215] p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-[#E10600] px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-white">
                <Dumbbell className="h-3 w-3" /> Coach {tenantBrandName} · {matchedCoachProfile.name}
              </div>
              <div className="text-xs text-zinc-200 mt-1 font-semibold">
                {coachPendingRequestsCount > 0
                  ? `Tienes ${coachPendingRequestsCount} solicitud(es) pendiente(s) de alumnos por atender.`
                  : 'Tu bandeja móvil de Coach está lista para asignar rutinas y recibir mensajes.'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                const saved = saveCoachSession(matchedCoachProfile);
                setActiveCoachAccount(saved || matchedCoachProfile);
                setPortalViewMode('coach');
              }}
              className="w-full sm:w-auto whitespace-nowrap inline-flex items-center justify-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-black text-zinc-950 hover:bg-zinc-200 transition cursor-pointer shadow-sm"
            >
              <BellRing className="h-3.5 w-3.5 text-[#E10600]" />
              <span>Abrir Vista Móvil Coach</span>
              {coachPendingRequestsCount > 0 && (
                <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#E10600] px-1 font-mono text-[10px] font-extrabold text-white">
                  {coachPendingRequestsCount}
                </span>
              )}
            </button>
          </div>
        )}

        {/* Live In-Gym Status Bar */}
        {member?.enPiso ? (
          <div className="rounded-2xl border border-[#DC2626]/50 bg-[#DC2626]/15 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-xs font-extrabold text-red-200">
              <span className="h-2.5 w-2.5 rounded-full bg-[#DC2626] animate-pulse" />
              Entrenando ahora · Entrada {entryTimeLabel}
            </span>
            {effectiveExitMode !== 'huella' ? (
              <button
                type="button"
                onClick={handleSelfExitClick}
                className="rounded-xl bg-[#DC2626] px-3 py-1.5 text-xs font-black text-white hover:bg-red-700 cursor-pointer"
              >
                Ya salí del gym
              </button>
            ) : (
              <span className="text-[11px] font-semibold text-red-200">
                Marca tu huella en recepción al salir
              </span>
            )}
          </div>
        ) : recordedExitTime ? (
          <div className="rounded-2xl border border-zinc-800 bg-[#141417] px-4 py-2 text-xs font-semibold text-zinc-300 flex items-center gap-2">
            <Clock className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
            <span>
              Última salida registrada: {recordedExitTime}
              {recordedStayLabel ? ` · ${recordedStayLabel}` : ''}
            </span>
          </div>
        ) : null}

        {exitFeedback && (
          <div className="rounded-xl border border-[#DC2626]/50 bg-[#DC2626]/15 px-4 py-2.5 text-xs font-bold text-red-100">
            {exitFeedback}
          </div>
        )}

        {(() => {
          const rawBirth = String(member?.birth_date || member?.fechaNacimiento || '').trim();
          const isBirthdayToday =
            /^\d{4}-\d{2}-\d{2}/.test(rawBirth) &&
            rawBirth.slice(5, 10) === String(todayISO || '').slice(5, 10);
          if (!isBirthdayToday) return null;
          const bdayGymName = String(effectiveGymName || tenantBrandName || 'J$O').trim() || 'J$O';
          return (
            <div
              role="status"
              className="rounded-2xl border border-amber-400/45 bg-gradient-to-r from-amber-500/15 via-[#181214] to-rose-500/15 px-4 py-3 text-xs font-bold text-amber-100 shadow-sm animate-bh-pop"
            >
              🎂 ¡Feliz cumpleaños, {member?.nombre || 'Socio'}! Todo el equipo de {bdayGymName} te desea un gran día.
            </div>
          );
        })()}

        <div key={activeTab} className="animate-[bhFadeUp_0.32s_cubic-bezier(0.16,1,0.3,1)]">
        {/* ==================== TAB 1: INICIO V3.5 (CENTRO DE MANDO) ==================== */}
        {activeTab === 'inicio' && (
          <div className={`space-y-5 ${isFloatingWorkoutBarVisible ? 'pb-48' : 'pb-32'}`}>
            {/* 1. Centro de Mando (Pill inteligente + Bento HUD + CTA magnético) */}
            {(() => {
              const expIso = String(member?.fechaVencimiento || '').slice(0, 10);
              const hasValidExp = /^\d{4}-\d{2}-\d{2}$/.test(expIso);
              const localExpMs = hasValidExp ? new Date(`${expIso}T12:00:00`).getTime() : NaN;
              const localTodayMs = new Date(`${todayISO}T12:00:00`).getTime();
              const localDaysDiff =
                Number.isFinite(localExpMs) && Number.isFinite(localTodayMs)
                  ? Math.round((localExpMs - localTodayMs) / 86400000)
                  : null;
              const resolvedDaysLeft =
                localDaysDiff !== null
                  ? localDaysDiff
                  : isExpired
                  ? -(member?.diasVencido ?? 1)
                  : Number(member?.diasRestantes ?? 0);

              const membershipBadgeText =
                resolvedDaysLeft < 0
                  ? `VENCIDA · Hace ${Math.abs(resolvedDaysLeft)} días`
                  : resolvedDaysLeft === 0
                  ? 'ACTIVO · Vence hoy'
                  : resolvedDaysLeft === 1
                  ? 'ACTIVO · Queda 1 día'
                  : `ACTIVO · Quedan ${resolvedDaysLeft} días`;

              const isLowDaysWarning = !isExpired && resolvedDaysLeft <= 5;
              const shouldShowRenewCta =
                isExpired ||
                resolvedDaysLeft <= 7 ||
                hasPendingNotice ||
                showNoticeForm ||
                Boolean(noticeError) ||
                Boolean(noticeMessage);

              const globalStrengthTier = muscleRankOverview?.globalTier || EXERCISE_RANK_TIERS[0];
              const diasEntrenadosMes = Number(attendanceStats?.diasEntrenadosMes ?? 0);
              const totalTodayEx = Math.max(0, activeExercises.length);
              const heroFocusTitle =
                String(
                  activeDayPlan?.focusLabel ||
                    (activeDayPlan?.fromMemberRoutines && effectiveMemberRoutine?.title) ||
                    activeDayPlan?.dayLabel ||
                    ''
                ).trim() || 'Tu entreno de hoy';

              return (
                <div className="space-y-4">
                  {/* Pill de Membresía Inteligente (centrada) */}
                  <div className="flex flex-col items-center gap-1.5 text-center">
                    <span
                      className={`bh-glass rounded-full px-4 py-1.5 inline-flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.14em] bh-tabular transition-colors ${
                        isExpired
                          ? 'border-red-500/45 bg-red-500/15 text-red-200'
                          : isExpiring || isLowDaysWarning
                          ? 'border-amber-500/45 bg-amber-500/15 text-amber-200'
                          : 'text-emerald-300'
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full animate-pulse ${
                          isExpired
                            ? 'bg-red-400'
                            : isExpiring || isLowDaysWarning
                            ? 'bg-amber-400'
                            : 'bg-emerald-400'
                        }`}
                      />
                      <span>{membershipBadgeText}</span>
                    </span>
                    <div className="text-[11px] font-medium text-zinc-400 flex items-center justify-center gap-2">
                      <span>{activeMemberPlanName}</span>
                      <span className="text-zinc-600">·</span>
                      <span className="inline-flex items-center gap-1 text-zinc-300 bh-tabular">
                        <span className="h-1.5 w-1.5 rounded-full bg-[var(--bh-accent-bright)] animate-pulse" />
                        {currentOccupancyCount}/{maxGymCapacity} en gym
                      </span>
                    </div>
                  </div>

                  {/* Hero Bento HUD (3 KPIs simétricos) */}
                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="bh-glass rounded-[24px] p-3.5 text-center flex flex-col items-center justify-between gap-1.5 min-h-[96px]">
                      <Flame className="h-3.5 w-3.5 text-[var(--bh-accent-bright)] shrink-0" />
                      <div className="bh-tabular text-xl font-black text-white leading-none">
                        🔥 {currentStreak}d
                      </div>
                      <div className="bh-kicker text-zinc-400">RACHA</div>
                    </div>

                    <div className="bh-glass rounded-[24px] p-3.5 text-center flex flex-col items-center justify-between gap-1.5 min-h-[96px]">
                      <Dumbbell className="h-3.5 w-3.5 text-zinc-300 shrink-0" />
                      <div className="bh-tabular text-xl font-black text-white leading-none">
                        {diasEntrenadosMes}
                      </div>
                      <div className="bh-kicker text-zinc-400">ENTRENOS</div>
                    </div>

                    <div className="bh-glass rounded-[24px] p-3.5 text-center flex flex-col items-center justify-between gap-1.5 min-h-[96px]">
                      <Award className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                      <div className="bh-tabular text-lg font-black text-amber-300 leading-none truncate max-w-full">
                        {globalStrengthTier?.name || 'Novato'}
                      </div>
                      <div className="bh-kicker text-zinc-400">RANGO</div>
                    </div>
                  </div>

                  {/* CTA Principal Magnético (responde a la Skin activa) */}
                  <div className="space-y-2 text-center">
                    {isTodayRoutineHydrating ? (
                      <div
                        aria-busy="true"
                        aria-label="Cargando entrenamiento de hoy"
                        className="space-y-2 animate-pulse"
                      >
                        <div className="h-3.5 w-44 rounded-full bg-white/10 mx-auto" />
                        <div className="h-12 w-full rounded-2xl bg-white/10" />
                      </div>
                    ) : (
                      <>
                        <div className="text-xs font-medium text-zinc-300 truncate px-2">
                          Hoy:{' '}
                          <strong className="text-white font-bold">{heroFocusTitle}</strong>
                          {totalTodayEx > 0 ? (
                            <span className="text-zinc-400 bh-tabular"> · {totalTodayEx} ejercicios</span>
                          ) : null}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab('rutinas');
                            setRoutineSubTab('entrenar');
                          }}
                          className="bh-cta-skin bh-press w-full rounded-2xl py-3.5 px-4 font-black tracking-wide text-white relative overflow-hidden inline-flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-y-0 left-0 w-24 bg-gradient-to-r from-transparent via-white/25 to-transparent bh-sheen"
                          />
                          <Play className="relative h-4 w-4 fill-white shrink-0" />
                          <span className="relative text-sm uppercase">ENTRENAR HOY</span>
                        </button>
                      </>
                    )}
                  </div>

                  {/* Aviso de renovación compacto */}
                  {shouldShowRenewCta && (
                    <div className="bh-glass rounded-[28px] p-5 space-y-3">
                      <button
                        type="button"
                        disabled={hasPendingNotice}
                        onClick={() => {
                          if (hasPendingNotice) return;
                          setNoticeError('');
                          setNoticeMessage('');
                          setShowNoticeForm((prev) => !prev);
                        }}
                        className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/[0.05] hover:bg-white/[0.09] text-white py-2.5 text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed bh-press cursor-pointer"
                      >
                        <BellRing className="h-3.5 w-3.5 text-[#EF4444]" />
                        {hasPendingNotice
                          ? 'Ya tienes un aviso pendiente de confirmación'
                          : 'Voy a renovar / Avisar pago'}
                      </button>

                      {noticeError && (
                        <div
                          role="alert"
                          className="rounded-xl border border-red-500/50 bg-red-950/50 p-2.5 text-xs font-semibold text-red-200 text-center"
                        >
                          {noticeError}
                        </div>
                      )}

                      {noticeMessage && (
                        <div className="rounded-xl border border-[#DC2626]/40 bg-[#DC2626]/10 p-2.5 text-xs font-semibold text-red-100 text-center">
                          {noticeMessage}
                        </div>
                      )}

                      {hasPendingNotice && !showNoticeForm && (() => {
                        const pendingNotice = memberPendingNotices[0];
                        const isConfirmingCancel = confirmingCancelNoticeId === pendingNotice?.id;
                        return (
                          <div className="rounded-2xl border border-white/10 border-dashed bg-white/[0.02] p-3 space-y-2 text-center">
                            <div className="space-y-0.5">
                              <div className="text-xs font-bold text-white inline-flex items-center justify-center gap-1.5">
                                <Clock className="h-3.5 w-3.5 text-amber-400" /> Aviso pendiente en recepción
                              </div>
                              <div className="text-[11px] text-zinc-300">
                                {pendingNotice?.tarifa} ({formatMXN(pendingNotice?.montoMXN)}) ·{' '}
                                <strong>{pendingNotice?.cuandoPaga}</strong> a las{' '}
                                <strong>{pendingNotice?.horaLlegada}</strong> ({pendingNotice?.metodoPago}).
                              </div>
                            </div>

                            {isConfirmingCancel ? (
                              <div className="flex flex-wrap items-center justify-center gap-2 pt-1 border-t border-white/[0.06]">
                                <span className="text-[11px] font-semibold text-zinc-300">
                                  ¿Cancelar este aviso?
                                </span>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={isCancellingNotice}
                                    onClick={() => handleConfirmCancelPaymentNotice(pendingNotice)}
                                    className="rounded-full bg-[#DC2626] px-3 py-1 text-[11px] font-semibold text-white hover:bg-red-700 disabled:opacity-50 transition cursor-pointer"
                                  >
                                    {isCancellingNotice ? 'Cancelando...' : 'Sí, cancelar'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isCancellingNotice}
                                    onClick={() => setConfirmingCancelNoticeId(null)}
                                    className="rounded-full border border-white/15 bg-white/[0.04] px-3 py-1 text-[11px] font-semibold text-zinc-300 hover:text-white disabled:opacity-50 transition cursor-pointer"
                                  >
                                    No
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmingCancelNoticeId(pendingNotice?.id || null)}
                                className="w-full rounded-full border border-white/12 bg-white/[0.04] hover:bg-white/[0.08] py-1.5 px-3 text-xs font-semibold text-zinc-300 hover:text-white transition cursor-pointer"
                              >
                                Cancelar aviso
                              </button>
                            )}
                          </div>
                        );
                      })()}

                      {showNoticeForm && !hasPendingNotice && (
                        <form
                          onSubmit={handleSubmitNotice}
                          className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5 space-y-2.5"
                        >
                          <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-300 text-center">
                            Aviso de pago en recepción (sin cargo automático)
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                                ¿Cuándo pasas?
                              </label>
                              <select
                                value={cuandoPaga}
                                onChange={(e) => setCuandoPaga(e.target.value)}
                                className="w-full rounded-xl border border-white/12 bg-[#07070A] px-2.5 py-2 text-xs font-semibold text-white"
                              >
                                <option value="Hoy">Hoy</option>
                                <option value="Mañana">Mañana</option>
                                <option value="Esta semana">Esta semana</option>
                              </select>
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                                Hora aprox.
                              </label>
                              <input
                                type="time"
                                value={horaLlegada}
                                onChange={(e) => setHoraLlegada(e.target.value)}
                                className="w-full rounded-xl border border-white/12 bg-[#07070A] px-2.5 py-2 text-xs font-mono font-bold text-white"
                              />
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                                Método
                              </label>
                              <select
                                value={metodoPago}
                                onChange={(e) => setMetodoPago(e.target.value)}
                                className="w-full rounded-xl border border-white/12 bg-[#07070A] px-2.5 py-2 text-xs font-semibold text-white"
                              >
                                <option value="Efectivo">Efectivo</option>
                                <option value="Transferencia">Transferencia</option>
                              </select>
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                                Plan a renovar
                              </label>
                              <select
                                value={tarifaNotice}
                                onChange={(e) => setTarifaNotice(e.target.value)}
                                className="w-full rounded-xl border border-white/12 bg-[#07070A] px-2.5 py-2 text-xs font-semibold text-white"
                              >
                                {activeMembershipPlans.map((plan) => (
                                  <option key={plan.id || plan.name} value={plan.name}>
                                    {plan.name} · {plan.duration_days}d ({formatMXN(plan.price)})
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => setShowNoticeForm(false)}
                              className="rounded-full border border-white/12 bg-white/[0.04] py-2 text-xs font-semibold text-zinc-300 cursor-pointer"
                            >
                              Cancelar
                            </button>
                            <button
                              type="submit"
                              disabled={isSendingNotice}
                              className="rounded-full bg-white text-zinc-950 py-2 text-xs font-bold hover:bg-zinc-200 cursor-pointer disabled:opacity-50"
                            >
                              {isSendingNotice ? 'Enviando...' : 'Enviar aviso'}
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Pill/Banner único de Día Cerrado o Horario Especial (cero duplicados) */}
            {todayClosedAnnouncement && (
              <section
                role="status"
                className="rounded-3xl border border-amber-500/35 bg-gradient-to-br from-amber-950/45 via-[#0B0B0F] to-[#0B0B0F] p-5 text-center space-y-2.5 shadow-[inset_0_1px_0_rgba(251,191,36,0.2)]"
              >
                <div className="inline-flex items-center justify-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-500/15 px-3 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-200">
                  <Lock className="h-3 w-3 text-amber-300" />
                  <span>Horario Especial / Día Cerrado</span>
                </div>
                <p className="text-xs font-bold text-amber-100 leading-relaxed">
                  Hoy {effectiveGymName || 'Black Horse'} permanece cerrado — Tu racha está protegida automáticamente.
                </p>
                {todayClosedAnnouncement.title && (
                  <p className="text-[11px] text-zinc-300">
                    {todayClosedAnnouncement.title}
                    {todayClosedAnnouncement.description
                      ? ` · ${todayClosedAnnouncement.description}`
                      : ''}
                  </p>
                )}
                <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5">
                  {member?.routine?.completedDays?.[todayISO]?.status === 'external' ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#EF4444]/50 bg-[#EF4444]/15 px-3.5 py-1 text-[11px] font-semibold text-red-200">
                      <Check className="h-3.5 w-3.5 text-[#EF4444]" /> Entreno por tu cuenta registrado hoy
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={isSavingExternalWorkout}
                      onClick={handleLogExternalHomeWorkout}
                      className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-4 py-1.5 text-[11px] font-semibold text-zinc-200 hover:border-amber-400/60 hover:text-white disabled:opacity-50 cursor-pointer transition"
                    >
                      <Dumbbell className="h-3.5 w-3.5 text-amber-400" />
                      {isSavingExternalWorkout ? 'Guardando...' : 'Entrené por mi cuenta hoy'}
                    </button>
                  )}
                  {externalWorkoutMsg && (
                    <span className="text-[11px] font-semibold text-red-200">
                      {externalWorkoutMsg}
                    </span>
                  )}
                </div>
              </section>
            )}

            {/* Banner compacto de Notificaciones Push (si aún no está suscrito) */}
            {pushUiState.checked && pushUiState.supported && !pushUiState.isSubscribed && (
              <section className="rounded-3xl border border-white/10 bg-[#0B0B0F]/95 p-5 space-y-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
                {pushUiState.isIosSafariPrompt ? (
                  <div className="flex flex-col items-center text-center gap-2">
                    <span className="h-9 w-9 rounded-full border border-[#EF4444]/35 bg-[#EF4444]/10 flex items-center justify-center">
                      <Share className="h-4 w-4 text-[#EF4444]" />
                    </span>
                    <div className="space-y-0.5">
                      <div className="text-xs font-bold uppercase tracking-wider text-white">
                        Activa tus recordatorios en iPhone
                      </div>
                      <p className="text-[11px] text-zinc-400 leading-relaxed">
                        1. Toca <strong className="text-white">Compartir ⬆️</strong> → 2. Elige{' '}
                        <strong className="text-white">&lsquo;Agregar a inicio&rsquo;</strong>.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5 text-center">
                    <div className="flex items-center justify-between gap-2.5 text-left">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="h-8 w-8 rounded-full border border-[#EF4444]/35 bg-[#EF4444]/10 flex items-center justify-center shrink-0">
                          <Bell className="h-3.5 w-3.5 text-[#EF4444]" />
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">
                            Recordatorios de racha y vencimiento
                          </div>
                          <p className="text-[11px] text-zinc-400 truncate">
                            Alertas antes de vencer o perder tu racha.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={isSubscribingPush}
                        onClick={handleEnablePushNotifications}
                        className="shrink-0 rounded-full bg-[#DC2626] px-3.5 py-1.5 text-[11px] font-bold text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer transition"
                      >
                        {isSubscribingPush ? 'Activando...' : 'Activar'}
                      </button>
                    </div>
                    {pushErrorMsg && (
                      <div className="rounded-xl border border-red-500/50 bg-red-950/50 px-3 py-1.5 text-[11px] font-semibold text-red-200">
                        {pushErrorMsg}
                      </div>
                    )}
                    {pushSuccessMsg && (
                      <div className="rounded-xl border border-[#DC2626]/40 bg-[#DC2626]/10 px-3 py-1.5 text-[11px] font-semibold text-red-200">
                        {pushSuccessMsg}
                      </div>
                    )}
                  </div>
                )}
              </section>
            )}

            {/* 2. Muro del Día integrado directo en Inicio */}
            {renderWorkoutWallSection({ compactForInicio: true })}

            {/* 3. Avisos y Eventos (Feed Vertical limpio sin recorte) */}
            {(() => {
              const closedId = todayClosedAnnouncement?.id
                ? String(todayClosedAnnouncement.id)
                : '';
              const filteredRealNotices = gymNotices.filter((n) => {
                if (!n) return false;
                if (closedId && String(n.id || '') === closedId) return false;
                if (
                  todayClosedAnnouncement &&
                  String(n.day_status || '').toLowerCase() === 'closed' &&
                  String(n.fecha || '') === todayISO
                ) {
                  return false;
                }
                return true;
              });

              const feedNotices =
                filteredRealNotices.length > 0
                  ? filteredRealNotices
                  : todayClosedAnnouncement
                  ? []
                  : [
                      {
                        id: 'default-schedule',
                        tipo: 'Horario',
                        fecha: 'Lunes a Sábado',
                        titulo: 'Horario general de entrenamiento (06:00 – 22:00)',
                        detalle:
                          'Consulta el aforo en vivo arriba antes de salir para entrenar sin filas en máquinas.',
                        images: [],
                        isFallback: true,
                      },
                    ];

              if (feedNotices.length === 0) return null;

              return (
                <section className="space-y-3.5 pt-1">
                  <div className="flex items-center justify-between px-1">
                    <h2 className="bh-kicker text-zinc-200 flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 text-[var(--bh-accent-bright)]" />
                      <span>AVISOS Y EVENTOS</span>
                    </h2>
                    <span className="rounded-full border border-white/[0.09] bg-white/[0.04] px-2.5 py-0.5 font-mono text-[10px] font-bold text-zinc-300 bh-tabular">
                      {feedNotices.length}
                    </span>
                  </div>

                  <div className="space-y-4">
                    {feedNotices.map((noticeItem, nIdx) => {
                      const coverUrl = noticeItem?.images?.[0] || '';
                      const extraCount = Math.max(0, (noticeItem?.images?.length || 0) - 1);
                      const noticeDateText = /^\d{4}-\d{2}-\d{2}/.test(
                        String(noticeItem?.fecha || '')
                      )
                        ? formatReadableDateEs(noticeItem.fecha)
                        : noticeItem?.fecha;

                      return (
                        <article
                          key={noticeItem?.id || `feed-notice-${nIdx}`}
                          className="bh-glass rounded-[28px] overflow-hidden"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              if (noticeItem?.isFallback) return;
                              setSelectedNoticeModal(noticeItem);
                              setSelectedNoticePhotoIdx(0);
                            }}
                            className={`w-full block p-5 space-y-4 text-left transition ${
                              noticeItem?.isFallback
                                ? 'cursor-default'
                                : 'hover:bg-white/[0.025] bh-press cursor-pointer'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                                  noticeItem?.day_status === 'closed'
                                    ? 'bg-red-500/15 border-red-500/40 text-red-200'
                                    : noticeItem?.day_status === 'special_hours'
                                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                                    : 'bg-white/[0.06] border-white/10 text-zinc-200'
                                }`}
                              >
                                {noticeItem?.tipo || 'Aviso'}
                              </span>
                              <span className="rounded-full border border-white/[0.08] bg-white/[0.04] px-2.5 py-0.5 text-[10px] font-mono text-zinc-300 bh-tabular">
                                {noticeDateText}
                              </span>
                            </div>

                            <div className="space-y-1.5 text-center px-1">
                              <h3 className="text-base sm:text-lg font-black tracking-tight text-white leading-snug">
                                {noticeItem?.titulo}
                              </h3>
                              {noticeItem?.detalle && (
                                <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed whitespace-pre-line">
                                  {noticeItem.detalle}
                                </p>
                              )}
                            </div>

                            {coverUrl && (
                              <div className="relative rounded-2xl overflow-hidden bg-black/70 border border-white/[0.08]">
                                <img
                                  src={coverUrl}
                                  alt={noticeItem.titulo}
                                  loading="lazy"
                                  className="w-full max-h-[420px] object-contain bg-black/70"
                                />
                                {extraCount > 0 && (
                                  <span className="absolute bottom-2.5 right-2.5 rounded-full bg-black/80 border border-white/15 px-2.5 py-0.5 text-[10px] font-bold text-white backdrop-blur-md">
                                    +{extraCount} {extraCount === 1 ? 'foto' : 'fotos'}
                                  </span>
                                )}
                              </div>
                            )}
                          </button>
                        </article>
                      );
                    })}
                  </div>
                </section>
              );
            })()}
          </div>
        )}

        {/* ==================== TAB 2: RUTINAS (TU RUTINA DE HOY) ==================== */}
        {activeTab === 'rutinas' && (
          <div className="space-y-4">
            {/* Sub-tabs minimalistas V3.0: Entrenar | Plantillas | Rangos | Progreso */}
            {!isFocusWorkoutMode && (() => {
              const routineTabKey =
                routineSubTab === 'plantillas'
                  ? 'plantillas'
                  : routineSubTab === 'rangos'
                  ? 'rangos'
                  : routineSubTab === 'progreso'
                  ? 'progreso'
                  : 'entrenar';
              return (
                <div className="bh-glass rounded-2xl p-1 grid grid-cols-4 gap-1">
                  {[
                    { id: 'entrenar', label: 'Entrenar' },
                    { id: 'plantillas', label: 'Plantillas' },
                    { id: 'rangos', label: 'Rangos' },
                    { id: 'progreso', label: 'Progreso' },
                  ].map((st) => {
                    const active = routineTabKey === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setRoutineSubTab(st.id)}
                        className={`rounded-xl py-2 px-1 text-xs transition-all duration-200 bh-press cursor-pointer truncate ${
                          active
                            ? 'bh-cta-skin text-white font-bold shadow-md'
                            : 'text-zinc-400 hover:text-white font-semibold'
                        }`}
                      >
                        {st.label}
                      </button>
                    );
                  })}
                </div>
              );
            })()}

            {/* Sub-tab 1: Entrenar (V3.0 Hevy / Apple Fitness Experience) */}
            {(routineSubTab !== 'plantillas' &&
              routineSubTab !== 'rangos' &&
              routineSubTab !== 'progreso') && (
              <div
                key="entrenar"
                className={`space-y-4 ${routineBottomPadClass} animate-[bhFadeUp_0.32s_cubic-bezier(0.16,1,0.3,1)]`}
              >
                {/* Tira limpia de 7 días Lun–Dom en grid-cols-7 */}
                {!isFocusWorkoutMode && (
                  <div className="grid grid-cols-7 gap-1.5 px-0.5">
                    {useCustomWeek
                      ? CUSTOM_WEEK_DAYS.map((wd) => {
                          const active =
                            !activeCustomTemplate &&
                            !activeDayPlan?.isTodayOverride &&
                            activeCustomWeekShortKey === wd.key;
                          const hasAssigned =
                            Boolean(customWeekSchedule?.[wd.key]) &&
                            customWeekSchedule[wd.key] !== 'rest';
                          return (
                            <button
                              key={wd.key}
                              type="button"
                              onClick={() => {
                                setActiveCustomTemplateId('');
                                applyTodayOverrideWorkout(null);
                                userPickedDayRef.current = true;
                                setSelectedDayKey(wd.key);
                              }}
                              className={`relative min-w-0 rounded-2xl py-2.5 px-1 text-center text-[11px] bh-press cursor-pointer whitespace-nowrap ${
                                active
                                  ? 'bh-glass-accent text-white font-black'
                                  : 'bg-white/[0.03] border border-white/[0.06] text-zinc-400 hover:text-white hover:bg-white/[0.07] font-semibold'
                              }`}
                            >
                              {wd.pill}
                              {hasAssigned && !active && (
                                <span
                                  aria-hidden="true"
                                  className="absolute bottom-1 left-1/2 -translate-x-1/2 h-1.5 w-1.5 rounded-full bg-[var(--bh-accent)] shadow-[0_0_8px_var(--bh-accent)]"
                                />
                              )}
                            </button>
                          );
                        })
                      : monthlyDays.map((d) => {
                          const active =
                            !activeCustomTemplate &&
                            !activeDayPlan?.isTodayOverride &&
                            d.dayKey === activeDayPlan?.dayKey;
                          const { shortLabel } = formatRoutineDayPillLabels(d);
                          const dayWeekKey = normalizeWeekDayKey(d.dayKey, d.dayLabel);
                          const matchedWd = CUSTOM_WEEK_DAYS.find((w) => w.key === dayWeekKey);
                          const displayPill =
                            /^(Lun|Mar|Mié|Jue|Vie|Sáb|Dom)$/i.test(shortLabel)
                              ? shortLabel
                              : matchedWd?.pill || shortLabel;
                          const hasDayWork = Array.isArray(d.exercises) && d.exercises.length > 0;
                          return (
                            <button
                              key={d.dayKey}
                              type="button"
                              onClick={() => {
                                setActiveCustomTemplateId('');
                                applyTodayOverrideWorkout(null);
                                userPickedDayRef.current = true;
                                setSelectedDayKey(d.dayKey);
                              }}
                              className={`relative min-w-0 rounded-2xl py-2.5 px-1 text-center text-[11px] bh-press cursor-pointer whitespace-nowrap ${
                                active
                                  ? 'bh-glass-accent text-white font-black'
                                  : 'bg-white/[0.03] border border-white/[0.06] text-zinc-400 hover:text-white hover:bg-white/[0.07] font-semibold'
                              }`}
                            >
                              {displayPill}
                              {hasDayWork && !active && (
                                <span
                                  aria-hidden="true"
                                  className="absolute bottom-1 left-1/2 -translate-x-1/2 h-1.5 w-1.5 rounded-full bg-[var(--bh-accent)] shadow-[0_0_8px_var(--bh-accent)]"
                                />
                              )}
                            </button>
                          );
                        })}
                  </div>
                )}

                {!isFocusWorkoutMode && activeCustomTemplate && (
                  <div className="rounded-2xl border border-sky-500/35 bg-sky-500/10 px-3.5 py-2 flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-sky-200 truncate">
                      Usando plantilla propia: <strong className="text-white">{activeCustomTemplate.name}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveCustomTemplateId('')}
                      className="shrink-0 text-[11px] font-bold text-sky-300 hover:text-white underline cursor-pointer"
                    >
                      Volver al plan
                    </button>
                  </div>
                )}

                {/* Pill compacto colapsable de Calentamiento inteligente (1 sola línea arriba del ejercicio 1) */}
                {workoutViewState === 'active' &&
                  activeDayPlan?.includeWarmupStretch !== false &&
                  (activeExerciseIdx === 0 || activeTimerState?.mode === 'warmup') && (() => {
                    const warmupRunning =
                      activeTimerState?.mode === 'warmup' && restTimerEndTs !== null;
                    const wDiffMs = warmupRunning ? restTimerEndTs - restNowTs : 0;
                    const wOvertime = warmupRunning && wDiffMs <= 0;
                    const wSecs = warmupRunning
                      ? wOvertime
                        ? Math.floor(Math.abs(wDiffMs) / 1000)
                        : Math.ceil(wDiffMs / 1000)
                      : 180;
                    const wMm = String(Math.floor(wSecs / 60)).padStart(1, '0');
                    const wSs = String(wSecs % 60).padStart(2, '0');
                    const smartWarmupData = buildSmartWarmupAndStretch(activeExercises);

                    return (
                      <div className="space-y-2">
                        <div className="bh-glass rounded-2xl px-4 py-2.5 flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setWarmupExpandedInFocus((prev) => !prev)}
                            className="min-w-0 flex items-center gap-2 text-xs font-bold text-zinc-200 hover:text-white cursor-pointer truncate"
                          >
                            <span>🔥 Calentamiento (3–5 min)</span>
                            <ChevronDown
                              className={`h-3.5 w-3.5 text-zinc-400 shrink-0 transition-transform ${
                                warmupExpandedInFocus ? 'rotate-180' : ''
                              }`}
                            />
                          </button>

                          {warmupRunning ? (
                            <button
                              type="button"
                              onClick={stopRestTimer}
                              className={`shrink-0 rounded-full border px-3 py-1 font-mono text-[11px] font-black bh-tabular bh-press cursor-pointer ${
                                wOvertime
                                  ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                                  : 'bh-cta-skin text-white border-white/25'
                              }`}
                            >
                              {wOvertime ? `✓ +${wMm}:${wSs} · Parar` : `⏱ ${wMm}:${wSs} · Parar`}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => startRestTimer(180, 'warmup', 'Calentamiento')}
                              className="shrink-0 rounded-full border border-white/15 bg-white/[0.06] hover:bg-white/[0.14] px-3 py-1 text-[11px] font-bold text-white bh-press cursor-pointer"
                            >
                              Iniciar 3:00
                            </button>
                          )}
                        </div>

                        {warmupExpandedInFocus && (
                          <div className="bh-glass rounded-2xl p-3.5 space-y-2.5 animate-bh-pop">
                            <div className="space-y-1.5">
                              {smartWarmupData.warmup.map((wStep, wIdx) => (
                                <div
                                  key={`wu-step-${wIdx}`}
                                  className="rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2 flex items-start gap-2.5"
                                >
                                  <span className="h-5 w-5 rounded-full bg-[rgba(var(--bh-accent-rgb),0.22)] text-[var(--bh-accent-bright)] font-mono text-[10px] font-black flex items-center justify-center shrink-0 mt-0.5 bh-tabular">
                                    {wIdx + 1}
                                  </span>
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-xs font-bold text-white">{wStep.title}</span>
                                      <span className="text-[10px] font-mono text-zinc-400 shrink-0 bh-tabular">
                                        {wStep.duration}
                                      </span>
                                    </div>
                                    <p className="text-[11px] text-zinc-400 leading-snug mt-0.5">
                                      {wStep.detail}
                                    </p>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                {athleticProfile.needsOnboarding && !onboardingDismissed && (
                  <div className="rounded-2xl border border-[#DC2626]/50 bg-[#141417] px-3.5 py-3 flex items-center justify-between gap-2.5">
                    <div className="min-w-0">
                      <div className="text-xs font-black text-white">
                        Personaliza tu rutina en 15 segundos
                      </div>
                      <p className="text-[11px] text-zinc-400">
                        Ajusta tu disciplina, nivel, edad y si tienes alguna molestia o lesión.
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setAthleticStep(1);
                          setAthleticWizardOpen(true);
                        }}
                        className="rounded-xl bg-[#DC2626] px-3 py-1.5 text-[11px] font-black text-white hover:bg-red-700 cursor-pointer"
                      >
                        Configurar
                      </button>
                      <button
                        type="button"
                        onClick={() => setOnboardingDismissed(true)}
                        className="h-7 w-7 rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white inline-flex items-center justify-center cursor-pointer"
                        aria-label="Ocultar aviso"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                {workoutProgressStatus?.daysWithoutProgress >= 1 && !dismissedProgressHint && (
                  <div
                    role="status"
                    className="rounded-2xl px-3.5 py-2.5 bg-amber-500/10 border border-amber-500/20 flex items-center justify-between gap-2 text-xs text-amber-200"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                      <span className="leading-snug">
                        Llevas {workoutProgressStatus.daysWithoutProgress}{' '}
                        {workoutProgressStatus.daysWithoutProgress === 1 ? 'día' : 'días'} sin marcar ejercicios. Márcalos al terminar para tu historial.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDismissedProgressHint(true)}
                      aria-label="Ocultar aviso de progreso"
                      className="shrink-0 h-6 w-6 rounded-full inline-flex items-center justify-center text-amber-300/70 hover:text-amber-100 hover:bg-amber-500/15 transition cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                {autoClosedIncompleteDate && (
                  <div
                    role="status"
                    className="rounded-2xl border border-zinc-700 bg-zinc-900/90 px-3.5 py-2.5 text-xs text-zinc-300 flex items-center gap-2"
                  >
                    <Clock className="h-4 w-4 shrink-0 text-zinc-400" />
                    <span>
                      Tu sesión abierta del <strong className="font-mono text-white">{autoClosedIncompleteDate}</strong> quedó marcada automáticamente como <strong className="text-amber-300">Incompleta</strong> (sin racha falsa). Ya puedes iniciar la rutina de hoy.
                    </span>
                  </div>
                )}

                {consecutiveWorkoutDays >= 6 && (
                  <div
                    role="status"
                    className="rounded-2xl border border-amber-500/60 bg-gradient-to-r from-amber-950/60 to-[#DC2626]/20 p-3.5 text-xs font-semibold text-amber-100 flex items-start gap-2.5"
                  >
                    <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
                    <div>
                      <div className="font-black text-amber-300 uppercase tracking-wide text-[11px]">
                        Alerta preventiva de recuperación ({consecutiveWorkoutDays} días seguidos)
                      </div>
                      <p className="mt-0.5 text-zinc-200 leading-relaxed">
                        Llevas {consecutiveWorkoutDays} días consecutivos completando entrenamientos. Considera tomar un día de descarga o recuperación activa para proteger articulaciones y sistema nervioso.
                      </p>
                    </div>
                  </div>
                )}

                {missedConfirmFeedback && (
                  <div
                    role="status"
                    className="rounded-2xl bg-[#101013] border border-white/[0.08] px-3.5 py-2.5 text-xs font-medium text-zinc-200"
                  >
                    {missedConfirmFeedback}
                  </div>
                )}

                {attendanceStats?.missedLastWorkout &&
                  missedWorkoutConfirmedDate !== todayISO && (
                  <div className="rounded-2xl bg-[#101013] border border-white/[0.08] p-3.5 space-y-3">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-sm font-semibold text-white truncate">
                        Faltaste el {attendanceStats.missedLastWorkout.dayLabel}
                      </span>
                      <span className="text-xs text-zinc-400 shrink-0">
                        Elige cómo entrenar hoy
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setMissedWorkoutChoice('recuperar')}
                        className={`rounded-full border py-2 px-3 text-xs text-center truncate transition cursor-pointer ${
                          missedWorkoutChoice === 'recuperar'
                            ? 'bg-white/12 border-white/30 text-white font-semibold'
                            : 'bg-white/[0.03] border-white/[0.07] text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        Recuperar {attendanceStats.missedLastWorkout.dayLabel}
                      </button>
                      <button
                        type="button"
                        onClick={() => setMissedWorkoutChoice('seguir')}
                        className={`rounded-full border py-2 px-3 text-xs text-center truncate transition cursor-pointer ${
                          missedWorkoutChoice === 'seguir'
                            ? 'bg-[var(--brand-primary,#DC2626)] border-[var(--brand-primary,#DC2626)] text-white font-semibold shadow-sm'
                            : 'bg-white/[0.03] border-white/[0.07] text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        Seguir hoy
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={handleConfirmMissedWorkoutChoice}
                      className="w-full rounded-full bg-white text-zinc-950 font-semibold py-2.5 text-xs active:scale-[0.98] transition-all cursor-pointer"
                    >
                      Confirmar
                    </button>
                  </div>
                )}

                <div className="space-y-4">
                  {personalMemberRoutines.length > 1 && !activeCustomTemplate && (
                    <div className="flex flex-wrap items-center justify-center gap-1.5 pb-1">
                      <span className="text-[11px] font-black uppercase tracking-wider text-amber-300 mr-1">
                        Mis Rutinas ({personalMemberRoutines.length}):
                      </span>
                      {personalMemberRoutines.map((rt, rIdx) => {
                        const isSel = String(effectiveMemberRoutine?.id || '') === String(rt.id);
                        return (
                          <button
                            key={rt.id || rIdx}
                            type="button"
                            onClick={() => {
                              setSelectedMemberRoutineId(rt.id);
                              setSwappedDayExercises({});
                            }}
                            className={`rounded-xl border px-2.5 py-1 text-xs font-extrabold transition cursor-pointer ${
                              isSel
                                ? 'border-[#DC2626] bg-[#DC2626] text-white'
                                : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:text-white'
                            }`}
                          >
                            #{rIdx + 1} · {rt.title || rt.methodology || 'Rutina'}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {swapFeedbackMsg && (
                    <div className="rounded-xl border border-[#DC2626]/50 bg-[#DC2626]/15 px-3 py-2 text-xs font-bold text-red-100 text-center">
                      {swapFeedbackMsg}
                    </div>
                  )}
                  {prCelebrationMsg && (
                    <div
                      role="status"
                      className="fixed top-16 inset-x-0 z-40 px-4 pointer-events-none animate-bh-pop"
                    >
                      <div className="max-w-md mx-auto bh-glass-gold rounded-2xl px-4 py-2.5 text-xs font-bold text-amber-200 shadow-lg flex items-center justify-center gap-2">
                        <Trophy className="h-4 w-4 text-amber-300 shrink-0" />
                        <span>{prCelebrationMsg}</span>
                      </div>
                    </div>
                  )}

                  {/* Vista Previa Futurista Centrada (antes de entrar al modo entrenamiento activo) */}
                  {workoutViewState !== 'active' ? (() => {
                    const dl = String(activeDayPlan?.dayLabel || '').trim();
                    const fl = String(activeDayPlan?.focusLabel || '').trim();
                    const heroTitle = fl
                      ? fl.toUpperCase()
                      : dl
                      ? dl.toUpperCase()
                      : 'ENTRENAMIENTO DE HOY';
                    const planTitleDisplay = activeCustomTemplate
                      ? activeCustomTemplate.name
                      : activeDayPlan?.isTodayOverride
                      ? activeDayPlan?.overrideLabel || activeDayPlan?.templateName || 'Entreno alterno'
                      : activeDayPlan?.fromCustomWeek
                      ? activeDayPlan?.templateName || 'Mi Semana'
                      : personalCoachRoutine
                      ? personalCoachRoutine.title || `Rutina Coach ${coachNombre}`
                      : activeDayPlan?.fromMemberRoutines &&
                        !(hasLiveAutoRpc || activeDayPlan?.fromLiveRpc) &&
                        generalFallbackTemplate?.title
                      ? generalFallbackTemplate.title
                      : 'Plan Inteligente';
                    const completedMapCount = Object.values(
                      member?.routine?.completedDays || {}
                    ).filter(
                      (d) => d && (d.status === 'completed' || d.status === 'external')
                    ).length;
                    const completedWorkoutsCount = Math.max(
                      completedMapCount,
                      Array.isArray(memberRecentWorkoutSessions)
                        ? memberRecentWorkoutSessions.length
                        : 0,
                      Number(attendanceStats?.diasEntrenadosMes || 0)
                    );
                    const totalSetsSum = activeExercises.reduce(
                      (sum, ex) => sum + Math.max(1, Number(ex?.series ?? ex?.sets ?? 4) || 4),
                      0
                    );
                    const estMins =
                      activeExercises.length > 0
                        ? Math.max(20, Math.round(totalSetsSum * 2.5))
                        : 0;
                    const distribution = computeMuscleDistributionPct(
                      activeExercises,
                      activeDayPlan?.focusLabel || ''
                    );
                    const injuryLabel =
                      athleticProfile.injuryZone && athleticProfile.injuryZone !== 'none'
                        ? getInjuryZoneLabel(athleticProfile.injuryZone)
                        : '';
                    const targetKey = activeCustomTemplate
                      ? `tpl:${activeCustomTemplate.id}`
                      : `day:${activeDayPlan?.dayKey || 'hoy'}`;
                    const currentStartTarget = {
                      source: activeCustomTemplate ? 'template' : 'day',
                      key: targetKey,
                      templateId: activeCustomTemplate?.id || '',
                      dayKey: activeDayPlan?.dayKey || '',
                      title: fl || dl || 'Entrenamiento de hoy',
                      exercises: activeExercises,
                    };
                    const isSameActiveSession =
                      Boolean(activeWorkoutContext) &&
                      activeWorkoutContext.key === currentStartTarget.key;

                    const viewerMemberId = String(member?.id || sessionMemberId || '');
                    const hasPostedToday = (workoutWallSessions || []).some(
                      (s) =>
                        viewerMemberId &&
                        String(s?.member_id || '') === viewerMemberId &&
                        getMexicoDateString(s?.completed_at) === todayISO &&
                        Boolean(String(s?.photo_url || '').trim())
                    );
                    const hasCheckinToday =
                      memberLogsToday.length > 0 ||
                      Boolean(member?.enPiso) ||
                      Boolean(remoteAttendance?.checkedInDates?.includes(todayISO));
                    const hasExternalWorkoutToday =
                      member?.routine?.completedDays?.[todayISO]?.status === 'external';
                    const hasLegacyWorkoutToday =
                      Boolean(localRoutineCompletedToday) ||
                      Boolean(
                        member?.lastWorkoutCompletedAt &&
                          getMexicoDateString(member.lastWorkoutCompletedAt) === todayISO
                      );
                    const isPreviewRoutineDone =
                      !isDayExplicitlyReopened &&
                      (Boolean(isTodayRoutineCompleted) ||
                        hasExternalWorkoutToday ||
                        isRoutineDayCompletedForToday({
                          activeDayKey,
                          todayKey,
                          completedDayKeysToday,
                          legacyCompletedToday: hasLegacyWorkoutToday,
                        }));
                    const barGradients = [
                      'bg-gradient-to-r from-[#DC2626] to-[#EF4444]',
                      'bg-gradient-to-r from-orange-500 to-amber-400',
                      'bg-gradient-to-r from-rose-500 to-orange-400',
                      'bg-gradient-to-r from-amber-400 to-yellow-300',
                    ];
                    const visiblePreviewExercises = activeExercises;

                    return (
                      <div className="space-y-4">
                        {/* Tarjeta Hero del día V3.5 (.bh-glass rounded-[28px] p-5 space-y-4) */}
                        <section className="relative overflow-hidden bh-glass rounded-[28px] p-5 text-center space-y-4">
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute -top-16 left-1/2 -translate-x-1/2 h-36 w-60 rounded-full bg-[rgba(var(--bh-accent-rgb),0.2)] blur-3xl bh-pulse-glow"
                          />

                          <div className="relative space-y-2">
                            <div className="flex flex-col items-center gap-1">
                              <span className="bh-kicker text-zinc-400">
                                {planTitleDisplay}
                              </span>
                              {activeDayPlan?.isTodayOverride ? (
                                <button
                                  type="button"
                                  onClick={() => applyTodayOverrideWorkout(null)}
                                  className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/45 bg-amber-500/15 px-3 py-0.5 text-[10px] font-black uppercase tracking-[0.14em] text-amber-200 hover:bg-amber-500/25 bh-press cursor-pointer"
                                >
                                  <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                                  <span>Cambiado por hoy · Restaurar</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActiveCustomTemplateId('');
                                    persistRoutinePreferences({ nextUseCustomWeek: !useCustomWeek });
                                  }}
                                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-0.5 text-[10px] font-bold uppercase tracking-[0.14em] bh-press cursor-pointer ${
                                    useCustomWeek
                                      ? 'border-sky-400/35 bg-sky-500/10 text-sky-200 hover:bg-sky-500/20'
                                      : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08] hover:text-white'
                                  }`}
                                >
                                  <span
                                    aria-hidden="true"
                                    className={`h-1.5 w-1.5 rounded-full ${
                                      useCustomWeek ? 'bg-sky-400' : 'bg-[var(--bh-accent)]'
                                    }`}
                                  />
                                  <span>
                                    {useCustomWeek
                                      ? 'MI SEMANA · Cambiar a Plan del Coach'
                                      : 'PLAN DEL COACH · Usar Mi Semana'}
                                  </span>
                                </button>
                              )}
                            </div>

                            <h2 className="text-xl font-black tracking-tight text-white leading-tight">
                              {heroTitle}
                            </h2>

                            <div className="flex flex-wrap items-center justify-center gap-1.5 text-xs font-semibold text-zinc-300">
                              {activeExercises.length > 0 ? (
                                <span className="bh-tabular text-zinc-300">
                                  {activeExercises.length}{' '}
                                  {activeExercises.length === 1 ? 'ejercicio' : 'ejercicios'} · ~{estMins} min · {totalSetsSum} series
                                </span>
                              ) : (
                                <div className="flex flex-col items-center gap-2">
                                  <span className="text-xs text-zinc-400">
                                    Día de descanso o movilidad ligera
                                  </span>
                                  {useCustomWeek && (
                                    <button
                                      type="button"
                                      onClick={() => setRoutineSubTab('plantillas')}
                                      className="rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-[11px] font-bold text-zinc-200 hover:bg-white/[0.1] hover:text-white bh-press cursor-pointer"
                                    >
                                      Asignar plantilla en Plantillas →
                                    </button>
                                  )}
                                </div>
                              )}
                              {activeDayPlan?.medicalAlert && injuryLabel && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-200">
                                  ⚠ {injuryLabel}
                                </span>
                              )}
                              {isPreviewRoutineDone && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-200">
                                  <Check className="h-3 w-3" /> Finalizada hoy
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Barra integrada continua de distribución muscular */}
                          {distribution.length > 0 && (
                            <div className="relative space-y-2 pt-0.5">
                              <div className="h-2 w-full rounded-full overflow-hidden flex bg-white/[0.06] p-[1px] gap-[2px]">
                                {distribution.map((item, dIdx) => (
                                  <div
                                    key={`bar-${item.muscle}`}
                                    style={{ width: `${item.pct}%` }}
                                    className={`h-full rounded-full ${
                                      barGradients[dIdx % barGradients.length]
                                    }`}
                                  />
                                ))}
                              </div>
                              <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-[11px] font-semibold text-zinc-300">
                                {distribution.map((item, dIdx) => (
                                  <span
                                    key={`lbl-${item.muscle}`}
                                    className="inline-flex items-center gap-1"
                                  >
                                    <span
                                      className={`h-1.5 w-1.5 rounded-full ${
                                        dIdx === 0
                                          ? 'bg-[var(--bh-accent-bright)]'
                                          : dIdx === 1
                                          ? 'bg-orange-400'
                                          : dIdx === 2
                                          ? 'bg-rose-400'
                                          : 'bg-amber-300'
                                      }`}
                                    />
                                    <span>
                                      {item.muscle}{' '}
                                      <strong className="font-mono text-white bh-tabular">{item.pct}%</strong>
                                    </span>
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}

                          <div className="relative space-y-2">
                            {activeExercises.length > 0 && (
                              <button
                                type="button"
                                onClick={() => handleRequestStartWorkout(currentStartTarget)}
                                className="bh-cta-skin bh-press relative w-full rounded-2xl py-3.5 px-5 text-sm font-black tracking-wide text-white overflow-hidden inline-flex items-center justify-center gap-2 cursor-pointer"
                              >
                                <span
                                  aria-hidden="true"
                                  className="pointer-events-none absolute inset-y-0 left-0 w-24 bg-gradient-to-r from-transparent via-white/25 to-transparent bh-sheen"
                                />
                                <Play className="relative h-4 w-4 fill-white shrink-0" />
                                <span className="relative uppercase">
                                  {isSameActiveSession
                                    ? 'REANUDAR ENTRENO'
                                    : 'INICIAR ENTRENO'}
                                </span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => setTodaySwapModalOpen(true)}
                              className="w-full rounded-2xl border border-white/12 bg-white/[0.04] hover:bg-white/[0.08] py-2.5 px-4 text-[11px] font-bold text-zinc-200 hover:text-white bh-press inline-flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <span>⇄ Cambiar entreno de hoy</span>
                            </button>
                          </div>
                        </section>

                        {/* Botón Verde Futurista "Ya entrené con mi propia rutina" o Micro-barra de estado 1 línea */}
                        <div className="space-y-2">
                          <input
                            id="bh-preview-wall-photo-input"
                            type="file"
                            accept="image/*"
                            capture="environment"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              if (file) handleDirectWorkoutPhotoSelect(file);
                            }}
                          />
                          {isPreviewRoutineDone ? (
                            <div className="bg-emerald-500/10 border border-emerald-500/25 rounded-xl px-3.5 py-2 flex items-center justify-between gap-2 text-xs">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="font-bold text-emerald-300 truncate">
                                  ✓ Entreno de hoy listo
                                </span>
                                {hasPostedToday ? (
                                  <span className="shrink-0 text-[11px] font-semibold text-emerald-200/80">
                                    · 📸 Muro
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={isCompletingRoutine || isUploadingWorkoutPhoto}
                                    onClick={() =>
                                      document.getElementById('bh-preview-wall-photo-input')?.click()
                                    }
                                    className="shrink-0 rounded-lg border border-emerald-400/35 bg-emerald-500/15 hover:bg-emerald-500/25 px-2 py-0.5 text-[11px] font-bold text-emerald-200 transition cursor-pointer disabled:opacity-50"
                                  >
                                    {isUploadingWorkoutPhoto ? 'Subiendo...' : '+ Subir foto'}
                                  </button>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => handleReopenDailySession(activeDayKey)}
                                className="shrink-0 text-[11px] font-semibold text-zinc-400 hover:text-white underline underline-offset-2 transition cursor-pointer"
                              >
                                Reabrir
                              </button>
                            </div>
                          ) : (
                            <>
                              <button
                                type="button"
                                disabled={isCompletingRoutine || isUploadingWorkoutPhoto}
                                aria-pressed={ownRoutineMode}
                                onClick={() => {
                                  if (!hasCheckinToday) {
                                    setOwnRoutineMode(false);
                                    setExternalWorkoutMsg(
                                      'Registra tu huella en recepción para poder contar tu racha de hoy.'
                                    );
                                    return;
                                  }
                                  setExternalWorkoutMsg('');
                                  setOwnRoutineMode((prev) => !prev);
                                }}
                                className={`w-full rounded-2xl py-2.5 px-4 text-xs font-bold disabled:opacity-50 transition cursor-pointer inline-flex items-center justify-center gap-1.5 active:scale-[0.99] ${
                                  ownRoutineMode
                                    ? 'bg-emerald-500/25 border border-emerald-400/60 text-emerald-200 shadow-[0_0_20px_rgba(16,185,129,0.2)]'
                                    : 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25'
                                }`}
                              >
                                <span>
                                  {ownRoutineMode
                                    ? '✓ Modo rutina propia activo (toca para desactivar)'
                                    : '✓ Ya entrené con mi propia rutina'}
                                </span>
                              </button>

                              {externalWorkoutMsg && (
                                <p className="text-center text-[11px] font-semibold text-amber-200">
                                  {externalWorkoutMsg}
                                </p>
                              )}

                              {ownRoutineMode && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-0.5">
                                  <button
                                    type="button"
                                    disabled={isCompletingRoutine}
                                    onClick={() => handleFinishDailyRoutine(activeDayPlan)}
                                    className="w-full rounded-2xl py-3 px-4 text-xs sm:text-sm font-black bg-white text-zinc-950 hover:bg-zinc-200 cursor-pointer shadow-lg transition inline-flex items-center justify-center gap-2"
                                  >
                                    <Check className="h-4 w-4 shrink-0" />
                                    <span>
                                      {isCompletingRoutine ? 'Guardando rutina...' : 'Finalizar rutina'}
                                    </span>
                                  </button>

                                  {hasPostedToday ? (
                                    <div className="w-full rounded-2xl border border-[#DC2626]/45 bg-[#DC2626]/15 py-2.5 px-4 text-center text-xs sm:text-sm font-semibold text-red-100 inline-flex items-center justify-center gap-2">
                                      <Camera className="h-4 w-4 shrink-0" />
                                      <span>¡Foto publicada en el Muro!</span>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={isCompletingRoutine || isUploadingWorkoutPhoto}
                                      onClick={() =>
                                        document.getElementById('bh-preview-wall-photo-input')?.click()
                                      }
                                      className="w-full rounded-2xl border border-white/15 bg-white/[0.04] text-zinc-100 hover:bg-white/[0.08] py-3 px-4 text-xs sm:text-sm font-semibold transition inline-flex items-center justify-center gap-2 cursor-pointer"
                                    >
                                      <Camera className="h-4 w-4 shrink-0" />
                                      <span>
                                        {isUploadingWorkoutPhoto
                                          ? 'Subiendo foto...'
                                          : 'Subir foto al Muro (Opcional)'}
                                      </span>
                                    </button>
                                  )}
                                </div>
                              )}
                            </>
                          )}
                        </div>

                        {/* Barra de 3 acciones de cristal debajo de la Hero Card */}
                        <div className="space-y-2">
                          <div className="grid grid-cols-3 gap-2 rounded-2xl bg-white/[0.03] p-1.5 border border-white/10">
                            <button
                              type="button"
                              onClick={() => setCoachTipsModalOpen(true)}
                              className="h-10 rounded-xl inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-zinc-200 hover:bg-white/[0.06] hover:text-white transition cursor-pointer"
                            >
                              <Sparkles className="h-3.5 w-3.5 text-[#DC2626] shrink-0" />
                              <span>Tips</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setOsvaldoCoachModalOpen(true);
                              }}
                              className="h-10 rounded-xl inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-zinc-200 hover:bg-white/[0.06] hover:text-white transition cursor-pointer"
                            >
                              <UserCheck className="h-3.5 w-3.5 text-[#DC2626] shrink-0" />
                              <span>Coach</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (coachRequestCooldown.isLocked) {
                                  setPlanCooldownNotice(
                                    `Coach solicitado · Nuevo cambio disponible en ${
                                      coachRequestCooldown.daysRemaining
                                    } ${
                                      coachRequestCooldown.daysRemaining === 1 ? 'día' : 'días'
                                    }`
                                  );
                                  setTimeout(() => setPlanCooldownNotice(''), 4000);
                                  return;
                                }
                                setPlanCooldownNotice('');
                                setIsCoachRequestExpanded(true);
                              }}
                              className="h-10 rounded-xl inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-zinc-200 hover:bg-white/[0.06] hover:text-white transition cursor-pointer"
                            >
                              {coachRequestCooldown.isLocked ? (
                                <Lock className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                              ) : (
                                <RefreshCw className="h-3.5 w-3.5 text-[#DC2626] shrink-0" />
                              )}
                              <span>Plan</span>
                            </button>
                          </div>

                          {planCooldownNotice && (
                            <div
                              role="status"
                              className="rounded-xl border border-amber-500/35 bg-amber-950/50 px-3 py-2 text-center text-[11px] font-semibold text-amber-200 animate-bh-pop"
                            >
                              {planCooldownNotice}
                            </div>
                          )}
                        </div>

                        {activeExercises.length === 0 ? (
                          <div className="rounded-2xl border border-white/[0.07] bg-[#141416] p-5 space-y-2.5 text-center">
                            <div className="text-sm font-black text-white">
                              Día de descanso activo
                            </div>
                            <p className="text-xs text-zinc-400">
                              Hoy toca recuperación muscular, hidratación y movilidad ligera.
                            </p>
                            {monthlyDays[0]?.dayKey &&
                              monthlyDays[0]?.dayKey !== activeDayPlan?.dayKey && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActiveCustomTemplateId('');
                                    applyTodayOverrideWorkout(null);
                                    setSelectedDayKey(monthlyDays[0].dayKey);
                                  }}
                                  className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.05] px-4 py-2 text-xs font-bold text-white hover:bg-white/[0.1] cursor-pointer"
                                >
                                  <span>Ver rutina del {monthlyDays[0].dayLabel || 'Lunes'}</span>
                                  <ArrowRight className="h-3.5 w-3.5" />
                                </button>
                              )}
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {/* Lista completa en tarjetas compactas .bh-glass rounded-2xl */}
                            <div className="space-y-2">
                              {(() => {
                                const previewSupersetMeta = resolveSupersetSequenceMeta(visiblePreviewExercises);
                                return visiblePreviewExercises.map((ex, idx) => {
                                const exName =
                                  resolveExerciseDisplayName(ex) || `Ejercicio ${idx + 1}`;
                                const sets = Math.max(1, Number(ex?.series ?? ex?.sets ?? 4) || 4);
                                const reps = String(ex?.reps || '10–12 reps');
                                const done =
                                  getExerciseStatus(ex, activeDayPlan?.dayKey, idx) === 'hecho';
                                const numBadge = String(idx + 1).padStart(2, '0');
                                const ssInfo = previewSupersetMeta[idx] || null;
                                return (
                                  <div
                                    key={ex?.uid || `prev-ex-${idx}`}
                                    className={`bh-glass rounded-2xl px-4 py-3 flex items-center justify-between gap-2.5 ${
                                      ssInfo ? 'border-l-4 border-l-[var(--bh-accent)]' : ''
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => {
                                        handleRequestStartWorkout(currentStartTarget);
                                        setActiveExerciseIdx(idx);
                                      }}
                                      className="min-w-0 flex-1 flex items-center gap-3 text-left bh-press cursor-pointer"
                                    >
                                      <span
                                        className={`bh-tabular text-xs font-bold shrink-0 w-6 text-center ${
                                          done ? 'text-emerald-400' : 'text-zinc-500'
                                        }`}
                                      >
                                        {done ? '✓' : numBadge}
                                      </span>
                                      <div className="min-w-0 flex-1">
                                        {ssInfo && (
                                          <div className="mb-0.5 inline-flex items-center gap-1 rounded-full bg-[rgba(var(--bh-accent-rgb),0.18)] border border-[rgba(var(--bh-accent-rgb),0.4)] px-2 py-[1px] text-[9px] font-black uppercase tracking-wider text-white">
                                            <span>
                                              {ssInfo.label} {ssInfo.group}
                                            </span>
                                          </div>
                                        )}
                                        <div className="text-xs sm:text-sm font-bold text-white truncate">
                                          {exName}
                                        </div>
                                        <div className="text-[11px] font-mono text-zinc-400 truncate bh-tabular">
                                          {reps}
                                        </div>
                                      </div>
                                    </button>
                                    <div className="flex items-center gap-2 shrink-0">
                                      <span className="rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-0.5 text-[11px] font-semibold text-zinc-200 bh-tabular">
                                        {sets} series
                                      </span>
                                      {!activeCustomTemplate && !activeDayPlan?.isCustomTemplate && (
                                        <button
                                          type="button"
                                          aria-label={`Reemplazar ${exName}`}
                                          onClick={() => handleSwapExercise(ex, idx)}
                                          className="h-8 w-8 rounded-full border border-white/10 bg-white/[0.05] text-zinc-300 hover:text-white hover:border-white/30 flex items-center justify-center shrink-0 bh-press cursor-pointer"
                                        >
                                          <ArrowLeftRight className="h-3.5 w-3.5" />
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                );
                              });
                              })()}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })() : (
                  <>
                  {/* Progreso de la sesión */}
                  {activeExercises.length > 0 && (
                    <div className="space-y-2">
                      <div
                        role="progressbar"
                        aria-label="Progreso de la sesión"
                        aria-valuenow={doneCount}
                        aria-valuemin={0}
                        aria-valuemax={activeExercises.length}
                        className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden"
                      >
                        <div
                          className="h-full rounded-full bg-[var(--bh-accent)] transition-all duration-300"
                          style={{
                            width: `${Math.min(
                              100,
                              Math.round((doneCount / Math.max(1, activeExercises.length)) * 100)
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {activeDayPlan ? (
                    <div
                      key={activeDayPlan?.dayKey || selectedDayKey}
                      className="space-y-3 animate-bh-tab"
                    >
                      {activeDayPlan.cardioPostNote && (
                        <div className="rounded-2xl border border-white/[0.07] bg-[#141416] px-3.5 py-2.5 text-[11px] font-semibold text-zinc-300 text-center whitespace-normal">
                          🔥 <strong className="text-white">Post-entreno:</strong> {activeDayPlan.cardioPostNote}
                        </div>
                      )}

                      {!isViewingToday && (
                        <div
                          role="status"
                          className="rounded-2xl border border-amber-500/40 bg-amber-950/35 px-3.5 py-2.5 text-xs font-semibold text-amber-200 flex items-center justify-center gap-2"
                        >
                          <Clock className="h-4 w-4 shrink-0 text-amber-400" />
                          <span>
                            Solo lectura · Podrás registrar estos ejercicios el {activeDayPlan.dayLabel}
                          </span>
                        </div>
                      )}

                      {activeExercises.length === 0 ? (
                        <div className="rounded-2xl border border-white/[0.07] bg-[#141416] p-5 space-y-2.5 text-center">
                          <div className="text-sm font-black text-white">
                            Día de descanso activo
                          </div>
                          <p className="text-xs text-zinc-400">
                            Hoy toca recuperación muscular, hidratación y movilidad ligera.
                          </p>
                          {(monthlyDays[0]?.dayKey && monthlyDays[0]?.dayKey !== activeDayPlan?.dayKey) && (
                            <button
                              type="button"
                              onClick={() => setSelectedDayKey(monthlyDays[0].dayKey)}
                              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.05] px-4 py-2 text-xs font-bold text-white hover:bg-white/[0.1] cursor-pointer"
                            >
                              <span>Ver rutina del {monthlyDays[0].dayLabel || 'Lunes'}</span>
                              <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      ) : (() => {
                        const safeIdx = Math.max(0, Math.min(activeExerciseIdx, activeExercises.length - 1));
                        const focusSupersetMeta = resolveSupersetSequenceMeta(activeExercises);
                        const activeSupersetInfo = focusSupersetMeta[safeIdx] || null;
                        const ex = activeExercises[safeIdx];
                        const hasExplicitName = Boolean(
                          ex?.ejercicio || ex?.exercise_name || ex?.name || ex?.machine?.nombre
                        );
                        const exName = hasExplicitName
                          ? resolveExerciseDisplayName(ex)
                          : `Ejercicio ${safeIdx + 1}`;
                        const key = ex?.uid || `${activeDayPlan.dayKey}-${safeIdx}`;
                        const status = getExerciseStatus(ex, activeDayPlan.dayKey, safeIdx);
                        const canonicalMuscle = normalizeCanonicalMuscleGroup(
                          ex?.muscle_group || ex?.grupoMuscular || ex?.machine?.zonaMuscular || activeDayPlan.focusLabel,
                          exName
                        );
                        const shortEquipment = normalizeExerciseEquipmentLabel(
                          ex?.equipment_type || ex?.machine?.zona || ex?.patronMovimiento,
                          exName
                        );
                        const machineDetailLabel = String(
                          ex?.machine_name || ex?.machineName || ex?.machine?.equipoDetalle || ''
                        ).trim();
                        const showMachineDetail =
                          Boolean(machineDetailLabel) &&
                          machineDetailLabel.toLowerCase() !== exName.toLowerCase() &&
                          machineDetailLabel.toLowerCase() !== shortEquipment.toLowerCase();
                        const isDone = status === 'hecho';
                        const isSkipped = status === 'saltado';
                        const isMaintenanceMachine = Boolean(
                          ex?.enMantenimiento ||
                            ex?.machine?.is_active === false ||
                            (ex?.machine?.estado && ex.machine.estado !== 'activa')
                        );
                        const supersetLoadParts = splitExerciseSupersetParts(
                          exName,
                          ex?.reps || '8–12 reps'
                        );
                        const isMultiPartSuperset = supersetLoadParts.length > 1;
                        const safePartIdx = isMultiPartSuperset
                          ? Math.max(0, Math.min(activeSupersetPartIdx, supersetLoadParts.length - 1))
                          : 0;
                        const activePart = isMultiPartSuperset ? supersetLoadParts[safePartIdx] : null;
                        const activeTargetName = activePart ? activePart.name : exName;
                        const activeTargetRepsText = activePart?.reps || ex?.reps || '8–12 reps';
                        const isTargetBodyweight = isBodyweightExercise(ex, activeTargetName);
                        const matchedRemoteEx =
                          (ex?.id && remoteExerciseByKey.byId.get(String(ex.id))) ||
                          remoteExerciseByKey.byName.get(normalizeText(activeTargetName)) ||
                          remoteExerciseByKey.byName.get(normalizeText(exName)) ||
                          null;
                        const stageAnimationUrl =
                          (!isMultiPartSuperset && ex?.animation_url) ||
                          matchedRemoteEx?.animation_url ||
                          resolveExerciseAnimationUrl(ex, remoteExercises, activeTargetName) ||
                          ex?.animation_url ||
                          '';
                        const loadSummaryEntry =
                          exerciseLoadSummary?.[normalizeExerciseLogKey(activeTargetName)] || null;
                        const rankInfo = computeExerciseRank(loadSummaryEntry);
                        const totalSetsCount = Math.min(
                          10,
                          Math.max(1, Number(ex?.series ?? ex?.sets ?? 4) || 4)
                        );
                        const rawNote = String(ex?.notas || '').trim();
                        const showCoachNote =
                          Boolean(rawNote) &&
                          !/^flujo [óo]ptimo|^complemento de volumen|^ejercicio base/i.test(rawNote);
                        const restSeconds = Number(ex?.descansoSeg ?? ex?.rest_seconds);
                        const recommendedRestSecs =
                          Number.isFinite(restSeconds) && restSeconds > 0
                            ? restSeconds
                            : String(canonicalMuscle).toLowerCase() === 'cardio'
                            ? 45
                            : restDurationSecs || 90;
                        const restLabel =
                          recommendedRestSecs >= 60 && recommendedRestSecs % 60 === 0
                            ? `${recommendedRestSecs / 60}:${String(recommendedRestSecs % 60).padStart(2, '0')}`
                            : `${Math.floor(recommendedRestSecs / 60)}:${String(recommendedRestSecs % 60).padStart(2, '0')}`;
                        const exerciseButtonsDisabled = !isViewingToday || isTodayRoutineCompleted;
                        const shortInjuryWarning = (() => {
                          const rawWarn = String(ex?.injuryWarning || '').trim();
                          if (!rawWarn) return '';
                          const m = rawWarn.match(/Precauci[oó]n\s+por\s+lesi[oó]n\s+en\s+([^·]+)/i);
                          if (m?.[1]) return `⚠ Precaución · ${m[1].trim()}`;
                          return rawWarn.replace(/^[🔴🟠🟡⚠\s]+/, '⚠ ');
                        })();

                        const rowStorageKey = isMultiPartSuperset
                          ? `${activeDayPlan.dayKey}::${key}__p${safePartIdx}`
                          : `${activeDayPlan.dayKey}::${key}`;
                        const defaultKgStr =
                          Number(loadSummaryEntry?.last_weight_kg) > 0
                            ? String(loadSummaryEntry.last_weight_kg)
                            : isTargetBodyweight
                            ? '0'
                            : '';
                        const defaultRepsStr =
                          Number(loadSummaryEntry?.last_reps) > 0
                            ? String(loadSummaryEntry.last_reps)
                            : parseDefaultRepsTarget(activeTargetRepsText);
                        const buildInitialRows = () =>
                          Array.from({ length: totalSetsCount }, (_, rIdx) => ({
                            id: `${rowStorageKey}-s-${rIdx + 1}`,
                            kg: defaultKgStr,
                            reps: defaultRepsStr,
                            isDropSet: false,
                            completed: isDone,
                          }));
                        const activeRows = Array.isArray(workoutRowsByEx[rowStorageKey])
                          ? workoutRowsByEx[rowStorageKey]
                          : buildInitialRows();

                        const prevWeightRaw = loadSummaryEntry?.last_weight_kg;
                        const prevRepsRaw = loadSummaryEntry?.last_reps;
                        const hasPrevLoad = Boolean(
                          loadSummaryEntry &&
                            (Number(prevWeightRaw) > 0 || Number(prevRepsRaw) > 0)
                        );
                        const prevLabel = hasPrevLoad
                          ? `${Number(prevWeightRaw) === 0 ? 'PC' : prevWeightRaw}×${
                              prevRepsRaw || '—'
                            }`
                          : '—';

                        const parsedExVs = parseExerciseBiserieParts(exName, ex?.reps || '8–12 reps');
                        const supersetFrameColors = [
                          'border-emerald-500/45 bg-emerald-500/10',
                          'border-[#DC2626]/45 bg-[#DC2626]/10',
                          'border-sky-500/45 bg-sky-500/10',
                        ];

                        return (
                          <div className="space-y-3.5">
                            {/* B. Selector superior de ejercicios en pills numerados compactos */}
                            <div className="space-y-2">
                              <div className="flex items-center justify-between px-1">
                                <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-400 bh-tabular">
                                  Ejercicio {safeIdx + 1} de {activeExercises.length}
                                </span>
                              </div>

                              {showAllExercisesList ? (
                                <div className="bh-glass rounded-2xl divide-y divide-white/[0.06] overflow-hidden animate-bh-pop">
                                  {activeExercises.map((itemEx, lIdx) => {
                                    const lName = resolveExerciseDisplayName(itemEx) || `Ejercicio ${lIdx + 1}`;
                                    const lDone = getExerciseStatus(itemEx, activeDayPlan.dayKey, lIdx) === 'hecho';
                                    const isSel = lIdx === safeIdx;
                                    const lParts = splitExerciseSupersetParts(lName, itemEx?.reps || '12');
                                    return (
                                      <button
                                        key={itemEx?.uid || `list-${lIdx}`}
                                        type="button"
                                        onClick={() => {
                                          setActiveExerciseIdx(lIdx);
                                          setActiveSupersetPartIdx(0);
                                          setShowAllExercisesList(false);
                                        }}
                                        className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left bh-press cursor-pointer ${
                                          isSel ? 'bg-white/[0.08]' : 'hover:bg-white/[0.04]'
                                        }`}
                                      >
                                        <div className="min-w-0 flex items-center gap-2.5">
                                          <span
                                            className={`h-6 w-6 rounded-full text-[11px] font-mono font-black flex items-center justify-center shrink-0 bh-tabular ${
                                              lDone
                                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/50'
                                                : isSel
                                                ? 'bg-white text-black'
                                                : 'bg-white/[0.06] text-zinc-300'
                                            }`}
                                          >
                                            {lDone ? <Check className="h-3.5 w-3.5" /> : lIdx + 1}
                                          </span>
                                          <div className="min-w-0">
                                            <div className="text-xs font-bold text-white truncate">
                                              {lName}
                                            </div>
                                            <div className="text-[10px] text-zinc-400 bh-tabular">
                                              {lParts.length > 1 ? 'Biserie VS · ' : ''}
                                              {itemEx?.series ?? 4} series × {itemEx?.reps || '12'}
                                            </div>
                                          </div>
                                        </div>
                                        <ChevronRight className="h-4 w-4 text-zinc-500 shrink-0" />
                                      </button>
                                    );
                                  })}
                                </div>
                              ) : (
                                <div
                                  style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
                                  className="flex items-center gap-1.5 overflow-x-auto pb-1 px-0.5 [&::-webkit-scrollbar]:hidden"
                                >
                                  {activeExercises.map((itemEx, cIdx) => {
                                    const cName = resolveExerciseDisplayName(itemEx) || `Ejercicio ${cIdx + 1}`;
                                    const cDone = getExerciseStatus(itemEx, activeDayPlan.dayKey, cIdx) === 'hecho';
                                    const cSelected = cIdx === safeIdx;
                                    const cParts = splitExerciseSupersetParts(cName, itemEx?.reps || '12');
                                    const isCBi = cParts.length > 1;
                                    if (isCBi) {
                                      const frameCls = supersetFrameColors[cIdx % supersetFrameColors.length];
                                      return (
                                        <div
                                          key={itemEx?.uid || `car-bi-${cIdx}`}
                                          className={`shrink-0 inline-flex items-center gap-1 rounded-2xl border p-1 transition ${frameCls} ${
                                            cSelected ? 'ring-2 ring-white/80' : 'opacity-85 hover:opacity-100'
                                          }`}
                                        >
                                          {cParts.map((_, pIdx) => (
                                            <button
                                              key={`${cIdx}-p-${pIdx}`}
                                              type="button"
                                              onClick={() => {
                                                setActiveExerciseIdx(cIdx);
                                                setActiveSupersetPartIdx(pIdx);
                                              }}
                                              aria-label={`${cName} parte ${pIdx + 1}`}
                                              className={`relative h-9 px-2.5 rounded-xl flex items-center justify-center gap-1 border bh-press cursor-pointer ${
                                                cSelected && activeSupersetPartIdx === pIdx
                                                  ? 'bg-white text-black border-white font-black'
                                                  : 'bg-white/[0.05] text-zinc-200 border-white/12'
                                              }`}
                                            >
                                              <span className="text-[11px] font-mono font-black leading-none bh-tabular">
                                                A{pIdx + 1}
                                              </span>
                                              {cDone && (
                                                <Check className="h-3 w-3 text-emerald-400 stroke-[3]" />
                                              )}
                                            </button>
                                          ))}
                                        </div>
                                      );
                                    }
                                    return (
                                      <button
                                        key={itemEx?.uid || `car-${cIdx}`}
                                        type="button"
                                        onClick={() => {
                                          setActiveExerciseIdx(cIdx);
                                          setActiveSupersetPartIdx(0);
                                        }}
                                        aria-label={cName}
                                        className={`relative shrink-0 h-10 min-w-[42px] px-2.5 rounded-2xl border flex items-center justify-center gap-1 bh-press cursor-pointer ${
                                          cSelected
                                            ? 'bh-cta-skin text-white font-black border-white/25'
                                            : cDone
                                            ? 'border-emerald-400/40 bg-emerald-500/20 text-emerald-300'
                                            : 'bh-glass text-zinc-400 hover:text-white'
                                        }`}
                                      >
                                        <span className="text-xs font-mono font-black leading-none bh-tabular">
                                          {cIdx + 1}
                                        </span>
                                        {cDone && (
                                          <Check className="h-3 w-3 stroke-[3] text-emerald-300" />
                                        )}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </div>

                            {/* C. Contenedor del ejercicio (.bh-glass rounded-[28px] p-4 space-y-4) */}
                            <div className="bh-glass rounded-[28px] p-4 space-y-4">
                              <div className="rounded-2xl overflow-hidden">
                                <ExerciseAnimationStage
                                  exercise={ex}
                                  animationUrl={stageAnimationUrl}
                                  muscleGroup={canonicalMuscle}
                                  accentColor={portalTheme?.brandPrimary || '#38BDF8'}
                                />
                              </div>

                              <div className="space-y-2.5 text-center">
                                {isMultiPartSuperset && (
                                  <div className="inline-flex items-center gap-1 rounded-2xl border border-white/10 bg-white/[0.04] p-1">
                                    {supersetLoadParts.map((part, pIdx) => (
                                      <button
                                        key={`tab-vs-${pIdx}`}
                                        type="button"
                                        onClick={() => setActiveSupersetPartIdx(pIdx)}
                                        className={`rounded-xl px-3 py-1 text-[11px] font-black bh-press cursor-pointer ${
                                          safePartIdx === pIdx
                                            ? 'bg-[#DC2626] text-white shadow-xs'
                                            : 'text-zinc-400 hover:text-white'
                                        }`}
                                      >
                                        A{pIdx + 1} · {part.name.slice(0, 18)}
                                        {part.name.length > 18 ? '…' : ''}
                                      </button>
                                    ))}
                                  </div>
                                )}

                                <div className="flex flex-col items-center gap-2">
                                  {activeSupersetInfo && (
                                    <div className="flex flex-wrap items-center justify-center gap-1.5">
                                      <span className="inline-flex items-center gap-1 rounded-full bg-[rgba(var(--bh-accent-rgb),0.2)] border border-[rgba(var(--bh-accent-rgb),0.5)] px-3 py-0.5 text-[10px] font-black uppercase tracking-wider text-white bh-tabular">
                                        {activeSupersetInfo.label} {activeSupersetInfo.group} ·{' '}
                                        {activeSupersetInfo.position} de {activeSupersetInfo.total}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setSupersetNoticeMsg('');
                                          setActiveExerciseIdx(activeSupersetInfo.companionIdx);
                                          setActiveSupersetPartIdx(0);
                                        }}
                                        className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.06] hover:bg-white/[0.14] px-2.5 py-0.5 text-[10px] font-bold text-zinc-200 hover:text-white bh-press cursor-pointer"
                                      >
                                        <span>Ir al compañero →</span>
                                      </button>
                                    </div>
                                  )}
                                  {supersetNoticeMsg && (
                                    <div
                                      role="status"
                                      className="rounded-xl border border-sky-400/35 bg-sky-500/15 px-3 py-1.5 text-[11px] font-bold text-sky-200 animate-bh-pop"
                                    >
                                      {supersetNoticeMsg}
                                    </div>
                                  )}
                                  <h3 className="text-lg font-black tracking-tight text-white leading-snug px-2">
                                    {isMultiPartSuperset
                                      ? `A${safePartIdx + 1}: ${activeTargetName}`
                                      : activeTargetName}
                                  </h3>
                                  <div className="flex flex-wrap items-center justify-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setRankSheetInfo({
                                          exerciseName: activeTargetName,
                                          muscleGroup: canonicalMuscle,
                                          rankInfo,
                                          summaryEntry: loadSummaryEntry,
                                        })
                                      }
                                      className={`inline-flex items-center gap-1 rounded-full border px-3 py-0.5 text-[11px] font-black bh-press cursor-pointer ${rankInfo.colorClasses.pill}`}
                                    >
                                      <span>◆ {rankInfo.currentRank}</span>
                                    </button>
                                    <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[11px] font-semibold text-zinc-200 bh-tabular">
                                      {totalSetsCount} × {activeTargetRepsText}
                                    </span>
                                    <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
                                      {shortEquipment}
                                    </span>
                                    {isDone && (
                                      <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-black text-emerald-300">
                                        ✓ Completado
                                      </span>
                                    )}
                                  </div>
                                  {shortInjuryWarning && (
                                    <span className="inline-flex items-center rounded-full border border-red-500/40 bg-red-500/10 px-2.5 py-0.5 text-[10px] font-bold text-red-300">
                                      {shortInjuryWarning}
                                    </span>
                                  )}
                                  {isMaintenanceMachine && (
                                    <span className="inline-flex items-center rounded-full border border-amber-500/50 bg-amber-950/60 px-2.5 py-0.5 text-[10px] font-bold text-amber-300">
                                      Equipo en mantenimiento
                                    </span>
                                  )}
                                </div>

                                {/* Fila de 3 acciones rápidas simétricas */}
                                <div className="grid grid-cols-3 gap-2 pt-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setTechniquePrepCountdown(null);
                                      setSelectedTechniqueExercise({
                                        rawEx: ex,
                                        rawIdx: safeIdx,
                                        dayPlan: activeDayPlan,
                                        name: exName,
                                        muscle: canonicalMuscle,
                                        equipment: shortEquipment,
                                        machineName: ex?.machine_name || '',
                                        series: ex?.series ?? 4,
                                        reps: ex?.reps || '8–12 reps',
                                        note: showCoachNote ? rawNote : '',
                                      });
                                    }}
                                    className="bh-glass bh-press rounded-xl py-2.5 px-2 text-xs font-semibold text-zinc-100 hover:text-white whitespace-nowrap inline-flex items-center justify-center gap-1.5 cursor-pointer"
                                  >
                                    <Play className="h-3.5 w-3.5 text-[var(--bh-accent-bright)] shrink-0 fill-current" />
                                    <span>Tutorial</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleSwapExercise(ex, safeIdx)}
                                    className="bh-glass bh-press rounded-xl py-2.5 px-2 text-xs font-semibold text-zinc-100 hover:text-white whitespace-nowrap inline-flex items-center justify-center gap-1.5 cursor-pointer"
                                  >
                                    <ArrowLeftRight className="h-3.5 w-3.5 text-zinc-300 shrink-0" />
                                    <span>Reemplazar</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      startRestTimer(recommendedRestSecs, 'rest', 'Descanso');
                                    }}
                                    className="bh-glass bh-press rounded-xl py-2.5 px-2 text-xs font-semibold text-zinc-100 hover:text-white whitespace-nowrap inline-flex items-center justify-center gap-1.5 cursor-pointer"
                                  >
                                    <Timer className="h-3.5 w-3.5 text-sky-400 shrink-0" />
                                    <span className="bh-tabular">Descanso</span>
                                  </button>
                                </div>
                              </div>

                              {/* D. Tabla de series de alto contraste (.bh-tabular) */}
                              <div className={`space-y-2 pt-1 ${isRestBarVisible ? 'pb-44' : ''}`}>
                                <div className="grid grid-cols-[44px_1fr_72px_14px_66px_40px] items-center gap-1.5 px-2 bh-kicker text-zinc-500 text-center">
                                  <span>SERIE</span>
                                  <span>PREVIA</span>
                                  <span>KG</span>
                                  <span />
                                  <span>REPES</span>
                                  <span>✓</span>
                                </div>

                                <div className="space-y-1.5">
                                  {(() => {
                                    const firstPendingRowIdx = activeRows.findIndex(
                                      (r) => !Boolean(r.completed)
                                    );
                                    return activeRows.map((row, rowIdx) => {
                                    const rowChecked = Boolean(row.completed);
                                    const isNextPendingRow =
                                      !rowChecked &&
                                      !exerciseButtonsDisabled &&
                                      rowIdx === firstPendingRowIdx;
                                    const rowSaving = savingLoadUid === `${rowStorageKey}__r${rowIdx}`;
                                    const rowPrBadge = Boolean(sessionPrBadges?.[`${rowStorageKey}__r${rowIdx}`]);
                                    return (
                                      <div
                                        key={row.id || `${rowStorageKey}-${rowIdx}`}
                                        className={`grid grid-cols-[44px_1fr_72px_14px_66px_40px] items-center gap-1.5 rounded-2xl border px-2 py-1.5 transition-all duration-200 bh-tabular ${
                                          rowChecked
                                            ? 'bg-emerald-500/15 border-emerald-400/40'
                                            : isNextPendingRow
                                            ? 'bh-glass-accent'
                                            : 'border-white/[0.08] bg-white/[0.03]'
                                        }`}
                                      >
                                        <button
                                          type="button"
                                          disabled={exerciseButtonsDisabled}
                                          onClick={() => {
                                            setWorkoutRowsByEx((prev) => {
                                              const base = Array.isArray(prev[rowStorageKey])
                                                ? prev[rowStorageKey]
                                                : buildInitialRows();
                                              return {
                                                ...prev,
                                                [rowStorageKey]: base.map((it, i) =>
                                                  i === rowIdx
                                                    ? { ...it, isDropSet: !it.isDropSet }
                                                    : it
                                                ),
                                              };
                                            });
                                          }}
                                          title="Toca para alternar serie normal o Drop Set (D)"
                                          className={`h-8 w-full rounded-xl font-mono text-xs font-black flex items-center justify-center border bh-press cursor-pointer bh-tabular ${
                                            row.isDropSet
                                              ? 'border-amber-400/60 bg-amber-500/20 text-amber-300'
                                              : 'border-white/10 bg-white/[0.04] text-zinc-200 hover:border-white/30'
                                          }`}
                                        >
                                          {row.isDropSet ? 'D' : rowIdx + 1}
                                        </button>

                                        {hasPrevLoad ? (
                                          <button
                                            type="button"
                                            disabled={exerciseButtonsDisabled}
                                            onClick={() => {
                                              if (exerciseButtonsDisabled) return;
                                              setWorkoutRowsByEx((prev) => {
                                                const base = Array.isArray(prev[rowStorageKey])
                                                  ? prev[rowStorageKey]
                                                  : buildInitialRows();
                                                return {
                                                  ...prev,
                                                  [rowStorageKey]: base.map((it, i) =>
                                                    i === rowIdx
                                                      ? {
                                                          ...it,
                                                          kg: String(prevWeightRaw ?? ''),
                                                          reps: String(prevRepsRaw ?? ''),
                                                        }
                                                      : it
                                                  ),
                                                };
                                              });
                                            }}
                                            title="Toca para autocompletar carga previa"
                                            className="text-center font-mono text-[11px] font-semibold text-zinc-300 hover:text-white underline decoration-white/25 underline-offset-2 truncate bh-tabular cursor-pointer disabled:no-underline disabled:opacity-50"
                                          >
                                            {prevLabel}
                                          </button>
                                        ) : (
                                          <div className="text-center font-mono text-[11px] font-semibold text-zinc-500 truncate bh-tabular">
                                            —
                                          </div>
                                        )}

                                        <input
                                          type="text"
                                          inputMode="decimal"
                                          aria-label={`Kg serie ${rowIdx + 1}`}
                                          disabled={exerciseButtonsDisabled}
                                          value={row.kg}
                                          placeholder={isTargetBodyweight ? '0' : 'kg'}
                                          onChange={(e) => {
                                            const clean = e.target.value
                                              .replace(/,/g, '.')
                                              .replace(/[^\d.]/g, '');
                                            setWorkoutRowsByEx((prev) => {
                                              const base = Array.isArray(prev[rowStorageKey])
                                                ? prev[rowStorageKey]
                                                : buildInitialRows();
                                              return {
                                                ...prev,
                                                [rowStorageKey]: base.map((it, i) =>
                                                  i === rowIdx ? { ...it, kg: clean } : it
                                                ),
                                              };
                                            });
                                          }}
                                          className="w-full min-w-0 rounded-xl bg-black/40 border border-white/15 focus:border-[var(--bh-accent)] focus:outline-none px-1.5 py-1.5 text-center font-mono text-base font-black text-white placeholder:text-zinc-600 disabled:opacity-45 bh-tabular"
                                        />

                                        <span className="text-center text-xs font-bold text-zinc-500">
                                          ×
                                        </span>

                                        <input
                                          type="text"
                                          inputMode="numeric"
                                          aria-label={`Repeticiones serie ${rowIdx + 1}`}
                                          disabled={exerciseButtonsDisabled}
                                          value={row.reps}
                                          placeholder="reps"
                                          onChange={(e) => {
                                            const clean = e.target.value
                                              .replace(/\D/g, '')
                                              .slice(0, 3);
                                            setWorkoutRowsByEx((prev) => {
                                              const base = Array.isArray(prev[rowStorageKey])
                                                ? prev[rowStorageKey]
                                                : buildInitialRows();
                                              return {
                                                ...prev,
                                                [rowStorageKey]: base.map((it, i) =>
                                                  i === rowIdx ? { ...it, reps: clean } : it
                                                ),
                                              };
                                            });
                                          }}
                                          className="w-full min-w-0 rounded-xl bg-black/40 border border-white/15 focus:border-[var(--bh-accent)] focus:outline-none px-1.5 py-1.5 text-center font-mono text-base font-black text-white placeholder:text-zinc-600 disabled:opacity-45 bh-tabular"
                                        />

                                        <button
                                          type="button"
                                          disabled={exerciseButtonsDisabled || rowSaving}
                                          aria-pressed={rowChecked}
                                          aria-label={`Marcar serie ${rowIdx + 1}`}
                                          onClick={async () => {
                                            if (exerciseButtonsDisabled) return;
                                            if (!sessionStartedAt) {
                                              setSessionStartedAt(Date.now());
                                            }
                                            const nextCompleted = !rowChecked;
                                            const nextRows = activeRows.map((it, i) =>
                                              i === rowIdx ? { ...it, completed: nextCompleted } : it
                                            );
                                            setWorkoutRowsByEx((prev) => ({
                                              ...prev,
                                              [rowStorageKey]: nextRows,
                                            }));

                                            if (nextCompleted) {
                                              const rawKg = String(row.kg ?? '')
                                                .replace(',', '.')
                                                .trim();
                                              const kgNum =
                                                rawKg === '' && isTargetBodyweight ? 0 : Number(rawKg);
                                              const repsNum = parseInt(
                                                String(row.reps ?? '').trim(),
                                                10
                                              );

                                              // Check rápido de 1RM Epley contra mejor PR previo
                                              if (kgNum > 0 && repsNum > 0) {
                                                const est1RM = kgNum * (1 + repsNum / 30);
                                                const prevPrKg = Math.max(
                                                  0,
                                                  Number(
                                                    loadSummaryEntry?.pr_weight_kg ??
                                                      loadSummaryEntry?.last_weight_kg ??
                                                      0
                                                  ) || 0
                                                );
                                                const prevPrReps = Math.max(
                                                  0,
                                                  Number(
                                                    loadSummaryEntry?.pr_reps ??
                                                      loadSummaryEntry?.last_reps ??
                                                      0
                                                  ) || 0
                                                );
                                                const prevBest1RM =
                                                  prevPrKg > 0 && prevPrReps > 0
                                                    ? prevPrKg * (1 + prevPrReps / 30)
                                                    : prevPrKg;
                                                if (prevBest1RM > 0 && est1RM > prevBest1RM) {
                                                  setSessionPrBadges((prev) => ({
                                                    ...(prev || {}),
                                                    [`${rowStorageKey}__r${rowIdx}`]: {
                                                      weightKg: kgNum,
                                                      reps: repsNum,
                                                    },
                                                  }));
                                                  setPrCelebrationMsg(
                                                    `🏆 ¡Nuevo Récord Personal! ${kgNum} kg × ${repsNum} (${est1RM.toFixed(1)} kg 1RM)`
                                                  );
                                                  if (prToastTimerRef.current) {
                                                    clearTimeout(prToastTimerRef.current);
                                                  }
                                                  prToastTimerRef.current = setTimeout(
                                                    () => setPrCelebrationMsg(''),
                                                    4500
                                                  );
                                                }
                                              }

                                              if (
                                                Number.isFinite(kgNum) &&
                                                (isTargetBodyweight ? kgNum >= 0 : kgNum > 0) &&
                                                Number.isFinite(repsNum) &&
                                                repsNum > 0
                                              ) {
                                                void handleSaveExerciseLoad(
                                                  ex,
                                                  `${rowStorageKey}__r${rowIdx}`,
                                                  canonicalMuscle,
                                                  { kg: String(kgNum), reps: String(repsNum) },
                                                  activeTargetName
                                                );
                                              }

                                              const hasPendingSets = nextRows.some(
                                                (r) => !Boolean(r.completed)
                                              );
                                              if (activeSupersetInfo && !activeSupersetInfo.isLastInGroup) {
                                                stopRestTimer();
                                                setSupersetNoticeMsg('Pasa al siguiente ejercicio de la biserie');
                                                setTimeout(() => setSupersetNoticeMsg(''), 4000);
                                              } else if (hasPendingSets) {
                                                setSupersetNoticeMsg('');
                                                startRestTimer(
                                                  recommendedRestSecs,
                                                  'rest',
                                                  'Descanso'
                                                );
                                              }

                                              const allCheckedNow =
                                                nextRows.length > 0 &&
                                                nextRows.every((r) => Boolean(r.completed));
                                              if (
                                                allCheckedNow &&
                                                getExerciseStatus(ex, activeDayPlan.dayKey, safeIdx) !==
                                                  'hecho'
                                              ) {
                                                await handleLogExerciseStatus(
                                                  ex,
                                                  activeDayPlan,
                                                  'hecho',
                                                  safeIdx
                                                );
                                              }
                                            }
                                          }}
                                          className={`h-9 w-9 mx-auto rounded-full flex items-center justify-center border bh-press cursor-pointer relative ${
                                            rowChecked
                                              ? 'border-emerald-400 bg-emerald-500 text-zinc-950 shadow-[0_0_12px_rgba(16,185,129,0.35)]'
                                              : 'border-white/15 bg-white/[0.06] text-zinc-400 hover:border-white/40 hover:text-white'
                                          }`}
                                        >
                                          <Check className="h-4 w-4 stroke-[2.75]" />
                                          {rowPrBadge && (
                                            <span
                                              aria-label="Nuevo PR"
                                              className="absolute -top-2 -right-2 rounded-full bg-amber-400 px-1.5 py-[1px] text-[8px] font-black text-zinc-950 shadow whitespace-nowrap"
                                            >
                                              🏆PR
                                            </span>
                                          )}
                                        </button>
                                      </div>
                                    );
                                  });
                                  })()}
                                </div>

                                <button
                                  type="button"
                                  disabled={exerciseButtonsDisabled}
                                  onClick={() => {
                                    setWorkoutRowsByEx((prev) => {
                                      const base = Array.isArray(prev[rowStorageKey])
                                        ? prev[rowStorageKey]
                                        : buildInitialRows();
                                      const lastRow = base[base.length - 1] || {
                                        kg: defaultKgStr,
                                        reps: defaultRepsStr,
                                      };
                                      return {
                                        ...prev,
                                        [rowStorageKey]: [
                                          ...base,
                                          {
                                            id: `${rowStorageKey}-s-${base.length + 1}-${Date.now()}`,
                                            kg: lastRow.kg ?? defaultKgStr,
                                            reps: lastRow.reps ?? defaultRepsStr,
                                            isDropSet: false,
                                            completed: false,
                                          },
                                        ],
                                      };
                                    });
                                  }}
                                  className="w-full rounded-2xl border border-white/12 bg-white/[0.04] py-2.5 text-xs font-bold text-zinc-200 hover:bg-white/[0.08] disabled:opacity-40 bh-press cursor-pointer inline-flex items-center justify-center gap-1.5"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                  <span>Añadir serie</span>
                                </button>

                                {(() => {
                                  const allExerciseSetsCompleted =
                                    isDone ||
                                    (activeRows.length > 0 &&
                                      activeRows.every((r) => Boolean(r.completed)));
                                  if (!allExerciseSetsCompleted) return null;
                                  const hasNextExercise = safeIdx < activeExercises.length - 1;
                                  if (hasNextExercise) {
                                    return (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          stopRestTimer();
                                          setActiveExerciseIdx(safeIdx + 1);
                                          setActiveSupersetPartIdx(0);
                                        }}
                                        className="bh-cta-skin bh-press w-full rounded-2xl py-3.5 px-4 text-sm font-black text-white cursor-pointer inline-flex items-center justify-center gap-2 animate-bh-pop"
                                      >
                                        <span>Siguiente ejercicio</span>
                                        <ArrowRight className="h-4 w-4 shrink-0" />
                                      </button>
                                    );
                                  }
                                  if (isViewingToday && !isTodayRoutineCompleted) {
                                    return (
                                      <button
                                        type="button"
                                        disabled={isCompletingRoutine}
                                        onClick={() => handleFinishDailyRoutine(activeDayPlan)}
                                        className="bh-cta-skin bh-press w-full rounded-2xl disabled:opacity-50 py-3.5 px-4 text-sm font-black text-white cursor-pointer inline-flex items-center justify-center gap-2 animate-bh-pop"
                                      >
                                        <Check className="h-4 w-4 stroke-[2.75] shrink-0" />
                                        <span>
                                          {isCompletingRoutine
                                            ? 'Finalizando...'
                                            : 'Finalizar rutina'}
                                        </span>
                                      </button>
                                    );
                                  }
                                  return null;
                                })()}

                                {isViewingToday && !isTodayRoutineCompleted && (
                                  <div className="flex items-center justify-center gap-4 pt-1">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleLogExerciseStatus(ex, activeDayPlan, 'hecho', safeIdx)
                                      }
                                      className={`text-[11px] font-bold transition cursor-pointer ${
                                        isDone
                                          ? 'text-emerald-300'
                                          : 'text-zinc-300 hover:text-white'
                                      }`}
                                    >
                                      {isDone ? '✓ Ejercicio completado' : 'Marcar ejercicio hecho'}
                                    </button>
                                    <span className="text-zinc-700">·</span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleLogExerciseStatus(ex, activeDayPlan, 'saltado', safeIdx)
                                      }
                                      className={`text-[11px] font-medium transition cursor-pointer ${
                                        isSkipped
                                          ? 'text-amber-300 underline'
                                          : 'text-zinc-500 hover:text-zinc-300'
                                      }`}
                                    >
                                      {isSkipped ? '✕ Saltado (toca para deshacer)' : 'Saltar ejercicio'}
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })()}

                      {isViewingToday && (activeExercises.length > 0 || ownRoutineMode) && (() => {
                        const viewerMemberId = String(member?.id || sessionMemberId || '');
                        const hasPostedToday = (workoutWallSessions || []).some(
                          (s) =>
                            viewerMemberId &&
                            String(s?.member_id || '') === viewerMemberId &&
                            getMexicoDateString(s?.completed_at) === todayISO &&
                            Boolean(String(s?.photo_url || '').trim())
                        );
                        const hasLegacyWorkoutToday =
                          Boolean(localRoutineCompletedToday) ||
                          Boolean(
                            member?.lastWorkoutCompletedAt &&
                              getMexicoDateString(member.lastWorkoutCompletedAt) === todayISO
                          );
                        const hasExternalWorkoutDone =
                          member?.routine?.completedDays?.[todayISO]?.status === 'external';
                        const isRoutineDone =
                          !isDayExplicitlyReopened &&
                          (Boolean(isTodayRoutineCompleted) ||
                            hasExternalWorkoutDone ||
                            isRoutineDayCompletedForToday({
                              activeDayKey,
                              todayKey,
                              completedDayKeysToday,
                              legacyCompletedToday: hasLegacyWorkoutToday,
                            }));
                        const canFinishRoutine =
                          (doneCount >= 1 || ownRoutineMode) && !isCompletingRoutine && !isRoutineDone;
                        const canSubmitWorkoutPhoto =
                          (doneCount >= 1 || ownRoutineMode) &&
                          !isCompletingRoutine &&
                          !isUploadingWorkoutPhoto;
                        const lastIdx = Math.max(0, activeExercises.length - 1);
                        const currentSafeIdx = Math.max(0, Math.min(activeExerciseIdx, lastIdx));
                        const currentActiveEx = activeExercises[currentSafeIdx];
                        const isLastExerciseReadyToFinish = (() => {
                          if (ownRoutineMode || isRoutineDone || !currentActiveEx || currentSafeIdx < lastIdx) {
                            return false;
                          }
                          if (getExerciseStatus(currentActiveEx, activeDayPlan.dayKey, currentSafeIdx) === 'hecho') {
                            return true;
                          }
                          const exDisplayName =
                            resolveExerciseDisplayName(currentActiveEx) || `Ejercicio ${currentSafeIdx + 1}`;
                          const supersetParts = splitExerciseSupersetParts(
                            exDisplayName,
                            currentActiveEx?.reps || '8–12 reps'
                          );
                          const exKey = currentActiveEx?.uid || `${activeDayPlan.dayKey}-${currentSafeIdx}`;
                          const activeRowKey =
                            supersetParts.length > 1
                              ? `${activeDayPlan.dayKey}::${exKey}__p${Math.max(
                                  0,
                                  Math.min(activeSupersetPartIdx, supersetParts.length - 1)
                                )}`
                              : `${activeDayPlan.dayKey}::${exKey}`;
                          const activeRows = Array.isArray(workoutRowsByEx[activeRowKey])
                            ? workoutRowsByEx[activeRowKey]
                            : [];
                          return activeRows.length > 0 && activeRows.every((r) => Boolean(r.completed));
                        })();
                        return (
                          <div className="pt-2 space-y-2.5">
                            <input
                              ref={directWorkoutPhotoInputRef}
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                e.target.value = '';
                                if (file) handleDirectWorkoutPhotoSelect(file);
                              }}
                            />
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              {isRoutineDone ? (
                                <div className="space-y-1.5 text-center">
                                  <div className="w-full rounded-full border border-emerald-500/35 bg-emerald-500/12 py-3 px-4 text-center text-xs sm:text-sm font-semibold text-emerald-200 inline-flex items-center justify-center gap-2">
                                    <Check className="h-4 w-4 shrink-0" />
                                    <span>Rutina finalizada hoy</span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => handleReopenDailySession(activeDayKey)}
                                    className="text-[11px] font-semibold text-zinc-400 hover:text-white underline underline-offset-2 transition cursor-pointer"
                                  >
                                    ¿Te faltó algún ejercicio? Reabrir sesión
                                  </button>
                                </div>
                              ) : isLastExerciseReadyToFinish ? null : (
                                <button
                                  type="button"
                                  disabled={!canFinishRoutine}
                                  onClick={() => {
                                    if (!canFinishRoutine) return;
                                    if (!ownRoutineMode && doneCount < activeExercises.length) {
                                      const missingCount = activeExercises.length - doneCount;
                                      const confirmed = window.confirm(
                                        `Te falta(n) ${missingCount} ejercicio(s) por completar. ¿Seguro que quieres finalizar tu rutina de hoy?`
                                      );
                                      if (!confirmed) return;
                                    }
                                    handleFinishDailyRoutine(activeDayPlan);
                                  }}
                                  className={`w-full rounded-full py-3.5 px-4 text-sm font-semibold transition inline-flex items-center justify-center gap-2 ${
                                    canFinishRoutine
                                      ? 'bg-white text-zinc-950 hover:bg-zinc-200 cursor-pointer shadow-lg'
                                      : 'bg-white/[0.05] border border-white/[0.07] text-zinc-500 cursor-not-allowed opacity-75'
                                  }`}
                                >
                                  <Check className="h-4 w-4 shrink-0" />
                                  <span>
                                    {isCompletingRoutine
                                      ? 'Guardando rutina...'
                                      : 'Finalizar rutina'}
                                  </span>
                                </button>
                              )}

                              {hasPostedToday ? (
                                <div className={`w-full rounded-full border border-[#DC2626]/45 bg-[#DC2626]/15 py-3 px-4 text-center text-xs sm:text-sm font-semibold text-red-100 inline-flex items-center justify-center gap-2 ${isLastExerciseReadyToFinish ? 'sm:col-span-2' : ''}`}>
                                  <Camera className="h-4 w-4 shrink-0" />
                                  <span>¡Foto publicada en el Muro!</span>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={!canSubmitWorkoutPhoto}
                                  onClick={() => {
                                    if (!canSubmitWorkoutPhoto) return;
                                    directWorkoutPhotoInputRef.current?.click();
                                  }}
                                  className={`w-full rounded-full border py-3.5 px-4 text-xs sm:text-sm font-semibold transition inline-flex items-center justify-center gap-2 ${
                                    isLastExerciseReadyToFinish ? 'sm:col-span-2 ' : ''
                                  }${
                                    canSubmitWorkoutPhoto
                                      ? 'border-white/15 bg-white/[0.04] text-zinc-100 hover:bg-white/[0.08] cursor-pointer'
                                      : 'border-white/[0.07] bg-white/[0.03] text-zinc-500 cursor-not-allowed opacity-70'
                                  }`}
                                >
                                  <Camera className="h-4 w-4 shrink-0" />
                                  <span>
                                    {isUploadingWorkoutPhoto
                                      ? 'Subiendo foto...'
                                      : 'Subir foto al Muro (Opcional)'}
                                  </span>
                                </button>
                              )}
                            </div>
                            {doneCount < 1 && !ownRoutineMode && !isRoutineDone && (
                              <p className="text-center text-[11px] font-semibold text-zinc-400">
                                Completa al menos 1 ejercicio o activa tu rutina propia para finalizar o subir foto.
                              </p>
                            )}
                            {ownRoutineMode && !isRoutineDone && (
                              <p className="text-center text-[11px] font-semibold text-emerald-300">
                                Modo rutina propia activo · Ya puedes pulsar Finalizar rutina o Subir foto al Muro.
                              </p>
                            )}
                            {(workoutPhotoStatusMsg || routineCompleteMessage) && (
                              <p className="text-center text-xs font-semibold text-red-200">
                                {workoutPhotoStatusMsg || routineCompleteMessage}
                              </p>
                            )}

                            {activeDayPlan?.includeWarmupStretch !== false &&
                              activeExercises.length > 0 &&
                              (() => {
                                const smartStretchData = buildSmartWarmupAndStretch(activeExercises);
                                return (
                                  <div className="pt-1 space-y-2">
                                    <button
                                      type="button"
                                      onClick={() => setStretchExpandedInFocus((prev) => !prev)}
                                      className="w-full bh-glass rounded-2xl px-4 py-2.5 flex items-center justify-between gap-2 text-xs font-bold text-zinc-200 hover:text-white cursor-pointer"
                                    >
                                      <span>🧘 Estiramiento post-entreno (3 min)</span>
                                      <ChevronDown
                                        className={`h-3.5 w-3.5 text-zinc-400 shrink-0 transition-transform ${
                                          stretchExpandedInFocus ? 'rotate-180' : ''
                                        }`}
                                      />
                                    </button>
                                    {stretchExpandedInFocus && (
                                      <div className="bh-glass rounded-2xl p-3.5 space-y-1.5 animate-bh-pop">
                                        {smartStretchData.stretch.map((stStep, stIdx) => (
                                          <div
                                            key={`st-step-${stIdx}`}
                                            className="rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2 flex items-start gap-2.5"
                                          >
                                            <span className="h-5 w-5 rounded-full bg-emerald-500/20 text-emerald-300 font-mono text-[10px] font-black flex items-center justify-center shrink-0 mt-0.5 bh-tabular">
                                              {stIdx + 1}
                                            </span>
                                            <div className="min-w-0 flex-1">
                                              <div className="flex items-center justify-between gap-2">
                                                <span className="text-xs font-bold text-white">
                                                  {stStep.title}
                                                </span>
                                                <span className="text-[10px] font-mono text-zinc-400 shrink-0 bh-tabular">
                                                  {stStep.duration}
                                                </span>
                                              </div>
                                              <p className="text-[11px] text-zinc-400 leading-snug mt-0.5">
                                                {stStep.detail}
                                              </p>
                                            </div>
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                );
                              })()}
                          </div>
                        );
                      })()}
                    </div>
                  ) : null}

                  {/* Toggle en Rutinas: Ya entrené con mi propia rutina (validado con huella/check-in hoy) */}
                  {(() => {
                    const hasCheckinToday =
                      memberLogsToday.length > 0 ||
                      Boolean(member?.enPiso) ||
                      Boolean(remoteAttendance?.checkedInDates?.includes(todayISO));
                    const hasExternalWorkoutToday =
                      member?.routine?.completedDays?.[todayISO]?.status === 'external';
                    return (
                      <div className="pt-1 space-y-1.5 text-center">
                        {hasExternalWorkoutToday ? (
                          <div className="w-full rounded-full border border-emerald-500/35 bg-emerald-500/12 py-2.5 px-4 text-xs font-bold text-emerald-200 inline-flex items-center justify-center gap-1.5">
                            <span>✓ Entrenamiento registrado hoy</span>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={isCompletingRoutine || isUploadingWorkoutPhoto}
                            aria-pressed={ownRoutineMode}
                            onClick={() => {
                              if (!hasCheckinToday) {
                                setOwnRoutineMode(false);
                                setExternalWorkoutMsg(
                                  'Registra tu huella en recepción para poder contar tu racha de hoy.'
                                );
                                return;
                              }
                              setExternalWorkoutMsg('');
                              setOwnRoutineMode((prev) => !prev);
                            }}
                            className={`w-full rounded-full border py-2.5 px-4 text-xs font-semibold disabled:opacity-50 transition cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                              ownRoutineMode
                                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/20'
                                : 'border-white/12 bg-white/[0.03] text-zinc-300 hover:bg-white/[0.07] hover:text-white'
                            }`}
                          >
                            <span>
                              {ownRoutineMode
                                ? '✓ Modo rutina propia activo (toca para desactivar)'
                                : '✓ Ya entrené con mi propia rutina'}
                            </span>
                          </button>
                        )}
                        {externalWorkoutMsg && (
                          <p className="text-[11px] font-semibold text-amber-200">
                            {externalWorkoutMsg}
                          </p>
                        )}
                      </div>
                    );
                  })()}
                  </>
                  )}
                </div>
              </div>
            )}

            {/* Sub-tab 2: Plantillas V3.0 (Bloque A: Mi Semana + Bloque B: Mis Rutinas / Biblioteca) */}
            {routineSubTab === 'plantillas' && (
              <div
                key="plantillas"
                className={`space-y-5 ${
                  isFloatingWorkoutBarVisible ? 'pb-48' : 'pb-32'
                } animate-[bhFadeUp_0.32s_cubic-bezier(0.16,1,0.3,1)]`}
              >
                {/* BLOQUE A: MI SEMANA */}
                {(() => {
                  const summaryDayKey = normalizeWeekDayKey(
                    editingWeekDayKey || activeCustomWeekShortKey || 'lun'
                  );
                  const summaryDayMeta =
                    CUSTOM_WEEK_DAYS.find((d) => d.key === summaryDayKey) ||
                    CUSTOM_WEEK_DAYS[0];
                  const summaryAssignedId =
                    customWeekSchedule?.[summaryDayMeta.key] || null;
                  const summaryAssignedTpl =
                    summaryAssignedId && summaryAssignedId !== 'rest'
                      ? customTemplates.find(
                          (t) => String(t.id) === String(summaryAssignedId)
                        ) ||
                        readyGymTemplates.find(
                          (t) => String(t.id) === String(summaryAssignedId)
                        ) ||
                        null
                      : null;
                  const assignedExercises = Array.isArray(summaryAssignedTpl?.exercises)
                    ? summaryAssignedTpl.exercises
                    : [];
                  const estimatedDayMins =
                    assignedExercises.length > 0
                      ? Math.max(
                          15,
                          Math.round(
                            assignedExercises.reduce(
                              (acc, ex) => acc + (Number(ex?.series) || 4) * 2.3,
                              0
                            )
                          )
                        )
                      : 0;
                  const matchedCustomOwner = summaryAssignedTpl
                    ? customTemplates.find(
                        (t) => String(t.id) === String(summaryAssignedTpl.id)
                      ) || null
                    : null;

                  const selectWeekOption = async (val) => {
                    const nextSched = {
                      ...(customWeekSchedule || {}),
                      [summaryDayMeta.key]: val,
                    };
                    setActiveCustomTemplateId('');
                    applyTodayOverrideWorkout(null);
                    const saveRes = await persistRoutinePreferences({
                      nextSchedule: nextSched,
                      nextUseCustomWeek: true,
                    });
                    if (saveRes?.ok) {
                      setPlantillasToastMsg(
                        `✓ ${summaryDayMeta.label} actualizado y Mi Semana guardada en la nube`
                      );
                      setTimeout(() => setPlantillasToastMsg(''), 3000);
                    }
                  };

                  const openCreateOrEditDayExercises = () => {
                    if (matchedCustomOwner) {
                      setTemplateModalState({
                        mode: 'edit',
                        id: matchedCustomOwner.id,
                        name: matchedCustomOwner.name || `Rutina ${summaryDayMeta.label}`,
                        searchQuery: '',
                        muscleFilter: 'Todos',
                        activeTab: assignedExercises.length > 0 ? 'selected' : 'catalog',
                        assignToWeekDayKey: summaryDayMeta.key,
                        includeWarmupStretch: matchedCustomOwner.includeWarmupStretch !== false,
                        exercises: assignedExercises.map((e, idx) => ({
                          ...e,
                          uid: e?.uid || `TPL-EX-${Date.now()}-${idx}`,
                        })),
                      });
                    } else {
                      setTemplateModalState({
                        mode: 'create',
                        id: '',
                        name: summaryAssignedTpl
                          ? `${summaryAssignedTpl.name} (${summaryDayMeta.label})`
                          : `Rutina ${summaryDayMeta.label}`,
                        searchQuery: '',
                        muscleFilter: 'Todos',
                        activeTab: assignedExercises.length > 0 ? 'selected' : 'catalog',
                        assignToWeekDayKey: summaryDayMeta.key,
                        includeWarmupStretch: summaryAssignedTpl?.includeWarmupStretch !== false,
                        exercises: assignedExercises.map((e, idx) => ({
                          ...e,
                          uid: `TPL-EX-${Date.now()}-${idx}`,
                        })),
                      });
                    }
                  };

                  const dayShortCodeMap = {
                    lun: 'L',
                    mar: 'M',
                    mie: 'Mi',
                    jue: 'J',
                    vie: 'V',
                    sab: 'S',
                    dom: 'D',
                  };

                  const seenTemplateNames = new Set();
                  const deduplicatedWeekOptions = [];
                  [
                    ...customTemplates.map((t) => ({ ...t, _source: 'custom' })),
                    ...readyGymTemplates.map((t) => ({ ...t, _source: 'gym' })),
                  ].forEach((tpl) => {
                    const normKey = normalizeText(tpl?.name || '');
                    if (!normKey || seenTemplateNames.has(normKey)) return;
                    seenTemplateNames.add(normKey);
                    deduplicatedWeekOptions.push(tpl);
                  });

                  const weekPickerModalNode = showWeekTemplatePicker ? (
                    <div
                      role="dialog"
                      aria-modal="true"
                      aria-label={`Elegir rutina para ${summaryDayMeta.label}`}
                      onClick={() => setShowWeekTemplatePicker(false)}
                      className="fixed inset-0 z-[105] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm"
                    >
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="w-full max-w-md max-h-[82dvh] flex flex-col rounded-t-3xl sm:rounded-3xl border-t sm:border border-white/15 bg-[#07070A] text-white shadow-2xl overflow-hidden animate-bh-pop"
                      >
                        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
                          <div>
                            <div className="text-[10px] font-bold uppercase tracking-widest text-zinc-400">
                              Mi Semana · {summaryDayMeta.label}
                            </div>
                            <h3 className="text-base font-black text-white">
                              Elegir rutina
                            </h3>
                          </div>
                          <button
                            type="button"
                            onClick={() => setShowWeekTemplatePicker(false)}
                            aria-label="Cerrar selector"
                            className="h-8 w-8 rounded-full border border-white/15 bg-white/[0.05] flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>

                        <div className="p-4 pb-[max(env(safe-area-inset-bottom),1.25rem)] overflow-y-auto grid grid-cols-2 gap-2">
                          {deduplicatedWeekOptions.map((tpl) => {
                            const isSel = String(summaryAssignedId) === String(tpl.id);
                            const exCount = Array.isArray(tpl.exercises) ? tpl.exercises.length : 0;
                            return (
                              <button
                                key={`wpick-${tpl.id}`}
                                type="button"
                                onClick={() => {
                                  selectWeekOption(tpl.id);
                                  setShowWeekTemplatePicker(false);
                                }}
                                className={`rounded-2xl border p-3 text-left transition active:scale-95 cursor-pointer flex flex-col justify-between gap-1.5 ${
                                  isSel
                                    ? 'border-white bg-white text-zinc-950 shadow-[0_0_20px_rgba(255,255,255,0.2)]'
                                    : 'border-white/10 bg-[#101016] text-white hover:border-white/25 hover:bg-white/[0.06]'
                                }`}
                              >
                                <div className="flex items-start justify-between gap-1">
                                  <span className="text-xs font-black leading-snug line-clamp-2">
                                    {tpl.name}
                                  </span>
                                  {isSel && <Check className="h-3.5 w-3.5 shrink-0 mt-0.5" />}
                                </div>
                                <div
                                  className={`text-[10px] font-semibold ${
                                    isSel ? 'text-zinc-700' : 'text-zinc-400'
                                  }`}
                                >
                                  {exCount} {exCount === 1 ? 'ejercicio' : 'ejercicios'}
                                </div>
                              </button>
                            );
                          })}

                          <button
                            type="button"
                            onClick={() => {
                              selectWeekOption('rest');
                              setShowWeekTemplatePicker(false);
                            }}
                            className={`col-span-2 rounded-2xl border p-3 text-left transition active:scale-95 cursor-pointer flex items-center justify-between gap-2 ${
                              !summaryAssignedId || summaryAssignedId === 'rest'
                                ? 'border-amber-400/60 bg-amber-500/15 text-amber-200'
                                : 'border-white/10 bg-[#101016] text-zinc-300 hover:border-white/25'
                            }`}
                          >
                            <span className="text-xs font-black">🛡 Descanso</span>
                            <span className="text-[10px] text-zinc-400">Recuperación</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : null;

                  return (
                    <section className="bh-glass rounded-[28px] p-5 space-y-4">
                      {/* Header en 1 línea: Mi Semana + Switch USAR EN ENTRENAR */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <Calendar className="h-4 w-4 text-[#EF4444] shrink-0" />
                          <h2 className="text-sm sm:text-base font-black text-white tracking-tight truncate">
                            Mi Semana
                          </h2>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={useCustomWeek}
                          onClick={() => {
                            setActiveCustomTemplateId('');
                            persistRoutinePreferences({ nextUseCustomWeek: !useCustomWeek });
                          }}
                          className={`shrink-0 inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[10px] font-black uppercase tracking-wider bh-press cursor-pointer ${
                            useCustomWeek
                              ? 'border-emerald-400/55 bg-emerald-500/20 text-emerald-200 shadow-[0_0_16px_rgba(16,185,129,0.2)]'
                              : 'border-white/12 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08]'
                          }`}
                        >
                          <span>USAR EN ENTRENAR</span>
                          <span
                            aria-hidden="true"
                            className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors ${
                              useCustomWeek ? 'bg-emerald-500' : 'bg-zinc-700'
                            }`}
                          >
                            <span
                              className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${
                                useCustomWeek ? 'translate-x-3.5' : 'translate-x-0.5'
                              }`}
                            />
                          </span>
                        </button>
                      </div>

                      {/* Rejilla grid-cols-7 perfectamente alineada y centrada */}
                      <div className="grid grid-cols-7 gap-1.5">
                        {CUSTOM_WEEK_DAYS.map((wd) => {
                          const assignedId = customWeekSchedule?.[wd.key] || null;
                          const dayTpl =
                            assignedId && assignedId !== 'rest'
                              ? customTemplates.find((t) => String(t.id) === String(assignedId)) ||
                                readyGymTemplates.find((t) => String(t.id) === String(assignedId)) ||
                                null
                              : null;
                          const isSelected = summaryDayMeta.key === wd.key;
                          return (
                            <button
                              key={`week-card-${wd.key}`}
                              type="button"
                              onClick={() => setEditingWeekDayKey(wd.key)}
                              className={`rounded-2xl border py-2.5 px-1 bh-press cursor-pointer flex flex-col items-center justify-center gap-1.5 ${
                                isSelected
                                  ? 'border-white bg-white text-black font-bold shadow-[0_0_18px_rgba(255,255,255,0.28)]'
                                  : 'border-white/[0.08] bg-white/[0.03] text-zinc-300 hover:bg-white/[0.07]'
                              }`}
                            >
                              <span className="text-xs leading-none">
                                {dayShortCodeMap[wd.key] || wd.pill}
                              </span>
                              <span
                                aria-hidden="true"
                                className={`h-1.5 w-1.5 rounded-full ${
                                  dayTpl
                                    ? 'bg-[#EF4444] shadow-[0_0_8px_#ef4444]'
                                    : isSelected
                                    ? 'bg-zinc-400'
                                    : 'bg-zinc-600'
                                }`}
                              />
                            </button>
                          );
                        })}
                      </div>

                      {/* Sub-tarjeta limpia del día seleccionado */}
                      <div
                        key={`day-panel-${summaryDayMeta.key}`}
                        className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4 space-y-3 animate-bh-pop"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-zinc-400">
                              {summaryDayMeta.label}
                            </span>
                            <div className="mt-0.5 text-base font-black tracking-tight text-white leading-tight truncate">
                              {summaryAssignedTpl ? summaryAssignedTpl.name : 'Descanso'}
                            </div>
                            {summaryAssignedTpl && (
                              <div className="mt-1 text-[11px] font-semibold text-zinc-400 bh-tabular">
                                {assignedExercises.length}{' '}
                                {assignedExercises.length === 1 ? 'ejercicio' : 'ejercicios'} · ~
                                {estimatedDayMins} min
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setShowWeekTemplatePicker(true)}
                            className="w-full rounded-xl border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] px-3 py-2.5 text-xs font-bold text-white bh-press cursor-pointer"
                          >
                            Elegir rutina
                          </button>
                          <button
                            type="button"
                            onClick={openCreateOrEditDayExercises}
                            className="w-full rounded-xl bg-white text-black hover:bg-zinc-200 px-3 py-2.5 text-xs font-bold bh-press cursor-pointer"
                          >
                            ✎ Editar ejercicios
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={openShareWeeklyScheduleModal}
                          className="w-full rounded-xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.08] px-3 py-2 text-[11px] font-bold text-zinc-200 inline-flex items-center justify-center gap-1.5 bh-press cursor-pointer"
                        >
                          <Share2 className="h-3.5 w-3.5 text-[var(--bh-accent-bright)]" />
                          <span>Compartir mi semana</span>
                        </button>
                      </div>

                      {weekPickerModalNode &&
                        (typeof document !== 'undefined'
                          ? createPortal(weekPickerModalNode, document.body)
                          : weekPickerModalNode)}
                    </section>
                  );
                })()}

                {/* BLOQUE B: PLANES SEMANALES / MIS RUTINAS / BIBLIOTECA */}
                {(() => {
                  const qPlantNorm = normalizeExerciseText(plantillasSearchQuery);
                  const matchesFocusFilter = (itemFocus = '', itemText = '') => {
                    if (plantillasFocusFilter === 'todos') return true;
                    if (itemFocus) {
                      if (plantillasFocusFilter === 'tren_superior') {
                        return itemFocus === 'tren_superior' || itemFocus === 'estetica';
                      }
                      return itemFocus === plantillasFocusFilter;
                    }
                    const hay = normalizeExerciseText(itemText);
                    if (plantillasFocusFilter === 'gluteo_pierna') {
                      return /glute|femoral|pierna|cuadricep/.test(hay);
                    }
                    if (plantillasFocusFilter === 'tren_superior') {
                      return /pecho|espalda|hombro|torso|empuje|traccion|bicep|tricep|upper|tren superior/.test(hay);
                    }
                    if (plantillasFocusFilter === 'full_body') {
                      return /full body|express|cuerpo completo/.test(hay);
                    }
                    if (plantillasFocusFilter === 'hipertrofia') {
                      return /hipertrofia|push|pull|torso|empuje|traccion|fuerza/.test(hay);
                    }
                    return true;
                  };

                  const filteredWeeklyPlans = WEEKLY_PLANS_CATALOG.filter((plan) => {
                    if (
                      plantillasDaysFilter !== 'todos' &&
                      String(plan.daysPerWeek) !== String(plantillasDaysFilter)
                    ) {
                      return false;
                    }
                    if (!matchesFocusFilter(plan.focus, `${plan.title} ${plan.subtitle}`)) {
                      return false;
                    }
                    if (!qPlantNorm) return true;
                    const dayNames = CUSTOM_WEEK_DAYS.map((wd) => plan.schedule?.[wd.key]?.name || '').join(' ');
                    const hay = normalizeExerciseText(
                      `${plan.title} ${plan.subtitle} ${plan.focusLabel} ${plan.daysPerWeek} dias ${plan.level} ${dayNames}`
                    );
                    return hay.includes(qPlantNorm);
                  });

                  const filteredCustomTemplates = customTemplates.filter((tpl) => {
                    const exList = Array.isArray(tpl?.exercises) ? tpl.exercises : [];
                    const textAll = `${tpl?.name || ''} ${exList
                      .map((e) => `${e?.name || e?.ejercicio || ''} ${e?.muscle_group || ''}`)
                      .join(' ')}`;
                    if (!matchesFocusFilter('', textAll)) return false;
                    if (!qPlantNorm) return true;
                    return normalizeExerciseText(textAll).includes(qPlantNorm);
                  });

                  const filteredReadyTemplates = readyGymTemplates.filter((tpl) => {
                    const exList = Array.isArray(tpl?.exercises) ? tpl.exercises : [];
                    const textAll = `${tpl?.name || ''} ${tpl?.subtitle || ''} ${exList
                      .map((e) => `${e?.name || e?.ejercicio || ''} ${e?.muscle_group || ''}`)
                      .join(' ')}`;
                    if (!matchesFocusFilter('', textAll)) return false;
                    if (!qPlantNorm) return true;
                    return normalizeExerciseText(textAll).includes(qPlantNorm);
                  });

                  const filteredSharedRoutines = (Array.isArray(sharedRoutines) ? sharedRoutines : []).filter(
                    (sr) => {
                      const exTexts =
                        sr.routine_type === 'weekly' && sr.payload?.schedule
                          ? CUSTOM_WEEK_DAYS.map((wd) => {
                              const d = sr.payload.schedule?.[wd.key];
                              return `${d?.name || ''} ${(Array.isArray(d?.exercises) ? d.exercises : [])
                                .map((e) => `${e?.name || ''} ${e?.muscle_group || ''}`)
                                .join(' ')}`;
                            }).join(' ')
                          : (Array.isArray(sr.payload?.exercises) ? sr.payload.exercises : [])
                              .map((e) => `${e?.name || ''} ${e?.muscle_group || ''}`)
                              .join(' ');
                      const textAll = `${sr?.title || ''} ${sr?.description || ''} ${sr?.focus || ''} ${sr?.author_name || ''} ${exTexts}`;
                      if (!matchesFocusFilter('', textAll)) return false;
                      if (!qPlantNorm) return true;
                      return normalizeExerciseText(textAll).includes(qPlantNorm);
                    }
                  );

                  const catalogForPlans =
                    Array.isArray(remoteExercises) && remoteExercises.length > 0
                      ? remoteExercises
                      : machinesList;

                  return (
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="grid grid-cols-4 flex-1 rounded-2xl bg-white/[0.04] border border-white/[0.08] p-1 gap-1">
                      {[
                        { id: 'planes', label: 'Planes' },
                        { id: 'mis', label: `Mis (${customTemplates.length})` },
                        { id: 'biblioteca', label: 'Sesiones' },
                        { id: 'comunidad', label: 'Comunidad' },
                      ].map((tabItem) => {
                        const isTabActive = plantillasCatalogTab === tabItem.id;
                        return (
                          <button
                            key={tabItem.id}
                            type="button"
                            onClick={() => {
                              setPlantillasCatalogTab(tabItem.id);
                              if (tabItem.id === 'comunidad') {
                                loadSharedRoutines();
                              }
                            }}
                            className={`rounded-xl py-1.5 px-1 text-[10.5px] sm:text-[11px] transition-all bh-press cursor-pointer truncate ${
                              isTabActive
                                ? 'bg-white text-zinc-950 font-black shadow-sm'
                                : 'text-zinc-400 hover:text-white font-semibold'
                            }`}
                          >
                            {tabItem.label}
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setTemplateModalState({
                          mode: 'create',
                          id: '',
                          name: '',
                          searchQuery: '',
                          muscleFilter: 'Todos',
                          includeWarmupStretch: true,
                          exercises: [],
                        })
                      }
                      className="shrink-0 inline-flex items-center gap-1 rounded-2xl bg-white text-black hover:bg-zinc-200 px-3 py-2 text-xs font-bold bh-press cursor-pointer shadow-[0_0_20px_rgba(255,255,255,0.16)]"
                    >
                      <Plus className="h-3.5 w-3.5 stroke-[2.75]" />
                      <span>Crear</span>
                    </button>
                  </div>

                  {/* Buscador + Filtros por Días y Enfoque */}
                  <div className="space-y-2">
                    <div className="relative">
                      <Search className="h-4 w-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={plantillasSearchQuery}
                        onChange={(e) => setPlantillasSearchQuery(e.target.value)}
                        placeholder="Buscar plan o ejercicio (ej. glúteo, torso, push...)"
                        className="w-full rounded-2xl border border-white/10 bg-white/[0.04] pl-10 pr-8 py-2.5 text-xs font-medium text-white placeholder:text-zinc-500 focus:border-white/30 focus:outline-none"
                      />
                      {plantillasSearchQuery && (
                        <button
                          type="button"
                          onClick={() => setPlantillasSearchQuery('')}
                          aria-label="Limpiar búsqueda"
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    {plantillasCatalogTab === 'planes' && (
                      <div
                        style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
                        className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [&::-webkit-scrollbar]:hidden"
                      >
                        {[
                          { id: 'todos', label: 'Todos los días' },
                          { id: '3', label: '3d' },
                          { id: '4', label: '4d' },
                          { id: '5', label: '5d' },
                          { id: '6', label: '6d' },
                        ].map((chip) => {
                          const activeChip = plantillasDaysFilter === chip.id;
                          return (
                            <button
                              key={`df-${chip.id}`}
                              type="button"
                              onClick={() => setPlantillasDaysFilter(chip.id)}
                              className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-bold transition bh-press cursor-pointer ${
                                activeChip
                                  ? 'border-white bg-white text-black'
                                  : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.09]'
                              }`}
                            >
                              {chip.label}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <div
                      style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
                      className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [&::-webkit-scrollbar]:hidden"
                    >
                      {[
                        { id: 'todos', label: 'Todos' },
                        { id: 'gluteo_pierna', label: 'Mujer / Glúteo' },
                        { id: 'tren_superior', label: 'Tren Superior' },
                        { id: 'full_body', label: 'Full Body' },
                        { id: 'hipertrofia', label: 'Hipertrofia' },
                      ].map((chip) => {
                        const activeChip = plantillasFocusFilter === chip.id;
                        return (
                          <button
                            key={`ff-${chip.id}`}
                            type="button"
                            onClick={() => setPlantillasFocusFilter(chip.id)}
                            className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-bold transition bh-press cursor-pointer ${
                              activeChip
                                ? 'bh-cta-skin border-white/25 text-white'
                                : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.09]'
                            }`}
                          >
                            {chip.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {plantillasErrorMsg && (
                    <div
                      role="alert"
                      className="rounded-2xl border border-amber-500/45 bg-amber-500/15 px-3.5 py-2.5 text-xs font-bold text-amber-200 text-center animate-bh-pop"
                    >
                      ⚠️ {plantillasErrorMsg}
                    </div>
                  )}

                  {plantillasToastMsg && (
                    <div
                      role="status"
                      className="rounded-2xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2.5 text-xs font-bold text-emerald-200 text-center animate-bh-pop"
                    >
                      {plantillasToastMsg}
                    </div>
                  )}

                  {plantillasCatalogTab === 'planes' ? (
                    filteredWeeklyPlans.length === 0 ? (
                      <div className="bh-glass rounded-[24px] p-6 text-center space-y-2.5">
                        <div className="text-sm font-black text-white">
                          Sin planes que coincidan
                        </div>
                        <p className="text-xs text-zinc-400">
                          Prueba cambiando el filtro de días o enfoque, o crea tu propio plan día por día en Mi Semana.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setPlantillasSearchQuery('');
                            setPlantillasDaysFilter('todos');
                            setPlantillasFocusFilter('todos');
                          }}
                          className="rounded-full border border-white/15 bg-white/[0.06] px-4 py-1.5 text-xs font-bold text-white hover:bg-white/[0.12] cursor-pointer"
                        >
                          Limpiar filtros
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {filteredWeeklyPlans.map((plan) => {
                          const isExpanded = expandedWeeklyPlanId === plan.id;
                          const isCurrentlyApplied = CUSTOM_WEEK_DAYS.some((wd) =>
                            String(customWeekSchedule?.[wd.key] || '').startsWith(`wp-${plan.id}-`)
                          );
                          const activeDaysCount = CUSTOM_WEEK_DAYS.filter(
                            (wd) => Boolean(plan.schedule?.[wd.key])
                          ).length;

                          return (
                            <div
                              key={plan.id}
                              className={`bh-glass rounded-[24px] p-4 space-y-3 ${
                                isCurrentlyApplied ? 'border-emerald-500/40' : ''
                              }`}
                            >
                              <div className="space-y-1.5">
                                <div className="flex items-start justify-between gap-2">
                                  <h3 className="text-sm sm:text-base font-black tracking-tight text-white leading-snug">
                                    {plan.title}
                                  </h3>
                                  {isCurrentlyApplied && (
                                    <span className="shrink-0 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-black text-emerald-300">
                                      ✓ Activo
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-zinc-400 leading-relaxed">
                                  {plan.subtitle}
                                </p>
                                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                  <span className="rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-0.5 text-[10px] font-bold text-zinc-200 bh-tabular">
                                    {activeDaysCount} días / semana
                                  </span>
                                  <span className="rounded-full border border-[var(--bh-accent)]/35 bg-[rgba(var(--bh-accent-rgb),0.12)] px-2.5 py-0.5 text-[10px] font-bold text-red-200">
                                    {plan.focusLabel}
                                  </span>
                                  <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[10px] font-semibold text-zinc-300 capitalize">
                                    {plan.level}
                                  </span>
                                </div>
                              </div>

                              {/* Mini tira visual L-D */}
                              <div className="grid grid-cols-7 gap-1">
                                {CUSTOM_WEEK_DAYS.map((wd) => {
                                  const hasDay = Boolean(plan.schedule?.[wd.key]);
                                  return (
                                    <div
                                      key={`${plan.id}-${wd.key}`}
                                      className={`rounded-xl border py-1.5 text-center text-[10px] font-bold ${
                                        hasDay
                                          ? 'border-white/15 bg-white/[0.07] text-white'
                                          : 'border-white/[0.04] bg-white/[0.01] text-zinc-600'
                                      }`}
                                    >
                                      {wd.pill}
                                    </div>
                                  );
                                })}
                              </div>

                              {isExpanded && (
                                <div className="rounded-2xl border border-white/10 bg-[#07070A] p-3 space-y-2 animate-bh-pop">
                                  {CUSTOM_WEEK_DAYS.map((wd) => {
                                    const dayObj = plan.schedule?.[wd.key];
                                    const resolvedCount = Array.isArray(dayObj?.exercises)
                                      ? dayObj.exercises.length
                                      : 0;
                                    const samplePreview = Array.isArray(dayObj?.exercises)
                                      ? dayObj.exercises
                                          .map((sp, i) =>
                                            resolveExerciseWithAliases(sp, catalogForPlans, null, `${plan.id}-${wd.key}`, i).name
                                          )
                                          .slice(0, 3)
                                          .join(' · ')
                                      : '';
                                    return (
                                      <div
                                        key={`${plan.id}-det-${wd.key}`}
                                        className="flex items-start justify-between gap-2 text-xs border-b border-white/[0.05] pb-1.5 last:border-b-0 last:pb-0"
                                      >
                                        <span className="w-10 shrink-0 font-black text-zinc-400">
                                          {wd.pill}
                                        </span>
                                        {dayObj ? (
                                          <div className="min-w-0 flex-1">
                                            <div className="font-bold text-white">
                                              {dayObj.name}{' '}
                                              <span className="text-[10px] text-zinc-400 font-semibold bh-tabular">
                                                ({resolvedCount} ej.)
                                              </span>
                                            </div>
                                            <div className="text-[10px] text-zinc-400 truncate">
                                              {samplePreview}
                                            </div>
                                          </div>
                                        ) : (
                                          <span className="flex-1 text-zinc-500">Descanso</span>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              )}

                              <div className="grid grid-cols-[1fr_auto] gap-2 pt-0.5">
                                <button
                                  type="button"
                                  disabled={isSavingTemplate}
                                  onClick={() => handleApplyWeeklyPlan(plan)}
                                  className="bh-cta-skin bh-press rounded-xl py-2.5 px-3 text-xs font-black text-white inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                                >
                                  <Check className="h-3.5 w-3.5 shrink-0" />
                                  <span>
                                    {isSavingTemplate ? 'Aplicando...' : 'Aplicar Plan Semanal'}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedWeeklyPlanId((prev) =>
                                      prev === plan.id ? null : plan.id
                                    )
                                  }
                                  className="rounded-xl border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] px-3 py-2.5 text-xs font-bold text-zinc-200 bh-press cursor-pointer"
                                >
                                  {isExpanded ? 'Ocultar' : 'Ver días'}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )
                  ) : plantillasCatalogTab === 'mis' ? (
                    filteredCustomTemplates.length === 0 ? (
                      <div className="bh-glass rounded-[24px] p-6 text-center space-y-3">
                        <div className="h-10 w-10 rounded-2xl border border-white/10 bg-white/[0.04] mx-auto flex items-center justify-center text-zinc-300">
                          <Layers className="h-4 w-4" />
                        </div>
                        <div className="text-sm font-black text-white">
                          {customTemplates.length === 0
                            ? 'Aún no tienes rutinas propias'
                            : 'Sin rutinas propias con ese filtro'}
                        </div>
                        <p className="text-xs text-zinc-400 max-w-xs mx-auto">
                          Crea una desde cero con <strong className="text-white">+ Crear</strong> o aplica un <strong className="text-white">Plan Semanal</strong> completo.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {filteredCustomTemplates.map((tpl) => {
                          const exList = Array.isArray(tpl?.exercises) ? tpl.exercises : [];
                          const totalSets = exList.reduce(
                            (s, item) => s + Math.max(1, Number(item?.series ?? 4) || 4),
                            0
                          );
                          const estMins =
                            exList.length > 0 ? Math.max(20, Math.round(totalSets * 2.5)) : 20;
                          const dist = computeMuscleDistributionPct(exList, tpl?.name || '').slice(0, 3);
                          const tplTarget = {
                            source: 'template',
                            key: `tpl:${tpl.id}`,
                            templateId: tpl.id,
                            dayKey: `tpl-${tpl.id}`,
                            title: tpl.name || 'Mi Rutina',
                            exercises: exList,
                          };
                          const isMenuOpen = templateMenuOpenId === tpl.id;
                          const isAssignOpen = assignMenuTplId === tpl.id;
                          const barGradients = [
                            'from-[#DC2626] to-[#EF4444]',
                            'from-orange-500 to-amber-400',
                            'from-rose-500 to-orange-400',
                          ];

                          return (
                            <div
                              key={tpl.id}
                              className="relative bh-glass rounded-[24px] p-4 space-y-3"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 space-y-1.5">
                                  <h3 className="text-sm sm:text-base font-black tracking-tight text-white leading-snug">
                                    {tpl.name || 'Mi Rutina'}
                                  </h3>
                                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium">
                                    <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-zinc-300 bh-tabular">
                                      {exList.length} {exList.length === 1 ? 'ejercicio' : 'ejercicios'}
                                    </span>
                                    <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-zinc-400 bh-tabular">
                                      ~{estMins} min
                                    </span>
                                    {dist.map((d) => (
                                      <span
                                        key={`${tpl.id}-chip-${d.muscle}`}
                                        className="rounded-full border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 text-[10px] text-zinc-300 bh-tabular"
                                      >
                                        {d.muscle} {d.pct}%
                                      </span>
                                    ))}
                                  </div>
                                </div>

                                <div className="relative shrink-0">
                                  <button
                                    type="button"
                                    aria-label="Opciones de rutina"
                                    onClick={() =>
                                      setTemplateMenuOpenId((prev) =>
                                        prev === tpl.id ? null : tpl.id
                                      )
                                    }
                                    className="h-8 w-8 rounded-full border border-white/12 bg-white/[0.04] text-zinc-300 hover:text-white flex items-center justify-center bh-press cursor-pointer"
                                  >
                                    <MoreVertical className="h-4 w-4" />
                                  </button>
                                  {isMenuOpen && (
                                    <div className="absolute right-0 top-9 w-40 rounded-2xl border border-white/12 bg-[#14141A] shadow-2xl py-1 z-20 animate-bh-pop">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setTemplateMenuOpenId(null);
                                          setAssignMenuTplId((prev) => (prev === tpl.id ? null : tpl.id));
                                        }}
                                        className="w-full px-3 py-2 text-left text-xs font-semibold text-zinc-200 hover:bg-white/[0.06] flex items-center gap-2 cursor-pointer"
                                      >
                                        <Calendar className="h-3.5 w-3.5 text-zinc-400" />
                                        <span>Asignar a día</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteCustomTemplate(tpl.id)}
                                        className="w-full px-3 py-2 text-left text-xs font-semibold text-red-300 hover:bg-red-500/15 flex items-center gap-2 cursor-pointer"
                                      >
                                        <Trash2 className="h-3.5 w-3.5 text-red-400" />
                                        <span>Eliminar</span>
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>

                              {dist.length > 0 && (
                                <div className="h-1.5 w-full rounded-full overflow-hidden flex bg-white/[0.06] gap-[1px]">
                                  {dist.map((d, dIdx) => (
                                    <div
                                      key={`${tpl.id}-bar-${d.muscle}`}
                                      style={{ width: `${d.pct}%` }}
                                      className={`h-full rounded-full bg-gradient-to-r ${
                                        barGradients[dIdx % barGradients.length]
                                      }`}
                                    />
                                  ))}
                                </div>
                              )}

                              {/* Botones claros: Usar hoy / Editar / Compartir */}
                              <div className="grid grid-cols-3 gap-1.5 pt-0.5">
                                <button
                                  type="button"
                                  onClick={() => handleUseTemplateToday(tplTarget)}
                                  className="rounded-xl bg-white text-black hover:bg-zinc-200 py-2.5 px-2 text-xs font-bold inline-flex items-center justify-center gap-1 bh-press cursor-pointer shadow"
                                >
                                  <Play className="h-3.5 w-3.5 fill-current shrink-0" />
                                  <span className="truncate">Usar hoy</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setTemplateMenuOpenId(null);
                                    setTemplateModalState({
                                      mode: 'edit',
                                      id: tpl.id,
                                      name: tpl.name || '',
                                      searchQuery: '',
                                      muscleFilter: 'Todos',
                                      activeTab: 'selected',
                                      includeWarmupStretch: tpl.includeWarmupStretch !== false,
                                      exercises: exList.map((e) => ({ ...e })),
                                    });
                                  }}
                                  className="rounded-xl border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] py-2.5 px-2 text-xs font-bold text-white inline-flex items-center justify-center gap-1 bh-press cursor-pointer"
                                >
                                  <Pencil className="h-3.5 w-3.5 shrink-0" />
                                  <span className="truncate">Editar</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openShareCustomRoutineModal(tpl)}
                                  className="rounded-xl border border-white/12 bg-white/[0.04] hover:bg-white/[0.1] py-2.5 px-2 text-xs font-bold text-zinc-200 inline-flex items-center justify-center gap-1 bh-press cursor-pointer"
                                >
                                  <Share2 className="h-3.5 w-3.5 shrink-0 text-[var(--bh-accent-bright)]" />
                                  <span className="truncate">Compartir</span>
                                </button>
                              </div>

                              {/* Selector rápido Lun-Dom al tocar "Asignar a día" */}
                              {isAssignOpen && (
                                <div className="rounded-2xl border border-white/10 bg-[#07070A] p-2.5 space-y-2 animate-bh-pop">
                                  <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 px-1">
                                    Elige en qué día de Mi Semana hacer esta rutina:
                                  </div>
                                  <div className="grid grid-cols-7 gap-1">
                                    {CUSTOM_WEEK_DAYS.map((wd) => {
                                      const isDayAssigned =
                                        String(customWeekSchedule?.[wd.key] || '') === String(tpl.id);
                                      return (
                                        <button
                                          key={`assign-${tpl.id}-${wd.key}`}
                                          type="button"
                                          onClick={async () => {
                                            const nextSched = {
                                              ...(customWeekSchedule || {}),
                                              [wd.key]: tpl.id,
                                            };
                                            setActiveCustomTemplateId('');
                                            applyTodayOverrideWorkout(null);
                                            setEditingWeekDayKey(wd.key);
                                            setAssignMenuTplId(null);
                                            const saveRes = await persistRoutinePreferences({
                                              nextSchedule: nextSched,
                                              nextUseCustomWeek: true,
                                            });
                                            if (saveRes?.ok) {
                                              setPlantillasToastMsg(
                                                `✓ "${tpl.name}" asignada a ${wd.label} en la nube`
                                              );
                                              setTimeout(() => setPlantillasToastMsg(''), 3000);
                                            }
                                          }}
                                          className={`rounded-xl border py-1.5 text-[11px] font-bold bh-press cursor-pointer ${
                                            isDayAssigned
                                              ? 'border-[#EF4444] bg-[#EF4444]/20 text-white'
                                              : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.1] hover:text-white'
                                          }`}
                                        >
                                          {wd.pill}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )
                  ) : filteredReadyTemplates.length === 0 ? (
                    <div className="bh-glass rounded-[24px] p-6 text-center space-y-2.5">
                      <div className="text-sm font-black text-white">
                        Sin sesiones con ese filtro
                      </div>
                      <p className="text-xs text-zinc-400">
                        Limpia la búsqueda o cambia el enfoque para ver todas las sesiones listas.
                      </p>
                    </div>
                  ) : plantillasCatalogTab === 'comunidad' ? (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2 px-1">
                        <span className="text-[11px] font-semibold text-zinc-400">
                          Rutinas compartidas por coaches y atletas de {effectiveGymName || 'tu gimnasio'}
                        </span>
                        <button
                          type="button"
                          onClick={loadSharedRoutines}
                          disabled={isLoadingSharedRoutines}
                          className="h-7 w-7 rounded-full border border-white/12 bg-white/[0.04] flex items-center justify-center text-zinc-300 hover:text-white bh-press cursor-pointer shrink-0"
                          aria-label="Actualizar rutinas de la comunidad"
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${
                              isLoadingSharedRoutines ? 'animate-spin text-[var(--bh-accent-bright)]' : ''
                            }`}
                          />
                        </button>
                      </div>

                      {isLoadingSharedRoutines && filteredSharedRoutines.length === 0 ? (
                        <div className="bh-glass rounded-[24px] p-6 text-center text-xs font-semibold text-zinc-400">
                          Cargando rutinas de la comunidad...
                        </div>
                      ) : filteredSharedRoutines.length === 0 ? (
                        <div className="bh-glass rounded-[24px] p-6 text-center space-y-2.5">
                          <div className="h-10 w-10 rounded-2xl border border-white/10 bg-white/[0.04] mx-auto flex items-center justify-center text-zinc-300">
                            <Users className="h-4 w-4" />
                          </div>
                          <div className="text-sm font-black text-white">
                            {sharedRoutines.length === 0
                              ? 'Aún no hay rutinas compartidas'
                              : 'Sin rutinas compartidas con ese filtro'}
                          </div>
                          <p className="text-xs text-zinc-400 max-w-xs mx-auto">
                            Sé el primero en compartir una rutina desde <strong className="text-white">Mis Rutinas</strong> o <strong className="text-white">Mi Semana</strong>.
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {filteredSharedRoutines.map((sr) => {
                            const isCoach = String(sr.author_role || '').toLowerCase() === 'coach';
                            const isWeekly = String(sr.routine_type || '').toLowerCase() === 'weekly';
                            const copies = Math.max(0, Number(sr.copies_count) || 0);
                            const daysNum = Math.max(1, Number(sr.days_per_week) || 1);
                            const singleExCount = Array.isArray(sr.payload?.exercises)
                              ? sr.payload.exercises.length
                              : 0;
                            const isUsingThis = usingSharedRoutineId === sr.id;

                            return (
                              <div
                                key={sr.id}
                                className={`bh-glass rounded-[24px] p-4 space-y-3 ${
                                  isCoach ? 'border-amber-400/25' : ''
                                }`}
                              >
                                <div className="space-y-1.5">
                                  <div className="flex items-center justify-between gap-2 flex-wrap">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span
                                        className={`rounded-full border px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider ${
                                          isCoach
                                            ? 'border-amber-400/45 bg-amber-500/15 text-amber-200'
                                            : 'border-white/15 bg-white/[0.06] text-zinc-200'
                                        }`}
                                      >
                                        {isCoach ? 'COACH' : 'SOCIO'}
                                      </span>
                                      <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[10px] font-bold text-zinc-300 bh-tabular">
                                        {isWeekly ? `Plan ${daysNum} días` : '1 día'}
                                      </span>
                                      {sr.focus && (
                                        <span className="rounded-full border border-[var(--bh-accent)]/35 bg-[rgba(var(--bh-accent-rgb),0.12)] px-2.5 py-0.5 text-[10px] font-bold text-red-200">
                                          {sr.focus}
                                        </span>
                                      )}
                                    </div>
                                    <span className="text-[10px] font-semibold text-zinc-400 bh-tabular">
                                      {copies} {copies === 1 ? 'persona la usa' : 'personas la usan'}
                                    </span>
                                  </div>

                                  <h3 className="text-sm sm:text-base font-black tracking-tight text-white leading-snug">
                                    {sr.title}
                                  </h3>

                                  <div className="text-[11px] font-semibold text-zinc-400">
                                    Por <span className="text-zinc-200">{sr.author_name || 'Atleta'}</span>
                                    {!isWeekly && singleExCount > 0 && (
                                      <span className="bh-tabular"> · {singleExCount} ejercicios</span>
                                    )}
                                  </div>

                                  {sr.description && (
                                    <p className="text-xs text-zinc-300 leading-relaxed">
                                      {sr.description}
                                    </p>
                                  )}
                                </div>

                                {isWeekly && sr.payload?.schedule ? (
                                  <div className="grid grid-cols-7 gap-1">
                                    {CUSTOM_WEEK_DAYS.map((wd) => {
                                      const hasDay = Boolean(
                                        sr.payload.schedule?.[wd.key]?.exercises?.length
                                      );
                                      return (
                                        <div
                                          key={`${sr.id}-${wd.key}`}
                                          className={`rounded-xl border py-1.5 text-center text-[10px] font-bold ${
                                            hasDay
                                              ? 'border-white/15 bg-white/[0.07] text-white'
                                              : 'border-white/[0.04] bg-white/[0.01] text-zinc-600'
                                          }`}
                                        >
                                          {wd.pill}
                                        </div>
                                      );
                                    })}
                                  </div>
                                ) : (
                                  Array.isArray(sr.payload?.exercises) &&
                                  sr.payload.exercises.length > 0 && (
                                    <div className="text-[11px] text-zinc-400 truncate">
                                      {sr.payload.exercises
                                        .slice(0, 4)
                                        .map((e) => e?.name || e?.ejercicio || '')
                                        .filter(Boolean)
                                        .join(' · ')}
                                    </div>
                                  )
                                )}

                                <button
                                  type="button"
                                  disabled={Boolean(usingSharedRoutineId)}
                                  onClick={() => handleUseSharedRoutine(sr)}
                                  className="w-full bh-cta-skin bh-press rounded-xl py-2.5 px-3 text-xs font-black text-white inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                                >
                                  <Check className="h-3.5 w-3.5 shrink-0" />
                                  <span>{isUsingThis ? 'Aplicando...' : 'Usar rutina'}</span>
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {filteredReadyTemplates.map((readyTpl) => {
                        const exList = Array.isArray(readyTpl.exercises) ? readyTpl.exercises : [];
                        const totalSets = exList.reduce(
                          (s, item) => s + Math.max(1, Number(item?.series ?? 4) || 4),
                          0
                        );
                        const estMins =
                          readyTpl.id === 'ready-fullbody'
                            ? 45
                            : Math.max(25, Math.round(totalSets * 2.5));
                        const dist = computeMuscleDistributionPct(exList, readyTpl.name).slice(0, 3);
                        const readyTarget = {
                          source: 'template',
                          key: `ready:${readyTpl.id}`,
                          templateId: readyTpl.id,
                          dayKey: readyTpl.id,
                          title: readyTpl.name,
                          exercises: exList,
                        };
                        const alreadyCloned = customTemplates.some(
                          (c) => String(c?.sourceReadyId || '') === readyTpl.id
                        );
                        const barGradients = [
                          'from-[#DC2626] to-[#EF4444]',
                          'from-orange-500 to-amber-400',
                          'from-rose-500 to-orange-400',
                        ];

                        return (
                          <div
                            key={readyTpl.id}
                            className="bh-glass rounded-[24px] p-4 space-y-3"
                          >
                            <div className="space-y-1.5">
                              <h3 className="text-sm sm:text-base font-black tracking-tight text-white leading-snug">
                                {readyTpl.name}
                              </h3>
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium">
                                <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-zinc-300 bh-tabular">
                                  {exList.length} {exList.length === 1 ? 'ejercicio' : 'ejercicios'}
                                </span>
                                <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-zinc-400 bh-tabular">
                                  ~{estMins} min
                                </span>
                                {dist.map((d) => (
                                  <span
                                    key={`${readyTpl.id}-chip-${d.muscle}`}
                                    className="rounded-full border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 text-[10px] text-zinc-300 bh-tabular"
                                  >
                                    {d.muscle} {d.pct}%
                                  </span>
                                ))}
                              </div>
                            </div>

                            {dist.length > 0 && (
                              <div className="h-1.5 w-full rounded-full overflow-hidden flex bg-white/[0.06] gap-[1px]">
                                {dist.map((d, dIdx) => (
                                  <div
                                    key={`${readyTpl.id}-bar-${d.muscle}`}
                                    style={{ width: `${d.pct}%` }}
                                    className={`h-full rounded-full bg-gradient-to-r ${
                                      barGradients[dIdx % barGradients.length]
                                    }`}
                                  />
                                ))}
                              </div>
                            )}

                            <div className="grid grid-cols-2 gap-2 pt-0.5">
                              <button
                                type="button"
                                onClick={() => handleUseTemplateToday(readyTarget)}
                                className="rounded-xl bg-white text-black hover:bg-zinc-200 py-2.5 px-3 text-xs font-bold inline-flex items-center justify-center gap-1.5 bh-press cursor-pointer shadow"
                              >
                                <Play className="h-3.5 w-3.5 fill-current" />
                                <span>Usar hoy</span>
                              </button>
                              <button
                                type="button"
                                disabled={isSavingTemplate}
                                onClick={async () => {
                                  const cloned = {
                                    id: `tpl-${Date.now()}`,
                                    sourceReadyId: readyTpl.id,
                                    name: readyTpl.name,
                                    updatedAt: new Date().toISOString(),
                                    exercises: exList.map((item, idx) => ({
                                      ...item,
                                      uid: `TPL-EX-${Date.now()}-${idx}`,
                                    })),
                                  };
                                  const saveRes = await persistCustomTemplates([cloned, ...customTemplates]);
                                  if (saveRes?.ok) {
                                    setPlantillasToastMsg(
                                      `✓ "${readyTpl.name}" guardada en Mis Rutinas (nube)`
                                    );
                                    setTimeout(() => setPlantillasToastMsg(''), 3000);
                                  }
                                }}
                                className={`rounded-xl border py-2.5 px-3 text-xs font-bold inline-flex items-center justify-center gap-1 bh-press cursor-pointer ${
                                  alreadyCloned
                                    ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-200 hover:bg-emerald-500/20'
                                    : 'border-white/12 bg-white/[0.05] text-zinc-200 hover:bg-white/[0.1] hover:text-white'
                                }`}
                              >
                                {alreadyCloned ? (
                                  <>
                                    <Check className="h-3.5 w-3.5 shrink-0" />
                                    <span>Guardada</span>
                                  </>
                                ) : (
                                  <>
                                    <Plus className="h-3.5 w-3.5 shrink-0" />
                                    <span>Guardar</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
                  );
                })()}
              </div>
            )}

            {/* Sub-tab 3: Rangos (Silueta Anatómica Estilizada + Progreso al Siguiente Rango) */}
            {routineSubTab === 'rangos' && (() => {
              const selectedZoneData =
                muscleRankOverview.zoneRanks?.[selectedRankZone] ||
                muscleRankOverview.zoneRanks?.Pecho ||
                {
                  tierId: 'unranked',
                  rankName: 'Sin rango',
                  colorClasses: EXERCISE_RANK_TIERS[0].colorClasses,
                  estimated1RM: 0,
                  exercises: [],
                };
              const gTier = muscleRankOverview.globalTier || EXERCISE_RANK_TIERS[0];

              const resolveZoneVisual = (zoneId) => {
                const info = muscleRankOverview.zoneRanks?.[zoneId];
                const tId = String(info?.tierId || 'unranked').toLowerCase();
                let fill = '#1E202B';
                let glow = 'rgba(255,255,255,0.08)';
                let stroke = '#333748';
                if (tId.startsWith('diamond')) {
                  fill = '#A855F7';
                  glow = 'rgba(168,85,247,0.65)';
                  stroke = '#E9D5FF';
                } else if (tId.startsWith('platinum')) {
                  fill = '#38BDF8';
                  glow = 'rgba(56,189,248,0.65)';
                  stroke = '#BAE6FD';
                } else if (tId.startsWith('gold')) {
                  fill = '#FACC15';
                  glow = 'rgba(250,204,21,0.6)';
                  stroke = '#FEF08A';
                } else if (tId.startsWith('silver')) {
                  fill = '#CBD5E1';
                  glow = 'rgba(203,213,225,0.5)';
                  stroke = '#F8FAFC';
                } else if (tId.startsWith('bronze')) {
                  fill = '#F97316';
                  glow = 'rgba(249,115,22,0.55)';
                  stroke = '#FED7AA';
                }
                const isSel = selectedRankZone === zoneId;
                return {
                  fill,
                  fillOpacity: tId === 'unranked' ? 0.72 : 0.88,
                  stroke: isSel ? '#FFFFFF' : stroke,
                  strokeWidth: isSel ? 2 : 0.9,
                  style: {
                    filter:
                      tId !== 'unranked' || isSel
                        ? `drop-shadow(0 0 ${isSel ? '8px' : '5px'} ${isSel && tId === 'unranked' ? 'rgba(255,255,255,0.45)' : glow})`
                        : undefined,
                  },
                  className: 'cursor-pointer transition-all duration-200 hover:brightness-125',
                  onClick: () => setSelectedRankZone(zoneId),
                };
              };

              const zone1RM = Number(selectedZoneData?.estimated1RM || 0);
              let currentTierIdx = EXERCISE_RANK_TIERS.findIndex(
                (t) => t.id === selectedZoneData?.tierId
              );
              if (currentTierIdx < 0) currentTierIdx = 0;
              const currentZoneTier = EXERCISE_RANK_TIERS[currentTierIdx] || EXERCISE_RANK_TIERS[0];
              const nextZoneTier =
                currentTierIdx < EXERCISE_RANK_TIERS.length - 1
                  ? EXERCISE_RANK_TIERS[currentTierIdx + 1]
                  : null;
              const missing1RMKg = nextZoneTier
                ? Math.max(0.5, Number((nextZoneTier.min1RM - zone1RM).toFixed(1)))
                : 0;
              const zoneRankPct = !nextZoneTier
                ? 100
                : zone1RM <= 0
                ? 0
                : Math.min(
                    99,
                    Math.max(
                      6,
                      Math.round(
                        ((zone1RM - currentZoneTier.min1RM) /
                          Math.max(1, nextZoneTier.min1RM - currentZoneTier.min1RM)) *
                          100
                      )
                    )
                  );

              return (
                <div
                  key="rangos"
                  className={`space-y-4 ${
                    isFloatingWorkoutBarVisible ? 'pb-48' : 'pb-32'
                  } animate-[bhFadeUp_0.32s_cubic-bezier(0.16,1,0.3,1)]`}
                >
                  {/* Tarjeta Rango Global (.bh-glass rounded-[28px] p-5) */}
                  <section className="relative overflow-hidden bh-glass rounded-[28px] p-5 flex items-center justify-between gap-3">
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute -top-12 right-4 h-32 w-48 rounded-full bg-amber-500/15 blur-3xl bh-pulse-glow"
                    />
                    <div className="relative space-y-1.5">
                      <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-zinc-400">
                        RANGO GLOBAL DE FUERZA
                      </span>
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-black ${gTier.colorClasses.badge}`}
                        >
                          ◆ {gTier.name}
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-400 bh-tabular">
                        {muscleRankOverview.rankedExerciseCount > 0
                          ? `${muscleRankOverview.rankedExerciseCount} ejercicios evaluados · 1RM promedio ${muscleRankOverview.avg1RM} kg`
                          : 'Registra tus kg × reps en tus series para desbloquear tu rango muscular.'}
                      </p>
                    </div>
                    <div className="relative h-14 w-14 rounded-2xl border border-amber-400/30 bg-amber-500/12 flex items-center justify-center shrink-0 shadow-[0_0_24px_rgba(251,191,36,0.2)]">
                      <Trophy className="h-6 w-6 text-amber-400" />
                    </div>
                  </section>

                  {/* Escenario Silueta Anatómica SVG (.bh-glass rounded-[28px] p-5 + glow radial) */}
                  <section className="relative overflow-hidden bh-glass rounded-[28px] p-5 space-y-4">
                    <div className="relative grid grid-cols-2 max-w-[230px] mx-auto rounded-2xl bg-white/[0.04] border border-white/[0.08] p-1">
                      <div
                        aria-hidden="true"
                        className={`absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-xl bg-white shadow-sm transition-transform duration-300 ease-out pointer-events-none ${
                          rankBodyView === 'posterior' ? 'translate-x-full' : 'translate-x-0'
                        }`}
                      />
                      {[
                        { id: 'frontal', label: 'Frontal' },
                        { id: 'posterior', label: 'Posterior' },
                      ].map((v) => (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => {
                            setRankBodyView(v.id);
                            if (v.id === 'posterior' && selectedRankZone === 'Pecho') {
                              setSelectedRankZone('Espalda');
                            } else if (v.id === 'frontal' && selectedRankZone === 'Espalda') {
                              setSelectedRankZone('Pecho');
                            }
                          }}
                          className={`relative z-10 rounded-xl py-1.5 text-xs transition-colors bh-press cursor-pointer ${
                            rankBodyView === v.id
                              ? 'text-zinc-950 font-black'
                              : 'text-zinc-400 hover:text-white font-semibold'
                          }`}
                        >
                          {v.label}
                        </button>
                      ))}
                    </div>

                    <div className="relative flex justify-center py-1">
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 m-auto h-52 w-48 rounded-full bg-[#DC2626]/18 blur-3xl bh-pulse-glow"
                      />
                      <svg
                        viewBox="0 0 200 330"
                        className="relative z-10 w-full max-w-[225px] h-auto select-none"
                        role="img"
                        aria-label={`Silueta anatómica ${rankBodyView}`}
                      >
                        {/* Silueta atlética externa esculpida */}
                        <path
                          d="M100 12 C90 12 84 20 84 31 C84 40 89 47 93 50 L91 58 C78 62 56 67 48 79 C41 90 36 116 32 136 L26 168 C25 174 30 177 35 174 L47 140 L55 112 L59 138 C60 151 64 163 63 175 L57 224 C55 245 58 264 60 284 L62 316 L77 316 L80 264 L88 214 C92 198 96 192 100 192 C104 192 108 198 112 214 L120 264 L123 316 L138 316 L140 284 C142 264 145 245 143 224 L137 175 C136 163 140 151 141 138 L145 112 L153 140 L165 174 C170 177 175 174 174 168 L168 136 C164 116 159 90 152 79 C144 67 122 62 109 58 L107 50 C111 47 116 40 116 31 C116 20 110 12 100 12 Z"
                          fill="#101117"
                          stroke="#2A2D3B"
                          strokeWidth="1.5"
                          strokeLinejoin="round"
                        />

                        {rankBodyView === 'frontal' ? (
                          <g>
                            {/* Deltoides frontales */}
                            <path
                              d="M66 66 C56 68 48 76 47 89 C52 93 60 91 65 82 C67 77 68 71 66 66 Z"
                              {...resolveZoneVisual('Hombros')}
                            />
                            <path
                              d="M134 66 C144 68 152 76 153 89 C148 93 140 91 135 82 C133 77 132 71 134 66 Z"
                              {...resolveZoneVisual('Hombros')}
                            />

                            {/* Pectorales esculpidos */}
                            <path
                              d="M68 71 C78 68 92 71 98 78 L98 103 C84 107 70 102 65 92 C63 85 65 77 68 71 Z"
                              {...resolveZoneVisual('Pecho')}
                            />
                            <path
                              d="M132 71 C122 68 108 71 102 78 L102 103 C116 107 130 102 135 92 C137 85 135 77 132 71 Z"
                              {...resolveZoneVisual('Pecho')}
                            />

                            {/* Bíceps y antebrazos */}
                            <path
                              d="M47 93 C42 102 39 116 42 128 C47 130 53 122 55 110 C56 102 52 96 47 93 Z"
                              {...resolveZoneVisual('Brazos')}
                            />
                            <path
                              d="M153 93 C158 102 161 116 158 128 C153 130 147 122 145 110 C144 102 148 96 153 93 Z"
                              {...resolveZoneVisual('Brazos')}
                            />

                            {/* Abdomen / Core esculpido */}
                            <path
                              d="M84 108 C92 106 108 106 116 108 L113 160 C106 165 94 165 87 160 Z"
                              {...resolveZoneVisual('Core')}
                            />

                            {/* Cuádriceps atléticos */}
                            <path
                              d="M64 176 C74 174 88 180 94 192 L85 246 C75 249 65 244 61 232 C58 214 59 194 64 176 Z"
                              {...resolveZoneVisual('Piernas')}
                            />
                            <path
                              d="M136 176 C126 174 112 180 106 192 L115 246 C125 249 135 244 139 232 C142 214 141 194 136 176 Z"
                              {...resolveZoneVisual('Piernas')}
                            />
                          </g>
                        ) : (
                          <g>
                            {/* Deltoides posteriores + trapecio superior */}
                            <path
                              d="M88 57 C95 54 105 54 112 57 L124 71 C111 76 89 76 76 71 Z"
                              {...resolveZoneVisual('Hombros')}
                            />
                            <path
                              d="M66 68 C56 70 48 78 47 90 C53 93 61 90 65 82 Z"
                              {...resolveZoneVisual('Hombros')}
                            />
                            <path
                              d="M134 68 C144 70 152 78 153 90 C147 93 139 90 135 82 Z"
                              {...resolveZoneVisual('Hombros')}
                            />

                            {/* Dorsales & Espalda media en V */}
                            <path
                              d="M67 77 C79 75 93 78 99 84 L99 138 C86 135 76 125 69 109 C64 97 64 85 67 77 Z"
                              {...resolveZoneVisual('Espalda')}
                            />
                            <path
                              d="M133 77 C121 75 107 78 101 84 L101 138 C114 135 124 125 131 109 C136 97 136 85 133 77 Z"
                              {...resolveZoneVisual('Espalda')}
                            />

                            {/* Tríceps */}
                            <path
                              d="M47 93 C42 103 40 116 42 128 C48 128 53 120 55 109 C56 101 52 95 47 93 Z"
                              {...resolveZoneVisual('Brazos')}
                            />
                            <path
                              d="M153 93 C158 103 160 116 158 128 C152 128 147 120 145 109 C144 101 148 95 153 93 Z"
                              {...resolveZoneVisual('Brazos')}
                            />

                            {/* Glúteos */}
                            <path
                              d="M66 158 C76 153 90 156 97 167 C95 184 82 192 67 187 C61 180 61 167 66 158 Z"
                              {...resolveZoneVisual('Piernas')}
                            />
                            <path
                              d="M134 158 C124 153 110 156 103 167 C105 184 118 192 133 187 C139 180 139 167 134 158 Z"
                              {...resolveZoneVisual('Piernas')}
                            />

                            {/* Isquios + Gemelos */}
                            <path
                              d="M65 193 C75 195 88 195 93 200 L86 244 C76 246 66 242 62 231 Z"
                              {...resolveZoneVisual('Piernas')}
                            />
                            <path
                              d="M135 193 C125 195 112 195 107 200 L114 244 C124 246 134 242 138 231 Z"
                              {...resolveZoneVisual('Piernas')}
                            />
                            <path
                              d="M63 257 C71 255 80 258 81 268 C80 282 75 294 67 294 C62 283 61 269 63 257 Z"
                              {...resolveZoneVisual('Piernas')}
                            />
                            <path
                              d="M137 257 C129 255 120 258 119 268 C120 282 125 294 133 294 C138 283 139 269 137 257 Z"
                              {...resolveZoneVisual('Piernas')}
                            />
                          </g>
                        )}
                      </svg>
                    </div>

                    {/* Pills rápidos de selección muscular */}
                    <div className="grid grid-cols-3 gap-2">
                      {MUSCLE_RANK_ZONES.map((mz) => {
                        const isSel = selectedRankZone === mz.id;
                        const zInfo = muscleRankOverview.zoneRanks?.[mz.id];
                        return (
                          <button
                            key={mz.id}
                            type="button"
                            onClick={() => {
                              setSelectedRankZone(mz.id);
                              if (mz.id === 'Espalda') setRankBodyView('posterior');
                              else if (['Pecho', 'Core'].includes(mz.id)) setRankBodyView('frontal');
                            }}
                            className={`rounded-2xl border py-2.5 px-2 text-center bh-press cursor-pointer ${
                              isSel
                                ? 'border-white bg-white text-black font-bold shadow-[0_0_18px_rgba(255,255,255,0.22)]'
                                : 'border-white/[0.08] bg-white/[0.03] text-zinc-300 hover:bg-white/[0.07]'
                            }`}
                          >
                            <div className="text-[11px] leading-tight truncate">{mz.label}</div>
                            <div
                              className={`text-[9px] font-bold truncate mt-0.5 ${
                                isSel ? 'text-zinc-700' : zInfo?.colorClasses?.accentText || 'text-zinc-500'
                              }`}
                            >
                              {zInfo?.rankName || 'Sin rango'}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </section>

                  {/* Tarjeta de desglose del músculo seleccionado + Barra de progreso luminosa */}
                  <section className="bh-glass rounded-[28px] p-5 space-y-4">
                    <div className="text-center space-y-1.5">
                      <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-zinc-400">
                        Desglose muscular
                      </div>
                      <h3 className="text-lg font-black tracking-tight text-white">{selectedRankZone}</h3>
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-black ${selectedZoneData.colorClasses.badge}`}
                        >
                          ◆ {selectedZoneData.rankName}
                        </span>
                        <span className="rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 font-mono text-xs font-bold text-white bh-tabular">
                          {zone1RM > 0 ? `${zone1RM} kg 1RM` : 'Sin 1RM aún'}
                        </span>
                      </div>
                    </div>

                    {/* Barra de progreso luminosa hacia el siguiente rango */}
                    <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5 space-y-2 text-center">
                      <div className="text-xs font-bold text-zinc-200 bh-tabular">
                        {nextZoneTier
                          ? `${currentZoneTier.name} → ${nextZoneTier.name} · Te faltan +${missing1RMKg} kg en 1RM`
                          : `◆ Rango Máximo Alcanzado (${zone1RM} kg 1RM)`}
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-white/[0.08] overflow-hidden p-[1px]">
                        <div
                          className={`h-full rounded-full transition-all duration-500 shadow-[0_0_12px_rgba(255,255,255,0.35)] ${currentZoneTier.colorClasses.bar}`}
                          style={{ width: `${zoneRankPct}%` }}
                        />
                      </div>
                    </div>

                    {selectedZoneData.exercises.length === 0 ? (
                      <p className="text-xs text-zinc-400 text-center py-1">
                        Aún no registras marcas de peso en ejercicios de {selectedRankZone}. Completa series con kg × reps en Entrenar para calcular tu rango aquí.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {selectedZoneData.exercises.map((item) => (
                          <button
                            key={item.name}
                            type="button"
                            onClick={() =>
                              setRankSheetInfo({
                                exerciseName: item.name,
                                muscleGroup: selectedRankZone,
                                rankInfo: item.rankInfo,
                                summaryEntry: item.entry,
                              })
                            }
                            className="w-full rounded-2xl border border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.07] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left bh-press cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-white truncate">
                                {item.name}
                              </div>
                              <div className="text-[11px] font-mono text-zinc-400 mt-0.5 bh-tabular">
                                PR: {item.entry.pr_weight_kg ?? item.entry.last_weight_kg ?? 0} kg ×{' '}
                                {item.entry.pr_reps ?? item.entry.last_reps ?? 0} · 1RM{' '}
                                {item.rankInfo.estimated1RM} kg
                              </div>
                            </div>
                            <span
                              className={`shrink-0 inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-black ${item.rankInfo.colorClasses.pill}`}
                            >
                              ◆ {item.rankInfo.currentRank}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </section>
                </div>
              );
            })()}

            {/* Sub-tab 4: Mi Progreso V3.0 (Telemetría HUD unificada con .bh-glass) */}
            {routineSubTab === 'progreso' && (
              <div
                key="progreso"
                className={`space-y-4 ${
                  isFloatingWorkoutBarVisible ? 'pb-48' : 'pb-32'
                } animate-[bhFadeUp_0.32s_cubic-bezier(0.16,1,0.3,1)]`}
              >
                {attendanceStats && (() => {
                  const diasEntrenados = Number(attendanceStats.diasEntrenadosMes || 0);
                  const faltasMes = Number(attendanceStats.faltasMes || 0);
                  const diasTranscurridos = Math.max(1, diasEntrenados + faltasMes);
                  const constanciaPct = Math.min(
                    100,
                    Math.round((diasEntrenados / diasTranscurridos) * 100)
                  );
                  const checkedSet14 = new Set(attendanceStats.checkedInDates || []);
                  const closedSet14 = new Set(attendanceStats.closedDates || []);
                  const restSet14 = new Set(
                    Array.isArray(member?.diasDescanso) ? member.diasDescanso : []
                  );
                  const [ty, tm, td] = String(todayISO).split('-').map(Number);
                  const last14Bars = Array.from({ length: 14 }, (_, idx) => {
                    const offset = idx - 13;
                    const d = new Date(
                      Date.UTC(ty || 2026, (tm || 1) - 1, (td || 1) + offset, 12, 0, 0)
                    );
                    const iso = d.toISOString().slice(0, 10);
                    const status = checkedSet14.has(iso)
                      ? 'trained'
                      : closedSet14.has(iso) || restSet14.has(iso)
                      ? 'protected'
                      : 'inactive';
                    return { iso, status };
                  });

                  const sortedChecked = [...checkedSet14].sort();
                  let maxHistStreak = 0;
                  let runStreak = 0;
                  let prevIso = '';
                  sortedChecked.forEach((iso) => {
                    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return;
                    if (prevIso) {
                      const [py, pm, pd] = prevIso.split('-').map(Number);
                      const [cy, cm, cd] = iso.split('-').map(Number);
                      const diffDays = Math.round(
                        (Date.UTC(cy, cm - 1, cd) - Date.UTC(py, pm - 1, pd)) / 86400000
                      );
                      if (diffDays === 1) {
                        runStreak += 1;
                      } else {
                        let allProtected = true;
                        for (let step = 1; step < diffDays; step += 1) {
                          const gIso = new Date(Date.UTC(py, pm - 1, pd + step, 12, 0, 0))
                            .toISOString()
                            .slice(0, 10);
                          if (!closedSet14.has(gIso) && !restSet14.has(gIso)) {
                            allProtected = false;
                            break;
                          }
                        }
                        runStreak = allProtected ? runStreak + 1 : 1;
                      }
                    } else {
                      runStreak = 1;
                    }
                    if (runStreak > maxHistStreak) maxHistStreak = runStreak;
                    prevIso = iso;
                  });
                  const bestStreakValue = Math.max(
                    Number(currentStreak) || 0,
                    maxHistStreak,
                    Number(member?.best_streak ?? member?.max_streak ?? member?.rachaMaxima ?? 0) || 0
                  );
                  const todayHasCheckin =
                    checkedSet14.has(todayISO) || Boolean(member?.enPiso);
                  const isTodayProtectedRest = restSet14.has(todayISO);
                  const ringRadius = 40;
                  const ringCirc = 2 * Math.PI * ringRadius;
                  const ringOffset = ringCirc * (1 - constanciaPct / 100);

                  return (
                  <section className="relative overflow-hidden bh-glass rounded-[28px] p-5 space-y-4">
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute -top-12 left-1/4 h-28 w-52 rounded-full bg-[#EF4444]/16 blur-3xl bh-pulse-glow"
                    />

                    <div className="relative flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-zinc-300 inline-flex items-center gap-1.5">
                        <Activity className="h-3.5 w-3.5 text-[#EF4444]" />
                        <span>TELEMETRÍA DE RENDIMIENTO</span>
                      </span>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                        {attendanceStats.monthLabel}
                      </span>
                    </div>

                    {restDayFeedback && (
                      <div className="relative rounded-2xl border border-[#EF4444]/40 bg-[#EF4444]/12 px-3 py-2 text-xs font-semibold text-red-100">
                        {restDayFeedback}
                      </div>
                    )}

                    {/* Fila superior HUD: Anillo circular SVG + 3 métricas vidrio oscuro */}
                    <div className="relative flex items-center gap-4">
                      <div className="relative h-24 w-24 shrink-0 flex items-center justify-center">
                        <svg
                          viewBox="0 0 100 100"
                          className="h-24 w-24 -rotate-90 drop-shadow-[0_0_10px_rgba(239,68,68,0.45)]"
                          aria-label={`Constancia ${constanciaPct}%`}
                        >
                          <circle
                            cx="50"
                            cy="50"
                            r={ringRadius}
                            fill="none"
                            stroke="rgba(255,255,255,0.08)"
                            strokeWidth="8"
                          />
                          <circle
                            cx="50"
                            cy="50"
                            r={ringRadius}
                            fill="none"
                            stroke="#EF4444"
                            strokeWidth="8"
                            strokeLinecap="round"
                            strokeDasharray={ringCirc}
                            strokeDashoffset={ringOffset}
                          />
                        </svg>
                        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                          <span className="font-mono text-2xl font-black text-white leading-none bh-tabular">
                            {constanciaPct}%
                          </span>
                          <span className="text-[9px] font-bold uppercase tracking-wider text-zinc-400 mt-1">
                            Constancia
                          </span>
                        </div>
                      </div>

                      <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="rounded-2xl border border-[#EF4444]/40 bg-[#EF4444]/10 px-3 py-1.5 flex items-center justify-between gap-2">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-red-200">
                            Racha Activa
                          </span>
                          <span className="font-mono text-sm font-black text-white bh-tabular">
                            {currentStreak}D 🔥
                          </span>
                        </div>
                        <div className="rounded-2xl border border-white/[0.08] bg-white/[0.04] px-3 py-1.5 flex items-center justify-between gap-2">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                            Entrenos del Mes
                          </span>
                          <span className="font-mono text-sm font-black text-white bh-tabular">
                            {diasEntrenados}
                          </span>
                        </div>
                        <div className="rounded-2xl border border-white/[0.08] bg-white/[0.04] px-3 py-1.5 flex items-center justify-between gap-2">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                            Mejor Racha
                          </span>
                          <span className="font-mono text-sm font-black text-amber-300 bh-tabular">
                            {bestStreakValue}D
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Fila media: Pulso tecnológico de los últimos 14 días */}
                    <div className="relative space-y-2 pt-1 border-t border-white/[0.07]">
                      <div className="flex items-center justify-between text-[10px] font-semibold text-zinc-400">
                        <span>Últimos 14 días</span>
                        <div className="flex items-center gap-2.5">
                          <span className="inline-flex items-center gap-1">
                            <span className="h-1.5 w-1.5 rounded-full bg-[#EF4444]" /> Entreno
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <span className="h-1.5 w-1.5 rounded-full bg-amber-400" /> Protegido
                          </span>
                        </div>
                      </div>
                      <div
                        style={{ gridTemplateColumns: 'repeat(14, minmax(0, 1fr))' }}
                        className="grid gap-1.5 items-end h-8"
                      >
                        {last14Bars.map((bar) => (
                          <div
                            key={`pulse-${bar.iso}`}
                            title={`${bar.iso}`}
                            className={`w-full rounded-full transition-all ${
                              bar.status === 'trained'
                                ? 'h-8 bg-[#EF4444] shadow-[0_0_10px_rgba(239,68,68,0.7)]'
                                : bar.status === 'protected'
                                ? 'h-6 bg-amber-400/85 shadow-[0_0_8px_rgba(251,191,36,0.35)]'
                                : 'h-3.5 bg-white/[0.08]'
                            }`}
                          />
                        ))}
                      </div>
                    </div>

                    {/* Fila inferior: Proteger día de descanso (si hoy no tiene asistencia) */}
                    {onToggleRestDay && !todayHasCheckin && (
                      <button
                        type="button"
                        onClick={() => handleToggleDayRest(todayISO)}
                        className="relative w-full rounded-2xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.07] px-3.5 py-2 text-xs font-bold text-zinc-200 hover:text-white transition inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.99]"
                      >
                        <span>
                          {isTodayProtectedRest
                            ? '🛡 Quitar día de descanso protegido'
                            : '🛡 Proteger día de descanso'}
                        </span>
                      </button>
                    )}
                  </section>
                  );
                })()}

                {/* Composición Corporal y Medidas privadas (public.member_measurements) */}
                <section className="relative overflow-hidden bh-glass rounded-[28px] p-5 space-y-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-zinc-400 inline-flex items-center gap-1.5">
                        <Scale className="h-3.5 w-3.5 text-[#EF4444]" />
                        <span>COMPOSICIÓN CORPORAL</span>
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <div className="text-3xl font-black tracking-tight text-white bh-tabular">
                        {todayWeightEntry
                          ? `${todayWeightEntry.pesoKg} kg`
                          : latestWeightKg !== null
                          ? `${latestWeightKg} kg`
                          : '— kg'}
                      </div>
                      {weightDeltaPrevKg !== null && (
                        <span
                          className={`rounded-full px-2.5 py-0.5 font-mono text-xs font-extrabold border bh-tabular ${
                            weightDeltaPrevKg < 0
                              ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-300'
                              : weightDeltaPrevKg > 0
                              ? 'border-amber-500/40 bg-amber-500/12 text-amber-300'
                              : 'border-white/12 bg-white/[0.05] text-zinc-300'
                          }`}
                        >
                          {weightDeltaPrevKg > 0 ? `+${weightDeltaPrevKg}` : weightDeltaPrevKg} kg vs anterior
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-zinc-400 bh-tabular">
                      Estatura{' '}
                      <strong className="text-zinc-200">
                        {effectiveBmiHeightCm ? `${effectiveBmiHeightCm} cm` : 'Sin definir'}
                      </strong>
                      {' · '}
                      IMC{' '}
                      <strong className="text-zinc-200">{bmiValue || '—'}</strong>
                    </p>
                  </div>

                  {/* Gráfica de evolución de peso con curva suave (#EF4444) y filtro Semana / Mes / Todo */}
                  <div className="pt-2 border-t border-white/[0.06] space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-black text-white flex items-center gap-1.5">
                        <Activity className="h-3.5 w-3.5 text-[#EF4444]" /> Evolución de Peso
                      </span>
                      <div className="inline-flex rounded-2xl border border-white/[0.08] bg-white/[0.04] p-0.5 text-[11px]">
                        {[
                          { id: 'semana', label: 'Semana' },
                          { id: 'mes', label: 'Mes' },
                          { id: 'todo', label: 'Todo' },
                        ].map((opt) => (
                          <button
                            key={`wt-rng-${opt.id}`}
                            type="button"
                            onClick={() => setWeightRange(opt.id)}
                            className={`rounded-xl px-2.5 py-1 font-bold bh-press cursor-pointer ${
                              weightRange === opt.id
                                ? 'bg-white text-black shadow-xs'
                                : 'text-zinc-400 hover:text-white'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {weightHistory.length === 0 ? (
                      <p className="text-xs text-zinc-400">
                        Registra tu peso para visualizar tu tendencia privada.
                      </p>
                    ) : weightRange === 'semana' && recentWeightSeries.length < 2 && weightHistory.length >= 2 ? (
                      <div className="rounded-2xl border border-white/[0.06] bg-[#07070A]/80 p-4 text-center space-y-2.5">
                        <p className="text-xs text-zinc-300">
                          {recentWeightSeries.length === 1
                            ? `Solo tienes 1 registro esta semana (${recentWeightSeries[0].pesoKg} kg · ${formatShortDateEs(recentWeightSeries[0].fecha)}).`
                            : 'Aún no hay registros suficientes esta semana para trazar la tendencia.'}
                        </p>
                        <div className="flex items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={() => setWeightRange('mes')}
                            className="rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-[11px] font-bold text-white hover:bg-white/[0.12] bh-press cursor-pointer"
                          >
                            Ver Mes
                          </button>
                          <button
                            type="button"
                            onClick={() => setWeightRange('todo')}
                            className="rounded-full border border-[#EF4444]/50 bg-[#EF4444]/15 px-3 py-1 text-[11px] font-bold text-red-100 hover:bg-[#EF4444]/30 bh-press cursor-pointer"
                          >
                            Ver Todo
                          </button>
                        </div>
                      </div>
                    ) : recentWeightSeries.length === 0 ? (
                      <p className="text-xs text-zinc-400">
                        Sin registros en el periodo seleccionado. Prueba viendo &ldquo;Todo&rdquo;.
                      </p>
                    ) : (
                      <svg
                        viewBox="0 0 320 118"
                        className="w-full h-32 rounded-2xl border border-white/[0.06] bg-[#07070A]/80"
                        role="img"
                        aria-label="Gráfica de evolución de peso"
                      >
                        <defs>
                          <linearGradient id="bhWeightAreaGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#EF4444" stopOpacity="0.34" />
                            <stop offset="100%" stopColor="#EF4444" stopOpacity="0" />
                          </linearGradient>
                        </defs>
                        {weightChartCoords.guidesY.map((gy, gIdx) => (
                          <line
                            key={`wg-${gIdx}`}
                            x1="14"
                            y1={gy}
                            x2="306"
                            y2={gy}
                            stroke="rgba(255,255,255,0.06)"
                            strokeDasharray="3 3"
                          />
                        ))}
                        {(weightChartCoords.smoothAreaPath || weightChartCoords.areaPointsStr) && (
                          weightChartCoords.smoothAreaPath ? (
                            <path
                              fill="url(#bhWeightAreaGrad)"
                              d={weightChartCoords.smoothAreaPath}
                            />
                          ) : (
                            <polygon
                              fill="url(#bhWeightAreaGrad)"
                              points={weightChartCoords.areaPointsStr}
                            />
                          )
                        )}
                        {weightChartCoords.dots.length > 1 && (
                          weightChartCoords.smoothLinePath ? (
                            <path
                              fill="none"
                              stroke="#EF4444"
                              strokeWidth="2.5"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              d={weightChartCoords.smoothLinePath}
                            />
                          ) : (
                            <polyline
                              fill="none"
                              stroke="#EF4444"
                              strokeWidth="2.5"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              points={weightChartCoords.pointsStr}
                            />
                          )
                        )}
                        {weightChartCoords.dots.map((dot, idx) => {
                          const totalDots = weightChartCoords.dots.length;
                          const step = totalDots <= 5 ? 1 : Math.ceil((totalDots - 1) / 3);
                          const showXLabel = idx === 0 || idx === totalDots - 1 || idx % step === 0;
                          const showValLabel = totalDots <= 8 || idx === 0 || idx === totalDots - 1 || idx % 2 === 0;
                          return (
                            <g key={`${dot.fecha}-${idx}`}>
                              <circle cx={dot.x} cy={dot.y} r="3.8" fill="#EF4444" stroke="#07070A" strokeWidth="1.4" />
                              {showValLabel && (
                                <text
                                  x={dot.x}
                                  y={Math.max(11, dot.y - 7)}
                                  textAnchor="middle"
                                  fontSize="9.5"
                                  fontWeight="800"
                                  fill="#F4F4F5"
                                  fontFamily="ui-monospace, monospace"
                                >
                                  {dot.value}
                                </text>
                              )}
                              {showXLabel && (
                                <text
                                  x={dot.x}
                                  y={112}
                                  textAnchor="middle"
                                  fontSize="8.5"
                                  fontWeight="600"
                                  fill="#A1A1AA"
                                  fontFamily="Inter, system-ui, sans-serif"
                                >
                                  {dot.shortDate}
                                </text>
                              )}
                            </g>
                          );
                        })}
                      </svg>
                    )}
                  </div>

                  {/* CTA Blanco de Alto Contraste */}
                  <button
                    type="button"
                    aria-expanded={showMeasurementsForm}
                    onClick={() => setShowMeasurementsForm((prev) => !prev)}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-white text-zinc-950 hover:bg-zinc-200 active:scale-[0.98] py-3 px-4 text-xs sm:text-sm font-black transition shadow-[0_0_22px_rgba(255,255,255,0.16)] cursor-pointer"
                  >
                    <span>
                      {showMeasurementsForm ? 'Cerrar formulario' : '+ Registrar peso y medidas'}
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 transition-transform duration-200 ${
                        showMeasurementsForm ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {weightError && (
                    <div className="rounded-xl border border-red-500/60 bg-red-950/60 p-2.5 text-xs font-semibold text-red-200">
                      {weightError}
                    </div>
                  )}
                  {weightMessage && (
                    <div className="rounded-xl border border-[#DC2626]/60 bg-[#DC2626]/15 p-2.5 text-xs font-semibold text-red-100">
                      {weightMessage}
                    </div>
                  )}

                  {showMeasurementsForm && (
                  <form onSubmit={handleSaveWeight} className="space-y-3 pt-1">
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                          Peso
                        </label>
                        <div className="relative">
                          <input
                            type="number"
                            inputMode="decimal"
                            step="0.1"
                            min={25}
                            max={250}
                            maxLength={5}
                            required
                            value={weightInput}
                            onKeyDown={(e) => {
                              if (['-', '+', 'e', 'E'].includes(e.key)) e.preventDefault();
                            }}
                            onChange={(e) => {
                              setWeightError('');
                              setWeightInput(sanitizeMeasurementInput(e.target.value));
                            }}
                            placeholder="Ej. 75"
                            className="w-full rounded-xl border border-white/15 bg-[#07070A] pl-3 pr-9 py-2 text-base font-mono font-bold text-white placeholder-zinc-600"
                          />
                          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-bold text-zinc-500">
                            kg
                          </span>
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                          Estatura
                        </label>
                        <div className="relative">
                          <input
                            type="number"
                            inputMode="decimal"
                            step="0.1"
                            min={100}
                            max={230}
                            maxLength={5}
                            required
                            value={heightInput}
                            onKeyDown={(e) => {
                              if (['-', '+', 'e', 'E'].includes(e.key)) e.preventDefault();
                            }}
                            onChange={(e) => {
                              setWeightError('');
                              setHeightInput(sanitizeMeasurementInput(e.target.value));
                            }}
                            placeholder="Ej. 175"
                            className="w-full rounded-xl border border-white/15 bg-[#07070A] pl-3 pr-9 py-2 text-base font-mono text-white placeholder-zinc-600"
                          />
                          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-bold text-zinc-500">
                            cm
                          </span>
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                          Bíceps
                        </label>
                        <div className="relative">
                          <input
                            type="number"
                            inputMode="decimal"
                            step="0.1"
                            min={15}
                            max={180}
                            maxLength={5}
                            value={bicepsInput}
                            onKeyDown={(e) => {
                              if (['-', '+', 'e', 'E'].includes(e.key)) e.preventDefault();
                            }}
                            onChange={(e) => {
                              setWeightError('');
                              setBicepsInput(sanitizeMeasurementInput(e.target.value));
                            }}
                            placeholder="Ej. 36"
                            className="w-full rounded-xl border border-white/15 bg-[#07070A] pl-3 pr-9 py-2 text-base font-mono text-white placeholder-zinc-600"
                          />
                          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-bold text-zinc-500">
                            cm
                          </span>
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                          Pecho
                        </label>
                        <div className="relative">
                          <input
                            type="number"
                            inputMode="decimal"
                            step="0.1"
                            min={15}
                            max={180}
                            maxLength={5}
                            value={chestInput}
                            onKeyDown={(e) => {
                              if (['-', '+', 'e', 'E'].includes(e.key)) e.preventDefault();
                            }}
                            onChange={(e) => {
                              setWeightError('');
                              setChestInput(sanitizeMeasurementInput(e.target.value));
                            }}
                            placeholder="Ej. 102"
                            className="w-full rounded-xl border border-white/15 bg-[#07070A] pl-3 pr-9 py-2 text-base font-mono text-white placeholder-zinc-600"
                          />
                          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-bold text-zinc-500">
                            cm
                          </span>
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                          Cintura
                        </label>
                        <div className="relative">
                          <input
                            type="number"
                            inputMode="decimal"
                            step="0.1"
                            min={40}
                            max={180}
                            maxLength={5}
                            value={waistInput}
                            onKeyDown={(e) => {
                              if (['-', '+', 'e', 'E'].includes(e.key)) e.preventDefault();
                            }}
                            onChange={(e) => {
                              setWeightError('');
                              setWaistInput(sanitizeMeasurementInput(e.target.value));
                            }}
                            placeholder="Ej. 82"
                            className="w-full rounded-xl border border-white/15 bg-[#07070A] pl-3 pr-9 py-2 text-base font-mono text-white placeholder-zinc-600"
                          />
                          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-bold text-zinc-500">
                            cm
                          </span>
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                          Muslo
                        </label>
                        <div className="relative">
                          <input
                            type="number"
                            inputMode="decimal"
                            step="0.1"
                            min={15}
                            max={180}
                            maxLength={5}
                            value={thighInput}
                            onKeyDown={(e) => {
                              if (['-', '+', 'e', 'E'].includes(e.key)) e.preventDefault();
                            }}
                            onChange={(e) => {
                              setWeightError('');
                              setThighInput(sanitizeMeasurementInput(e.target.value));
                            }}
                            placeholder="Ej. 58"
                            className="w-full rounded-xl border border-white/15 bg-[#07070A] pl-3 pr-9 py-2 text-base font-mono text-white placeholder-zinc-600"
                          />
                          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-bold text-zinc-500">
                            cm
                          </span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={isSavingWeight}
                      className="w-full rounded-full bg-[#DC2626] text-white py-2.5 px-4 text-xs sm:text-sm font-black hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                    >
                      {isSavingWeight ? 'Guardando medidas...' : 'Guardar medidas'}
                    </button>
                  </form>
                  )}

                  {/* Mini-historial fechado de mediciones registradas */}
                  {normalizedRemoteMeasurements.length > 0 && (
                    <div className="pt-2 border-t border-white/[0.07] space-y-2">
                      <div className="text-[11px] font-black uppercase tracking-wider text-zinc-400">
                        Historial reciente de medidas
                      </div>
                      <div className="space-y-1.5">
                        {[...normalizedRemoteMeasurements]
                          .slice(-6)
                          .reverse()
                          .map((m, idx) => {
                            const dateTxt = formatHumanDateEs(m.fecha || m.measured_at || m.created_at);
                            const chips = [
                              m.weight_kg ? `${m.weight_kg} kg` : null,
                              m.biceps_cm ? `Bíc ${m.biceps_cm}` : null,
                              m.chest_cm ? `Pec ${m.chest_cm}` : null,
                              m.waist_cm ? `Cin ${m.waist_cm}` : null,
                              m.thigh_cm ? `Mus ${m.thigh_cm}` : null,
                            ].filter(Boolean);
                            return (
                              <div
                                key={m.id || `${m.fecha}-${idx}`}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/[0.07] bg-white/[0.025] px-3 py-2 text-[11px]"
                              >
                                <span className="font-semibold text-zinc-300">
                                  {dateTxt}
                                </span>
                                <span className="font-mono font-semibold text-zinc-400">
                                  {chips.join(' · ') || 'Registro guardado'}
                                </span>
                              </div>
                            );
                          })}
                      </div>
                    </div>
                  )}
                </section>

                {/* Nueva Tarjeta: Progreso de Fuerza (Pesos en Ejercicios) */}
                {(() => {
                  const selectedSummary =
                    strengthExercisesList.find((x) => x.name === selectedStrengthExercise) || null;
                  const normalizedStrengthRows = [...(strengthHistoryRows || [])]
                    .map((row) => {
                      const fecha = extractIsoDateKey(row?.logged_date || row?.created_at);
                      const sortTs =
                        Date.parse(row?.created_at || `${fecha}T12:00:00Z`) || 0;
                      return {
                        ...row,
                        fecha,
                        sortTs,
                        weightKg: Number(row?.weight_kg ?? 0),
                        reps: Number(row?.reps ?? 0),
                      };
                    })
                    .filter((r) => r.fecha)
                    .sort((a, b) => {
                      const byF = String(a.fecha).localeCompare(String(b.fecha));
                      if (byF !== 0) return byF;
                      return a.sortTs - b.sortTs;
                    });
                  const filteredStrengthRows = filterSeriesByRange(
                    normalizedStrengthRows,
                    strengthRange,
                    todayISO
                  );
                  const chartStrengthRows =
                    strengthRange === 'todo'
                      ? filteredStrengthRows.slice(-24)
                      : filteredStrengthRows;
                  const strengthCoords = buildAreaChartCoords(
                    chartStrengthRows,
                    'weightKg',
                    0
                  );
                  const latestRow =
                    normalizedStrengthRows.length > 0
                      ? normalizedStrengthRows[normalizedStrengthRows.length - 1]
                      : null;
                  const latestDisplay = latestRow
                    ? `${latestRow.weightKg} kg × ${latestRow.reps || selectedSummary?.lastReps || 0}`
                    : selectedSummary
                    ? `${selectedSummary.lastWeight} kg × ${selectedSummary.lastReps}`
                    : '—';
                  const prVal = selectedSummary
                    ? selectedSummary.prWeight
                    : normalizedStrengthRows.length > 0
                    ? Math.max(...normalizedStrengthRows.map((r) => r.weightKg))
                    : null;
                  const progressSeries =
                    chartStrengthRows.length >= 2 ? chartStrengthRows : normalizedStrengthRows;
                  const strengthDeltaKg =
                    progressSeries.length >= 2
                      ? Math.round(
                          (progressSeries[progressSeries.length - 1].weightKg -
                            progressSeries[0].weightKg) *
                            10
                        ) / 10
                      : null;

                  return (
                    <section className="bh-glass rounded-[28px] p-5 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 className="text-sm sm:text-base font-black text-white flex items-center gap-1.5">
                          <TrendingUp className="h-4 w-4 text-[#EF4444]" />
                          <span>Progreso de Fuerza</span>
                        </h2>
                        <div className="inline-flex rounded-2xl border border-white/[0.08] bg-white/[0.04] p-0.5 text-[11px]">
                          {[
                            { id: 'semana', label: 'Semana' },
                            { id: 'mes', label: 'Mes' },
                            { id: 'todo', label: 'Todo' },
                          ].map((opt) => (
                            <button
                              key={`str-rng-${opt.id}`}
                              type="button"
                              onClick={() => setStrengthRange(opt.id)}
                              className={`rounded-xl px-2.5 py-1 font-bold bh-press cursor-pointer ${
                                strengthRange === opt.id
                                  ? 'bg-white text-black shadow-xs'
                                  : 'text-zinc-400 hover:text-white'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {strengthExercisesList.length === 0 ? (
                        <div className="rounded-2xl border border-dashed border-white/10 bg-[#07070A]/80 p-4 text-center text-xs text-zinc-400 leading-relaxed">
                          Aún no registras pesos. Completa series con kg × reps en cualquier ejercicio de tu rutina para ver tu progreso aquí.
                        </div>
                      ) : (
                        <>
                          <div>
                            <label htmlFor="bh-strength-ex-select" className="sr-only">
                              Seleccionar ejercicio para ver progreso de fuerza
                            </label>
                            <select
                              id="bh-strength-ex-select"
                              value={selectedStrengthExercise}
                              onChange={(e) => setSelectedStrengthExercise(e.target.value)}
                              className="w-full rounded-2xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-xs sm:text-sm font-bold text-white focus:border-white/35 focus:outline-none cursor-pointer"
                            >
                              {strengthExercisesList.map((exItem) => (
                                <option key={exItem.key} value={exItem.name}>
                                  {exItem.name}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="grid grid-cols-3 gap-2 text-center">
                            <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] px-2 py-2.5">
                              <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                                Último
                              </div>
                              <div className="font-mono text-sm font-black text-white mt-0.5 bh-tabular truncate">
                                {latestDisplay}
                              </div>
                            </div>
                            <div className="rounded-2xl border border-amber-500/25 bg-amber-500/10 px-2 py-2.5">
                              <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                                Récord (PR)
                              </div>
                              <div className="font-mono text-sm font-black text-amber-200 mt-0.5 bh-tabular">
                                {prVal !== null ? `${prVal} kg` : '—'}
                              </div>
                            </div>
                            <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] px-2 py-2.5">
                              <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                                Progreso
                              </div>
                              <div
                                className={`font-mono text-sm font-black mt-0.5 bh-tabular ${
                                  strengthDeltaKg === null
                                    ? 'text-zinc-400'
                                    : strengthDeltaKg > 0
                                    ? 'text-emerald-300'
                                    : strengthDeltaKg < 0
                                    ? 'text-amber-300'
                                    : 'text-zinc-200'
                                }`}
                              >
                                {strengthDeltaKg === null
                                  ? '—'
                                  : `${strengthDeltaKg >= 0 ? `+${strengthDeltaKg}` : strengthDeltaKg} kg`}
                              </div>
                            </div>
                          </div>

                          {isLoadingStrengthHistory ? (
                            <div className="h-32 rounded-2xl border border-white/[0.06] bg-[#07070A]/80 animate-pulse flex items-center justify-center text-xs text-zinc-500">
                              Cargando historial...
                            </div>
                          ) : chartStrengthRows.length === 0 ? (
                            <div className="rounded-2xl border border-white/[0.06] bg-[#07070A]/80 p-4 text-center space-y-2">
                              <p className="text-xs text-zinc-400">
                                {normalizedStrengthRows.length > 0
                                  ? 'Sin cargas registradas en este periodo.'
                                  : 'Guarda otra sesión con peso para trazar la curva de progreso.'}
                              </p>
                              {normalizedStrengthRows.length > 0 && strengthRange !== 'todo' && (
                                <button
                                  type="button"
                                  onClick={() => setStrengthRange('todo')}
                                  className="rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-[11px] font-bold text-white hover:bg-white/[0.12] bh-press cursor-pointer"
                                >
                                  Ver Todo
                                </button>
                              )}
                            </div>
                          ) : (
                            <svg
                              viewBox="0 0 320 118"
                              className="w-full h-32 rounded-2xl border border-white/[0.06] bg-[#07070A]/80"
                              role="img"
                              aria-label={`Gráfica de progreso de fuerza para ${selectedStrengthExercise}`}
                            >
                              <defs>
                                <linearGradient id="bhStrengthAreaGrad" x1="0" y1="0" x2="0" y2="1">
                                  <stop offset="0%" stopColor="#EF4444" stopOpacity="0.34" />
                                  <stop offset="100%" stopColor="#EF4444" stopOpacity="0" />
                                </linearGradient>
                              </defs>
                              {strengthCoords.guidesY.map((gy, gIdx) => (
                                <line
                                  key={`sg-${gIdx}`}
                                  x1="14"
                                  y1={gy}
                                  x2="306"
                                  y2={gy}
                                  stroke="rgba(255,255,255,0.06)"
                                  strokeDasharray="3 3"
                                />
                              ))}
                              {(strengthCoords.smoothAreaPath || strengthCoords.areaPointsStr) && (
                                strengthCoords.smoothAreaPath ? (
                                  <path
                                    fill="url(#bhStrengthAreaGrad)"
                                    d={strengthCoords.smoothAreaPath}
                                  />
                                ) : (
                                  <polygon
                                    fill="url(#bhStrengthAreaGrad)"
                                    points={strengthCoords.areaPointsStr}
                                  />
                                )
                              )}
                              {strengthCoords.dots.length > 1 && (
                                strengthCoords.smoothLinePath ? (
                                  <path
                                    fill="none"
                                    stroke="#EF4444"
                                    strokeWidth="2.5"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    d={strengthCoords.smoothLinePath}
                                  />
                                ) : (
                                  <polyline
                                    fill="none"
                                    stroke="#EF4444"
                                    strokeWidth="2.5"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    points={strengthCoords.pointsStr}
                                  />
                                )
                              )}
                              {strengthCoords.dots.map((dot, idx) => {
                                const totalDots = strengthCoords.dots.length;
                                const step = totalDots <= 5 ? 1 : Math.ceil((totalDots - 1) / 3);
                                const showXLabel = idx === 0 || idx === totalDots - 1 || idx % step === 0;
                                const showValLabel = totalDots <= 8 || idx === 0 || idx === totalDots - 1 || idx % 2 === 0;
                                return (
                                  <g key={`sd-${dot.fecha}-${idx}`}>
                                    <circle cx={dot.x} cy={dot.y} r="3.8" fill="#EF4444" stroke="#07070A" strokeWidth="1.4" />
                                    {showValLabel && (
                                      <text
                                        x={dot.x}
                                        y={Math.max(11, dot.y - 7)}
                                        textAnchor="middle"
                                        fontSize="9.5"
                                        fontWeight="800"
                                        fill="#F4F4F5"
                                        fontFamily="ui-monospace, monospace"
                                      >
                                        {dot.value}
                                      </text>
                                    )}
                                    {showXLabel && (
                                      <text
                                        x={dot.x}
                                        y={112}
                                        textAnchor="middle"
                                        fontSize="8.5"
                                        fontWeight="600"
                                        fill="#A1A1AA"
                                        fontFamily="Inter, system-ui, sans-serif"
                                      >
                                        {dot.shortDate}
                                      </text>
                                    )}
                                  </g>
                                );
                              })}
                            </svg>
                          )}
                        </>
                      )}
                    </section>
                  );
                })()}

                {weeklySummary && (
                  <section className="bh-glass rounded-[28px] p-5 space-y-3">
                    <h2 className="text-sm font-black text-white flex items-center gap-1.5">
                      <BarChart3 className="h-4 w-4 text-[#EF4444]" /> Resumen Semanal
                    </h2>
                    <div className="grid grid-cols-3 gap-2.5 text-center">
                      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3">
                        <div className="font-mono text-2xl font-black text-white bh-tabular leading-none">
                          {weeklySummary.diasEntrenadosSemana}
                        </div>
                        <div className="mt-1.5 text-[11px] text-zinc-400 bh-tabular">Días / {weeklySummary.faltasSemana} faltas</div>
                      </div>
                      <div className="rounded-2xl border border-[#EF4444]/40 bg-[#EF4444]/15 p-3">
                        <div className="font-mono text-2xl font-black text-white bh-tabular leading-none">
                          {weeklySummary.ejerciciosHechosSemana}
                        </div>
                        <div className="mt-1.5 text-[11px] text-red-200">Hechos</div>
                      </div>
                      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3">
                        <div className="font-mono text-2xl font-black text-white bh-tabular leading-none">
                          {weeklySummary.ejerciciosSaltadosSemana}
                        </div>
                        <div className="mt-1.5 text-[11px] text-zinc-400">Saltados</div>
                      </div>
                    </div>
                  </section>
                )}
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 3: ACCESO QR (BLACK CARD WALLET V3.0) ==================== */}
        {activeTab === 'qr' && (
          <div className={`space-y-5 ${isFloatingWorkoutBarVisible ? 'pb-48' : 'pb-32'}`}>
            <div className="text-center space-y-1">
              <h1 className="text-xl font-black tracking-tight text-white">Acceso QR</h1>
              <p className="text-xs text-zinc-400">
                Escanea en recepción o presenta tu Black Card en torniquete.
              </p>
            </div>

            {/* Selector segmentado tipo Apple: Escanear QR | Mi Pase QR */}
            <div className="relative max-w-sm mx-auto grid grid-cols-2 rounded-2xl border border-white/[0.08] bg-white/[0.04] p-1 backdrop-blur-xl">
              <div
                aria-hidden="true"
                className={`absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-xl bg-white shadow-sm transition-transform duration-300 ease-out pointer-events-none ${
                  qrSubTab === 'pase' ? 'translate-x-full' : 'translate-x-0'
                }`}
              />
              <button
                type="button"
                onClick={() => {
                  setQrScanFeedback(null);
                  setScannerError('');
                  setQrSubTab('escanear');
                }}
                className={`relative z-10 rounded-xl py-2 px-3 text-xs transition-colors bh-press cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                  qrSubTab === 'escanear'
                    ? 'text-zinc-950 font-bold'
                    : 'text-zinc-400 font-medium hover:text-white'
                }`}
              >
                <Camera className="h-3.5 w-3.5" />
                Escanear QR
              </button>
              <button
                type="button"
                onClick={() => {
                  stopQrCamera();
                  setQrSubTab('pase');
                }}
                className={`relative z-10 rounded-xl py-2 px-3 text-xs transition-colors bh-press cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                  qrSubTab === 'pase'
                    ? 'text-zinc-950 font-bold'
                    : 'text-zinc-400 font-medium hover:text-white'
                }`}
              >
                <QrCode className="h-3.5 w-3.5" />
                Mi Pase QR
              </button>
            </div>

            {qrSubTab === 'escanear' ? (
              <section
                key="escanear"
                className="bh-glass rounded-[28px] p-5 space-y-4 max-w-sm mx-auto animate-[bhFadeUp_0.32s_cubic-bezier(0.16,1,0.3,1)]"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-2 w-2 rounded-full ${
                        qrCameraStatus === 'active'
                          ? 'bg-emerald-400 animate-pulse'
                          : qrCameraStatus === 'starting'
                          ? 'bg-amber-400 animate-pulse'
                          : qrCameraStatus === 'error'
                          ? 'bg-red-400'
                          : 'bg-zinc-600'
                      }`}
                    />
                    <span className="text-xs font-bold tracking-tight text-white">
                      Cámara de Check-in
                    </span>
                  </div>
                  {qrCameraStatus === 'active' && !qrScanFeedback && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => stopQrCamera()}
                        className="inline-flex items-center gap-1 rounded-full border border-white/12 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-zinc-300 hover:bg-white/10 cursor-pointer"
                      >
                        Detener
                      </button>
                      <button
                        type="button"
                        onClick={handleStartQrCamera}
                        className="inline-flex items-center gap-1 rounded-full border border-white/12 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-zinc-200 hover:bg-white/10 cursor-pointer"
                      >
                        <RefreshCw className="h-3 w-3" /> Reiniciar
                      </button>
                    </div>
                  )}
                </div>

                {qrScanFeedback ? (
                  <div className="space-y-3">
                    <div
                      role="status"
                      className={`rounded-2xl border p-4 text-xs font-bold text-center ${
                        qrScanFeedback.ok
                          ? 'border-white/15 bg-white/5 text-white'
                          : 'border-red-500/50 bg-red-950/50 text-red-200'
                      }`}
                    >
                      {qrScanFeedback.message}
                    </div>
                    <div className="flex items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setQrScanFeedback(null);
                          handleStartQrCamera();
                        }}
                        className="rounded-full bg-white px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-zinc-200 transition cursor-pointer"
                      >
                        Escanear otro QR
                      </button>
                      <button
                        type="button"
                        onClick={() => setQrSubTab('pase')}
                        className="rounded-full border border-white/12 bg-white/5 px-4 py-2 text-xs font-medium text-zinc-300 hover:text-white transition cursor-pointer"
                      >
                        Ver Mi Pase QR
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="aspect-square max-w-[290px] w-full mx-auto rounded-3xl border border-white/10 bg-[#050507] overflow-hidden relative flex items-center justify-center">
                    <div
                      id="jso-member-qr-reader"
                      className={
                        qrCameraStatus === 'active' || qrCameraStatus === 'starting'
                          ? 'w-full h-full [&_video]:w-full [&_video]:h-full [&_video]:object-cover'
                          : 'hidden'
                      }
                    />

                    {/* Esquinas sutiles de enfoque estilo escáner nativo */}
                    <span aria-hidden="true" className="pointer-events-none absolute top-4 left-4 h-6 w-6 rounded-tl-xl border-t-2 border-l-2 border-white/45" />
                    <span aria-hidden="true" className="pointer-events-none absolute top-4 right-4 h-6 w-6 rounded-tr-xl border-t-2 border-r-2 border-white/45" />
                    <span aria-hidden="true" className="pointer-events-none absolute bottom-4 left-4 h-6 w-6 rounded-bl-xl border-b-2 border-l-2 border-white/45" />
                    <span aria-hidden="true" className="pointer-events-none absolute bottom-4 right-4 h-6 w-6 rounded-br-xl border-b-2 border-r-2 border-white/45" />

                    {qrCameraStatus === 'idle' && (
                      <div className="relative z-10 flex flex-col items-center justify-center text-center px-6 space-y-4">
                        <div className="h-14 w-14 rounded-2xl border border-white/12 bg-white/[0.04] flex items-center justify-center text-zinc-200">
                          <Camera className="h-6 w-6" />
                        </div>
                        <div className="space-y-1">
                          <p className="text-xs font-semibold text-white">
                            Listo para escanear en recepción
                          </p>
                          <p className="text-[11px] text-zinc-400 leading-relaxed">
                            Toca el botón para abrir la cámara trasera de tu dispositivo.
                          </p>
                        </div>
                        <div className="flex flex-col items-center gap-2 w-full">
                          <button
                            type="button"
                            onClick={handleStartQrCamera}
                            className="inline-flex items-center justify-center gap-2 rounded-full bg-white px-5 py-2.5 text-xs font-semibold text-zinc-950 shadow-lg hover:bg-zinc-200 active:scale-95 transition cursor-pointer"
                          >
                            <Camera className="h-3.5 w-3.5" />
                            Activar cámara
                          </button>
                          <button
                            type="button"
                            onClick={() => setQrSubTab('pase')}
                            className="text-[11px] font-medium text-zinc-400 hover:text-white transition py-1 cursor-pointer"
                          >
                            Ver Mi Pase QR
                          </button>
                        </div>
                      </div>
                    )}

                    {qrCameraStatus === 'starting' && (
                      <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2.5 bg-[#050507]/85 backdrop-blur-sm">
                        <RefreshCw className="h-6 w-6 text-white animate-spin" />
                        <span className="text-xs font-semibold text-zinc-200">
                          Iniciando cámara...
                        </span>
                      </div>
                    )}

                    {qrCameraStatus === 'error' && (
                      <div className="relative z-10 flex flex-col items-center justify-center text-center px-5 space-y-3">
                        <div className="h-11 w-11 rounded-2xl border border-red-500/35 bg-red-500/10 flex items-center justify-center text-red-300">
                          <AlertTriangle className="h-5 w-5" />
                        </div>
                        <p className="text-xs font-medium text-zinc-200 leading-relaxed">
                          {scannerError}
                        </p>
                        <div className="flex flex-wrap items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={handleStartQrCamera}
                            className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-zinc-200 transition cursor-pointer"
                          >
                            <RefreshCw className="h-3.5 w-3.5" /> Reintentar
                          </button>
                          <button
                            type="button"
                            onClick={() => setQrSubTab('pase')}
                            className="rounded-full border border-white/12 bg-white/5 px-4 py-2 text-xs font-medium text-zinc-300 hover:text-white transition cursor-pointer"
                          >
                            Ver Mi Pase QR
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {scannerStatus && qrCameraStatus === 'active' && !scannerError && !qrScanFeedback && (
                  <p className="text-center text-xs text-zinc-400">{scannerStatus}</p>
                )}
              </section>
            ) : (
              <section
                key="pase"
                className="bh-black-card rounded-[32px] p-6 space-y-5 relative overflow-hidden max-w-sm mx-auto animate-[bhFadeUp_0.32s_cubic-bezier(0.16,1,0.3,1)]"
              >
                {/* Destello metálico diagonal sutil */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-0 w-28 bg-gradient-to-r from-transparent via-white/[0.08] to-transparent bh-sheen"
                />

                {/* Cabecera: Marca grabada en platino/blanco + ACCESO ACTIVO */}
                <div className="relative flex items-center justify-between gap-2 pb-3.5 border-b border-white/[0.08]">
                  <span className="text-xs font-black uppercase tracking-[0.22em] bg-gradient-to-r from-white via-zinc-200 to-zinc-400 bg-clip-text text-transparent truncate">
                    {effectiveGymName || 'BLACK HORSE'}
                  </span>

                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[10px] font-black uppercase tracking-wider border shrink-0 ${
                      isExpired
                        ? 'border-red-500/50 bg-red-500/15 text-red-200'
                        : isExpiring
                        ? 'border-amber-500/50 bg-amber-500/15 text-amber-200'
                        : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full animate-pulse ${
                        isExpired
                          ? 'bg-red-400'
                          : isExpiring
                          ? 'bg-amber-400'
                          : 'bg-emerald-400'
                      }`}
                    />
                    {isExpired ? 'PASE VENCIDO' : isExpiring ? 'POR VENCER' : 'ACCESO ACTIVO'}
                  </span>
                </div>

                {/* Centro: QR en marco blanco puro con halo sutil de la skin activa detrás */}
                <div className="relative flex justify-center py-1">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 m-auto h-52 w-52 rounded-full bg-[rgba(var(--bh-accent-rgb),0.26)] blur-3xl bh-pulse-glow"
                  />
                  <div className="relative bg-white p-4 rounded-2xl shadow-[0_0_35px_rgba(255,255,255,0.08)] flex flex-col items-center justify-center">
                    <svg
                      viewBox={`0 0 ${(qrMatrix.length || 25) + 4} ${(qrMatrix.length || 25) + 4}`}
                      className="w-56 h-56 sm:w-60 sm:h-60"
                      role="img"
                      aria-label={`Código QR de acceso para ${member?.nombre || 'Socio'}`}
                      shapeRendering="crispEdges"
                    >
                      <rect
                        x="0"
                        y="0"
                        width={(qrMatrix.length || 25) + 4}
                        height={(qrMatrix.length || 25) + 4}
                        fill="#FFFFFF"
                      />
                      {qrMatrix.map((row, rIdx) =>
                        row.map((dark, cIdx) =>
                          dark ? (
                            <rect
                              key={`${rIdx}-${cIdx}`}
                              x={cIdx + 2}
                              y={rIdx + 2}
                              width="1"
                              height="1"
                              fill="#09090B"
                            />
                          ) : null
                        )
                      )}
                    </svg>
                    <div className="mt-2 text-[11px] font-mono font-bold text-zinc-900 tracking-wider bh-tabular">
                      {memberDisplayCodeLine}
                    </div>
                  </div>
                </div>

                {/* Pie: datos tipo grabado láser (Nombre completo en mayúsculas, FOLIO y VIGENCIA) */}
                <div className="relative space-y-3 pt-1">
                  <div className="flex items-center gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] px-3.5 py-2.5">
                    {member?.fotoUrl ? (
                      <SafeImage
                        src={member.fotoUrl}
                        fallbackLabel={member?.nombre}
                        className="h-10 w-10 rounded-full ring-1 ring-white/25 shrink-0 object-cover"
                      />
                    ) : (
                      <div className="h-10 w-10 rounded-full bg-white/[0.08] ring-1 ring-white/25 flex items-center justify-center font-black text-xs text-white shrink-0">
                        {firstName.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="bh-kicker text-zinc-500">TITULAR</div>
                      <div className="text-xs sm:text-sm font-black uppercase tracking-wide text-white truncate">
                        {member?.nombre}
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-0.5 text-[10px] font-semibold text-zinc-300 truncate max-w-[110px]">
                      {activeMemberPlanName}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 text-xs">
                    <div className="min-w-0">
                      <div className="bh-kicker text-zinc-500">FOLIO</div>
                      <div className="font-mono font-bold text-white mt-1 truncate bh-tabular">
                        {memberCodeLabel || memberDisplayCodeLine}
                      </div>
                    </div>
                    <div className="text-right min-w-0">
                      <div className="bh-kicker text-zinc-500">VIGENCIA</div>
                      <div className="font-semibold text-white mt-1 truncate bh-tabular">
                        {formatReadableDateEs(member?.fechaVencimiento)}
                      </div>
                    </div>
                  </div>

                  <p className="text-center text-[11px] text-zinc-400 flex items-center justify-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5 text-zinc-300 shrink-0" />
                    <span>Presenta este pase en recepción o torniquete</span>
                  </p>
                </div>
              </section>
            )}
          </div>
        )}

        {/* ==================== TAB 4: COMUNIDAD (SALÓN DE LA FAMA V3.5) ==================== */}
        {activeTab === 'comunidad' && (
          <div className={`space-y-5 ${isFloatingWorkoutBarVisible ? 'pb-48' : 'pb-32'}`}>
            {/* Nivel Superior: Switch segmentado limpio Salón de la Fama | Muro del Día */}
            <div className="bh-glass rounded-2xl p-1 grid grid-cols-2 gap-1 text-xs">
              <button
                type="button"
                onClick={() => setCommunityTabMode('ranking')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 transition-all bh-press cursor-pointer ${
                  communityTabMode === 'ranking'
                    ? 'bh-glass-gold text-amber-200 font-bold'
                    : 'font-semibold text-zinc-400 hover:text-white'
                }`}
              >
                <Trophy className="h-3.5 w-3.5 shrink-0" />
                <span>Salón de la Fama</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setCommunityTabMode('muro');
                  loadWorkoutWall();
                }}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 transition-all bh-press cursor-pointer ${
                  communityTabMode === 'muro'
                    ? 'bg-white/15 border border-white/20 text-white font-bold shadow-sm'
                    : 'font-semibold text-zinc-400 hover:text-white'
                }`}
              >
                <Flame className="h-3.5 w-3.5 shrink-0" />
                <span className="bh-tabular">
                  Muro del Día ({
                    workoutWallSessions.filter((s) => getMexicoDateString(s.completed_at) === todayISO).length +
                    communityPosts.filter((p) => getMexicoDateString(p.created_at) === todayISO).length
                  })
                </span>
              </button>
            </div>

            {communityTabMode === 'muro' ? (
              renderWorkoutWallSection({ compactForInicio: false })
            ) : (
              <div key="ranking" className="space-y-5 animate-[bhFadeUp_0.32s_cubic-bezier(0.16,1,0.3,1)]">
                {/* Título Centrado Dorado Metálico + Nivel Inferior: Este Mes | Histórico */}
                <div className="flex flex-col items-center gap-3 pt-0.5">
                  <h1 className="text-center text-xl sm:text-2xl font-black tracking-tight flex items-center justify-center gap-2">
                    <Trophy className="h-5 w-5 text-amber-400 shrink-0 drop-shadow-[0_0_8px_rgba(251,191,36,0.45)]" />
                    <span className="bg-gradient-to-b from-amber-200 via-amber-400 to-amber-600 bg-clip-text text-transparent">
                      Salón de la Fama
                    </span>
                  </h1>

                  <div className="bh-glass rounded-full p-1 grid grid-cols-2 gap-1 w-60 text-xs">
                    <button
                      type="button"
                      onClick={() => setCommunityScope('mes')}
                      className={`rounded-full px-3 py-1.5 transition-all bh-press cursor-pointer ${
                        communityScope === 'mes'
                          ? 'bh-glass-gold text-amber-200 font-bold'
                          : 'font-semibold text-zinc-400 hover:text-white'
                      }`}
                    >
                      Este Mes
                    </button>
                    <button
                      type="button"
                      onClick={() => setCommunityScope('historico')}
                      className={`rounded-full px-3 py-1.5 transition-all bh-press cursor-pointer ${
                        communityScope === 'historico'
                          ? 'bh-glass-gold text-amber-200 font-bold'
                          : 'font-semibold text-zinc-400 hover:text-white'
                      }`}
                    >
                      Histórico
                    </button>
                  </div>
                </div>

                {/* Banner del Gran Sorteo Top 100 */}
                <StreakRouletteWidget {...streakRouletteWidgetProps} />

                {pendingSeasonVouchers.length > 0 && (
                  <div className="bh-glass-gold rounded-[28px] p-4 space-y-1.5">
                    {pendingSeasonVouchers.map((v) => (
                      <div key={v.id} className="flex items-start gap-2.5 text-xs">
                        <Gift className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <div className="font-bold text-amber-200">
                            Vale de Proteína Top 10 pendiente — preséntalo en recepción
                          </div>
                          <div className="text-[11px] text-amber-100/80 bh-tabular">
                            Temporada {v.season_code || 'T01'} · Puesto #{v.rank_position || 1} ·{' '}
                            {v.reward_label || 'Vale de Proteína — Top 10 Temporada'}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {communityScope === 'historico' ? (() => {
                  const finishedHistory = Array.isArray(rouletteSelection?.finishedHistory)
                    ? rouletteSelection.finishedHistory
                    : [];
                  const historicActiveRecords = (communityRanking?.ranking || []).filter(
                    (row) => Number(row?.streakDays || 0) > 0
                  );

                  return (
                    <div className="space-y-5">
                      {/* Salón de Campeones (Tarjetas doradas de colección) */}
                      <section className="bh-glass-gold rounded-[28px] p-5 space-y-3.5">
                        <div className="flex flex-col items-center text-center gap-1.5">
                          <span className="bh-kicker text-amber-300 inline-flex items-center gap-1.5">
                            <Crown className="h-4 w-4 text-amber-400" />
                            <span>Salón de Campeones</span>
                          </span>
                          <span className="rounded-full border border-amber-400/35 bg-amber-500/15 px-3 py-0.5 font-mono text-[10px] font-bold text-amber-200 bh-tabular">
                            {finishedHistory.length}{' '}
                            {finishedHistory.length === 1 ? 'temporada cerrada' : 'temporadas cerradas'}
                          </span>
                        </div>

                        {finishedHistory.length === 0 ? (
                          <div className="rounded-2xl border border-amber-500/25 bg-black/45 p-4 text-center text-xs text-amber-100/85 leading-relaxed">
                            Temporada 01 en curso · Los campeones quedarán inmortalizados aquí al cierre
                          </div>
                        ) : (
                          <div className="space-y-3">
                            {finishedHistory.map((season, sIdx) => {
                              const sTag = normalizeSeasonLabel(season?.season_label, sIdx + 1);
                              return (
                                <div
                                  key={season.id || `champ-${sIdx}`}
                                  className="relative overflow-hidden bh-glass-gold rounded-2xl p-4 space-y-2 text-center"
                                >
                                  <div
                                    aria-hidden="true"
                                    className="pointer-events-none absolute inset-y-0 left-0 w-24 bg-gradient-to-r from-transparent via-amber-200/[0.09] to-transparent bh-sheen"
                                  />
                                  <div className="relative flex items-center justify-center gap-2">
                                    <span className="rounded-full border border-amber-400/50 bg-amber-400/20 px-2.5 py-0.5 font-mono text-[10px] font-black text-amber-200 bh-tabular">
                                      {sTag}
                                    </span>
                                    <span className="text-[11px] font-semibold text-amber-100/80 truncate">
                                      {season?.prize_name || `Premio ${sTag}`}
                                    </span>
                                  </div>
                                  <div className="relative space-y-1 text-xs">
                                    <div className="font-bold text-amber-200">
                                      👑 Campeón #1:{' '}
                                      <strong className="text-white">
                                        {season?.rank1_winner_name || 'Por definir'}
                                      </strong>
                                    </div>
                                    <div className="font-semibold text-zinc-200">
                                      🎟 Ganador Sorteo:{' '}
                                      <strong className="text-amber-300">
                                        {season?.winner_name || 'Sin ganador registrado'}
                                      </strong>
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </section>

                      {/* Récords Históricos de Racha (> 0d) */}
                      <section className="space-y-3">
                        <div className="flex items-center justify-between px-1">
                          <span className="bh-kicker text-zinc-300 inline-flex items-center gap-1.5">
                            <Flame className="h-3.5 w-3.5 text-amber-400" />
                            <span>Récords Históricos</span>
                          </span>
                          <span className="text-[11px] text-zinc-400 bh-tabular">
                            {historicActiveRecords.length} atletas
                          </span>
                        </div>

                        {historicActiveRecords.length === 0 ? (
                          <div className="bh-glass rounded-2xl px-4 py-6 text-xs text-zinc-400 text-center">
                            Aún no hay récords históricos de racha registrados.
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {historicActiveRecords.map((row, rIdx) => (
                              <div
                                key={`hist-rec-${row.memberId}`}
                                className={`bh-glass rounded-2xl px-4 py-3 flex items-center justify-between gap-2.5 ${
                                  row.isCurrentMember
                                    ? 'border-amber-400/50 shadow-[0_0_20px_rgba(251,191,36,0.16)]'
                                    : ''
                                }`}
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <span className="font-mono text-xs font-bold text-zinc-500 w-7 text-center shrink-0 bh-tabular">
                                    #{rIdx + 1}
                                  </span>
                                  {row.fotoUrl ? (
                                    <SafeImage
                                      src={row.fotoUrl}
                                      fallbackLabel={row.nombre}
                                      className="h-9 w-9 rounded-full ring-1 ring-white/15 shrink-0 object-cover"
                                    />
                                  ) : (
                                    <div className="h-9 w-9 rounded-full bg-zinc-800 ring-1 ring-white/15 flex items-center justify-center font-bold text-xs text-white shrink-0">
                                      {getFirstName(row.nombre).slice(0, 2).toUpperCase()}
                                    </div>
                                  )}
                                  <div className="min-w-0">
                                    <div className="text-xs sm:text-sm font-semibold text-white truncate">
                                      {row.nombre}
                                      {row.isCurrentMember && (
                                        <span className="ml-1.5 text-[10px] font-bold text-amber-300 uppercase">
                                          (Tú)
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[11px] text-zinc-400 bh-tabular">
                                      {row.totalVisitas} asistencias totales
                                    </div>
                                  </div>
                                </div>

                                <div className="rounded-full border border-amber-400/35 bg-amber-500/12 px-2.5 py-1 text-xs font-black text-amber-200 shrink-0 bh-tabular">
                                  🔥 {row.streakDays}d
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </section>
                    </div>
                  );
                })() : (() => {
                  const monthActiveTop3 = top3.filter((item) => Number(item?.streakDays || 0) > 0);
                  const activeTop100 = rouletteEligibleParticipants.filter(
                    (p) => Number(p?.streak || 0) > 0
                  );
                  const restTop100Rows =
                    monthActiveTop3.length > 0
                      ? activeTop100.slice(monthActiveTop3.length)
                      : activeTop100;
                  return (
                    <>
                      {/* Podio Top 3 Arquitectónico (iluminación volumétrica) */}
                      {monthActiveTop3.length > 0 && (
                        <section className="relative overflow-hidden bh-glass rounded-[28px] p-5">
                          <div
                            aria-hidden="true"
                            className="bh-volumetric-gold absolute -top-6 left-1/2 -translate-x-1/2 h-56 w-64"
                          />
                          <div className="relative grid grid-cols-3 gap-2.5 items-end pt-3">
                            {[
                              {
                                entry: monthActiveTop3[1],
                                rank: 2,
                                medal: 'Plata',
                                haloBg: 'bg-slate-300/20',
                                ring: 'border-slate-300/80 shadow-[0_0_18px_rgba(226,232,240,0.3)]',
                                badge: 'bg-slate-200 text-zinc-950',
                                pedestalCls:
                                  'border border-slate-300/25 border-t-2 border-t-slate-300/80 bg-gradient-to-b from-slate-300/15 via-white/[0.03] to-transparent',
                                streakCls: 'text-slate-200',
                                heightCls: 'h-24',
                                delayMs: '90ms',
                              },
                              {
                                entry: monthActiveTop3[0],
                                rank: 1,
                                medal: 'Oro',
                                haloBg: 'bg-amber-400/35',
                                ring: 'border-amber-400 shadow-[0_0_28px_rgba(251,191,36,0.55)]',
                                badge: 'bg-amber-400 text-zinc-950',
                                pedestalCls: 'bh-glass-gold border-t-2 border-t-amber-300',
                                streakCls: 'text-amber-300 font-black',
                                heightCls: 'h-32',
                                delayMs: '0ms',
                              },
                              {
                                entry: monthActiveTop3[2],
                                rank: 3,
                                medal: 'Bronce',
                                haloBg: 'bg-amber-600/22',
                                ring: 'border-amber-600/80 shadow-[0_0_18px_rgba(217,119,6,0.32)]',
                                badge: 'bg-amber-700 text-white',
                                pedestalCls:
                                  'border border-amber-600/30 border-t-2 border-t-amber-600/80 bg-gradient-to-b from-amber-700/20 via-white/[0.03] to-transparent',
                                streakCls: 'text-amber-500',
                                heightCls: 'h-20',
                                delayMs: '170ms',
                              },
                            ].map((slot) => {
                              const item = slot.entry;
                              if (!item) {
                                return (
                                  <div key={`podium-empty-${slot.rank}`} className="text-center opacity-25">
                                    <div className={`rounded-t-2xl border border-white/[0.06] bg-white/[0.02] ${slot.heightCls}`} />
                                  </div>
                                );
                              }
                              const shortName = getFirstName(item.nombre);
                              const isSelf = Boolean(item.isCurrentMember);
                              return (
                                <div
                                  key={item.memberId}
                                  style={{ animationDelay: slot.delayMs }}
                                  className="animate-bh-podium flex flex-col items-center text-center min-w-0"
                                >
                                  {slot.rank === 1 && (
                                    <Crown className="h-5 w-5 text-amber-400 mb-1 animate-float drop-shadow-[0_0_10px_rgba(251,191,36,0.75)]" />
                                  )}
                                  <div className="relative mb-2">
                                    <span
                                      aria-hidden="true"
                                      className={`pointer-events-none absolute -inset-2 rounded-full blur-md ${slot.haloBg}`}
                                    />
                                    {item.fotoUrl ? (
                                      <SafeImage
                                        src={item.fotoUrl}
                                        fallbackLabel={item.nombre}
                                        className={`relative h-12 w-12 sm:h-14 sm:w-14 rounded-full border-2 ${slot.ring} object-cover ${
                                          isSelf ? 'ring-2 ring-amber-300/80 ring-offset-2 ring-offset-[#0B0B0F]' : ''
                                        }`}
                                      />
                                    ) : (
                                      <div
                                        className={`relative h-12 w-12 sm:h-14 sm:w-14 rounded-full border-2 ${slot.ring} bg-zinc-900 flex items-center justify-center font-black text-sm text-white ${
                                          isSelf ? 'ring-2 ring-amber-300/80 ring-offset-2 ring-offset-[#0B0B0F]' : ''
                                        }`}
                                      >
                                        {shortName.slice(0, 2).toUpperCase()}
                                      </div>
                                    )}
                                    <span
                                      className={`absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full px-1.5 py-0.2 text-[10px] font-black shadow bh-tabular ${slot.badge}`}
                                    >
                                      #{slot.rank}
                                    </span>
                                  </div>
                                  <div
                                    className={`text-xs font-bold truncate max-w-full px-1 ${
                                      isSelf ? 'text-amber-300' : 'text-white'
                                    }`}
                                  >
                                    {isSelf ? `${shortName} (Tú)` : shortName}
                                  </div>
                                  <div className={`inline-flex items-center gap-0.5 text-[11px] font-bold mb-2 bh-tabular ${slot.streakCls}`}>
                                    <span>🔥 {item.streakDays}d</span>
                                  </div>
                                  <div
                                    className={`relative w-full overflow-hidden rounded-t-2xl backdrop-blur-xl ${
                                      isSelf ? 'ring-1 ring-amber-400/50' : ''
                                    } ${slot.pedestalCls} flex flex-col items-center justify-center gap-0.5 ${slot.heightCls}`}
                                  >
                                    <span
                                      aria-hidden="true"
                                      className="text-4xl font-black text-white/[0.1] leading-none select-none bh-tabular"
                                    >
                                      {slot.rank}
                                    </span>
                                    <span className="bh-kicker text-zinc-300">
                                      {slot.medal}
                                    </span>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </section>
                      )}

                      {/* Ranking Top 100 (#4, #5, #6... filtrando > 0d) */}
                      <section className="space-y-3">
                        <div className="flex items-center justify-between px-1">
                          <span className="bh-kicker text-zinc-300 inline-flex items-center gap-1.5">
                            <Users className="h-3.5 w-3.5 text-amber-400" />
                            <span>Ranking Top 100</span>
                          </span>
                          <span className="rounded-full border border-amber-400/35 bg-amber-500/10 px-2.5 py-0.5 font-mono text-[10px] font-bold text-amber-300 bh-tabular">
                            {activeTop100.length} / 100
                          </span>
                        </div>

                        {activeTop100.length === 0 ? (
                          <div className="bh-glass rounded-2xl px-4 py-6 text-xs text-zinc-400 text-center">
                            Aún no hay socios clasificados con racha activa este mes. Registra tu asistencia con huella para entrar al Top 100.
                          </div>
                        ) : restTop100Rows.length === 0 ? (
                          <div className="bh-glass rounded-2xl px-4 py-4 text-xs text-zinc-400 text-center">
                            Todos los atletas clasificados este mes están en el Podio superior.
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {restTop100Rows.map((p, idx) => {
                              const isSelf = member?.id && String(p.id) === String(member.id);
                              const displayRank = p.rank || monthActiveTop3.length + idx + 1;
                              return (
                                <div
                                  key={`top100-row-${p.id || idx}`}
                                  className={`bh-glass rounded-2xl px-4 py-3 flex items-center justify-between gap-2.5 ${
                                    isSelf
                                      ? 'border-amber-400/55 shadow-[0_0_22px_rgba(251,191,36,0.18)]'
                                      : ''
                                  }`}
                                >
                                  <div className="flex items-center gap-3 min-w-0">
                                    <span className="font-mono text-xs font-bold text-zinc-500 w-7 text-center shrink-0 bh-tabular">
                                      #{displayRank}
                                    </span>
                                    {p.fotoUrl ? (
                                      <SafeImage
                                        src={p.fotoUrl}
                                        fallbackLabel={p.nombre}
                                        className="h-9 w-9 rounded-full ring-1 ring-white/15 shrink-0 object-cover"
                                      />
                                    ) : (
                                      <div className="h-9 w-9 rounded-full bg-zinc-800 ring-1 ring-white/15 flex items-center justify-center font-bold text-xs text-white shrink-0">
                                        {getFirstName(p.nombre).slice(0, 2).toUpperCase()}
                                      </div>
                                    )}
                                    <div className="min-w-0">
                                      <div className="text-xs sm:text-sm font-semibold text-white truncate">
                                        {p.nombre}
                                        {isSelf && (
                                          <span className="ml-1.5 text-[10px] font-bold text-amber-300 uppercase">
                                            (Tú)
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-[11px] text-zinc-400 bh-tabular">
                                        {p.diasMes || 0}{' '}
                                        {Number(p.diasMes || 0) === 1 ? 'entreno' : 'entrenos'} este mes
                                      </div>
                                    </div>
                                  </div>

                                  <div className="rounded-full border border-amber-400/35 bg-amber-500/12 px-2.5 py-1 text-xs font-black text-amber-200 shrink-0 bh-tabular">
                                    🔥 {p.streak}d
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </section>
                    </>
                  );
                })()}

                {/* Tarjeta fija de Tu Posición */}
                <section className="bh-glass-gold rounded-[28px] p-5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-11 w-11 rounded-2xl bg-gradient-to-br from-amber-300 to-amber-500 text-zinc-950 font-mono font-black text-sm flex items-center justify-center shrink-0 bh-tabular shadow">
                      #{myPosition.rank}
                    </div>
                    <div className="min-w-0">
                      <div className="bh-kicker text-amber-300">
                        Tu posición en {effectiveGymName}
                      </div>
                      <div className="text-xs text-zinc-200 mt-1">
                        {myPosition.rank === 1
                          ? '¡Lideras el Salón de la Fama! Mantén tu constancia.'
                          : !myPosition.inTop10 && myPosition.daysToTop10 > 0
                          ? `Te falta(n) ${myPosition.daysToTop10} día(s) de racha para entrar al Top 10.`
                          : `Te falta(n) ${myPosition.daysToNextRank} día(s) para superar a ${getFirstName(myPosition.nextTargetName)}.`}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono text-base font-black text-amber-300 bh-tabular">
                      🔥 {myPosition.streakDays ?? currentStreak}d
                    </div>
                    <div className="text-[10px] text-zinc-400 bh-tabular">de {myPosition.totalMembers}</div>
                  </div>
                </section>
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 5: PERFIL ==================== */}
        {activeTab === 'perfil' && (
          <div className={`space-y-5 ${isFloatingWorkoutBarVisible ? 'pb-48' : 'pb-32'}`}>
            {/* Cabecera Hero de Identidad (Centrada + KPIs simétricos) */}
            {(() => {
              const rawJoinDate = String(
                member?.fechaInicioGym || member?.createdAt || member?.created_at || ''
              ).slice(0, 10);
              const joinYear = /^\d{4}/.test(rawJoinDate)
                ? rawJoinDate.slice(0, 4)
                : todayISO.slice(0, 4);
              const expReadable = member?.fechaVencimiento
                ? formatReadableDateEs(member.fechaVencimiento)
                : 'Sin vigencia';
              const bestPerfilStreak = Math.max(
                Number(currentStreak) || 0,
                Number(member?.best_streak ?? member?.max_streak ?? member?.rachaMaxima ?? 0) || 0,
                Number(myPosition?.streakDays || 0)
              );
              const totalPerfilWorkouts = Math.max(
                Number(myPosition?.totalVisitas || 0),
                Array.isArray(attendanceStats?.checkedInDates)
                  ? attendanceStats.checkedInDates.length
                  : 0,
                Number(attendanceStats?.diasEntrenadosMes ?? 0)
              );

              return (
                <section
                  className={`relative overflow-hidden rounded-[28px] p-5 text-center space-y-4 ${
                    activeVipSkinTheme ? `border ${activeVipSkinTheme.cardClass}` : 'bh-glass'
                  }`}
                >
                  <div
                    aria-hidden="true"
                    className={`pointer-events-none absolute -top-16 left-1/2 -translate-x-1/2 h-44 w-60 rounded-full blur-3xl bh-pulse-glow ${
                      resolvedSkinKey === 'gold_champion'
                        ? 'bg-amber-400/25'
                        : resolvedSkinKey === 'obsidian_vip'
                        ? 'bg-slate-300/25'
                        : resolvedSkinKey === 'blood_crimson'
                        ? 'bg-[#E10600]/30'
                        : resolvedSkinKey === 'black_horse_pro'
                        ? 'bg-white/20'
                        : 'bg-[#94A3B8]/20'
                    }`}
                  />
                  <div className="relative flex flex-col items-center">
                    <button
                      type="button"
                      onClick={() => avatarFileInputRef.current?.click()}
                      disabled={isUploadingAvatar}
                      title="Cambiar foto de perfil"
                      className="relative group cursor-pointer focus:outline-none bh-press"
                    >
                      <span
                        aria-hidden="true"
                        className={`pointer-events-none absolute -inset-2 rounded-full blur-xl opacity-50 ${
                          resolvedSkinKey === 'gold_champion'
                            ? 'bg-amber-400/40'
                            : resolvedSkinKey === 'obsidian_vip'
                            ? 'bg-slate-300/35'
                            : resolvedSkinKey === 'blood_crimson'
                            ? 'bg-red-500/45'
                            : resolvedSkinKey === 'black_horse_pro'
                            ? 'bg-white/30'
                            : 'bg-slate-400/25'
                        }`}
                      />
                      {member?.fotoUrl ? (
                        <SafeImage
                          src={member.fotoUrl}
                          fallbackLabel={member?.nombre}
                          className={`relative h-24 w-24 rounded-full object-cover ${
                            activeVipSkinTheme
                              ? activeVipSkinTheme.avatarRingClass
                              : 'border-2 border-white/20 group-hover:border-white/50 shadow-[0_0_25px_rgba(255,255,255,0.14)]'
                          }`}
                        />
                      ) : (
                        <div
                          className={`relative h-24 w-24 rounded-full flex items-center justify-center font-black text-2xl text-white ${
                            activeVipSkinTheme
                              ? `${activeVipSkinTheme.avatarBgClass} ${activeVipSkinTheme.avatarRingClass}`
                              : 'bg-[#121218] border-2 border-white/20'
                          }`}
                        >
                          {firstName.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      {isSeasonChampion ? (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute -top-1 -right-1 rounded-full bg-[#050507] p-1.5 border border-amber-400 shadow"
                        >
                          <Crown className="h-3.5 w-3.5 text-amber-400 fill-amber-400" />
                        </span>
                      ) : null}
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute bottom-0 right-0 rounded-full bg-[#050507] p-1.5 border border-white/25 text-zinc-200 shadow"
                      >
                        <Camera
                          className={`h-3.5 w-3.5 ${
                            isUploadingAvatar ? 'animate-spin text-[#DC2626]' : ''
                          }`}
                        />
                      </span>
                    </button>

                    {avatarUploadMsg && (
                      <div className="mt-2 text-[11px] font-semibold text-red-200">
                        {avatarUploadMsg}
                      </div>
                    )}

                    <h1
                      className={`mt-4 text-2xl font-black tracking-tight leading-tight ${
                        activeVipSkinTheme ? activeVipSkinTheme.nameClass : 'text-white'
                      }`}
                    >
                      {member?.nombre}
                    </h1>

                    {/* Pill de estado centrado */}
                    <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[10px] font-black uppercase tracking-wider bh-tabular ${
                          isExpired
                            ? 'border-red-500/45 bg-red-500/15 text-red-200'
                            : isExpiring
                            ? 'border-amber-500/45 bg-amber-500/15 text-amber-200'
                            : 'border-emerald-500/40 bg-emerald-500/12 text-emerald-300'
                        }`}
                      >
                        {isExpired
                          ? `SOCIO VENCIDO · ${expReadable}`
                          : `SOCIO ACTIVO · Vence ${expReadable}`}
                      </span>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                          activeVipSkinTheme
                            ? activeVipSkinTheme.pillClass
                            : 'bg-white/[0.04] border-white/12 text-zinc-300'
                        }`}
                      >
                        <Award className="h-3 w-3 text-[#DC2626]" /> {member?.objetivo || 'Fitness'} ·{' '}
                        {member?.nivel || 'Intermedio'} · Desde {joinYear}
                      </span>
                      {activeVipSkinTheme && !isSeasonChampion && (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${activeVipSkinTheme.badgeClass}`}
                        >
                          {activeVipSkinTheme.badgeIcon} {activeVipSkinTheme.label}
                        </span>
                      )}
                      {isSeasonChampion && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/50 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-200">
                          <Crown className="h-3 w-3 text-amber-400 fill-amber-400" /> Campeón{' '}
                          {championSeasons.join(' · ')}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Bento de 3 stats perfectamente alineado */}
                  <div className="relative grid grid-cols-3 gap-2.5 pt-1">
                    <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] px-2 py-3.5 flex flex-col items-center justify-center text-center">
                      <div className="text-xl font-black text-white bh-tabular leading-none">
                        🔥{currentStreak}d
                      </div>
                      <div className="mt-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-400">
                        Racha Actual
                      </div>
                    </div>
                    <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] px-2 py-3.5 flex flex-col items-center justify-center text-center">
                      <div className="text-xl font-black text-amber-300 bh-tabular leading-none">
                        {bestPerfilStreak}d
                      </div>
                      <div className="mt-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-400">
                        Mejor Racha
                      </div>
                    </div>
                    <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] px-2 py-3.5 flex flex-col items-center justify-center text-center">
                      <div className="text-xl font-black text-white bh-tabular leading-none">
                        {totalPerfilWorkouts}
                      </div>
                      <div className="mt-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-400">
                        Total Entrenos
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setAthleticStep(1);
                      setAthleticWizardOpen(true);
                    }}
                    className="relative w-full rounded-2xl border border-white/15 bg-white/[0.06] hover:bg-white/[0.11] px-5 py-2.5 text-xs font-bold text-white bh-press cursor-pointer"
                  >
                    Editar perfil deportivo
                  </button>
                </section>
              );
            })()}

            {/* Barra de 4 Accesos Rápidos */}
            <section
              aria-label="Accesos rápidos de perfil"
              className="rounded-3xl border border-white/10 bg-[#0B0B0F]/95 backdrop-blur-md p-2 grid grid-cols-4 gap-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
            >
              {[
                {
                  label: 'Pase QR',
                  icon: QrCode,
                  onClick: () => {
                    setQrSubTab('pase');
                    setActiveTab('qr');
                  },
                },
                {
                  label: 'Mi Plan',
                  icon: Dumbbell,
                  onClick: () => {
                    setRoutineSubTab('entrenar');
                    setActiveTab('rutinas');
                  },
                },
                {
                  label: 'Progreso',
                  icon: BarChart3,
                  onClick: () => {
                    setRoutineSubTab('progreso');
                    setActiveTab('rutinas');
                  },
                },
                {
                  label: 'Comunidad',
                  icon: Trophy,
                  onClick: () => setActiveTab('comunidad'),
                },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.label}
                    type="button"
                    onClick={item.onClick}
                    className="flex flex-col items-center justify-center rounded-2xl px-1 py-2.5 text-center hover:bg-white/[0.05] active:scale-95 transition cursor-pointer"
                  >
                    <Icon className="h-5 w-5 text-zinc-200" />
                    <span className="text-[11px] font-semibold text-zinc-300 mt-1.5">
                      {item.label}
                    </span>
                  </button>
                );
              })}
            </section>

            {pendingSeasonVouchers.length > 0 && (
              <section className="rounded-3xl border border-amber-400/35 bg-gradient-to-r from-amber-950/45 via-[#14100B]/90 to-[#0B0B0F]/90 p-5 space-y-2 shadow-[0_0_24px_-12px_rgba(245,158,11,0.35)]">
                {pendingSeasonVouchers.map((v) => (
                  <div key={`prof-v-${v.id}`} className="flex items-start gap-2.5 text-xs">
                    <Gift className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="font-bold text-amber-200">
                        Vale de Proteína Top 10 pendiente — preséntalo en recepción
                      </div>
                      <div className="text-[11px] text-amber-100/80">
                        Temporada {v.season_code || 'T01'} · Puesto #{v.rank_position || 1} ·{' '}
                        {v.reward_label || 'Vale de Proteína — Top 10 Temporada'}
                      </div>
                    </div>
                  </div>
                ))}
              </section>
            )}

            {/* Selector de Skins VIP (con Clásico + catálogo completo desbloqueadas y bloqueadas) */}
            {(() => {
              const rawUnlocked = Array.isArray(member?.unlocked_skins)
                ? member.unlocked_skins.map((s) => String(s || '').trim()).filter(Boolean)
                : [];
              const unlockedSet = new Set(['default', ...rawUnlocked]);
              const activeSkinRaw = String(member?.active_skin || '').trim();
              const normalizedActiveSkin = !activeSkinRaw || /^default$/i.test(activeSkinRaw) ? 'default' : activeSkinRaw;

              const skinVisualMeta = {
                default: {
                  swatch: 'from-zinc-700 via-zinc-900 to-black border-white/25',
                  cardBg: 'from-zinc-800/45 via-zinc-900/80 to-black/95 border-white/15',
                  req: 'Estándar',
                  label: 'Clásico',
                },
                gold_champion: {
                  swatch: 'from-amber-300 via-amber-500 to-yellow-900 border-amber-300/80 shadow-[0_0_12px_rgba(251,191,36,0.45)]',
                  cardBg: 'from-amber-500/25 via-amber-900/20 to-[#0B0B0F] border-amber-400/45 shadow-[0_0_24px_-8px_rgba(251,191,36,0.45)]',
                  req: 'Campeón Top 1',
                  label: 'Gold Champion',
                },
                obsidian_vip: {
                  swatch: 'from-slate-200 via-slate-500 to-zinc-950 border-slate-200/70 shadow-[0_0_12px_rgba(226,232,240,0.3)]',
                  cardBg: 'from-slate-300/20 via-slate-700/15 to-[#090A0E] border-slate-300/40 shadow-[0_0_24px_-8px_rgba(226,232,240,0.35)]',
                  req: 'Top 100 VIP',
                  label: 'Obsidian VIP',
                },
                blood_crimson: {
                  swatch: 'from-red-400 via-[#E10600] to-red-950 border-red-400/80 shadow-[0_0_12px_rgba(225,6,0,0.5)]',
                  cardBg: 'from-[#E10600]/30 via-red-950/30 to-[#0B090A] border-red-500/45 shadow-[0_0_24px_-8px_rgba(225,6,0,0.45)]',
                  req: 'Racha Elite',
                  label: 'Blood Crimson',
                },
                black_horse_pro: {
                  swatch: 'from-white via-zinc-600 to-[#E10600] border-white/60 shadow-[0_0_12px_rgba(255,255,255,0.28)]',
                  cardBg: 'from-white/15 via-zinc-800/35 to-[#16080A] border-white/30 shadow-[0_0_24px_-8px_rgba(255,255,255,0.25)]',
                  req: 'Socio Pro',
                  label: 'Black Horse Pro',
                },
              };

              const baseCatalog = [
                { id: 'default', label: 'Clásico', badge: '⚡' },
                ...VIP_SKINS_OPTIONS,
              ];
              rawUnlocked.forEach((skId) => {
                if (/^default$/i.test(skId)) return;
                if (!baseCatalog.some((c) => c.id === skId)) {
                  baseCatalog.push({
                    id: skId,
                    label: skId
                      .replace(/[_-]+/g, ' ')
                      .replace(/\b\w/g, (ch) => ch.toUpperCase()),
                    badge: '✨',
                  });
                }
              });

              return (
                <section className="bh-glass rounded-[28px] p-5 space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-black uppercase tracking-[0.16em] text-amber-300 flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5" /> Skins VIP
                    </span>
                    <span className="text-[11px] text-zinc-400 bh-tabular">
                      {unlockedSet.size} / {baseCatalog.length} desbloqueadas
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    {baseCatalog.map((opt) => {
                      const meta = skinVisualMeta[opt.id] || {
                        swatch: 'from-amber-400 via-red-600 to-zinc-900 border-white/30',
                        cardBg: 'from-amber-500/20 via-zinc-900/60 to-black border-white/25',
                        req: 'Premio VIP',
                        label: opt.label,
                      };
                      const isUnlocked = unlockedSet.has(opt.id);
                      const isSelected = normalizedActiveSkin === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={isUpdatingSkin || !isUnlocked}
                          onClick={() => {
                            if (!isUnlocked) return;
                            handleSelectVipSkin(opt.id === 'default' ? '' : isSelected ? '' : opt.id);
                          }}
                          className={`relative overflow-hidden rounded-2xl border bg-gradient-to-br p-3.5 text-left flex flex-col justify-between gap-2.5 min-h-[86px] bh-press ${
                            meta.cardBg
                          } ${
                            isSelected
                              ? 'ring-2 ring-amber-400/80 ring-offset-2 ring-offset-[#050507] cursor-pointer'
                              : isUnlocked
                              ? 'hover:brightness-110 cursor-pointer'
                              : 'opacity-55 grayscale-[35%] cursor-not-allowed'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              aria-hidden="true"
                              className={`h-6 w-6 rounded-lg border bg-gradient-to-br shrink-0 ${meta.swatch}`}
                            />
                            {isSelected ? (
                              <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[9px] font-black uppercase text-zinc-950 shadow">
                                ✓ Activa
                              </span>
                            ) : !isUnlocked ? (
                              <Lock className="h-3.5 w-3.5 text-zinc-300 shrink-0" />
                            ) : null}
                          </div>

                          <div className="min-w-0">
                            <div
                              className={`text-xs font-black tracking-tight truncate ${
                                isSelected ? 'text-amber-200' : 'text-white'
                              }`}
                            >
                              {meta.label}
                            </div>
                            <div className="text-[10px] text-zinc-300/80 truncate mt-0.5">
                              {isUnlocked ? (isSelected ? 'Equipada ahora' : 'Tocar para usar') : meta.req}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              );
            })()}

            {/* Sección unificada de datos y ajustes estilo iOS (.bh-glass divide-y) */}
            <section className="bh-glass rounded-[28px] overflow-hidden divide-y divide-white/[0.06]">
              {/* Bloque 1: Cuenta y Membresía */}
              <div>
                <div className="px-5 py-3.5 flex items-center justify-between">
                  <h2 className="text-[11px] font-black uppercase tracking-[0.16em] text-zinc-400">
                    Cuenta y Membresía
                  </h2>
                </div>
                <div className="divide-y divide-white/[0.06] text-xs">
                  <div className="px-5 py-3 flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-2 text-zinc-400 shrink-0">
                      <Phone className="h-3.5 w-3.5 text-zinc-400" /> Teléfono
                    </span>
                    <span className="font-mono font-semibold text-white truncate bh-tabular">
                      {member?.telefono || 'Sin registrar'}
                    </span>
                  </div>
                  <div className="px-5 py-3 flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-2 text-zinc-400 shrink-0">
                      <Calendar className="h-3.5 w-3.5 text-zinc-400" /> Inscripción
                    </span>
                    <span className="font-semibold text-white truncate bh-tabular">
                      {formatReadableDateEs(member?.fechaInicioGym || member?.createdAt?.slice(0, 10))}
                    </span>
                  </div>
                  <div className="px-5 py-3 flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-2 text-zinc-400 shrink-0">
                      <UserCheck className="h-3.5 w-3.5 text-zinc-400" /> Coach Asignado
                    </span>
                    <span className="font-semibold text-white truncate">{coachNombre}</span>
                  </div>
                  <div className="px-5 py-3 flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-2 text-zinc-400 shrink-0">
                      <CreditCard className="h-3.5 w-3.5 text-zinc-400" /> Plan
                    </span>
                    <span className="font-semibold text-white text-right truncate bh-tabular">
                      {activeMemberPlanName} · {formatReadableDateEs(member?.fechaVencimiento)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Bloque 2: Mi Perfil Deportivo y Semáforo de Lesiones */}
              <div className="p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-[11px] font-black uppercase tracking-[0.16em] text-zinc-300 flex items-center gap-1.5">
                    <HeartPulse className="h-3.5 w-3.5 text-[#DC2626]" /> Mi Perfil Deportivo
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      setAthleticStep(1);
                      setAthleticWizardOpen(true);
                    }}
                    className="rounded-full bg-white px-3.5 py-1 text-[11px] font-bold text-black hover:bg-zinc-200 bh-press cursor-pointer"
                  >
                    Editar
                  </button>
                </div>
                <div className="divide-y divide-white/[0.06] rounded-2xl border border-white/[0.08] bg-white/[0.02] text-xs">
                  <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                    <span className="text-zinc-400">Disciplina</span>
                    <span className="font-semibold text-white text-right">
                      {getDisciplineLabel(athleticProfile.discipline, athleticProfile.subGoal)}
                    </span>
                  </div>
                  <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                    <span className="text-zinc-400">Edad y Nivel</span>
                    <span className="font-semibold text-white text-right bh-tabular">
                      {athleticProfile.age} años ·{' '}
                      {athleticProfile.experienceLevel === 'beginner'
                        ? 'Principiante'
                        : athleticProfile.experienceLevel === 'advanced'
                        ? 'Avanzado'
                        : 'Intermedio'}
                    </span>
                  </div>
                </div>
                <div
                  className={`rounded-2xl border px-3.5 py-2.5 text-xs font-medium flex items-center justify-between gap-2 ${
                    athleticProfile.injuryZone === 'none'
                      ? 'border-white/[0.08] bg-white/[0.03] text-zinc-300'
                      : athleticProfile.injurySeverity === 'acute'
                      ? 'border-[#DC2626]/55 bg-[#DC2626]/15 text-red-100'
                      : 'border-amber-500/35 bg-amber-950/30 text-amber-100'
                  }`}
                >
                  <span>Semáforo de Lesiones</span>
                  <span className="font-semibold text-right">
                    {athleticProfile.injuryZone === 'none'
                      ? 'Sin lesiones'
                      : `${
                          athleticProfile.injurySeverity === 'acute'
                            ? '🔴 Aguda'
                            : athleticProfile.injurySeverity === 'recovery'
                            ? '🟠 Recuperación'
                            : '🟡 Leve'
                        } · ${getInjuryZoneLabel(athleticProfile.injuryZone)}`}
                  </span>
                </div>
              </div>

              {/* Bloque 3: Peso y Medidas */}
              <div className="p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-[11px] font-black uppercase tracking-[0.16em] text-zinc-300 flex items-center gap-1.5">
                    <Scale className="h-3.5 w-3.5 text-[#DC2626]" /> Peso y Medidas
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('rutinas');
                      setRoutineSubTab('progreso');
                    }}
                    className="text-[11px] font-semibold text-zinc-300 hover:text-white bh-press cursor-pointer"
                  >
                    Editar en Mi Progreso →
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  {[
                    {
                      label: 'Peso',
                      val:
                        latestMeasurementEntry?.weight_kg ?? latestWeightKg
                          ? `${latestMeasurementEntry?.weight_kg ?? latestWeightKg} kg`
                          : '—',
                    },
                    {
                      label: 'Estatura',
                      val:
                        latestMeasurementEntry?.height_cm ?? member?.estaturaCm
                          ? `${latestMeasurementEntry?.height_cm ?? member?.estaturaCm} cm`
                          : '—',
                    },
                    {
                      label: 'Bíceps',
                      val: latestMeasurementEntry?.biceps_cm
                        ? `${latestMeasurementEntry.biceps_cm} cm`
                        : '—',
                    },
                    {
                      label: 'Pecho',
                      val: latestMeasurementEntry?.chest_cm
                        ? `${latestMeasurementEntry.chest_cm} cm`
                        : '—',
                    },
                    {
                      label: 'Cintura',
                      val: latestMeasurementEntry?.waist_cm
                        ? `${latestMeasurementEntry.waist_cm} cm`
                        : '—',
                    },
                    {
                      label: 'Muslo',
                      val: latestMeasurementEntry?.thigh_cm
                        ? `${latestMeasurementEntry.thigh_cm} cm`
                        : '—',
                    },
                  ].map((stat) => (
                    <div
                      key={stat.label}
                      className="rounded-2xl border border-white/[0.08] bg-white/[0.03] px-2.5 py-2.5"
                    >
                      <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                        {stat.label}
                      </div>
                      <div className="mt-0.5 text-xs font-bold text-white bh-tabular">
                        {stat.val}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Bloque 4: Últimas asistencias */}
              <div>
                <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/[0.06]">
                  <h2 className="text-[11px] font-black uppercase tracking-[0.16em] text-zinc-300 flex items-center gap-1.5">
                    <CalendarCheck className="h-3.5 w-3.5 text-[#DC2626]" /> Últimas asistencias
                  </h2>
                  <span className="text-[11px] text-zinc-500 bh-tabular">
                    {memberRecentAttendances.length} registros
                  </span>
                </div>

                {memberRecentAttendances.length === 0 ? (
                  <div className="px-5 py-4 text-xs text-zinc-400">
                    Todavía no tienes entradas registradas en este ciclo. Presenta tu huella o Acceso QR en recepción.
                  </div>
                ) : (
                  <div className="divide-y divide-white/[0.06]">
                    {memberRecentAttendances.map((att) => (
                      <div
                        key={att.id}
                        className="px-5 py-3 flex items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <div className="font-semibold text-white bh-tabular">
                            {formatReadableDateEs(att.fecha)} · {att.hora}
                          </div>
                          <div className="text-[11px] text-zinc-500">{att.metodo}</div>
                        </div>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase border ${
                            att.permitido
                              ? 'bg-white/[0.05] text-zinc-200 border-white/15'
                              : 'bg-red-500/10 text-red-300 border-red-500/35'
                          }`}
                        >
                          {att.permitido ? 'Acceso OK' : 'Denegado'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Bloque 5: Quejas y Sugerencias */}
              <div className="p-5 space-y-3.5">
                <div>
                  <h2 className="text-[11px] font-black uppercase tracking-[0.16em] text-zinc-300 flex items-center gap-1.5">
                    <MessageSquare className="h-3.5 w-3.5 text-[#E10600]" /> Quejas y Sugerencias
                  </h2>
                  <p className="text-xs text-zinc-400 mt-1">
                    Ayúdanos a mejorar el gimnasio. Tu mensaje llega directo a Administración.
                  </p>
                </div>

                {feedbackStatusMsg && (
                  <div className="rounded-2xl border border-[#DC2626]/40 bg-[#DC2626]/10 px-3.5 py-2.5 text-xs font-semibold text-red-200">
                    {feedbackStatusMsg}
                  </div>
                )}
                {feedbackErrorMsg && (
                  <div className="rounded-2xl border border-red-500/45 bg-red-950/50 px-3.5 py-2.5 text-xs font-semibold text-red-200">
                    {feedbackErrorMsg}
                  </div>
                )}

                <form onSubmit={handleSubmitMemberFeedback} className="space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    {['Sugerencia', 'Queja'].map((tipo) => {
                      const selected = feedbackCategory === tipo;
                      return (
                        <button
                          key={tipo}
                          type="button"
                          onClick={() => setFeedbackCategory(tipo)}
                          className={`rounded-2xl border px-3 py-2 text-xs font-semibold bh-press cursor-pointer ${
                            selected
                              ? 'border-white bg-white text-black font-bold'
                              : 'border-white/12 bg-white/[0.03] text-zinc-300 hover:text-white'
                          }`}
                        >
                          {tipo}
                        </button>
                      );
                    })}
                  </div>

                  <label className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] px-3.5 py-2.5 cursor-pointer">
                    <span className="text-xs font-medium text-zinc-200">
                      Enviar de forma anónima
                    </span>
                    <input
                      type="checkbox"
                      checked={feedbackAnonymous}
                      onChange={(e) => setFeedbackAnonymous(e.target.checked)}
                      className="h-4 w-4 accent-[#E10600] cursor-pointer"
                    />
                  </label>

                  <textarea
                    rows={3}
                    value={feedbackMessage}
                    onChange={(e) => setFeedbackMessage(e.target.value)}
                    placeholder={`Escribe tu ${feedbackCategory.toLowerCase()} para Administración...`}
                    className="w-full rounded-2xl border border-white/12 bg-[#050507] px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:border-white/35 focus:outline-none"
                  />

                  <button
                    type="submit"
                    disabled={isSubmittingFeedback}
                    className="w-full rounded-2xl bg-white py-3 px-4 text-xs sm:text-sm font-bold text-black hover:bg-zinc-200 disabled:opacity-50 bh-press inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {isSubmittingFeedback ? 'Enviando...' : `Enviar ${feedbackCategory}`}
                  </button>
                </form>
              </div>
            </section>

            <button
              type="button"
              onClick={handleLogout}
              className="w-full rounded-2xl border border-red-500/35 bg-red-950/35 py-3.5 text-sm font-semibold text-red-200 hover:bg-red-900/50 bh-press inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogOut className="h-4 w-4" /> Cerrar sesión
            </button>
          </div>
        )}

        {/* ==================== TAB 6 (SOLO COACH): MIS ALUMNOS EN /mi-gym ==================== */}
        {activeTab === 'alumnos' && isCoachMember && (
          <div className="space-y-4">
            {!coachSelectedStudentId ? (
              <>
                <section className="rounded-3xl border border-zinc-800 bg-[#141417] p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h1 className="text-lg font-black text-white flex items-center gap-2">
                        <Users className="h-5 w-5 text-[#DC2626]" /> Mis Alumnos
                      </h1>
                      <p className="text-xs text-zinc-400">
                        Solicitudes de coaching, ficha clínica, lesiones y rutinas personalizadas.
                      </p>
                    </div>
                    <span className="rounded-xl border border-[#DC2626]/50 bg-[#DC2626]/15 px-2.5 py-1 font-mono text-xs font-black text-white">
                      {coachStudentsList.length}
                    </span>
                  </div>

                  <input
                    type="text"
                    value={coachStudentSearch}
                    onChange={(e) => setCoachStudentSearch(e.target.value)}
                    placeholder="Buscar alumno por nombre o teléfono..."
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:border-[#DC2626] focus:outline-none"
                  />
                </section>

                {/* Solicitudes abiertas hacia el Coach */}
                {(remoteFrequencyRequests || []).filter(
                  (r) => String(r?.status || r?.estado || 'pendiente').toLowerCase() === 'pendiente'
                ).length > 0 && (
                  <section className="rounded-3xl border border-[#DC2626]/50 bg-[#141417] p-4 space-y-2.5">
                    <div className="text-xs font-black uppercase tracking-wider text-red-300 flex items-center gap-1.5">
                      <BellRing className="h-3.5 w-3.5 text-[#DC2626]" /> Solicitudes pendientes
                    </div>
                    {(remoteFrequencyRequests || [])
                      .filter(
                        (r) =>
                          String(r?.status || r?.estado || 'pendiente').toLowerCase() === 'pendiente'
                      )
                      .slice(0, 6)
                      .map((req) => {
                        const targetStudent =
                          coachStudentsList.find(
                            (m) => String(m.id) === String(req.member_id || req.memberId)
                          ) ||
                          effectiveMembersList.find(
                            (m) => String(m.id) === String(req.member_id || req.memberId)
                          );
                        return (
                          <div
                            key={req.id}
                            className="rounded-2xl border border-zinc-800 bg-zinc-900/75 p-3 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-black text-white truncate">
                                {req.member_name || targetStudent?.nombre || 'Socio'}
                              </div>
                              <div className="text-[11px] text-zinc-400 truncate">
                                {req.request_type || 'Asesoría'}
                                {req.notes ? ` · "${req.notes}"` : ''}
                              </div>
                            </div>
                            {targetStudent && (
                              <button
                                type="button"
                                onClick={() => openCoachStudentDetail(targetStudent)}
                                className="rounded-xl bg-[#DC2626] px-3 py-1.5 text-[11px] font-black text-white hover:bg-red-700 shrink-0 cursor-pointer"
                              >
                                Ver Ficha
                              </button>
                            )}
                          </div>
                        );
                      })}
                  </section>
                )}

                {/* Lista de alumnos */}
                <section className="space-y-2.5">
                  {coachStudentsList.length === 0 ? (
                    <div className="rounded-3xl border border-zinc-800 bg-[#141417] p-5 text-center text-xs text-zinc-400">
                      Aún no tienes socios asignados con tu `coach_id` ni solicitudes dirigidas a ti.
                    </div>
                  ) : (
                    coachStudentsList
                      .filter((st) => {
                        const q = normalizeText(coachStudentSearch);
                        if (!q) return true;
                        return (
                          normalizeText(st.nombre || st.name).includes(q) ||
                          normalizePhone(st.telefono || st.phone).includes(q)
                        );
                      })
                      .map((st) => {
                        const prof = resolveSafeAthleticProfile(st);
                        const lastMeas = studentMeasurementsMap[st.id];
                        const hasCustom = Boolean(st?.routine?.manualCoachRoutine && st?.routine?.days?.length);
                        return (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => openCoachStudentDetail(st)}
                            className="w-full text-left rounded-3xl border border-zinc-800 bg-[#141417] hover:border-[#DC2626]/60 p-4 space-y-2 transition cursor-pointer"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-sm font-black text-white truncate">
                                  {st.nombre || st.name}
                                </div>
                                <div className="text-[11px] text-zinc-400">
                                  {prof.age} años · {getDisciplineLabel(prof.discipline, prof.subGoal)}
                                </div>
                              </div>
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase shrink-0 ${
                                  hasCustom
                                    ? 'bg-[#DC2626] text-white'
                                    : 'border border-zinc-700 bg-zinc-900 text-zinc-300'
                                }`}
                              >
                                {hasCustom ? 'Rutina Manual' : 'Motor Experto'}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 text-[11px]">
                              <span className="rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-0.5 font-mono text-white">
                                🔥 {resolveCanonicalMemberStreak(st, 0)}d
                              </span>
                              {lastMeas?.weight_kg && (
                                <span className="rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-0.5 font-mono text-zinc-300">
                                  {lastMeas.weight_kg} kg
                                </span>
                              )}
                              {prof.injuryZone !== 'none' && prof.injurySeverity !== 'none' && (
                                <span
                                  className={`rounded-lg border px-2 py-0.5 font-bold ${
                                    prof.injurySeverity === 'acute'
                                      ? 'border-[#DC2626]/70 bg-[#DC2626]/20 text-red-200'
                                      : 'border-amber-500/50 bg-amber-950/50 text-amber-200'
                                  }`}
                                >
                                  {prof.injurySeverity === 'acute'
                                    ? '🔴'
                                    : prof.injurySeverity === 'recovery'
                                    ? '🟠'
                                    : '🟡'}{' '}
                                  Lesión: {getInjuryZoneLabel(prof.injuryZone)}
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })
                  )}
                </section>
              </>
            ) : (
              (() => {
                const st = coachStudentsList.find((item) => item.id === coachSelectedStudentId);
                if (!st) return null;
                const stMeas = studentMeasurementsMap[st.id];
                const stAge = coachStudentForm?.birth_date
                  ? computeAgeFromBirthDate(coachStudentForm.birth_date)
                  : resolveSafeAthleticProfile(st).age;
                const activeDisciplineObj =
                  DISCIPLINE_OPTIONS.find((d) => d.id === coachStudentForm?.discipline) ||
                  DISCIPLINE_OPTIONS[0];
                const draftDays = coachStudentRoutineDraft?.days || [];
                const activeDraftDay = draftDays[coachRoutineDayIdx] || draftDays[0];
                const exerciseMatches = (remoteExercises || [])
                  .filter((ex) => ex && ex.is_active !== false)
                  .filter((ex) => {
                    const q = normalizeText(coachExerciseQuery);
                    if (!q) return true;
                    return (
                      normalizeText(ex.name).includes(q) ||
                      normalizeText(ex.muscle_group).includes(q)
                    );
                  })
                  .slice(0, 12);

                return (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setCoachSelectedStudentId('')}
                        className="rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-bold text-zinc-200 hover:border-white inline-flex items-center gap-1 cursor-pointer"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" /> Mis Alumnos
                      </button>
                      <span className="font-mono text-xs text-zinc-400">
                        🔥 {resolveCanonicalMemberStreak(st, 0)}d racha
                      </span>
                    </div>

                    <section className="rounded-3xl border border-zinc-800 bg-[#141417] p-5 space-y-3">
                      <div>
                        <h2 className="text-lg font-black text-white">{st.nombre || st.name}</h2>
                        <div className="text-xs text-zinc-400">
                          {st.telefono || 'Sin teléfono'} · {stAge || 25} años
                        </div>
                      </div>

                      {/* Últimas medidas del alumno */}
                      <div className="grid grid-cols-3 gap-2 text-center pt-1">
                        {[
                          { k: 'Peso', v: stMeas?.weight_kg ? `${stMeas.weight_kg} kg` : '—' },
                          { k: 'Estatura', v: stMeas?.height_cm ? `${stMeas.height_cm} cm` : '—' },
                          { k: 'Bíceps', v: stMeas?.biceps_cm ? `${stMeas.biceps_cm} cm` : '—' },
                          { k: 'Pecho', v: stMeas?.chest_cm ? `${stMeas.chest_cm} cm` : '—' },
                          { k: 'Cintura', v: stMeas?.waist_cm ? `${stMeas.waist_cm} cm` : '—' },
                          { k: 'Muslo', v: stMeas?.thigh_cm ? `${stMeas.thigh_cm} cm` : '—' },
                        ].map((m) => (
                          <div
                            key={m.k}
                            className="rounded-xl border border-zinc-800 bg-zinc-900/75 p-2"
                          >
                            <div className="text-[10px] uppercase text-zinc-400">{m.k}</div>
                            <div className="font-mono text-xs font-black text-white">{m.v}</div>
                          </div>
                        ))}
                      </div>

                      <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-zinc-800 bg-zinc-950 p-1">
                        {[
                          { id: 'perfil', label: 'Ficha y Lesiones' },
                          { id: 'rutina', label: 'Rutina Manual' },
                        ].map((sub) => (
                          <button
                            key={sub.id}
                            type="button"
                            onClick={() => setCoachEditTab(sub.id)}
                            className={`rounded-xl py-2 text-xs font-black transition cursor-pointer ${
                              coachEditTab === sub.id
                                ? 'bg-[#DC2626] text-white'
                                : 'text-zinc-400 hover:text-white'
                            }`}
                          >
                            {sub.label}
                          </button>
                        ))}
                      </div>

                      {coachStudentSaveMsg && (
                        <div className="rounded-xl border border-[#DC2626]/50 bg-[#DC2626]/15 px-3 py-2 text-xs font-bold text-red-100">
                          {coachStudentSaveMsg}
                        </div>
                      )}

                      {coachEditTab === 'perfil' && coachStudentForm && (
                        <div className="space-y-3 pt-1">
                          <div>
                            <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                              Enfoque / Sexo
                            </label>
                            <select
                              value={coachStudentForm.gender || 'hombre'}
                              onChange={(e) =>
                                setCoachStudentForm((p) => ({
                                  ...p,
                                  gender: e.target.value === 'mujer' ? 'mujer' : 'hombre',
                                }))
                              }
                              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                            >
                              <option value="hombre">Hombre</option>
                              <option value="mujer">Mujer</option>
                            </select>
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                              Disciplina
                            </label>
                            <select
                              value={coachStudentForm.discipline}
                              onChange={(e) => {
                                const nextDisc = e.target.value;
                                const firstSub =
                                  DISCIPLINE_OPTIONS.find((d) => d.id === nextDisc)?.subGoals?.[0]
                                    ?.id || 'hypertrophy';
                                setCoachStudentForm((p) => ({
                                  ...p,
                                  discipline: nextDisc,
                                  sub_goal: firstSub,
                                }));
                              }}
                              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                            >
                              {DISCIPLINE_OPTIONS.map((d) => (
                                <option key={d.id} value={d.id}>
                                  {d.label}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                              Sub-objetivo
                            </label>
                            <select
                              value={coachStudentForm.sub_goal}
                              onChange={(e) =>
                                setCoachStudentForm((p) => ({ ...p, sub_goal: e.target.value }))
                              }
                              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                            >
                              {activeDisciplineObj.subGoals.map((sg) => (
                                <option key={sg.id} value={sg.id}>
                                  {sg.label}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                                F. Nacimiento
                              </label>
                              <input
                                type="date"
                                value={coachStudentForm.birth_date}
                                onChange={(e) =>
                                  setCoachStudentForm((p) => ({ ...p, birth_date: e.target.value }))
                                }
                                className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                                Nivel
                              </label>
                              <select
                                value={coachStudentForm.experience_level}
                                onChange={(e) =>
                                  setCoachStudentForm((p) => ({
                                    ...p,
                                    experience_level: e.target.value,
                                  }))
                                }
                                className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                              >
                                {EXPERIENCE_LEVEL_OPTIONS.map((lv) => (
                                  <option key={lv.id} value={lv.id}>
                                    {lv.label}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                                Zona de Lesión
                              </label>
                              <select
                                value={coachStudentForm.injury_zone}
                                onChange={(e) =>
                                  setCoachStudentForm((p) => ({
                                    ...p,
                                    injury_zone: e.target.value,
                                    injury_severity:
                                      e.target.value === 'none'
                                        ? 'none'
                                        : p.injury_severity === 'none'
                                        ? 'mild'
                                        : p.injury_severity,
                                  }))
                                }
                                className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                              >
                                {INJURY_ZONES.map((z) => (
                                  <option key={z.id} value={z.id}>
                                    {z.label}
                                  </option>
                                ))}
                              </select>
                            </div>
                            {coachStudentForm.injury_zone !== 'none' && (
                              <div>
                                <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                                  Semáforo
                                </label>
                                <select
                                  value={coachStudentForm.injury_severity}
                                  onChange={(e) =>
                                    setCoachStudentForm((p) => ({
                                      ...p,
                                      injury_severity: e.target.value,
                                    }))
                                  }
                                  className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                                >
                                  {INJURY_SEVERITIES.map((sv) => (
                                    <option key={sv.id} value={sv.id}>
                                      {sv.emoji} {sv.label}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            )}
                          </div>

                          <button
                            type="button"
                            disabled={isSavingCoachStudent}
                            onClick={handleSaveCoachStudentProfile}
                            className="w-full rounded-xl bg-[#DC2626] py-3 text-xs font-black text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                          >
                            {isSavingCoachStudent ? 'Guardando...' : 'Guardar ficha del alumno'}
                          </button>
                        </div>
                      )}

                      {coachEditTab === 'rutina' && coachStudentRoutineDraft && (
                        <div className="space-y-3 pt-1">
                          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                            {draftDays.map((d, dIdx) => (
                              <button
                                key={`coach-day-${dIdx}`}
                                type="button"
                                onClick={() => setCoachRoutineDayIdx(dIdx)}
                                className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-black border cursor-pointer ${
                                  coachRoutineDayIdx === dIdx
                                    ? 'border-[#DC2626] bg-[#DC2626] text-white'
                                    : 'border-zinc-700 bg-zinc-900 text-zinc-300'
                                }`}
                              >
                                {d.label || `Día ${dIdx + 1}`}
                              </button>
                            ))}
                          </div>

                          {activeDraftDay && (
                            <div className="space-y-2">
                              <input
                                type="text"
                                value={activeDraftDay.focus || ''}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setCoachStudentRoutineDraft((prev) => ({
                                    ...prev,
                                    days: prev.days.map((d, idx) =>
                                      idx === coachRoutineDayIdx ? { ...d, focus: val } : d
                                    ),
                                  }));
                                }}
                                placeholder="Enfoque del día (ej. Pecho y Tríceps)"
                                className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
                              />

                              <div className="space-y-1.5">
                                {(activeDraftDay.exercises || []).map((ex, eIdx) => (
                                  <div
                                    key={ex.uid || eIdx}
                                    className="rounded-xl border border-zinc-800 bg-zinc-900/75 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                                  >
                                    <div className="min-w-0">
                                      <div className="font-bold text-white truncate">
                                        {eIdx + 1}. {ex.name || ex.ejercicio}
                                      </div>
                                      <div className="text-[11px] text-zinc-400">
                                        {ex.series || 4} series × {ex.reps || '10–12 reps'}
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setCoachStudentRoutineDraft((prev) => ({
                                          ...prev,
                                          days: prev.days.map((d, idx) =>
                                            idx === coachRoutineDayIdx
                                              ? {
                                                  ...d,
                                                  exercises: d.exercises.filter((_, i) => i !== eIdx),
                                                }
                                              : d
                                          ),
                                        }));
                                      }}
                                      className="p-1.5 text-zinc-400 hover:text-red-400 cursor-pointer"
                                      aria-label="Quitar ejercicio"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                ))}
                              </div>

                              <input
                                type="text"
                                value={coachExerciseQuery}
                                onChange={(e) => setCoachExerciseQuery(e.target.value)}
                                placeholder="Buscar ejercicio en gym_exercises para agregar..."
                                className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
                              />
                              <div className="grid grid-cols-1 gap-1.5 max-h-40 overflow-y-auto">
                                {exerciseMatches.map((exRow) => (
                                  <button
                                    key={exRow.id}
                                    type="button"
                                    onClick={() => {
                                      setCoachStudentRoutineDraft((prev) => ({
                                        ...prev,
                                        days: prev.days.map((d, idx) =>
                                          idx === coachRoutineDayIdx
                                            ? {
                                                ...d,
                                                exercises: [
                                                  ...(d.exercises || []),
                                                  {
                                                    uid: `C-EX-${Date.now()}-${exRow.id}`,
                                                    machineId: exRow.id,
                                                    name: exRow.name,
                                                    muscle_group: exRow.muscle_group,
                                                    equipment_type: exRow.equipment_type || 'Máquina',
                                                    series: 4,
                                                    reps: '10–12 reps',
                                                  },
                                                ],
                                              }
                                            : d
                                        ),
                                      }));
                                    }}
                                    className="text-left rounded-xl border border-zinc-800 bg-zinc-900 hover:border-[#DC2626] px-3 py-1.5 flex items-center justify-between gap-2 text-xs cursor-pointer"
                                  >
                                    <span className="font-bold text-white truncate">
                                      + {exRow.name}
                                    </span>
                                    <span className="text-[10px] text-zinc-400 shrink-0">
                                      {exRow.muscle_group}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}

                          <div className="grid grid-cols-1 gap-2 pt-2">
                            <button
                              type="button"
                              disabled={isSavingCoachStudent}
                              onClick={() => handleSaveCoachStudentRoutine(false)}
                              className="w-full rounded-xl bg-[#DC2626] py-3 text-xs font-black text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                            >
                              {isSavingCoachStudent ? 'Guardando...' : 'Guardar Rutina Personalizada'}
                            </button>
                            <button
                              type="button"
                              disabled={isSavingCoachStudent}
                              onClick={() => handleSaveCoachStudentRoutine(true)}
                              className="w-full rounded-xl border border-zinc-700 bg-zinc-900 py-2.5 text-xs font-bold text-zinc-300 hover:border-white cursor-pointer"
                            >
                              Reactivar Motor Automático {tenantBrandName}
                            </button>
                          </div>
                        </div>
                      )}
                    </section>
                  </div>
                );
              })()
            )}
          </div>
        )}
        </div>
      </main>

      {/* Barra flotante compacta de entrenamiento activo encima del dock */}
      {isFloatingWorkoutBarVisible && (() => {
          const ctxExercises = Array.isArray(activeWorkoutContext.exercises)
            ? activeWorkoutContext.exercises
            : [];
          const safeFloatingIdx = Math.max(
            0,
            Math.min(activeExerciseIdx, Math.max(0, ctxExercises.length - 1))
          );
          const ctxEx = ctxExercises[safeFloatingIdx] || ctxExercises[0] || null;
          const floatingExName = ctxEx
            ? resolveExerciseDisplayName(ctxEx) || activeWorkoutContext.title
            : activeWorkoutContext.title || 'Entrenamiento';
          const ctxKey = ctxEx?.uid || `${activeWorkoutContext.dayKey || 'tpl'}-${safeFloatingIdx}`;
          const rowKey = `${activeWorkoutContext.dayKey || ''}::${ctxKey}`;
          const activeRows = Array.isArray(workoutRowsByEx[rowKey]) ? workoutRowsByEx[rowKey] : [];
          const summary = exerciseLoadSummary?.[normalizeExerciseLogKey(floatingExName)] || null;
          const firstRow = activeRows[0] || null;
          const loadKg = firstRow?.kg || summary?.last_weight_kg || '';
          const loadReps = firstRow?.reps || summary?.last_reps || '';
          const loadBadge =
            loadKg && loadReps
              ? `${loadKg} kg × ${loadReps}`
              : ctxEx
              ? `${ctxEx.series ?? ctxEx.sets ?? 4} × ${ctxEx.reps || '10–12'}`
              : '';
          return (
            <div
              style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 5.25rem)' }}
              className="fixed inset-x-0 z-40 pointer-events-none px-4"
            >
              <div className="max-w-md mx-auto pointer-events-auto rounded-2xl border border-white/15 bg-[#121216]/95 backdrop-blur-2xl px-3 py-2.5 shadow-[0_12px_32px_rgba(0,0,0,0.75)] flex items-center justify-between gap-2.5 animate-bh-pop">
                <div className="min-w-0 flex items-center gap-2.5">
                  <button
                    type="button"
                    aria-label="Descartar entrenamiento activo"
                    onClick={handleDiscardActiveWorkout}
                    className="h-8 w-8 rounded-full border border-red-500/40 bg-red-500/15 text-red-400 hover:bg-red-500 hover:text-white flex items-center justify-center shrink-0 transition cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                  <div className="min-w-0">
                    <div className="text-[10px] font-black uppercase tracking-wider text-sky-400 leading-none">
                      Entrenando
                    </div>
                    <div className="mt-0.5 text-xs font-bold text-white truncate">
                      {floatingExName}
                      {loadBadge ? ` · ${loadBadge}` : ''}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Volver al entrenamiento activo"
                  onClick={handleResumeActiveWorkout}
                  className="h-8 w-8 rounded-full border border-white/20 bg-white text-zinc-950 hover:bg-zinc-200 flex items-center justify-center shrink-0 transition active:scale-90 cursor-pointer"
                >
                  <ChevronUp className="h-4 w-4 stroke-[2.75]" />
                </button>
              </div>
            </div>
          );
        })()}

      {/* Barra flotante compacta de descanso automático fija abajo */}
      {restTimerEndTs !== null && activeTimerState?.mode !== 'warmup' && (() => {
        const diffMs = restTimerEndTs - restNowTs;
        const isOvertime = diffMs <= 0;
        const absSecs = isOvertime
          ? Math.floor(Math.abs(diffMs) / 1000)
          : Math.ceil(diffMs / 1000);
        const mm = String(Math.floor(absSecs / 60)).padStart(1, '0');
        const ss = String(absSecs % 60).padStart(2, '0');
        const totalSecs = Math.max(15, Number(activeTimerState?.totalSecs || restDurationSecs || 90));
        const pctRemaining = isOvertime
          ? 0
          : Math.max(0, Math.min(100, (diffMs / (totalSecs * 1000)) * 100));
        const restBarBottom = isFocusWorkoutMode
          ? 'calc(env(safe-area-inset-bottom, 0px) + 0.5rem)'
          : isFloatingWorkoutBarVisible
          ? 'calc(env(safe-area-inset-bottom, 0px) + 9.25rem)'
          : 'calc(env(safe-area-inset-bottom, 0px) + 5.5rem)';

        return (
          <div
            role="status"
            style={{ bottom: restBarBottom }}
            className="fixed left-4 right-4 max-w-md mx-auto z-40 animate-bh-pop"
          >
            <div
              className={`rounded-2xl px-3 py-2 shadow-2xl space-y-1.5 ${
                isOvertime
                  ? 'bh-glass border border-amber-400/55 bg-[#141008]/95'
                  : 'bh-glass-accent'
              }`}
            >
              <div className="h-1 w-full rounded-full bg-white/[0.1] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: isOvertime ? '100%' : `${pctRemaining}%`,
                    backgroundColor: isOvertime ? '#FBBF24' : 'var(--bh-accent)',
                  }}
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Timer
                    className={`h-3.5 w-3.5 shrink-0 ${
                      isOvertime
                        ? 'text-amber-400 animate-bounce'
                        : 'text-[var(--bh-accent-bright)] animate-pulse'
                    }`}
                  />
                  <div className="min-w-0 flex items-baseline gap-2">
                    <div className="bh-kicker text-[9px] text-zinc-400">
                      {isOvertime ? 'LISTO' : 'DESCANSO'}
                    </div>
                    <span className="font-mono text-lg font-black text-white bh-tabular leading-none">
                      {isOvertime ? `+${mm}:${ss}` : `${mm}:${ss}`}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={toggleRestSoundMuted}
                    aria-label={restSoundMuted ? 'Activar sonido del temporizador' : 'Silenciar sonido del temporizador'}
                    className="h-7 w-7 rounded-full border border-white/15 bg-white/[0.06] text-zinc-200 hover:border-white/35 flex items-center justify-center bh-press cursor-pointer"
                  >
                    {restSoundMuted ? (
                      <VolumeX className="h-3 w-3 text-zinc-400" />
                    ) : (
                      <Volume2 className="h-3 w-3 text-amber-300" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => extendRestTimer(15)}
                    className="rounded-full border border-white/15 bg-white/[0.08] hover:bg-white/[0.16] px-2.5 py-1 text-[11px] font-black text-white bh-press bh-tabular cursor-pointer"
                  >
                    +15s
                  </button>
                  <button
                    type="button"
                    onClick={stopRestTimer}
                    className="bh-cta-skin bh-press rounded-full px-3 py-1 text-[11px] font-black text-white cursor-pointer"
                  >
                    {isOvertime ? 'Listo' : 'Saltar'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Floating Liquid Glass Bottom Dock V3.0 (oculto automáticamente en Modo Enfoque) */}
      {!isFocusWorkoutMode && (
      <nav
        aria-label="Navegación Portal Móvil de Socios"
        style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 0.75rem)' }}
        className="fixed inset-x-0 bottom-0 z-40 pointer-events-none px-4 pt-6 bg-gradient-to-t from-[#050507] via-[#050507]/85 to-transparent"
      >
        <div className="max-w-md mx-auto flex items-center justify-center gap-2.5 pointer-events-auto">
          <div
            className={`flex-1 rounded-full p-1.5 grid grid-cols-4 items-center gap-1 ${
              activeVipSkinTheme
                ? `border ${activeVipSkinTheme.dockGlassClass}`
                : 'bg-[#0C0C10]/85 backdrop-blur-2xl border border-white/[0.12] shadow-[0_16px_40px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(255,255,255,0.08)]'
            }`}
          >
            {[
              { id: 'inicio', label: 'Inicio', icon: Home },
              { id: 'rutinas', label: 'Rutinas', icon: Dumbbell },
              { id: 'comunidad', label: 'Comunidad', icon: Trophy },
              { id: 'perfil', label: 'Perfil', icon: User },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative overflow-hidden rounded-full py-2 px-1 flex flex-col items-center justify-center gap-0.5 bh-press cursor-pointer ${
                    active
                      ? `${
                          activeVipSkinTheme
                            ? activeVipSkinTheme.dockActiveTabClass
                            : 'bg-white/[0.14] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]'
                        }`
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Icon className={`h-4 w-4 transition-transform duration-200 ${active ? 'scale-105' : ''}`} />
                  <span className="text-[10px] font-semibold tracking-tight">{tab.label}</span>
                  {active && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute bottom-0.5 left-1/2 -translate-x-1/2 h-0.5 w-6 rounded-full bg-white/90 shadow-[0_0_10px_rgba(255,255,255,0.8)]"
                    />
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            aria-label="Acceso QR"
            onClick={() => setActiveTab('qr')}
            className={`relative overflow-hidden h-[58px] w-[58px] shrink-0 rounded-full flex flex-col items-center justify-center gap-0.5 border backdrop-blur-2xl bh-press cursor-pointer ${
              activeTab === 'qr'
                ? activeVipSkinTheme
                  ? activeVipSkinTheme.dockQrBtnActiveClass
                  : 'bg-white text-zinc-950 border-white shadow-[0_0_26px_rgba(255,255,255,0.28)]'
                : activeVipSkinTheme
                ? `${activeVipSkinTheme.dockGlassClass} text-white hover:brightness-110`
                : 'border-white/20 bg-gradient-to-b from-zinc-700/80 via-zinc-900/95 to-black text-white shadow-[0_14px_36px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.24)] hover:border-white/35'
            }`}
          >
            {activeTab !== 'qr' && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 w-10 bg-gradient-to-r from-transparent via-white/[0.14] to-transparent bh-sheen"
              />
            )}
            <QrCode className="relative z-10 h-5 w-5" />
            <span className="relative z-10 text-[9px] font-bold tracking-wider">QR</span>
          </button>
        </div>
      </nav>
      )}

      {/* Modal Detalle y Carrusel de Fotos de Aviso / Evento */}
      {selectedNoticeModal && (() => {
        const noticeImgs = Array.isArray(selectedNoticeModal.images)
          ? selectedNoticeModal.images.filter(Boolean)
          : [];
        const safeIdx =
          noticeImgs.length > 0
            ? Math.min(Math.max(0, selectedNoticePhotoIdx), noticeImgs.length - 1)
            : 0;
        const activePhoto = noticeImgs[safeIdx] || '';
        const noticeStatus = String(selectedNoticeModal.day_status || 'normal').toLowerCase();
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
            onClick={() => setSelectedNoticeModal(null)}
          >
            <div
              className="w-full max-w-lg rounded-3xl border border-zinc-800 bg-[#141417] text-white shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-800">
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[10px] font-black uppercase ${
                    noticeStatus === 'closed'
                      ? 'border-[#DC2626]/60 bg-[#DC2626]/20 text-red-200'
                      : noticeStatus === 'special_hours'
                      ? 'border-amber-500/60 bg-amber-500/20 text-amber-200'
                      : 'border-zinc-700 bg-zinc-800 text-zinc-200'
                  }`}
                >
                  {selectedNoticeModal.tipo || 'AVISO'}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedNoticeModal(null)}
                  className="h-8 w-8 rounded-full border border-zinc-700 bg-zinc-900 flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer"
                  aria-label="Cerrar aviso"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="overflow-y-auto p-5 space-y-4">
                {noticeImgs.length > 0 && (
                  <div className="space-y-2">
                    <div
                      className="relative rounded-2xl border border-zinc-800 bg-black overflow-hidden touch-pan-y"
                      onTouchStart={(e) => {
                        noticeSwipeStartXRef.current = e.touches?.[0]?.clientX ?? null;
                      }}
                      onTouchEnd={(e) => {
                        if (noticeImgs.length <= 1 || noticeSwipeStartXRef.current === null) return;
                        const endX = e.changedTouches?.[0]?.clientX ?? noticeSwipeStartXRef.current;
                        const deltaX = endX - noticeSwipeStartXRef.current;
                        noticeSwipeStartXRef.current = null;
                        if (Math.abs(deltaX) < 35) return;
                        if (deltaX < 0) {
                          setSelectedNoticePhotoIdx((safeIdx + 1) % noticeImgs.length);
                        } else {
                          setSelectedNoticePhotoIdx(
                            (safeIdx - 1 + noticeImgs.length) % noticeImgs.length
                          );
                        }
                      }}
                    >
                      <img
                        src={activePhoto}
                        alt={`${selectedNoticeModal.titulo} (${safeIdx + 1}/${noticeImgs.length})`}
                        className="w-full max-h-72 object-contain bg-black"
                      />
                      {noticeImgs.length > 1 && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedNoticePhotoIdx(
                                (safeIdx - 1 + noticeImgs.length) % noticeImgs.length
                              )
                            }
                            className="absolute left-2 top-1/2 -translate-y-1/2 h-9 w-9 rounded-full bg-black/75 border border-zinc-700 text-white flex items-center justify-center hover:bg-[#DC2626] transition cursor-pointer"
                            aria-label="Foto anterior"
                          >
                            <ChevronLeft className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedNoticePhotoIdx((safeIdx + 1) % noticeImgs.length)
                            }
                            className="absolute right-2 top-1/2 -translate-y-1/2 h-9 w-9 rounded-full bg-black/75 border border-zinc-700 text-white flex items-center justify-center hover:bg-[#DC2626] transition cursor-pointer"
                            aria-label="Siguiente foto"
                          >
                            <ChevronRight className="h-4 w-4" />
                          </button>
                          <span className="absolute bottom-2 right-2 rounded-full bg-black/80 border border-zinc-700 px-2.5 py-0.5 font-mono text-[10px] font-black text-white">
                            {safeIdx + 1} / {noticeImgs.length}
                          </span>
                        </>
                      )}
                    </div>
                    {noticeImgs.length > 1 && (
                      <div className="flex items-center justify-center gap-1.5">
                        {noticeImgs.map((_, dotIdx) => (
                          <button
                            key={dotIdx}
                            type="button"
                            onClick={() => setSelectedNoticePhotoIdx(dotIdx)}
                            className={`h-2 rounded-full transition cursor-pointer ${
                              dotIdx === safeIdx ? 'w-5 bg-[#DC2626]' : 'w-2 bg-zinc-700'
                            }`}
                            aria-label={`Ver foto ${dotIdx + 1}`}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <div className="text-[11px] font-mono text-zinc-400">
                    📅 {selectedNoticeModal.fecha || 'Vigente'}
                  </div>
                  <h3 className="mt-1 text-lg font-black text-white leading-snug">
                    {selectedNoticeModal.titulo}
                  </h3>
                  {selectedNoticeModal.detalle && (
                    <p className="mt-2.5 text-sm text-zinc-300 leading-relaxed whitespace-pre-line">
                      {selectedNoticeModal.detalle}
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal ⓘ Consejos y Nutrición según Objetivo */}
      {coachTipsModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
          onClick={() => setCoachTipsModalOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-3xl border border-zinc-800 bg-[#141417] text-white shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800">
              <div className="flex items-center gap-2">
                <Info className="h-4 w-4 text-[#DC2626]" />
                <span className="text-sm font-black uppercase tracking-wide text-white">
                  Consejos del Coach
                </span>
              </div>
              <button
                type="button"
                onClick={() => setCoachTipsModalOpen(false)}
                className="h-8 w-8 rounded-full border border-zinc-700 bg-zinc-900 flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer"
                aria-label="Cerrar consejos"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="overflow-y-auto p-5 space-y-4">
              <div>
                <span className="rounded-full border border-[#DC2626]/50 bg-[#DC2626]/15 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-red-300">
                  Objetivo: {goalRecommendations.objetivoActual}
                </span>
                <h3 className="mt-2 text-base font-black text-white">
                  {goalRecommendations.tituloMeta}
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">{goalRecommendations.subtitulo}</p>
              </div>

              <div className="space-y-2">
                {(goalRecommendations.tips || []).map((tip, idx) => (
                  <div
                    key={idx}
                    className="rounded-2xl border border-zinc-800 bg-zinc-900/75 p-3 flex items-start gap-2.5"
                  >
                    <span className="h-5 w-5 rounded-full bg-[#DC2626] text-white font-mono text-[10px] font-black flex items-center justify-center shrink-0 mt-0.5">
                      {idx + 1}
                    </span>
                    <p className="text-xs text-zinc-200 leading-relaxed">{tip}</p>
                  </div>
                ))}
              </div>

              {(goalRecommendations.extraGymNote || goalRecommendations.extraMemberNote) && (
                <div className="rounded-2xl border border-[#DC2626]/40 bg-[#DC2626]/10 p-3.5 space-y-1.5 text-xs text-zinc-200">
                  <div className="text-[10px] font-black uppercase tracking-wider text-red-300">
                    Notas de tu Coach ({coachNombre})
                  </div>
                  {goalRecommendations.extraGymNote && (
                    <p>{goalRecommendations.extraGymNote}</p>
                  )}
                  {goalRecommendations.extraMemberNote && (
                    <p className="text-zinc-300">{goalRecommendations.extraMemberNote}</p>
                  )}
                </div>
              )}

              <a
                href={coachWaHref}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full rounded-xl bg-[#DC2626] py-2.5 px-4 text-xs font-black text-white hover:bg-red-700 transition inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <ExternalLink className="h-3.5 w-3.5" /> Consultar a {coachNombre} por WhatsApp
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Modal Técnica por Ejercicio (separa ' VS ' para mostrar técnica de cada ejercicio componente) */}
      {selectedTechniqueExercise && (() => {
        const componentParts = splitExerciseSupersetParts(
          selectedTechniqueExercise.name,
          selectedTechniqueExercise.reps
        );
        const componentGuides = componentParts.map((part) => ({
          partName: part.name,
          partReps: part.reps,
          guide: buildExerciseTechniqueGuide(
            part.name,
            selectedTechniqueExercise.muscle,
            selectedTechniqueExercise.equipment
          ),
        }));
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4 pb-8"
            onClick={() => {
              setSelectedTechniqueExercise(null);
              setTechniquePrepCountdown(null);
            }}
          >
            <div
              className="w-full max-w-lg rounded-3xl border border-zinc-800 bg-[#141417] text-white shadow-2xl overflow-hidden max-h-[88vh] flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-800">
                <div className="flex items-center gap-2">
                  <Dumbbell className="h-4 w-4 text-[#DC2626]" />
                  <span className="text-sm font-black uppercase tracking-wide text-white">
                    Guía de Técnica
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedTechniqueExercise(null);
                    setTechniquePrepCountdown(null);
                  }}
                  className="h-8 w-8 rounded-full border border-zinc-700 bg-zinc-900 flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer"
                  aria-label="Cerrar guía de técnica"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="overflow-y-auto p-4 space-y-4">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5 mb-1">
                    <span className="rounded-full border border-[#DC2626]/50 bg-[#DC2626]/15 px-2.5 py-0.5 text-[10px] font-black uppercase text-red-200">
                      {selectedTechniqueExercise.muscle}
                    </span>
                    <span className="rounded-full border border-zinc-700 bg-zinc-900 px-2.5 py-0.5 text-[10px] font-bold text-zinc-300">
                      {selectedTechniqueExercise.equipment}
                    </span>
                    {componentGuides.length > 1 && (
                      <span className="rounded-full bg-[#DC2626] px-2 py-0.5 text-[10px] font-black uppercase text-white">
                        {componentGuides.length === 2 ? 'BISERIE VS' : 'TRISERIE VS'}
                      </span>
                    )}
                  </div>
                  <h3 className="text-base font-black text-white leading-snug whitespace-normal">
                    {selectedTechniqueExercise.name}
                  </h3>
                  <p className="text-[11px] text-zinc-400 mt-0.5 font-mono">
                    {selectedTechniqueExercise.series} series × {selectedTechniqueExercise.reps}
                    {selectedTechniqueExercise.machineName
                      ? ` · ${selectedTechniqueExercise.machineName}`
                      : ''}
                  </p>
                </div>

                {componentGuides.map((comp, cIdx) => (
                  <div
                    key={`${comp.partName}-${cIdx}`}
                    className="rounded-2xl border border-zinc-800 bg-zinc-950/60 p-3 space-y-2.5"
                  >
                    {componentGuides.length > 1 && (
                      <div className="flex items-center justify-between gap-2 border-b border-zinc-800 pb-2">
                        <span className="text-xs font-black text-white whitespace-normal">
                          Ejercicio {cIdx + 1}: {comp.partName}
                        </span>
                        <span className="shrink-0 rounded-full bg-zinc-800 px-2 py-0.5 font-mono text-[10px] font-bold text-zinc-200">
                          {comp.partReps}
                        </span>
                      </div>
                    )}

                    <div className="space-y-1.5">
                      {comp.guide.cues.map((cue, idx) => (
                        <div
                          key={idx}
                          className="rounded-xl border border-zinc-800 bg-zinc-900/75 px-3 py-2 flex items-start gap-2"
                        >
                          <span className="h-5 w-5 rounded-full bg-[#DC2626] text-white font-mono text-[10px] font-black flex items-center justify-center shrink-0 mt-0.5">
                            {idx + 1}
                          </span>
                          <p className="text-xs text-zinc-200 leading-snug">{cue}</p>
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-2.5">
                        <div className="text-[10px] font-black uppercase tracking-wider text-zinc-400">
                          Respiración
                        </div>
                        <p className="mt-0.5 text-zinc-200 leading-snug">{comp.guide.breath}</p>
                      </div>
                      <div className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-2.5">
                        <div className="text-[10px] font-black uppercase tracking-wider text-amber-300">
                          Evita
                        </div>
                        <p className="mt-0.5 text-amber-100 leading-snug">{comp.guide.avoid}</p>
                      </div>
                    </div>
                  </div>
                ))}

                {selectedTechniqueExercise.note && (
                  <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 px-3 py-2 text-xs text-zinc-300">
                    <strong className="text-white">Nota:</strong> {selectedTechniqueExercise.note}
                  </div>
                )}

                <div className="flex flex-col gap-2 pt-1">
                  {isViewingToday && !isTodayRoutineCompleted && (
                    <button
                      type="button"
                      onClick={() => {
                        handleLogExerciseStatus(
                          selectedTechniqueExercise.rawEx,
                          selectedTechniqueExercise.dayPlan,
                          'hecho',
                          selectedTechniqueExercise.rawIdx
                        );
                        setSelectedTechniqueExercise(null);
                        setTechniquePrepCountdown(null);
                      }}
                      className="w-full rounded-xl bg-[#DC2626] py-2.5 px-4 text-xs font-black text-white hover:bg-red-700 transition inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Check className="h-4 w-4" /> Marcar ejercicio como hecho
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTechniqueExercise(null);
                      setTechniquePrepCountdown(null);
                    }}
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-800 py-2.5 px-4 text-xs font-black text-white hover:bg-zinc-700 transition cursor-pointer"
                  >
                    Listo
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal de Progreso del Ejercicio y 1RM Estimado */}
      {selectedProgressExercise && (() => {
        const pts = (Array.isArray(progressHistoryRows) ? progressHistoryRows : []).map((row, rIdx) => {
          const w = Number(row?.weight_kg) || 0;
          const r = Number(row?.reps) || 0;
          const est1Rm =
            Number(row?.estimated_1rm) > 0
              ? Math.round(Number(row.estimated_1rm) * 10) / 10
              : w > 0 && r > 0
              ? Math.round(w * (1 + r / 30) * 10) / 10
              : w;
          const rawDate = String(
            row?.logged_date || (row?.created_at ? getMexicoDateString(row.created_at) : '')
          ).slice(0, 10);
          return {
            id: row?.id || `hist-${rIdx}`,
            dateStr: rawDate || '—',
            weightKg: w,
            reps: r,
            oneRm: est1Rm,
            isPr: Boolean(row?.is_pr),
          };
        });
        const maxWeight = pts.reduce((m, p) => Math.max(m, p.weightKg), 0);
        const maxOneRm = pts.reduce((m, p) => Math.max(m, p.oneRm), 0);
        const metricValues = pts.map((p) =>
          progressChartMetric === '1rm' ? p.oneRm : p.weightKg
        );
        const minVal = metricValues.length > 0 ? Math.min(...metricValues) : 0;
        const maxVal = metricValues.length > 0 ? Math.max(...metricValues) : 0;
        const padLow = Math.max(0, minVal * 0.9);
        const padHigh = maxVal > padLow ? maxVal * 1.08 : padLow + 10;
        const span = Math.max(1, padHigh - padLow);
        const W = 360;
        const H = 155;
        const padX = 28;
        const padTop = 22;
        const padBottom = 26;
        const plotW = W - padX * 2;
        const plotH = H - padTop - padBottom;
        const coords = pts.map((p, idx) => {
          const val = metricValues[idx];
          const x =
            pts.length === 1
              ? W / 2
              : padX + (idx / Math.max(1, pts.length - 1)) * plotW;
          const y = padTop + (1 - (val - padLow) / span) * plotH;
          return {
            ...p,
            val,
            x: Number(x.toFixed(1)),
            y: Number(y.toFixed(1)),
          };
        });
        const peakCoord = coords.reduce(
          (best, c) => (!best || c.val > best.val ? c : best),
          null
        );
        const lastCoord = coords[coords.length - 1] || null;
        const polylinePoints = coords.map((c) => `${c.x},${c.y}`).join(' ');
        const areaPath =
          coords.length >= 2
            ? `M ${coords[0].x},${padTop + plotH} ${coords
                .map((c) => `L ${c.x},${c.y}`)
                .join(' ')} L ${coords[coords.length - 1].x},${padTop + plotH} Z`
            : '';

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Progreso de ${selectedProgressExercise.name}`}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4 pb-8"
            onClick={() => setSelectedProgressExercise(null)}
          >
            <div
              className="w-full max-w-lg rounded-3xl border border-zinc-800 bg-[#141417] text-white shadow-2xl overflow-hidden max-h-[88vh] flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-zinc-800">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <TrendingUp className="h-4 w-4 text-amber-400 shrink-0" />
                    <span className="text-xs font-black uppercase tracking-wider text-amber-300">
                      Progreso y Récords
                    </span>
                    {selectedProgressExercise.muscle && (
                      <span className="rounded-full border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[10px] font-bold text-zinc-300">
                        {selectedProgressExercise.muscle}
                      </span>
                    )}
                  </div>
                  <h3 className="text-sm sm:text-base font-black text-white truncate mt-0.5">
                    {selectedProgressExercise.name}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedProgressExercise(null)}
                  className="h-8 w-8 rounded-full border border-zinc-700 bg-zinc-900 flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer shrink-0"
                  aria-label="Cerrar gráfica de progreso"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="overflow-y-auto p-4 space-y-4">
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-2.5">
                    <div className="text-[10px] font-bold uppercase text-amber-300">
                      Mejor Peso (PR)
                    </div>
                    <div className="font-mono text-sm sm:text-base font-black text-white mt-0.5">
                      {maxWeight > 0 ? `${maxWeight} kg` : '—'}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-2.5">
                    <div className="text-[10px] font-bold uppercase text-zinc-400">
                      1RM Est. Máx
                    </div>
                    <div className="font-mono text-sm sm:text-base font-black text-white mt-0.5">
                      {maxOneRm > 0 ? `${maxOneRm} kg` : '—'}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-2.5">
                    <div className="text-[10px] font-bold uppercase text-zinc-400">
                      Sesiones
                    </div>
                    <div className="font-mono text-sm sm:text-base font-black text-white mt-0.5">
                      {pts.length}
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl border border-zinc-800 bg-zinc-950/80 p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-black uppercase tracking-wider text-zinc-400">
                      Curva de Progreso
                    </span>
                    <div className="inline-flex rounded-xl border border-zinc-800 bg-zinc-900 p-0.5">
                      <button
                        type="button"
                        onClick={() => setProgressChartMetric('weight')}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-extrabold transition cursor-pointer ${
                          progressChartMetric === 'weight'
                            ? 'bg-[#DC2626] text-white'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        Peso (kg)
                      </button>
                      <button
                        type="button"
                        onClick={() => setProgressChartMetric('1rm')}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-extrabold transition cursor-pointer ${
                          progressChartMetric === '1rm'
                            ? 'bg-[#DC2626] text-white'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        1RM est.
                      </button>
                    </div>
                  </div>

                  {isLoadingProgressHistory ? (
                    <div className="py-10 text-center text-xs text-zinc-400">
                      Cargando historial de cargas...
                    </div>
                  ) : coords.length === 0 ? (
                    <div className="py-8 text-center text-xs text-zinc-400">
                      Aún no hay registros históricos en la nube para este ejercicio.
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <svg
                        viewBox={`0 0 ${W} ${H}`}
                        className="w-full h-40 overflow-visible"
                        role="img"
                        aria-label="Gráfica de progreso"
                      >
                        <defs>
                          <linearGradient id="bhPrChartFill" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#DC2626" stopOpacity="0.35" />
                            <stop offset="100%" stopColor="#DC2626" stopOpacity="0" />
                          </linearGradient>
                        </defs>
                        {[0, 0.5, 1].map((frac, gIdx) => {
                          const gy = padTop + frac * plotH;
                          return (
                            <line
                              key={gIdx}
                              x1={padX}
                              x2={W - padX}
                              y1={gy}
                              y2={gy}
                              stroke="#27272A"
                              strokeDasharray="3 3"
                              strokeWidth="1"
                            />
                          );
                        })}
                        {areaPath && <path d={areaPath} fill="url(#bhPrChartFill)" />}
                        {coords.length >= 2 && (
                          <polyline
                            fill="none"
                            stroke="#DC2626"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            points={polylinePoints}
                          />
                        )}
                        {coords.map((c) => {
                          const isPeak = peakCoord && c.id === peakCoord.id;
                          return (
                            <circle
                              key={c.id}
                              cx={c.x}
                              cy={c.y}
                              r={isPeak ? 5 : 3.5}
                              fill={isPeak ? '#FBBF24' : '#DC2626'}
                              stroke="#09090B"
                              strokeWidth="1.5"
                            />
                          );
                        })}
                        {lastCoord && (
                          <text
                            x={Math.min(W - padX, Math.max(padX, lastCoord.x))}
                            y={Math.max(12, lastCoord.y - 10)}
                            textAnchor={coords.length === 1 ? 'middle' : 'end'}
                            fill="#FBBF24"
                            fontSize="11"
                            fontWeight="800"
                            fontFamily="monospace"
                          >
                            {lastCoord.val} kg
                          </text>
                        )}
                        {coords[0] && (
                          <text
                            x={coords.length === 1 ? W / 2 : padX}
                            y={H - 6}
                            textAnchor={coords.length === 1 ? 'middle' : 'start'}
                            fill="#71717A"
                            fontSize="9"
                            fontFamily="monospace"
                          >
                            {coords[0]?.dateStr?.slice(5) || ''}
                          </text>
                        )}
                        {coords.length >= 2 && lastCoord && (
                          <text
                            x={W - padX}
                            y={H - 6}
                            textAnchor="end"
                            fill="#71717A"
                            fontSize="9"
                            fontFamily="monospace"
                          >
                            {lastCoord?.dateStr?.slice(5) || ''}
                          </text>
                        )}
                      </svg>
                      {coords.length === 1 && (
                        <p className="text-center text-[11px] font-semibold text-zinc-400">
                          Registra una segunda sesión para ver tu curva de progreso
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {pts.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-black uppercase tracking-wider text-zinc-400">
                      Historial reciente ({pts.length})
                    </div>
                    <div className="divide-y divide-zinc-800 rounded-2xl border border-zinc-800 bg-zinc-950/60 overflow-hidden">
                      {[...pts].reverse().map((row) => (
                        <div
                          key={`prog-row-${row.id}`}
                          className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-mono text-[11px] text-zinc-400 shrink-0">
                              {row.dateStr}
                            </span>
                            <span className="font-mono font-black text-white">
                              {row.weightKg} kg × {row.reps}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="font-mono text-[10px] text-zinc-400">
                              1RM {row.oneRm} kg
                            </span>
                            {row.isPr && (
                              <span className="rounded-full border border-amber-400/70 bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-black uppercase text-amber-200">
                                PR
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal Selector Inteligente de Variantes Reales de public.gym_exercises (Biseries + Descarte + Alcance) */}
      {swapPickerState && (() => {
        const targetPartName =
          swapPickerState.swapMode === 'part1'
            ? swapPickerState.partA
            : swapPickerState.swapMode === 'part2'
            ? swapPickerState.partB
            : swapPickerState.partA || swapPickerState.currentName;

        const localComputedVariants = getEquivalentSwapVariantsInEngine({
          currentExercise: swapPickerState.originalExercise,
          currentSessionExercises: swapPickerState.currentList,
          allowedGroups: swapPickerState.allowedGroups,
          gymExercises: remoteExercises,
          athleticProfile,
          machines: machinesList,
          rejectedIds: swapPickerState.rejectedIds || [],
          targetPartName,
        });

        const hasLiveRpcAlternatives =
          swapRpcAlternatives?.equipmentFilter === swapEquipmentFilter &&
          Array.isArray(swapRpcAlternatives?.variants) &&
          swapRpcAlternatives.variants.length > 0;
        const computedVariants = hasLiveRpcAlternatives
          ? swapRpcAlternatives.variants
          : localComputedVariants;

        const enrichedVariants = computedVariants.map((v) => ({
          raw: v,
          specificEquip: deduceSpecificEquipmentLabel(v),
          displayEquip:
            String(v.machine_name || '').trim() || deduceSpecificEquipmentLabel(v),
          liveOccupancy:
            v.ocupacionActual !== undefined && v.ocupacionActual !== null
              ? Math.round(Number(v.ocupacionActual))
              : v.saturation_pct !== undefined && v.saturation_pct !== null
              ? Math.round(Number(v.saturation_pct))
              : null,
        }));
        const availableFilterChips =
          hasLiveRpcAlternatives || swapEquipmentFilter !== 'Todos'
            ? SWAP_EQUIPMENT_CHIPS
            : ['Todos'].concat(
                SWAP_EQUIPMENT_CHIPS.slice(1).filter((chip) =>
                  enrichedVariants.some((ev) => ev.specificEquip === chip)
                )
              );
        const visibleVariants =
          hasLiveRpcAlternatives || swapEquipmentFilter === 'Todos'
            ? enrichedVariants
            : enrichedVariants.filter((ev) => ev.specificEquip === swapEquipmentFilter);

        const closeSwapPickerModal = () => {
          if (isApplyingSwap) return;
          setSelectedSwapCandidate(null);
          setSwapPickerState(null);
        };

        const modalNode = (
          <div
            className="fixed inset-0 z-[999] flex items-center justify-center bg-black/85 backdrop-blur-sm p-4 pb-8 touch-none overscroll-none"
            onClick={closeSwapPickerModal}
          >
            <div
              data-swap-modal="true"
              className="w-full max-w-md rounded-3xl border border-zinc-800 bg-[#141417] text-white shadow-2xl overflow-hidden max-h-[85dvh] flex flex-col touch-auto"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header fijo */}
              <div className="shrink-0">
                <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800">
                  <div className="min-w-0">
                    <div className="text-[10px] font-black uppercase tracking-wider text-[#DC2626]">
                      Cambiar ejercicio · {swapPickerState.muscleLabel}
                    </div>
                    <h3 className="text-sm font-black text-white truncate">
                      {swapPickerState.isBiserie
                        ? swapPickerState.swapMode === 'part1'
                          ? `Reemplazar Ej. 1: ${swapPickerState.partA}`
                          : swapPickerState.swapMode === 'part2'
                          ? `Reemplazar Ej. 2: ${swapPickerState.partB}`
                          : 'Convertir biserie a ejercicio normal'
                        : `Alternativas para ${swapPickerState.currentName}`}
                    </h3>
                  </div>
                  <button
                    type="button"
                    disabled={isApplyingSwap}
                    onClick={closeSwapPickerModal}
                    className="h-8 w-8 rounded-full border border-zinc-700 bg-zinc-900 flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer disabled:opacity-50"
                    aria-label="Cerrar variantes"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* Opciones de biserie si el bloque actual tiene " VS " */}
                {swapPickerState.isBiserie && (
                  <div className="px-4 pt-3 pb-2 border-b border-zinc-800/80 space-y-1.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                      ¿Qué parte de la biserie deseas cambiar?
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {[
                        { id: 'part1', label: 'Ejercicio 1' },
                        { id: 'part2', label: 'Ejercicio 2' },
                        { id: 'convert_single', label: 'Pasar a normal' },
                      ].map((opt) => {
                        const active = swapPickerState.swapMode === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            disabled={isApplyingSwap}
                            onClick={() => {
                              setSelectedSwapCandidate(null);
                              setSwapEquipmentFilter('Todos');
                              setSwapPickerState((prev) =>
                                prev ? { ...prev, swapMode: opt.id } : prev
                              );
                            }}
                            className={`rounded-xl px-2 py-1.5 text-[11px] font-extrabold border transition cursor-pointer disabled:opacity-50 ${
                              active
                                ? 'border-[#DC2626] bg-[#DC2626] text-white'
                                : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:text-white'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Selector de alcance: Solo por hoy vs Guardar en mi rutina */}
                <div className="px-4 py-2.5 border-b border-zinc-800/80 flex items-center justify-between gap-2 bg-zinc-950/50">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    Aplicar cambio:
                  </span>
                  <div className="inline-flex rounded-xl border border-zinc-800 bg-zinc-900 p-0.5">
                    {[
                      { id: 'today', label: 'Solo por hoy' },
                      { id: 'persist', label: 'Guardar en mi rutina' },
                    ].map((sc) => {
                      const active = (swapPickerState.applyScope || 'today') === sc.id;
                      return (
                        <button
                          key={sc.id}
                          type="button"
                          disabled={isApplyingSwap}
                          onClick={() =>
                            setSwapPickerState((prev) =>
                              prev ? { ...prev, applyScope: sc.id } : prev
                            )
                          }
                          className={`rounded-lg px-2.5 py-1 text-[11px] font-extrabold transition cursor-pointer disabled:opacity-50 ${
                            active
                              ? 'bg-[#DC2626] text-white'
                              : 'text-zinc-400 hover:text-white'
                          }`}
                        >
                          {sc.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {availableFilterChips.length > 1 && (
                  <div
                    data-swap-scroll-x="true"
                    className="px-4 pt-2.5 pb-1.5 flex items-center gap-1.5 overflow-x-auto border-b border-zinc-800/70"
                  >
                    {availableFilterChips.map((chip) => {
                      const active = swapEquipmentFilter === chip;
                      return (
                        <button
                          key={chip}
                          type="button"
                          disabled={isApplyingSwap}
                          onClick={() => {
                            setSelectedSwapCandidate(null);
                            setSwapEquipmentFilter(chip);
                          }}
                          className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-extrabold border transition cursor-pointer disabled:opacity-50 ${
                            active
                              ? 'border-[#DC2626] bg-[#DC2626] text-white'
                              : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:text-white'
                          }`}
                        >
                          {chip}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Lista con scroll interno exclusivo */}
              <div
                data-swap-scroll-y="true"
                className="flex-1 overflow-y-auto overscroll-contain touch-pan-y p-4 space-y-2"
              >
                {visibleVariants.length === 0 ? (
                  <div className="rounded-2xl border border-zinc-800 bg-[#0A0A0B] p-4 text-center space-y-2.5">
                    <p className="text-xs text-zinc-400">
                      No hay más alternativas disponibles sin repetir ejercicios del día o descartados.
                    </p>
                    {(swapPickerState.rejectedIds || []).length > 0 && (
                      <button
                        type="button"
                        disabled={isApplyingSwap}
                        onClick={() => {
                          setSelectedSwapCandidate(null);
                          setSwapPickerState((prev) =>
                            prev ? { ...prev, rejectedIds: [] } : prev
                          );
                        }}
                        className="rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-bold text-white hover:border-[#DC2626] cursor-pointer disabled:opacity-50"
                      >
                        Restablecer descartados
                      </button>
                    )}
                  </div>
                ) : (
                  visibleVariants.map(({ raw: variant, displayEquip, liveOccupancy }, vIdx) => {
                    const isSelected = Boolean(
                      selectedSwapCandidate &&
                        ((variant.id !== undefined &&
                          variant.id !== null &&
                          selectedSwapCandidate.id !== undefined &&
                          selectedSwapCandidate.id !== null &&
                          String(selectedSwapCandidate.id) === String(variant.id)) ||
                          String(selectedSwapCandidate.ejercicio || selectedSwapCandidate.name || '')
                            .trim()
                            .toLowerCase() ===
                            String(variant.ejercicio || variant.name || '').trim().toLowerCase())
                    );
                    return (
                      <div
                        key={`${variant.id || variant.name}-${vIdx}`}
                        className={`rounded-2xl border p-3.5 transition flex items-center justify-between gap-2.5 ${
                          isSelected
                            ? 'border-[#DC2626] ring-2 ring-[#DC2626]/60 bg-[#DC2626]/10'
                            : 'border-zinc-800 bg-[#0A0A0B] hover:border-zinc-600'
                        }`}
                      >
                        <button
                          type="button"
                          disabled={isApplyingSwap}
                          onClick={() => setSelectedSwapCandidate(variant)}
                          className="min-w-0 flex-1 text-left cursor-pointer space-y-0.5 flex items-center gap-2.5 disabled:opacity-60"
                        >
                          <div
                            className={`h-5 w-5 shrink-0 rounded-full border flex items-center justify-center transition ${
                              isSelected
                                ? 'border-[#DC2626] bg-[#DC2626] text-white'
                                : 'border-zinc-700 bg-zinc-900 text-transparent'
                            }`}
                          >
                            <Check className="h-3 w-3" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-sm sm:text-base font-semibold text-white leading-snug">
                              {variant.ejercicio || variant.name}
                            </div>
                            <div className="text-xs text-zinc-400">
                              {variant.muscle_group || swapPickerState.muscleLabel} · {displayEquip}
                              {Number.isFinite(liveOccupancy) ? ` · ${liveOccupancy}% ocupación` : ''}
                            </div>
                          </div>
                        </button>
                        <button
                          type="button"
                          disabled={isApplyingSwap}
                          title="Descartar y ver otra opción"
                          onClick={() => {
                            const rejectTokens = [
                              String(variant.id || '').trim(),
                              String(variant.name || variant.ejercicio || '').trim(),
                            ].filter(Boolean);
                            setSelectedSwapCandidate(null);
                            setSwapPickerState((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    rejectedIds: Array.from(
                                      new Set([...(prev.rejectedIds || []), ...rejectTokens])
                                    ),
                                  }
                                : prev
                            );
                          }}
                          className="shrink-0 rounded-xl border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-[11px] font-bold text-zinc-300 hover:border-amber-500 hover:text-amber-300 cursor-pointer disabled:opacity-50"
                        >
                          Otra
                        </button>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Footer fijo con Cancelar y Confirmar cambio */}
              <div className="shrink-0 border-t border-zinc-800 bg-[#141417] px-4 py-3 flex items-center gap-2.5">
                <button
                  type="button"
                  disabled={isApplyingSwap}
                  onClick={closeSwapPickerModal}
                  className="flex-1 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2.5 text-xs font-extrabold text-zinc-200 hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={!selectedSwapCandidate || isApplyingSwap}
                  onClick={async () => {
                    if (!selectedSwapCandidate || isApplyingSwap) return;
                    setIsApplyingSwap(true);
                    try {
                      await applySwapCandidate(
                        swapPickerState.dayKey,
                        swapPickerState.exIdx,
                        selectedSwapCandidate,
                        {
                          swapMode: swapPickerState.swapMode,
                          originalExercise: swapPickerState.originalExercise,
                          applyScope: swapPickerState.applyScope,
                        }
                      );
                    } finally {
                      setIsApplyingSwap(false);
                      setSelectedSwapCandidate(null);
                      setSwapPickerState(null);
                    }
                  }}
                  className="flex-[1.4] rounded-xl bg-[#DC2626] px-3 py-2.5 text-xs font-extrabold text-white hover:bg-[#B91C1C] transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  {isApplyingSwap ? 'Aplicando...' : 'Confirmar cambio'}
                </button>
              </div>
            </div>
          </div>
        );

        return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
      })()}

      {/* Modal Ficha Profesional "Conoce a tu Coach — Lic. Nutrición Osvaldo Sánchez" */}
      {osvaldoCoachModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4 pb-8"
          onClick={() => setOsvaldoCoachModalOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-3xl border border-zinc-800 bg-[#141417] text-white shadow-2xl overflow-hidden max-h-[88vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800">
              <div className="flex items-center gap-3 min-w-0">
                {(() => {
                  const osvaldoObj = activeCoachesList.find((c) => /osvaldo/i.test(c?.name || ''));
                  const osvaldoAvatar = osvaldoObj?.photo_url || osvaldoObj?.avatar_url || '';
                  return osvaldoAvatar ? (
                    <img
                      src={osvaldoAvatar}
                      alt="Lic. Nutrición Osvaldo Sánchez"
                      className="h-11 w-11 rounded-full object-cover border border-[#DC2626]/70 shrink-0"
                    />
                  ) : (
                    <div className="h-11 w-11 rounded-full bg-[#DC2626] text-white font-black text-sm flex items-center justify-center shrink-0">
                      OS
                    </div>
                  );
                })()}
                <div className="min-w-0">
                  <div className="text-sm font-black text-white truncate">
                    Lic. Nutrición Osvaldo Sánchez
                  </div>
                  <div className="text-xs text-zinc-400 truncate">
                    Nutrición Clínica y Deportiva
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOsvaldoCoachModalOpen(false)}
                className="h-8 w-8 rounded-full border border-zinc-700 bg-zinc-900 flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer shrink-0"
                aria-label="Cerrar ficha de coach"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="overflow-y-auto p-5 space-y-4">
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/75 px-3.5 py-2.5 text-center italic text-xs font-semibold text-zinc-200">
                &ldquo;Un día a la vez.&rdquo;
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  Especialidades
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {OSVALDO_SPECIALTIES.map((spec) => (
                    <span
                      key={spec}
                      className="rounded-full border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-bold text-zinc-200"
                    >
                      {spec}
                    </span>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-zinc-800 bg-zinc-950 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setOsvaldoBioExpanded((p) => !p)}
                  className="w-full px-4 py-3 flex items-center justify-between text-xs font-black text-white cursor-pointer"
                >
                  <span>Presentación y Filosofía</span>
                  {osvaldoBioExpanded ? (
                    <ChevronUp className="h-4 w-4 text-zinc-400" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-zinc-400" />
                  )}
                </button>
                {osvaldoBioExpanded && (
                  <div className="px-4 pb-4 space-y-2.5 text-xs text-zinc-300 leading-relaxed max-h-[45vh] overflow-y-auto border-t border-zinc-800 pt-3">
                    {OSVALDO_BIO_PARAGRAPHS.map((p, idx) => (
                      <p key={idx}>{p}</p>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  disabled={coachRequestCooldown.isLocked}
                  onClick={() => {
                    setFreqErrorMsg('');
                    setFreqStatusMsg('');
                    const osvaldoMatch = activeCoachesList.find((c) =>
                      /osvaldo/i.test(String(c?.name || ''))
                    );
                    if (osvaldoMatch?.id) {
                      setSelectedCoachId(osvaldoMatch.id);
                    }
                    setOsvaldoCoachModalOpen(false);
                    setIsCoachRequestExpanded(true);
                  }}
                  className="w-full rounded-xl bg-[#DC2626] py-3 px-4 text-xs sm:text-sm font-black text-white hover:bg-red-700 disabled:opacity-50 transition cursor-pointer"
                >
                  {coachRequestCooldown.isLocked
                    ? `Podrás solicitar cambio en ${coachRequestCooldown.daysRemaining}d`
                    : 'Elegir como mi Coach / Solicitar valoración'}
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <a
                    href={`https://wa.me/5219711160394?text=${encodeURIComponent(
                      `Hola Lic. Osvaldo Sánchez, soy ${member?.nombre || 'socio'} en ${tenantBrandName} y me gustaría pedir asesoría sobre mi plan.`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-xl border border-zinc-700 bg-zinc-900 py-2.5 px-3 text-center text-xs font-bold text-white hover:border-[#DC2626] inline-flex items-center justify-center gap-1.5"
                  >
                    <Phone className="h-3.5 w-3.5 text-[#DC2626]" />
                    <span>WhatsApp 971 116 03 94</span>
                  </a>
                  <a
                    href="https://instagram.com/osvaldo_sanchez99"
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-xl border border-zinc-700 bg-zinc-900 py-2.5 px-3 text-center text-xs font-bold text-white hover:border-[#DC2626] inline-flex items-center justify-center gap-1.5"
                  >
                    <ExternalLink className="h-3.5 w-3.5 text-[#DC2626]" />
                    <span>@osvaldo_sanchez99</span>
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Árbol Atlético en 2 Pasos + Semáforo de Lesiones */}
      {athleticWizardOpen && (() => {
        const selectedDiscObj =
          DISCIPLINE_OPTIONS.find((d) => d.id === formDiscipline) || DISCIPLINE_OPTIONS[0];
        const previewAge = formBirthDate
          ? computeAgeFromBirthDate(formBirthDate)
          : athleticProfile.age;

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
            onClick={() => setAthleticWizardOpen(false)}
          >
            <div
              className="w-full max-w-lg rounded-3xl border border-zinc-800 bg-[#141417] text-white shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800">
                <div className="flex items-center gap-2">
                  <HeartPulse className="h-4 w-4 text-[#DC2626]" />
                  <span className="text-sm font-black uppercase tracking-wide text-white">
                    Mi Perfil Deportivo · Paso {athleticStep} de 2
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setAthleticWizardOpen(false)}
                  className="h-8 w-8 rounded-full border border-zinc-700 bg-zinc-900 flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer"
                  aria-label="Cerrar configuración atlética"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="overflow-y-auto p-5 space-y-4">
                {athleticStep === 1 ? (
                  <>
                    <div className="space-y-2">
                      <div className="text-xs font-black uppercase tracking-wider text-zinc-400">
                        1. Elige tu Disciplina
                      </div>
                      <div className="space-y-2">
                        {DISCIPLINE_OPTIONS.map((disc) => {
                          const chosen = formDiscipline === disc.id;
                          return (
                            <button
                              key={disc.id}
                              type="button"
                              onClick={() => {
                                setFormDiscipline(disc.id);
                                setFormSubGoal(disc.subGoals[0]?.id || 'hypertrophy');
                              }}
                              className={`w-full text-left rounded-2xl border p-3.5 transition cursor-pointer ${
                                chosen
                                  ? 'border-[#DC2626] bg-[#DC2626]/20 ring-1 ring-[#DC2626]/50'
                                  : 'border-zinc-800 bg-zinc-900/75 hover:border-zinc-600'
                              }`}
                            >
                              <div className="text-sm font-black text-white">{disc.label}</div>
                              <div className="text-xs text-zinc-400 mt-0.5">{disc.description}</div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="text-xs font-black uppercase tracking-wider text-zinc-400">
                        Sub-objetivo
                      </div>
                      <div className="grid grid-cols-1 gap-2">
                        {selectedDiscObj.subGoals.map((sg) => {
                          const active = formSubGoal === sg.id;
                          return (
                            <button
                              key={sg.id}
                              type="button"
                              onClick={() => setFormSubGoal(sg.id)}
                              className={`text-left rounded-2xl border px-3.5 py-2.5 transition cursor-pointer ${
                                active
                                  ? 'border-[#DC2626] bg-[#DC2626] text-white'
                                  : 'border-zinc-800 bg-zinc-900 text-zinc-200 hover:border-zinc-600'
                              }`}
                            >
                              <div className="text-xs font-black">{sg.label}</div>
                              <div
                                className={`text-[11px] ${
                                  active ? 'text-red-100' : 'text-zinc-400'
                                }`}
                              >
                                {sg.hint}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setAthleticStep(2)}
                      className="w-full rounded-2xl bg-[#DC2626] py-3.5 text-sm font-black text-white hover:bg-red-700 transition cursor-pointer"
                    >
                      Siguiente: Edad, Nivel y Lesiones →
                    </button>
                  </>
                ) : (
                  <form onSubmit={handleSaveAthleticProfile} className="space-y-4">
                    <div>
                      <label className="block text-xs font-black uppercase tracking-wider text-zinc-400 mb-1.5">
                        Fecha de nacimiento {previewAge ? `(${previewAge} años)` : ''}
                      </label>
                      <input
                        type="date"
                        value={formBirthDate}
                        onChange={(e) => setFormBirthDate(e.target.value)}
                        className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-sm text-white"
                      />
                    </div>

                    <div className="space-y-2">
                      <div className="text-xs font-black uppercase tracking-wider text-zinc-400">
                        Semáforo de Lesiones (Zona)
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {INJURY_ZONES.map((z) => {
                          const active = formInjuryZone === z.id;
                          return (
                            <button
                              key={z.id}
                              type="button"
                              onClick={() => {
                                setFormInjuryZone(z.id);
                                if (z.id === 'none') {
                                  setFormInjurySeverity('none');
                                } else if (formInjurySeverity === 'none') {
                                  setFormInjurySeverity('mild');
                                }
                              }}
                              className={`rounded-xl border px-3 py-1.5 text-xs font-black transition cursor-pointer ${
                                active
                                  ? 'border-[#DC2626] bg-[#DC2626] text-white'
                                  : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-600'
                              }`}
                            >
                              {z.label}
                            </button>
                          );
                        })}
                      </div>

                      {formInjuryZone !== 'none' && (
                        <div className="grid grid-cols-1 gap-2 pt-2">
                          {INJURY_SEVERITIES.map((sv) => {
                            const active = formInjurySeverity === sv.id;
                            return (
                              <button
                                key={sv.id}
                                type="button"
                                onClick={() => setFormInjurySeverity(sv.id)}
                                className={`text-left rounded-2xl border px-3.5 py-2.5 transition cursor-pointer ${
                                  active
                                    ? sv.id === 'acute'
                                      ? 'border-[#DC2626] bg-[#DC2626]/25'
                                      : 'border-amber-500 bg-amber-950/50'
                                    : 'border-zinc-800 bg-zinc-900 hover:border-zinc-600'
                                }`}
                              >
                                <div className="text-xs font-black text-white">
                                  {sv.emoji} {sv.label}
                                </div>
                                <div className="text-[11px] text-zinc-400">{sv.hint}</div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {athleticSaveFeedback && (
                      <div className="rounded-xl border border-[#DC2626]/50 bg-[#DC2626]/15 px-3 py-2 text-xs font-bold text-red-100">
                        {athleticSaveFeedback}
                      </div>
                    )}

                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setAthleticStep(1)}
                        className="rounded-2xl border border-zinc-700 bg-zinc-900 px-4 py-3 text-xs font-bold text-zinc-200 hover:border-white cursor-pointer"
                      >
                        ← Atrás
                      </button>
                      <button
                        type="submit"
                        disabled={isSavingAthleticProfile}
                        className="flex-1 rounded-2xl bg-[#DC2626] py-3 text-xs sm:text-sm font-black text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                      >
                        {isSavingAthleticProfile ? 'Guardando...' : 'Guardar y adaptar rutina'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal Z-50: Editor Circular de Foto de Perfil (Arrastre PointerEvents + Zoom 1x–3x) */}
      {avatarCropper && (() => {
        const { previewUrl, imgWidth, imgHeight } = avatarCropper;
        const coverScale = Math.max(
          AVATAR_CROP_VIEWPORT_PX / imgWidth,
          AVATAR_CROP_VIEWPORT_PX / imgHeight
        );
        const totalScale = coverScale * Math.max(1, Math.min(3, avatarCropZoom));
        const dispW = imgWidth * totalScale;
        const dispH = imgHeight * totalScale;
        const clamped = clampAvatarCropOffset(
          avatarCropOffset.x,
          avatarCropOffset.y,
          imgWidth,
          imgHeight,
          avatarCropZoom
        );
        const leftPx = (AVATAR_CROP_VIEWPORT_PX - dispW) / 2 + clamped.x;
        const topPx = (AVATAR_CROP_VIEWPORT_PX - dispH) / 2 + clamped.y;

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-sm p-4"
            onClick={() => {
              if (!isUploadingAvatar) closeAvatarCropper();
            }}
          >
            <div
              className="w-full max-w-sm rounded-3xl border border-zinc-800 bg-[#141417] text-white shadow-2xl p-5 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-black uppercase tracking-wide text-white">
                    Ajustar foto de perfil
                  </h3>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    Arrastra con el dedo y ajusta el zoom dentro del círculo.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isUploadingAvatar}
                  onClick={closeAvatarCropper}
                  className="h-8 w-8 rounded-full border border-zinc-700 bg-zinc-900 flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer disabled:opacity-50"
                  aria-label="Cerrar editor de foto"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex justify-center">
                <div
                  style={{ width: AVATAR_CROP_VIEWPORT_PX, height: AVATAR_CROP_VIEWPORT_PX }}
                  onPointerDown={(e) => {
                    if (isUploadingAvatar) return;
                    e.currentTarget.setPointerCapture?.(e.pointerId);
                    avatarCropDragRef.current = {
                      startX: e.clientX,
                      startY: e.clientY,
                      originX: clamped.x,
                      originY: clamped.y,
                    };
                  }}
                  onPointerMove={(e) => {
                    const drag = avatarCropDragRef.current;
                    if (!drag) return;
                    const nextX = drag.originX + (e.clientX - drag.startX);
                    const nextY = drag.originY + (e.clientY - drag.startY);
                    setAvatarCropOffset(
                      clampAvatarCropOffset(nextX, nextY, imgWidth, imgHeight, avatarCropZoom)
                    );
                  }}
                  onPointerUp={(e) => {
                    avatarCropDragRef.current = null;
                    e.currentTarget.releasePointerCapture?.(e.pointerId);
                  }}
                  onPointerCancel={() => {
                    avatarCropDragRef.current = null;
                  }}
                  className="relative rounded-full overflow-hidden border-2 border-[#DC2626] bg-black touch-none select-none cursor-grab active:cursor-grabbing shadow-[0_0_24px_rgba(220,38,38,0.25)]"
                >
                  <img
                    ref={avatarCropImgRef}
                    src={previewUrl}
                    alt="Vista previa recorte de avatar"
                    draggable={false}
                    style={{
                      position: 'absolute',
                      left: `${leftPx}px`,
                      top: `${topPx}px`,
                      width: `${dispW}px`,
                      height: `${dispH}px`,
                      maxWidth: 'none',
                      pointerEvents: 'none',
                    }}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-bold text-zinc-400">
                  <span>Zoom</span>
                  <span className="font-mono text-white">{avatarCropZoom.toFixed(2)}x</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={3}
                  step={0.01}
                  disabled={isUploadingAvatar}
                  value={avatarCropZoom}
                  onChange={(e) => {
                    const nextZoom = Number(e.target.value) || 1;
                    setAvatarCropZoom(nextZoom);
                    setAvatarCropOffset((prev) =>
                      clampAvatarCropOffset(prev.x, prev.y, imgWidth, imgHeight, nextZoom)
                    );
                  }}
                  className="w-full accent-[#DC2626] cursor-pointer"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={isUploadingAvatar}
                  onClick={closeAvatarCropper}
                  className="rounded-xl border border-zinc-700 bg-zinc-900 py-2.5 px-4 text-xs font-bold text-zinc-200 hover:border-zinc-500 cursor-pointer disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={isUploadingAvatar}
                  onClick={handleConfirmAvatarCrop}
                  className="rounded-xl bg-[#DC2626] py-2.5 px-4 text-xs font-black text-white hover:bg-red-700 cursor-pointer disabled:opacity-50"
                >
                  {isUploadingAvatar ? 'Subiendo...' : 'Guardar foto'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Bottom Sheet Limpio: Solicitar rutina personalizada o cambio */}
      {isCoachRequestExpanded && (() => {
        const requestSheetNode = (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Solicitar rutina"
            onClick={() => setIsCoachRequestExpanded(false)}
            className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-[#121214] border-t sm:border border-white/10 rounded-t-3xl sm:rounded-3xl w-full max-w-md max-h-[88vh] overflow-y-auto p-5 pb-[max(2.5rem,env(safe-area-inset-bottom))] text-white shadow-2xl space-y-4"
            >
              {/* Cabecera sticky */}
              <div className="sticky -top-5 -mx-5 px-5 pt-4 pb-3 bg-[#121214]/95 backdrop-blur-md border-b border-white/10 flex items-center justify-between gap-3 z-10">
                <div>
                  <h2 className="text-base font-black text-white tracking-tight">
                    Solicitar rutina
                  </h2>
                  <p className="text-[11px] text-zinc-400">
                    Personaliza tu entrenamiento con tu coach
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsCoachRequestExpanded(false)}
                  aria-label="Cerrar modal de solicitar rutina"
                  className="h-8 w-8 rounded-full border border-white/15 bg-white/[0.05] inline-flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/[0.1] transition cursor-pointer shrink-0"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {coachRequestCooldown.isLocked ? (
                <div className="space-y-3 pt-1">
                  <div
                    role="status"
                    className="rounded-xl border border-amber-500/50 bg-amber-950/40 p-3 text-xs font-bold text-amber-200 flex items-start gap-2"
                  >
                    <Lock className="h-4 w-4 shrink-0 mt-0.5 text-amber-400" />
                    <span>
                      Coach solicitado · Podrás pedir un nuevo cambio en{' '}
                      {coachRequestCooldown.daysRemaining}{' '}
                      {coachRequestCooldown.daysRemaining === 1 ? 'día' : 'días'}.
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled
                    className="w-full rounded-xl bg-zinc-800 text-zinc-500 px-4 py-2.5 text-xs font-black cursor-not-allowed opacity-70 inline-flex items-center justify-center gap-2"
                  >
                    <Lock className="h-3.5 w-3.5" />
                    Solicitud bloqueada por periodo de 30 días
                  </button>
                </div>
              ) : (
                <>
                  {/* Paso 1 */}
                  <div className="space-y-2">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                      1. Elige con quién entrenar
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {activeCoachesList.map((c) => {
                        const isChosen = selectedCoachObj?.id === c.id;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              setSelectedCoachId(c.id);
                              setFreqErrorMsg('');
                              setFreqStatusMsg('');
                            }}
                            className={`text-left rounded-xl border p-3 transition cursor-pointer ${
                              isChosen
                                ? 'border-[#E10600] bg-[#211013] ring-1 ring-[#E10600]/40'
                                : 'border-zinc-800 bg-zinc-950 hover:border-zinc-600'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs sm:text-sm font-black text-white truncate">
                                {c.name}
                              </span>
                              {isChosen && (
                                <span className="rounded-full bg-[#E10600] px-2 py-0.5 text-[10px] font-extrabold text-white shrink-0">
                                  Elegido
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-zinc-400 mt-0.5 line-clamp-2">
                              {c.specialty || 'Entrenamiento y Coaching Personalizado'}
                            </div>
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCoachId('__general__');
                          setFreqErrorMsg('');
                          setFreqStatusMsg('');
                        }}
                        className={`text-left rounded-xl border p-3 transition cursor-pointer ${
                          selectedCoachObj?.id === '__general__'
                            ? 'border-[#E10600] bg-[#211013] ring-1 ring-[#E10600]/40'
                            : 'border-zinc-800 bg-zinc-950 hover:border-zinc-600'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs sm:text-sm font-black text-white truncate">
                            Rutina General {tenantBrandName}
                          </span>
                          {selectedCoachObj?.id === '__general__' && (
                            <span className="rounded-full bg-[#E10600] px-2 py-0.5 text-[10px] font-extrabold text-white shrink-0">
                              Elegido
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-zinc-400 mt-0.5 line-clamp-2">
                          Programa automatizado adaptado a tu objetivo y nivel
                        </div>
                      </button>
                    </div>
                  </div>

                  {/* Paso 2 */}
                  <div className="space-y-2">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                      2. ¿Qué objetivo buscas?
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {ADVISORY_GOALS.map((goalOpt) => {
                        const active = advisoryGoal === goalOpt;
                        return (
                          <button
                            key={goalOpt}
                            type="button"
                            onClick={() => {
                              setAdvisoryGoal(goalOpt);
                              setFreqErrorMsg('');
                              setFreqStatusMsg('');
                            }}
                            className={`text-left rounded-xl border px-3 py-2 text-xs font-extrabold transition cursor-pointer ${
                              active
                                ? 'border-[#DC2626] bg-[#DC2626]/20 text-red-100'
                                : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-600'
                            }`}
                          >
                            {goalOpt}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Paso 3 */}
                  <div className="space-y-2.5">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                      3. Nota o molestia física (opcional)
                    </label>
                    <textarea
                      rows={2}
                      value={freqNote}
                      onChange={(e) => setFreqNote(e.target.value)}
                      placeholder="Ej. Quiero enfocarme más en espalda/pierna, tengo una molestia en hombro, o quiero cambiar mi rutina actual..."
                      className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-base sm:text-sm text-white placeholder-zinc-500 resize-none"
                    />

                    <button
                      type="button"
                      disabled={isSubmittingFreq || coachRequestCooldown.isLocked}
                      onClick={handleFrequencySubmit}
                      className="w-full rounded-xl bg-[#E10600] text-white px-4 py-3 text-sm font-black hover:brightness-110 disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer shadow-md"
                    >
                      <Send className="h-4 w-4 shrink-0" />
                      <span>{isSubmittingFreq ? 'Enviando solicitud...' : 'Enviar solicitud'}</span>
                    </button>
                  </div>
                </>
              )}

              {freqErrorMsg && (
                <div className="rounded-xl border border-red-500/60 bg-red-950/60 p-2.5 text-xs font-semibold text-red-200">
                  {freqErrorMsg}
                </div>
              )}
              {freqStatusMsg && (
                <div className="rounded-xl border border-[#DC2626]/60 bg-[#DC2626]/15 p-3 space-y-2.5 text-xs font-semibold text-red-100">
                  <div>{freqStatusMsg}</div>
                  {lastSubmittedCoachReq && (
                    <a
                      href={(() => {
                        const coachDigits = normalizePhone(
                          lastSubmittedCoachReq.coachPhone ||
                            selectedCoachObj?.phone ||
                            gymConfig?.whatsappNumero ||
                            ''
                        );
                        const formattedTarget =
                          coachDigits.length === 10 ? `521${coachDigits}` : coachDigits;
                        const coachTargetLabel =
                          lastSubmittedCoachReq.coachName || selectedCoachObj?.name || coachNombre;
                        const waTarget =
                          /osvaldo/i.test(coachTargetLabel) && !formattedTarget
                            ? '5219711160394'
                            : formattedTarget || '5219711160394';
                        const msg = `Hola ${coachTargetLabel}, soy ${member?.nombre || 'socio'} (${
                          member?.telefono || ''
                        }). Acabo de enviarte una solicitud de asesoría (${
                          lastSubmittedCoachReq.request_type || advisoryGoal
                        }) en ${tenantBrandName}.${
                          lastSubmittedCoachReq.nota ? ` Mensaje: ${lastSubmittedCoachReq.nota}` : ''
                        }`;
                        return `https://wa.me/${waTarget}?text=${encodeURIComponent(msg)}`;
                      })()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#DC2626] px-3.5 py-2 text-xs font-extrabold text-white hover:bg-red-700 transition shadow-sm"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Enviar WhatsApp directo a{' '}
                      {lastSubmittedCoachReq.coachName || selectedCoachObj?.name || coachNombre}
                    </a>
                  )}
                </div>
              )}

              {memberFrequencyRequests.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-zinc-800">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Tus solicitudes recientes
                  </div>
                  {memberFrequencyRequests.slice(0, 2).map((req) => (
                    <div
                      key={req.id}
                      className="rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-bold text-white block truncate">
                          {req.request_type || req.muscle || 'Asesoría personalizada'}
                        </span>
                        {(req.coach_name || req.coachName) && (
                          <span className="text-[11px] text-zinc-400">
                            Coach: {req.coach_name || req.coachName}
                          </span>
                        )}
                      </div>
                      <span className="rounded-full bg-zinc-800 px-2.5 py-0.5 text-[10px] font-bold uppercase text-zinc-200 shrink-0">
                        {req.estado || req.status || 'pendiente'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        );
        return typeof document !== 'undefined'
          ? createPortal(requestSheetNode, document.body)
          : requestSheetNode;
      })()}

      {/* Bottom Sheet interactivo: Tu siguiente rango */}
      {rankSheetInfo && (() => {
        const info = rankSheetInfo.rankInfo;
        const sheetNode = (
          <div
            className="fixed inset-0 z-[105] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm animate-bh-pop"
            onClick={() => setRankSheetInfo(null)}
          >
            <div
              className="w-full max-w-md rounded-t-3xl sm:rounded-3xl border-t sm:border border-white/10 bg-[#121214] p-5 pb-[max(env(safe-area-inset-bottom),1.5rem)] space-y-4 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <span className="text-[10px] font-black uppercase tracking-widest text-zinc-400">
                    Tu siguiente rango
                  </span>
                  <h3 className="text-base font-black text-white truncate mt-0.5">
                    {rankSheetInfo.exerciseName}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setRankSheetInfo(null)}
                  aria-label="Cerrar detalle de rango"
                  className="h-8 w-8 rounded-full border border-white/12 bg-white/[0.04] flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer shrink-0"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="rounded-2xl border border-white/[0.08] bg-[#18181D] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-black ${info.colorClasses.badge}`}
                  >
                    ◆ {info.currentRank}
                  </span>
                  {info.nextRank ? (
                    <span className="text-xs font-bold text-zinc-300">
                      Meta → <strong className="text-white">{info.nextRank}</strong>
                    </span>
                  ) : (
                    <span className="text-xs font-black text-violet-300">
                      ¡Rango máximo alcanzado!
                    </span>
                  )}
                </div>

                <div className="h-2 w-full rounded-full bg-white/[0.08] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${info.colorClasses.bar}`}
                    style={{ width: `${info.progressPct}%` }}
                  />
                </div>

                <div className="rounded-xl border border-white/10 bg-zinc-950/70 p-3 text-center space-y-1">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Objetivo exacto para subir
                  </div>
                  <div className="font-mono text-2xl font-black text-white">
                    {info.nextTargetKg} × {info.nextTargetReps}
                  </div>
                  <p className="text-[11px] text-zinc-400 leading-relaxed">
                    Elige estos kg × reps en tu próxima serie o mejóralos para obtener el siguiente rango.
                  </p>
                </div>

                {info.estimated1RM > 0 && (
                  <div className="text-center text-[11px] font-mono text-zinc-400">
                    1RM estimado actual: <strong className="text-zinc-200">{info.estimated1RM} kg</strong>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const name = rankSheetInfo.exerciseName;
                    const muscle = rankSheetInfo.muscleGroup;
                    setRankSheetInfo(null);
                    openExerciseProgressModal(name, muscle);
                  }}
                  className="rounded-full border border-white/15 bg-white/[0.05] py-2.5 text-xs font-bold text-white hover:bg-white/[0.1] cursor-pointer inline-flex items-center justify-center gap-1.5"
                >
                  <TrendingUp className="h-3.5 w-3.5 text-amber-300" />
                  <span>Ver curva 1RM</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRankSheetInfo(null)}
                  className="rounded-full bg-white py-2.5 text-xs font-black text-zinc-950 hover:bg-zinc-200 cursor-pointer"
                >
                  Entendido
                </button>
              </div>
            </div>
          </div>
        );
        return typeof document !== 'undefined' ? createPortal(sheetNode, document.body) : sheetNode;
      })()}

      {/* Modal de Conflicto: ¡Tienes un entrenamiento en progreso! */}
      {workoutConflictPrompt && (() => {
        const conflictNode = (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Entrenamiento en progreso"
            onClick={() => setWorkoutConflictPrompt(null)}
            className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4 animate-bh-pop"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-3xl border border-white/12 bg-[#121215] p-5 pb-[max(env(safe-area-inset-bottom),1.25rem)] text-white shadow-2xl space-y-4"
            >
              <div className="space-y-1.5 text-center">
                <div className="h-11 w-11 rounded-2xl border border-sky-500/35 bg-sky-500/15 text-sky-400 mx-auto flex items-center justify-center">
                  <Dumbbell className="h-5 w-5" />
                </div>
                <h2 className="text-base sm:text-lg font-black text-white">
                  ¡Tienes un entrenamiento en progreso!
                </h2>
                <p className="text-xs text-zinc-400">
                  Ya iniciaste{' '}
                  <strong className="text-zinc-200">
                    {activeWorkoutContext?.title || 'una sesión'}
                  </strong>
                  . ¿Qué deseas hacer?
                </p>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={handleResumeActiveWorkout}
                  className="w-full rounded-full bg-sky-600 hover:bg-sky-500 py-3 text-xs sm:text-sm font-black text-white transition cursor-pointer shadow-md"
                >
                  Reanudar entrenamiento
                </button>
                <button
                  type="button"
                  onClick={handleConfirmStartNewWorkout}
                  className="w-full rounded-full bg-[#DC2626] hover:bg-red-700 py-3 text-xs sm:text-sm font-black text-white transition cursor-pointer"
                >
                  Empezar nuevo entrenamiento
                </button>
                <button
                  type="button"
                  onClick={() => setWorkoutConflictPrompt(null)}
                  className="w-full rounded-full border border-white/15 bg-white/[0.04] hover:bg-white/[0.08] py-2.5 text-xs font-bold text-zinc-300 transition cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            </div>
          </div>
        );
        return typeof document !== 'undefined' ? createPortal(conflictNode, document.body) : conflictNode;
      })()}

      {/* Modal / Bottom-Sheet Cambiar Entreno de Hoy al Vuelo */}
      {todaySwapModalOpen && (() => {
        const weekDayOptions = useCustomWeek
          ? CUSTOM_WEEK_DAYS.map((wd) => {
              const assignedId = customWeekSchedule?.[wd.key] || null;
              const tpl =
                assignedId && assignedId !== 'rest'
                  ? customTemplates.find((t) => String(t.id) === String(assignedId)) ||
                    readyGymTemplates.find((t) => String(t.id) === String(assignedId)) ||
                    null
                  : null;
              return {
                key: wd.key,
                dayLabel: wd.label,
                focusLabel: tpl ? tpl.name : 'Descanso',
                exercises: Array.isArray(tpl?.exercises) ? tpl.exercises : [],
                isCustomTemplate: Boolean(tpl),
                sourceId: wd.key,
              };
            }).filter((opt) => opt.exercises.length > 0)
          : (Array.isArray(monthlyDays) ? monthlyDays : [])
              .filter((d) => Array.isArray(d?.exercises) && d.exercises.length > 0)
              .map((d) => ({
                key: d.dayKey,
                dayLabel: d.dayLabel || d.dayKey,
                focusLabel: d.focusLabel || d.dayLabel || 'Entreno',
                exercises: d.exercises,
                isCustomTemplate: Boolean(d.isCustomTemplate),
                sourceId: d.dayKey,
              }));

        const selectDayForToday = (dayOpt) => {
          setActiveCustomTemplateId('');
          setActiveExerciseIdx(0);
          setActiveSupersetPartIdx(0);
          applyTodayOverrideWorkout({
            kind: 'day',
            sourceId: dayOpt.sourceId,
            dayKey: dayOpt.key,
            label: dayOpt.dayLabel,
            focusLabel: dayOpt.focusLabel,
            isCustomTemplate: dayOpt.isCustomTemplate,
            exercises: dayOpt.exercises,
          });
          setTodaySwapModalOpen(false);
        };

        const selectTemplateForToday = (tpl) => {
          setActiveCustomTemplateId('');
          setActiveExerciseIdx(0);
          setActiveSupersetPartIdx(0);
          applyTodayOverrideWorkout({
            kind: 'template',
            sourceId: tpl.id,
            dayKey: `tpl-${tpl.id}`,
            label: tpl.name,
            focusLabel: tpl.name,
            isCustomTemplate: true,
            exercises: Array.isArray(tpl.exercises) ? tpl.exercises : [],
          });
          setTodaySwapModalOpen(false);
        };

        const swapModalNode = (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Cambiar entreno de hoy"
            onClick={() => setTodaySwapModalOpen(false)}
            className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md max-h-[88dvh] flex flex-col rounded-t-3xl sm:rounded-3xl border-t sm:border border-white/10 bg-[#0B0B0F] text-white shadow-2xl overflow-hidden animate-bh-pop"
            >
              <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
                <div>
                  <h2 className="text-base font-black text-white">Cambiar entreno de hoy</h2>
                  <p className="text-[11px] text-zinc-400">
                    Solo aplica por hoy ({todayISO}). Mañana volverá tu día normal.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTodaySwapModalOpen(false)}
                  aria-label="Cerrar selector de entreno"
                  className="h-8 w-8 rounded-full border border-white/15 bg-white/[0.04] flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="p-4 pb-[max(env(safe-area-inset-bottom),1rem)] space-y-4 overflow-y-auto flex-1">
                {todayOverrideWorkout && (
                  <button
                    type="button"
                    onClick={() => {
                      applyTodayOverrideWorkout(null);
                      setTodaySwapModalOpen(false);
                    }}
                    className="w-full rounded-2xl border border-amber-400/40 bg-amber-500/12 hover:bg-amber-500/20 px-3.5 py-2.5 text-xs font-bold text-amber-200 flex items-center justify-between gap-2 transition cursor-pointer"
                  >
                    <span>↺ Volver a mi entrenamiento original de hoy</span>
                  </button>
                )}

                {/* Sección 1: Otros días de tu semana */}
                <div className="space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 px-1">
                    Otros días de tu semana
                  </div>
                  {weekDayOptions.length === 0 ? (
                    <p className="rounded-2xl border border-white/[0.07] bg-white/[0.02] px-3 py-2.5 text-xs text-zinc-400">
                      Sin otros días con ejercicios asignados esta semana.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {weekDayOptions.map((dOpt) => (
                        <button
                          key={`swap-day-${dOpt.key}`}
                          type="button"
                          onClick={() => selectDayForToday(dOpt)}
                          className="w-full rounded-2xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.08] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left transition active:scale-[0.99] cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-black text-white truncate">
                              {dOpt.dayLabel}: {dOpt.focusLabel}
                            </div>
                            <div className="text-[10px] font-mono text-zinc-400">
                              {dOpt.exercises.length}{' '}
                              {dOpt.exercises.length === 1 ? 'ejercicio' : 'ejercicios'}
                            </div>
                          </div>
                          <ArrowRight className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Sección 2: Tus plantillas y las plantillas listas del gym */}
                <div className="space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 px-1">
                    Tus plantillas y plantillas del gym
                  </div>
                  <div className="space-y-1.5">
                    {customTemplates.map((tpl) => (
                      <button
                        key={`swap-custom-${tpl.id}`}
                        type="button"
                        onClick={() => selectTemplateForToday(tpl)}
                        className="w-full rounded-2xl border border-[#EF4444]/30 bg-[#EF4444]/[0.07] hover:bg-[#EF4444]/15 px-3.5 py-2.5 flex items-center justify-between gap-2 text-left transition active:scale-[0.99] cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-black text-white truncate">{tpl.name}</div>
                          <div className="text-[10px] font-mono text-red-200/80">
                            Mi plantilla · {Array.isArray(tpl.exercises) ? tpl.exercises.length : 0} ej.
                          </div>
                        </div>
                        <ArrowRight className="h-3.5 w-3.5 text-red-300 shrink-0" />
                      </button>
                    ))}
                    {readyGymTemplates.map((tpl) => (
                      <button
                        key={`swap-ready-${tpl.id}`}
                        type="button"
                        onClick={() => selectTemplateForToday(tpl)}
                        className="w-full rounded-2xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.08] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left transition active:scale-[0.99] cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-black text-white truncate">{tpl.name}</div>
                          <div className="text-[10px] font-mono text-zinc-400">
                            Gym · {Array.isArray(tpl.exercises) ? tpl.exercises.length : 0} ej.
                          </div>
                        </div>
                        <ArrowRight className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
        return typeof document !== 'undefined' ? createPortal(swapModalNode, document.body) : swapModalNode;
      })()}

      {/* Modal Creador / Editor de Rutinas Propias */}
      {templateModalState && (() => {
        const rawCatalog =
          Array.isArray(remoteExercises) && remoteExercises.length > 0
            ? remoteExercises
            : machinesList.map((mc, idx) => ({
                id: mc.id || `MC-${idx}`,
                name: mc.name || mc.nombre || 'Ejercicio',
                muscle_group: mc.zonaMuscular || mc.grupoMuscular || 'General',
                equipment_type: mc.zona || 'Máquina',
                animation_url: '',
              }));

        const qNorm = normalizeText(templateModalState.searchQuery || '');
        const fZone = String(templateModalState.muscleFilter || 'Todos');
        const creatorTab = templateModalState.activeTab === 'selected' ? 'selected' : 'catalog';

        const isGluteExercise = (muscle, name) =>
          /glute|hip thrust|puente|patada|abduccion|bulgara|zancada/.test(
            normalizeText(`${muscle} ${name}`)
          );

        const detectEquipmentTag = (itemName = '', rawEq = '') => {
          const hay = normalizeText(`${itemName} ${rawEq}`);
          if (/smith/.test(hay)) return { label: 'Smith', short: 'Smith' };
          if (/prensa|leg press/.test(hay)) return { label: 'Prensa', short: 'Prensa' };
          if (/polea|cable|jalon|cuerda/.test(hay)) return { label: 'Polea', short: 'Polea' };
          if (/mancuerna|dumbbell|copa|martillo/.test(hay)) return { label: 'Mancuerna', short: 'Manc.' };
          if (/barra|barbell|barra z/.test(hay)) return { label: 'Barra', short: 'Barra' };
          if (/libre|corporal|dominada|fondo|plancha|crunch|zancada|flexion/.test(hay)) {
            return { label: 'Peso Libre', short: 'Libre' };
          }
          if (/maquina|peck|extension|hack|femoral sentado|gemelo/.test(hay)) {
            return { label: 'Máquina', short: 'Máq.' };
          }
          const cleanRaw = String(rawEq || '').trim();
          if (cleanRaw && !/general/i.test(cleanRaw)) {
            return { label: cleanRaw, short: cleanRaw.slice(0, 6) };
          }
          return { label: 'Máquina', short: 'Máq.' };
        };

        const getMuscleBadgeTheme = (muscle, name) => {
          if (isGluteExercise(muscle, name)) {
            return {
              zone: 'Glúteos',
              boxClass: 'bg-pink-500/15 border-pink-400/35 text-pink-300',
            };
          }
          const zone = mapMuscleToBodyZone(muscle, name);
          switch (zone) {
            case 'Pecho':
              return { zone, boxClass: 'bg-red-500/15 border-red-400/35 text-red-300' };
            case 'Espalda':
              return { zone, boxClass: 'bg-sky-500/15 border-sky-400/35 text-sky-300' };
            case 'Hombros':
              return { zone, boxClass: 'bg-amber-500/15 border-amber-400/35 text-amber-300' };
            case 'Brazos':
              return { zone, boxClass: 'bg-violet-500/15 border-violet-400/35 text-violet-300' };
            case 'Piernas':
              return { zone, boxClass: 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300' };
            case 'Core':
              return { zone, boxClass: 'bg-orange-500/15 border-orange-400/35 text-orange-300' };
            default:
              return { zone: 'General', boxClass: 'bg-zinc-500/15 border-zinc-400/30 text-zinc-300' };
          }
        };

        const getCompoundPriorityScore = (name = '') => {
          const n = normalizeText(name);
          if (/talon|pantorrilla|gemelo|antebrazo|muneca/.test(n)) return 3;
          if (/press|sentadilla|jalon|remo|peso muerto|hip thrust|prensa|curl/.test(n)) return 0;
          if (/dominada|fondos|aperturas|elevacion lateral|extension de cuadriceps|extension de tricep/.test(n)) {
            return 1;
          }
          return 2;
        };

        const matchingItems = rawCatalog.filter((item) => {
          const iName = String(item?.name || item?.nombre || '').trim();
          if (!iName) return false;
          const iMuscle = String(item?.muscle_group || item?.zonaMuscular || 'General');
          if (fZone === 'Glúteos') {
            if (!isGluteExercise(iMuscle, iName)) return false;
          } else if (fZone !== 'Todos' && mapMuscleToBodyZone(iMuscle, iName) !== fZone) {
            return false;
          }
          return matchesExerciseQuery(item, templateModalState.searchQuery || '');
        });

        const sortedCatalog =
          !qNorm && fZone === 'Todos'
            ? [...matchingItems].sort((a, b) => {
                const pa = getCompoundPriorityScore(a?.name || a?.nombre || '');
                const pb = getCompoundPriorityScore(b?.name || b?.nombre || '');
                if (pa !== pb) return pa - pb;
                return String(a?.name || a?.nombre || '').localeCompare(
                  String(b?.name || b?.nombre || ''),
                  'es'
                );
              })
            : matchingItems;

        const filteredCatalog = sortedCatalog.slice(0, 60);

        const selectedExercisesList = Array.isArray(templateModalState.exercises)
          ? templateModalState.exercises
          : [];
        const selectedCount = selectedExercisesList.length;
        const estimatedRoutineMins =
          selectedCount > 0
            ? Math.max(
                10,
                Math.round(
                  selectedExercisesList.reduce(
                    (acc, ex) => acc + (Number(ex?.series) || 4) * 2.3,
                    0
                  )
                )
              )
            : 0;

        const findSelectedIndex = (catItem) => {
          const cId = catItem?.id ? String(catItem.id) : '';
          const cNorm = normalizeText(catItem?.name || catItem?.nombre || '');
          return selectedExercisesList.findIndex((ex) => {
            if (cId && ex?.id && String(ex.id) === cId) return true;
            return cNorm && normalizeText(ex?.name || ex?.ejercicio || '') === cNorm;
          });
        };

        const canSaveTpl =
          String(templateModalState.name || '').trim().length > 0 &&
          selectedCount > 0 &&
          !isSavingTemplate;

        const tplModalNode = (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Constructor de rutina"
            onClick={() => !isSavingTemplate && setTemplateModalState(null)}
            className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center bg-black/85 backdrop-blur-md"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md h-[92dvh] max-h-[92dvh] flex flex-col rounded-t-[28px] sm:rounded-[28px] bg-[#07070A] border-t sm:border border-white/15 text-white shadow-2xl overflow-hidden animate-[bhFadeUp_0.32s_cubic-bezier(0.16,1,0.3,1)]"
            >
              {/* Zona 1 — Cabecera fija (.bh-glass) */}
              <div className="bh-glass border-x-0 border-t-0 px-4 pt-4 pb-3.5 space-y-3 shrink-0">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-black tracking-tight text-white">
                    {templateModalState.mode === 'edit' ? 'Editar rutina' : 'Nueva rutina'}
                  </h2>
                  <button
                    type="button"
                    disabled={isSavingTemplate}
                    onClick={() => setTemplateModalState(null)}
                    aria-label="Cerrar modal de rutina"
                    className="h-9 w-9 rounded-full border border-white/15 bg-white/[0.06] flex items-center justify-center text-zinc-200 hover:bg-white/15 hover:text-white bh-press cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <input
                  type="text"
                  value={templateModalState.name}
                  placeholder="Ej. Espalda y Bíceps"
                  onChange={(e) =>
                    setTemplateModalState((prev) =>
                      prev ? { ...prev, name: e.target.value } : prev
                    )
                  }
                  className="w-full text-base font-semibold bg-white/[0.05] border border-white/10 rounded-2xl px-4 py-3 text-white placeholder:text-zinc-500 focus:border-white/35 focus:outline-none"
                />

                <div className="grid grid-cols-2 rounded-2xl bg-white/[0.04] border border-white/[0.08] p-1 gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      setTemplateModalState((prev) =>
                        prev ? { ...prev, activeTab: 'catalog' } : prev
                      )
                    }
                    className={`rounded-xl py-2 px-2 text-xs font-bold bh-press cursor-pointer ${
                      creatorTab === 'catalog'
                        ? 'bg-white text-black font-bold shadow-[0_4px_14px_rgba(255,255,255,0.16)]'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    Catálogo
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setTemplateModalState((prev) =>
                        prev ? { ...prev, activeTab: 'selected' } : prev
                      )
                    }
                    className={`rounded-xl py-2 px-2 text-xs font-bold bh-press cursor-pointer flex items-center justify-center gap-1.5 ${
                      creatorTab === 'selected'
                        ? 'bg-white text-black font-bold shadow-[0_4px_14px_rgba(255,255,255,0.16)]'
                        : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    <span className="bh-tabular">Tu rutina ({selectedCount})</span>
                    {selectedCount > 0 && (
                      <span
                        className={`h-2 w-2 rounded-full ${
                          creatorTab === 'selected' ? 'bg-emerald-600' : 'bg-emerald-400'
                        }`}
                      />
                    )}
                  </button>
                </div>
              </div>

              {/* Zona 2 — Contenido scrollable */}
              <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3.5 space-y-3">
                {creatorTab === 'catalog' ? (
                  <>
                    <div className="space-y-2.5">
                      <div className="relative">
                        <Search className="h-4 w-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={templateModalState.searchQuery}
                          placeholder="Buscar ejercicio (ej. press, sentadilla, remo...)"
                          onChange={(e) =>
                            setTemplateModalState((prev) =>
                              prev ? { ...prev, searchQuery: e.target.value } : prev
                            )
                          }
                          className="w-full rounded-2xl border border-white/10 bg-white/[0.04] pl-10 pr-9 py-2.5 text-base text-white placeholder:text-zinc-500 focus:border-white/35 focus:outline-none"
                        />
                        {String(templateModalState.searchQuery || '').length > 0 && (
                          <button
                            type="button"
                            aria-label="Limpiar búsqueda"
                            onClick={() =>
                              setTemplateModalState((prev) =>
                                prev ? { ...prev, searchQuery: '' } : prev
                              )
                            }
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        )}
                      </div>

                      <div
                        style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
                        className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [&::-webkit-scrollbar]:hidden"
                      >
                        {['Todos', 'Pecho', 'Espalda', 'Hombros', 'Brazos', 'Piernas', 'Glúteos', 'Core'].map(
                          (zLabel) => {
                            const activeZ = fZone === zLabel;
                            return (
                              <button
                                key={zLabel}
                                type="button"
                                onClick={() =>
                                  setTemplateModalState((prev) =>
                                    prev ? { ...prev, muscleFilter: zLabel } : prev
                                  )
                                }
                                className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-bold border transition cursor-pointer ${
                                  activeZ
                                    ? 'border-white bg-white text-zinc-950'
                                    : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08]'
                                }`}
                              >
                                {zLabel}
                              </button>
                            );
                          }
                        )}
                      </div>
                    </div>

                    <div className="space-y-2">
                      {filteredCatalog.length === 0 ? (
                        <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-5 text-center text-xs text-zinc-400">
                          Sin coincidencias exactas en el catálogo.
                        </div>
                      ) : (
                        filteredCatalog.map((catItem, cIdx) => {
                          const cName = String(catItem.name || catItem.nombre || 'Ejercicio').trim();
                          const cMuscle = String(
                            catItem.muscle_group || catItem.zonaMuscular || 'General'
                          ).trim();
                          const resolvedCatAnimationUrl = resolveExerciseAnimationUrl(
                            catItem,
                            remoteExercises,
                            cName
                          );
                          const eqTag = detectEquipmentTag(
                            cName,
                            catItem.equipment_type || catItem.equipment_key || ''
                          );
                          const muscleTheme = getMuscleBadgeTheme(cMuscle, cName);
                          const matchedIdx = findSelectedIndex(catItem);
                          const isAdded = matchedIdx >= 0;

                          return (
                            <div
                              key={catItem.id || `cat-${cIdx}`}
                              className={`rounded-2xl border px-3.5 py-3 flex items-center justify-between gap-2.5 transition ${
                                isAdded
                                  ? 'border-emerald-500/35 bg-emerald-500/[0.07]'
                                  : 'bh-glass'
                              }`}
                            >
                              <div className="flex items-center gap-3 min-w-0 flex-1">
                                {resolvedCatAnimationUrl ? (
                                  <div className="w-12 h-12 rounded-xl overflow-hidden bg-black border border-white/10 shrink-0">
                                    {/\.mp4($|\?)|\.webm($|\?)/i.test(resolvedCatAnimationUrl) ? (
                                      <video
                                        src={resolvedCatAnimationUrl}
                                        autoPlay
                                        loop
                                        muted
                                        playsInline
                                        className="w-full h-full object-cover"
                                      />
                                    ) : (
                                      <img
                                        src={resolvedCatAnimationUrl}
                                        alt={cName}
                                        className="w-full h-full object-cover"
                                      />
                                    )}
                                  </div>
                                ) : (
                                  <div
                                    className={`w-12 h-12 rounded-xl border shrink-0 flex flex-col items-center justify-center gap-0.5 ${muscleTheme.boxClass}`}
                                  >
                                    <Dumbbell className="h-4 w-4" />
                                    <span className="text-[8px] font-black uppercase tracking-tight leading-none">
                                      {eqTag.short}
                                    </span>
                                  </div>
                                )}

                                <div className="min-w-0 flex-1">
                                  <div className="text-xs sm:text-[13px] font-bold text-white leading-snug line-clamp-2">
                                    {cName}
                                  </div>
                                  <div className="mt-0.5 text-[10px] font-medium text-zinc-400 truncate">
                                    {muscleTheme.zone} · {eqTag.label}
                                  </div>
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() =>
                                  setTemplateModalState((prev) => {
                                    if (!prev) return prev;
                                    const currentList = Array.isArray(prev.exercises)
                                      ? prev.exercises
                                      : [];
                                    const idxFound = currentList.findIndex((ex) => {
                                      if (catItem.id && ex?.id && String(ex.id) === String(catItem.id)) {
                                        return true;
                                      }
                                      return (
                                        normalizeText(ex?.name || ex?.ejercicio || '') ===
                                        normalizeText(cName)
                                      );
                                    });
                                    if (idxFound >= 0) {
                                      return {
                                        ...prev,
                                        exercises: currentList.filter((_, i) => i !== idxFound),
                                      };
                                    }
                                    return {
                                      ...prev,
                                      exercises: [
                                        ...currentList,
                                        {
                                          uid: `TPL-EX-${Date.now()}-${currentList.length}`,
                                          id: catItem.id || undefined,
                                          name: cName,
                                          ejercicio: cName,
                                          muscle_group: muscleTheme.zone || cMuscle,
                                          equipment_type: eqTag.label,
                                          animation_url:
                                            resolvedCatAnimationUrl || catItem.animation_url || '',
                                          series: 4,
                                          reps: '10-12',
                                          descansoSeg: 90,
                                        },
                                      ],
                                    };
                                  })
                                }
                                className={`shrink-0 inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-[11px] font-black transition active:scale-95 cursor-pointer ${
                                  isAdded
                                    ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-300'
                                    : 'border-white/15 bg-white/[0.07] text-white hover:bg-white/[0.15]'
                                }`}
                              >
                                {isAdded ? (
                                  <>
                                    <Check className="h-3.5 w-3.5" />
                                    <span>Listo</span>
                                  </>
                                ) : (
                                  <>
                                    <Plus className="h-3.5 w-3.5" />
                                    <span>Agregar</span>
                                  </>
                                )}
                              </button>
                            </div>
                          );
                        })
                      )}

                      {String(templateModalState.searchQuery || '').trim().length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const customName = String(templateModalState.searchQuery || '').trim();
                            if (!customName) return;
                            setTemplateModalState((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    searchQuery: '',
                                    exercises: [
                                      ...prev.exercises,
                                      {
                                        uid: `TPL-FREE-${Date.now()}-${prev.exercises.length}`,
                                        name: customName,
                                        ejercicio: customName,
                                        muscle_group: fZone !== 'Todos' ? fZone : 'Personalizado',
                                        equipment_type: 'Libre',
                                        animation_url: '',
                                        series: 4,
                                        reps: '10-12',
                                        descansoSeg: 90,
                                      },
                                    ],
                                  }
                                : prev
                            );
                          }}
                          className="w-full rounded-2xl border border-dashed border-white/20 bg-white/[0.03] hover:bg-white/[0.07] px-3 py-2.5 text-xs font-bold text-zinc-200 flex items-center justify-center gap-1.5 transition cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                          <span className="truncate">
                            + Crear "{String(templateModalState.searchQuery || '').trim()}" como ejercicio libre
                          </span>
                        </button>
                      )}
                    </div>
                  </>
                ) : selectedCount === 0 ? (
                  <div className="rounded-3xl border border-dashed border-white/15 bg-white/[0.02] p-8 text-center space-y-3">
                    <Dumbbell className="h-8 w-8 text-zinc-600 mx-auto" />
                    <p className="text-xs font-semibold text-zinc-400 max-w-[240px] mx-auto leading-relaxed">
                      Agrega ejercicios desde el Catálogo para armar tu rutina
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        setTemplateModalState((prev) =>
                          prev ? { ...prev, activeTab: 'catalog' } : prev
                        )
                      }
                      className="rounded-full bg-white px-4 py-2 text-xs font-black text-zinc-950 hover:bg-zinc-200 transition cursor-pointer"
                    >
                      Ir al Catálogo
                    </button>
                  </div>
                ) : (() => {
                  const balanceReport = analyzeRoutineBalance(selectedExercisesList);
                  const creatorSupersetMeta = resolveSupersetSequenceMeta(selectedExercisesList);
                  const includeWS = templateModalState.includeWarmupStretch !== false;
                  return (
                  <div className="space-y-3">
                    {/* Validador determinístico de balance muscular y ángulos (colapsable) */}
                    <div
                      className={`rounded-2xl border p-3 space-y-2 ${
                        balanceReport.status === 'ok'
                          ? 'border-emerald-500/35 bg-emerald-500/10'
                          : 'border-amber-500/35 bg-amber-500/10'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setBalanceExpandedInCreator((prev) => !prev)}
                        className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
                      >
                        <div className="min-w-0 flex items-center gap-2">
                          <span
                            className={`text-xs font-black ${
                              balanceReport.status === 'ok' ? 'text-emerald-200' : 'text-amber-200'
                            }`}
                          >
                            {balanceReport.status === 'ok'
                              ? '✓ Balance muscular óptimo'
                              : `⚠ Revisar balance (${balanceReport.alerts.length})`}
                          </span>
                          <span className="rounded-full border border-white/15 bg-black/25 px-2 py-0.5 font-mono text-[10px] font-bold text-zinc-200 bh-tabular shrink-0">
                            {balanceReport.totalSets} series
                          </span>
                        </div>
                        <ChevronDown
                          className={`h-3.5 w-3.5 shrink-0 text-zinc-300 transition-transform ${
                            balanceExpandedInCreator ? 'rotate-180' : ''
                          }`}
                        />
                      </button>

                      {balanceExpandedInCreator && (
                        <ul className="space-y-1 text-[11px] leading-snug pt-0.5">
                          {(balanceReport.status === 'ok'
                            ? balanceReport.tips
                            : balanceReport.alerts
                          ).map((msg, mIdx) => (
                            <li
                              key={`bal-${mIdx}`}
                              className={
                                balanceReport.status === 'ok'
                                  ? 'text-emerald-100 font-semibold'
                                  : 'text-amber-100'
                              }
                            >
                              • {msg}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    {/* Toggle opcional: Incluir calentamiento y estiramiento */}
                    <div className="bh-glass rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-zinc-200">
                        Incluir calentamiento y estiramiento
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={includeWS}
                        onClick={() =>
                          setTemplateModalState((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  includeWarmupStretch: !(prev.includeWarmupStretch !== false),
                                }
                              : prev
                          )
                        }
                        className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors cursor-pointer shrink-0 ${
                          includeWS ? 'bg-emerald-500' : 'bg-zinc-700'
                        }`}
                      >
                        <span
                          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                            includeWS ? 'translate-x-4.5' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>

                    <div className="space-y-2.5">
                    {selectedExercisesList.map((selEx, idx) => {
                      const numLabel = String(idx + 1).padStart(2, '0');
                      const cleanRepsVal = String(selEx.reps || '10-12')
                        .replace(/\s*reps?$/i, '')
                        .replace(/–/g, '-')
                        .trim();
                      const ssInfo = creatorSupersetMeta[idx] || null;
                      const nextEx = idx < selectedCount - 1 ? selectedExercisesList[idx + 1] : null;
                      const isLinkedWithNext = Boolean(
                        selEx?.supersetGroup &&
                          nextEx?.supersetGroup &&
                          String(selEx.supersetGroup) === String(nextEx.supersetGroup)
                      );
                      return (
                        <div key={selEx.uid || `sel-${idx}`} className="space-y-1.5">
                        <div
                          className={`bh-glass rounded-2xl p-4 space-y-3 ${
                            ssInfo ? 'border-l-4 border-l-[var(--bh-accent)]' : ''
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-2.5 min-w-0 flex-1">
                              <span className="h-7 w-7 rounded-xl bg-white/[0.07] border border-white/10 font-mono text-[11px] font-black text-zinc-200 flex items-center justify-center shrink-0 bh-tabular">
                                {numLabel}
                              </span>
                              <div className="min-w-0">
                                {ssInfo && (
                                  <div className="mb-1 inline-flex items-center gap-1 rounded-full bg-[rgba(var(--bh-accent-rgb),0.2)] border border-[rgba(var(--bh-accent-rgb),0.45)] px-2 py-[1px] text-[9px] font-black uppercase tracking-wider text-white bh-tabular">
                                    <span>
                                      {ssInfo.label} {ssInfo.group} · {ssInfo.position}/{ssInfo.total}
                                    </span>
                                  </div>
                                )}
                                <div className="text-xs sm:text-sm font-bold text-white leading-snug line-clamp-2">
                                  {selEx.name || selEx.ejercicio}
                                </div>
                                <div className="text-[10px] font-medium text-zinc-400 mt-0.5">
                                  {selEx.muscle_group || 'General'} · {selEx.equipment_type || 'Máquina'}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                disabled={idx === 0}
                                aria-label="Subir ejercicio"
                                onClick={() =>
                                  setTemplateModalState((prev) => {
                                    if (!prev || idx === 0) return prev;
                                    const copy = [...prev.exercises];
                                    [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                                    return { ...prev, exercises: normalizeSupersetGroups(copy) };
                                  })
                                }
                                className="h-8 w-8 rounded-xl border border-white/10 bg-white/[0.04] flex items-center justify-center text-zinc-300 hover:text-white disabled:opacity-30 bh-press cursor-pointer"
                              >
                                <ChevronUp className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === selectedCount - 1}
                                aria-label="Bajar ejercicio"
                                onClick={() =>
                                  setTemplateModalState((prev) => {
                                    if (!prev || idx >= prev.exercises.length - 1) return prev;
                                    const copy = [...prev.exercises];
                                    [copy[idx + 1], copy[idx]] = [copy[idx], copy[idx + 1]];
                                    return { ...prev, exercises: normalizeSupersetGroups(copy) };
                                  })
                                }
                                className="h-8 w-8 rounded-xl border border-white/10 bg-white/[0.04] flex items-center justify-center text-zinc-300 hover:text-white disabled:opacity-30 bh-press cursor-pointer"
                              >
                                <ChevronDown className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                aria-label={`Quitar ${selEx.name || selEx.ejercicio}`}
                                onClick={() =>
                                  setTemplateModalState((prev) =>
                                    prev
                                      ? {
                                          ...prev,
                                          exercises: normalizeSupersetGroups(
                                            prev.exercises.filter((_, i) => i !== idx)
                                          ),
                                        }
                                      : prev
                                  )
                                }
                                className="h-8 w-8 rounded-xl border border-red-500/25 bg-red-500/10 flex items-center justify-center text-red-300 hover:bg-red-500/20 bh-press cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="space-y-2.5 pt-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                                Series
                              </span>
                              <div className="inline-flex items-center gap-1.5 rounded-2xl border border-white/10 bg-white/[0.03] p-1">
                                <button
                                  type="button"
                                  aria-label="Restar serie"
                                  onClick={() =>
                                    setTemplateModalState((prev) =>
                                      prev
                                        ? {
                                            ...prev,
                                            exercises: prev.exercises.map((it, i) =>
                                              i === idx
                                                ? {
                                                    ...it,
                                                    series: Math.max(1, (Number(it.series) || 4) - 1),
                                                  }
                                                : it
                                            ),
                                          }
                                        : prev
                                    )
                                  }
                                  className="h-9 w-9 rounded-xl bg-white/[0.07] hover:bg-white/[0.15] text-base font-black text-white flex items-center justify-center bh-press cursor-pointer"
                                >
                                  −
                                </button>
                                <span className="w-9 text-center font-mono text-sm font-black text-white bh-tabular">
                                  {Number(selEx.series) || 4}
                                </span>
                                <button
                                  type="button"
                                  aria-label="Sumar serie"
                                  onClick={() =>
                                    setTemplateModalState((prev) =>
                                      prev
                                        ? {
                                            ...prev,
                                            exercises: prev.exercises.map((it, i) =>
                                              i === idx
                                                ? {
                                                    ...it,
                                                    series: Math.min(10, (Number(it.series) || 4) + 1),
                                                  }
                                                : it
                                            ),
                                          }
                                        : prev
                                    )
                                  }
                                  className="h-9 w-9 rounded-xl bg-white/[0.07] hover:bg-white/[0.15] text-base font-black text-white flex items-center justify-center bh-press cursor-pointer"
                                >
                                  +
                                </button>
                              </div>
                            </div>

                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                                Reps
                              </span>
                              <div className="flex items-center gap-1.5 flex-wrap justify-end">
                                {['6-8', '8-10', '10-12', '12-15'].map((preset) => {
                                  const isActivePreset = cleanRepsVal === preset;
                                  return (
                                    <button
                                      key={preset}
                                      type="button"
                                      onClick={() =>
                                        setTemplateModalState((prev) =>
                                          prev
                                            ? {
                                                ...prev,
                                                exercises: prev.exercises.map((it, i) =>
                                                  i === idx ? { ...it, reps: preset } : it
                                                ),
                                              }
                                            : prev
                                        )
                                      }
                                      className={`rounded-xl border px-3 py-2 text-[11px] font-bold bh-tabular bh-press cursor-pointer ${
                                        isActivePreset
                                          ? 'border-white bg-white text-black font-black'
                                          : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.1]'
                                      }`}
                                    >
                                      {preset}
                                    </button>
                                  );
                                })}
                                <input
                                  type="text"
                                  value={selEx.reps}
                                  placeholder="10-12"
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setTemplateModalState((prev) =>
                                      prev
                                        ? {
                                            ...prev,
                                            exercises: prev.exercises.map((it, i) =>
                                              i === idx ? { ...it, reps: val } : it
                                            ),
                                          }
                                        : prev
                                    );
                                  }}
                                  className="w-16 rounded-xl border border-white/10 bg-white/[0.04] px-2 py-2 text-center font-mono text-xs font-bold text-white bh-tabular focus:border-white/35 focus:outline-none"
                                />
                              </div>
                            </div>
                          </div>
                        </div>

                        {idx < selectedCount - 1 && (
                          <div className="flex justify-center">
                            <button
                              type="button"
                              onClick={() =>
                                setTemplateModalState((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        exercises: toggleLinkNextSuperset(prev.exercises, idx),
                                      }
                                    : prev
                                )
                              }
                              className={`rounded-full border px-3 py-1 text-[10px] font-bold transition bh-press cursor-pointer ${
                                isLinkedWithNext
                                  ? 'bg-[rgba(var(--bh-accent-rgb),0.2)] border-[rgba(var(--bh-accent-rgb),0.55)] text-white'
                                  : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:text-white hover:bg-white/[0.08]'
                              }`}
                            >
                              {isLinkedWithNext
                                ? `Unido · ${ssInfo?.label === 'TRISERIE' ? 'Triserie' : 'Biserie'} ${
                                    ssInfo?.group || selEx.supersetGroup
                                  } (toca para soltar)`
                                : '🔗 Biserie con el siguiente'}
                            </button>
                          </div>
                        )}
                        </div>
                      );
                    })}
                  </div>
                  </div>
                  );
                })()}
              </div>

              {/* Zona 3 — Footer fijo inferior (.bh-glass) */}
              <div className="bh-glass border-x-0 border-b-0 px-4 pt-3 pb-[max(env(safe-area-inset-bottom),1rem)] space-y-2.5 shrink-0">
                <div className="flex items-center justify-between text-[11px] font-semibold text-zinc-400">
                  <span className="bh-tabular">
                    {selectedCount} {selectedCount === 1 ? 'ejercicio' : 'ejercicios'} · ~
                    {estimatedRoutineMins} min
                  </span>
                  {selectedCount > 0 && creatorTab === 'catalog' && (
                    <button
                      type="button"
                      onClick={() =>
                        setTemplateModalState((prev) =>
                          prev ? { ...prev, activeTab: 'selected' } : prev
                        )
                      }
                      className="text-emerald-300 hover:text-emerald-200 font-bold bh-press cursor-pointer"
                    >
                      Ver tu rutina →
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={isSavingTemplate}
                    onClick={() => setTemplateModalState(null)}
                    className="rounded-2xl border border-white/15 bg-white/[0.05] py-3 text-xs font-bold text-zinc-300 hover:text-white bh-press cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={!canSaveTpl}
                    onClick={handleSaveTemplateModal}
                    className="rounded-2xl bg-white text-black hover:bg-zinc-200 disabled:opacity-45 disabled:cursor-not-allowed py-3 text-xs font-bold bh-press cursor-pointer shadow-[0_0_20px_rgba(255,255,255,0.16)]"
                  >
                    {isSavingTemplate ? 'Guardando...' : 'Guardar rutina'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
        return typeof document !== 'undefined' ? createPortal(tplModalNode, document.body) : tplModalNode;
      })()}

      {/* Modal Compositor Rápido del Muro Social (+ Publicar) */}
      {postComposerOpen &&
        (() => {
          const anonPreviewName = 'Socio Anónimo 🥷';
          const trimmedLen = postComposerText.length;
          const composerModalNode = (
            <div className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-4 animate-bh-pop">
              <form
                onSubmit={handleSubmitCommunityPost}
                className="bh-glass rounded-[28px] w-full max-w-md max-h-[90dvh] overflow-y-auto p-5 space-y-4 shadow-2xl"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="bh-kicker text-[var(--bh-accent-bright)]">Muro del Día</div>
                    <h3 className="text-base font-black text-white">Publicar en la comunidad</h3>
                  </div>
                  <button
                    type="button"
                    onClick={closePostComposerModal}
                    className="h-8 w-8 rounded-full border border-white/15 bg-white/[0.06] flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer"
                    aria-label="Cerrar"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <input
                  id="bh-composer-photo-input"
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) handleSelectComposerPhoto(file);
                  }}
                />

                <div className="space-y-1.5">
                  <textarea
                    rows={4}
                    maxLength={280}
                    value={postComposerText}
                    onChange={(e) => {
                      setPostComposerText(e.target.value);
                      if (postComposerError) setPostComposerError('');
                    }}
                    placeholder="Comparte una frase motivacional, cómo te fue hoy o un logro del entreno..."
                    className="w-full rounded-2xl border border-white/12 bg-[#07070A] px-3.5 py-3 text-sm text-white placeholder:text-zinc-500 focus:border-white/30 focus:outline-none resize-none"
                  />
                  <div className="flex items-center justify-between text-[11px] font-semibold">
                    <span className="text-zinc-500">Muro positivo · sin insultos ni funas</span>
                    <span
                      className={`bh-tabular ${
                        trimmedLen > 280 ? 'text-amber-300 font-bold' : 'text-zinc-400'
                      }`}
                    >
                      {trimmedLen}/280
                    </span>
                  </div>
                </div>

                {postComposerPhotoPreview ? (
                  <div className="relative rounded-2xl overflow-hidden border border-white/12 bg-black">
                    <img
                      src={postComposerPhotoPreview}
                      alt="Vista previa"
                      className="w-full max-h-52 object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setPostComposerPhotoFile(null);
                        setPostComposerPhotoPreview((prev) => {
                          if (prev) {
                            try {
                              URL.revokeObjectURL(prev);
                            } catch {
                              // ignore
                            }
                          }
                          return '';
                        });
                      }}
                      className="absolute top-2 right-2 h-8 w-8 rounded-full bg-black/75 border border-white/20 text-white flex items-center justify-center cursor-pointer"
                      aria-label="Quitar foto"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => document.getElementById('bh-composer-photo-input')?.click()}
                    className="w-full rounded-2xl border border-dashed border-white/15 bg-white/[0.03] hover:bg-white/[0.06] py-2.5 px-3 text-xs font-bold text-zinc-300 inline-flex items-center justify-center gap-2 bh-press cursor-pointer"
                  >
                    <Camera className="h-4 w-4 text-zinc-400" />
                    <span>Adjuntar foto (opcional)</span>
                  </button>
                )}

                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <EyeOff className="h-4 w-4 text-zinc-300 shrink-0" />
                      <span className="text-xs font-bold text-white">
                        Publicar en modo Anónimo
                      </span>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={postComposerIsAnonymous}
                      onClick={() => setPostComposerIsAnonymous((v) => !v)}
                      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                        postComposerIsAnonymous ? 'bg-[var(--bh-accent)]' : 'bg-zinc-700'
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                          postComposerIsAnonymous ? 'translate-x-4.5' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                  <div className="text-[11px] font-semibold text-zinc-400">
                    {postComposerIsAnonymous
                      ? `Publicado como: ${anonPreviewName}`
                      : `Publicado como: ${member?.nombre || member?.name || 'Socio'}`}
                  </div>
                </div>

                {postComposerError && (
                  <div
                    role="alert"
                    className="rounded-2xl border border-amber-500/45 bg-amber-500/15 px-3.5 py-2.5 text-xs font-bold text-amber-200"
                  >
                    ⚠️ {postComposerError}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={isSubmittingCommunityPost}
                    onClick={closePostComposerModal}
                    className="rounded-2xl border border-white/15 bg-white/[0.05] py-3 text-xs font-bold text-zinc-300 hover:text-white bh-press cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingCommunityPost}
                    className="bh-cta-skin bh-press rounded-2xl py-3 text-xs font-black text-white inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5 shrink-0" />
                    <span>{isSubmittingCommunityPost ? 'Publicando...' : 'Publicar'}</span>
                  </button>
                </div>
              </form>
            </div>
          );
          return typeof document !== 'undefined'
            ? createPortal(composerModalNode, document.body)
            : composerModalNode;
        })()}

      {/* Mini-modal para Compartir Rutina o Semana en Comunidad */}
      {shareRoutineModalState &&
        (() => {
          const focusOptions = [
            'Hipertrofia',
            'Glúteo y Pierna',
            'Tren Superior',
            'Fuerza',
            'Full Body',
            'Definición',
          ];
          const shareModalNode = (
            <div className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-4 animate-bh-pop">
              <form
                onSubmit={handlePublishSharedRoutine}
                className="bh-glass rounded-[28px] w-full max-w-md max-h-[90dvh] overflow-y-auto p-5 space-y-4 shadow-2xl"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="bh-kicker text-[var(--bh-accent-bright)]">
                      {shareRoutineModalState.routineType === 'weekly'
                        ? `Plan semanal (${shareRoutineModalState.daysPerWeek} días)`
                        : 'Rutina de 1 día'}
                    </div>
                    <h3 className="text-base font-black text-white">Compartir con la comunidad</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => !isPublishingSharedRoutine && setShareRoutineModalState(null)}
                    className="h-8 w-8 rounded-full border border-white/15 bg-white/[0.06] flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer"
                    aria-label="Cerrar"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                      Título de la rutina
                    </label>
                    <input
                      type="text"
                      maxLength={80}
                      value={shareRoutineModalState.title}
                      onChange={(e) => {
                        const val = e.target.value;
                        setShareRoutineModalState((prev) => (prev ? { ...prev, title: val } : prev));
                        if (shareRoutineError) setShareRoutineError('');
                      }}
                      placeholder="Ej. Empuje intenso + hombro"
                      className="w-full rounded-2xl border border-white/12 bg-[#07070A] px-3.5 py-2.5 text-sm font-bold text-white placeholder:text-zinc-500 focus:border-white/30 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                      Descripción corta (opcional)
                    </label>
                    <textarea
                      rows={2}
                      maxLength={200}
                      value={shareRoutineModalState.description}
                      onChange={(e) => {
                        const val = e.target.value;
                        setShareRoutineModalState((prev) =>
                          prev ? { ...prev, description: val } : prev
                        );
                        if (shareRoutineError) setShareRoutineError('');
                      }}
                      placeholder="Ej. Ideal para hipertrofia en 60 min con biserie final..."
                      className="w-full rounded-2xl border border-white/12 bg-[#07070A] px-3.5 py-2.5 text-xs text-white placeholder:text-zinc-500 focus:border-white/30 focus:outline-none resize-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-zinc-400 mb-1.5">
                      Enfoque principal
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {focusOptions.map((fOpt) => {
                        const activeF = shareRoutineModalState.focus === fOpt;
                        return (
                          <button
                            key={fOpt}
                            type="button"
                            onClick={() =>
                              setShareRoutineModalState((prev) =>
                                prev ? { ...prev, focus: fOpt } : prev
                              )
                            }
                            className={`rounded-full border px-3 py-1 text-[11px] font-bold bh-press cursor-pointer ${
                              activeF
                                ? 'border-white bg-white text-black'
                                : 'border-white/12 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08]'
                            }`}
                          >
                            {fOpt}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {shareRoutineError && (
                  <div
                    role="alert"
                    className="rounded-2xl border border-amber-500/45 bg-amber-500/15 px-3.5 py-2.5 text-xs font-bold text-amber-200"
                  >
                    ⚠️ {shareRoutineError}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={isPublishingSharedRoutine}
                    onClick={() => setShareRoutineModalState(null)}
                    className="rounded-2xl border border-white/15 bg-white/[0.05] py-3 text-xs font-bold text-zinc-300 hover:text-white bh-press cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={isPublishingSharedRoutine}
                    className="bh-cta-skin bh-press rounded-2xl py-3 text-xs font-black text-white inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Share2 className="h-3.5 w-3.5 shrink-0" />
                    <span>{isPublishingSharedRoutine ? 'Compartiendo...' : 'Publicar rutina'}</span>
                  </button>
                </div>
              </form>
            </div>
          );
          return typeof document !== 'undefined'
            ? createPortal(shareModalNode, document.body)
            : shareModalNode;
        })()}
    </div>
  );
}

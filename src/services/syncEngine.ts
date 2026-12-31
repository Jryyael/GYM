import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  JSO_SYNC_QUEUE_KEY,
  OFFLINE_QUEUE_STORAGE_KEY,
  cleanupOfflineQueueOnBoot,
  clearSyncQueue,
  loadConnectivityMode,
  loadSyncQueue,
  removeSyncedOperations,
} from '../utils/syncQueue.js';
import {
  DEFAULT_GYM_ID,
  clearAllLocalBrowserCache,
  loadCoachSession,
  loadGymState,
  normalizeMachineRecord,
  normalizePhone,
  resolveMemberPortalPin,
  saveCoachSession,
  saveGymState,
  setLocalResetEpoch,
} from '../utils/storage.js';
import {
  getMexicoDateString,
  getMexicoDateTimeParts,
  getMexicoTimeHHMM,
  normalizeGymSchedules,
  normalizeMembershipPlans,
  normalizePlanDiscipline,
  schedulesToDiasApertura,
} from '../utils/memberEnrich.js';
import { computeProtectedStreakOnCheckin } from '../utils/attendanceUtils.js';
import { isExerciseEquipmentRecord, normalizeExerciseAliases } from '../utils/exerciseCatalog.js';
import { DEFAULT_COACHES, DEFAULT_PRODUCTS } from '../data/mockData.js';
import {
  normalizeRoutineGoalKey,
  normalizeRoutineTargetGender,
} from '../utils/workoutEngine';

const envMeta: Record<string, any> =
  typeof import.meta !== 'undefined' && (import.meta as any).env
    ? (import.meta as any).env
    : {};

export const DEFAULT_SUPABASE_URL = 'https://nfuaycfauiozemhqbnhp.supabase.co';
export const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_Pq2IMmkKtizi2PTqLveGEg_Jp6F9hTF'.trim();

function resolveSafeSupabaseUrl(rawUrl: unknown): string {
  const cleaned = String(rawUrl || '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .replace(/^\[([^\]]+)\]\([^)]+\)$/, '$1')
    .replace(/\/+$/, '');
  if (!cleaned) return DEFAULT_SUPABASE_URL;
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
    }
  } catch {
    // Fallback safely so createClient never throws "Invalid supabaseUrl"
  }
  return DEFAULT_SUPABASE_URL;
}

function resolveSafeSupabaseKey(rawKey: unknown): string {
  const cleaned = String(rawKey || '')
    .trim()
    .replace(/^["']|["']$/g, '');
  if (!cleaned || cleaned.includes('PEGA_AQUI')) {
    return DEFAULT_SUPABASE_ANON_KEY;
  }
  return cleaned;
}

export const SUPABASE_URL = resolveSafeSupabaseUrl(envMeta.VITE_SUPABASE_URL);
export const SUPABASE_ANON_KEY = resolveSafeSupabaseKey(envMeta.VITE_SUPABASE_ANON_KEY);

let cachedSupabaseClient: SupabaseClient | null = null;
let lastCloudSyncAt = '';
let lastCloudSyncError = '';

export { JSO_SYNC_QUEUE_KEY, OFFLINE_QUEUE_STORAGE_KEY, cleanupOfflineQueueOnBoot, clearSyncQueue };

export function isSupabaseConfigured(): boolean {
  return Boolean(
    SUPABASE_URL &&
      SUPABASE_ANON_KEY &&
      /^https?:\/\//i.test(SUPABASE_URL) &&
      !SUPABASE_ANON_KEY.includes('PEGA_AQUI')
  );
}

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (!cachedSupabaseClient) {
    try {
      cachedSupabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
        },
        realtime: {
          params: {
            eventsPerSecond: 5,
          },
        },
      });
    } catch (err) {
      lastCloudSyncError = err instanceof Error ? err.message : 'Error al inicializar Supabase';
      return null;
    }
  }
  return cachedSupabaseClient;
}

const COACH_PUBLIC_COLUMNS =
  'id, gym_id, name, phone, specialty, role_type, can_sell_pos, can_manage_stock, active, photo_url, first_login_at, created_at';

const COACH_SUPERADMIN_COLUMNS =
  'id, gym_id, name, phone, specialty, role_type, can_sell_pos, can_manage_stock, active, photo_url, first_login_at, created_at, pin, auth_user_id';

async function applyPortalSupabaseSession(
  session?: { access_token?: string; refresh_token?: string } | null
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client?.auth?.setSession) return false;
  const accessToken = String(session?.access_token || '').trim();
  const refreshToken = String(session?.refresh_token || '').trim();
  if (!accessToken || !refreshToken) return false;
  try {
    const { data, error } = await client.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken,
    });
    return !error && Boolean(data?.session?.access_token || accessToken);
  } catch {
    return false;
  }
}

export async function hasActivePortalSupabaseSession(): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client?.auth?.getSession) return false;
  try {
    const { data } = await client.auth.getSession();
    return Boolean(data?.session?.access_token);
  } catch {
    return false;
  }
}

export async function signOutPortalSupabaseSession(): Promise<void> {
  const client = getSupabaseClient();
  if (!client?.auth?.getSession || !client?.auth?.signOut) return;
  try {
    const { data } = await client.auth.getSession();
    const session = data?.session;
    if (!session) return;
    const emailLower = String(session?.user?.email || '').trim().toLowerCase();
    const isPortalUser =
      Boolean(session?.user?.app_metadata?.bh_role) ||
      emailLower.endsWith('@portal.blackhorsegym.app') ||
      emailLower.endsWith('@auth.blackhorse.internal');
    if (isPortalUser) {
      await client.auth.signOut();
    }
  } catch {
    // non-blocking portal sign-out
  }
}

let portalAuthLastServerFailureAt = 0;

async function requestPortalAuthEndpoint(payload: Record<string, any>): Promise<{
  reachable: boolean;
  status?: number;
  data?: any;
  serverMessage?: string;
  missingEnv?: string[];
}> {
  if (typeof fetch !== 'function') {
    return { reachable: false };
  }
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timerId = controller ? setTimeout(() => controller.abort(), 8000) : null;
  try {
    const res = await fetch('/api/portal-auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {}),
      ...(controller ? { signal: controller.signal } : {}),
    });
    const contentType = String(res.headers?.get?.('content-type') || '').toLowerCase();
    const data = contentType.includes('application/json') ? await res.json().catch(() => null) : null;
    const missingEnv = Array.isArray(data?.missing) ? data.missing : [];
    const serverMessage = String(data?.message || '');

    if (res.status >= 500 || res.status === 404 || res.status === 405) {
      portalAuthLastServerFailureAt = Date.now();
      console.warn(
        '[portal-auth] Endpoint devolvió HTTP',
        res.status,
        serverMessage || '',
        missingEnv.length > 0 ? missingEnv : ''
      );
      return {
        reachable: false,
        status: res.status,
        serverMessage,
        missingEnv,
      };
    }

    const isValidCredentialStatus = [200, 400, 401, 403, 429].includes(res.status);
    if (!isValidCredentialStatus || !contentType.includes('application/json') || !data || typeof data !== 'object') {
      portalAuthLastServerFailureAt = Date.now();
      console.warn(
        '[portal-auth] Endpoint devolvió HTTP',
        res.status,
        serverMessage || '',
        missingEnv.length > 0 ? missingEnv : ''
      );
      return {
        reachable: false,
        status: res.status,
        serverMessage,
        missingEnv,
      };
    }

    portalAuthLastServerFailureAt = 0;
    return { reachable: true, status: res.status, data };
  } catch {
    portalAuthLastServerFailureAt = Date.now();
    console.warn('[portal-auth] Endpoint devolvió HTTP', 0, 'Network/abort error', '');
    return { reachable: false };
  } finally {
    if (timerId) clearTimeout(timerId);
  }
}

export async function isPortalAuthEndpointHealthy(): Promise<boolean> {
  if (portalAuthLastServerFailureAt > 0 && Date.now() - portalAuthLastServerFailureAt < 5 * 60 * 1000) {
    return false;
  }
  const probe = await requestPortalAuthEndpoint({ mode: 'health' });
  return Boolean(probe.reachable && probe.status === 200 && probe.data?.ok);
}

export function isNetworkFailureError(code?: string, message?: string): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const hay = `${code || ''} ${message || ''}`.toLowerCase();
  return (
    hay.includes('failed to fetch') ||
    hay.includes('networkerror') ||
    hay.includes('network_error') ||
    hay.includes('err_internet_disconnected') ||
    hay.includes('err_network') ||
    hay.includes('load failed') ||
    hay.includes('timeout') ||
    hay.includes('enotfound') ||
    hay.includes('fetch failed')
  );
}

export function getSyncEngineStatus() {
  const configured = isSupabaseConfigured();
  const mode = loadConnectivityMode();
  const pendingCount = loadSyncQueue().length;
  const navigatorOnline = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
  return {
    cloudConfigured: configured,
    mode,
    navigatorOnline,
    cloudConnected: configured && navigatorOnline && mode !== 'offline' && !lastCloudSyncError,
    pendingCount,
    lastCloudSyncAt,
    lastCloudSyncError,
  };
}

export function normalizeCloudExperienceLevel(
  rawExp?: unknown,
  rawNivel?: unknown
): 'beginner' | 'intermediate' | 'advanced' | null {
  const raw = String(rawExp ?? rawNivel ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
  if (!raw) return null;
  if (raw === 'beginner' || raw.includes('princip')) return 'beginner';
  if (raw === 'advanced' || raw.includes('avanz')) return 'advanced';
  if (raw === 'intermediate' || raw.includes('interm')) return 'intermediate';
  return null;
}

export function experienceLevelToDisplayNivel(rawExp?: unknown): string {
  const norm = normalizeCloudExperienceLevel(rawExp);
  if (norm === 'beginner') return 'Principiante';
  if (norm === 'advanced') return 'Avanzado';
  return 'Intermedio';
}

export function normalizeCloudDiscipline(
  rawDiscipline?: unknown,
  rawSubGoal?: unknown,
  rawObjetivo?: unknown
): 'bodybuilding' | 'strength' | 'sports_endurance' {
  const resolved = normalizeCloudGoalFields(rawSubGoal, rawDiscipline, rawObjetivo).discipline;
  if (resolved === 'strength' || resolved === 'sports_endurance' || resolved === 'bodybuilding') {
    return resolved;
  }
  return 'bodybuilding';
}

export function normalizeCloudInjurySeverity(
  rawSeverity?: unknown
): 'none' | 'mild' | 'recovery' | 'acute' {
  const clean = String(rawSeverity ?? '').trim().toLowerCase();
  if (clean === 'mild' || clean === 'leve') return 'mild';
  if (clean === 'recovery' || clean === 'moderate' || clean === 'moderada') return 'recovery';
  if (clean === 'acute' || clean === 'severe' || clean === 'severa') return 'acute';
  if (clean === 'none' || clean === 'ninguna') return 'none';
  return 'none';
}

export function normalizeCloudMemberRole(
  rawRole?: unknown
): 'member' | 'coach' | 'admin' {
  const clean = String(rawRole ?? '').trim().toLowerCase();
  if (clean === 'coach' || clean === 'admin' || clean === 'member') {
    return clean;
  }
  return 'member';
}

export function normalizeCloudExpenseCategory(
  rawCategory?: unknown
): 'servicios' | 'renta' | 'nomina' | 'inventario' | 'mantenimiento' | 'otros' {
  const clean = String(rawCategory ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
  if (clean === 'limpieza_insumos') return 'mantenimiento';
  if (
    clean === 'servicios' ||
    clean === 'renta' ||
    clean === 'nomina' ||
    clean === 'inventario' ||
    clean === 'mantenimiento' ||
    clean === 'otros'
  ) {
    return clean;
  }
  return 'otros';
}

export function normalizeCloudGoalFields(
  rawSubGoal?: unknown,
  rawDiscipline?: unknown,
  rawObjetivo?: unknown
): { discipline?: string; sub_goal?: string } {
  const norm = (val: unknown) =>
    String(val ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();

  const sg = norm(rawSubGoal);
  const disc = norm(rawDiscipline);
  const obj = norm(rawObjetivo);

  const knownSubGoals = new Set([
    'hypertrophy',
    'fat_loss',
    'recomposition',
    'max_strength',
    'explosive_strength',
    'team_sports',
    'endurance_cardio',
  ]);

  let resolvedSubGoal = knownSubGoals.has(sg) ? sg : '';
  if (!resolvedSubGoal && obj) {
    if (obj === 'fat_loss' || obj.includes('grasa') || obj.includes('defin')) resolvedSubGoal = 'fat_loss';
    else if (obj === 'recomposition' || obj.includes('recomp')) resolvedSubGoal = 'recomposition';
    else if (obj === 'explosive_strength' || obj.includes('explos')) resolvedSubGoal = 'explosive_strength';
    else if (obj === 'strength' || obj === 'max_strength' || obj.includes('fuerza')) resolvedSubGoal = 'max_strength';
    else if (obj === 'team_sports' || obj.includes('futbol') || obj.includes('basquet') || obj.includes('voley') || obj.includes('deport')) {
      resolvedSubGoal = 'team_sports';
    } else if (obj === 'endurance' || obj === 'endurance_cardio' || obj.includes('resist') || obj.includes('acondicion') || obj.includes('cardio')) {
      resolvedSubGoal = 'endurance_cardio';
    } else if (obj === 'hypertrophy' || obj === 'bodybuilding' || obj.includes('masa') || obj.includes('hipertrof') || obj.includes('muscul')) {
      resolvedSubGoal = 'hypertrophy';
    }
  }

  let resolvedDiscipline = ['bodybuilding', 'strength', 'sports_endurance'].includes(disc)
    ? disc
    : '';
  if (!resolvedDiscipline && resolvedSubGoal) {
    if (resolvedSubGoal === 'max_strength' || resolvedSubGoal === 'explosive_strength') {
      resolvedDiscipline = 'strength';
    } else if (resolvedSubGoal === 'team_sports' || resolvedSubGoal === 'endurance_cardio') {
      resolvedDiscipline = 'sports_endurance';
    } else {
      resolvedDiscipline = 'bodybuilding';
    }
  }

  return {
    ...(resolvedDiscipline ? { discipline: resolvedDiscipline } : {}),
    ...(resolvedSubGoal ? { sub_goal: resolvedSubGoal } : {}),
  };
}

export function subGoalToDisplayObjetivo(rawSubGoal?: unknown, rawDiscipline?: unknown): string {
  const sg = String(rawSubGoal || '').trim().toLowerCase();
  if (sg === 'fat_loss') return 'Pérdida de grasa';
  if (sg === 'recomposition') return 'Recomposición';
  if (sg === 'max_strength' || sg === 'explosive_strength') return 'Fuerza';
  if (sg === 'team_sports' || sg === 'endurance_cardio') return 'Resistencia / Acondicionamiento';
  if (sg === 'hypertrophy') return 'Ganar masa / Hipertrofia';
  const disc = String(rawDiscipline || '').trim().toLowerCase();
  if (disc === 'strength') return 'Fuerza';
  if (disc === 'sports_endurance') return 'Resistencia / Acondicionamiento';
  if (disc === 'bodybuilding') return 'Ganar masa / Hipertrofia';
  return '';
}

/**
 * Construye exactamente las 21 columnas reales de `public.members` en Supabase.
 */
export function buildMemberCloudRow(
  member: Record<string, any>,
  gymConfigOrState: Record<string, any> = {},
  nowIso = new Date().toISOString()
) {
  const gymConfig = gymConfigOrState?.gymConfig || gymConfigOrState || {};
  const rawDigits = String(member.phone ?? member.telefono ?? '').replace(/\D/g, '');
  const cleanPhone = rawDigits.length >= 10 ? rawDigits.slice(-10) : '';
  const rawPin = String(member.pin ?? member.pinPortal ?? '').trim();
  const cleanPin = /^\d{4}$/.test(rawPin) ? rawPin : '1234';
  const rawName = String(member.name || member.nombre || 'Socio')
    .replace(/\s+/g, ' ')
    .trim();
  const rawStatus = String(member.status || member.estado || '').trim().toLowerCase();
  const status = rawStatus === 'inactive' || rawStatus === 'inactivo' ? 'inactive' : 'active';
  const createdISO =
    typeof member.created_at === 'string' && member.created_at
      ? member.created_at
      : typeof member.fechaInicioGym === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(member.fechaInicioGym)
      ? `${member.fechaInicioGym}T00:00:00.000Z`
      : nowIso;

  return {
    id: String(member.id),
    name: rawName || 'Socio',
    phone: cleanPhone,
    pin: cleanPin,
    plan: member.plan || member.tarifaHabitual || 'Mensualidad',
    status,
    gym_id: resolveCloudGymFilterId(member.gym_id || gymConfig?.gym_id || 'default'),
    branch: member.branch || gymConfig?.nombreGym || 'J$O Centro',
    email: member.email || member.correo || '',
    emergency_contact: member.emergency_contact || member.contactoEmergencia || '',
    notes: member.notes || member.notasRecomendacion || '',
    expiry_date: (() => {
      const rawExp = String(member.expiry_date ?? member.fechaVencimiento ?? '').trim();
      return /^\d{4}-\d{2}-\d{2}/.test(rawExp) ? rawExp.slice(0, 10) : null;
    })(),
    streak: Number(member.streak ?? member.rachaActual ?? member.asistenciasTotales ?? 0) || 0,
    best_streak: Math.max(
      Number(member.best_streak ?? member.rachaHistorica ?? 0) || 0,
      Number(member.streak ?? member.rachaActual ?? 0) || 0
    ),
    last_checkin: member.last_checkin || member.ultimoCheckin || null,
    photo_url: member.photo_url || member.fotoUrl || '',
    fingerprint_id: (() => {
      const rawFpId = String(member.fingerprint_id || member.huellaId || '').trim();
      const tpl = String(member.fingerprint_template || member.huellaTemplate || '').trim();
      return rawFpId && rawFpId.toUpperCase() !== 'ACTIVA' ? rawFpId : tpl ? String(member.id) : '';
    })(),
    fingerprint_template: member.fingerprint_template || member.huellaTemplate || '',
    ...(String(member.fingerprint_template_alt || member.huellaTemplateAlt || '').trim()
      ? {
          fingerprint_template_alt: String(
            member.fingerprint_template_alt || member.huellaTemplateAlt || ''
          ).trim(),
        }
      : {}),
    routine: member.routine ?? member.rutinaSemanal ?? null,
    weight_history: Array.isArray(member.weight_history)
      ? member.weight_history
      : Array.isArray(member.weightHistory)
      ? member.weightHistory
      : [],
    recommendations: (() => {
      const baseRec = member.recommendations ?? member.recomendaciones ?? null;
      const seasons = Array.isArray(member.champion_seasons || member.championSeasons)
        ? (member.champion_seasons || member.championSeasons)
            .map((s: any) => String(s || '').trim().toUpperCase())
            .filter(Boolean)
        : [];
      if (seasons.length === 0) return baseRec;
      if (baseRec && typeof baseRec === 'object' && !Array.isArray(baseRec)) {
        return { ...baseRec, champion_seasons: Array.from(new Set(seasons)) };
      }
      return { champion_seasons: Array.from(new Set(seasons)) };
    })(),
    champion_seasons: Array.isArray(member.champion_seasons || member.championSeasons)
      ? Array.from(
          new Set(
            (member.champion_seasons || member.championSeasons)
              .map((s: any) => String(s || '').trim().toUpperCase())
              .filter(Boolean)
          )
        )
      : [],
    created_at: createdISO,
    updated_at: nowIso,
    ...(member.birth_date !== undefined ? { birth_date: member.birth_date || null } : {}),
    ...(() => {
      const hasExpInput = member.experience_level !== undefined || member.nivel !== undefined;
      if (!hasExpInput) return {};
      const normExp = normalizeCloudExperienceLevel(member.experience_level, member.nivel);
      return { experience_level: normExp || 'intermediate' };
    })(),
    ...(() => {
      const hasGoalInput =
        member.discipline !== undefined ||
        member.sub_goal !== undefined ||
        member.objetivo !== undefined;
      if (!hasGoalInput) return {};
      const goalFields = normalizeCloudGoalFields(
        member.sub_goal,
        member.discipline,
        member.objetivo
      );
      return {
        discipline: normalizeCloudDiscipline(
          goalFields.discipline ?? member.discipline,
          member.sub_goal,
          member.objetivo
        ),
        ...(goalFields.sub_goal
          ? { sub_goal: goalFields.sub_goal }
          : member.sub_goal !== undefined
          ? { sub_goal: member.sub_goal || null }
          : {}),
      };
    })(),
    ...(member.injury_zone !== undefined ? { injury_zone: member.injury_zone || null } : {}),
    ...(member.injury_severity !== undefined
      ? { injury_severity: normalizeCloudInjurySeverity(member.injury_severity) }
      : {}),
    ...(member.gender || member.sexo
      ? {
          gender: /mujer|fem|^\s*f\s*$/i.test(String(member.gender || member.sexo))
            ? 'mujer'
            : 'hombre',
        }
      : {}),
    ...(member.coach_id !== undefined ? { coach_id: member.coach_id || null } : {}),
    ...(member.member_role !== undefined
      ? { member_role: normalizeCloudMemberRole(member.member_role) }
      : {}),
    ...(member.platform_role !== undefined ? { platform_role: member.platform_role || 'user' } : {}),
    ...(member.max_routines !== undefined ? { max_routines: Math.max(1, Number(member.max_routines) || 1) } : {}),
    ...(Array.isArray(member.unlocked_skins) ? { unlocked_skins: member.unlocked_skins } : {}),
    ...(member.active_skin !== undefined ? { active_skin: member.active_skin || null } : {}),
  };
}

/**
 * Hidrata una fila de `public.members` con alias compatibles para UI/recepción/portal.
 */
export function hydrateMemberFromSupabaseRow(row: Record<string, any>) {
  const digits = String(row.phone ?? row.telefono ?? '').replace(/\D/g, '');
  const cleanPhone = digits.length >= 10 ? digits.slice(-10) : '';
  const rawPin = String(row.pin ?? row.pin_portal ?? '').trim();
  const cleanPin = /^\d{4}$/.test(rawPin)
    ? rawPin
    : cleanPhone
    ? resolveMemberPortalPin({ telefono: cleanPhone })
    : '1234';
  const cleanName = String(row.name || row.nombre || 'Socio').trim();
  const cleanPlan = row.plan || 'Mensualidad General';
  const dbPlanAmount = Number(row.monto_habitual ?? row.montoHabitualMXN ?? row.plan_price);
  const expiryDate =
    typeof row.expiry_date === 'string' && row.expiry_date
      ? row.expiry_date.slice(0, 10)
      : '';
  const createdDate =
    typeof row.created_at === 'string' && row.created_at
      ? row.created_at.slice(0, 10)
      : '';
  const weightHist = Array.isArray(row.weight_history) ? row.weight_history : [];
  const fpTpl = typeof row.fingerprint_template === 'string' ? row.fingerprint_template : '';
  const fpTplAlt =
    typeof row.fingerprint_template_alt === 'string' ? row.fingerprint_template_alt : '';
  const fpId = String(row.fingerprint_id || row.huella_id || (fpTpl ? String(row.id) : '')).trim();

  return {
    id: String(row.id),
    gym_id: row.gym_id || 'default',
    branch: row.branch || '',
    name: cleanName,
    nombre: cleanName,
    phone: cleanPhone,
    telefono: cleanPhone,
    raw_phone: digits,
    pin: cleanPin,
    pinPortal: cleanPin,
    raw_pin: rawPin,
    plan: cleanPlan,
    tarifaHabitual: cleanPlan,
    montoHabitualMXN: Number.isFinite(dbPlanAmount) && dbPlanAmount > 0 ? dbPlanAmount : null,
    status: row.status || 'active',
    estado: row.status === 'inactive' ? 'Inactivo' : 'Activo',
    email: row.email || '',
    correo: row.email || '',
    emergency_contact: row.emergency_contact || '',
    contactoEmergencia: row.emergency_contact || '',
    notes: row.notes || '',
    notasRecomendacion: row.notes || '',
    expiry_date: expiryDate,
    fechaVencimiento: expiryDate,
    fechaInicioGym: createdDate,
    streak: Number(row.streak) || 0,
    best_streak: Number(row.best_streak) || 0,
    rachaHistorica: Number(row.best_streak) || 0,
    rachaActual: Number(row.streak) || 0,
    asistenciasTotales: Number(row.streak) || 0,
    last_checkin: row.last_checkin || '',
    ultimoCheckin: row.last_checkin || '',
    last_workout_completed_at:
      row.last_workout_completed_at ||
      row.routine?.lastWorkoutCompletedAt ||
      row.routine?.lastCompletedDate ||
      '',
    lastWorkoutCompletedAt:
      row.last_workout_completed_at ||
      row.routine?.lastWorkoutCompletedAt ||
      row.routine?.lastCompletedDate ||
      '',
    enPiso: false,
    photo_url: row.photo_url || '',
    fotoUrl: row.photo_url || '',
    fingerprint_template: fpTpl,
    fingerprint_template_alt: fpTplAlt,
    fingerprint_id: fpId,
    huellaTemplate: fpTpl,
    huellaTemplateAlt: fpTplAlt,
    huellaId: fpId,
    ...(Array.isArray(row.memberFingerprints) ? { memberFingerprints: row.memberFingerprints } : {}),
    routine: row.routine ?? undefined,
    rutinaSemanal: row.routine ?? undefined,
    weight_history: weightHist,
    weightHistory: weightHist,
    recommendations: row.recommendations ?? null,
    recomendaciones: row.recommendations ?? null,
    champion_seasons: Array.isArray(row.champion_seasons)
      ? row.champion_seasons
      : Array.isArray(row.recommendations?.champion_seasons)
      ? row.recommendations.champion_seasons
      : [],
    championSeasons: Array.isArray(row.champion_seasons)
      ? row.champion_seasons
      : Array.isArray(row.recommendations?.champion_seasons)
      ? row.recommendations.champion_seasons
      : [],
    birth_date: row.birth_date ? String(row.birth_date).slice(0, 10) : null,
    gender: row.gender || null,
    sexo: /mujer|fem|^\s*f\s*$/i.test(String(row.gender || row.sexo || '')) ? 'mujer' : 'hombre',
    experience_level: normalizeCloudExperienceLevel(row.experience_level) || null,
    nivel: row.experience_level ? experienceLevelToDisplayNivel(row.experience_level) : 'Intermedio',
    discipline: row.discipline || null,
    sub_goal: row.sub_goal || null,
    objetivo:
      subGoalToDisplayObjetivo(row.sub_goal, row.discipline) || 'Ganar masa muscular',
    injury_zone: row.injury_zone || null,
    injury_severity: row.injury_severity || null,
    coach_id: row.coach_id || null,
    member_role: row.member_role || 'member',
    platform_role: row.platform_role || 'user',
    max_routines: Math.max(1, Number(row.max_routines) || 1),
    unlocked_skins: Array.isArray(row.unlocked_skins) ? row.unlocked_skins : [],
    active_skin: row.active_skin || '',
    exclude_from_streak_ranking: Boolean(row.exclude_from_streak_ranking),
    created_at: row.created_at || '',
    updated_at: row.updated_at || '',
  };
}

const UUID_V4_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUuid(value?: unknown): boolean {
  return UUID_V4_RE.test(String(value || '').trim());
}

export function deterministicUuidFromKey(seedKey: string): string {
  const input = String(seedKey || 'default').trim() || 'default';
  const seeds = [0x811c9dc5, 0x9e3779b1, 0x85ebca6b, 0xc2b2ae35];
  const words = seeds.map((init, round) => {
    let h = init >>> 0;
    const salted = `${round}:${input}:${round * 31}`;
    for (let i = 0; i < salted.length; i += 1) {
      h ^= salted.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
      h ^= h >>> 13;
      h = Math.imul(h, 0x85ebca6b) >>> 0;
    }
    h ^= h >>> 16;
    return (h >>> 0).toString(16).padStart(8, '0');
  });
  const raw = words.join('').slice(0, 32).split('');
  raw[12] = '4';
  raw[16] = ((parseInt(raw[16] || '0', 16) & 0x3) | 0x8).toString(16);
  const hex = raw.join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

export function generateUuidV4(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // Fallback to Math.random RFC-4122 UUID v4
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    const v = ch === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function ensureValidUuid(raw?: unknown): string {
  const s = String(raw || '').trim();
  return isValidUuid(s) ? s : generateUuidV4();
}

export function resolveCanonicalGymId(gymId?: string | null): string {
  const clean = String(gymId || '').trim();
  if (!clean || clean === DEFAULT_GYM_ID || clean === 'default') return 'default';
  return clean;
}

export function resolveCloudGymFilterId(gymId?: string | null): string {
  return resolveCanonicalGymId(gymId);
}

/**
 * Verifica si el cliente Supabase tiene una sesión JWT real de personal/admin
 * (nunca anon ni una sesión de socio `/mi-gym` con `bh_role = 'member'`).
 */
export async function hasStaffCloudSupabaseSession(
  clientOverride?: SupabaseClient | null
): Promise<boolean> {
  const client = clientOverride || getSupabaseClient();
  if (!client?.auth?.getSession) return false;
  try {
    const { data } = await client.auth.getSession();
    const token = String(data?.session?.access_token || '').trim();
    if (!token) return false;
    const role = String(data?.session?.user?.app_metadata?.bh_role || '')
      .trim()
      .toLowerCase();
    return role !== 'member';
  } catch {
    return false;
  }
}

/**
 * Verifica el conteo exacto de socios reales activos (`deleted_at IS NULL`) en `public.members` para un `gym_id`.
 */
export async function verifyCloudMembersCount(gymId?: string): Promise<{
  ok: boolean;
  count: number;
  errorCode?: string;
  isNetworkError?: boolean;
  message: string;
}> {
  const client = getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      count: 0,
      errorCode: 'NO_SUPABASE_CLIENT',
      message: 'Cliente Supabase no configurado.',
    };
  }
  const effectiveGymId = resolveCloudGymFilterId(gymId);
  try {
    let { count, error } = await client
      .from('members')
      .select('id', { count: 'exact', head: true })
      .eq('gym_id', effectiveGymId)
      .is('deleted_at', null);
    if (!error && Number(count) === 0 && effectiveGymId === 'default') {
      const legacy = await client
        .from('members')
        .select('id', { count: 'exact', head: true })
        .eq('gym_id', DEFAULT_GYM_ID)
        .is('deleted_at', null);
      if (!legacy.error && Number(legacy.count) > 0) {
        count = legacy.count;
      }
    }
    if (error) {
      const code = error.code || 'SUPABASE_COUNT_ERROR';
      lastCloudSyncError = `[${code}] ${error.message}`;
      return {
        ok: false,
        count: 0,
        errorCode: code,
        isNetworkError: isNetworkFailureError(code, error.message),
        message: error.message,
      };
    }
    const total = Number(count) || 0;
    if (total === 0) {
      const hasStaffJwt = await hasStaffCloudSupabaseSession(client);
      if (!hasStaffJwt) {
        return {
          ok: false,
          count: 0,
          errorCode: 'STAFF_AUTH_REQUIRED',
          message:
            'Sesión local sin permiso nube (0 socios visibles por RLS). Inicia sesión con Correo o perfil en la nube.',
        };
      }
    }
    lastCloudSyncAt = new Date().toISOString();
    lastCloudSyncError = '';
    return {
      ok: true,
      count: total,
      message: `✅ Sincronizado en la nube: ${total} socios`,
    };
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : 'Error de red al consultar Supabase.';
    const code = err?.code || 'NETWORK_ERROR';
    lastCloudSyncError = `[${code}] ${msg}`;
    return {
      ok: false,
      count: 0,
      errorCode: code,
      isNetworkError: isNetworkFailureError(code, msg),
      message: msg,
    };
  }
}

/**
 * Escritura/upsert directa e inmediata de un socio en `public.members` (`onConflict: 'id'`).
 */
export async function upsertMemberToCloud(
  member: Record<string, any>,
  gymStateOrConfig: Record<string, any> = {}
): Promise<{
  ok: boolean;
  data?: Record<string, any> | null;
  count?: number;
  errorCode?: string;
  isNetworkError?: boolean;
  message: string;
}> {
  if (!member?.id) {
    return { ok: false, errorCode: 'INVALID_MEMBER', message: 'Socio sin ID.' };
  }
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, errorCode: 'NO_SUPABASE_CLIENT', message: 'Supabase no configurado.' };
  }

  const nowIso = new Date().toISOString();
  const row = buildMemberCloudRow(member, gymStateOrConfig, nowIso);
  const gymScope = row.gym_id;

  try {
    let { data, error } = await client
      .from('members')
      .upsert(row, { onConflict: 'id' })
      .select()
      .single();
    if (
      error &&
      (error.code === 'PGRST204' ||
        /fingerprint_template_alt|fingerprint_id|champion_seasons/i.test(error.message || ''))
    ) {
      const {
        fingerprint_template_alt: _omitAlt,
        champion_seasons: _omitSeasons,
        ...withoutAlt
      } = row as any;
      const retry = await client
        .from('members')
        .upsert(withoutAlt, { onConflict: 'id' })
        .select()
        .single();
      data = retry.data;
      error = retry.error;
    }
    if (error) {
      const code = error.code || 'MEMBER_UPSERT_ERROR';
      lastCloudSyncError = `[${code}] ${error.message}`;
      return {
        ok: false,
        errorCode: code,
        isNetworkError: isNetworkFailureError(code, error.message),
        message: error.message,
      };
    }

    const cntRes = await verifyCloudMembersCount(gymScope);
    lastCloudSyncAt = nowIso;
    lastCloudSyncError = '';
    return {
      ok: true,
      data,
      count: cntRes.ok ? cntRes.count : undefined,
      message: cntRes.ok
        ? cntRes.message
        : `Socio ${row.name} guardado en Supabase.`,
    };
  } catch (err: any) {
    const code = err?.code || 'NETWORK_ERROR';
    const msg = err instanceof Error ? err.message : 'Error de red al guardar en Supabase.';
    lastCloudSyncError = `[${code}] ${msg}`;
    return {
      ok: false,
      errorCode: code,
      isNetworkError: isNetworkFailureError(code, msg),
      message: msg,
    };
  }
}

/**
 * Inserción explícita de un nuevo socio en `public.members` con `.select().single()`.
 */
export async function insertMemberToCloud(
  member: Record<string, any>,
  gymStateOrConfig: Record<string, any> = {}
): Promise<{
  ok: boolean;
  data?: Record<string, any> | null;
  errorCode?: string;
  isNetworkError?: boolean;
  message: string;
}> {
  if (!member?.id) {
    return { ok: false, errorCode: 'INVALID_MEMBER', message: 'Socio sin ID.' };
  }
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, errorCode: 'NO_SUPABASE_CLIENT', message: 'Supabase no configurado.' };
  }

  const nowIso = new Date().toISOString();
  const row = buildMemberCloudRow(member, gymStateOrConfig, nowIso);
  try {
    let { data, error } = await client
      .from('members')
      .upsert(row, { onConflict: 'id' })
      .select()
      .single();

    if (
      error &&
      (error.code === 'PGRST204' || /fingerprint_id|fingerprint_template_alt/i.test(error.message || ''))
    ) {
      const { fingerprint_id: _omitFpId, fingerprint_template_alt: _omitAlt, ...withoutFpExtra } =
        row as any;
      const retry = await client
        .from('members')
        .upsert(withoutFpExtra, { onConflict: 'id' })
        .select()
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error || !data) {
      const code = error?.code || 'MEMBER_INSERT_ERROR';
      const msg = error?.message || 'Supabase rechazó el registro del socio.';
      lastCloudSyncError = `[${code}] ${msg}`;
      return {
        ok: false,
        errorCode: code,
        isNetworkError: isNetworkFailureError(code, msg),
        message: msg,
      };
    }

    if (row.fingerprint_template) {
      await client
        .from('member_fingerprints')
        .insert({
          id: `fp-${String(row.id)}-${Date.now()}`,
          gym_id: row.gym_id,
          member_id: String(row.id),
          fingerprint_id: String(row.fingerprint_id || row.id),
          fingerprint_template: String(row.fingerprint_template).trim(),
          finger_label: 'Principal',
          created_at: nowIso,
          updated_at: nowIso,
        })
        .then(() => {})
        .catch(() => {});
    }

    lastCloudSyncAt = nowIso;
    lastCloudSyncError = '';
    return {
      ok: true,
      data,
      message: `Socio ${row.name} guardado en Supabase.`,
    };
  } catch (err: any) {
    const code = err?.code || 'NETWORK_ERROR';
    const msg = err instanceof Error ? err.message : 'Error de red al registrar socio en Supabase.';
    lastCloudSyncError = `[${code}] ${msg}`;
    return {
      ok: false,
      errorCode: code,
      isNetworkError: isNetworkFailureError(code, msg),
      message: msg,
    };
  }
}

/**
 * Actualiza explícitamente un socio existente vía `update().eq('id', memberId).select().single()`.
 * Devuelve el error real si Supabase rechaza el update o no encuentra la fila.
 */
export async function updateMemberProfileInCloud(
  member: Record<string, any>,
  gymStateOrConfig: Record<string, any> = {},
  options: { strictUpdate?: boolean } = {}
): Promise<{
  ok: boolean;
  data?: Record<string, any> | null;
  errorCode?: string;
  isNetworkError?: boolean;
  message: string;
}> {
  if (!member?.id) {
    return { ok: false, errorCode: 'INVALID_MEMBER', message: 'Socio sin ID válido.' };
  }
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, errorCode: 'NO_SUPABASE_CLIENT', message: 'Supabase no configurado.' };
  }

  const nowIso = new Date().toISOString();
  const fullRow = buildMemberCloudRow(member, gymStateOrConfig, nowIso);
  const { id: targetId, created_at: _omitCreated, ...patchFields } = fullRow;

  try {
    let { data, error } = await client
      .from('members')
      .update(patchFields)
      .eq('id', targetId)
      .select()
      .single();

    if (error && (error.code === 'PGRST204' || /fingerprint_id/i.test(error.message || ''))) {
      const { fingerprint_id: _omitFpId, ...withoutFpId } = patchFields as any;
      const retry = await client
        .from('members')
        .update(withoutFpId)
        .eq('id', targetId)
        .select()
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error && error.code === 'PGRST116' && !options?.strictUpdate) {
      const ins = await upsertMemberToCloud(member, gymStateOrConfig);
      return {
        ok: ins.ok,
        data: ins.ok ? fullRow : null,
        errorCode: ins.errorCode,
        isNetworkError: ins.isNetworkError,
        message: ins.message,
      };
    }

    if (error || !data) {
      const code = error?.code || 'MEMBER_UPDATE_ERROR';
      const msg =
        error?.code === 'PGRST116'
          ? `Supabase no permitió actualizar al socio (${targetId}): fila no encontrada o bloqueada por permisos RLS.`
          : error?.message || `No se encontró al socio (${targetId}) en Supabase.`;
      lastCloudSyncError = `[${code}] ${msg}`;
      return {
        ok: false,
        errorCode: code,
        isNetworkError: isNetworkFailureError(code, msg),
        message: msg,
      };
    }

    lastCloudSyncAt = nowIso;
    lastCloudSyncError = '';
    return {
      ok: true,
      data,
      message: `Cambios guardados en Supabase (${fullRow.name}).`,
    };
  } catch (err: any) {
    const code = err?.code || 'NETWORK_ERROR';
    const msg = err instanceof Error ? err.message : 'Error de red actualizando socio.';
    lastCloudSyncError = `[${code}] ${msg}`;
    return {
      ok: false,
      errorCode: code,
      isNetworkError: isNetworkFailureError(code, msg),
      message: msg,
    };
  }
}

/**
 * Sube socios por lotes de 100 directo a `public.members` (`onConflict: 'id'`)
 * y confirma el total real mediante `select('id', { count: 'exact', head: true })`.
 */
export async function bulkUpsertMembersToCloud(
  members: Record<string, any>[] = [],
  gymStateOrConfig: Record<string, any> = {}
): Promise<{
  ok: boolean;
  count: number;
  uploaded: number;
  errorCode?: string;
  isNetworkError?: boolean;
  message: string;
}> {
  const client = getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      count: 0,
      uploaded: 0,
      errorCode: 'NO_SUPABASE_CLIENT',
      message: 'Cliente Supabase no configurado.',
    };
  }

  const validMembers = (Array.isArray(members) ? members : []).filter((m) => m && m.id);
  if (validMembers.length === 0) {
    return {
      ok: true,
      count: 0,
      uploaded: 0,
      message: 'No hay socios pendientes por subir.',
    };
  }

  const nowIso = new Date().toISOString();
  const deduped = new Map<string, Record<string, any>>();
  for (const m of validMembers) {
    deduped.set(String(m.id), buildMemberCloudRow(m, gymStateOrConfig, nowIso));
  }
  const rows = Array.from(deduped.values());

  try {
    const CHUNK_SIZE = 100;
    for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
      const chunk = rows.slice(i, i + CHUNK_SIZE);
      let { error } = await client.from('members').upsert(chunk, { onConflict: 'id' });
      if (error && (error.code === 'PGRST204' || /champion_seasons/i.test(error.message || ''))) {
        const cleanChunk = chunk.map(({ champion_seasons: _omitSeasons, ...rest }: any) => rest);
        const retry = await client.from('members').upsert(cleanChunk, { onConflict: 'id' });
        error = retry.error;
      }
      if (error) {
        const code = error.code || 'BULK_UPSERT_ERROR';
        lastCloudSyncError = `[${code}] ${error.message}`;
        return {
          ok: false,
          count: 0,
          uploaded: i,
          errorCode: code,
          isNetworkError: isNetworkFailureError(code, error.message),
          message: error.message,
        };
      }
    }

    const cntRes = await verifyCloudMembersCount(rows[0]?.gym_id);
    const totalCount = cntRes.ok ? cntRes.count : rows.length;
    lastCloudSyncAt = nowIso;
    lastCloudSyncError = '';
    return {
      ok: true,
      count: totalCount,
      uploaded: rows.length,
      message: `✅ Sincronizado en la nube: ${totalCount} socios`,
    };
  } catch (err: any) {
    const code = err?.code || 'NETWORK_ERROR';
    const msg = err instanceof Error ? err.message : 'Error de red al subir socios.';
    lastCloudSyncError = `[${code}] ${msg}`;
    return {
      ok: false,
      count: 0,
      uploaded: 0,
      errorCode: code,
      isNetworkError: isNetworkFailureError(code, msg),
      message: msg,
    };
  }
}

/**
 * Actualiza directamente `phone` (10 dígitos) y `pin` en `public.members`.
 */
export async function updateMemberPhoneInCloud({
  memberId,
  gymId = 'default',
  phone,
  pin = '1234',
  member = null,
}: {
  memberId: string;
  gymId?: string;
  phone: string;
  pin?: string;
  member?: Record<string, any> | null;
}): Promise<{
  ok: boolean;
  member?: Record<string, any>;
  errorCode?: string;
  isNetworkError?: boolean;
  message: string;
}> {
  const cleanPhone = normalizePhone(phone);
  if (!memberId || !/^\d{10}$/.test(cleanPhone)) {
    return {
      ok: false,
      errorCode: 'INVALID_PHONE',
      message: 'Ingresa un número de WhatsApp válido de 10 dígitos.',
    };
  }

  const effectiveGymId = resolveCloudGymFilterId(member?.gym_id || gymId);
  const cleanPin = /^\d{4}$/.test(String(pin || '').trim()) ? String(pin).trim() : '1234';
  const nowIso = new Date().toISOString();
  const nextMember = {
    ...(member || {}),
    id: memberId,
    gym_id: effectiveGymId,
    phone: cleanPhone,
    telefono: cleanPhone,
    raw_phone: cleanPhone,
    pin: cleanPin,
    pinPortal: cleanPin,
    raw_pin: cleanPin,
    updated_at: nowIso,
  };

  const client = getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      member: nextMember,
      errorCode: 'NO_SUPABASE_CLIENT',
      message: 'Supabase no configurado.',
    };
  }

  try {
    let updateRes = await client
      .from('members')
      .update({
        phone: cleanPhone,
        pin: cleanPin,
        updated_at: nowIso,
      })
      .eq('id', memberId)
      .eq('gym_id', effectiveGymId)
      .select()
      .single();

    if (updateRes.error && updateRes.error.code === 'PGRST116') {
      const retryById = await client
        .from('members')
        .update({
          phone: cleanPhone,
          pin: cleanPin,
          updated_at: nowIso,
        })
        .eq('id', memberId)
        .select()
        .single();
      if (!retryById.error && retryById.data) {
        updateRes = retryById;
      }
    }

    if (updateRes.error && updateRes.error.code !== 'PGRST116') {
      const code = updateRes.error.code || 'MEMBER_PHONE_UPDATE_ERROR';
      lastCloudSyncError = `[${code}] ${updateRes.error.message}`;
      return {
        ok: false,
        member: nextMember,
        errorCode: code,
        isNetworkError: isNetworkFailureError(code, updateRes.error.message),
        message: updateRes.error.message,
      };
    }

    if (!updateRes.data) {
      const fallbackUpsert = await upsertMemberToCloud(nextMember);
      if (!fallbackUpsert.ok) {
        return {
          ok: false,
          member: nextMember,
          errorCode: fallbackUpsert.errorCode,
          isNetworkError: fallbackUpsert.isNetworkError,
          message: fallbackUpsert.message,
        };
      }
      return {
        ok: true,
        member: nextMember,
        message: fallbackUpsert.message,
      };
    }

    lastCloudSyncAt = nowIso;
    lastCloudSyncError = '';
    return {
      ok: true,
      member: nextMember,
      message: `WhatsApp ${cleanPhone} guardado y PIN ${cleanPin} activado en Supabase.`,
    };
  } catch (err: any) {
    const code = err?.code || 'NETWORK_ERROR';
    const msg = err instanceof Error ? err.message : 'Error de red al actualizar teléfono.';
    lastCloudSyncError = `[${code}] ${msg}`;
    return {
      ok: false,
      member: nextMember,
      errorCode: code,
      isNetworkError: isNetworkFailureError(code, msg),
      message: msg,
    };
  }
}

/**
 * Guarda Peso (30-250 kg), Estatura (120-220 cm) e IMC en `weight_history` de `public.members`.
 */
export async function saveMemberBiometricsToCloud({
  memberId,
  gymId = 'default',
  pesoKg,
  estaturaCm,
  fecha,
  existingHistory = [],
}: {
  memberId: string;
  gymId?: string;
  pesoKg: number | string;
  estaturaCm: number | string;
  fecha?: string;
  existingHistory?: Record<string, any>[];
}): Promise<{
  ok: boolean;
  entry?: Record<string, any>;
  weight_history?: Record<string, any>[];
  bmi?: number;
  errorCode?: string;
  isNetworkError?: boolean;
  message: string;
}> {
  const numKg = Number(pesoKg);
  const numCm = Number(estaturaCm);
  if (!Number.isFinite(numKg) || numKg < 30 || numKg > 250) {
    return {
      ok: false,
      errorCode: 'INVALID_WEIGHT',
      message: 'Ingresa un peso válido entre 30 y 250 kg.',
    };
  }
  if (!Number.isFinite(numCm) || numCm < 120 || numCm > 220) {
    return {
      ok: false,
      errorCode: 'INVALID_HEIGHT',
      message: 'Ingresa una estatura válida entre 120 y 220 cm.',
    };
  }

  const roundedKg = Math.round(numKg * 10) / 10;
  const roundedCm = Math.round(numCm);
  const heightM = roundedCm / 100;
  const bmi = Math.round((roundedKg / (heightM * heightM)) * 10) / 10;
  const dateISO = fecha || getMexicoDateString();
  const nowIso = new Date().toISOString();

  const baseList = Array.isArray(existingHistory) ? existingHistory : [];
  const nextEntry = {
    fecha: dateISO,
    pesoKg: roundedKg,
    estaturaCm: roundedCm,
    bmi,
    updated_at: nowIso,
  };
  const weight_history = [
    ...baseList.filter((item) => item && item.fecha !== dateISO),
    nextEntry,
  ].sort((a, b) => String(a.fecha || '').localeCompare(String(b.fecha || '')));

  const client = getSupabaseClient();
  if (!client || !memberId) {
    return {
      ok: false,
      entry: nextEntry,
      weight_history,
      bmi,
      errorCode: !client ? 'NO_SUPABASE_CLIENT' : 'INVALID_MEMBER',
      message: 'Supabase no configurado.',
    };
  }

  try {
    const effectiveGymId = resolveCloudGymFilterId(gymId);
    const { error } = await client
      .from('members')
      .update({
        weight_history,
        updated_at: nowIso,
      })
      .eq('id', memberId)
      .eq('gym_id', effectiveGymId);

    if (error) {
      return {
        ok: false,
        entry: nextEntry,
        weight_history,
        bmi,
        errorCode: error.code || 'BIOMETRICS_UPDATE_ERROR',
        isNetworkError: isNetworkFailureError(error.code, error.message),
        message: error.message,
      };
    }

    lastCloudSyncAt = nowIso;
    lastCloudSyncError = '';
    return {
      ok: true,
      entry: nextEntry,
      weight_history,
      bmi,
      message: '✅ Medidas guardadas en tu perfil',
    };
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : 'Error de red al guardar medidas.';
    return {
      ok: false,
      entry: nextEntry,
      weight_history,
      bmi,
      errorCode: err?.code || 'NETWORK_ERROR',
      isNetworkError: isNetworkFailureError(err?.code, msg),
      message: msg,
    };
  }
}

async function readLiveMemberRoutineFromCloud(
  client: any,
  memberId: string,
  effectiveGymId: string
): Promise<Record<string, any>> {
  try {
    const { data, error } = await client
      .from('members')
      .select('routine')
      .eq('id', memberId)
      .eq('gym_id', effectiveGymId)
      .maybeSingle();
    if (!error && data?.routine && typeof data.routine === 'object' && !Array.isArray(data.routine)) {
      return { ...data.routine };
    }
  } catch {
    // ignore read error and fall back to baseRoutine
  }
  return {};
}

function mergeMemberRoutineObjects(
  liveRoutine: Record<string, any> | null | undefined,
  baseRoutine: Record<string, any> | null | undefined,
  patch: Record<string, any> = {},
  options: { preferPatchScheduleFlags?: boolean } = {}
): Record<string, any> {
  const safeLive =
    liveRoutine && typeof liveRoutine === 'object' && !Array.isArray(liveRoutine) ? liveRoutine : {};
  const safeBase =
    baseRoutine && typeof baseRoutine === 'object' && !Array.isArray(baseRoutine) ? baseRoutine : {};

  const mergedCompletedDays = {
    ...(safeBase.completedDays && typeof safeBase.completedDays === 'object' ? safeBase.completedDays : {}),
    ...(safeLive.completedDays && typeof safeLive.completedDays === 'object' ? safeLive.completedDays : {}),
    ...(patch.completedDays && typeof patch.completedDays === 'object' ? patch.completedDays : {}),
  };

  const mergedProgress = {
    ...(safeBase.progress && typeof safeBase.progress === 'object' ? safeBase.progress : {}),
    ...(safeLive.progress && typeof safeLive.progress === 'object' ? safeLive.progress : {}),
    ...(patch.progress && typeof patch.progress === 'object' ? patch.progress : {}),
  };

  const merged: Record<string, any> = {
    ...safeBase,
    ...safeLive,
    ...patch,
  };

  if (Object.keys(mergedCompletedDays).length > 0) {
    merged.completedDays = mergedCompletedDays;
  }
  if (Object.keys(mergedProgress).length > 0) {
    merged.progress = mergedProgress;
  }

  // Preservar customTemplates / customWeekSchedule / useCustomWeek / activeSessionDate si no se modifican explícitamente
  if (patch.customTemplates === undefined) {
    if (safeLive.customTemplates !== undefined) merged.customTemplates = safeLive.customTemplates;
    else if (safeBase.customTemplates !== undefined) merged.customTemplates = safeBase.customTemplates;
  }
  if (options.preferPatchScheduleFlags) {
    if (safeBase.customWeekSchedule !== undefined) merged.customWeekSchedule = safeBase.customWeekSchedule;
    if (safeBase.useCustomWeek !== undefined) merged.useCustomWeek = safeBase.useCustomWeek;
  } else {
    if (safeLive.customWeekSchedule !== undefined) merged.customWeekSchedule = safeLive.customWeekSchedule;
    else if (safeBase.customWeekSchedule !== undefined) merged.customWeekSchedule = safeBase.customWeekSchedule;
    if (safeLive.useCustomWeek !== undefined) merged.useCustomWeek = safeLive.useCustomWeek;
    else if (safeBase.useCustomWeek !== undefined) merged.useCustomWeek = safeBase.useCustomWeek;
  }
  if (!Object.prototype.hasOwnProperty.call(patch, 'activeSessionDate')) {
    if (safeLive.activeSessionDate !== undefined) merged.activeSessionDate = safeLive.activeSessionDate;
    else if (safeBase.activeSessionDate !== undefined) merged.activeSessionDate = safeBase.activeSessionDate;
  }

  return merged;
}

export async function saveMemberCustomTemplatesInCloud({
  memberId,
  gymId = 'default',
  existingRoutine = null,
  customTemplates = [],
}: {
  memberId: string;
  gymId?: string;
  existingRoutine?: Record<string, any> | null;
  customTemplates: Record<string, any>[];
}): Promise<{ ok: boolean; routine: Record<string, any>; message?: string }> {
  const nowIso = new Date().toISOString();
  const baseRoutine =
    existingRoutine && typeof existingRoutine === 'object' ? { ...existingRoutine } : {};
  const nextTemplates = Array.isArray(customTemplates) ? customTemplates : [];
  const nextRoutineFallback = {
    ...baseRoutine,
    customTemplates: nextTemplates,
  };

  const client = getSupabaseClient();
  if (!client || !memberId) {
    return {
      ok: false,
      routine: nextRoutineFallback,
      message: 'Guardado localmente (Supabase sin conexión).',
    };
  }

  try {
    const effectiveGymId = resolveCloudGymFilterId(gymId);
    const liveRoutine = await readLiveMemberRoutineFromCloud(client, memberId, effectiveGymId);
    const nextRoutine = mergeMemberRoutineObjects(
      liveRoutine,
      baseRoutine,
      { customTemplates: nextTemplates },
      { preferPatchScheduleFlags: true }
    );
    const { error } = await client
      .from('members')
      .update({
        routine: nextRoutine,
        updated_at: nowIso,
      })
      .eq('id', memberId)
      .eq('gym_id', effectiveGymId);

    if (error) {
      return {
        ok: false,
        routine: nextRoutine,
        message: error.message,
      };
    }

    return {
      ok: true,
      routine: nextRoutine,
      message: 'Plantillas guardadas en la nube ✓',
    };
  } catch (err: any) {
    return {
      ok: false,
      routine: nextRoutineFallback,
      message: err instanceof Error ? err.message : 'Error guardando plantillas.',
    };
  }
}

/**
 * Desactiva de forma segura `useCustomWeek` y `manualCoachRoutine` en `public.members.routine`
 * cuando un Coach/Admin guarda una rutina personal para un socio, conservando intactos
 * `completedDays`, `progress`, `activeSessionDate` y `customTemplates`.
 */
export async function clearMemberCustomWeekFlagInCloud({
  memberId,
  gymId = 'default',
  existingRoutine = null,
}: {
  memberId: string;
  gymId?: string;
  existingRoutine?: Record<string, any> | null;
}): Promise<{ ok: boolean; routine: Record<string, any>; message?: string }> {
  const cleanMemberId = String(memberId || '').trim();
  const fallbackBase =
    existingRoutine && typeof existingRoutine === 'object' && !Array.isArray(existingRoutine)
      ? { ...existingRoutine }
      : {};
  const fallbackNext = {
    ...fallbackBase,
    useCustomWeek: false,
    manualCoachRoutine: false,
  };

  const client = getSupabaseClient();
  if (!client || !cleanMemberId) {
    return { ok: false, routine: fallbackNext, message: 'Sin conexión a Supabase.' };
  }

  try {
    const effectiveGymId = resolveCloudGymFilterId(gymId);
    const { data: currentRow, error: readErr } = await client
      .from('members')
      .select('routine')
      .eq('id', cleanMemberId)
      .eq('gym_id', effectiveGymId)
      .maybeSingle();

    if (readErr) {
      return { ok: false, routine: fallbackNext, message: readErr.message };
    }

    const liveBase =
      currentRow?.routine &&
      typeof currentRow.routine === 'object' &&
      !Array.isArray(currentRow.routine)
        ? { ...currentRow.routine }
        : fallbackBase;

    const nextRoutine = {
      ...liveBase,
      useCustomWeek: false,
      manualCoachRoutine: false,
    };

    const { data: updatedRow, error } = await client
      .from('members')
      .update({
        routine: nextRoutine,
        updated_at: new Date().toISOString(),
      })
      .eq('id', cleanMemberId)
      .eq('gym_id', effectiveGymId)
      .select('id')
      .maybeSingle();

    if (error || !updatedRow?.id) {
      return {
        ok: false,
        routine: nextRoutine,
        message: error?.message || 'Sin permisos o 0 filas actualizadas en members.',
      };
    }

    return { ok: true, routine: nextRoutine };
  } catch (err: any) {
    return {
      ok: false,
      routine: fallbackNext,
      message: err instanceof Error ? err.message : 'Error actualizando bandera de rutina.',
    };
  }
}

/**
 * Marca la rutina diaria de hoy como completada en `public.members` (`routine` + `updated_at`).
 */
export async function completeMemberDailyRoutineInCloud({
  memberId,
  gymId = 'default',
  routine = null,
  dayKey,
  dateISO,
  completedExercises = {},
  quickComplete = false,
}: {
  memberId: string;
  gymId?: string;
  routine?: Record<string, any> | null;
  dayKey: string;
  dateISO: string;
  completedExercises?: Record<string, any>;
  quickComplete?: boolean;
}): Promise<{
  ok: boolean;
  routine?: Record<string, any>;
  errorCode?: string;
  isNetworkError?: boolean;
  message: string;
}> {
  const nowIso = new Date().toISOString();
  const baseRoutine = routine && typeof routine === 'object' ? routine : {};
  const dayPatch = {
    [dateISO]: {
      dayKey,
      status: 'completed',
      ...(quickComplete ? { quickComplete: true } : {}),
      completedAt: nowIso,
      exercises: completedExercises,
    },
  };
  const nextRoutineFallback = {
    ...baseRoutine,
    lastCompletedDate: dateISO,
    lastWorkoutCompletedAt: nowIso,
    activeSessionDate: null,
    completedDays: {
      ...(baseRoutine.completedDays && typeof baseRoutine.completedDays === 'object'
        ? baseRoutine.completedDays
        : {}),
      ...dayPatch,
    },
  };

  const client = getSupabaseClient();
  if (!client || !memberId) {
    return {
      ok: false,
      routine: nextRoutineFallback,
      errorCode: 'NO_SUPABASE_CLIENT',
      message: 'Supabase no configurado.',
    };
  }

  try {
    const effectiveGymId = resolveCloudGymFilterId(gymId);
    const liveRoutine = await readLiveMemberRoutineFromCloud(client, memberId, effectiveGymId);
    const nextRoutine = mergeMemberRoutineObjects(liveRoutine, baseRoutine, {
      lastCompletedDate: dateISO,
      lastWorkoutCompletedAt: nowIso,
      activeSessionDate: null,
      completedDays: dayPatch,
    });
    let { error } = await client
      .from('members')
      .update({
        routine: nextRoutine,
        last_workout_completed_at: nowIso,
        updated_at: nowIso,
      })
      .eq('id', memberId)
      .eq('gym_id', effectiveGymId);

    if (
      error &&
      (error.code === 'PGRST204' ||
        error.code === '42703' ||
        /last_workout_completed_at/i.test(error.message || ''))
    ) {
      const retry = await client
        .from('members')
        .update({
          routine: nextRoutine,
          updated_at: nowIso,
        })
        .eq('id', memberId)
        .eq('gym_id', effectiveGymId);
      error = retry.error;
    }

    if (error) {
      return {
        ok: false,
        routine: nextRoutine,
        errorCode: error.code || 'ROUTINE_COMPLETE_ERROR',
        isNetworkError: isNetworkFailureError(error.code, error.message),
        message: error.message,
      };
    }

    return {
      ok: true,
      routine: nextRoutine,
      message: '✅ Rutina de hoy completada',
    };
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : 'Error al guardar rutina completada.';
    return {
      ok: false,
      routine: nextRoutineFallback,
      errorCode: err?.code || 'NETWORK_ERROR',
      isNetworkError: isNetworkFailureError(err?.code, msg),
      message: msg,
    };
  }
}

/**
 * Registra avance parcial (ejercicios marcados/saltados hoy) en `public.members.routine`
 * y actualiza `last_workout_completed_at` cuando al menos un ejercicio fue marcado como hecho.
 */
export async function saveMemberExerciseProgressInCloud({
  memberId,
  gymId = 'default',
  routine = null,
  dayKey,
  dateISO,
  completedExercises = {},
  markLastWorkoutCompleted = false,
}: {
  memberId: string;
  gymId?: string;
  routine?: Record<string, any> | null;
  dayKey: string;
  dateISO: string;
  completedExercises?: Record<string, any>;
  markLastWorkoutCompleted?: boolean;
}): Promise<{ ok: boolean; routine?: Record<string, any>; lastWorkoutCompletedAt?: string }> {
  const nowIso = new Date().toISOString();
  const baseRoutine = routine && typeof routine === 'object' ? routine : {};
  const existingDayLocal = baseRoutine.completedDays?.[dateISO];
  const isAlreadyCompletedLocal = existingDayLocal?.status === 'completed';

  const fallbackNextRoutine = {
    ...baseRoutine,
    ...(markLastWorkoutCompleted ? { lastWorkoutCompletedAt: nowIso } : {}),
    activeSessionDate: isAlreadyCompletedLocal ? null : dateISO,
    completedDays: {
      ...(baseRoutine.completedDays && typeof baseRoutine.completedDays === 'object'
        ? baseRoutine.completedDays
        : {}),
      [dateISO]: isAlreadyCompletedLocal
        ? existingDayLocal
        : {
            dayKey,
            status: 'in_progress',
            updatedAt: nowIso,
            exercises: completedExercises,
          },
    },
  };

  const client = getSupabaseClient();
  if (!client || !memberId) {
    return {
      ok: false,
      routine: fallbackNextRoutine,
      lastWorkoutCompletedAt: markLastWorkoutCompleted ? nowIso : undefined,
    };
  }

  try {
    const effectiveGymId = resolveCloudGymFilterId(gymId);
    const liveRoutine = await readLiveMemberRoutineFromCloud(client, memberId, effectiveGymId);
    const existingDay = liveRoutine.completedDays?.[dateISO] || existingDayLocal;
    const isAlreadyCompleted = existingDay?.status === 'completed';
    const nextRoutine = mergeMemberRoutineObjects(liveRoutine, baseRoutine, {
      ...(markLastWorkoutCompleted ? { lastWorkoutCompletedAt: nowIso } : {}),
      activeSessionDate: isAlreadyCompleted ? null : dateISO,
      completedDays: {
        [dateISO]: isAlreadyCompleted
          ? existingDay
          : {
              dayKey,
              status: 'in_progress',
              updatedAt: nowIso,
              exercises: completedExercises,
            },
      },
    });
    const updatePayload: Record<string, any> = {
      routine: nextRoutine,
      updated_at: nowIso,
    };
    if (markLastWorkoutCompleted) {
      updatePayload.last_workout_completed_at = nowIso;
    }

    let { error } = await client
      .from('members')
      .update(updatePayload)
      .eq('id', memberId)
      .eq('gym_id', effectiveGymId);

    if (
      error &&
      markLastWorkoutCompleted &&
      (error.code === 'PGRST204' ||
        error.code === '42703' ||
        /last_workout_completed_at/i.test(error.message || ''))
    ) {
      const retry = await client
        .from('members')
        .update({ routine: nextRoutine, updated_at: nowIso })
        .eq('id', memberId)
        .eq('gym_id', effectiveGymId);
      error = retry.error;
    }

    return {
      ok: !error,
      routine: nextRoutine,
      lastWorkoutCompletedAt: markLastWorkoutCompleted ? nowIso : undefined,
    };
  } catch {
    return {
      ok: false,
      routine: fallbackNextRoutine,
      lastWorkoutCompletedAt: markLastWorkoutCompleted ? nowIso : undefined,
    };
  }
}

/**
 * Cierra automáticamente una rutina abierta de días anteriores como 'incomplete' ("Incompleta")
 * sin modificar `streak` ni `last_workout_completed_at`.
 */
export async function autoCloseStaleMemberRoutineInCloud({
  memberId,
  gymId = 'default',
  routine,
}: {
  memberId: string;
  gymId?: string;
  routine: Record<string, any>;
}): Promise<{ ok: boolean }> {
  const client = getSupabaseClient();
  if (!client || !memberId || !routine) return { ok: false };
  try {
    const effectiveGymId = resolveCloudGymFilterId(gymId);
    const { error } = await client
      .from('members')
      .update({
        routine,
        updated_at: new Date().toISOString(),
      })
      .eq('id', memberId)
      .eq('gym_id', effectiveGymId);
    return { ok: !error };
  } catch {
    return { ok: false };
  }
}

/**
 * Registra asistencia por escaneo del QR del monitor en `public.checkins` evitando duplicados en el día.
 */
export async function registerVerifiedCheckinRpc({
  checkinId,
  gymId = 'default',
  memberId,
  memberName = '',
  method = 'fingerprint',
  createdAt = null,
}: {
  checkinId?: string | null;
  gymId?: string | null;
  memberId: string;
  memberName?: string | null;
  method?: string | null;
  createdAt?: string | null;
}): Promise<{
  ok: boolean;
  data?: Record<string, any> | null;
  streak?: number;
  best_streak?: number;
  already_checked_in_today?: boolean;
  missingRpc?: boolean;
  errorCode?: string;
  isNetworkError?: boolean;
  message?: string;
}> {
  const client = getSupabaseClient();
  if (!client || !memberId) {
    return {
      ok: false,
      errorCode: 'NO_SUPABASE_CLIENT',
      isNetworkError: !client,
      message: 'Supabase no configurado o memberId faltante.',
    };
  }
  const validUuid = ensureValidUuid(checkinId);
  const canonicalGymId = resolveCanonicalGymId(gymId);
  try {
    const { data, error } = await client.rpc('rpc_register_verified_checkin', {
      p_checkin_id: validUuid,
      p_gym_id: canonicalGymId,
      p_member_id: String(memberId),
      p_member_name: memberName || String(memberId),
      p_method: method || 'fingerprint',
      p_created_at: createdAt || new Date().toISOString(),
    });
    if (error) {
      const code = error.code || 'RPC_CHECKIN_ERROR';
      const missingRpc =
        code === 'PGRST202' ||
        code === '42883' ||
        /could not find the function|does not exist/i.test(error.message || '');
      return {
        ok: false,
        missingRpc,
        errorCode: code,
        isNetworkError: isNetworkFailureError(code, error.message),
        message: error.message,
      };
    }
    const row = Array.isArray(data) ? data[0] : data;
    return {
      ok: true,
      data: row && typeof row === 'object' ? row : null,
      streak: row && row.streak !== undefined ? Number(row.streak) || 0 : undefined,
      best_streak: row && row.best_streak !== undefined ? Number(row.best_streak) || 0 : undefined,
      already_checked_in_today: Boolean(row?.already_checked_in_today),
      message: 'Check-in verificado por RPC ✓',
    };
  } catch (err: any) {
    const code = err?.code || 'NETWORK_ERROR';
    const msg = err instanceof Error ? err.message : 'Error de red en rpc_register_verified_checkin.';
    return {
      ok: false,
      errorCode: code,
      isNetworkError: isNetworkFailureError(code, msg),
      message: msg,
    };
  }
}

export async function registerMemberQrCheckinInCloud({
  memberId,
  memberName,
  gymId = 'default',
  dateISO,
  memberSnapshot = null,
}: {
  memberId: string;
  memberName: string;
  gymId?: string;
  dateISO?: string;
  memberSnapshot?: Record<string, any> | null;
}): Promise<{
  ok: boolean;
  alreadyCheckedIn?: boolean;
  streak?: number;
  best_streak?: number;
  checkin?: Record<string, any>;
  errorCode?: string;
  isNetworkError?: boolean;
  message: string;
}> {
  const client = getSupabaseClient();
  if (!client || !memberId) {
    return {
      ok: false,
      errorCode: 'NO_SUPABASE_CLIENT',
      message: 'Supabase no configurado para registrar QR.',
    };
  }
  const todayStr = dateISO || getMexicoDateString();
  const nowIso = new Date().toISOString();
  const effectiveGymId = resolveCloudGymFilterId(memberSnapshot?.gym_id || gymId);
  const checkinUuid = ensureValidUuid();

  const rpcRes = await registerVerifiedCheckinRpc({
    checkinId: checkinUuid,
    gymId: effectiveGymId,
    memberId,
    memberName: memberName || 'Socio',
    method: 'QR Monitor Recepción',
    createdAt: nowIso,
  });

  if (rpcRes.ok) {
    void triggerCheckinRoutineBackgroundRpc({
      gymId: effectiveGymId,
      memberId,
    }).catch(() => {});
    return {
      ok: true,
      alreadyCheckedIn: Boolean(rpcRes.already_checked_in_today),
      streak: rpcRes.streak,
      best_streak: rpcRes.best_streak,
      checkin: {
        id: checkinUuid,
        gym_id: effectiveGymId,
        member_id: memberId,
        member_name: memberName || 'Socio',
        method: 'QR Monitor Recepción',
        created_at: nowIso,
      },
      message: rpcRes.already_checked_in_today
        ? 'Ya registraste tu asistencia de hoy.'
        : '✅ Check-in registrado con QR del gimnasio',
    };
  }

  try {
    const existingRes = await client
      .from('checkins')
      .select('id, created_at')
      .eq('gym_id', effectiveGymId)
      .eq('member_id', memberId)
      .gte('created_at', `${todayStr}T00:00:00.000Z`)
      .order('created_at', { ascending: false })
      .limit(10);

    const existingToday =
      !existingRes.error && Array.isArray(existingRes.data)
        ? existingRes.data.find((c: any) => getMexicoDateString(c.created_at) === todayStr)
        : null;

    if (existingToday) {
      return {
        ok: true,
        alreadyCheckedIn: true,
        checkin: existingToday,
        message: 'Ya registraste tu asistencia de hoy.',
      };
    }

    const row = {
      id: ensureValidUuid(),
      gym_id: effectiveGymId,
      member_id: memberId,
      member_name: memberName || 'Socio',
      method: 'QR Monitor Recepción',
      created_at: nowIso,
    };
    const { error } = await client
      .from('checkins')
      .upsert(row, { onConflict: 'id', ignoreDuplicates: true });
    if (error) {
      return {
        ok: false,
        errorCode: error.code || 'QR_CHECKIN_ERROR',
        isNetworkError: isNetworkFailureError(error.code, error.message),
        message: error.message,
      };
    }

    // Disparo en 2do plano (no bloqueante) para pre-generar/actualizar rutina diaria
    void triggerCheckinRoutineBackgroundRpc({
      gymId: effectiveGymId,
      memberId,
    }).catch(() => {});

    if (memberSnapshot?.id) {
      const [annRes, schedRes] = await Promise.all([
        fetchAnnouncementsFromCloud(effectiveGymId, { activeOnly: true }),
        fetchGymSchedulesFromCloud(effectiveGymId),
      ]);
      const nextStreak = computeProtectedStreakOnCheckin({
        member: memberSnapshot,
        announcements: annRes?.announcements || [],
        diasApertura: schedulesToDiasApertura(schedRes?.schedules || []),
      });
      const nextBestStreak = Math.max(Number(memberSnapshot.best_streak || 0), nextStreak);
      await client
        .from('members')
        .update({
          last_checkin: nowIso,
          streak: nextStreak,
          best_streak: nextBestStreak,
          updated_at: nowIso,
        })
        .eq('id', memberId)
        .eq('gym_id', effectiveGymId);
    }

    return {
      ok: true,
      alreadyCheckedIn: false,
      checkin: row,
      message: '✅ Check-in registrado con QR del gimnasio',
    };
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : 'Error de red al registrar QR.';
    return {
      ok: false,
      errorCode: err?.code || 'NETWORK_ERROR',
      isNetworkError: isNetworkFailureError(err?.code, msg),
      message: msg,
    };
  }
}

/**
 * Al ejecutar Corte de Caja / Cierre de Turno, cierra en Supabase las rutinas en curso
 * y limpia sesiones activas de piso para dejar el aforo en 0.
 */
export async function closeShiftResetCloudOccupancyAndRoutines(
  membersList: Record<string, any>[] = [],
  gymId?: string
): Promise<{ ok: boolean; updatedCount: number; errorCode?: string; message?: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, updatedCount: 0, errorCode: 'NO_SUPABASE_CLIENT' };
  const nowIso = new Date().toISOString();
  const todayStr = getMexicoDateTimeParts(nowIso).fecha;
  const scopeGymId = resolveCloudGymFilterId(gymId);

  // Limpiar slots activos obsoletos en el Radar en Vivo al cerrar turno (no bloqueante)
  try {
    void Promise.resolve(
      client.rpc('rpc_close_stale_gym_slots', { p_gym_id: resolveCanonicalGymId(gymId) })
    ).catch(() => {});
  } catch {
    // non-blocking
  }

  const openMembers = (Array.isArray(membersList) ? membersList : []).filter(
    (m) => m?.id && (m.enPiso || m.routine?.activeSessionDate === todayStr)
  );
  if (openMembers.length === 0) {
    return { ok: true, updatedCount: 0, message: 'Aforo y rutinas en 0.' };
  }

  try {
    await Promise.all(
      openMembers.map((m) => {
        const baseRoutine = m.routine && typeof m.routine === 'object' ? { ...m.routine } : {};
        const prevCompleted =
          baseRoutine.completedDays && typeof baseRoutine.completedDays === 'object'
            ? { ...baseRoutine.completedDays }
            : {};
        if (!prevCompleted[todayStr] && m.enPiso) {
          prevCompleted[todayStr] = {
            status: 'closed_at_shift_cut',
            completedAt: nowIso,
          };
        }
        const memberGymId = resolveCloudGymFilterId(m.gym_id || scopeGymId);
        return client
          .from('members')
          .update({
            routine: {
              ...baseRoutine,
              activeSessionDate: null,
              completedDays: prevCompleted,
            },
            updated_at: nowIso,
          })
          .eq('id', m.id)
          .eq('gym_id', memberGymId);
      })
    );
    return {
      ok: true,
      updatedCount: openMembers.length,
      message: 'Aforo en vivo en 0 y rutinas abiertas cerradas en la nube.',
    };
  } catch (err: any) {
    return {
      ok: false,
      updatedCount: 0,
      errorCode: err?.code || 'SHIFT_CLOSE_CLOUD_ERROR',
      message: err instanceof Error ? err.message : 'Error cerrando rutinas en Supabase.',
    };
  }
}

/**
 * Registra una asistencia en `public.checkins` y actualiza último check-in / racha en `public.members`.
 */
export async function upsertCheckinToCloud(
  checkin: Record<string, any>,
  gymStateOrConfig: Record<string, any> = {},
  memberSnapshot?: Record<string, any> | null
): Promise<{
  ok: boolean;
  alreadyCheckedIn?: boolean;
  streak?: number;
  best_streak?: number;
  errorCode?: string;
  isNetworkError?: boolean;
  message: string;
}> {
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, errorCode: 'NO_SUPABASE_CLIENT', message: 'Supabase no configurado.' };
  }
  const nowIso = checkin?.created_at || checkin?.updated_at || new Date().toISOString();
  const effectiveGymId = resolveCloudGymFilterId(
    checkin?.gym_id || memberSnapshot?.gym_id || gymStateOrConfig?.gymConfig?.gym_id || 'default'
  );
  const resolvedMemberId = checkin?.memberId || checkin?.member_id || memberSnapshot?.id || null;
  const resolvedMemberName =
    checkin?.nombre || checkin?.member_name || memberSnapshot?.name || memberSnapshot?.nombre || 'Socio';
  const resolvedMethod = checkin?.metodo || checkin?.method || 'Huella';
  const validUuid = ensureValidUuid(checkin?.id);

  if (resolvedMemberId) {
    const rpcRes = await registerVerifiedCheckinRpc({
      checkinId: validUuid,
      gymId: effectiveGymId,
      memberId: String(resolvedMemberId),
      memberName: resolvedMemberName,
      method: resolvedMethod,
      createdAt: nowIso,
    });
    if (rpcRes.ok) {
      void triggerCheckinRoutineBackgroundRpc({
        gymId: effectiveGymId,
        memberId: String(resolvedMemberId),
      }).catch(() => {});
      lastCloudSyncAt = nowIso;
      lastCloudSyncError = '';
      return {
        ok: true,
        alreadyCheckedIn: Boolean(rpcRes.already_checked_in_today),
        streak: rpcRes.streak,
        best_streak: rpcRes.best_streak,
        message: `Check-in sincronizado en Supabase (${resolvedMemberName}).`,
      };
    }
  }

  const row = {
    id: validUuid,
    member_id: resolvedMemberId,
    member_name: resolvedMemberName,
    gym_id: effectiveGymId,
    method: resolvedMethod,
    created_at: nowIso,
  };

  try {
    const { error } = await client
      .from('checkins')
      .upsert(row, { onConflict: 'id', ignoreDuplicates: true });
    if (error) {
      const code = error.code || 'CHECKIN_UPSERT_ERROR';
      lastCloudSyncError = `[${code}] ${error.message}`;
      return {
        ok: false,
        errorCode: code,
        isNetworkError: isNetworkFailureError(code, error.message),
        message: error.message,
      };
    }

    // Carril 2 asíncrono: pre-generar rutina diaria en segundo plano sin bloquear check-in
    if (row.member_id) {
      void triggerCheckinRoutineBackgroundRpc({
        gymId: effectiveGymId,
        memberId: String(row.member_id),
      }).catch(() => {});
    }

    if (memberSnapshot?.id) {
      const [annRes, schedRes] = await Promise.all([
        fetchAnnouncementsFromCloud(effectiveGymId, { activeOnly: true }),
        fetchGymSchedulesFromCloud(effectiveGymId),
      ]);
      const nextStreak = computeProtectedStreakOnCheckin({
        member: memberSnapshot,
        announcements: annRes?.announcements || [],
        diasApertura: schedulesToDiasApertura(schedRes?.schedules || []),
      });
      const nextBestStreak = Math.max(Number(memberSnapshot.best_streak || 0), nextStreak);
      await client
        .from('members')
        .update({
          last_checkin: nowIso,
          streak: nextStreak,
          best_streak: nextBestStreak,
          updated_at: nowIso,
        })
        .eq('id', memberSnapshot.id);
    }

    lastCloudSyncAt = nowIso;
    lastCloudSyncError = '';
    return { ok: true, message: `Check-in sincronizado en Supabase (${row.member_name}).` };
  } catch (err: any) {
    const code = err?.code || 'NETWORK_ERROR';
    const msg = err instanceof Error ? err.message : 'Error de red al subir asistencia.';
    lastCloudSyncError = `[${code}] ${msg}`;
    return {
      ok: false,
      errorCode: code,
      isNetworkError: isNetworkFailureError(code, msg),
      message: msg,
    };
  }
}

export function hydrateAnnouncementRow(row: Record<string, any>) {
  const rawStatus = String(row?.day_status || 'normal').trim().toLowerCase();
  const dayStatus =
    rawStatus === 'closed' || rawStatus === 'special_hours' ? rawStatus : 'normal';
  const protectStreak =
    typeof row?.protect_streak === 'boolean'
      ? row.protect_streak
      : dayStatus === 'closed';
  const rawImages = Array.isArray(row?.images)
    ? row.images
    : typeof row?.images === 'string' && row.images.trim().startsWith('[')
    ? (() => {
        try {
          const parsed = JSON.parse(row.images);
          return Array.isArray(parsed) ? parsed : [];
        } catch {
          return [];
        }
      })()
    : [];
  const images = rawImages
    .map((u: any) => String(u || '').trim())
    .filter(Boolean);

  return {
    id: String(row?.id || ''),
    title: String(row?.title || '').trim(),
    description: String(row?.description || '').trim(),
    event_date: String(row?.event_date || '').trim(),
    active: row?.active !== false,
    gym_id: row?.gym_id ?? null,
    day_status: dayStatus,
    protect_streak: protectStreak,
    images,
    created_at: row?.created_at ? String(row.created_at) : '',
  };
}

/**
 * Sube una o múltiples fotos de avisos al bucket público `announcements-media` de Supabase Storage.
 */
export async function uploadAnnouncementImagesToStorage(
  files: File[] = [],
  gymId = 'default'
): Promise<{ ok: boolean; urls: string[]; errorMessage?: string }> {
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, urls: [], errorMessage: 'Supabase no configurado.' };
  }
  const safeFiles = Array.from(files || []).filter(Boolean);
  if (safeFiles.length === 0) return { ok: true, urls: [] };
  const effectiveGymId = resolveCloudGymFilterId(gymId || 'default');
  const uploadedUrls: string[] = [];

  try {
    for (const file of safeFiles) {
      const extMatch = String(file.name || '').match(/\.([a-z0-9]+)$/i);
      const ext = extMatch ? extMatch[1].toLowerCase() : 'jpg';
      const storagePath = `${effectiveGymId}/${Date.now()}-${ensureValidUuid().slice(0, 8)}.${ext}`;
      const { error: uploadErr } = await client.storage
        .from('announcements-media')
        .upload(storagePath, file, {
          cacheControl: '3600',
          upsert: false,
          contentType: file.type || `image/${ext}`,
        });
      if (uploadErr) {
        return {
          ok: uploadedUrls.length > 0,
          urls: uploadedUrls,
          errorMessage: `Error subiendo imagen a announcements-media: ${uploadErr.message}`,
        };
      }
      const { data: publicUrlData } = client.storage
        .from('announcements-media')
        .getPublicUrl(storagePath);
      if (publicUrlData?.publicUrl) {
        uploadedUrls.push(publicUrlData.publicUrl);
      }
    }
    return { ok: true, urls: uploadedUrls };
  } catch (err: any) {
      return {
      ok: false,
      urls: uploadedUrls,
      errorMessage: err instanceof Error ? err.message : 'Error subiendo imágenes a Storage.',
    };
  }
}

/**
 * Sube un video (.mp4/.webm) o animación (.gif/.webp) de ejercicio al bucket público `exercise-animations`.
 */
export async function uploadExerciseAnimationToStorage(
  file: File,
  exerciseId = ''
): Promise<{
  ok: boolean;
  publicUrl: string;
  storagePath: string;
  errorMessage?: string;
}> {
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, publicUrl: '', storagePath: '', errorMessage: 'Supabase no configurado.' };
  }
  if (!file) {
    return { ok: false, publicUrl: '', storagePath: '', errorMessage: 'Selecciona un archivo MP4, WebM, GIF o WebP.' };
  }

  const maxBytes = 15 * 1024 * 1024;
  if (Number(file.size || 0) > maxBytes) {
    return {
      ok: false,
      publicUrl: '',
      storagePath: '',
      errorMessage: 'El archivo excede el límite de 15 MB.',
    };
  }

  const extMatch = String(file.name || '').match(/\.([a-z0-9]+)$/i);
  const rawExt = extMatch ? extMatch[1].toLowerCase() : '';
  const mimeLower = String(file.type || '').toLowerCase();
  const mimeToExt: Record<string, string> = {
    'video/mp4': 'mp4',
    'video/webm': 'webm',
    'image/gif': 'gif',
    'image/webp': 'webp',
  };
  const resolvedExt = ['mp4', 'webm', 'gif', 'webp'].includes(rawExt)
    ? rawExt
    : mimeToExt[mimeLower] || '';

  if (!resolvedExt) {
    return {
      ok: false,
      publicUrl: '',
      storagePath: '',
      errorMessage: 'Formato no soportado. Usa MP4, WebM, GIF o WebP.',
    };
  }

  const fallbackMimeMap: Record<string, string> = {
    mp4: 'video/mp4',
    webm: 'video/webm',
    gif: 'image/gif',
    webp: 'image/webp',
  };
  const contentType = mimeLower || fallbackMimeMap[resolvedExt] || 'application/octet-stream';
  const safeExId = String(exerciseId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '');
  const storagePath = `exercises/${safeExId || Date.now()}-${ensureValidUuid().slice(0, 8)}.${resolvedExt}`;

  try {
    const { error: uploadErr } = await client.storage
      .from('exercise-animations')
      .upload(storagePath, file, {
        cacheControl: '31536000',
        upsert: true,
        contentType,
      });

    if (uploadErr) {
      return {
        ok: false,
        publicUrl: '',
        storagePath: '',
        errorMessage: `Error subiendo animación a exercise-animations: ${uploadErr.message}`,
      };
    }

    const { data: pubData } = client.storage.from('exercise-animations').getPublicUrl(storagePath);
    const publicUrl = String(pubData?.publicUrl || '').trim();
    if (!publicUrl) {
      return {
        ok: false,
        publicUrl: '',
        storagePath,
        errorMessage: 'Archivo subido pero no se pudo obtener la URL pública.',
      };
    }

    return { ok: true, publicUrl, storagePath };
  } catch (err: any) {
    return {
      ok: false,
      publicUrl: '',
      storagePath: '',
      errorMessage: err instanceof Error ? err.message : 'Error subiendo animación de ejercicio.',
    };
  }
}

/**
 * Sube la foto de perfil del socio (400x400 .webp) al bucket `member-photos` y actualiza `public.members.photo_url`.
 */
export async function uploadMemberAvatarToStorageAndCloud({
  blobOrFile,
  memberId,
  gymId = 'default',
}: {
  blobOrFile: Blob | File;
  memberId: string;
  gymId?: string;
}): Promise<{ ok: boolean; photoUrl?: string; message?: string }> {
  const client = getSupabaseClient();
  if (!client || !blobOrFile || !memberId) {
    return { ok: false, message: 'Faltan datos o Supabase no configurado.' };
  }
  const effectiveGymId = resolveCloudGymFilterId(gymId || 'default');
  const safeId = String(memberId).replace(/[^a-zA-Z0-9_-]/g, '');
  const blobType = String(blobOrFile?.type || '').toLowerCase();
  const useJpeg = blobType.includes('jpeg') || blobType.includes('jpg') || !blobType.includes('webp');
  const fileExt = useJpeg ? 'jpg' : 'webp';
  const contentType = useJpeg ? 'image/jpeg' : 'image/webp';
  const storagePath = `${effectiveGymId}/${safeId}-${Date.now()}.${fileExt}`;

  try {
    let previousPhotoUrl = '';
    try {
      const prevRes = await client
        .from('members')
        .select('photo_url')
        .eq('id', memberId)
        .eq('gym_id', effectiveGymId)
        .maybeSingle();
      previousPhotoUrl = String(prevRes?.data?.photo_url || '').trim();
    } catch {
      previousPhotoUrl = '';
    }

    const { error: uploadErr } = await client.storage
      .from('member-photos')
      .upload(storagePath, blobOrFile, {
        cacheControl: '3600',
        upsert: true,
        contentType,
      });

    if (uploadErr) {
      return { ok: false, message: `Error subiendo avatar a member-photos: ${uploadErr.message}` };
    }

    const { data: urlData } = client.storage.from('member-photos').getPublicUrl(storagePath);
    const rawPublicUrl = String(urlData?.publicUrl || '').trim();
    if (!rawPublicUrl) {
      return { ok: false, message: 'No se obtuvo la URL pública del avatar.' };
    }
    const cacheSep = rawPublicUrl.includes('?') ? '&' : '?';
    const photoUrl = `${rawPublicUrl}${cacheSep}t=${Date.now()}`;

    const { data: updatedRows, error: updateErr } = await client
      .from('members')
      .update({ photo_url: photoUrl, updated_at: new Date().toISOString() })
      .eq('id', memberId)
      .eq('gym_id', effectiveGymId)
      .select('id, photo_url');

    if (updateErr) {
      void client.storage.from('member-photos').remove([storagePath]).catch(() => {});
      return {
        ok: false,
        message: `Error guardando tu foto en la nube: ${updateErr.message}`,
      };
    }

    if (!Array.isArray(updatedRows) || updatedRows.length === 0) {
      void client.storage.from('member-photos').remove([storagePath]).catch(() => {});
      return {
        ok: false,
        message:
          'No se pudo actualizar tu foto en tu perfil (permiso de sesión o RLS). Cierra sesión e inicia de nuevo.',
      };
    }

    if (previousPhotoUrl && previousPhotoUrl !== photoUrl) {
      try {
        const marker = '/storage/v1/object/public/member-photos/';
        const markerIdx = previousPhotoUrl.indexOf(marker);
        if (markerIdx !== -1) {
          const rawOldPath = previousPhotoUrl.slice(markerIdx + marker.length).split('?')[0];
          const oldPath = decodeURIComponent(rawOldPath).trim();
          if (oldPath && oldPath !== storagePath) {
            void client.storage.from('member-photos').remove([oldPath]).catch(() => {});
          }
        }
      } catch {
        // Limpieza no bloqueante
      }
    }

    return { ok: true, photoUrl, message: 'Foto de perfil actualizada en la nube ✓' };
  } catch (err: any) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Error subiendo foto de perfil.',
    };
  }
}

async function compressMascotAvatarToMax512(file: File): Promise<{
  blob: Blob;
  ext: 'webp' | 'png';
  contentType: 'image/webp' | 'image/png';
}> {
  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    throw new Error('La compresión de imagen requiere un entorno de navegador.');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('No se pudo decodificar la imagen seleccionada.'));
      el.src = objectUrl;
    });
    const natW = Math.max(1, Number(img.naturalWidth || img.width) || 512);
    const natH = Math.max(1, Number(img.naturalHeight || img.height) || 512);
    const scale = Math.min(1, 512 / Math.max(natW, natH));
    const targetW = Math.max(1, Math.round(natW * scale));
    const targetH = Math.max(1, Math.round(natH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('No se pudo inicializar el lienzo de compresión.');
    }
    ctx.clearRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const webpBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/webp', 0.85)
    );
    if (webpBlob && webpBlob.type === 'image/webp') {
      return { blob: webpBlob, ext: 'webp', contentType: 'image/webp' };
    }

    const pngBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png')
    );
    if (!pngBlob) {
      throw new Error('No se pudo generar la imagen comprimida.');
    }
    return { blob: pngBlob, ext: 'png', contentType: 'image/png' };
  } finally {
    try {
      URL.revokeObjectURL(objectUrl);
    } catch {
      // ignore revoke error
    }
  }
}

/**
 * Comprime (máx 512x512 WebP/PNG transparente) y sube el avatar de mascota del gym
 * a `member-photos/mascots/${safeGymId}/avatar.${ext}` con `upsert: true`.
 */
export async function uploadGymMascotAvatarToStorage(
  gymId = 'default',
  file: File
): Promise<{ ok: boolean; publicUrl?: string; message?: string }> {
  const client = getSupabaseClient();
  if (!client || !file) {
    return { ok: false, message: 'Selecciona una imagen válida y verifica Supabase.' };
  }
  const mime = String(file.type || '').toLowerCase();
  const fileName = String(file.name || '').toLowerCase();
  const looksLikeImage =
    mime.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg)$/.test(fileName);
  if (!looksLikeImage) {
    return { ok: false, message: 'Archivo no válido. Usa PNG, JPG, WebP o GIF.' };
  }
  const maxRawBytes = 12 * 1024 * 1024;
  if (Number(file.size || 0) > maxRawBytes) {
    return { ok: false, message: 'La imagen supera el límite de 12 MB antes de comprimir.' };
  }

  const effectiveGymId = resolveCloudGymFilterId(gymId || 'default');
  const safeGymId =
    String(effectiveGymId || 'default').replace(/[^a-zA-Z0-9_-]/g, '') || 'default';

  try {
    const { blob, ext, contentType } = await compressMascotAvatarToMax512(file);
    if (blob.size > 3 * 1024 * 1024) {
      return { ok: false, message: 'La imagen comprimida sigue pesando más de 3 MB.' };
    }
    const storagePath = `mascots/${safeGymId}/avatar.${ext}`;
    const altPath = `mascots/${safeGymId}/avatar.${ext === 'webp' ? 'png' : 'webp'}`;

    const { error: uploadErr } = await client.storage
      .from('member-photos')
      .upload(storagePath, blob, {
        cacheControl: '3600',
        upsert: true,
        contentType,
      });

    if (uploadErr) {
      return {
        ok: false,
        message: `Error subiendo avatar de mascota a member-photos: ${uploadErr.message}`,
      };
    }

    // Limpieza no bloqueante si antes había otro formato (.png <-> .webp)
    void client.storage.from('member-photos').remove([altPath]).catch(() => {});

    const { data: urlData } = client.storage.from('member-photos').getPublicUrl(storagePath);
    const rawPublicUrl = String(urlData?.publicUrl || '').trim().split('?')[0];
    if (!rawPublicUrl) {
      return { ok: false, message: 'No se pudo obtener la URL pública del avatar.' };
    }
    const publicUrl = `${rawPublicUrl}?v=${Date.now()}`;
    return {
      ok: true,
      publicUrl,
      message: `Avatar optimizado (${ext.toUpperCase()} ≤512px) y subido ✓`,
    };
  } catch (err: any) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Error optimizando o subiendo avatar.',
    };
  }
}

function applyCornerWhiteFloodFillAlpha(imageData: ImageData): void {
  const { width, height, data } = imageData;
  if (!width || !height || !data) return;
  const total = width * height;
  const visited = new Uint8Array(total);
  const bgMask = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const isBgCandidate = (idx: number) => {
    const off = idx * 4;
    const a = data[off + 3];
    if (a <= 14) return true;
    const r = data[off];
    const g = data[off + 1];
    const b = data[off + 2];
    const minCh = Math.min(r, g, b);
    const maxCh = Math.max(r, g, b);
    // Blanco / gris muy claro y neutro de estudio
    return minCh >= 224 && maxCh - minCh <= 28;
  };

  const tryPush = (idx: number) => {
    if (idx < 0 || idx >= total || visited[idx]) return;
    visited[idx] = 1;
    if (isBgCandidate(idx)) {
      bgMask[idx] = 1;
      queue[tail++] = idx;
    }
  };

  // Sembrar todo el perímetro exterior (desde las 4 esquinas y bordes)
  for (let x = 0; x < width; x += 1) {
    tryPush(x);
    tryPush((height - 1) * width + x);
  }
  for (let y = 1; y < height - 1; y += 1) {
    tryPush(y * width);
    tryPush(y * width + (width - 1));
  }

  while (head < tail) {
    const idx = queue[head++];
    const x = idx % width;
    const y = (idx - x) / width;
    if (x > 0) tryPush(idx - 1);
    if (x + 1 < width) tryPush(idx + 1);
    if (y > 0) tryPush(idx - width);
    if (y + 1 < height) tryPush(idx + width);
  }

  // Hacer transparente el fondo conectado + suavizado anti-aliasing en 1px de borde
  for (let idx = 0; idx < total; idx += 1) {
    const off = idx * 4;
    if (bgMask[idx]) {
      data[off + 3] = 0;
      continue;
    }
    const x = idx % width;
    const y = (idx - x) / width;
    const touchesBg =
      (x > 0 && bgMask[idx - 1]) ||
      (x + 1 < width && bgMask[idx + 1]) ||
      (y > 0 && bgMask[idx - width]) ||
      (y + 1 < height && bgMask[idx + width]);
    if (touchesBg) {
      const r = data[off];
      const g = data[off + 1];
      const b = data[off + 2];
      const lum = (r + g + b) / 3;
      if (lum > 205) {
        const factor = Math.max(0.18, Math.min(1, (248 - lum) / 48));
        data[off + 3] = Math.round(data[off + 3] * factor);
      }
    }
  }
}

export async function processProductImageOnCanvas(
  file: File,
  { maxSize = 600, removeWhiteBg = false }: { maxSize?: number; removeWhiteBg?: boolean } = {}
): Promise<{
  blob: Blob;
  dataUrl: string;
  ext: 'webp' | 'png';
  contentType: 'image/webp' | 'image/png';
}> {
  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    throw new Error('La compresión de imagen requiere un navegador.');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('No se pudo leer la imagen del producto.'));
      el.src = objectUrl;
    });
    const natW = Math.max(1, Number(img.naturalWidth || img.width) || maxSize);
    const natH = Math.max(1, Number(img.naturalHeight || img.height) || maxSize);
    const scale = Math.min(1, maxSize / Math.max(natW, natH));
    const targetW = Math.max(1, Math.round(natW * scale));
    const targetH = Math.max(1, Math.round(natH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No se pudo inicializar el lienzo.');
    ctx.clearRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    if (removeWhiteBg) {
      const imgData = ctx.getImageData(0, 0, targetW, targetH);
      applyCornerWhiteFloodFillAlpha(imgData);
      ctx.putImageData(imgData, 0, 0);
    }

    let finalBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/webp', 0.86)
    );
    let ext: 'webp' | 'png' = 'webp';
    let contentType: 'image/webp' | 'image/png' = 'image/webp';
    if (!finalBlob || finalBlob.type !== 'image/webp') {
      finalBlob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/png')
      );
      ext = 'png';
      contentType = 'image/png';
    }
    if (!finalBlob) {
      throw new Error('No se pudo generar la imagen procesada.');
    }
    const dataUrl = canvas.toDataURL(contentType, 0.86);
    return { blob: finalBlob, dataUrl, ext, contentType };
  } finally {
    try {
      URL.revokeObjectURL(objectUrl);
    } catch {
      // ignore revoke error
    }
  }
}

/**
 * Optimiza (máx 600x600 WebP/PNG con alfa + recorte opcional de fondo blanco desde las 4 esquinas)
 * y sube la foto del producto a Storage `member-photos/products/${safeGymId}/${safeProdId}.${ext}`.
 */
export async function uploadProductImageToStorage(
  gymId = 'default',
  productId = '',
  file: File,
  { removeWhiteBg = false }: { removeWhiteBg?: boolean } = {}
): Promise<{ ok: boolean; publicUrl?: string; fallbackDataUrl?: string; message?: string }> {
  if (!file) return { ok: false, message: 'Selecciona una imagen válida.' };
  const mime = String(file.type || '').toLowerCase();
  const fileName = String(file.name || '').toLowerCase();
  if (!mime.startsWith('image/') && !/\.(png|jpe?g|webp|gif)$/.test(fileName)) {
    return { ok: false, message: 'Archivo inválido. Usa PNG, JPG o WebP.' };
  }
  if (Number(file.size || 0) > 12 * 1024 * 1024) {
    return { ok: false, message: 'La imagen supera el límite de 12 MB.' };
  }

  let processed: Awaited<ReturnType<typeof processProductImageOnCanvas>>;
  try {
    processed = await processProductImageOnCanvas(file, { maxSize: 600, removeWhiteBg });
  } catch (err: any) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Error procesando la imagen del producto.',
    };
  }

  const client = getSupabaseClient();
  if (!client) {
    return {
      ok: true,
      publicUrl: processed.dataUrl,
      fallbackDataUrl: processed.dataUrl,
      message: 'Imagen optimizada localmente ✓',
    };
  }

  const effectiveGymId = resolveCloudGymFilterId(gymId || 'default');
  const safeGymId =
    String(effectiveGymId || 'default').replace(/[^a-zA-Z0-9_-]/g, '') || 'default';
  const safeProdId =
    String(productId || ensureValidUuid()).replace(/[^a-zA-Z0-9_-]/g, '') || ensureValidUuid();
  const storagePath = `products/${safeGymId}/${safeProdId}.${processed.ext}`;
  const altPath = `products/${safeGymId}/${safeProdId}.${
    processed.ext === 'webp' ? 'png' : 'webp'
  }`;

  try {
    const { error: uploadErr } = await client.storage
      .from('member-photos')
      .upload(storagePath, processed.blob, {
        cacheControl: '3600',
        upsert: true,
        contentType: processed.contentType,
      });

    if (uploadErr) {
      return {
        ok: false,
        fallbackDataUrl: processed.dataUrl,
        message: `Error subiendo imagen a Storage: ${uploadErr.message}`,
      };
    }

    void client.storage.from('member-photos').remove([altPath]).catch(() => {});

    const { data: urlData } = client.storage.from('member-photos').getPublicUrl(storagePath);
    const rawPublicUrl = String(urlData?.publicUrl || '').trim().split('?')[0];
    if (!rawPublicUrl) {
      return {
        ok: false,
        fallbackDataUrl: processed.dataUrl,
        message: 'No se obtuvo la URL pública de la imagen.',
      };
    }
    const publicUrl = `${rawPublicUrl}?v=${Date.now()}`;
    return {
      ok: true,
      publicUrl,
      message: removeWhiteBg
        ? `Imagen optimizada (${processed.ext.toUpperCase()} ≤600px, sin fondo blanco) ✓`
        : `Imagen optimizada (${processed.ext.toUpperCase()} ≤600px) ✓`,
    };
  } catch (err: any) {
    return {
      ok: false,
      fallbackDataUrl: processed.dataUrl,
      message: err instanceof Error ? err.message : 'Error subiendo imagen del producto.',
    };
  }
}

/**
 * Sube la tarjeta visual post-rutina al bucket `workout-photos` y registra la sesión en `public.workout_sessions`.
 */
function getLocalDayBoundsIso() {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date();
  endOfDay.setHours(23, 59, 59, 999);
  return {
    startIso: startOfDay.toISOString(),
    endIso: endOfDay.toISOString(),
  };
}

/**
 * Registra el cierre de la rutina diaria en `public.workout_sessions` SIN exigir foto (`photo_url: null`).
 * Verifica el rango del día local para no duplicar si el socio ya finalizó hoy.
 */
export async function finalizeWorkoutSessionInCloud({
  memberId,
  memberName,
  gymId = 'default',
  dayLabel = 'Entrenamiento de hoy',
  exercisesCompleted = 0,
  streakAfter = 0,
  completedAt,
}: {
  memberId: string;
  memberName: string;
  gymId?: string;
  dayLabel?: string;
  exercisesCompleted?: number;
  streakAfter?: number;
  completedAt?: string;
}): Promise<{ ok: boolean; alreadyExists?: boolean; session?: Record<string, any>; message?: string }> {
  const client = getSupabaseClient();
  if (!client || !memberId) {
    return { ok: false, message: 'Supabase no configurado.' };
  }
  const effectiveGymId = resolveCloudGymFilterId(gymId || 'default');
  const nowIso = completedAt || new Date().toISOString();
  const { startIso, endIso } = getLocalDayBoundsIso();

  try {
    const { data: existingRows } = await client
      .from('workout_sessions')
      .select('*')
      .eq('member_id', String(memberId))
      .gte('completed_at', startIso)
      .lte('completed_at', endIso)
      .order('completed_at', { ascending: false })
      .limit(1);

    if (Array.isArray(existingRows) && existingRows.length > 0) {
      return {
        ok: true,
        alreadyExists: true,
        session: existingRows[0],
        message: 'Rutina de hoy ya registrada ✓',
      };
    }

    const sessionRow = {
      id: ensureValidUuid(),
      gym_id: effectiveGymId,
      member_id: String(memberId),
      member_name: String(memberName || 'Socio').trim(),
      day_label: String(dayLabel || 'Entrenamiento de hoy').trim(),
      exercises_completed: Math.max(0, Math.round(Number(exercisesCompleted) || 0)),
      photo_url: null,
      streak_after: Math.max(0, Math.round(Number(streakAfter) || 0)),
      completed_at: nowIso,
    };

    const { data, error } = await client
      .from('workout_sessions')
      .insert(sessionRow)
      .select()
      .single();

    if (error) {
      return {
        ok: false,
        message: `Error guardando cierre en workout_sessions: ${error.message}`,
      };
    }

    return {
      ok: true,
      alreadyExists: false,
      session: data || sessionRow,
      message: 'Rutina de hoy finalizada ✓',
    };
  } catch (err: any) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Error guardando workout_sessions.',
    };
  }
}

export async function saveWorkoutSessionWithPhotoToCloud({
  blobOrFile,
  memberId,
  memberName,
  gymId = 'default',
  dayLabel = 'Entrenamiento de hoy',
  exercisesCompleted = 0,
  streakAfter = 0,
  completedAt,
}: {
  blobOrFile?: Blob | File | null;
  memberId: string;
  memberName: string;
  gymId?: string;
  dayLabel?: string;
  exercisesCompleted?: number;
  streakAfter?: number;
  completedAt?: string;
}): Promise<{ ok: boolean; photoUrl?: string; session?: Record<string, any>; message?: string }> {
  const client = getSupabaseClient();
  if (!client || !memberId) {
    return { ok: false, message: 'Supabase no configurado.' };
  }
  const effectiveGymId = resolveCloudGymFilterId(gymId || 'default');
  const nowIso = completedAt || new Date().toISOString();
  let photoUrl = '';

  try {
    if (blobOrFile) {
      const safeId = String(memberId).replace(/[^a-zA-Z0-9_-]/g, '');
      const cleanGym = String(effectiveGymId || 'default').replace(/[^a-zA-Z0-9_-]/g, '') || 'default';
      const storagePath = `${cleanGym}/${safeId}-${Date.now()}.jpg`;
      const { error: uploadErr } = await client.storage
        .from('workout-photos')
        .upload(storagePath, blobOrFile, {
          cacheControl: '3600',
          upsert: true,
          contentType: blobOrFile.type || 'image/jpeg',
        });
      if (uploadErr) {
        return {
          ok: false,
          message: `No se pudo subir la foto a Storage: ${uploadErr.message}`,
        };
      }
      const { data: pubData } = client.storage.from('workout-photos').getPublicUrl(storagePath);
      photoUrl = String(pubData?.publicUrl || '').trim();
    }

    // Si el socio ya finalizó su rutina hoy sin foto, actualizar esa misma fila en lugar de duplicar
    const { startIso, endIso } = getLocalDayBoundsIso();
    const { data: existingToday } = await client
      .from('workout_sessions')
      .select('*')
      .eq('member_id', String(memberId))
      .gte('completed_at', startIso)
      .lte('completed_at', endIso)
      .order('completed_at', { ascending: false })
      .limit(1);

    if (Array.isArray(existingToday) && existingToday.length > 0 && existingToday[0]?.id) {
      const targetRow = existingToday[0];
      const { data: updatedData, error: updateErr } = await client
        .from('workout_sessions')
        .update({
          photo_url: photoUrl || targetRow.photo_url || null,
          exercises_completed: Math.max(
            Number(targetRow.exercises_completed) || 0,
            Math.round(Number(exercisesCompleted) || 0)
          ),
          streak_after: Math.max(0, Math.round(Number(streakAfter) || 0)),
        })
        .eq('id', targetRow.id)
        .select()
        .single();

      if (updateErr) {
        return {
          ok: false,
          photoUrl,
          message: `Error actualizando foto en workout_sessions: ${updateErr.message}`,
        };
      }

      return {
        ok: true,
        photoUrl,
        session: updatedData || { ...targetRow, photo_url: photoUrl },
        message: 'Foto del entrenamiento publicada en el Muro ✓',
      };
    }

    const sessionRow = {
      id: ensureValidUuid(),
      gym_id: effectiveGymId,
      member_id: String(memberId),
      member_name: String(memberName || 'Socio').trim(),
      day_label: String(dayLabel || 'Entrenamiento de hoy').trim(),
      exercises_completed: Math.max(0, Math.round(Number(exercisesCompleted) || 0)),
      photo_url: photoUrl || null,
      streak_after: Math.max(0, Math.round(Number(streakAfter) || 0)),
      completed_at: nowIso,
    };

    const { data, error } = await client
      .from('workout_sessions')
      .insert(sessionRow)
      .select()
      .single();

    if (error) {
      return {
        ok: false,
        photoUrl,
        message: `Error guardando sesión en workout_sessions: ${error.message}`,
      };
    }

    return {
      ok: true,
      photoUrl,
      session: data || sessionRow,
      message: 'Entrenamiento y foto guardados en la nube ✓',
    };
  } catch (err: any) {
    return {
      ok: false,
      photoUrl,
      message: err instanceof Error ? err.message : 'Error guardando workout_sessions.',
    };
  }
}

/**
 * Descarga las sesiones post-entreno del día en hora local (`public.workout_sessions`) filtradas por `gym_id`
 * que tienen foto publicada (`photo_url` no nulo y no vacío), junto con sus reacciones 🔥.
 */
export async function fetchWorkoutSessionsWallFromCloud(gymId = 'default'): Promise<{
  ok: boolean;
  sessions: Record<string, any>[];
}> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, sessions: [] };
  const effectiveGymId = resolveCloudGymFilterId(gymId);
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  try {
    const [sessionsRes, firesRes] = await Promise.all([
      client
        .from('workout_sessions')
        .select('*')
        .eq('gym_id', effectiveGymId)
        .not('photo_url', 'is', null)
        .neq('photo_url', '')
        .gte('completed_at', startOfDay.toISOString())
        .order('completed_at', { ascending: false })
        .limit(30),
      client
        .from('gym_feedback')
        .select('id, machine_name, sender_name, message, created_at')
        .eq('gym_id', effectiveGymId)
        .eq('category', 'workout_fire')
        .limit(1000),
    ]);

    if (sessionsRes.error || !Array.isArray(sessionsRes.data)) {
      return { ok: false, sessions: [] };
    }

    const fireBySession = new Map<string, Set<string>>();
    if (!firesRes.error && Array.isArray(firesRes.data)) {
      for (const f of firesRes.data) {
        const sid = String(f?.machine_name || '').trim();
        const actor = String(f?.message || f?.sender_name || f?.id || '').trim();
        if (!sid || !actor) continue;
        const set = fireBySession.get(sid) || new Set<string>();
        set.add(actor);
        fireBySession.set(sid, set);
      }
    }

    const sessions = sessionsRes.data.map((row: any) => {
      const actors = fireBySession.get(String(row.id)) || new Set<string>();
      return {
        ...row,
        fireCount: actors.size,
        fireActors: Array.from(actors),
      };
    });

    return { ok: true, sessions };
  } catch {
    return { ok: false, sessions: [] };
  }
}

/**
 * Descarga las sesiones completadas recientes de un socio en `public.workout_sessions`
 * para calcular progresión secuencial (Día 1 -> Día 2...) y alertas de 6/7 días seguidos.
 */
export async function fetchMemberRecentWorkoutSessionsFromCloud(
  memberId: string,
  daysBack = 14
): Promise<{
  ok: boolean;
  sessions: Record<string, any>[];
}> {
  const client = getSupabaseClient();
  const cleanId = String(memberId || '').trim();
  if (!client || !cleanId) return { ok: false, sessions: [] };
  const safeDays = Math.max(1, Math.min(30, Number(daysBack) || 14));
  const cutoff = new Date(Date.now() - (safeDays + 1) * 86400000);
  try {
    const { data, error } = await client
      .from('workout_sessions')
      .select('id, day_label, exercises_completed, completed_at')
      .eq('member_id', cleanId)
      .gte('completed_at', cutoff.toISOString())
      .order('completed_at', { ascending: false })
      .limit(60);
    if (error || !Array.isArray(data)) {
      return { ok: false, sessions: [] };
    }
    return { ok: true, sessions: data };
  } catch {
    return { ok: false, sessions: [] };
  }
}

/**
 * Alterna la reacción 🔥 de un socio en una publicación del muro post-entreno.
 */
export async function toggleWorkoutSessionFireInCloud({
  sessionId,
  gymId = 'default',
  memberId,
  memberName = 'Socio',
  remove = false,
}: {
  sessionId: string;
  gymId?: string;
  memberId: string;
  memberName?: string;
  remove?: boolean;
}): Promise<{ ok: boolean; reacted: boolean; message?: string }> {
  const client = getSupabaseClient();
  if (!client || !sessionId || !memberId) {
    return { ok: false, reacted: false, message: 'Datos incompletos.' };
  }
  const effectiveGymId = resolveCloudGymFilterId(gymId);
  try {
    if (remove) {
      const { error: delErr } = await client
        .from('gym_feedback')
        .delete()
        .eq('gym_id', effectiveGymId)
        .eq('category', 'workout_fire')
        .eq('machine_name', String(sessionId))
        .eq('message', String(memberId));
      if (delErr) {
        return { ok: false, reacted: true, message: delErr.message };
      }
      return { ok: true, reacted: false };
    }

    const { data: existing } = await client
      .from('gym_feedback')
      .select('id')
      .eq('gym_id', effectiveGymId)
      .eq('category', 'workout_fire')
      .eq('machine_name', String(sessionId))
      .eq('message', String(memberId))
      .limit(1);

    if (Array.isArray(existing) && existing.length > 0) {
      return { ok: true, reacted: true };
    }

    const { error } = await client.from('gym_feedback').insert({
      id: ensureValidUuid(),
      gym_id: effectiveGymId,
      sender_role: 'socio',
      sender_name: String(memberName || 'Socio').trim(),
      is_anonymous: false,
      category: 'workout_fire',
      machine_name: String(sessionId),
      message: String(memberId),
      status: 'atendido',
      created_at: new Date().toISOString(),
    });
    if (error) return { ok: false, reacted: false, message: error.message };
    return { ok: true, reacted: true };
  } catch (err: any) {
    return {
      ok: false,
      reacted: false,
      message: err instanceof Error ? err.message : 'Error registrando reacción 🔥.',
    };
  }
}

/**
 * Consulta avisos reales en `public.announcements` (esquema exacto: id, title, description, event_date, active, gym_id, day_status, images).
 */
export async function fetchAnnouncementsFromCloud(
  gymId = 'default',
  options: { activeOnly?: boolean } = {}
): Promise<{
  ok: boolean;
  announcements: Record<string, any>[];
  errorMessage?: string;
}> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, announcements: [], errorMessage: 'Supabase no configurado.' };
  const effectiveGymId = resolveCloudGymFilterId(gymId);
  const gymOrFilter = effectiveGymId
    ? effectiveGymId === 'default' && DEFAULT_GYM_ID && DEFAULT_GYM_ID !== 'default'
      ? `gym_id.eq.default,gym_id.eq.${DEFAULT_GYM_ID}`
      : `gym_id.eq.${effectiveGymId}`
    : '';
  try {
    let query = client
      .from('announcements')
      .select('id, title, description, event_date, active, gym_id, day_status, protect_streak, images, created_at');

    if (gymOrFilter) {
      query = query.or(gymOrFilter);
    }
    if (options.activeOnly) {
      query = query.eq('active', true);
    }

    let { data, error } = await query
      .order('created_at', { ascending: false, nullsFirst: false })
      .order('event_date', { ascending: false, nullsFirst: false })
      .limit(100);
    if (error && (error.code === 'PGRST204' || error.code === '42703')) {
      let fallbackQuery = client
        .from('announcements')
        .select('id, title, description, event_date, active, gym_id, day_status, images, created_at');
      if (gymOrFilter) {
        fallbackQuery = fallbackQuery.or(gymOrFilter);
      }
      if (options.activeOnly) {
        fallbackQuery = fallbackQuery.eq('active', true);
      }
      let retry = await fallbackQuery
        .order('created_at', { ascending: false, nullsFirst: false })
        .order('event_date', { ascending: false, nullsFirst: false })
        .limit(100);
      if (retry.error && (retry.error.code === 'PGRST204' || retry.error.code === '42703')) {
        let minQuery = client
          .from('announcements')
          .select('id, title, description, event_date, active, gym_id, day_status, images');
        if (gymOrFilter) {
          minQuery = minQuery.or(gymOrFilter);
        }
        if (options.activeOnly) {
          minQuery = minQuery.eq('active', true);
        }
        retry = await minQuery
          .order('event_date', { ascending: false, nullsFirst: false })
          .limit(100);
      }
      data = retry.data;
      error = retry.error;
    }

    if (error || !Array.isArray(data)) {
      return { ok: false, announcements: [], errorMessage: error?.message || 'Error consultando avisos.' };
    }
    const hydrated = data
      .filter((row: any) => !options.activeOnly || row?.active !== false)
      .map(hydrateAnnouncementRow)
      .sort((a, b) => {
        const cCmp = String(b.created_at || '').localeCompare(String(a.created_at || ''));
        if (cCmp !== 0) return cCmp;
        return String(b.event_date || '').localeCompare(String(a.event_date || ''));
      });
    return { ok: true, announcements: hydrated };
  } catch (err: any) {
    return {
      ok: false,
      announcements: [],
      errorMessage: err instanceof Error ? err.message : 'Error de red consultando avisos.',
    };
  }
}

/**
 * Registra o sincroniza un aviso en `public.announcements` usando únicamente las columnas reales del esquema.
 */
export async function upsertAnnouncementToCloud(
  announcement: Record<string, any>
): Promise<{ ok: boolean; announcement?: Record<string, any>; errorCode?: string; isNetworkError?: boolean; message: string }> {
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, errorCode: 'NO_SUPABASE_CLIENT', message: 'Supabase no configurado.' };
  }
  const rawStatus = String(announcement?.day_status || 'normal').trim().toLowerCase();
  const dayStatus =
    rawStatus === 'closed' || rawStatus === 'special_hours' ? rawStatus : 'normal';
  const protectStreak =
    typeof announcement?.protect_streak === 'boolean'
      ? announcement.protect_streak
      : dayStatus === 'closed';
  const rawEventDate = String(announcement?.event_date || getMexicoDateString()).trim();
  const images = Array.isArray(announcement?.images)
    ? announcement.images.map((u: any) => String(u || '').trim()).filter(Boolean)
    : [];
  const baseRow = {
    id: ensureValidUuid(announcement?.id),
    title: String(announcement?.title || 'Aviso del gimnasio').trim(),
    description: String(announcement?.description || '').trim(),
    event_date: /^\d{4}-\d{2}-\d{2}$/.test(rawEventDate) ? rawEventDate : getMexicoDateString(),
    active: announcement?.active !== false,
    gym_id:
      announcement?.gym_id === null
        ? null
        : resolveCloudGymFilterId(announcement?.gym_id || 'default'),
    day_status: dayStatus,
    images,
  };
  const rowWithProtect = {
    ...baseRow,
    protect_streak: protectStreak,
  };

  try {
    let { data, error } = await client
      .from('announcements')
      .upsert(rowWithProtect, { onConflict: 'id' })
      .select('id, title, description, event_date, active, gym_id, day_status, protect_streak, images, created_at')
      .single();
    if (error && (error.code === 'PGRST204' || error.code === '42703')) {
      const retry = await client
        .from('announcements')
        .upsert(baseRow, { onConflict: 'id' })
        .select('id, title, description, event_date, active, gym_id, day_status, images')
        .single();
      data = retry.data;
      error = retry.error;
    }
    if (error) {
      const code = error.code || 'ANNOUNCEMENT_ERROR';
      lastCloudSyncError = `[${code}] ${error.message}`;
      return {
        ok: false,
        errorCode: code,
        isNetworkError: isNetworkFailureError(code, error.message),
        message: error.message,
      };
    }
    return {
      ok: true,
      announcement: hydrateAnnouncementRow({ ...(data || baseRow), protect_streak: data?.protect_streak ?? protectStreak }),
      message: 'Aviso guardado en Supabase.',
    };
  } catch (err: any) {
    const code = err?.code || 'NETWORK_ERROR';
    const msg = err instanceof Error ? err.message : 'Error de red al guardar aviso.';
    return {
      ok: false,
      errorCode: code,
      isNetworkError: isNetworkFailureError(code, msg),
      message: msg,
    };
  }
}

export async function deleteAnnouncementInCloud(
  announcementId: string,
  gymId?: string
): Promise<{ ok: boolean; message: string }> {
  const client = getSupabaseClient();
  const cleanId = String(announcementId || '').trim();
  if (!client || !cleanId) {
    return { ok: false, message: 'Supabase no configurado.' };
  }
  if (!isValidUuid(cleanId)) {
    return { ok: true, message: 'Aviso local eliminado.' };
  }
  try {
    let query = client.from('announcements').delete().eq('id', cleanId);
    if (gymId) {
      query = query.eq('gym_id', resolveCloudGymFilterId(gymId));
    }
    const { error } = await query;
    if (error) {
      return { ok: false, message: error.message };
    }
    return { ok: true, message: 'Aviso eliminado.' };
  } catch (err: any) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Error eliminando aviso.',
    };
  }
}

/**
 * Guarda `fingerprint_template` (o `fingerprint_template_alt` si el socio ya tenía un dedo)
 * en `public.members` e inserta el registro en `public.member_fingerprints`.
 */
export async function saveMemberFingerprintToCloud({
  memberId,
  gymId = 'default',
  fingerprintTemplate = '',
  fingerprintId = '',
  existingMember = null,
  slot = 'auto',
  fingerLabel = '',
}: {
  memberId: string;
  gymId?: string;
  fingerprintTemplate?: string;
  fingerprintId?: string;
  existingMember?: Record<string, any> | null;
  slot?: 'auto' | 'primary' | 'alt';
  fingerLabel?: string;
}): Promise<{
  ok: boolean;
  slotUsed?: 'primary' | 'alt';
  memberFingerprintRecord?: Record<string, any> | null;
  errorCode?: string;
  isNetworkError?: boolean;
  message: string;
}> {
  const client = getSupabaseClient();
  if (!client || !memberId) {
    return { ok: false, errorCode: 'NO_SUPABASE_CLIENT', message: 'Supabase no configurado.' };
  }
  const effectiveGymId = resolveCloudGymFilterId(gymId || existingMember?.gym_id || 'default');
  const nowIso = new Date().toISOString();
  const cleanTpl = String(fingerprintTemplate || '').trim();
  const cleanId = String(
    fingerprintId && String(fingerprintId).trim().toUpperCase() !== 'ACTIVA'
      ? fingerprintId
      : memberId
  ).trim();

  const existingPrimary = String(
    existingMember?.fingerprint_template || existingMember?.huellaTemplate || ''
  ).trim();
  const useAltSlot =
    slot === 'alt' ||
    (slot !== 'primary' && Boolean(existingPrimary) && existingPrimary !== cleanTpl);
  const resolvedLabel =
    String(fingerLabel || '').trim() || (useAltSlot ? 'Alternativa' : 'Principal');

  try {
    const memberPatch: Record<string, any> = useAltSlot
      ? {
          fingerprint_template_alt: cleanTpl,
          updated_at: nowIso,
        }
      : {
          fingerprint_template: cleanTpl,
          fingerprint_id: cleanId || memberId,
          updated_at: nowIso,
        };

    let { data, error } = await client
      .from('members')
      .update(memberPatch)
      .eq('id', memberId)
      .eq('gym_id', effectiveGymId)
      .select()
      .single();

    if (
      error &&
      (error.code === 'PGRST204' ||
        /fingerprint_id|fingerprint_template_alt/i.test(error.message || ''))
    ) {
      const retry = await client
        .from('members')
        .update({
          fingerprint_template: cleanTpl,
          updated_at: nowIso,
        })
        .eq('id', memberId)
        .eq('gym_id', effectiveGymId)
        .select()
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error || !data) {
      return {
        ok: false,
        errorCode: error?.code || 'MEMBER_NOT_UPDATED',
        isNetworkError: isNetworkFailureError(error?.code, error?.message || ''),
        message:
          error?.message || `No se pudo actualizar la huella del socio (${memberId}) en Supabase.`,
      };
    }

    // Insertar registro en `public.member_fingerprints` (`member_id` TEXT) para comparación 1:N multi-dedo
    let insertedFpRow: Record<string, any> | null = null;
    if (cleanTpl) {
      const fpRow = {
        id: `fp-${String(memberId)}-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
        gym_id: effectiveGymId,
        member_id: String(memberId),
        fingerprint_id: cleanId || String(memberId),
        fingerprint_template: cleanTpl,
        finger_label: resolvedLabel,
        created_at: nowIso,
        updated_at: nowIso,
      };
      const fpInsertRes = await client
        .from('member_fingerprints')
        .insert(fpRow)
        .select()
        .single();
      if (!fpInsertRes.error && fpInsertRes.data) {
        insertedFpRow = fpInsertRes.data;
      } else if (
        fpInsertRes.error &&
        fpInsertRes.error.code !== '42P01' &&
        fpInsertRes.error.code !== 'PGRST205'
      ) {
        // Fallback sin updated_at / created_at si el esquema remoto tiene columnas reducidas
        const retryFp = await client
          .from('member_fingerprints')
          .insert({
            id: fpRow.id,
            gym_id: effectiveGymId,
            member_id: String(memberId),
            fingerprint_id: cleanId || String(memberId),
            fingerprint_template: cleanTpl,
          })
          .select()
          .single();
        if (!retryFp.error && retryFp.data) {
          insertedFpRow = retryFp.data;
        }
      }
    }

    lastCloudSyncAt = nowIso;
    lastCloudSyncError = '';
    return {
      ok: true,
      slotUsed: useAltSlot ? 'alt' : 'primary',
      memberFingerprintRecord: insertedFpRow,
      message: useAltSlot
        ? '2da huella guardada en fingerprint_template_alt y member_fingerprints.'
        : 'Huella vinculada y guardada en Supabase (members + member_fingerprints).',
    };
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : 'Error guardando huella en Supabase.';
    return {
      ok: false,
      errorCode: err?.code || 'NETWORK_ERROR',
      isNetworkError: isNetworkFailureError(err?.code, msg),
      message: msg,
    };
  }
}

/**
 * Registra o actualiza una transacción en `public.gym_transactions`.
 */
export async function upsertGymTransactionToCloud(tx: Record<string, any>): Promise<{
  ok: boolean;
  transaction?: Record<string, any>;
  errorCode?: string;
  isNetworkError?: boolean;
  message?: string;
}> {
  const client = getSupabaseClient();
  const row = {
    id: ensureValidUuid(tx?.id),
    gym_id: resolveCloudGymFilterId(tx?.gym_id || 'default'),
    type: String(tx?.type || tx?.tipo || 'membership').trim(),
    concept: String(tx?.concept || tx?.concepto || 'Ingreso').trim(),
    amount: Math.max(0, Number(tx?.amount ?? tx?.montoMXN ?? 0) || 0),
    payment_method: String(tx?.payment_method || tx?.metodo || tx?.method || 'Efectivo').trim(),
    member_id: tx?.member_id || tx?.memberId ? String(tx.member_id || tx.memberId) : null,
    member_name: String(tx?.member_name || tx?.memberNombre || '').trim() || null,
    collected_by_name: String(tx?.collected_by_name || tx?.collectedByName || tx?.trabajadorNombre || '').trim() || null,
    collected_by_role: String(tx?.collected_by_role || tx?.collectedByRole || tx?.trabajadorRol || '').trim() || null,
    created_at: tx?.created_at || new Date().toISOString(),
  };

  if (!client) {
    return { ok: false, transaction: row, errorCode: 'NO_SUPABASE_CLIENT', message: 'Supabase no configurado.' };
  }

  try {
    const { data, error } = await client
      .from('gym_transactions')
      .upsert(row, { onConflict: 'id' })
      .select()
      .single();
    if (error) {
      return {
        ok: false,
        transaction: row,
        errorCode: error.code || 'GYM_TX_ERROR',
        isNetworkError: isNetworkFailureError(error.code, error.message),
        message: error.message,
      };
    }
    return { ok: true, transaction: data || row, message: 'Transacción registrada en gym_transactions ✓' };
  } catch (err: any) {
    return {
      ok: false,
      transaction: row,
      isNetworkError: true,
      message: err instanceof Error ? err.message : 'Error registrando transacción.',
    };
  }
}

export async function fetchGymTransactionsFromCloud(
  gymId?: string,
  options?: { allowAllGyms?: boolean }
): Promise<{
  ok: boolean;
  transactions: Record<string, any>[];
}> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, transactions: [] };
  const cleanGymArg = String(gymId || '').trim();
  const allowAll = Boolean(options?.allowAllGyms);
  if (!allowAll && cleanGymArg.toLowerCase() === 'all') {
    return { ok: false, transactions: [] };
  }
  const effectiveGymId = allowAll ? '' : resolveCloudGymFilterId(cleanGymArg || 'default');
  try {
    let query = client
      .from('gym_transactions')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(1000);
    if (!allowAll) {
      query = query.eq('gym_id', effectiveGymId);
    }
    const { data, error } = await query;
    if (error || !Array.isArray(data)) {
      return { ok: false, transactions: [] };
    }
    return { ok: true, transactions: data };
  } catch {
    return { ok: false, transactions: [] };
  }
}

export async function recordPosSaleAtomicInCloud(payload: Record<string, any>): Promise<{
  ok: boolean;
  transaction?: Record<string, any>;
  errorCode?: string;
  isNetworkError?: boolean;
  message?: string;
}> {
  const client = getSupabaseClient();
  const txId = ensureValidUuid(payload?.id || payload?.txId);
  const canonicalGymId = resolveCanonicalGymId(payload?.gym_id || payload?.gymId || 'default');
  const rawItems = Array.isArray(payload?.items) ? payload.items : [];
  const normalizedItems = rawItems
    .map((it: any) => {
      const rawPid = String(it?.product_id || it?.productId || it?.id || '').trim();
      if (!rawPid) return null;
      const resolvedPid = isValidUuid(rawPid)
        ? rawPid
        : deterministicUuidFromKey(`${canonicalGymId}:${rawPid}`);
      const quantity = Math.max(1, Math.round(Number(it?.quantity ?? it?.qty ?? 1) || 1));
      const unitPrice = Math.max(0, Number(it?.unit_price ?? it?.precioMXN ?? it?.price ?? 0) || 0);
      return {
        product_id: resolvedPid,
        name: String(it?.name || it?.nombre || 'Producto').trim(),
        quantity,
        unit_price: unitPrice,
      };
    })
    .filter(Boolean);

  const amountVal = Math.max(0, Number(payload?.amount ?? payload?.totalMXN ?? 0) || 0);
  const conceptVal = String(payload?.concept || payload?.concepto || 'Venta POS Mostrador').trim();
  const paymentMethod = String(
    payload?.payment_method || payload?.metodo || payload?.method || 'Efectivo'
  ).trim();
  const createdAtIso = payload?.created_at || payload?.updated_at || new Date().toISOString();
  const shiftId =
    payload?.shift_id && isValidUuid(payload.shift_id) ? String(payload.shift_id) : null;

  if (!client) {
    return {
      ok: false,
      errorCode: 'NO_SUPABASE_CLIENT',
      message: 'Supabase no configurado.',
    };
  }

  try {
    const { data, error } = await client.rpc('rpc_record_pos_sale', {
      p_tx_id: txId,
      p_gym_id: canonicalGymId,
      p_type: String(payload?.type || payload?.tipo || 'pos').trim(),
      p_concept: conceptVal,
      p_amount: amountVal,
      p_payment_method: paymentMethod,
      p_member_id: payload?.member_id || payload?.memberId ? String(payload.member_id || payload.memberId) : null,
      p_member_name: String(payload?.member_name || payload?.memberNombre || '').trim() || null,
      p_collected_by_name: String(
        payload?.collected_by_name || payload?.collectedByName || payload?.trabajadorNombre || ''
      ).trim() || null,
      p_collected_by_role: String(
        payload?.collected_by_role || payload?.collectedByRole || payload?.trabajadorRol || ''
      ).trim() || null,
      p_shift_id: shiftId,
      p_items: normalizedItems,
      p_created_at: createdAtIso,
    });

    if (error) {
      const missingRpc =
        error.code === 'PGRST202' ||
        error.code === '42883' ||
        /could not find the function|does not exist/i.test(error.message || '');
      if (missingRpc) {
        const txFallback = await upsertGymTransactionToCloud({
          id: txId,
          gym_id: canonicalGymId,
          type: String(payload?.type || payload?.tipo || 'pos').trim(),
          concept: conceptVal,
          amount: amountVal,
          payment_method: paymentMethod,
          member_id: payload?.member_id || payload?.memberId || null,
          member_name: payload?.member_name || payload?.memberNombre || null,
          collected_by_name: payload?.collected_by_name || payload?.collectedByName || null,
          collected_by_role: payload?.collected_by_role || payload?.collectedByRole || null,
          created_at: createdAtIso,
        });
        if (rawItems.length > 0) {
          await decrementGymProductsStockInCloud(rawItems, canonicalGymId);
        }
        return txFallback;
      }
      return {
        ok: false,
        errorCode: error.code || 'RPC_POS_SALE_ERROR',
        isNetworkError: isNetworkFailureError(error.code, error.message),
        message: error.message,
      };
    }

    const row = Array.isArray(data) ? data[0] : data;
    return {
      ok: true,
      transaction: row && typeof row === 'object' ? row : { id: txId, gym_id: canonicalGymId, amount: amountVal },
      message: 'Venta POS atómica registrada en Supabase ✓',
    };
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : 'Error registrando venta POS.';
    return {
      ok: false,
      errorCode: err?.code || 'NETWORK_ERROR',
      isNetworkError: isNetworkFailureError(err?.code, msg),
      message: msg,
    };
  }
}

export async function cancelPosSaleInCloud({
  gymId = 'default',
  txId,
  cancelledBy = 'Admin',
  reason = 'Anulación desde Caja',
  fallbackItems = [],
}: {
  gymId?: string;
  txId: string;
  cancelledBy?: string;
  reason?: string;
  fallbackItems?: Array<Record<string, any>>;
}): Promise<{
  ok: boolean;
  errorCode?: string;
  isNetworkError?: boolean;
  message: string;
}> {
  const cleanTxId = String(txId || '').trim();
  if (!isValidUuid(cleanTxId)) {
    return { ok: true, message: 'Venta local anulada.' };
  }
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, errorCode: 'NO_SUPABASE_CLIENT', isNetworkError: true, message: 'Supabase no configurado.' };
  }
  const canonicalGymId = resolveCanonicalGymId(gymId);
  const normalizedFallbackItems = (Array.isArray(fallbackItems) ? fallbackItems : [])
    .map((it: any) => {
      const rawPid = String(it?.product_id || it?.productId || it?.id || '').trim();
      if (!rawPid) return null;
      const resolvedPid = isValidUuid(rawPid)
        ? rawPid
        : deterministicUuidFromKey(`${canonicalGymId}:${rawPid}`);
      const quantity = Math.max(1, Math.round(Number(it?.quantity ?? it?.qty ?? it?.cantidad ?? 1) || 1));
      return {
        product_id: resolvedPid,
        quantity,
      };
    })
    .filter(Boolean);

  try {
    const { error } = await client.rpc('rpc_cancel_pos_sale', {
      p_gym_id: canonicalGymId,
      p_tx_id: cleanTxId,
      p_cancelled_by: String(cancelledBy || 'Admin').trim() || 'Admin',
      p_reason: String(reason || 'Anulación desde Caja').trim(),
      p_fallback_items: normalizedFallbackItems,
    });
    if (error) {
      return {
        ok: false,
        errorCode: error.code || 'RPC_CANCEL_POS_ERROR',
        isNetworkError: isNetworkFailureError(error.code, error.message),
        message: error.message,
      };
    }
    return { ok: true, message: 'Venta anulada y stock restaurado en Supabase ✓' };
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : 'Error anulando venta en Supabase.';
    return {
      ok: false,
      errorCode: err?.code || 'NETWORK_ERROR',
      isNetworkError: isNetworkFailureError(err?.code, msg),
      message: msg,
    };
  }
}

/**
 * Envía una operación individual hacia Supabase usando únicamente tablas reales.
 */
export async function pushOperationToSupabase(
  type: string,
  payload: Record<string, any> = {},
  gymState: Record<string, any> = {}
): Promise<{
  ok: boolean;
  count?: number;
  errorCode?: string;
  isNetworkError?: boolean;
  message: string;
}> {
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, errorCode: 'NO_SUPABASE_CLIENT', message: 'Supabase no configurado.' };
  }
  const membersList = Array.isArray(gymState?.members) ? gymState.members : [];
  const findMember = (id?: string) =>
    id ? membersList.find((m: any) => m?.id === id) || null : null;

  if (
    type === 'CREATE_MEMBER' ||
    type === 'UPDATE_MEMBER' ||
    type === 'LOG_MEMBER_WEIGHT' ||
    type === 'LOG_EXERCISE'
  ) {
    const memberObj =
      payload?.member?.id
        ? payload.member
        : findMember(payload?.id || payload?.memberId) || payload;
    if (memberObj?.id) {
      return upsertMemberToCloud(memberObj, gymState);
    }
    return { ok: true, message: 'Sin socio asociado para actualizar en Supabase.' };
  }

  if (type === 'UPDATE_FINGERPRINT') {
    const targetId = payload?.memberId || payload?.id || '';
    if (!targetId) {
      return { ok: true, message: 'Huella local aplicada.' };
    }
    return saveMemberFingerprintToCloud({
      memberId: targetId,
      gymId: payload?.gymId || payload?.gym_id || gymState?.gymConfig?.gym_id || 'default',
      fingerprintTemplate:
        payload?.fingerprintTemplate || payload?.fingerprint_template || payload?.huellaTemplate || '',
      fingerprintId:
        payload?.fingerprintId || payload?.fingerprint_id || payload?.huellaId || targetId,
      existingMember: payload?.memberSnapshot || findMember(targetId),
      slot: payload?.slot || 'auto',
      fingerLabel: payload?.fingerLabel || '',
    });
  }

  if (type === 'IMPORT_MEMBERS') {
    const list = Array.isArray(payload?.members) ? payload.members : [];
    const res = await bulkUpsertMembersToCloud(list, gymState);
    return {
      ok: res.ok,
      count: res.count,
      errorCode: res.errorCode,
      isNetworkError: res.isNetworkError,
      message: res.message,
    };
  }

  if (type === 'CHECKIN_MEMBER') {
    const memberObj = payload?.memberSnapshot || findMember(payload?.memberId);
    return upsertCheckinToCloud(payload, gymState, memberObj);
  }

  if (type === 'RENEW_MEMBER') {
    const memberObj = payload?.memberSnapshot || findMember(payload?.memberId);
    let memberRes: { ok: boolean; errorCode?: string; isNetworkError?: boolean; message: string } = {
      ok: true,
      message: 'Renovación local aplicada.',
    };
    if (memberObj?.id) {
      memberRes = await upsertMemberToCloud(memberObj, gymState);
      if (!memberRes.ok) return memberRes;
    }
    const amountVal = Number(payload?.amount ?? payload?.montoMXN ?? 0) || 0;
    const conceptVal = `Membresía ${payload?.feeType || payload?.tipo || ''} - ${memberObj?.nombre || memberObj?.name || ''}`.trim();
    const activeUserSnap = gymState?.users?.find((u: any) => u?.id === gymState?.activeUserId) || gymState?.activeUser || {};
    const collectorName = String(payload?.collected_by_name || payload?.collectedByName || activeUserSnap?.nombre || '').trim() || null;
    const collectorRole = String(payload?.collected_by_role || payload?.collectedByRole || activeUserSnap?.rol || '').trim() || null;
    const txRes = await upsertGymTransactionToCloud({
      id: payload?.id,
      gym_id: payload?.gym_id || memberObj?.gym_id || gymState?.gymConfig?.gym_id,
      type: 'membership',
      concept: conceptVal,
      amount: amountVal,
      payment_method: payload?.method || payload?.metodo || 'Efectivo',
      member_id: memberObj?.id || payload?.memberId || null,
      member_name: memberObj?.nombre || memberObj?.name || null,
      collected_by_name: collectorName,
      collected_by_role: collectorRole,
      created_at: payload?.updated_at || new Date().toISOString(),
    });
    return txRes.ok ? memberRes : txRes;
  }

  if (type === 'POS_SALE') {
    const itemNames = Array.isArray(payload?.items)
      ? payload.items.map((it: any) => `${it.qty || 1}x ${it.nombre || it.productId}`).join(', ')
      : '';
    const totalVal = Number(payload?.totalMXN ?? payload?.amount ?? 0) || 0;
    const conceptVal = itemNames ? `Venta POS: ${itemNames}` : 'Venta POS Mostrador';
    const activeUserSnap = gymState?.users?.find((u: any) => u?.id === gymState?.activeUserId) || gymState?.activeUser || {};
    const collectorName = String(payload?.collected_by_name || payload?.collectedByName || activeUserSnap?.nombre || '').trim() || null;
    const collectorRole = String(payload?.collected_by_role || payload?.collectedByRole || activeUserSnap?.rol || '').trim() || null;
    return recordPosSaleAtomicInCloud({
      id: payload?.id,
      gym_id: payload?.gym_id || gymState?.gymConfig?.gym_id,
      type: 'pos',
      concept: conceptVal,
      amount: totalVal,
      payment_method: payload?.metodo || payload?.method || 'Efectivo',
      member_id: payload?.memberId || payload?.member_id || null,
      member_name: payload?.memberNombre || payload?.member_name || null,
      collected_by_name: collectorName,
      collected_by_role: collectorRole,
      shift_id: payload?.shift_id || gymState?.cashShiftSession?.cloudShiftId || null,
      items: Array.isArray(payload?.items) ? payload.items : [],
      created_at: payload?.updated_at || new Date().toISOString(),
    });
  }

  if (type === 'CANCEL_POS_SALE') {
    return cancelPosSaleInCloud({
      gymId: payload?.gym_id || gymState?.gymConfig?.gym_id || 'default',
      txId: payload?.txId || payload?.id,
      cancelledBy: payload?.cancelledBy || 'Admin',
      reason: payload?.reason || 'Anulación desde Caja',
      fallbackItems: Array.isArray(payload?.fallbackItems) ? payload.fallbackItems : [],
    });
  }

  if (type === 'CANCEL_EXPENSE') {
    return deleteGymExpenseInCloud(
      payload?.expenseId || payload?.id,
      payload?.gym_id || gymState?.gymConfig?.gym_id || 'default',
      payload?.cancelledBy || 'Admin'
    );
  }

  if (type === 'OPEN_CASH_SHIFT') {
    return openCashShiftInCloud({
      gymId: payload?.gymId || payload?.gym_id || gymState?.gymConfig?.gym_id || 'default',
      openedByName: payload?.openedByName || 'Recepción',
      openedByRole: payload?.openedByRole || 'Staff',
      openedById: payload?.openedById || null,
      shiftLabel: payload?.shiftLabel || 'Matutino',
      openingAmount: Number(payload?.openingAmount ?? 0) || 0,
      shiftId: payload?.shiftId || payload?.id,
    });
  }

  if (type === 'CLOSE_CASH_SHIFT') {
    return closeCashShiftInCloud({
      gymId: payload?.gymId || payload?.gym_id || gymState?.gymConfig?.gym_id || 'default',
      shiftId: payload?.shiftId || null,
      closingAmount: payload?.closingAmount ?? null,
      closedByName: payload?.closedByName || 'Recepción',
      waterCountRemaining: payload?.waterCountRemaining ?? null,
      closedWithoutCount: Boolean(payload?.closedWithoutCount),
      notes: payload?.notes || '',
      summaryJson: payload?.summaryJson || {},
    });
  }

  if (type === 'REGISTER_EXPENSE') {
    return upsertGymExpenseInCloud({
      id: ensureValidUuid(payload?.id),
      gym_id: resolveCanonicalGymId(payload?.gym_id || gymState?.gymConfig?.gym_id || 'default'),
      category: payload?.category || payload?.categoria || 'otros',
      concept: payload?.concepto || payload?.concept || 'Gasto / Compra Caja',
      amount: Number(payload?.montoMXN ?? payload?.amount ?? 0) || 0,
      expense_date: payload?.fecha || payload?.expense_date,
      payment_method: payload?.payment_method || (payload?.metodo === 'Transferencia' ? 'transferencia' : 'efectivo_caja'),
      shift: payload?.shift || payload?.turno || 'Matutino',
      operator_name: payload?.operator_name || payload?.operador || payload?.trabajadorNombre || '',
      notes: payload?.notes || payload?.notas || '',
      created_at: payload?.updated_at || new Date().toISOString(),
    });
  }

  if (type === 'CREATE_ANNOUNCEMENT' || type === 'SYNC_ANNOUNCEMENT') {
    return upsertAnnouncementToCloud(payload);
  }

  if (type === 'CREATE_SUPPORT_TICKET') {
    return createSupportTicketInCloud({
      gymId: payload?.gymId || payload?.gym_id || gymState?.gymConfig?.gym_id || 'default',
      gymName: payload?.gymName || payload?.gym_name || gymState?.gymConfig?.nombreGym || 'J$O',
      route: payload?.route || '/admin',
      category: payload?.category || 'falla',
      title: payload?.title || '',
      message: payload?.message || '',
    });
  }

  if (type === 'UPDATE_GYM_HARDWARE') {
    return saveGymHardwareConfigToCloud(
      payload?.gymId || payload?.gym_id || gymState?.gymConfig?.gym_id || 'default',
      payload?.hardwareConfig || payload
    );
  }

  return { ok: true, message: 'Operación local procesada.' };
}

/**
 * Sincronización manual directa de socios locales con `public.members` (sin bucles en cola).
 */
export async function syncGymStateToCloud(
  gymState: Record<string, any>
): Promise<{
  ok: boolean;
  syncedToCloud: boolean;
  queued: boolean;
  count?: number;
  errorCode?: string;
  isNetworkError?: boolean;
  message: string;
}> {
  if (!gymState || typeof gymState !== 'object') {
    return { ok: false, syncedToCloud: false, queued: false, message: 'Estado vacío' };
  }
  saveGymState(gymState);
  const client = getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      syncedToCloud: false,
      queued: false,
      errorCode: 'NO_SUPABASE_CLIENT',
      message: 'Supabase no configurado en .env.',
    };
  }
  const members = Array.isArray(gymState.members) ? gymState.members.filter((m: any) => m?.id) : [];
  if (members.length === 0) {
    const cnt = await verifyCloudMembersCount();
    return {
      ok: cnt.ok,
      syncedToCloud: cnt.ok,
      queued: false,
      count: cnt.count,
      errorCode: cnt.errorCode,
      isNetworkError: cnt.isNetworkError,
      message: cnt.message,
    };
  }
  const res = await bulkUpsertMembersToCloud(members, gymState);
  return {
    ok: res.ok,
    syncedToCloud: res.ok,
    queued: false,
    count: res.count,
    errorCode: res.errorCode,
    isNetworkError: res.isNetworkError,
    message: res.message,
  };
}

function isTransientQueueFailure(res?: {
  errorCode?: string;
  isNetworkError?: boolean;
  message?: string;
}): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  if (res?.isNetworkError) return true;
  const code = String(res?.errorCode || '').trim();
  const msg = String(res?.message || '').toLowerCase();
  if (code === 'NO_SUPABASE_CLIENT' || code === 'NETWORK_ERROR') return true;
  if (/^5\d{2}$/.test(code)) return true;
  if (isNetworkFailureError(code, msg)) return true;
  if (
    /\b(500|502|503|504|520|522|524|429)\b|bad gateway|service unavailable|gateway timeout|rate limit|too many requests/.test(
      msg
    )
  ) {
    return true;
  }
  return false;
}

/**
 * Vacía `jso_offline_queue` directo a Supabase cuando regresa internet.
 */
export async function flushOfflineQueueToSupabase({
  gymState = {},
}: {
  gymId?: string;
  gymState?: Record<string, any>;
  backendOnline?: boolean;
  syncBatchFn?: (args: { gym_id: string; operations: any[] }) => Promise<any>;
}): Promise<{
  ok: boolean;
  synced: number;
  localMembersSynced: number;
  remaining: number;
  count?: number;
  errorCode?: string;
  isNetworkError?: boolean;
  message: string;
}> {
  const queue = loadSyncQueue();
  if (queue.length === 0) {
    return {
      ok: true,
      synced: 0,
      localMembersSynced: 0,
      remaining: 0,
      message: 'En línea · Sincronizado',
    };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      ok: false,
      synced: 0,
      localMembersSynced: 0,
      remaining: queue.length,
      isNetworkError: true,
      message: 'Sin Wi-Fi detectado.',
    };
  }
  if (loadConnectivityMode() === 'offline') {
    return {
      ok: false,
      synced: 0,
      localMembersSynced: 0,
      remaining: queue.length,
      message: 'Modo offline manual activo.',
    };
  }

  const ordered = [...queue].sort((a: any, b: any) => {
    const ta = Date.parse(a.updated_at || a.payload?.updated_at || a.createdAt || 0) || 0;
    const tb = Date.parse(b.updated_at || b.payload?.updated_at || b.createdAt || 0) || 0;
    return ta - tb;
  });

  const confirmedIds: string[] = [];
  const discardedIds: string[] = [];
  let transientErrorCode: string | undefined;
  let transientErrorMsg = '';
  let netErr = false;

  for (const op of ordered) {
    const opId = op.operationId || op.uuid;
    const res = await pushOperationToSupabase(op.type, op.payload || {}, gymState);
    if (res.ok) {
      if (opId) confirmedIds.push(opId);
      continue;
    }

    if (isTransientQueueFailure(res)) {
      transientErrorCode = res.errorCode || 'TRANSIENT_SYNC_ERROR';
      transientErrorMsg = res.message || 'Error transitorio de red.';
      if (res.isNetworkError) {
        netErr = true;
      }
      break;
    }

    console.warn('[syncEngine] Operación offline descartada por error permanente:', {
      type: op.type,
      operationId: opId,
      errorCode: res.errorCode,
      message: res.message,
    });
    if (opId) discardedIds.push(opId);
  }

  const idsToRemove = [...confirmedIds, ...discardedIds];
  if (idsToRemove.length > 0) {
    removeSyncedOperations(idsToRemove);
  }

  const remaining = loadSyncQueue().length;
  const cntRes = !transientErrorCode ? await verifyCloudMembersCount() : null;

  return {
    ok: !transientErrorCode,
    synced: confirmedIds.length,
    localMembersSynced: 0,
    remaining,
    count: cntRes?.ok ? cntRes.count : undefined,
    errorCode: transientErrorCode,
    isNetworkError: netErr,
    message: transientErrorCode
      ? `[${transientErrorCode}] ${transientErrorMsg}`
      : cntRes?.ok
      ? cntRes.message
      : `Sincronizado con la nube (${confirmedIds.length} operación(es)).`,
  };
}

export function isGymSubscriptionBlocked(
  gym?: Record<string, any> | null,
  todayMexicoISO = getMexicoDateString()
): boolean {
  if (!gym || typeof gym !== 'object') return false;
  const rawStatus = String(gym.status || '').trim().toLowerCase();
  if (rawStatus === 'suspended' || gym.suspended === true || gym.activo === false) {
    return true;
  }
  const rawExpiry = String(gym.expires_at || gym.vigenciaISO || gym.vigencia_iso || '').trim();
  const expiryIso = rawExpiry ? rawExpiry.slice(0, 10) : '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(expiryIso) && /^\d{4}-\d{2}-\d{2}$/.test(todayMexicoISO)) {
    return expiryIso < todayMexicoISO;
  }
  return false;
}

export function hydrateGymFromSupabaseRow(row: Record<string, any> = {}) {
  const rawStatus = String(row.status || '').trim().toLowerCase();
  const isSuspended =
    rawStatus === 'suspended' || Boolean(row.suspended) || row.activo === false;
  const status: 'active' | 'trial' | 'suspended' = isSuspended
    ? 'suspended'
    : rawStatus === 'trial'
    ? 'trial'
    : 'active';
  const gymId = String(row.id || row.gym_id || 'default').trim();
  const slug = String(row.slug || gymId || 'default').trim().toLowerCase();
  const hwCfg =
    row.hardware_config && typeof row.hardware_config === 'object' ? row.hardware_config : null;
  const brandCfg =
    hwCfg?.brandConfig && typeof hwCfg.brandConfig === 'object' ? hwCfg.brandConfig : {};
  const opCfg =
    hwCfg?.operationalConfig && typeof hwCfg.operationalConfig === 'object'
      ? hwCfg.operationalConfig
      : {};
  const resolvedName = brandCfg.nombreGym || row.name || row.nombre_gym || row.nombreGym || 'BLACK HORSE';
  const resolvedExpiry =
    typeof row.expires_at === 'string' && row.expires_at
      ? row.expires_at.slice(0, 10)
      : typeof row.vigencia_iso === 'string'
      ? row.vigencia_iso.slice(0, 10)
      : '';
  const cleanOwnerPhone = String(row.owner_phone || row.telefono || '').trim();
  const hasExplicitOpWhatsapp =
    'whatsappNumero' in opCfg && typeof opCfg.whatsappNumero === 'string';
  const cleanOpWhatsapp = hasExplicitOpWhatsapp
    ? String(opCfg.whatsappNumero).replace(/\D/g, '')
    : '';
  return {
    gym_id: gymId,
    id: gymId,
    slug,
    nombreGym: resolvedName,
    nombre_gym: resolvedName,
    name: resolvedName,
    eslogan: typeof brandCfg.eslogan === 'string' ? brandCfg.eslogan : 'WE MAKE PRO ATHLETES',
    logoUrl: typeof brandCfg.logoUrl === 'string' ? brandCfg.logoUrl : '',
    logoMobileUrl:
      typeof brandCfg.logoMobileUrl === 'string' && brandCfg.logoMobileUrl
        ? brandCfg.logoMobileUrl
        : typeof brandCfg.logoUrl === 'string'
        ? brandCfg.logoUrl
        : '',
    brandPrimary: typeof brandCfg.brandPrimary === 'string' ? brandCfg.brandPrimary : '#E10600',
    brandAccent: typeof brandCfg.brandAccent === 'string' ? brandCfg.brandAccent : '#E10600',
    coloresPorZona:
      brandCfg.coloresPorZona && typeof brandCfg.coloresPorZona === 'object'
        ? brandCfg.coloresPorZona
        : undefined,
    ciudad: row.city || row.ciudad || '',
    city: row.city || row.ciudad || '',
    estadoRep: row.state || row.estado_rep || '',
    state: row.state || row.estado_rep || '',
    duenoNombre: row.owner_name || row.dueno_nombre || '',
    owner_name: row.owner_name || row.dueno_nombre || '',
    telefono: cleanOwnerPhone,
    owner_phone: cleanOwnerPhone,
    receptionWhatsapp: cleanOpWhatsapp,
    whatsappNumero: hasExplicitOpWhatsapp ? cleanOpWhatsapp : cleanOwnerPhone,
    ...(opCfg.capacidadMaxima !== undefined && Number.isFinite(Number(opCfg.capacidadMaxima))
      ? { capacidadMaxima: Math.max(10, Number(opCfg.capacidadMaxima)) }
      : {}),
    ...(opCfg.monitor2Config && typeof opCfg.monitor2Config === 'object'
      ? { monitor2Config: opCfg.monitor2Config }
      : {}),
    ...(typeof opCfg.modoSalida === 'string' && opCfg.modoSalida
      ? { modoSalida: opCfg.modoSalida }
      : {}),
    ...('whatsappNumero' in opCfg && typeof opCfg.whatsappNumero === 'string'
      ? { whatsappNumero: opCfg.whatsappNumero }
      : {}),
    ...('ownerWhatsappNumero' in opCfg && typeof opCfg.ownerWhatsappNumero === 'string'
      ? { ownerWhatsappNumero: opCfg.ownerWhatsappNumero }
      : {}),
    ...(typeof opCfg.modoEnvioWhatsapp === 'string' && opCfg.modoEnvioWhatsapp
      ? { modoEnvioWhatsapp: opCfg.modoEnvioWhatsapp }
      : {}),
    ...(Array.isArray(opCfg.frasesMotivacionales)
      ? { frasesMotivacionales: opCfg.frasesMotivacionales }
      : {}),
    ...(opCfg.recomendacionesObjetivo && typeof opCfg.recomendacionesObjetivo === 'object'
      ? { recomendacionesObjetivo: opCfg.recomendacionesObjetivo }
      : {}),
    ...(typeof opCfg.mostrarPantallazo === 'boolean'
      ? { mostrarPantallazo: opCfg.mostrarPantallazo }
      : {}),
    email: row.email || '',
    plan: row.plan || 'Pro Mensual',
    vigenciaISO: resolvedExpiry,
    expires_at: resolvedExpiry,
    status,
    activo: status !== 'suspended',
    suspended: status === 'suspended',
    mascot_enabled: row.mascot_enabled === true,
    mascot_name:
      typeof row.mascot_name === 'string' && row.mascot_name.trim()
        ? row.mascot_name.trim()
        : 'Asistente',
    mascot_avatar_url:
      typeof row.mascot_avatar_url === 'string' ? row.mascot_avatar_url.trim() : '',
    hardwareConfig: hwCfg,
    hardware_config: hwCfg,
    createdAt: typeof row.created_at === 'string' ? row.created_at.slice(0, 10) : '',
    updated_at: row.updated_at || '',
  };
}

export function resolveGymReceptionWhatsapp(
  gymRecord: Record<string, any> | null | undefined,
  fallbackConfig?: Record<string, any> | null
): string {
  const opPrimary =
    gymRecord?.hardware_config?.operationalConfig ||
    gymRecord?.hardwareConfig?.operationalConfig ||
    null;
  if (opPrimary && 'whatsappNumero' in opPrimary && typeof opPrimary.whatsappNumero === 'string') {
    return opPrimary.whatsappNumero.replace(/\D/g, '');
  }
  if (typeof gymRecord?.receptionWhatsapp === 'string') {
    return gymRecord.receptionWhatsapp.replace(/\D/g, '');
  }
  const opFallback =
    fallbackConfig?.hardware_config?.operationalConfig ||
    fallbackConfig?.hardwareConfig?.operationalConfig ||
    null;
  if (opFallback && 'whatsappNumero' in opFallback && typeof opFallback.whatsappNumero === 'string') {
    return opFallback.whatsappNumero.replace(/\D/g, '');
  }
  if (typeof fallbackConfig?.receptionWhatsapp === 'string') {
    return fallbackConfig.receptionWhatsapp.replace(/\D/g, '');
  }
  const rawWa = String(gymRecord?.whatsappNumero ?? fallbackConfig?.whatsappNumero ?? '').replace(/\D/g, '');
  const rawOwner = String(
    gymRecord?.owner_phone ?? fallbackConfig?.owner_phone ?? ''
  ).replace(/\D/g, '');
  if (rawWa && rawWa !== rawOwner) return rawWa;
  return '';
}

export function resolveEffectiveBarWhatsapp(
  gymRecord: Record<string, any> | null | undefined,
  fallbackConfig?: Record<string, any> | null
): string {
  const receptionDigits = resolveGymReceptionWhatsapp(gymRecord, fallbackConfig);
  if (receptionDigits.length >= 10) return receptionDigits;
  const legacyWaDigits = String(
    gymRecord?.whatsappNumero || fallbackConfig?.whatsappNumero || ''
  ).replace(/\D/g, '');
  if (legacyWaDigits.length >= 10) return legacyWaDigits;
  const ownerDigits = String(
    gymRecord?.owner_phone ||
      gymRecord?.telefono ||
      fallbackConfig?.owner_phone ||
      fallbackConfig?.telefono ||
      ''
  ).replace(/\D/g, '');
  return ownerDigits.length >= 10 ? ownerDigits : '';
}

/**
 * Resuelve un gimnasio en `public.gyms` por `slug` o `id`.
 */
export async function resolveGymBySlugOrIdFromCloud(slugOrId = 'default'): Promise<{
  ok: boolean;
  found: boolean;
  gym: Record<string, any> | null;
  errorCode?: string;
  isNetworkError?: boolean;
  message?: string;
}> {
  const client = getSupabaseClient();
  const clean = String(slugOrId || 'default').trim().toLowerCase() || 'default';
  if (!client) {
    return { ok: false, found: false, gym: null, errorCode: 'NO_SUPABASE_CLIENT' };
  }
  try {
    const canonical = resolveCanonicalGymId(clean);
    const safeToken = canonical.replace(/[^a-z0-9-_]/gi, '') || 'default';
    let res = await client
      .from('gyms')
      .select('*')
      .or(`id.eq.${safeToken},slug.eq.${safeToken}`)
      .limit(5);

    if (!res.error && (!Array.isArray(res.data) || res.data.length === 0) && canonical === 'default') {
      res = await client
        .from('gyms')
        .select('*')
        .or(`id.eq.${DEFAULT_GYM_ID},slug.eq.jso-centro,slug.eq.black-horse`)
        .limit(5);
    }

    if (res.error) {
      return {
        ok: false,
        found: false,
        gym: null,
        errorCode: res.error.code || 'GYM_RESOLVE_ERROR',
        isNetworkError: isNetworkFailureError(res.error.code, res.error.message),
        message: res.error.message,
      };
    }

    const rows = Array.isArray(res.data) ? res.data : [];
    const row =
      rows.find((r: any) => String(r?.id || '').trim() === safeToken) ||
      rows.find((r: any) => String(r?.id || '').trim() === 'default') ||
      rows[0] ||
      null;
    return {
      ok: true,
      found: Boolean(row),
      gym: row ? hydrateGymFromSupabaseRow(row) : null,
    };
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : 'Error al consultar gimnasio.';
    return {
      ok: false,
      found: false,
      gym: null,
      errorCode: err?.code || 'NETWORK_ERROR',
      isNetworkError: isNetworkFailureError(err?.code, msg),
      message: msg,
    };
  }
}

export async function fetchStreakRoulettesFromCloud(
  gymId = 'default'
): Promise<{ ok: boolean; roulettes: Record<string, any>[]; errorCode?: string; message?: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, roulettes: [] };
  const effectiveGymId = resolveCloudGymFilterId(gymId);
  try {
    const { data, error } = await client
      .from('streak_roulettes')
      .select('*')
      .eq('gym_id', effectiveGymId)
      .order('scheduled_at', { ascending: true })
      .limit(100);
    if (error) {
      return {
        ok: error.code === '42P01' || error.code === 'PGRST205',
        roulettes: [],
        errorCode: error.code,
        message: error.message,
      };
    }
    return {
      ok: true,
      roulettes: Array.isArray(data) ? data : [],
    };
  } catch (err: any) {
    return {
      ok: false,
      roulettes: [],
      message: err instanceof Error ? err.message : 'Error consultando ruletas.',
    };
  }
}

export async function upsertStreakRouletteInCloud(
  roulette: Record<string, any>
): Promise<{
  ok: boolean;
  roulette?: Record<string, any> | null;
  errorCode?: string;
  isNetworkError?: boolean;
  message: string;
}> {
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, errorCode: 'NO_SUPABASE_CLIENT', message: 'Supabase no configurado.' };
  }
  const nowIso = new Date().toISOString();
  const effectiveGymId = resolveCloudGymFilterId(roulette?.gym_id || 'default');
  const row = {
    id: String(roulette?.id || `ROUL-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`),
    gym_id: effectiveGymId,
    title: String(roulette?.title || 'Pase de Temporada Black Horse').trim(),
    season_label: String(roulette?.season_label || 'T01').trim().toUpperCase(),
    prize_name: String(roulette?.prize_name || 'Premio Black Horse').trim(),
    prize_description: String(roulette?.prize_description || '').trim(),
    prize_image_url: String(roulette?.prize_image_url || '').trim(),
    schedule_frequency: String(roulette?.schedule_frequency || 'quarterly').trim(),
    min_streak_days: Math.max(1, Math.round(Number(roulette?.min_streak_days ?? 1) || 1)),
    scheduled_at: roulette?.scheduled_at || new Date(Date.now() + 90 * 86400000).toISOString(),
    status: String(roulette?.status || 'programada'),
    winner_id: String(roulette?.winner_id || ''),
    winner_name: String(roulette?.winner_name || ''),
    winner_folio: String(roulette?.winner_folio || ''),
    winner_index: Number(roulette?.winner_index ?? 0) || 0,
    rank1_winner_id: String(roulette?.rank1_winner_id || ''),
    rank1_winner_name: String(roulette?.rank1_winner_name || ''),
    ...(roulette?.spin_started_at ? { spin_started_at: roulette.spin_started_at } : {}),
    participants: Array.isArray(roulette?.participants) ? roulette.participants : [],
    prize_delivered: Boolean(roulette?.prize_delivered),
    ...(roulette?.delivered_at ? { delivered_at: roulette.delivered_at } : {}),
    created_at: roulette?.created_at || nowIso,
    updated_at: nowIso,
  };

  try {
    let { data, error } = await client
      .from('streak_roulettes')
      .upsert(row, { onConflict: 'id' })
      .select()
      .single();
    if (
      error &&
      (error.code === 'PGRST204' ||
        /prize_image_url|schedule_frequency|season_label|rank1_winner_id|rank1_winner_name/i.test(
          error.message || ''
        ))
    ) {
      const {
        prize_image_url: _omitImg,
        schedule_frequency: _omitFreq,
        season_label: _omitSeason,
        rank1_winner_id: _omitR1Id,
        rank1_winner_name: _omitR1Name,
        ...legacyRow
      } = row as any;
      const retry = await client
        .from('streak_roulettes')
        .upsert(legacyRow, { onConflict: 'id' })
        .select()
        .single();
      data = retry.data;
      error = retry.error;
    }
    if (error) {
      return {
        ok: false,
        errorCode: error.code || 'ROULETTE_UPSERT_ERROR',
        isNetworkError: isNetworkFailureError(error.code, error.message),
        message: error.message,
      };
    }
    return {
      ok: true,
      roulette: data,
      message: 'Ruleta guardada en Supabase.',
    };
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : 'Error guardando ruleta.';
    return {
      ok: false,
      errorCode: err?.code || 'NETWORK_ERROR',
      isNetworkError: isNetworkFailureError(err?.code, msg),
      message: msg,
    };
  }
}

export async function spinStreakRouletteInCloud({
  roulette,
  eligibleParticipants = [],
  rank1Winner = null,
  gymId = 'default',
}: {
  roulette: Record<string, any>;
  eligibleParticipants?: Record<string, any>[];
  rank1Winner?: Record<string, any> | null;
  gymId?: string;
}): Promise<{
  ok: boolean;
  roulette?: Record<string, any> | null;
  message: string;
}> {
  const client = getSupabaseClient();
  const safePool = (Array.isArray(eligibleParticipants) ? eligibleParticipants : []).slice(0, 10);
  if (safePool.length === 0) {
    return { ok: false, message: 'No hay socios en el Top 10 para girar.' };
  }
  const winnerIdx = Math.floor(Math.random() * safePool.length);
  const picked = safePool[winnerIdx];
  const nowIso = new Date().toISOString();
  const compactParticipants = safePool.map((p, idx) => ({
    id: String(p.id || ''),
    nombre: String(p.nombre || p.name || 'Socio'),
    folio: String(p.folio || p.huellaId || p.id || ''),
    streak: Number(p.streak || p.rachaActual || 0),
    rank: Number(p.rank || idx + 1),
  }));
  const top1Candidate = rank1Winner || compactParticipants[0] || null;
  const r1Id = String(top1Candidate?.id || '');
  const r1Name = String(top1Candidate?.nombre || top1Candidate?.name || '');

  if (!client || !roulette?.id) {
    return {
      ok: true,
      roulette: {
        ...roulette,
        status: 'girando',
        spin_started_at: nowIso,
        participants: compactParticipants,
        winner_id: String(picked.id || ''),
        winner_name: String(picked.nombre || picked.name || 'Socio'),
        winner_folio: String(picked.folio || picked.huellaId || picked.id || ''),
        winner_index: winnerIdx,
        rank1_winner_id: r1Id,
        rank1_winner_name: r1Name,
        updated_at: nowIso,
      },
      message: 'Giro iniciado localmente.',
    };
  }

  try {
    const updatePayload = {
      status: 'girando',
      spin_started_at: nowIso,
      participants: compactParticipants,
      winner_id: String(picked.id || ''),
      winner_name: String(picked.nombre || picked.name || 'Socio'),
      winner_folio: String(picked.folio || picked.huellaId || picked.id || ''),
      winner_index: winnerIdx,
      rank1_winner_id: r1Id,
      rank1_winner_name: r1Name,
      updated_at: nowIso,
    };
    let { data, error } = await client
      .from('streak_roulettes')
      .update(updatePayload)
      .eq('id', roulette.id)
      .in('status', ['activa', 'programada'])
      .select()
      .maybeSingle();

    if (
      error &&
      (error.code === 'PGRST204' || /rank1_winner_id|rank1_winner_name/i.test(error.message || ''))
    ) {
      const {
        rank1_winner_id: _omitR1Id,
        rank1_winner_name: _omitR1Name,
        ...legacyPayload
      } = updatePayload;
      const retry = await client
        .from('streak_roulettes')
        .update(legacyPayload)
        .eq('id', roulette.id)
        .in('status', ['activa', 'programada'])
        .select()
        .maybeSingle();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      return { ok: false, message: error.message };
    }
    if (!data) {
      const latest = await fetchStreakRoulettesFromCloud(gymId);
      const found = (latest.roulettes || []).find((r) => r.id === roulette.id) || null;
      return {
        ok: Boolean(found),
        roulette: found,
        message: 'La ruleta ya inició giro en otro dispositivo.',
      };
    }
    return {
      ok: true,
      roulette: {
        ...data,
        rank1_winner_id: data.rank1_winner_id || r1Id,
        rank1_winner_name: data.rank1_winner_name || r1Name,
      },
      message: 'Giro en vivo iniciado.',
    };
  } catch (err: any) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Error iniciando giro.',
    };
  }
}

export async function closeSeasonAndIssueRewardsRpc({
  gymId = 'default',
  seasonCode,
  rouletteId = null,
  rank1MemberId = null,
  top10Members = [],
  rewardLabel = 'Vale de Proteína — Top 10 Temporada',
}: {
  gymId?: string;
  seasonCode: string;
  rouletteId?: string | null;
  rank1MemberId?: string | null;
  top10Members?: Array<{ id: string; name: string; streak: number }>;
  rewardLabel?: string;
}): Promise<{
  ok: boolean;
  data?: Record<string, any> | null;
  errorCode?: string;
  message?: string;
}> {
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, errorCode: 'NO_SUPABASE_CLIENT', message: 'Supabase no configurado.' };
  }
  try {
    const { data, error } = await client.rpc('rpc_close_season_and_issue_rewards', {
      p_gym_id: resolveCanonicalGymId(gymId),
      p_season_code: String(seasonCode || 'T01').trim().toUpperCase(),
      p_roulette_id: rouletteId && isValidUuid(rouletteId) ? String(rouletteId) : null,
      p_rank1_member_id: rank1MemberId ? String(rank1MemberId) : null,
      p_top10_members: Array.isArray(top10Members) ? top10Members : [],
      p_reward_label: String(rewardLabel || 'Vale de Proteína — Top 10 Temporada').trim(),
    });
    if (error) {
      return { ok: false, errorCode: error.code, message: error.message };
    }
    const row = Array.isArray(data) ? data[0] : data;
    return { ok: true, data: row && typeof row === 'object' ? row : null };
  } catch (err: any) {
    return {
      ok: false,
      errorCode: err?.code || 'NETWORK_ERROR',
      message: err instanceof Error ? err.message : 'Error cerrando temporada en Supabase.',
    };
  }
}

export async function fetchSeasonVouchersFromCloud(
  gymId = 'default',
  seasonCode: string | null = null
): Promise<{
  ok: boolean;
  vouchers: Record<string, any>[];
  message?: string;
}> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, vouchers: [] };
  const canonicalGymId = resolveCanonicalGymId(gymId);
  try {
    let query = client
      .from('season_reward_vouchers')
      .select('*')
      .eq('gym_id', canonicalGymId);
    if (seasonCode && String(seasonCode).trim()) {
      query = query.eq('season_code', String(seasonCode).trim().toUpperCase());
    }
    const { data, error } = await query
      .order('created_at', { ascending: false })
      .order('rank_position', { ascending: true })
      .limit(500);
    if (error) {
      return { ok: false, vouchers: [], message: error.message };
    }
    return { ok: true, vouchers: Array.isArray(data) ? data : [] };
  } catch (err: any) {
    return {
      ok: false,
      vouchers: [],
      message: err instanceof Error ? err.message : 'Error cargando vales de temporada.',
    };
  }
}

export async function fetchMemberSeasonVouchersFromCloud(
  gymId = 'default',
  memberId: string
): Promise<{
  ok: boolean;
  vouchers: Record<string, any>[];
  message?: string;
}> {
  const client = getSupabaseClient();
  if (!client || !memberId) return { ok: false, vouchers: [] };
  const canonicalGymId = resolveCanonicalGymId(gymId);
  try {
    const { data, error } = await client
      .from('season_reward_vouchers')
      .select('*')
      .eq('gym_id', canonicalGymId)
      .eq('member_id', String(memberId))
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) {
      return { ok: false, vouchers: [], message: error.message };
    }
    return { ok: true, vouchers: Array.isArray(data) ? data : [] };
  } catch (err: any) {
    return {
      ok: false,
      vouchers: [],
      message: err instanceof Error ? err.message : 'Error cargando vales del socio.',
    };
  }
}

export async function redeemSeasonVoucherInCloud({
  gymId = 'default',
  voucherId,
  deliveredBy = 'Recepción',
}: {
  gymId?: string;
  voucherId: string;
  deliveredBy?: string;
}): Promise<{
  ok: boolean;
  data?: Record<string, any> | null;
  message?: string;
}> {
  const cleanId = String(voucherId || '').trim();
  if (!isValidUuid(cleanId)) {
    return { ok: false, message: 'ID de vale inválido.' };
  }
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, message: 'Supabase no configurado.' };
  }
  try {
    const { data, error } = await client.rpc('rpc_redeem_season_voucher', {
      p_gym_id: resolveCanonicalGymId(gymId),
      p_voucher_id: cleanId,
      p_delivered_by: String(deliveredBy || 'Recepción').trim() || 'Recepción',
    });
    if (error) {
      return { ok: false, message: error.message };
    }
    const row = Array.isArray(data) ? data[0] : data;
    return {
      ok: true,
      data: row && typeof row === 'object' ? row : null,
      message: 'Vale entregado y marcado como canjeado ✓',
    };
  } catch (err: any) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Error canjeando vale en Supabase.',
    };
  }
}

export async function closeSeasonAndCrownChampionInCloud({
  roulette,
  top100Participants = [],
  rank1Member = null,
  gymId = 'default',
  gymConfig = {},
}: {
  roulette: Record<string, any>;
  top100Participants?: Record<string, any>[];
  rank1Member?: Record<string, any> | null;
  gymId?: string;
  gymConfig?: Record<string, any>;
}): Promise<{
  ok: boolean;
  roulette?: Record<string, any> | null;
  updatedRank1Member?: Record<string, any> | null;
  message: string;
}> {
  const safeTop100 = (Array.isArray(top100Participants) ? top100Participants : []).slice(0, 10);
  if (safeTop100.length === 0) {
    return { ok: false, message: 'No hay socios clasificados en el Top 10 para cerrar temporada.' };
  }

  const seasonCode = String(roulette?.season_label || 'T01').trim().toUpperCase() || 'T01';
  const top10Members = safeTop100.slice(0, 10).map((p: any) => ({
    id: String(p?.id || ''),
    name: String(p?.nombre || p?.name || 'Socio').trim(),
    streak: Number(p?.streak ?? p?.rachaActual ?? 0) || 0,
  }));
  const resolvedRank1Id = rank1Member?.id
    ? String(rank1Member.id)
    : safeTop100[0]?.id
    ? String(safeTop100[0].id)
    : null;

  let updatedRank1Member: Record<string, any> | null = null;

  if (getSupabaseClient()) {
    const closeRpcRes = await closeSeasonAndIssueRewardsRpc({
      gymId,
      seasonCode,
      rouletteId: roulette?.id || null,
      rank1MemberId: resolvedRank1Id,
      top10Members,
      rewardLabel: 'Vale de Proteína — Top 10 Temporada',
    });
    if (!closeRpcRes.ok && closeRpcRes.errorCode && closeRpcRes.errorCode !== 'PGRST202' && closeRpcRes.errorCode !== '42883') {
      return {
        ok: false,
        message: closeRpcRes.message || 'No se pudo cerrar la temporada en Supabase.',
      };
    }
  }

  if (rank1Member?.id) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const curExpiryRaw = String(rank1Member.fechaVencimiento || rank1Member.expiry_date || '').slice(0, 10);
    const curExpiryMs = curExpiryRaw ? Date.parse(`${curExpiryRaw}T00:00:00`) : NaN;
    const baseMs = Number.isFinite(curExpiryMs) && curExpiryMs > today.getTime() ? curExpiryMs : today.getTime();
    const nextExpiry = new Date(baseMs + 30 * 86400000);
    const nextExpiryIso = `${nextExpiry.getFullYear()}-${String(nextExpiry.getMonth() + 1).padStart(
      2,
      '0'
    )}-${String(nextExpiry.getDate()).padStart(2, '0')}`;

    const prevSeasons = Array.isArray(rank1Member.champion_seasons || rank1Member.championSeasons)
      ? rank1Member.champion_seasons || rank1Member.championSeasons
      : [];
    const mergedSeasons = Array.from(
      new Set([
        ...prevSeasons.map((s: any) => String(s || '').trim().toUpperCase()).filter(Boolean),
        seasonCode,
      ])
    );

    const prevSkins = Array.isArray(rank1Member.unlocked_skins) ? rank1Member.unlocked_skins : [];
    const mergedSkins = Array.from(new Set([...prevSkins, 'gold_champion']));

    const prevRec =
      rank1Member.recommendations && typeof rank1Member.recommendations === 'object'
        ? rank1Member.recommendations
        : {};

    updatedRank1Member = {
      ...rank1Member,
      expiry_date: nextExpiryIso,
      fechaVencimiento: nextExpiryIso,
      status: 'active',
      estado: 'Activo',
      champion_seasons: mergedSeasons,
      championSeasons: mergedSeasons,
      unlocked_skins: mergedSkins,
      active_skin: rank1Member.active_skin || 'gold_champion',
      recommendations: {
        ...prevRec,
        champion_seasons: mergedSeasons,
      },
    };
  }

  const spinRes = await spinStreakRouletteInCloud({
    roulette,
    eligibleParticipants: safeTop100,
    rank1Winner: updatedRank1Member || safeTop100[0],
    gymId,
  });

  if (!spinRes.ok) {
    return {
      ok: false,
      updatedRank1Member,
      message: spinRes.message || 'No se pudo ejecutar el sorteo del Top 10.',
    };
  }

  return {
    ok: true,
    roulette: spinRes.roulette,
    updatedRank1Member,
    message: updatedRank1Member
      ? `Temporada ${seasonCode} cerrada: #1 ${updatedRank1Member.nombre || updatedRank1Member.name} recibió mes gratis + corona dorada y se sorteó el premio en Top 10.`
      : `Temporada ${seasonCode} cerrada y sorteo ejecutado entre Top 10.`,
  };
}

/**
 * Reinicia únicamente `streak = 0` para los socios del gimnasio activo al iniciar una nueva temporada,
 * sin alterar `best_streak`, `last_checkin`, `last_workout_completed_at` ni `checkins`.
 */
export async function resetSeasonStreaksInCloud(
  gymId = 'default'
): Promise<{ ok: boolean; updatedCount?: number; message: string }> {
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, message: 'Supabase no configurado.' };
  }
  const effectiveGymId = resolveCloudGymFilterId(gymId || 'default');
  try {
    const { data, error } = await client
      .from('members')
      .update({ streak: 0 })
      .eq('gym_id', effectiveGymId)
      .is('deleted_at', null)
      .select('id');

    if (error) {
      return {
        ok: false,
        message: `Error al reiniciar rachas en Supabase (RLS/Permisos): ${error.message}`,
      };
    }
    if (!Array.isArray(data)) {
      return {
        ok: false,
        message: 'Supabase no devolvió confirmación al reiniciar rachas.',
      };
    }
    return {
      ok: true,
      updatedCount: data.length,
      message: `Rachas reiniciadas a 0 para ${data.length} socio(s) sin alterar su historial ni best_streak.`,
    };
  } catch (err: any) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Error inesperado al reiniciar rachas.',
    };
  }
}

export async function finalizeStreakRouletteSpinInCloud({
  rouletteId,
  gymId = 'default',
}: {
  rouletteId: string;
  gymId?: string;
}): Promise<{ ok: boolean; activatedNextId?: string; message?: string }> {
  const client = getSupabaseClient();
  if (!client || !rouletteId) return { ok: false };
  const nowIso = new Date().toISOString();
  const effectiveGymId = resolveCloudGymFilterId(gymId);

  try {
    await client
      .from('streak_roulettes')
      .update({ status: 'finalizada', updated_at: nowIso })
      .eq('id', rouletteId)
      .eq('status', 'girando');

    // Activar automáticamente la siguiente ruleta 'programada' en cola
    const { data: queuedRows } = await client
      .from('streak_roulettes')
      .select('*')
      .eq('gym_id', effectiveGymId)
      .eq('status', 'programada')
      .neq('id', rouletteId)
      .order('scheduled_at', { ascending: true })
      .limit(1);

    const nextQueued = Array.isArray(queuedRows) && queuedRows.length > 0 ? queuedRows[0] : null;
    if (nextQueued?.id) {
      await client
        .from('streak_roulettes')
        .update({ status: 'activa', updated_at: nowIso })
        .eq('id', nextQueued.id)
        .eq('status', 'programada');
      return { ok: true, activatedNextId: nextQueued.id };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, message: err instanceof Error ? err.message : 'Error finalizando giro.' };
  }
}

export async function markRoulettePrizeDeliveredInCloud({
  rouletteId,
  delivered = true,
  gymId,
}: {
  rouletteId: string;
  delivered?: boolean;
  gymId?: string;
}): Promise<{ ok: boolean; message?: string }> {
  const client = getSupabaseClient();
  if (!client || !rouletteId) return { ok: false };
  const nowIso = new Date().toISOString();
  try {
    let query = client
      .from('streak_roulettes')
      .update({
        prize_delivered: Boolean(delivered),
        delivered_at: delivered ? nowIso : null,
        updated_at: nowIso,
      })
      .eq('id', rouletteId);
    if (gymId) {
      query = query.eq('gym_id', resolveCloudGymFilterId(gymId));
    }
    const { error } = await query;
    if (error) return { ok: false, message: error.message };
    return { ok: true };
  } catch (err: any) {
    return { ok: false, message: err instanceof Error ? err.message : 'Error actualizando entrega.' };
  }
}

export async function deleteStreakRouletteInCloud(
  id: string,
  gymId?: string
): Promise<{ ok: boolean }> {
  const client = getSupabaseClient();
  if (!client || !id) return { ok: false };
  try {
    let query = client.from('streak_roulettes').delete().eq('id', id);
    if (gymId) {
      query = query.eq('gym_id', resolveCloudGymFilterId(gymId));
    }
    const { error } = await query;
    return { ok: !error };
  } catch {
    return { ok: false };
  }
}

export async function fetchGymExpensesFromCloud(gymId = 'default'): Promise<{
  ok: boolean;
  expenses: Record<string, any>[];
  errorCode?: string;
  message?: string;
}> {
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, expenses: [], errorCode: 'NO_SUPABASE_CLIENT', message: 'Supabase no configurado.' };
  }
  const canonicalGymId = resolveCanonicalGymId(gymId);
  try {
    let { data, error } = await client
      .from('gym_expenses')
      .select('*')
      .eq('gym_id', canonicalGymId)
      .eq('is_cancelled', false)
      .order('expense_date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(2000);
    if (
      error &&
      (error.code === 'PGRST204' || error.code === '42703' || /is_cancelled/i.test(error.message || ''))
    ) {
      const retry = await client
        .from('gym_expenses')
        .select('*')
        .eq('gym_id', canonicalGymId)
        .order('expense_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(2000);
      data = retry.data;
      error = retry.error;
    }
    if (error) {
      return {
        ok: error.code === '42P01' || error.code === 'PGRST205',
        expenses: [],
        errorCode: error.code,
        message: error.message,
      };
    }
    return {
      ok: true,
      expenses: Array.isArray(data) ? data.filter((e: any) => e?.is_cancelled !== true) : [],
    };
  } catch (err: any) {
    return {
      ok: false,
      expenses: [],
      message: err instanceof Error ? err.message : 'Error consultando gastos operativos.',
    };
  }
}

export async function upsertGymExpenseInCloud(
  expense: Record<string, any>,
  gymId = 'default'
): Promise<{
  ok: boolean;
  expense?: Record<string, any> | null;
  errorCode?: string;
  isNetworkError?: boolean;
  message: string;
}> {
  const client = getSupabaseClient();
  const nowIso = new Date().toISOString();
  const mexToday = getMexicoDateTimeParts(nowIso).fecha;
  const canonicalGymId = resolveCanonicalGymId(expense?.gym_id || gymId || 'default');
  const row = {
    id: ensureValidUuid(expense?.id),
    gym_id: canonicalGymId,
    category: normalizeCloudExpenseCategory(expense?.category),
    concept: String(expense?.concept || '').trim(),
    amount: Math.max(0, Number(expense?.amount) || 0),
    expense_date: String(expense?.expense_date || mexToday).slice(0, 10),
    payment_method: String(expense?.payment_method || 'efectivo_caja').trim(),
    is_recurring: Boolean(expense?.is_recurring),
    shift: String(expense?.shift || 'Matutino').trim(),
    operator_name: String(expense?.operator_name || '').trim(),
    notes: String(expense?.notes || '').trim(),
    created_at: expense?.created_at || nowIso,
    updated_at: nowIso,
  };
  if (!client) {
    return { ok: true, expense: row, message: 'Gasto guardado localmente.' };
  }
  try {
    let { data, error } = await client
      .from('gym_expenses')
      .upsert(row, { onConflict: 'id' })
      .select()
      .single();
    if (
      error &&
      (error.code === 'PGRST204' || /payment_method|shift|operator_name/i.test(error.message || ''))
    ) {
      const {
        payment_method: _omitPm,
        shift: _omitSh,
        operator_name: _omitOp,
        ...legacyRow
      } = row as any;
      const retry = await client
        .from('gym_expenses')
        .upsert(legacyRow, { onConflict: 'id' })
        .select()
        .single();
      data = retry.data ? { ...retry.data, payment_method: row.payment_method } : row;
      error = retry.error;
    }
    if (error) {
      const missingTable =
        error.code === '42P01' ||
        error.code === 'PGRST205' ||
        /relation .*gym_expenses.* does not exist/i.test(error.message || '');
      if (missingTable) {
        return { ok: true, expense: row, message: 'Gasto guardado localmente (pendiente tabla SQL).' };
      }
      return {
        ok: false,
        errorCode: error.code || 'EXPENSE_UPSERT_ERROR',
        isNetworkError: isNetworkFailureError(error.code, error.message),
        message: error.message,
      };
    }
    return { ok: true, expense: data || row, message: 'Gasto operativo guardado en la nube.' };
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : 'Error guardando gasto operativo.';
    return {
      ok: false,
      errorCode: err?.code || 'NETWORK_ERROR',
      isNetworkError: isNetworkFailureError(err?.code, msg),
      message: msg,
    };
  }
}

export async function upsertGymExpensesBatchInCloud(
  expenses: Record<string, any>[] = [],
  gymId = 'default'
): Promise<{
  ok: boolean;
  expenses?: Record<string, any>[];
  message: string;
}> {
  const safeList = Array.isArray(expenses) ? expenses.filter((e) => e && e.concept) : [];
  if (safeList.length === 0) return { ok: true, expenses: [], message: 'Sin gastos para clonar.' };
  const nowIso = new Date().toISOString();
  const mexToday = getMexicoDateTimeParts(nowIso).fecha;
  const rows = safeList.map((expense) => ({
    id: ensureValidUuid(expense?.id),
    gym_id: resolveCanonicalGymId(expense?.gym_id || gymId || 'default'),
    category: normalizeCloudExpenseCategory(expense?.category),
    concept: String(expense?.concept || '').trim(),
    amount: Math.max(0, Number(expense?.amount) || 0),
    expense_date: String(expense?.expense_date || mexToday).slice(0, 10),
    payment_method: String(expense?.payment_method || 'efectivo_caja').trim(),
    is_recurring: Boolean(expense?.is_recurring),
    shift: String(expense?.shift || 'Matutino').trim(),
    operator_name: String(expense?.operator_name || '').trim(),
    notes: String(expense?.notes || '').trim(),
    created_at: expense?.created_at || nowIso,
    updated_at: nowIso,
  }));
  const client = getSupabaseClient();
  if (!client) {
    return { ok: true, expenses: rows, message: 'Gastos fijos clonados localmente.' };
  }
  try {
    let { data, error } = await client
      .from('gym_expenses')
      .upsert(rows, { onConflict: 'id' })
      .select();
    if (
      error &&
      (error.code === 'PGRST204' || /payment_method|shift|operator_name/i.test(error.message || ''))
    ) {
      const legacyRows = rows.map(
        ({ payment_method: _p, shift: _s, operator_name: _o, ...rest }) => rest
      );
      const retry = await client.from('gym_expenses').upsert(legacyRows, { onConflict: 'id' }).select();
      data = retry.data;
      error = retry.error;
    }
    if (error) {
      const missingTable = error.code === '42P01' || error.code === 'PGRST205';
      if (missingTable) {
        return { ok: true, expenses: rows, message: 'Gastos fijos clonados localmente.' };
      }
      return { ok: false, message: error.message };
    }
    return { ok: true, expenses: Array.isArray(data) ? data : rows, message: 'Gastos fijos clonados en la nube.' };
  } catch (err: any) {
    return { ok: false, message: err instanceof Error ? err.message : 'Error clonando gastos.' };
  }
}

export async function deleteGymExpenseInCloud(
  id: string,
  gymId = 'default',
  cancelledBy = 'Admin'
): Promise<{ ok: boolean; errorCode?: string; isNetworkError?: boolean; message?: string }> {
  const client = getSupabaseClient();
  const cleanId = String(id || '').trim();
  if (!client || !cleanId) return { ok: false };
  if (!isValidUuid(cleanId)) {
    return { ok: true, message: 'Gasto local eliminado.' };
  }
  const canonicalGymId = resolveCanonicalGymId(gymId);
  try {
    const { error } = await client.rpc('rpc_cancel_gym_expense', {
      p_gym_id: canonicalGymId,
      p_expense_id: cleanId,
      p_cancelled_by: String(cancelledBy || 'Admin').trim() || 'Admin',
    });
    if (error) {
      const missingRpc =
        error.code === 'PGRST202' ||
        error.code === '42883' ||
        /could not find the function|does not exist/i.test(error.message || '');
      if (missingRpc) {
        const soft = await client
          .from('gym_expenses')
          .update({ is_cancelled: true })
          .eq('id', cleanId)
          .eq('gym_id', canonicalGymId);
        return { ok: !soft.error, message: soft.error?.message };
      }
      return {
        ok: false,
        errorCode: error.code,
        isNetworkError: isNetworkFailureError(error.code, error.message),
        message: error.message,
      };
    }
    return { ok: true, message: 'Gasto cancelado en Supabase ✓' };
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : 'Error cancelando gasto.';
    return { ok: false, isNetworkError: isNetworkFailureError(err?.code, msg), message: msg };
  }
}

export async function openCashShiftInCloud({
  gymId = 'default',
  openedByName = 'Recepción',
  openedByRole = 'Staff',
  openedById = null,
  shiftLabel = 'Matutino',
  openingAmount = 0,
  shiftId,
}: {
  gymId?: string;
  openedByName?: string;
  openedByRole?: string;
  openedById?: string | null;
  shiftLabel?: string;
  openingAmount?: number;
  shiftId?: string | null;
}): Promise<{
  ok: boolean;
  shiftId: string;
  shift?: Record<string, any> | null;
  errorCode?: string;
  isNetworkError?: boolean;
  message: string;
}> {
  const resolvedShiftId = ensureValidUuid(shiftId);
  const canonicalGymId = resolveCanonicalGymId(gymId);
  const client = getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      shiftId: resolvedShiftId,
      errorCode: 'NO_SUPABASE_CLIENT',
      isNetworkError: true,
      message: 'Supabase no configurado.',
    };
  }
  try {
    const { data, error } = await client.rpc('rpc_open_cash_shift', {
      p_shift_id: resolvedShiftId,
      p_gym_id: canonicalGymId,
      p_opened_by_name: String(openedByName || 'Recepción').trim(),
      p_opened_by_role: String(openedByRole || 'Staff').trim(),
      p_opened_by_id: openedById ? String(openedById) : null,
      p_shift_label: String(shiftLabel || 'Matutino').trim(),
      p_opening_amount: Math.max(0, Number(openingAmount) || 0),
    });
    if (error) {
      return {
        ok: false,
        shiftId: resolvedShiftId,
        errorCode: error.code || 'RPC_OPEN_SHIFT_ERROR',
        isNetworkError: isNetworkFailureError(error.code, error.message),
        message: error.message,
      };
    }
    const row = Array.isArray(data) ? data[0] : data;
    const returnedId =
      typeof row === 'string' && isValidUuid(row)
        ? row
        : row && typeof row === 'object' && isValidUuid(row.id || row.shift_id)
        ? String(row.id || row.shift_id)
        : resolvedShiftId;
    return {
      ok: true,
      shiftId: returnedId,
      shift: row && typeof row === 'object' ? row : { id: returnedId },
      message: 'Turno abierto en cash_shifts ✓',
    };
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : 'Error abriendo turno en Supabase.';
    return {
      ok: false,
      shiftId: resolvedShiftId,
      errorCode: err?.code || 'NETWORK_ERROR',
      isNetworkError: isNetworkFailureError(err?.code, msg),
      message: msg,
    };
  }
}

export async function closeCashShiftInCloud({
  gymId = 'default',
  shiftId = null,
  closingAmount = null,
  closedByName = 'Recepción',
  waterCountRemaining = null,
  closedWithoutCount = false,
  notes = '',
  summaryJson = {},
}: {
  gymId?: string;
  shiftId?: string | null;
  closingAmount?: number | null;
  closedByName?: string;
  waterCountRemaining?: number | null;
  closedWithoutCount?: boolean;
  notes?: string;
  summaryJson?: Record<string, any>;
}): Promise<{
  ok: boolean;
  shift?: Record<string, any> | null;
  errorCode?: string;
  isNetworkError?: boolean;
  message: string;
}> {
  const canonicalGymId = resolveCanonicalGymId(gymId);
  const client = getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      errorCode: 'NO_SUPABASE_CLIENT',
      isNetworkError: true,
      message: 'Supabase no configurado.',
    };
  }
  try {
    const { data, error } = await client.rpc('rpc_close_cash_shift', {
      p_gym_id: canonicalGymId,
      p_shift_id: shiftId && isValidUuid(shiftId) ? String(shiftId) : null,
      p_closing_amount:
        closingAmount === null || closingAmount === undefined ? null : Math.max(0, Number(closingAmount) || 0),
      p_closed_by_name: String(closedByName || 'Recepción').trim(),
      p_water_count_remaining:
        waterCountRemaining === null || waterCountRemaining === undefined
          ? null
          : Math.max(0, Math.round(Number(waterCountRemaining) || 0)),
      p_closed_without_count: Boolean(closedWithoutCount),
      p_notes: String(notes || '').trim(),
      p_summary_json: summaryJson && typeof summaryJson === 'object' ? summaryJson : {},
    });
    if (error) {
      return {
        ok: false,
        errorCode: error.code || 'RPC_CLOSE_SHIFT_ERROR',
        isNetworkError: isNetworkFailureError(error.code, error.message),
        message: error.message,
      };
    }
    const row = Array.isArray(data) ? data[0] : data;
    return {
      ok: true,
      shift: row && typeof row === 'object' ? row : null,
      message: 'Corte de turno guardado en cash_shifts ✓',
    };
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : 'Error cerrando turno en Supabase.';
    return {
      ok: false,
      errorCode: err?.code || 'NETWORK_ERROR',
      isNetworkError: isNetworkFailureError(err?.code, msg),
      message: msg,
    };
  }
}

function mapCloudCashShiftToCut(row: Record<string, any>, canonicalGymId: string) {
  const rawSummary =
    row?.summary_json && typeof row.summary_json === 'object'
      ? row.summary_json
      : typeof row?.summary_json === 'string'
      ? (() => {
          try {
            return JSON.parse(row.summary_json);
          } catch {
            return {};
          }
        })()
      : {};
  const mexParts = getMexicoDateTimeParts(row.closed_at || row.opened_at || new Date().toISOString());
  const turno = String(rawSummary.turno || row.shift_label || 'Matutino');
  const fechaISO = String(rawSummary.fechaISO || mexParts.fecha);
  const horaCierre = String(rawSummary.horaCierre || mexParts.hora);
  return {
    ...rawSummary,
    id: String(row.id),
    cloudShiftId: String(row.id),
    gym_id: row.gym_id || canonicalGymId,
    fechaISO,
    horaCierre,
    fecha: rawSummary.fecha || `${fechaISO} · Cierre ${horaCierre} · ${turno}`,
    turno,
    fondoInicialMXN: Number(rawSummary.fondoInicialMXN ?? row.opening_amount ?? 0) || 0,
    trabajadorNombre: String(
      rawSummary.trabajadorNombre || row.closed_by_name || row.opened_by_name || 'Recepción'
    ),
    trabajadorRol: String(rawSummary.trabajadorRol || row.opened_by_role || 'Staff'),
    membresiasMXN: Number(rawSummary.membresiasMXN ?? 0) || 0,
    mostradorMXN: Number(rawSummary.mostradorMXN ?? 0) || 0,
    gastosMXN: Number(rawSummary.gastosMXN ?? 0) || 0,
    netoMXN: Number(rawSummary.netoMXN ?? row.closing_amount ?? 0) || 0,
    porMetodo: rawSummary.porMetodo || {
      Efectivo: Number(rawSummary.netoMXN ?? row.closing_amount ?? 0) || 0,
      Transferencia: 0,
      Tarjeta: 0,
    },
    detalles: Array.isArray(rawSummary.detalles) ? rawSummary.detalles : [],
    movimientos: Number(rawSummary.movimientos ?? (Array.isArray(rawSummary.detalles) ? rawSummary.detalles.length : 0)) || 0,
    efectivoContadoMXN:
      rawSummary.efectivoContadoMXN !== undefined
        ? rawSummary.efectivoContadoMXN
        : row.closing_amount ?? null,
    aguasFisicasCierre:
      rawSummary.aguasFisicasCierre !== undefined
        ? rawSummary.aguasFisicasCierre
        : row.water_count_remaining ?? null,
    cierreSinConteoFinal: Boolean(rawSummary.cierreSinConteoFinal ?? row.closed_without_count),
    notaAjuste: rawSummary.notaAjuste ?? row.notes ?? '',
  };
}

export async function fetchCashShiftsFromCloud(
  gymId = 'default',
  limit = 60
): Promise<{
  ok: boolean;
  shifts: Record<string, any>[];
  closedCuts: Record<string, any>[];
  openShift: Record<string, any> | null;
}> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, shifts: [], closedCuts: [], openShift: null };
  const canonicalGymId = resolveCanonicalGymId(gymId);
  try {
    const { data, error } = await client
      .from('cash_shifts')
      .select('*')
      .eq('gym_id', canonicalGymId)
      .order('opened_at', { ascending: false })
      .limit(limit);
    if (error || !Array.isArray(data)) {
      return { ok: false, shifts: [], closedCuts: [], openShift: null };
    }
    const openShift =
      data.find((r: any) => r && (r.status === 'open' || !r.closed_at)) || null;
    const closedRows = data.filter((r: any) => r && (r.status === 'closed' || Boolean(r.closed_at)));
    const closedCuts = closedRows.map((r: any) => mapCloudCashShiftToCut(r, canonicalGymId));
    return {
      ok: true,
      shifts: data,
      closedCuts,
      openShift,
    };
  } catch {
    return { ok: false, shifts: [], closedCuts: [], openShift: null };
  }
}

export function subscribeRealtimeStreakRoulettes(
  gymId: string,
  onRemoteRoulettesChange: (payload: any) => void
): () => void {
  const client = getSupabaseClient();
  if (!client) return () => {};
  const effectiveGymId = resolveCloudGymFilterId(gymId);
  try {
    const channel = client
      .channel(`jso-roulettes-${effectiveGymId}-${Math.random().toString(16).slice(2, 6)}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'streak_roulettes',
          filter: `gym_id=eq.${effectiveGymId}`,
        },
        (payload: any) => {
          onRemoteRoulettesChange(payload);
        }
      )
      .subscribe();
    return () => {
      try {
        client.removeChannel(channel);
      } catch {
        // ignore
      }
    };
  } catch {
    return () => {};
  }
}

export async function fetchMemberFingerprintsFromCloud(
  gymId = 'default'
): Promise<{ ok: boolean; fingerprints: Record<string, any>[] }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, fingerprints: [] };
  const effectiveGymId = resolveCloudGymFilterId(gymId);
  try {
    const { data, error } = await client
      .from('member_fingerprints')
      .select('*')
      .eq('gym_id', effectiveGymId)
      .order('created_at', { ascending: false })
      .limit(10000);
    if (error) {
      return { ok: error.code === '42P01' || error.code === 'PGRST205', fingerprints: [] };
    }
    return {
      ok: true,
      fingerprints: Array.isArray(data) ? data : [],
    };
  } catch {
    return { ok: false, fingerprints: [] };
  }
}

/**
 * Descarga las tablas reales de Supabase aisladas estrictamente por `gym_id`:
 * `public.members`, `public.member_fingerprints`, `public.checkins`, `public.announcements` y `public.gyms`.
 */
export async function pullGymDataFromCloud(
  gymId = 'default',
  options: { slug?: string } = {}
): Promise<{
  ok: boolean;
  errorCode?: string;
  isNetworkError?: boolean;
  message?: string;
  count?: number;
  gymRecord?: Record<string, any> | null;
  branding?: Record<string, any> | null;
  members?: Record<string, any>[];
  membersAuthBlocked?: boolean;
  memberFingerprints?: Record<string, any>[];
  streakRoulettes?: Record<string, any>[];
  gymExpenses?: Record<string, any>[];
  accessLogs?: Record<string, any>[];
  announcements?: Record<string, any>[];
  coachRequests?: Record<string, any>[];
  coaches?: Record<string, any>[];
  machines?: Record<string, any>[];
  gymExercises?: Record<string, any>[];
  products?: Record<string, any>[];
  productsSyncedFromCloud?: boolean;
  shiftHistory?: Record<string, any>[];
  openCashShift?: Record<string, any> | null;
  memberRoutines?: Record<string, any>[];
} | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const effectiveGymId = resolveCloudGymFilterId(gymId);

  try {
    const gymLookupKey = options.slug || effectiveGymId;
    const [
      membersRes,
      checkinsRes,
      announcementsRes,
      gymLookupRes,
      gymBrandingRes,
      coachReqRes,
      coachesRes,
      gymMachinesRes,
      memberRoutinesRes,
      memberFingerprintsRes,
      streakRoulettesRes,
      gymExpensesRes,
      gymExercisesRes,
      productsRes,
      cashShiftsRes,
    ] = await Promise.all([
        client
          .from('members')
          .select('*')
          .eq('gym_id', effectiveGymId)
          .is('deleted_at', null)
          .order('updated_at', { ascending: false })
          .limit(2000),
        client
          .from('checkins')
          .select('*')
          .eq('gym_id', effectiveGymId)
          .order('created_at', { ascending: false })
          .limit(250),
        fetchAnnouncementsFromCloud(effectiveGymId),
        resolveGymBySlugOrIdFromCloud(gymLookupKey),
        fetchGymBrandingFromCloud(effectiveGymId),
        fetchCoachRequestsFromCloud(effectiveGymId),
        fetchCoachesFromCloud(effectiveGymId, { includePinStatus: true }),
        fetchGymMachinesFromCloud(effectiveGymId),
        fetchMemberRoutinesFromCloud(effectiveGymId),
        fetchMemberFingerprintsFromCloud(effectiveGymId),
        fetchStreakRoulettesFromCloud(effectiveGymId),
        fetchGymExpensesFromCloud(effectiveGymId),
        fetchGymExercisesFromCloud(effectiveGymId),
        fetchProductsFromCloud(effectiveGymId),
        fetchCashShiftsFromCloud(effectiveGymId),
      ]);

    if (membersRes.error) {
      const code = membersRes.error.code || 'SUPABASE_READ_ERROR';
      lastCloudSyncError = `[${code}] ${membersRes.error.message}`;
      return {
        ok: false,
        errorCode: code,
        isNetworkError: isNetworkFailureError(code, membersRes.error.message),
        message: membersRes.error.message,
      };
    }

    let rawMembers = Array.isArray(membersRes.data) ? membersRes.data : [];
    // Compatibilidad exclusiva de sede raíz ('default') con registros semilla legacy 'gym-centro-01'
    if (rawMembers.length === 0 && effectiveGymId === 'default') {
      const legacyMembersRes = await client
        .from('members')
        .select('*')
        .eq('gym_id', DEFAULT_GYM_ID)
        .is('deleted_at', null)
        .order('updated_at', { ascending: false })
        .limit(2000);
      if (!legacyMembersRes.error && Array.isArray(legacyMembersRes.data)) {
        rawMembers = legacyMembersRes.data;
      }
    }

    const membersAuthBlocked =
      rawMembers.length === 0 ? !(await hasStaffCloudSupabaseSession(client)) : false;

    const extraFingerprints = Array.isArray(memberFingerprintsRes?.fingerprints)
      ? memberFingerprintsRes.fingerprints
      : [];
    const fpsByMemberId = new Map<string, Record<string, any>[]>();
    for (const fp of extraFingerprints) {
      if (!fp || !fp.member_id || !fp.fingerprint_template) continue;
      const mid = String(fp.member_id).trim();
      const bucket = fpsByMemberId.get(mid) || [];
      bucket.push(fp);
      fpsByMemberId.set(mid, bucket);
    }

    const hydratedMembers = rawMembers.map((row: Record<string, any>) =>
      hydrateMemberFromSupabaseRow({
        ...row,
        memberFingerprints: fpsByMemberId.get(String(row.id || '').trim()) || [],
      })
    );

    const accessLogs =
      !checkinsRes.error && Array.isArray(checkinsRes.data)
        ? checkinsRes.data.map((c: any) => mapCheckinRowToPortalLog(c, effectiveGymId))
        : [];

    const announcements =
      announcementsRes?.ok && Array.isArray(announcementsRes.announcements)
        ? announcementsRes.announcements
        : [];

    lastCloudSyncAt = new Date().toISOString();
    lastCloudSyncError = '';

    return {
      ok: true,
      ...(membersAuthBlocked
        ? {
            membersAuthBlocked: true,
            message:
              'Sesión local sin permiso nube (0 socios visibles por RLS). Inicia sesión con Correo o perfil en la nube.',
          }
        : {
            membersAuthBlocked: false,
            count: hydratedMembers.length,
            members: hydratedMembers,
            message: `✅ Sincronizado en la nube: ${hydratedMembers.length} socios`,
          }),
      gymRecord: gymLookupRes?.gym || null,
      branding: gymBrandingRes?.branding || null,
      memberFingerprints: extraFingerprints,
      ...(streakRoulettesRes?.ok ? { streakRoulettes: streakRoulettesRes.roulettes } : {}),
      ...(gymExpensesRes?.ok ? { gymExpenses: gymExpensesRes.expenses } : {}),
      accessLogs,
      announcements,
      coachRequests: coachReqRes?.requests || [],
      coaches: coachesRes?.coaches || [],
      ...(gymMachinesRes?.ok ? { machines: gymMachinesRes.machines } : {}),
      ...(gymExercisesRes?.ok && gymExercisesRes.exercises.length > 0
        ? { gymExercises: gymExercisesRes.exercises }
        : {}),
      ...(productsRes?.ok
        ? {
            products: Array.isArray(productsRes.products) ? productsRes.products : [],
            productsSyncedFromCloud: Boolean(productsRes.productsSyncedFromCloud ?? true),
          }
        : {}),
      ...(cashShiftsRes?.ok
        ? {
            shiftHistory: cashShiftsRes.closedCuts,
            openCashShift: cashShiftsRes.openShift || null,
          }
        : {}),
      ...(memberRoutinesRes?.ok ? { memberRoutines: memberRoutinesRes.routines } : {}),
    };
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : 'Error al consultar Supabase.';
    const code = err?.code || 'SUPABASE_PULL_ERROR';
    lastCloudSyncError = `[${code}] ${msg}`;
    return {
      ok: false,
      errorCode: code,
      isNetworkError: isNetworkFailureError(code, msg),
      message: msg,
    };
  }
}

/**
 * Suscripción Realtime de Supabase estrictamente aislada por `gym_id`
 * sobre `members`, `checkins`, `announcements` y `gyms`.
 */
export function subscribeRealtimeGym(
  gymId: string,
  onRemoteUpdate: (evt: Record<string, any>) => void
): () => void {
  const client = getSupabaseClient();
  if (!client) return () => {};
  const effectiveGymId = resolveCloudGymFilterId(gymId);
  const gymFilter = `gym_id=eq.${effectiveGymId}`;
  try {
    const notifyTableChange = (table: string, payload: any) => {
      lastCloudSyncAt = new Date().toISOString();
      onRemoteUpdate({
        __tableChange: true,
        table,
        eventType: payload?.eventType || 'UPDATE',
        newRow: payload?.new || null,
        oldRow: payload?.old || null,
      });
    };

    const channel = client
      .channel(`jso-cloud-${effectiveGymId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'members', filter: gymFilter },
        (payload: any) => notifyTableChange('members', payload)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'member_fingerprints', filter: gymFilter },
        (payload: any) => notifyTableChange('member_fingerprints', payload)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'streak_roulettes', filter: gymFilter },
        (payload: any) => notifyTableChange('streak_roulettes', payload)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'checkins', filter: gymFilter },
        (payload: any) => notifyTableChange('checkins', payload)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'announcements', filter: gymFilter },
        (payload: any) => notifyTableChange('announcements', payload)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'gyms', filter: gymFilter },
        (payload: any) => notifyTableChange('gyms', payload)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'coach_requests', filter: gymFilter },
        (payload: any) => notifyTableChange('coach_requests', payload)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'gym_coaches', filter: gymFilter },
        (payload: any) => notifyTableChange('gym_coaches', payload)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'gym_machines', filter: gymFilter },
        (payload: any) => notifyTableChange('gym_machines', payload)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'member_routines', filter: gymFilter },
        (payload: any) => notifyTableChange('member_routines', payload)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'gym_expenses', filter: gymFilter },
        (payload: any) => notifyTableChange('gym_expenses', payload)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'products', filter: gymFilter },
        (payload: any) => notifyTableChange('products', payload)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'gym_products', filter: gymFilter },
        (payload: any) => notifyTableChange('gym_products', payload)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'gym_exercises' },
        (payload: any) => {
          const targetRow =
            (payload?.new && Object.keys(payload.new).length > 0 ? payload.new : null) ||
            (payload?.old && Object.keys(payload.old).length > 0 ? payload.old : null);
          const rowGym = String(targetRow?.gym_id || '').trim().toLowerCase();
          if (
            rowGym &&
            rowGym !== 'global' &&
            rowGym !== 'default' &&
            resolveCloudGymFilterId(rowGym) !== effectiveGymId
          ) {
            return;
          }
          notifyTableChange('gym_exercises', payload);
        }
      )
      .subscribe();

    return () => {
      try {
        client.removeChannel(channel);
      } catch {
        // ignore unsubscribe cleanup
      }
    };
  } catch {
    return () => {};
  }
}

export async function authenticateMemberPortalInCloud({
  gymId = 'default',
  phone = '',
  pin = '',
}: {
  gymId?: string;
  phone: string;
  pin: string;
}): Promise<{
  ok: boolean;
  locked?: boolean;
  wrongPin?: boolean;
  notFound?: boolean;
  gymSuspended?: boolean;
  cloudError?: boolean;
  errorCode?: string;
  message?: string;
  member?: Record<string, any>;
}> {
  const cleanPhone = normalizePhone(phone);
  const cleanPin = String(pin || '').replace(/\D/g, '').trim();
  const effectiveGymId = gymId ? resolveCloudGymFilterId(gymId) : '';
  if (!cleanPhone || !/^\d{4}$/.test(cleanPin)) {
    return {
      ok: false,
      wrongPin: true,
      errorCode: 'INVALID_INPUT',
      message: 'Teléfono o PIN inválido.',
    };
  }

  const endpointRes = await requestPortalAuthEndpoint({
    mode: 'member',
    gymId: effectiveGymId,
    phone: cleanPhone,
    pin: cleanPin,
  });

  if (endpointRes.reachable) {
    const data = endpointRes.data || {};
    if (data?.ok && data?.member) {
      await applyPortalSupabaseSession(data.session);
      lastCloudSyncAt = new Date().toISOString();
      lastCloudSyncError = '';
      return {
        ok: true,
        member: hydrateMemberFromSupabaseRow(data.member),
      };
    }
    const msg = String(data?.message || 'Teléfono o PIN incorrecto.');
    const blockedOrMissing =
      Boolean(data?.locked) || Boolean(data?.gymSuspended) || Boolean(data?.notFound);
    const isWrongPin =
      !blockedOrMissing && (Boolean(data?.wrongPin) || endpointRes.status === 401);
    if (!blockedOrMissing && !isWrongPin) {
      return {
        ok: false,
        cloudError: true,
        errorCode: String(data?.errorCode || `HTTP_${endpointRes.status || 400}`),
        message: msg,
      };
    }
    return {
      ok: false,
      locked: Boolean(data?.locked),
      gymSuspended: Boolean(data?.gymSuspended),
      notFound: Boolean(data?.notFound),
      wrongPin: isWrongPin,
      message: msg,
    };
  }

  // Fallback dev local sin /api: RPC directo en Supabase
  const client = getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      cloudError: true,
      errorCode: 'NO_SUPABASE_CLIENT',
      message: 'Supabase no configurado.',
    };
  }

  try {
    const { data: rpcData, error: rpcErr } = await client.rpc('rpc_authenticate_member_portal', {
      p_gym_id: effectiveGymId,
      p_phone: cleanPhone,
      p_pin: cleanPin,
    });
    if (rpcErr) {
      return {
        ok: false,
        cloudError: true,
        errorCode: rpcErr.code || 'SUPABASE_RPC_ERROR',
        message: rpcErr.message || 'Error autenticando socio en Supabase.',
      };
    }
    if (rpcData?.ok && rpcData?.member) {
      lastCloudSyncAt = new Date().toISOString();
      lastCloudSyncError = '';
      return {
        ok: true,
        member: hydrateMemberFromSupabaseRow(rpcData.member),
      };
    }
    const msg = String(rpcData?.message || 'Teléfono o PIN incorrecto.');
    return {
      ok: false,
      locked: Boolean(rpcData?.locked),
      gymSuspended: Boolean(rpcData?.gymSuspended),
      notFound: Boolean(rpcData?.notFound),
      wrongPin:
        Boolean(rpcData?.wrongPin) ||
        (!rpcData?.locked && !rpcData?.gymSuspended && /pin|incorrect/i.test(msg)),
      message: msg,
    };
  } catch (err: any) {
    return {
      ok: false,
      cloudError: true,
      errorCode: err?.code || 'SUPABASE_NETWORK_ERROR',
      message: err instanceof Error ? err.message : 'Error al consultar Supabase.',
    };
  }
}

/**
 * Descarga todos los gimnasios, conteo de socios por gimnasio y tickets de soporte para el Admin Supremo.
 */
export async function fetchAllGymsForSuperAdminFromCloud(): Promise<{
  ok: boolean;
  gyms: Record<string, any>[];
  memberCountsByGym: Record<string, number>;
  totalMembersCount: number;
  tickets: Record<string, any>[];
  errorCode?: string;
  message?: string;
}> {
  const client = getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      gyms: [],
      memberCountsByGym: {},
      totalMembersCount: 0,
      tickets: [],
      errorCode: 'NO_SUPABASE_CLIENT',
      message: 'Supabase no configurado.',
    };
  }
  try {
    const [gymsRes, membersIdRes, ticketsRes] = await Promise.all([
      client.from('gyms').select('*').order('created_at', { ascending: false }).limit(500),
      client.from('members').select('id, gym_id').is('deleted_at', null).limit(10000),
      client.from('support_tickets').select('*').order('created_at', { ascending: false }).limit(500),
    ]);

    const memberCountsByGym: Record<string, number> = {};
    let totalMembersCount = 0;
    if (!membersIdRes.error && Array.isArray(membersIdRes.data)) {
      membersIdRes.data.forEach((m: any) => {
        const gid = resolveCloudGymFilterId(m?.gym_id || 'default');
        memberCountsByGym[gid] = (memberCountsByGym[gid] || 0) + 1;
        totalMembersCount += 1;
      });
    }

    const gyms =
      !gymsRes.error && Array.isArray(gymsRes.data)
        ? gymsRes.data.map(hydrateGymFromSupabaseRow)
        : [];

    const tickets =
      !ticketsRes.error && Array.isArray(ticketsRes.data)
        ? ticketsRes.data.map((t: any) => ({
            id: t.id,
            gym_id: t.gym_id || 'default',
            gym_name: t.gym_name || t.gym_id || 'BLACK HORSE',
            route: t.route || '',
            category: t.type || t.category || 'falla',
            type: t.type || t.category || 'falla',
            title: t.title || '',
            description: t.description || t.message || '',
            message: t.description || t.message || '',
            status: t.status || 'Abierto',
            admin_reply: t.admin_reply || '',
            created_at: t.created_at || '',
          }))
        : [];

    return {
      ok: !gymsRes.error,
      gyms,
      memberCountsByGym,
      totalMembersCount,
      tickets,
      errorCode: gymsRes.error?.code || ticketsRes.error?.code,
      message: gymsRes.error?.message || ticketsRes.error?.message || 'Red J$O cargada desde la nube.',
    };
  } catch (err: any) {
    return {
      ok: false,
      gyms: [],
      memberCountsByGym: {},
      totalMembersCount: 0,
      tickets: [],
      errorCode: err?.code || 'SUPERADMIN_CLOUD_ERROR',
      message: err instanceof Error ? err.message : 'Error cargando consola suprema.',
    };
  }
}

/**
 * Crea o actualiza un gimnasio en `public.gyms` con su `slug`, estado y fecha de corte.
 */
export async function upsertGymMasterToCloud(gymRecord: Record<string, any>): Promise<{
  ok: boolean;
  gym?: Record<string, any>;
  errorCode?: string;
  message: string;
}> {
  const client = getSupabaseClient();
  const targetId = String(gymRecord?.id || gymRecord?.gym_id || '').trim();
  if (!client || !targetId) {
    return { ok: false, errorCode: 'NO_SUPABASE_CLIENT', message: 'Supabase no configurado o falta ID del gimnasio.' };
  }
  const nowIso = new Date().toISOString();
  const statusVal: 'active' | 'trial' | 'suspended' =
    gymRecord.status === 'suspended' || gymRecord.suspended || gymRecord.activo === false
      ? 'suspended'
      : gymRecord.status === 'trial'
      ? 'trial'
      : 'active';
  const row = {
    id: targetId,
    slug: String(gymRecord.slug || targetId).toLowerCase(),
    name: String(gymRecord.name || gymRecord.nombreGym || gymRecord.nombre_gym || 'BLACK HORSE'),
    city: String(gymRecord.city || gymRecord.ciudad || ''),
    state: String(gymRecord.state || gymRecord.estadoRep || gymRecord.estado_rep || ''),
    owner_name: String(gymRecord.owner_name || gymRecord.duenoNombre || gymRecord.dueno_nombre || ''),
    owner_phone: String(gymRecord.owner_phone || gymRecord.telefono || gymRecord.whatsappNumero || ''),
    plan: String(gymRecord.plan || 'Pro Mensual'),
    expires_at: gymRecord.expires_at || gymRecord.vigenciaISO || gymRecord.vigencia_iso || null,
    status: statusVal,
    hardware_config: gymRecord.hardwareConfig || gymRecord.hardware_config || {},
    updated_at: nowIso,
  };

  try {
    const { data, error } = await client
      .from('gyms')
      .upsert(row, { onConflict: 'id' })
      .select()
      .limit(1);
    if (error) {
      return {
        ok: false,
        errorCode: error.code || 'GYM_UPSERT_ERROR',
        message: error.message,
      };
    }
    const hydrated = Array.isArray(data) && data[0] ? hydrateGymFromSupabaseRow(data[0]) : hydrateGymFromSupabaseRow(row);
    return {
      ok: true,
      gym: hydrated,
      message: `Gimnasio ${hydrated.nombreGym} guardado en Supabase.`,
    };
  } catch (err: any) {
    return {
      ok: false,
      errorCode: err?.code || 'NETWORK_ERROR',
      message: err instanceof Error ? err.message : 'Error de red guardando gimnasio.',
    };
  }
}

/**
 * Actualiza el estado (`active` | `trial` | `suspended`), fecha de corte, plan y/o dueño de un gimnasio en `public.gyms`.
 * Verifica `.select()` tras el `.update()` para alertar si alguna política RLS bloquea la escritura.
 */
export async function updateGymStatusAndExpiryInCloud({
  gymId,
  status,
  vigenciaISO,
  plan,
  ownerName,
  ownerPhone,
}: {
  gymId: string;
  status?: 'active' | 'trial' | 'suspended';
  vigenciaISO?: string;
  plan?: string;
  ownerName?: string;
  ownerPhone?: string;
}): Promise<{ ok: boolean; gym?: Record<string, any> | null; errorCode?: string; message: string }> {
  const client = getSupabaseClient();
  if (!client || !gymId) {
    return { ok: false, errorCode: 'NO_SUPABASE_CLIENT', message: 'Supabase no configurado.' };
  }
  const nowIso = new Date().toISOString();
  const patch: Record<string, any> = { updated_at: nowIso };
  if (status) {
    patch.status = status;
  }
  if (vigenciaISO !== undefined) {
    patch.expires_at = vigenciaISO || null;
  }
  if (plan !== undefined) {
    patch.plan = plan;
  }
  if (ownerName !== undefined) {
    patch.owner_name = String(ownerName || '').trim();
  }
  if (ownerPhone !== undefined) {
    patch.owner_phone = String(ownerPhone || '').trim();
  }
  try {
    const { data, error } = await client
      .from('gyms')
      .update(patch)
      .eq('id', gymId)
      .select();
    if (error) {
      return { ok: false, errorCode: error.code || 'GYM_STATUS_UPDATE_ERROR', message: error.message };
    }
    if (!Array.isArray(data) || data.length === 0) {
      return {
        ok: false,
        errorCode: 'RLS_OR_NOT_FOUND',
        message: '⚠️ RLS bloqueó la actualización o no se encontró el gimnasio en public.gyms (0 filas afectadas).',
      };
    }
    return {
      ok: true,
      gym: hydrateGymFromSupabaseRow(data[0]),
      message: 'Gimnasio actualizado y confirmado en Supabase ✓',
    };
  } catch (err: any) {
    return {
      ok: false,
      errorCode: err?.code || 'NETWORK_ERROR',
      message: err instanceof Error ? err.message : 'Error actualizando gimnasio.',
    };
  }
}

/**
 * Actualiza únicamente `mascot_enabled`, `mascot_name` y `mascot_avatar_url` en `public.gyms`
 * sin modificar `hardware_config`, `status` ni `expires_at`.
 */
export async function updateGymMascotConfigInCloud(
  gymId: string,
  {
    mascot_enabled,
    mascot_name,
    mascot_avatar_url,
  }: {
    mascot_enabled?: boolean;
    mascot_name?: string;
    mascot_avatar_url?: string;
  } = {}
): Promise<{
  ok: boolean;
  gym?: Record<string, any>;
  errorCode?: string;
  message: string;
}> {
  const client = getSupabaseClient();
  const cleanGymId = String(gymId || '').trim();
  if (!client || !cleanGymId) {
    return { ok: false, errorCode: 'NO_SUPABASE_CLIENT', message: 'Supabase no configurado o falta ID del gimnasio.' };
  }
  const cleanName = String(mascot_name || '').trim() || 'Asistente';
  const cleanAvatarUrl = String(mascot_avatar_url || '').trim();
  const patch = {
    mascot_enabled: Boolean(mascot_enabled),
    mascot_name: cleanName,
    mascot_avatar_url: cleanAvatarUrl,
  };
  try {
    let { data, error } = await client
      .from('gyms')
      .update(patch)
      .eq('id', cleanGymId)
      .select();

    if (error && (error.code === '42703' || error.code === 'PGRST204') && /column .*\.?id/i.test(error.message || '')) {
      const legacyRes = await client
        .from('gyms')
        .update(patch)
        .eq('gym_id', resolveCloudGymFilterId(cleanGymId))
        .select();
      data = legacyRes.data;
      error = legacyRes.error;
    }

    if (error) {
      return {
        ok: false,
        errorCode: error.code || 'GYM_MASCOT_UPDATE_ERROR',
        message: error.message,
      };
    }
    if (!Array.isArray(data) || data.length === 0) {
      return {
        ok: false,
        errorCode: 'RLS_OR_NOT_FOUND',
        message: '⚠️ RLS bloqueó la actualización o no se encontró el gimnasio en public.gyms (0 filas afectadas).',
      };
    }
    return {
      ok: true,
      gym: hydrateGymFromSupabaseRow(data[0]),
      message: 'Mascota Asistente guardada en Supabase ✓',
    };
  } catch (err: any) {
    return {
      ok: false,
      errorCode: err?.code || 'NETWORK_ERROR',
      message: err instanceof Error ? err.message : 'Error guardando mascota del gimnasio.',
    };
  }
}

/**
 * Actualiza directamente `phone` y `pin` en `public.members` o `public.gym_coaches`
 * validando el resultado con `.select().single()` para detectar cualquier bloqueo RLS.
 */
export async function updateUserPhoneAndPinInCloud({
  targetType,
  id,
  phone,
  pin,
}: {
  targetType: 'member' | 'gym_coach';
  id: string;
  phone?: string;
  pin?: string;
}): Promise<{ ok: boolean; record?: Record<string, any> | null; message: string }> {
  const client = getSupabaseClient();
  if (!client || !id) {
    return { ok: false, message: 'Supabase no configurado o ID faltante.' };
  }
  const patch: Record<string, any> = {};
  if (phone !== undefined) {
    const digits = String(phone).replace(/\D/g, '');
    if (digits.length > 0) {
      patch.phone = digits.slice(-10);
    }
  }
  if (pin !== undefined) {
    const pinDigits = String(pin).replace(/\D/g, '').slice(0, 4);
    if (pinDigits.length > 0) {
      patch.pin = pinDigits;
    }
  }
  if (Object.keys(patch).length === 0) {
    return { ok: false, message: 'Ingresa un teléfono (10 dígitos) o NIP (4 dígitos) válido.' };
  }
  if (targetType === 'member') {
    patch.updated_at = new Date().toISOString();
  }

  const table = targetType === 'gym_coach' ? 'gym_coaches' : 'members';
  try {
    const { data, error } = await client
      .from(table)
      .update(patch)
      .eq('id', id)
      .select()
      .single();

    if (error || !data) {
      return {
        ok: false,
        message: error?.message
          ? `Error RLS/Supabase en ${table}: ${error.message}`
          : `No se confirmó actualización en ${table} (posible bloqueo RLS).`,
      };
    }
    return {
      ok: true,
      record: targetType === 'member' ? hydrateMemberFromSupabaseRow(data) : data,
      message: `Teléfono y NIP actualizados en ${table} ✓`,
    };
  } catch (err: any) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : `Error actualizando ${table}.`,
    };
  }
}

/**
 * Guarda la configuración universal de hardware en `public.gyms.hardware_config` para el gimnasio activo.
 */
const GYM_BRANDING_CACHE_PREFIX = 'jso_gym_branding_cache_v1_';

export function resolveBrandingGymId(gymId?: string | null): string {
  const clean = String(gymId || '').trim().toLowerCase();
  if (!clean || clean === 'default' || clean === DEFAULT_GYM_ID) return 'default';
  return clean;
}

export function normalizeGymBrandingRow(row: Record<string, any> = {}, gymIdFallback = 'default') {
  const gid = resolveBrandingGymId(row.gym_id || gymIdFallback);
  return {
    gym_id: gid,
    gym_name: String(row.gym_name || row.nombreGym || 'BLACK HORSE').trim() || 'BLACK HORSE',
    tagline:
      typeof row.tagline === 'string'
        ? row.tagline
        : typeof row.eslogan === 'string'
        ? row.eslogan
        : 'WE MAKE PRO ATHLETES',
    logo_url: String(row.logo_url ?? row.logoUrl ?? ''),
    logo_mobile_url: String(row.logo_mobile_url ?? row.logoMobileUrl ?? ''),
    primary_color: String(row.primary_color || row.brandPrimary || '#E10600').toUpperCase(),
    accent_color: String(row.accent_color || row.brandAccent || '#FFFFFF').toUpperCase(),
    bg_color: String(row.bg_color || '#09090B').toUpperCase(),
    updated_at: row.updated_at || '',
  };
}

export function loadCachedGymBranding(gymId?: string | null) {
  const gid = resolveBrandingGymId(gymId);
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw =
      window.localStorage.getItem(`${GYM_BRANDING_CACHE_PREFIX}${gid}`) ||
      (gid !== 'default'
        ? null
        : window.localStorage.getItem(`${GYM_BRANDING_CACHE_PREFIX}default`));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return normalizeGymBrandingRow(parsed, gid);
  } catch {
    return null;
  }
}

export function saveCachedGymBranding(gymId: string | null | undefined, branding: Record<string, any>) {
  const normalized = normalizeGymBrandingRow(branding, gymId || 'default');
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(
        `${GYM_BRANDING_CACHE_PREFIX}${normalized.gym_id}`,
        JSON.stringify(normalized)
      );
    }
  } catch {
    // ignore storage quota errors
  }
  return normalized;
}

async function withLatencyFallback<T>(promise: Promise<T>, timeoutMs = 4500): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('NETWORK_TIMEOUT')), timeoutMs)
    ),
  ]);
}

/**
 * Lee directamente de `public.gym_branding` por `gym_id` (PK) con respaldo instantáneo de caché local
 * y límite de latencia para no bloquear nunca la interfaz.
 */
export async function fetchGymBrandingFromCloud(gymId = 'default'): Promise<{
  ok: boolean;
  branding: ReturnType<typeof normalizeGymBrandingRow>;
  fromCache?: boolean;
  errorCode?: string;
  message?: string;
}> {
  const gid = resolveBrandingGymId(gymId);
  const cached = loadCachedGymBranding(gid) || normalizeGymBrandingRow({}, gid);
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, branding: cached, fromCache: true, errorCode: 'NO_SUPABASE_CLIENT' };
  }
  try {
    let { data, error } = await withLatencyFallback(
      client
        .from('gym_branding')
        .select('gym_id, gym_name, tagline, logo_url, logo_mobile_url, primary_color, accent_color, bg_color, updated_at')
        .eq('gym_id', gid)
        .limit(500)
        .maybeSingle()
    );

    if (
      error &&
      (error.code === '42703' || error.code === 'PGRST204' || /logo_mobile_url/i.test(error.message || ''))
    ) {
      const retry = await withLatencyFallback(
        client
          .from('gym_branding')
          .select('gym_id, gym_name, tagline, logo_url, primary_color, accent_color, bg_color, updated_at')
          .eq('gym_id', gid)
          .limit(500)
          .maybeSingle()
      );
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      return {
        ok: false,
        branding: cached,
        fromCache: true,
        errorCode: error.code || 'BRANDING_FETCH_ERROR',
        message: error.message,
      };
    }

    if (data) {
      const normalized = saveCachedGymBranding(gid, data);
      return { ok: true, branding: normalized };
    }

    return { ok: true, branding: cached, fromCache: true };
  } catch (err: any) {
    return {
      ok: false,
      branding: cached,
      fromCache: true,
      errorCode: err?.code || 'NETWORK_ERROR',
      message: err instanceof Error ? err.message : 'Error leyendo gym_branding.',
    };
  }
}

/**
 * Hace `upsert` directo sobre `public.gym_branding` y actualiza el caché instantáneo de `localStorage`.
 */
export async function upsertGymBrandingToCloud(brandingPayload: {
  gym_id?: string;
  gym_name?: string;
  tagline?: string;
  logo_url?: string;
  logo_mobile_url?: string;
  primary_color?: string;
  accent_color?: string;
  bg_color?: string;
}): Promise<{
  ok: boolean;
  branding: ReturnType<typeof normalizeGymBrandingRow>;
  errorCode?: string;
  message: string;
}> {
  const nowIso = new Date().toISOString();
  const normalized = saveCachedGymBranding(brandingPayload?.gym_id || 'default', {
    ...brandingPayload,
    updated_at: nowIso,
  });

  const client = getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      branding: normalized,
      errorCode: 'NO_SUPABASE_CLIENT',
      message: 'Guardado en caché local (Supabase no configurado).',
    };
  }

  const row = {
    gym_id: normalized.gym_id,
    gym_name: normalized.gym_name,
    tagline: normalized.tagline,
    logo_url: normalized.logo_url,
    logo_mobile_url: normalized.logo_mobile_url,
    primary_color: normalized.primary_color,
    accent_color: normalized.accent_color,
    bg_color: normalized.bg_color,
    updated_at: nowIso,
  };

  try {
    let { data, error } = await withLatencyFallback(
      client
        .from('gym_branding')
        .upsert(row, { onConflict: 'gym_id' })
        .select('gym_id, gym_name, tagline, logo_url, logo_mobile_url, primary_color, accent_color, bg_color, updated_at')
        .single(),
      6000
    );

    if (
      error &&
      (error.code === '42703' || error.code === 'PGRST204' || /logo_mobile_url/i.test(error.message || ''))
    ) {
      const { logo_mobile_url: _omitMobileLogo, ...legacyRow } = row;
      const retry = await withLatencyFallback(
        client
          .from('gym_branding')
          .upsert(legacyRow, { onConflict: 'gym_id' })
          .select('gym_id, gym_name, tagline, logo_url, primary_color, accent_color, bg_color, updated_at')
          .single(),
        6000
      );
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      return {
        ok: false,
        branding: normalized,
        errorCode: error.code || 'BRANDING_UPSERT_ERROR',
        message: error.message,
      };
    }

    const saved = saveCachedGymBranding(normalized.gym_id, {
      ...row,
      ...(data || {}),
    });
    return {
      ok: true,
      branding: saved,
      message: `Marca "${saved.gym_name}" (${saved.gym_id}) guardada en Supabase.`,
    };
  } catch (err: any) {
    return {
      ok: false,
      branding: normalized,
      errorCode: err?.code || 'NETWORK_ERROR',
      message: 'Guardado localmente; se sincronizará con Supabase cuando baje la latencia.',
    };
  }
}

export async function saveGymBrandConfigToCloud(
  gymId: string,
  brandConfig: Record<string, any>,
  existingHardwareConfig: Record<string, any> = {}
): Promise<{ ok: boolean; errorCode?: string; message: string }> {
  await upsertGymBrandingToCloud({
    gym_id: brandConfig?.gym_id || gymId || 'default',
    gym_name: brandConfig?.nombreGym || brandConfig?.gym_name || 'J$O',
    tagline: brandConfig?.eslogan ?? brandConfig?.tagline ?? 'Gestión de Gimnasios',
    logo_url: brandConfig?.logoUrl ?? brandConfig?.logo_url ?? '',
    logo_mobile_url: brandConfig?.logoMobileUrl ?? brandConfig?.logo_mobile_url ?? '',
    primary_color: brandConfig?.brandPrimary || brandConfig?.primary_color || '#E10600',
    accent_color: brandConfig?.brandAccent || brandConfig?.accent_color || '#FFFFFF',
    bg_color: brandConfig?.bgColor || brandConfig?.bg_color || '#09090B',
  }).catch(() => {});

  const client = getSupabaseClient();
  if (!client || !gymId) {
    return { ok: false, errorCode: 'NO_SUPABASE_CLIENT', message: 'Supabase no configurado.' };
  }
  const effectiveGymId = resolveCloudGymFilterId(gymId);
  const nowIso = new Date().toISOString();
  const nextHardware = {
    ...(existingHardwareConfig || {}),
    brandConfig: {
      gymId: effectiveGymId,
      nombreGym: String(brandConfig?.nombreGym || 'J$O').trim() || 'J$O',
      eslogan: String(brandConfig?.eslogan ?? 'Gestión de Gimnasios').trim(),
      logoUrl: String(brandConfig?.logoUrl || ''),
      logoMobileUrl: String(brandConfig?.logoMobileUrl || brandConfig?.logo_mobile_url || ''),
      brandPrimary: String(brandConfig?.brandPrimary || '#E10600').toUpperCase(),
      brandAccent: String(brandConfig?.brandAccent || '#E10600').toUpperCase(),
      coloresPorZona: brandConfig?.coloresPorZona || {},
      updatedAt: nowIso,
    },
  };
  try {
    const { data: gymRow, error: selectErr } = await client
      .from('gyms')
      .select('id, hardware_config')
      .or(`id.eq.${effectiveGymId},slug.eq.${effectiveGymId}`)
      .limit(1)
      .maybeSingle();
    if (selectErr || !gymRow?.id) {
      return {
        ok: false,
        errorCode: selectErr?.code || 'GYM_ROW_NOT_FOUND',
        message:
          selectErr?.message ||
          `No se encontró el gimnasio (${effectiveGymId}) en Supabase.`,
      };
    }
    const mergedHw = {
      ...((gymRow.hardware_config && typeof gymRow.hardware_config === 'object')
        ? gymRow.hardware_config
        : {}),
      ...nextHardware,
    };
    let res = await client
      .from('gyms')
      .update({
        name: mergedHw.brandConfig.nombreGym,
        hardware_config: mergedHw,
        updated_at: nowIso,
      })
      .eq('id', gymRow.id);
    if (res.error && (res.error.code === '42703' || res.error.code === 'PGRST204')) {
      res = await client
        .from('gyms')
        .update({
          nombre_gym: mergedHw.brandConfig.nombreGym,
          hardware_config: mergedHw,
          updated_at: nowIso,
        })
        .eq('gym_id', effectiveGymId);
    }
    if (res.error) {
      return { ok: false, errorCode: res.error.code || 'BRAND_CONFIG_ERROR', message: res.error.message };
    }
    return { ok: true, message: 'Personalización de marca sincronizada con Supabase.' };
  } catch (err: any) {
    return {
      ok: false,
      errorCode: err?.code || 'NETWORK_ERROR',
      message: err instanceof Error ? err.message : 'Error guardando marca en la nube.',
    };
  }
}

export async function saveGymHardwareConfigToCloud(
  gymId: string,
  hardwareConfig: Record<string, any>
): Promise<{ ok: boolean; errorCode?: string; message: string }> {
  const client = getSupabaseClient();
  if (!client || !gymId) {
    return { ok: false, errorCode: 'NO_SUPABASE_CLIENT', message: 'Supabase no configurado.' };
  }
  const effectiveGymId = resolveCanonicalGymId(gymId);
  const nowIso = new Date().toISOString();
  try {
    const { data: gymRow, error: selectErr } = await client
      .from('gyms')
      .select('id, hardware_config')
      .or(`id.eq.${effectiveGymId},slug.eq.${effectiveGymId}`)
      .limit(1)
      .maybeSingle();
    if (selectErr || !gymRow?.id) {
      return {
        ok: false,
        errorCode: selectErr?.code || 'GYM_ROW_NOT_FOUND',
        message:
          selectErr?.message ||
          `No se encontró el gimnasio (${effectiveGymId}) en Supabase.`,
      };
    }
    const mergedHw = {
      ...((gymRow.hardware_config && typeof gymRow.hardware_config === 'object')
        ? gymRow.hardware_config
        : {}),
      ...(hardwareConfig || {}),
    };
    let res = await client
      .from('gyms')
      .update({
        hardware_config: mergedHw,
        updated_at: nowIso,
      })
      .eq('id', gymRow.id);
    if (res.error && (res.error.code === '42703' || res.error.code === 'PGRST204')) {
      res = await client
        .from('gyms')
        .update({
          hardware_config: mergedHw,
          updated_at: nowIso,
        })
        .eq('gym_id', effectiveGymId);
    }
    if (res.error) {
      return { ok: false, errorCode: res.error.code || 'HW_CONFIG_ERROR', message: res.error.message };
    }
    return { ok: true, message: 'Configuración de hardware guardada en Supabase.' };
  } catch (err: any) {
    return {
      ok: false,
      errorCode: err?.code || 'NETWORK_ERROR',
      message: err instanceof Error ? err.message : 'Error guardando hardware en la nube.',
    };
  }
}

export async function saveGymOperationalConfigToCloud(
  gymId: string,
  operationalConfig: Record<string, any>
): Promise<{ ok: boolean; errorCode?: string; message: string }> {
  const client = getSupabaseClient();
  if (!client || !gymId) {
    return { ok: false, errorCode: 'NO_SUPABASE_CLIENT', message: 'Supabase no configurado.' };
  }
  const effectiveGymId = resolveCanonicalGymId(gymId);
  const nowIso = new Date().toISOString();
  const src = operationalConfig && typeof operationalConfig === 'object' ? operationalConfig : {};
  const opPatch: Record<string, any> = {
    ...(src.capacidadMaxima !== undefined && Number.isFinite(Number(src.capacidadMaxima))
      ? { capacidadMaxima: Math.max(10, Number(src.capacidadMaxima)) }
      : {}),
    ...(src.monitor2Config && typeof src.monitor2Config === 'object'
      ? { monitor2Config: { ...src.monitor2Config } }
      : {}),
    ...(typeof src.modoSalida === 'string' && src.modoSalida ? { modoSalida: src.modoSalida } : {}),
    ...(typeof src.whatsappNumero === 'string'
      ? { whatsappNumero: src.whatsappNumero.replace(/\D/g, '') }
      : {}),
    ...(typeof src.ownerWhatsappNumero === 'string'
      ? { ownerWhatsappNumero: src.ownerWhatsappNumero }
      : {}),
    ...(typeof src.modoEnvioWhatsapp === 'string' && src.modoEnvioWhatsapp
      ? { modoEnvioWhatsapp: src.modoEnvioWhatsapp }
      : {}),
    ...(Array.isArray(src.frasesMotivacionales)
      ? { frasesMotivacionales: src.frasesMotivacionales }
      : {}),
    ...(src.recomendacionesObjetivo && typeof src.recomendacionesObjetivo === 'object'
      ? { recomendacionesObjetivo: { ...src.recomendacionesObjetivo } }
      : {}),
    ...(typeof src.mostrarPantallazo === 'boolean'
      ? { mostrarPantallazo: src.mostrarPantallazo }
      : {}),
  };

  try {
    const { data: gymRow, error: selectErr } = await client
      .from('gyms')
      .select('id, hardware_config')
      .or(`id.eq.${effectiveGymId},slug.eq.${effectiveGymId}`)
      .limit(1)
      .maybeSingle();
    if (selectErr || !gymRow?.id) {
      return {
        ok: false,
        errorCode: selectErr?.code || 'GYM_ROW_NOT_FOUND',
        message:
          selectErr?.message ||
          `No se encontró el gimnasio (${effectiveGymId}) en Supabase.`,
      };
    }
    const existingHw =
      gymRow.hardware_config && typeof gymRow.hardware_config === 'object'
        ? gymRow.hardware_config
        : {};
    const existingOp =
      existingHw.operationalConfig && typeof existingHw.operationalConfig === 'object'
        ? existingHw.operationalConfig
        : {};
    const mergedHw = {
      ...existingHw,
      operationalConfig: {
        ...existingOp,
        ...opPatch,
      },
    };
    const res = await client
      .from('gyms')
      .update({
        hardware_config: mergedHw,
        updated_at: nowIso,
      })
      .eq('id', gymRow.id);
    if (res.error) {
      return {
        ok: false,
        errorCode: res.error.code || 'OPERATIONAL_CONFIG_ERROR',
        message: res.error.message,
      };
    }
    return {
      ok: true,
      message: 'Configuración operativa guardada en Supabase.',
    };
  } catch (err: any) {
    return {
      ok: false,
      errorCode: err?.code || 'NETWORK_ERROR',
      message:
        err instanceof Error
          ? err.message
          : 'Error guardando configuración operativa en la nube.',
    };
  }
}

/**
 * Consulta `reset_epoch` en `public.gyms.hardware_config` para evitar que una PC apagada
 * resuba socios borrados desde `syncQueue` al encenderse.
 */
export async function fetchGymResetEpochFromCloud(
  gymId = 'default'
): Promise<{ ok: boolean; resetEpoch: number; hardwareConfig?: Record<string, any> | null }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, resetEpoch: 0, hardwareConfig: null };
  const effectiveGymId = resolveCanonicalGymId(gymId);
  try {
    let { data, error } = await client
      .from('gyms')
      .select('id, slug, hardware_config')
      .eq('id', effectiveGymId)
      .limit(1)
      .maybeSingle();

    if (!error && !data && effectiveGymId === 'default') {
      const fallbackRes = await client
        .from('gyms')
        .select('id, slug, hardware_config')
        .or(`slug.eq.default,id.eq.${DEFAULT_GYM_ID},slug.eq.jso-centro`)
        .limit(1)
        .maybeSingle();
      data = fallbackRes.data;
      error = fallbackRes.error;
    }

    if (error || !data) {
      return { ok: !error, resetEpoch: 0, hardwareConfig: null };
    }
    const hw = data.hardware_config && typeof data.hardware_config === 'object' ? data.hardware_config : {};
    return {
      ok: true,
      resetEpoch: Math.max(0, Number(hw.reset_epoch) || 0),
      hardwareConfig: hw,
    };
  } catch {
    return { ok: false, resetEpoch: 0, hardwareConfig: null };
  }
}

/**
 * Soft Delete de un socio individual en `public.members` (`deleted_at`) aislado por `gym_id`.
 */
export async function deleteMemberFromCloud(
  memberId: string,
  gymId = 'default'
): Promise<{ ok: boolean; count: number; rlsBlocked?: boolean; errorCode?: string; message: string }> {
  const client = getSupabaseClient();
  const cleanId = String(memberId || '').trim();
  if (!client || !cleanId) {
    return {
      ok: false,
      count: 0,
      errorCode: 'NO_SUPABASE_CLIENT',
      message: 'Supabase no configurado o ID de socio inválido.',
    };
  }
  const canonicalGymId = resolveCanonicalGymId(gymId);
  const nowIso = new Date().toISOString();
  try {
    let { data, error } = await client
      .from('members')
      .update({ deleted_at: nowIso, updated_at: nowIso })
      .eq('id', cleanId)
      .eq('gym_id', canonicalGymId)
      .select('id');

    if (!error && (!Array.isArray(data) || data.length === 0) && canonicalGymId === 'default') {
      const legacySoftDel = await client
        .from('members')
        .update({ deleted_at: nowIso, updated_at: nowIso })
        .eq('id', cleanId)
        .eq('gym_id', DEFAULT_GYM_ID)
        .select('id');
      if (!legacySoftDel.error && Array.isArray(legacySoftDel.data) && legacySoftDel.data.length > 0) {
        data = legacySoftDel.data;
      }
    }

    if (error) {
      return {
        ok: false,
        count: 0,
        errorCode: error.code || 'MEMBER_DELETE_ERROR',
        message: `Error eliminando socio en Supabase: ${error.message}`,
      };
    }
    const deletedCount = Array.isArray(data) ? data.length : 0;
    if (deletedCount === 0) {
      return {
        ok: false,
        count: 0,
        rlsBlocked: true,
        errorCode: 'RLS_ZERO_ROWS',
        message: '⚠️ Supabase devolvió 0 filas actualizadas (posible bloqueo RLS o el socio no existía en la nube).',
      };
    }
    try {
      await client
        .from('member_fingerprints')
        .delete()
        .eq('member_id', cleanId)
        .eq('gym_id', canonicalGymId);
    } catch {
      // Non-fatal
    }
    return { ok: true, count: deletedCount, message: 'Socio archivado en Supabase (soft delete) y respaldo local ✓' };
  } catch (err: any) {
    return {
      ok: false,
      count: 0,
      errorCode: err?.code || 'NETWORK_ERROR',
      message: err instanceof Error ? err.message : 'Error de red eliminando socio en Supabase.',
    };
  }
}

/**
 * Reinicia en cero la base operativa (Nube + Local) con verificación RLS en
 * `members`, `checkins`, `gym_transactions` y `gym_expenses`, y avanza `reset_epoch` en `public.gyms.hardware_config`.
 */
export async function resetDatabaseZeroCloudAndLocal(
  gymId = 'default'
): Promise<{ ok: boolean; resetEpoch: number; details?: Record<string, number>; message: string }> {
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, resetEpoch: 0, message: 'Supabase no configurado. No se pudo reiniciar la nube.' };
  }
  const effectiveGymId = resolveCanonicalGymId(gymId);
  const gymScopedTables = ['members', 'checkins', 'gym_transactions'];
  const details: Record<string, number> = {};

  try {
    for (const tbl of gymScopedTables) {
      const pre = await client
        .from(tbl)
        .select('id', { count: 'exact', head: true })
        .eq('gym_id', effectiveGymId);
      if (pre.error && pre.error.code !== '42P01' && pre.error.code !== 'PGRST205') {
        return {
          ok: false,
          resetEpoch: 0,
          message: `Error verificando ${tbl} en Supabase: ${pre.error.message}`,
        };
      }
      const beforeCount = Number(pre.count) || 0;

      const delRes = await client
        .from(tbl)
        .delete({ count: 'exact' })
        .eq('gym_id', effectiveGymId);
      if (delRes.error) {
        if (delRes.error.code === '42P01' || delRes.error.code === 'PGRST205') {
          details[tbl] = 0;
          continue;
        }
        return {
          ok: false,
          resetEpoch: 0,
          message: `Error borrando ${tbl} (${delRes.error.code || 'RLS'}): ${delRes.error.message}`,
        };
      }
      let deletedCount = Number(delRes.count) || 0;
      if (beforeCount > 0 && deletedCount === 0) {
        return {
          ok: false,
          resetEpoch: 0,
          message: `⚠️ Bloqueo RLS detectado en ${tbl}: había ${beforeCount} registros y Supabase borró 0 filas.`,
        };
      }

      // Limpiar también cualquier registro legacy bajo DEFAULT_GYM_ID si la sucursal canónica es 'default'
      if (effectiveGymId === 'default' && DEFAULT_GYM_ID !== 'default') {
        const legacyDel = await client
          .from(tbl)
          .delete({ count: 'exact' })
          .eq('gym_id', DEFAULT_GYM_ID);
        if (!legacyDel.error) {
          deletedCount += Number(legacyDel.count) || 0;
        }
      }
      details[tbl] = deletedCount;
    }

    // public.gym_expenses filtrada por gym_id para aislamiento Multi-Gym
    const expPre = await client
      .from('gym_expenses')
      .select('id', { count: 'exact', head: true })
      .eq('gym_id', effectiveGymId);
    if (expPre.error && expPre.error.code !== '42P01' && expPre.error.code !== 'PGRST205') {
      return {
        ok: false,
        resetEpoch: 0,
        message: `Error verificando gym_expenses en Supabase: ${expPre.error.message}`,
      };
    }
    const expBefore = Number(expPre.count) || 0;
    const expDel = await client
      .from('gym_expenses')
      .delete({ count: 'exact' })
      .eq('gym_id', effectiveGymId);
    if (expDel.error && expDel.error.code !== '42P01' && expDel.error.code !== 'PGRST205') {
      return {
        ok: false,
        resetEpoch: 0,
        message: `Error borrando gym_expenses (${expDel.error.code || 'RLS'}): ${expDel.error.message}`,
      };
    }
    const expDeleted = Number(expDel.count) || 0;
    if (expBefore > 0 && expDeleted === 0) {
      return {
        ok: false,
        resetEpoch: 0,
        message: `⚠️ Bloqueo RLS detectado en gym_expenses: había ${expBefore} registros y Supabase borró 0 filas.`,
      };
    }
    details.gym_expenses = expDeleted;

    const nextEpoch = Date.now();
    const nowIso = new Date().toISOString();
    let { data: gymRow } = await client
      .from('gyms')
      .select('id, hardware_config')
      .eq('id', effectiveGymId)
      .limit(1)
      .maybeSingle();

    if (!gymRow && effectiveGymId === 'default') {
      const legacyGym = await client
        .from('gyms')
        .select('id, hardware_config')
        .or(`slug.eq.default,id.eq.${DEFAULT_GYM_ID},slug.eq.jso-centro`)
        .limit(1)
        .maybeSingle();
      gymRow = legacyGym.data;
    }

    const prevHw =
      gymRow?.hardware_config && typeof gymRow.hardware_config === 'object'
        ? gymRow.hardware_config
        : {};
    const nextHw = { ...prevHw, reset_epoch: nextEpoch };

    if (gymRow?.id) {
      const { error: updErr } = await client
        .from('gyms')
        .update({ hardware_config: nextHw, updated_at: nowIso })
        .eq('id', gymRow.id);
      if (updErr) {
        return {
          ok: false,
          resetEpoch: 0,
          message: `Datos borrados, pero RLS bloqueó reset_epoch en gyms: ${updErr.message}`,
        };
      }
    } else {
      await upsertGymMasterToCloud({
        id: effectiveGymId,
        slug: effectiveGymId,
        name: 'BLACK HORSE',
        hardwareConfig: nextHw,
      });
    }

    setLocalResetEpoch(effectiveGymId, nextEpoch);
    await clearAllLocalBrowserCache(effectiveGymId, { preserveResetEpoch: true });

    return {
      ok: true,
      resetEpoch: nextEpoch,
      details,
      message: `Base de datos reiniciada en cero (${details.members ?? 0} socios, ${details.checkins ?? 0} accesos, ${details.gym_transactions ?? 0} cobros, ${details.gym_expenses ?? 0} gastos eliminados).`,
    };
  } catch (err: any) {
    return {
      ok: false,
      resetEpoch: 0,
      message: err instanceof Error ? err.message : 'Error reiniciando base de datos en Supabase.',
    };
  }
}

let auditLogWriteChain: Promise<any> = Promise.resolve();

function normalizeAuditLogItem(raw: Record<string, any> = {}, gymId = 'default') {
  const createdAt = String(raw.created_at || new Date().toISOString());
  const dateObj = new Date(createdAt);
  const mexParts = !Number.isNaN(dateObj.getTime())
    ? getMexicoDateTimeParts(dateObj)
    : { fecha: createdAt.slice(0, 10), hora: createdAt.slice(11, 16) };
  return {
    id: ensureValidUuid(raw.id),
    gym_id: resolveCanonicalGymId(raw.gym_id || gymId || 'default'),
    actor: String(raw.actor || 'Recepción').slice(0, 80),
    role: String(raw.role || 'Staff').slice(0, 60),
    accion: String(raw.accion || 'MOVIMIENTO').slice(0, 120),
    detalle: String(raw.detalle || '').slice(0, 500),
    device: String(raw.device || 'PC').slice(0, 80),
    ip: String(raw.ip || 'Offline / Local').slice(0, 64),
    hora: String(raw.hora || mexParts.hora),
    fecha: String(raw.fecha || mexParts.fecha),
    created_at: createdAt,
  };
}

/**
 * Sincroniza en segundo plano los últimos 50 eventos de auditoría dentro de
 * `public.gyms.hardware_config.audit_log` (.eq('id', activeGymId)), haciendo merge seguro del JSON.
 */
export async function upsertAuditEventToCloud(
  entry: Record<string, any> = {},
  gymId = 'default'
): Promise<{ ok: boolean }> {
  const client = getSupabaseClient();
  if (!client || !entry) return { ok: false };
  const effectiveGymId = resolveCanonicalGymId(entry.gym_id || gymId || 'default');
  const normalized = normalizeAuditLogItem(entry, effectiveGymId);

  const task = auditLogWriteChain.then(async () => {
    try {
      const { data: gymRow, error: readErr } = await client
        .from('gyms')
        .select('id, hardware_config')
        .eq('id', effectiveGymId)
        .limit(1)
        .maybeSingle();

      if (readErr || !gymRow?.id) {
        return { ok: false };
      }

      const prevHw =
        gymRow.hardware_config && typeof gymRow.hardware_config === 'object'
          ? gymRow.hardware_config
          : {};
      const existingLog = Array.isArray(prevHw.audit_log) ? prevHw.audit_log : [];
      const deduped = [
        normalized,
        ...existingLog.filter((item: any) => item && String(item.id || '') !== normalized.id),
      ]
        .sort((a: any, b: any) => String(b?.created_at || '').localeCompare(String(a?.created_at || '')))
        .slice(0, 50);

      const nextHw = {
        ...prevHw,
        audit_log: deduped,
      };
      const { error: updErr } = await client
        .from('gyms')
        .update({
          hardware_config: nextHw,
          updated_at: new Date().toISOString(),
        })
        .eq('id', effectiveGymId);

      return { ok: !updErr };
    } catch {
      return { ok: false };
    }
  });

  auditLogWriteChain = task.catch(() => ({ ok: false }));
  return task;
}

export async function fetchAuditMovementsFromCloud(
  gymId = 'default'
): Promise<{ ok: boolean; events: Record<string, any>[] }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, events: [] };
  const effectiveGymId = resolveCanonicalGymId(gymId);
  try {
    const { data, error } = await client
      .from('gyms')
      .select('id, hardware_config')
      .eq('id', effectiveGymId)
      .limit(1)
      .maybeSingle();
    if (error || !data) {
      return { ok: false, events: [] };
    }
    const hw =
      data.hardware_config && typeof data.hardware_config === 'object' ? data.hardware_config : {};
    const rawLog = Array.isArray(hw.audit_log) ? hw.audit_log : [];
    const events = rawLog
      .map((item: any) => normalizeAuditLogItem(item, effectiveGymId))
      .sort((a: any, b: any) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
      .slice(0, 50);
    return { ok: true, events };
  } catch {
    return { ok: false, events: [] };
  }
}

export const fetchAuditLogFromCloud = fetchAuditMovementsFromCloud;

/**
 * Envía un reporte de falla o sugerencia directo a `public.support_tickets`.
 */
export async function createSupportTicketInCloud({
  gymId,
  gymName,
  route,
  category = 'falla',
  subCategory = '',
  memberId = '',
  memberName = '',
  memberPhone = '',
  title,
  message,
}: {
  gymId: string;
  gymName: string;
  route: string;
  category?: 'falla' | 'sugerencia';
  subCategory?: string;
  memberId?: string;
  memberName?: string;
  memberPhone?: string;
  title: string;
  message: string;
}): Promise<{ ok: boolean; ticket?: Record<string, any>; errorCode?: string; message: string }> {
  const cleanTitle = String(title || '').trim();
  const cleanMsg = String(message || '').trim();
  if (!cleanTitle || !cleanMsg) {
    return {
      ok: false,
      errorCode: 'INVALID_TICKET',
      message: 'Escribe un asunto y descripción para el ticket.',
    };
  }

  const nowIso = new Date().toISOString();
  const cleanType = category === 'sugerencia' ? 'sugerencia' : 'falla';
  const cleanSub = String(subCategory || '').trim();
  const cleanMemberName = String(memberName || '').trim();
  const cleanMemberPhone = String(memberPhone || '').trim();
  const cleanMemberId = String(memberId || '').trim();
  const mxDate = getMexicoDateString(nowIso);
  const mxTime = new Intl.DateTimeFormat('es-MX', {
    timeZone: 'America/Mexico_City',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(nowIso));

  const metaTokens = [
    cleanSub ? `Cat: ${cleanSub}` : '',
    route ? `Pantalla: ${route}` : '',
    cleanMemberName ? `Socio: ${cleanMemberName}` : '',
    cleanMemberPhone ? `Tel: ${cleanMemberPhone}` : '',
    cleanMemberId ? `ID: ${cleanMemberId}` : '',
    `MX: ${mxDate} ${mxTime}`,
  ].filter(Boolean);

  const formattedDescription =
    metaTokens.length > 0 && !/\[.*\]/.test(cleanMsg)
      ? `[${metaTokens.join(' | ')}]\n${cleanMsg}`
      : route && !cleanMsg.includes(`[${route}]`)
      ? `[${route}] ${cleanMsg}`
      : cleanMsg;

  const row = {
    id: `TCK-${Date.now().toString(36).toUpperCase()}`,
    gym_id: resolveCloudGymFilterId(gymId),
    gym_name: String(gymName || 'BLACK HORSE').trim(),
    type: cleanType,
    title: cleanTitle,
    description: formattedDescription,
    status: 'Abierto',
    admin_reply: '',
    created_at: nowIso,
  };

  const client = getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      ticket: { ...row, category: cleanType, message: cleanMsg, route },
      errorCode: 'NO_SUPABASE_CLIENT',
      message: 'Supabase no configurado.',
    };
  }

  try {
    const { error } = await client.from('support_tickets').upsert(row, { onConflict: 'id' });
    if (error) {
      return {
        ok: false,
        ticket: { ...row, category: cleanType, message: cleanMsg, route },
        errorCode: error.code || 'SUPPORT_TICKET_ERROR',
        isNetworkError: isNetworkFailureError(error.code, error.message),
        message: error.message,
      };
    }
    return {
      ok: true,
      ticket: { ...row, category: cleanType, message: cleanMsg, route },
      message: '✅ Reporte enviado a soporte BLACK HORSE',
    };
  } catch (err: any) {
    return {
      ok: false,
      ticket: { ...row, category: cleanType, message: cleanMsg, route },
      errorCode: err?.code || 'NETWORK_ERROR',
      message: err instanceof Error ? err.message : 'Error enviando ticket.',
    };
  }
}

/**
 * Responde y actualiza el estado de un ticket en `public.support_tickets` desde el Admin Supremo.
 */
export async function updateSupportTicketReplyInCloud({
  ticketId,
  status,
  adminReply,
}: {
  ticketId: string;
  status: 'Abierto' | 'En proceso' | 'Resuelto';
  adminReply: string;
}): Promise<{ ok: boolean; errorCode?: string; message: string }> {
  const client = getSupabaseClient();
  if (!client || !ticketId) {
    return { ok: false, errorCode: 'NO_SUPABASE_CLIENT', message: 'Supabase no configurado.' };
  }
  try {
    const { error } = await client
      .from('support_tickets')
      .update({
        status,
        admin_reply: String(adminReply || '').trim(),
      })
      .eq('id', ticketId);
    if (error) {
      return { ok: false, errorCode: error.code || 'TICKET_UPDATE_ERROR', message: error.message };
    }
    return { ok: true, message: 'Respuesta guardada en el ticket ✓' };
  } catch (err: any) {
    return {
      ok: false,
      errorCode: err?.code || 'NETWORK_ERROR',
      message: err instanceof Error ? err.message : 'Error actualizando ticket.',
    };
  }
}

/**
 * Obtiene la lista fresca de tickets de `public.support_tickets` para Super Admin.
 */
export async function fetchSupportTicketsFromCloud(): Promise<{
  ok: boolean;
  tickets: Record<string, any>[];
}> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, tickets: [] };
  try {
    const { data, error } = await client
      .from('support_tickets')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(500);
    if (error || !Array.isArray(data)) {
      return { ok: false, tickets: [] };
    }
    return { ok: true, tickets: data };
  } catch {
    return { ok: false, tickets: [] };
  }
}

/**
 * Obtiene el leaderboard canónico de rachas (`rpc_get_gym_streak_leaderboard`) para un gimnasio.
 */
export async function fetchGymStreakLeaderboardFromCloud(gymId = 'default'): Promise<{
  ok: boolean;
  rows: Record<string, any>[];
}> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, rows: [] };
  const effectiveGymId = resolveCloudGymFilterId(gymId || 'default');
  try {
    const { data, error } = await client.rpc('rpc_get_gym_streak_leaderboard', {
      p_gym_id: effectiveGymId,
    });
    if (error || !Array.isArray(data)) {
      return { ok: false, rows: [] };
    }
    return {
      ok: true,
      rows: data.map((row: Record<string, any>) => hydrateMemberFromSupabaseRow(row)),
    };
  } catch {
    return { ok: false, rows: [] };
  }
}

/**
 * Lee los horarios semanales (1=Lunes .. 7=Domingo) desde `public.gym_schedules` ordenados por `day_of_week ASC`.
 */
export async function fetchGymSchedulesFromCloud(
  gymId = 'default'
): Promise<{
  ok: boolean;
  schedules: Record<string, any>[];
  errorCode?: string;
  isNetworkError?: boolean;
  message?: string;
}> {
  const client = getSupabaseClient();
  const fallback = normalizeGymSchedules();
  if (!client) {
    return { ok: false, schedules: fallback, errorCode: 'NO_SUPABASE_CLIENT', message: 'Supabase no configurado.' };
  }
  const canonicalGymId = resolveCanonicalGymId(gymId);
  try {
    const { data, error } = await client
      .from('gym_schedules')
      .select('id, gym_id, day_of_week, day_name, is_open, open_time, close_time')
      .eq('gym_id', canonicalGymId)
      .order('day_of_week', { ascending: true })
      .limit(500);

    if (error) {
      return {
        ok: false,
        schedules: fallback,
        errorCode: error.code || 'GYM_SCHEDULES_READ_ERROR',
        isNetworkError: isNetworkFailureError(error.code, error.message),
        message: error.message,
      };
    }
    return {
      ok: true,
      schedules: normalizeGymSchedules(Array.isArray(data) ? data : []),
    };
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : 'Error leyendo horarios en Supabase.';
    return {
      ok: false,
      schedules: fallback,
      errorCode: err?.code || 'NETWORK_ERROR',
      isNetworkError: isNetworkFailureError(err?.code, msg),
      message: msg,
    };
  }
}

/**
 * Guarda los 7 días de horario en `public.gym_schedules` usando `upsert`.
 */
export async function upsertGymSchedulesToCloud(
  schedules: Record<string, any>[] = [],
  gymId = 'default'
): Promise<{
  ok: boolean;
  schedules: Record<string, any>[];
  errorCode?: string;
  isNetworkError?: boolean;
  message: string;
}> {
  const normalized = normalizeGymSchedules(schedules);
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, schedules: normalized, errorCode: 'NO_SUPABASE_CLIENT', message: 'Supabase no configurado.' };
  }
  const effectiveGymId = resolveCloudGymFilterId(gymId);
  const rowsWithGym = normalized.map((row: any) => ({
    gym_id: effectiveGymId,
    day_of_week: row.day_of_week,
    day_name: row.day_name,
    is_open: Boolean(row.is_open),
    open_time: row.open_time || '06:00',
    close_time: row.close_time || '22:00',
  }));
  const rowsGlobal = normalized.map((row: any) => ({
    day_of_week: row.day_of_week,
    day_name: row.day_name,
    is_open: Boolean(row.is_open),
    open_time: row.open_time || '06:00',
    close_time: row.close_time || '22:00',
  }));

  try {
    let { data, error } = await client
      .from('gym_schedules')
      .upsert(rowsWithGym, { onConflict: 'gym_id,day_of_week' })
      .select();

    if (
      error &&
      (error.code === '42703' ||
        error.code === 'PGRST204' ||
        error.code === '42P10' ||
        /gym_id|on conflict/i.test(error.message || ''))
    ) {
      const retry = await client
        .from('gym_schedules')
        .upsert(rowsGlobal, { onConflict: 'day_of_week' })
        .select();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      return {
        ok: false,
        schedules: normalized,
        errorCode: error.code || 'GYM_SCHEDULES_UPSERT_ERROR',
        isNetworkError: isNetworkFailureError(error.code, error.message),
        message: error.message,
      };
    }

    return {
      ok: true,
      schedules: normalizeGymSchedules(Array.isArray(data) && data.length > 0 ? data : normalized),
      message: 'Horarios guardados en Supabase ✓',
    };
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : 'Error guardando horarios en Supabase.';
    return {
      ok: false,
      schedules: normalized,
      errorCode: err?.code || 'NETWORK_ERROR',
      isNetworkError: isNetworkFailureError(err?.code, msg),
      message: msg,
    };
  }
}

/**
 * Carga los planes activos desde `public.membership_plans` ordenados por `sort_order ASC` (con fallback local).
 */
export async function fetchMembershipPlansFromCloud(
  gymId = 'default'
): Promise<{
  ok: boolean;
  plans: Record<string, any>[];
  errorCode?: string;
  isNetworkError?: boolean;
  message?: string;
}> {
  const client = getSupabaseClient();
  const fallback = normalizeMembershipPlans();
  if (!client) {
    return { ok: false, plans: fallback, errorCode: 'NO_SUPABASE_CLIENT', message: 'Supabase no configurado.' };
  }
  const canonicalGymId = resolveCanonicalGymId(gymId);
  try {
    let { data, error } = await client
      .from('membership_plans')
      .select('id, name, duration_days, price, discipline, sort_order, is_active, active, gym_id')
      .eq('gym_id', canonicalGymId)
      .order('sort_order', { ascending: true })
      .limit(500);

    if (
      error &&
      (error.code === '42703' ||
        error.code === 'PGRST204' ||
        /is_active|active|discipline/i.test(error.message || ''))
    ) {
      const retry = await client
        .from('membership_plans')
        .select('*')
        .eq('gym_id', canonicalGymId)
        .order('sort_order', { ascending: true })
        .limit(500);
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      return {
        ok: false,
        plans: fallback,
        errorCode: error.code || 'MEMBERSHIP_PLANS_READ_ERROR',
        isNetworkError: isNetworkFailureError(error.code, error.message),
        message: error.message,
      };
    }

    return {
      ok: true,
      plans: normalizeMembershipPlans(Array.isArray(data) ? data : []),
    };
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : 'Error leyendo planes de membresía en Supabase.';
    return {
      ok: false,
      plans: fallback,
      errorCode: err?.code || 'NETWORK_ERROR',
      isNetworkError: isNetworkFailureError(err?.code, msg),
      message: msg,
    };
  }
}

/**
 * Crea o actualiza planes de membresía en `public.membership_plans` incluyendo `name`, `duration_days`,
 * `price`, `discipline` (`pesas` | `zumba` | `box` | `mixto`) y `sort_order`.
 */
export async function upsertMembershipPlansToCloud(
  plans: Record<string, any>[] = [],
  gymId = 'default'
): Promise<{
  ok: boolean;
  plans: Record<string, any>[];
  errorCode?: string;
  isNetworkError?: boolean;
  message: string;
}> {
  const normalized = normalizeMembershipPlans(plans);
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, plans: normalized, errorCode: 'NO_SUPABASE_CLIENT', message: 'Supabase no configurado.' };
  }
  const canonicalGymId = resolveCanonicalGymId(gymId);

  try {
    const updatedRows: Record<string, any>[] = [];

    for (let idx = 0; idx < normalized.length; idx += 1) {
      const p = normalized[idx];
      const planId = String(p.id || '').trim();
      const cleanName = String(p.name || '').trim();
      const targetGymId = resolveCanonicalGymId(p.gym_id || canonicalGymId);
      const numericPrice = Number(p.price);
      const numericDuration = Math.max(1, Math.round(Number(p.duration_days) || 30));
      const resolvedSort = Math.max(1, Math.round(Number(p.sort_order) || idx + 1));
      const resolvedDiscipline = normalizePlanDiscipline(
        p.discipline,
        `${planId} ${cleanName}`
      );
      if (!planId || !cleanName || !Number.isFinite(numericPrice) || numericPrice <= 0) {
        return {
          ok: false,
          plans: normalized,
          errorCode: 'INVALID_PLAN_PRICE',
          message: `Datos inválidos para "${cleanName || planId}".`,
        };
      }

      const updateFields: Record<string, any> = {
        name: cleanName,
        duration_days: numericDuration,
        price: numericPrice,
        discipline: resolvedDiscipline,
        sort_order: resolvedSort,
        is_active: true,
      };

      let { data, error } = await client
        .from('membership_plans')
        .update(updateFields)
        .eq('id', planId)
        .eq('gym_id', targetGymId)
        .select();

      if (
        error &&
        (error.code === '42703' || error.code === 'PGRST204')
      ) {
        const reducedUpdate = { ...updateFields };
        if (/discipline/i.test(error.message || '')) delete reducedUpdate.discipline;
        if (/is_active/i.test(error.message || '')) delete reducedUpdate.is_active;
        const retryUpd = await client
          .from('membership_plans')
          .update(reducedUpdate)
          .eq('id', planId)
          .eq('gym_id', targetGymId)
          .select();
        data = retryUpd.data;
        error = retryUpd.error;
      }

      if (error) {
        return {
          ok: false,
          plans: normalized,
          errorCode: error.code || 'MEMBERSHIP_PLANS_UPDATE_ERROR',
          isNetworkError: isNetworkFailureError(error.code, error.message),
          message: `Error actualizando "${cleanName}": ${error.message}`,
        };
      }

      if (!Array.isArray(data) || data.length === 0) {
        // Plan nuevo aún no existente para esta sucursal -> insertar
        const insertPayload: Record<string, any> = {
          id: planId,
          gym_id: targetGymId,
          ...updateFields,
        };
        let insRes = await client
          .from('membership_plans')
          .insert(insertPayload)
          .select();

        if (insRes.error && insRes.error.code === '23505') {
          const scopedId = `${planId}_${targetGymId}`.slice(0, 64);
          insRes = await client
            .from('membership_plans')
            .insert({ ...insertPayload, id: scopedId })
            .select();
        }

        if (
          insRes.error &&
          (insRes.error.code === '42703' || insRes.error.code === 'PGRST204')
        ) {
          const reducedIns = { ...insertPayload };
          if (/discipline/i.test(insRes.error.message || '')) delete reducedIns.discipline;
          if (/is_active/i.test(insRes.error.message || '')) delete reducedIns.is_active;
          insRes = await client
            .from('membership_plans')
            .insert(reducedIns)
            .select();
        }

        if (insRes.error || !Array.isArray(insRes.data) || insRes.data.length === 0) {
          return {
            ok: false,
            plans: normalized,
            errorCode: insRes.error?.code || 'ZERO_ROWS_INSERTED',
            message:
              insRes.error?.message ||
              `No se pudo guardar "${cleanName}" (id="${planId}", gym_id="${targetGymId}").`,
          };
        }

        updatedRows.push(insRes.data[0]);
      } else {
        updatedRows.push(data[0]);
      }
    }

    const syncedPlans = normalizeMembershipPlans(updatedRows);
    return {
      ok: true,
      plans: syncedPlans,
      message: 'Planes y disciplinas guardados en Supabase ✓',
    };
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : 'Error guardando planes en Supabase.';
    return {
      ok: false,
      plans: normalized,
      errorCode: err?.code || 'NETWORK_ERROR',
      isNetworkError: isNetworkFailureError(err?.code, msg),
      message: msg,
    };
  }
}

export async function deactivateMembershipPlanInCloud(
  planId: string,
  gymId = 'default'
): Promise<{ ok: boolean; message?: string }> {
  const client = getSupabaseClient();
  const cleanId = String(planId || '').trim();
  if (!client || !cleanId) return { ok: false, message: 'Plan inválido.' };
  const canonicalGymId = resolveCanonicalGymId(gymId);
  try {
    let { error } = await client
      .from('membership_plans')
      .update({ is_active: false })
      .eq('id', cleanId)
      .eq('gym_id', canonicalGymId);
    if (error && (error.code === '42703' || error.code === 'PGRST204')) {
      const delRes = await client
        .from('membership_plans')
        .delete()
        .eq('id', cleanId)
        .eq('gym_id', canonicalGymId);
      error = delRes.error;
    }
    if (error) return { ok: false, message: error.message };
    return { ok: true };
  } catch (err: any) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Error desactivando plan.',
    };
  }
}

const COACH_REQUEST_COOLDOWN_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

function computeNextAllowedAtISO(createdAtIso: string, existingNextAllowedAt?: string | null): string {
  if (existingNextAllowedAt && !Number.isNaN(Date.parse(existingNextAllowedAt))) {
    return new Date(existingNextAllowedAt).toISOString();
  }
  const baseMs = Date.parse(createdAtIso || '');
  const safeBase = Number.isNaN(baseMs) ? Date.now() : baseMs;
  return new Date(safeBase + COACH_REQUEST_COOLDOWN_DAYS * DAY_MS).toISOString();
}

export function evaluateCoachRequestCooldown(
  requests: Record<string, any>[] = [],
  memberId = '',
  memberName = ''
): {
  isLocked: boolean;
  daysRemaining: number;
  latestRequest: Record<string, any> | null;
  nextAllowedAt: string | null;
} {
  const cleanId = String(memberId || '').trim();
  const cleanName = String(memberName || '').trim().toLowerCase();
  const matching = (Array.isArray(requests) ? requests : []).filter((r) => {
    if (!r) return false;
    const rid = String(r.member_id || r.memberId || '').trim();
    const rname = String(r.member_name || r.memberNombre || '').trim().toLowerCase();
    if (cleanId && rid && rid === cleanId) return true;
    if (cleanName && rname && rname === cleanName) return true;
    return false;
  });

  if (matching.length === 0) {
    return { isLocked: false, daysRemaining: 0, latestRequest: null, nextAllowedAt: null };
  }

  const sorted = [...matching].sort((a, b) =>
    String(b.created_at || b.createdAt || '').localeCompare(String(a.created_at || a.createdAt || ''))
  );
  const latest = sorted[0];
  const nowMs = Date.now();
  const createdMs = Date.parse(latest.created_at || latest.createdAt || '');
  const nextAllowedMs = Date.parse(latest.next_allowed_at || '');
  const unlockFromCreated = Number.isFinite(createdMs)
    ? createdMs + COACH_REQUEST_COOLDOWN_DAYS * DAY_MS
    : 0;
  const effectiveUnlockMs = Math.max(
    Number.isFinite(nextAllowedMs) ? nextAllowedMs : 0,
    unlockFromCreated
  );

  if (effectiveUnlockMs > nowMs) {
    const daysRemaining = Math.max(1, Math.ceil((effectiveUnlockMs - nowMs) / DAY_MS));
    return {
      isLocked: true,
      daysRemaining,
      latestRequest: latest,
      nextAllowedAt: new Date(effectiveUnlockMs).toISOString(),
    };
  }

  return {
    isLocked: false,
    daysRemaining: 0,
    latestRequest: latest,
    nextAllowedAt: effectiveUnlockMs ? new Date(effectiveUnlockMs).toISOString() : null,
  };
}

function hydrateCoachRequestRow(row: Record<string, any>) {
  const rawType = String(row.request_type || row.requestType || 'Frecuencia 2').trim();
  const typeMatch = rawType.match(/Frecuencia\s+(\d+)\s*(?:[·:-]\s*(.+))?/i);
  const parsedFreq = typeMatch ? Number(typeMatch[1]) || 2 : Number(row.frequency) || 2;
  const parsedMuscle = typeMatch && typeMatch[2] ? typeMatch[2].trim() : String(row.muscle || '').trim();
  const statusRaw = String(row.status || row.estado || 'pendiente').trim().toLowerCase();
  const directionRaw = String(row.direction || 'member_to_coach').trim().toLowerCase();
  const direction: 'member_to_coach' | 'coach_to_member' =
    directionRaw === 'coach_to_member' ? 'coach_to_member' : 'member_to_coach';
  const createdAt = row.created_at || row.createdAt || new Date().toISOString();
  const nextAllowedAt = computeNextAllowedAtISO(createdAt, row.next_allowed_at);
  return {
    id: String(row.id || `COACH-${Date.now()}`),
    gym_id: row.gym_id || 'default',
    memberId: String(row.member_id || row.memberId || ''),
    member_id: String(row.member_id || row.memberId || ''),
    memberNombre: String(row.member_name || row.memberNombre || 'Socio'),
    member_name: String(row.member_name || row.memberNombre || 'Socio'),
    memberPhone: String(row.member_phone || row.memberPhone || ''),
    member_phone: String(row.member_phone || row.memberPhone || ''),
    coachId: String(row.coach_id || row.coachId || ''),
    coach_id: String(row.coach_id || row.coachId || ''),
    coachName: String(row.coach_name || row.coachName || ''),
    coach_name: String(row.coach_name || row.coachName || ''),
    direction,
    request_type: rawType,
    requestType: rawType,
    muscle: parsedMuscle || 'General',
    frequency: parsedFreq,
    nota: String(row.notes ?? row.nota ?? '').trim(),
    notes: String(row.notes ?? row.nota ?? '').trim(),
    status: statusRaw,
    estado: statusRaw,
    created_at: createdAt,
    createdAt,
    next_allowed_at: nextAllowedAt,
  };
}

/**
 * Consulta la última solicitud de un socio en `public.coach_requests` (por `member_id` o `member_name`).
 */
export async function fetchLatestMemberCoachRequestFromCloud({
  memberId = '',
  memberName = '',
  gymId = 'default',
}: {
  memberId?: string;
  memberName?: string;
  gymId?: string;
}): Promise<{ ok: boolean; latestRequest: Record<string, any> | null }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, latestRequest: null };
  const cleanMemberId = String(memberId || '').trim();
  const cleanMemberName = String(memberName || '').trim();
  if (!cleanMemberId && !cleanMemberName) {
    return { ok: true, latestRequest: null };
  }
  const canonicalGymId = resolveCanonicalGymId(gymId);

  try {
    let rows: Record<string, any>[] = [];
    if (cleanMemberId) {
      const byIdRes = await client
        .from('coach_requests')
        .select('*')
        .eq('gym_id', canonicalGymId)
        .eq('member_id', cleanMemberId)
        .order('created_at', { ascending: false })
        .limit(8);
      if (!byIdRes.error && Array.isArray(byIdRes.data)) {
        rows = byIdRes.data;
      }
    }

    if (rows.length === 0 && cleanMemberName) {
      const byNameRes = await client
        .from('coach_requests')
        .select('*')
        .eq('gym_id', canonicalGymId)
        .ilike('member_name', cleanMemberName)
        .order('created_at', { ascending: false })
        .limit(8);
      if (!byNameRes.error && Array.isArray(byNameRes.data)) {
        rows = byNameRes.data;
      }
    }

    const hydratedMemberReqs = rows
      .map(hydrateCoachRequestRow)
      .filter((r) => r.direction !== 'coach_to_member');
    const latest = hydratedMemberReqs[0] || null;
    return { ok: true, latestRequest: latest };
  } catch {
    return { ok: false, latestRequest: null };
  }
}

/**
 * Crea una solicitud o invitación en `public.coach_requests` (`direction: 'member_to_coach' | 'coach_to_member'`),
 * guardando `next_allowed_at = now() + 30 días` cuando aplica.
 */
export async function createCoachRequestInCloud({
  id,
  gymId = 'default',
  memberId,
  memberName,
  memberPhone = '',
  coachId = '',
  coachName = '',
  requestType = 'Asesoría',
  notes = '',
  direction = 'member_to_coach',
  bypassCooldown = false,
}: {
  id?: string;
  gymId?: string;
  memberId: string;
  memberName: string;
  memberPhone?: string;
  coachId?: string;
  coachName?: string;
  requestType?: string;
  notes?: string;
  direction?: 'member_to_coach' | 'coach_to_member';
  bypassCooldown?: boolean;
}): Promise<{
  ok: boolean;
  request: Record<string, any>;
  blockedByCooldown?: boolean;
  daysRemaining?: number;
  nextAllowedAt?: string;
  errorCode?: string;
  message: string;
}> {
  const nowIso = new Date().toISOString();
  const nextAllowedAt = new Date(Date.now() + COACH_REQUEST_COOLDOWN_DAYS * DAY_MS).toISOString();
  const cleanId = String(id || `CREQ-${Date.now()}`);
  const canonicalGymId = resolveCanonicalGymId(gymId);
  const resolvedDirection: 'member_to_coach' | 'coach_to_member' =
    direction === 'coach_to_member' ? 'coach_to_member' : 'member_to_coach';
  const minimalPayload = {
    id: cleanId,
    gym_id: canonicalGymId,
    member_id: String(memberId || ''),
    member_name: String(memberName || 'Socio').trim(),
    member_phone: String(memberPhone || '').trim(),
    request_type: String(requestType || (resolvedDirection === 'coach_to_member' ? 'Invitación de Coach' : 'Asesoría')).trim(),
    notes: String(notes || '').trim(),
    status: resolvedDirection === 'coach_to_member' ? 'pendiente' : 'pending',
    created_at: nowIso,
  };
  const extendedPayload = {
    ...minimalPayload,
    coach_id: String(coachId || '').trim() || null,
    coach_name: String(coachName || '').trim() || null,
    direction: resolvedDirection,
    next_allowed_at: nextAllowedAt,
  };
  const hydrated = hydrateCoachRequestRow({ ...extendedPayload, gym_id: canonicalGymId });
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, request: hydrated, errorCode: 'NO_SUPABASE_CLIENT', message: 'Supabase no configurado.' };
  }

  try {
    if (resolvedDirection === 'member_to_coach' && !bypassCooldown) {
      const latestRes = await fetchLatestMemberCoachRequestFromCloud({
        memberId,
        memberName,
        gymId: canonicalGymId,
      });
      if (latestRes.latestRequest) {
        const cooldown = evaluateCoachRequestCooldown([latestRes.latestRequest], memberId, memberName);
        if (cooldown.isLocked) {
          const msg = `Coach solicitado · Podrás pedir un nuevo cambio en ${cooldown.daysRemaining} ${
            cooldown.daysRemaining === 1 ? 'día' : 'días'
          }`;
          return {
            ok: false,
            request: latestRes.latestRequest,
            blockedByCooldown: true,
            daysRemaining: cooldown.daysRemaining,
            nextAllowedAt: cooldown.nextAllowedAt || undefined,
            errorCode: 'COACH_REQUEST_COOLDOWN',
            message: msg,
          };
        }
      }
    }

    let { data, error } = await client
      .from('coach_requests')
      .upsert(extendedPayload, { onConflict: 'id' })
      .select()
      .single();

    if (
      error &&
      (error.code === 'PGRST204' ||
        error.code === '42703' ||
        /coach_id|coach_name|next_allowed_at|direction/i.test(error.message || ''))
    ) {
      const { direction: _omitDir, ...withoutDirection } = extendedPayload;
      const retryWithCoach = await client
        .from('coach_requests')
        .upsert(withoutDirection, { onConflict: 'id' })
        .select()
        .single();
      if (!retryWithCoach.error) {
        data = retryWithCoach.data;
        error = null;
      } else {
        const retry = await client
          .from('coach_requests')
          .upsert(minimalPayload, { onConflict: 'id' })
          .select()
          .single();
        data = retry.data;
        error = retry.error;
      }
    }

    if (error) {
      return {
        ok: false,
        request: hydrated,
        errorCode: error.code || 'COACH_REQUEST_INSERT_ERROR',
        message: error.message,
      };
    }

    const saved = hydrateCoachRequestRow({ ...extendedPayload, ...(data || {}) });
    return {
      ok: true,
      request: saved,
      nextAllowedAt: saved.next_allowed_at,
      message:
        resolvedDirection === 'coach_to_member'
          ? 'Invitación enviada al socio.'
          : 'Tu solicitud ya está en la bandeja del coach.',
    };
  } catch (err: any) {
    return {
      ok: false,
      request: hydrated,
      errorCode: err?.code || 'NETWORK_ERROR',
      message: err instanceof Error ? err.message : 'Error enviando solicitud al coach.',
    };
  }
}

/**
 * Responde una invitación de Coach -> Socio en `public.coach_requests` y, si acepta, vincula `members.coach_id`.
 */
export async function respondToCoachInvitationInCloud({
  requestId,
  memberId,
  coachId,
  gymId = 'default',
  accept,
}: {
  requestId: string;
  memberId: string;
  coachId: string;
  gymId?: string;
  accept: boolean;
}): Promise<{
  ok: boolean;
  updatedMember?: Record<string, any> | null;
  status?: string;
  message?: string;
}> {
  const client = getSupabaseClient();
  const effectiveGymId = resolveCloudGymFilterId(gymId);
  if (!client || !requestId) {
    return { ok: false, message: 'Supabase no configurado o invitación inválida.' };
  }
  const nowIso = new Date().toISOString();
  const nextStatus = accept ? 'aceptada' : 'rechazada';

  try {
    let { error: reqError } = await client
      .from('coach_requests')
      .update({ status: nextStatus, updated_at: nowIso })
      .eq('id', requestId);

    if (
      reqError &&
      (reqError.code === 'PGRST204' ||
        reqError.code === '42703' ||
        /updated_at/i.test(reqError.message || ''))
    ) {
      const retryReq = await client
        .from('coach_requests')
        .update({ status: nextStatus })
        .eq('id', requestId);
      reqError = retryReq.error;
    }

    if (reqError) {
      return { ok: false, message: reqError.message };
    }

    let updatedMember: Record<string, any> | null = null;
    if (accept && memberId && coachId) {
      const { data: memberData, error: memberErr } = await client
        .from('members')
        .update({ coach_id: coachId, updated_at: nowIso })
        .eq('id', memberId)
        .eq('gym_id', effectiveGymId)
        .select('*')
        .maybeSingle();

      if (memberErr) {
        return { ok: false, message: memberErr.message };
      }
      updatedMember = memberData ? hydrateMemberFromSupabaseRow(memberData) : null;
    }

    return {
      ok: true,
      status: nextStatus,
      updatedMember,
      message: accept
        ? 'Coach vinculado a tu perfil correctamente.'
        : 'Invitación rechazada.',
    };
  } catch (err: any) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Error respondiendo invitación del coach.',
    };
  }
}

/**
 * Revierte un entrenamiento finalizado por error hoy en `public.members` y `public.workout_sessions`.
 */
export async function resetMemberTodayWorkoutInCloud({
  memberId,
  gymId = 'default',
  todayISO,
  wasExternal = false,
}: {
  memberId: string;
  gymId?: string;
  todayISO?: string;
  wasExternal?: boolean;
}): Promise<{
  ok: boolean;
  routine?: Record<string, any>;
  streak?: number;
  message?: string;
}> {
  const client = getSupabaseClient();
  const effectiveGymId = resolveCloudGymFilterId(gymId);
  const targetDate = todayISO || getMexicoDateString();
  const nowIso = new Date().toISOString();
  if (!client || !memberId) {
    return { ok: false, message: 'Supabase no configurado.' };
  }

  try {
    const { data: currentMember, error: fetchErr } = await client
      .from('members')
      .select('routine, streak, last_workout_completed_at')
      .eq('id', memberId)
      .eq('gym_id', effectiveGymId)
      .maybeSingle();

    if (fetchErr) {
      return { ok: false, message: fetchErr.message };
    }

    const baseRoutine =
      currentMember?.routine && typeof currentMember.routine === 'object'
        ? { ...currentMember.routine }
        : {};
    const prevCompletedDays =
      baseRoutine.completedDays && typeof baseRoutine.completedDays === 'object'
        ? { ...baseRoutine.completedDays }
        : {};
    delete prevCompletedDays[targetDate];

    const nextRoutine: Record<string, any> = {
      ...baseRoutine,
      completedDays: prevCompletedDays,
      ...(baseRoutine.lastCompletedDate === targetDate ? { lastCompletedDate: null } : {}),
    };
    if (
      typeof nextRoutine.lastWorkoutCompletedAt === 'string' &&
      getMexicoDateString(nextRoutine.lastWorkoutCompletedAt) === targetDate
    ) {
      nextRoutine.lastWorkoutCompletedAt = null;
    }

    const updatePayload: Record<string, any> = {
      routine: nextRoutine,
      last_workout_completed_at: null,
      updated_at: nowIso,
    };

    let { error: updErr } = await client
      .from('members')
      .update(updatePayload)
      .eq('id', memberId)
      .eq('gym_id', effectiveGymId);

    if (
      updErr &&
      (updErr.code === 'PGRST204' ||
        updErr.code === '42703' ||
        /last_workout_completed_at|streak/i.test(updErr.message || ''))
    ) {
      const retry = await client
        .from('members')
        .update({ routine: nextRoutine, updated_at: nowIso })
        .eq('id', memberId)
        .eq('gym_id', effectiveGymId);
      updErr = retry.error;
    }

    if (updErr) {
      return { ok: false, message: updErr.message };
    }

    const { startIso } = getLocalDayBoundsIso();
    await client
      .from('workout_sessions')
      .delete()
      .eq('member_id', String(memberId))
      .eq('gym_id', effectiveGymId)
      .gte('completed_at', startIso)
      .catch(() => null);

    return {
      ok: true,
      routine: nextRoutine,
      streak: Math.max(0, Number(currentMember?.streak) || 0),
      message: 'Sesión de hoy reiniciada correctamente.',
    };
  } catch (err: any) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Error al reiniciar el entrenamiento de hoy.',
    };
  }
}

/**
 * Lee solicitudes en `public.coach_requests` ordenadas por `created_at DESC`.
 */
export async function fetchCoachRequestsFromCloud(gymId = 'default'): Promise<{
  ok: boolean;
  requests: Record<string, any>[];
}> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, requests: [] };
  const canonicalGymId = resolveCanonicalGymId(gymId);
  try {
    const { data, error } = await client
      .from('coach_requests')
      .select('*')
      .eq('gym_id', canonicalGymId)
      .order('created_at', { ascending: false })
      .limit(200);

    if (error || !Array.isArray(data)) {
      return { ok: false, requests: [] };
    }
    return {
      ok: true,
      requests: data.map(hydrateCoachRequestRow),
    };
  } catch {
    return { ok: false, requests: [] };
  }
}

/**
 * Actualiza el estado de una solicitud en `public.coach_requests` (ej. 'atendida', 'aprobada', 'rechazada').
 */
export async function resolveCoachRequestInCloud({
  id,
  status = 'atendida',
  gymId,
}: {
  id: string;
  status?: string;
  gymId?: string;
}): Promise<{ ok: boolean; errorCode?: string; message?: string }> {
  const client = getSupabaseClient();
  if (!client || !id) return { ok: false };
  try {
    let query = client
      .from('coach_requests')
      .update({ status })
      .eq('id', id);
    if (gymId) {
      query = query.eq('gym_id', resolveCloudGymFilterId(gymId));
    }
    const { error } = await query;

    return { ok: !error, errorCode: error?.code, message: error?.message };
  } catch (err: any) {
    return { ok: false, message: err instanceof Error ? err.message : 'Error' };
  }
}

function hydrateCoachRow(row: Record<string, any>) {
  const cleanDigits = String(row.phone || row.telefono || '').replace(/\D/g, '');
  const phoneTen = cleanDigits.length >= 10 ? cleanDigits.slice(-10) : cleanDigits;
  const rawPin = String(row.pin || '').replace(/\D/g, '').slice(0, 4);
  const hasPin = Boolean(rawPin.length >= 4 || row.pin_hash || row.has_pin);
  const resolvedActive =
    row.active !== undefined && row.active !== null
      ? Boolean(row.active)
      : row.is_active !== false;
  const rawRole = String(row.role_type || 'coach').trim().toLowerCase();
  const role_type: 'coach' | 'receptionist' | 'admin' =
    rawRole === 'admin'
      ? 'admin'
      : rawRole === 'receptionist' || rawRole === 'recepcionista'
      ? 'receptionist'
      : 'coach';
  return {
    id: String(row.id || ''),
    gym_id: row.gym_id || 'default',
    name: String(row.name || row.nombre || 'Coach').trim(),
    phone: phoneTen,
    pin: rawPin.length === 4 ? rawPin : '',
    has_pin: hasPin,
    specialty: String(row.specialty || row.especialidad || 'General').trim(),
    role_type,
    can_sell_pos: Boolean(
      row.can_sell_pos ?? (role_type === 'receptionist' || role_type === 'admin')
    ),
    can_manage_stock: Boolean(row.can_manage_stock ?? (role_type === 'admin')),
    active: resolvedActive,
    is_active: resolvedActive,
    photo_url: String(row.photo_url || row.avatar_url || '').trim(),
    avatar_url: String(row.photo_url || row.avatar_url || '').trim(),
    first_login_at: row.first_login_at || null,
    created_at: row.created_at || new Date().toISOString(),
    updated_at: row.updated_at || new Date().toISOString(),
  };
}

function isValidUuidFormat(val: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    String(val || '').trim()
  );
}

/**
 * Lista coaches directamente desde `public.gym_coaches WHERE gym_id = 'default' ORDER BY created_at ASC`
 * sin sobrescribirlos con datos hardcodeados cuando Supabase devuelve filas reales.
 */
export async function fetchCoachesFromCloud(
  gymId = 'default',
  options: { activeOnly?: boolean; strictCloud?: boolean; includePinStatus?: boolean } = {}
): Promise<{ ok: boolean; fromCloud?: boolean; coaches: Record<string, any>[]; message?: string }> {
  const effectiveGymId = resolveCloudGymFilterId(gymId);
  const defaultList = DEFAULT_COACHES.map(hydrateCoachRow).filter(
    (c) => !options.activeOnly || c.active !== false
  );
  const client = getSupabaseClient();
  if (!client) {
    return {
      ok: !options.strictCloud,
      fromCloud: false,
      coaches: options.strictCloud ? [] : defaultList,
      message: 'Supabase no configurado.',
    };
  }

  const selectColumns = options.includePinStatus
    ? COACH_SUPERADMIN_COLUMNS
    : COACH_PUBLIC_COLUMNS;

  try {
    let { data, error } = await client
      .from('gym_coaches')
      .select(selectColumns)
      .eq('gym_id', effectiveGymId)
      .order('created_at', { ascending: true })
      .limit(500);

    if (error && options.includePinStatus) {
      const fallbackPublic = await client
        .from('gym_coaches')
        .select(COACH_PUBLIC_COLUMNS)
        .eq('gym_id', effectiveGymId)
        .order('created_at', { ascending: true })
        .limit(500);
      data = fallbackPublic.data;
      error = fallbackPublic.error;
    }

    if (
      error &&
      (error.code === 'PGRST204' || error.code === '42703') &&
      /created_at/i.test(error.message || '')
    ) {
      const retry = await client
        .from('gym_coaches')
        .select(COACH_PUBLIC_COLUMNS)
        .eq('gym_id', effectiveGymId)
        .limit(500);
      data = retry.data;
      error = retry.error;
    }

    if (!error && Array.isArray(data) && data.length === 0) {
      const altGym = effectiveGymId === 'default' ? 'black-horse' : effectiveGymId === 'black-horse' ? 'default' : '';
      if (altGym) {
        const altRes = await client
          .from('gym_coaches')
          .select(COACH_PUBLIC_COLUMNS)
          .eq('gym_id', altGym)
          .limit(500);
        if (!altRes.error && Array.isArray(altRes.data) && altRes.data.length > 0) {
          data = altRes.data;
        }
      }
    }

    if (error) {
      return {
        ok: false,
        fromCloud: false,
        coaches: options.strictCloud ? [] : defaultList,
        message: error.message || 'Error consultando public.gym_coaches.',
      };
    }

    const hydrated = (Array.isArray(data) ? data : []).map(hydrateCoachRow);
    const filtered = options.activeOnly
      ? hydrated.filter((c) => c.active !== false)
      : hydrated;

    if (filtered.length > 0 || options.strictCloud) {
      return { ok: true, fromCloud: true, coaches: filtered };
    }

    return { ok: true, fromCloud: true, coaches: defaultList };
  } catch (err: any) {
    return {
      ok: false,
      fromCloud: false,
      coaches: options.strictCloud ? [] : defaultList,
      message: err instanceof Error ? err.message : 'Error consultando public.gym_coaches.',
    };
  }
}

/**
 * Crea o actualiza un coach directamente en `public.gym_coaches`
 * guardando `name`, `phone`, `specialty`, `active` y `gym_id`.
 */
export async function upsertCoachInCloud(
  coach: Record<string, any>,
  gymId = 'default'
): Promise<{ ok: boolean; coach: Record<string, any>; errorCode?: string; message: string }> {
  const nowIso = new Date().toISOString();
  const effectiveGymId = resolveCloudGymFilterId(gymId || coach.gym_id);
  const incomingIdForPin = String(coach.id || '').trim();
  const isUpdatingExistingCoach = Boolean(incomingIdForPin && !/^COACH-/i.test(incomingIdForPin));
  const cleanName = String(coach.name || coach.nombre || 'Coach').trim();
  const cleanPhone = String(coach.phone || coach.telefono || '').replace(/\D/g, '').slice(-10);
  const autoPhonePin = cleanPhone.length >= 4 ? cleanPhone.slice(-4) : '';
  const explicitPinDigits = String(coach.pin ?? '').replace(/\D/g, '').slice(0, 4);
  const cleanPin =
    explicitPinDigits.length === 4
      ? explicitPinDigits
      : isUpdatingExistingCoach && String(coach.pin ?? '').trim() === ''
      ? ''
      : autoPhonePin.length === 4
      ? autoPhonePin
      : '1234';
  const cleanSpecialty = String(coach.specialty || coach.especialidad || 'Hipertrofia y Fuerza').trim();
  const resolvedActive =
    coach.active !== undefined && coach.active !== null
      ? Boolean(coach.active)
      : coach.is_active !== false;

  const rawRoleType = String(coach.role_type || 'coach').trim().toLowerCase();
  const resolvedRoleType: 'coach' | 'receptionist' | 'admin' =
    rawRoleType === 'admin'
      ? 'admin'
      : rawRoleType === 'receptionist' || rawRoleType === 'recepcionista'
      ? 'receptionist'
      : 'coach';
  const resolvedCanSellPos = Boolean(
    coach.can_sell_pos ?? (resolvedRoleType === 'receptionist' || resolvedRoleType === 'admin')
  );
  const resolvedCanManageStock = Boolean(
    coach.can_manage_stock ?? (resolvedRoleType === 'admin')
  );

  const baseFields = {
    gym_id: effectiveGymId,
    name: cleanName,
    phone: cleanPhone,
    specialty: cleanSpecialty,
    role_type: resolvedRoleType,
    can_sell_pos: resolvedCanSellPos,
    can_manage_stock: resolvedCanManageStock,
    active: resolvedActive,
  };

  const hydrated = hydrateCoachRow({ ...baseFields, id: coach.id || '', pin: cleanPin });
  const client = getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      coach: hydrated,
      errorCode: 'NO_SUPABASE_CLIENT',
      message: 'Supabase no configurado en este entorno.',
    };
  }

  const runWriteWithColumnFallback = async (
    mode: 'update' | 'upsert' | 'insert',
    targetId?: string
  ) => {
    const buildPayload = (
      withUpdatedAt: boolean,
      withPin: boolean,
      activeCol: 'active' | 'is_active',
      withPhoto = true
    ) => {
      const p: Record<string, any> = {
        gym_id: effectiveGymId,
        name: cleanName,
        phone: cleanPhone,
        specialty: cleanSpecialty,
        role_type: resolvedRoleType,
        can_sell_pos: resolvedCanSellPos,
        can_manage_stock: resolvedCanManageStock,
        [activeCol]: resolvedActive,
      };
      const resolvedPhoto = coach.photo_url !== undefined ? coach.photo_url : coach.avatar_url;
      if (withPhoto && resolvedPhoto !== undefined) {
        p.photo_url = resolvedPhoto ? String(resolvedPhoto).trim() : null;
      }
      if (withPin && cleanPin.length === 4) {
        p.pin = cleanPin;
      }
      if (withUpdatedAt) {
        p.updated_at = nowIso;
      }
      if ((mode === 'upsert' || (mode === 'insert' && targetId)) && targetId) {
        p.id = targetId;
      }
      return p;
    };

    const exec = async (
      withUpdatedAt: boolean,
      withPin: boolean,
      activeCol: 'active' | 'is_active',
      withPhoto = true
    ) => {
      const payload = buildPayload(withUpdatedAt, withPin, activeCol, withPhoto);
      if (mode === 'update' && targetId) {
        return client
          .from('gym_coaches')
          .update(payload)
          .eq('id', targetId)
          .select(COACH_PUBLIC_COLUMNS)
          .maybeSingle();
      }
      if (mode === 'upsert') {
        return client
          .from('gym_coaches')
          .upsert(payload, { onConflict: 'id' })
          .select(COACH_PUBLIC_COLUMNS)
          .single();
      }
      return client
        .from('gym_coaches')
        .insert(payload)
        .select(COACH_PUBLIC_COLUMNS)
        .single();
    };

    let res = await exec(true, true, 'active', true);
    if (
      res.error &&
      (res.error.code === 'PGRST204' || res.error.code === '42703') &&
      /photo_url|avatar_url/i.test(res.error.message || '')
    ) {
      res = await exec(true, true, 'active', false);
    }
    if (
      res.error &&
      (res.error.code === 'PGRST204' || res.error.code === '42703') &&
      /updated_at/i.test(res.error.message || '')
    ) {
      res = await exec(false, true, 'active', false);
    }
    if (
      res.error &&
      (res.error.code === 'PGRST204' || res.error.code === '42703') &&
      /\bpin\b/i.test(res.error.message || '')
    ) {
      res = await exec(false, false, 'active');
    }
    if (
      res.error &&
      (res.error.code === 'PGRST204' || res.error.code === '42703') &&
      /\bactive\b/i.test(res.error.message || '')
    ) {
      res = await exec(false, true, 'is_active');
    }
    return res;
  };

  try {
    const incomingId = String(coach.id || '').trim();
    const isLocalSyntheticId = /^COACH-/i.test(incomingId);

    // 1. Si trae ID real, actualizar directamente por ID
    if (incomingId && !isLocalSyntheticId) {
      let updateRes = await runWriteWithColumnFallback('update', incomingId);
      if (!updateRes.error && updateRes.data) {
        return {
          ok: true,
          coach: hydrateCoachRow(updateRes.data),
          message: 'Coach actualizado en la nube',
        };
      }
      if (updateRes.error && updateRes.error.code !== '22P02') {
        return {
          ok: false,
          coach: hydrated,
          errorCode: updateRes.error.code,
          message: updateRes.error.message || 'Error actualizando coach en public.gym_coaches.',
        };
      }
    }

    // 2. Si es un coach semilla (ej. Osvaldo Sánchez / Jesús Vilchis con ID local) buscar su fila real en la nube por nombre
    if (isLocalSyntheticId || !incomingId) {
      const existingByName = await client
        .from('gym_coaches')
        .select('id')
        .eq('gym_id', effectiveGymId)
        .ilike('name', cleanName)
        .limit(1);

      const matchedCloudId = existingByName.data?.[0]?.id;
      if (matchedCloudId) {
        const patchRes = await runWriteWithColumnFallback('update', String(matchedCloudId));
        if (!patchRes.error && patchRes.data) {
          return {
            ok: true,
            coach: hydrateCoachRow(patchRes.data),
            message: 'Coach actualizado en la nube',
          };
        }
        if (patchRes.error) {
          return {
            ok: false,
            coach: hydrated,
            errorCode: patchRes.error.code,
            message: patchRes.error.message || 'Error actualizando coach en public.gym_coaches.',
          };
        }
      }
    }

    // 3. Alta nueva o upsert limpio (dejando a Postgres generar UUID o usando UUID generado si se requiere)
    let writeRes = incomingId && isValidUuidFormat(incomingId)
      ? await runWriteWithColumnFallback('upsert', incomingId)
      : await runWriteWithColumnFallback('insert');

    if (
      writeRes.error &&
      (/null value in column "id"/i.test(writeRes.error.message || '') ||
        writeRes.error.code === '23502')
    ) {
      const generatedUuid = ensureValidUuid();
      writeRes = await runWriteWithColumnFallback('upsert', generatedUuid);
    }

    if (writeRes.error || !writeRes.data) {
      return {
        ok: false,
        coach: hydrated,
        errorCode: writeRes.error?.code || 'GYM_COACHES_UPSERT_ERROR',
        message: writeRes.error?.message || 'Supabase rechazó el guardado en public.gym_coaches.',
      };
    }

    return {
      ok: true,
      coach: hydrateCoachRow(writeRes.data),
      message: 'Coach actualizado en la nube',
    };
  } catch (err: any) {
    return {
      ok: false,
      coach: hydrated,
      errorCode: err?.code || 'NETWORK_ERROR',
      message: err instanceof Error ? err.message : 'Error de red guardando en public.gym_coaches.',
    };
  }
}

/**
 * Sube la foto de perfil del coach (<= 500x500 JPEG) al bucket público `member-photos` en `coaches/${coach.id}.jpg`
 * con `upsert: true`, agrega `?v=${Date.now()}` anti-caché, guarda en `public.gym_coaches.photo_url`
 * y sincroniza de inmediato `localStorage` (`gym_coach_session`).
 */
export async function uploadCoachAvatarToStorageAndCloud({
  blobOrFile,
  coachId,
  coachName = '',
  gymId = 'black-horse',
}: {
  blobOrFile: Blob | File;
  coachId: string;
  coachName?: string;
  gymId?: string;
}): Promise<{ ok: boolean; photoUrl?: string; avatarUrl?: string; coach?: Record<string, any>; message?: string }> {
  const client = getSupabaseClient();
  if (!client || !blobOrFile || !coachId) {
    return { ok: false, message: 'Faltan datos o Supabase no configurado.' };
  }

  const effectiveGymId = resolveCloudGymFilterId(gymId || 'default');
  const rawId = String(coachId || '').trim();

  try {
    // Resolver ID real en public.gym_coaches si el ID local es sintético (COACH-...)
    let targetCoachId = rawId;
    if (/^(COACH-|coach-)/i.test(rawId) && coachName) {
      const existingByName = await client
        .from('gym_coaches')
        .select('id')
        .eq('gym_id', effectiveGymId)
        .ilike('name', coachName.trim())
        .limit(1);
      if (existingByName.data?.[0]?.id) {
        targetCoachId = String(existingByName.data[0].id);
      }
    }

    const safeId = targetCoachId.replace(/[^a-zA-Z0-9_-]/g, '') || 'coach';
    const versionStamp = Date.now();
    const storagePath = `coaches/${safeId}.jpg`;

    const { error: uploadErr } = await client.storage
      .from('member-photos')
      .upload(storagePath, blobOrFile, {
        cacheControl: '3600',
        upsert: true,
        contentType: 'image/jpeg',
      });

    if (uploadErr) {
      return {
        ok: false,
        message: `Error subiendo foto a member-photos: ${uploadErr.message}`,
      };
    }

    const { data: urlData } = client.storage.from('member-photos').getPublicUrl(storagePath);
    const rawPublicUrl = String(urlData?.publicUrl || '').trim();
    if (!rawPublicUrl) {
      return { ok: false, message: 'No se obtuvo la URL pública de la foto del coach.' };
    }

    const basePublicUrl = rawPublicUrl.split('?')[0];
    const cacheBustedUrl = `${basePublicUrl}?v=${versionStamp}`;

    const nowIso = new Date().toISOString();
    let { data: updatedRow, error: updateErr } = await client
      .from('gym_coaches')
      .update({ photo_url: cacheBustedUrl, updated_at: nowIso })
      .eq('id', targetCoachId)
      .select(COACH_PUBLIC_COLUMNS)
      .maybeSingle();

    if (
      updateErr &&
      (updateErr.code === 'PGRST204' || updateErr.code === '42703') &&
      /updated_at/i.test(updateErr.message || '')
    ) {
      const retry = await client
        .from('gym_coaches')
        .update({ photo_url: cacheBustedUrl })
        .eq('id', targetCoachId)
        .select(COACH_PUBLIC_COLUMNS)
        .maybeSingle();
      updatedRow = retry.data;
      updateErr = retry.error;
    }

    if (updateErr) {
      return {
        ok: false,
        photoUrl: cacheBustedUrl,
        avatarUrl: cacheBustedUrl,
        message: `Foto subida pero error actualizando photo_url en gym_coaches: ${updateErr.message}`,
      };
    }

    const hydratedCoach = updatedRow ? hydrateCoachRow(updatedRow) : undefined;
    try {
      const currentStored = loadCoachSession();
      if (
        currentStored &&
        (String(currentStored.id) === rawId || String(currentStored.id) === targetCoachId)
      ) {
        saveCoachSession({
          ...currentStored,
          ...(hydratedCoach || {}),
          photo_url: cacheBustedUrl,
          avatar_url: cacheBustedUrl,
        });
      }
    } catch {
      // Ignore storage errors
    }

    return {
      ok: true,
      photoUrl: cacheBustedUrl,
      avatarUrl: cacheBustedUrl,
      coach: hydratedCoach,
      message: 'Foto de perfil actualizada en la nube ✓',
    };
  } catch (err: any) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Error subiendo foto de perfil del coach.',
    };
  }
}

/**
 * Autentica un miembro del staff (Coach o Recepcionista) validando Teléfono (10 dígitos) y PIN (4 dígitos)
 * vía `/api/portal-auth` (JWT real de Supabase) o fallback `rpc_authenticate_coach_portal` en dev local.
 */
export async function authenticateCoachPortalInSupabase({
  phone,
  pin,
  gymId = 'default',
}: {
  phone: string;
  pin: string;
  gymId?: string;
}): Promise<{ ok: boolean; locked?: boolean; coach?: Record<string, any>; message?: string }> {
  const cleanPhone = String(phone || '').replace(/\D/g, '').slice(-10);
  const cleanPin = String(pin || '').trim();
  if (cleanPhone.length !== 10 || !/^\d{4}$/.test(cleanPin)) {
    return { ok: false, message: 'Teléfono de 10 dígitos y PIN de 4 dígitos requeridos.' };
  }
  const effectiveGymId = resolveCloudGymFilterId(gymId);
  const endpointRes = await requestPortalAuthEndpoint({
    mode: 'coach',
    gymId: effectiveGymId,
    phone: cleanPhone,
    pin: cleanPin,
  });

  if (endpointRes.reachable) {
    const data = endpointRes.data || {};
    if (data?.ok && data?.coach) {
      await applyPortalSupabaseSession(data.session);
      return { ok: true, coach: hydrateCoachRow(data.coach) };
    }
    return {
      ok: false,
      locked: Boolean(data?.locked),
      message: data?.message || 'Teléfono o PIN incorrecto, o coach inactivo.',
    };
  }

  // Fallback dev local sin /api: RPC directo en Supabase
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, message: 'Supabase no configurado.' };
  }
  try {
    const { data: rpcData, error: rpcErr } = await client.rpc('rpc_authenticate_coach_portal', {
      p_gym_id: effectiveGymId,
      p_phone: cleanPhone,
      p_pin: cleanPin,
    });
    if (rpcErr) {
      return { ok: false, message: rpcErr.message || 'No fue posible autenticar en Supabase.' };
    }
    if (rpcData?.ok && rpcData?.coach) {
      return { ok: true, coach: hydrateCoachRow(rpcData.coach) };
    }
    return {
      ok: false,
      locked: Boolean(rpcData?.locked),
      message: rpcData?.message || 'Teléfono o PIN incorrecto, o coach inactivo.',
    };
  } catch (err: any) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Error consultando Supabase.',
    };
  }
}

export async function verifyStaffPinInCloud({
  gymId = 'default',
  coachId,
  pin,
}: {
  gymId?: string;
  coachId: string;
  pin: string;
}): Promise<{
  ok: boolean;
  locked?: boolean;
  coach?: Record<string, any>;
  token?: string;
  refreshToken?: string;
  sessionAttached?: boolean;
  sessionStatus?: string;
  message?: string;
}> {
  const cleanId = String(coachId || '').trim();
  const cleanPin = String(pin || '').replace(/\D/g, '').trim();
  if (!cleanId || !/^\d{4}$/.test(cleanPin)) {
    return { ok: false, message: 'ID de personal y PIN de 4 dígitos requeridos.' };
  }
  const effectiveGymId = resolveCloudGymFilterId(gymId);
  const endpointRes = await requestPortalAuthEndpoint({
    mode: 'staff_pin',
    gymId: effectiveGymId,
    coachId: cleanId,
    pin: cleanPin,
  });

  if (endpointRes.reachable) {
    const data = endpointRes.data || {};
    if (data?.ok && data?.coach) {
      const accessToken = String(data.session?.access_token || '').trim();
      const refreshToken = String(data.session?.refresh_token || '').trim();
      const sessionAttached =
        accessToken && refreshToken
          ? await applyPortalSupabaseSession(data.session)
          : false;
      if (accessToken && sessionAttached && typeof window !== 'undefined' && window.localStorage) {
        try {
          window.localStorage.setItem('jso_staff_access_token', accessToken);
        } catch {
          // ignore storage error
        }
      }
      return {
        ok: true,
        coach: hydrateCoachRow(data.coach),
        token: sessionAttached ? accessToken : '',
        refreshToken: sessionAttached ? refreshToken : '',
        sessionAttached,
        sessionStatus: String(
          data.sessionStatus || (!accessToken ? 'session_null' : sessionAttached ? 'ok' : 'set_session_failed')
        ),
      };
    }
    return {
      ok: false,
      locked: Boolean(data?.locked),
      message: data?.message || 'PIN incorrecto para este perfil de personal.',
    };
  }

  // Fallback dev local sin /api: RPC directo en Supabase
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, message: 'Supabase no configurado.' };
  }
  try {
    const { data: rpcData, error: rpcErr } = await client.rpc('rpc_verify_staff_pin', {
      p_gym_id: effectiveGymId,
      p_coach_id: cleanId,
      p_pin: cleanPin,
    });
    if (rpcErr) {
      return { ok: false, message: rpcErr.message || 'Error verificando PIN en Supabase.' };
    }
    if (rpcData?.ok && rpcData?.coach) {
      return {
        ok: true,
        coach: hydrateCoachRow(rpcData.coach),
        token: '',
        refreshToken: '',
        sessionAttached: false,
        sessionStatus: endpointRes.status ? `api_http_${endpointRes.status}` : 'api_unreachable',
      };
    }
    return {
      ok: false,
      locked: Boolean(rpcData?.locked),
      message: rpcData?.message || 'PIN incorrecto para este perfil de personal.',
    };
  } catch (err: any) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Error verificando PIN en Supabase.',
    };
  }
}

export function hydrateGymMachineRow(row: Record<string, any>) {
  const rawStateText = `${row.estado ?? ''} ${row.status ?? ''}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
  const isMarkedBroken =
    row.is_active === false ||
    /\b(mantenimiento|broken|out_of_service|fuera de servicio|descompuesta|inactiva|inactive)\b/.test(
      rawStateText
    );
  const isActive = !isMarkedBroken;
  const isExerciseFlag =
    row.is_exercise !== false &&
    row.is_exercise !== 'false' &&
    row.is_exercise !== 0 &&
    row.is_exercise !== '0';
  const isExercise = isExerciseFlag && isExerciseEquipmentRecord(row);
  const qty = Math.max(1, Number(row.quantity ?? row.unidades_totales ?? row.unidadesTotales ?? 1) || 1);
  return normalizeMachineRecord({
    id: String(row.id || ''),
    gym_id: row.gym_id || 'default',
    category: row.category || 'Torso, espalda y abdomen',
    name: row.name || row.nombre || 'Equipo',
    nombre: row.name || row.nombre || 'Equipo',
    quantity: qty,
    unidadesTotales: qty,
    unidadesDisponibles: isActive ? qty : 0,
    notes: row.notes ?? row.notas ?? '',
    notas: row.notes ?? row.notas ?? '',
    is_active: isActive,
    is_exercise: isExercise,
    estado: isActive ? 'activa' : String(row.estado || 'mantenimiento').trim(),
    equipment_type: String(row.equipment_type || '').trim(),
    status: String(row.status || (isActive ? 'operativa' : 'mantenimiento')).trim(),
    issue_note: String(row.issue_note || '').trim(),
    reported_by: String(row.reported_by || '').trim(),
    reported_at: row.reported_at || null,
    sort_order: Number(row.sort_order ?? 0) || 0,
    updated_at: row.updated_at || new Date().toISOString(),
  });
}

/**
 * Lee el catálogo real de máquinas desde `public.gym_machines` ordenado por `sort_order ASC`.
 */
export async function fetchGymMachinesFromCloud(gymId = 'default'): Promise<{
  ok: boolean;
  machines: Record<string, any>[];
}> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, machines: [] };
  const effectiveGymId = resolveCloudGymFilterId(gymId);
  try {
    let { data, error } = await client
      .from('gym_machines')
      .select('*')
      .eq('gym_id', effectiveGymId)
      .is('deleted_at', null)
      .order('sort_order', { ascending: true })
      .limit(500);

    if (
      error &&
      (error.code === 'PGRST204' ||
        error.code === '42703' ||
        /deleted_at|sort_order/i.test(error.message || ''))
    ) {
      const retry = await client
        .from('gym_machines')
        .select('*')
        .eq('gym_id', effectiveGymId)
        .limit(500);
      data = retry.data;
      error = retry.error;
    }

    if (error || !Array.isArray(data)) {
      return { ok: false, machines: [] };
    }
    return {
      ok: true,
      machines: data.map(hydrateGymMachineRow).filter((m) => m.is_exercise !== false),
    };
  } catch {
    return { ok: false, machines: [] };
  }
}

/**
 * Soft Delete de una máquina en `public.gym_machines` (`deleted_at`, `is_active: false`) aislado por `gym_id`.
 */
export async function deleteGymMachineInCloud(
  machineId: string,
  gymId = 'default'
): Promise<{ ok: boolean; message?: string }> {
  const client = getSupabaseClient();
  const cleanId = String(machineId || '').trim();
  if (!client || !cleanId) return { ok: false, message: 'ID de máquina inválido.' };
  const canonicalGymId = resolveCanonicalGymId(gymId);
  const nowIso = new Date().toISOString();
  try {
    const { error } = await client
      .from('gym_machines')
      .update({ deleted_at: nowIso, is_active: false })
      .eq('id', cleanId)
      .eq('gym_id', canonicalGymId);
    if (error) {
      return { ok: false, message: error.message };
    }
    return { ok: true, message: 'Máquina archivada (soft delete) en Supabase ✓' };
  } catch (err: any) {
    return { ok: false, message: err instanceof Error ? err.message : 'Error eliminando máquina.' };
  }
}

/**
 * Crea o actualiza una máquina en `public.gym_machines` (`id`, `category`, `name`, `quantity`, `notes`, `is_active`, `sort_order`).
 */
export async function upsertGymMachineInCloud(
  machine: Record<string, any>,
  gymId = 'default'
): Promise<{ ok: boolean; machine: Record<string, any>; message?: string }> {
  const nowIso = new Date().toISOString();
  const effectiveGymId = resolveCloudGymFilterId(gymId || machine.gym_id);
  const normalized = normalizeMachineRecord(machine);
  const minimalRow = {
    id: String(normalized.id || `MAC-${Date.now().toString().slice(-5)}`),
    category: normalized.category || 'Torso, espalda y abdomen',
    name: normalized.name || normalized.nombre || 'Equipo',
    quantity: Math.max(1, Number(normalized.quantity ?? normalized.unidadesTotales ?? 1) || 1),
    notes: String(normalized.notes ?? normalized.notas ?? '').trim(),
    is_active: normalized.is_active !== false && normalized.estado === 'activa',
    sort_order: Number(normalized.sort_order ?? 0) || 0,
  };
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, machine: normalized, message: 'Supabase no configurado.' };
  }
  try {
    let { data, error } = await client
      .from('gym_machines')
      .upsert({ ...minimalRow, gym_id: effectiveGymId, updated_at: nowIso }, { onConflict: 'id' })
      .select()
      .single();

    if (
      error &&
      (error.code === 'PGRST204' ||
        error.code === '42703' ||
        /gym_id|updated_at/i.test(error.message || ''))
    ) {
      const retry = await client
        .from('gym_machines')
        .upsert(minimalRow, { onConflict: 'id' })
        .select()
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      return { ok: false, machine: normalized, message: error.message };
    }
    return {
      ok: true,
      machine: hydrateGymMachineRow(data || minimalRow),
      message: `Máquina "${minimalRow.name}" sincronizada en Supabase.`,
    };
  } catch (err: any) {
    return {
      ok: false,
      machine: normalized,
      message: err instanceof Error ? err.message : 'Error sincronizando máquina.',
    };
  }
}

const MEMBER_ROUTINES_CACHE_PREFIX = 'jso_member_routines_cache_v1_';

function loadCachedMemberRoutines(gymId = 'default'): Record<string, any>[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(`${MEMBER_ROUTINES_CACHE_PREFIX}${gymId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveCachedMemberRoutine(gymId = 'default', routine: Record<string, any>) {
  try {
    if (typeof window === 'undefined' || !window.localStorage || !routine) return;
    const prev = loadCachedMemberRoutines(gymId);
    const nextId = String(routine.id || '').trim();
    const filtered = prev.filter((r) => {
      if (!r) return false;
      if (nextId && r.id) return String(r.id) !== nextId;
      if (routine.is_general) return true;
      return r?.is_general || String(r?.member_id || '') !== String(routine.member_id || '');
    });
    window.localStorage.setItem(
      `${MEMBER_ROUTINES_CACHE_PREFIX}${gymId}`,
      JSON.stringify([routine, ...filtered].slice(0, 250))
    );
  } catch {
    // ignore storage quota errors
  }
}

function parseJsonArraySafe(raw: unknown): any[] {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function sanitizeRoutineText(value: unknown, maxLen = 200): string {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen)
    .trim();
}

function sanitizeRoutineMediaUrl(value: unknown): string {
  const raw = String(value ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim();
  if (!raw || raw.length > 500) return '';
  if (raw.startsWith('/') && !raw.startsWith('//')) return raw;
  if (/^https:\/\//i.test(raw)) {
    try {
      const parsed = new URL(raw);
      return parsed.protocol === 'https:' ? raw : '';
    } catch {
      return '';
    }
  }
  return '';
}

function normalizeRoutineExerciseItem(
  ex: any,
  dIdx: number,
  eIdx: number,
  usedDayUids?: Set<string>
) {
  const notesStr = sanitizeRoutineText(ex?.notes || ex?.notas || ex?.techNote || '', 500);
  const techNote = sanitizeRoutineText(ex?.techNote || '', 500);
  const noteRestMatch = notesStr.match(/descanso\s*(\d+)/i);
  const parsedNoteRest = noteRestMatch ? Number(noteRestMatch[1]) : NaN;
  const rawRestCandidate = Number(
    ex?.rest_seconds ??
      ex?.descansoSeg ??
      parseInt(String(ex?.rest || ex?.descanso || ''), 10)
  );
  const baseRest =
    Number.isFinite(rawRestCandidate) && rawRestCandidate > 0
      ? rawRestCandidate
      : Number.isFinite(parsedNoteRest) && parsedNoteRest > 0
      ? parsedNoteRest
      : 90;
  const restSeconds = Math.min(600, Math.max(10, Math.round(baseRest)));
  const rawCategory = sanitizeRoutineText(
    ex?.category || ex?.muscle_group || ex?.grupoMuscular || ex?.muscle || '',
    80
  );
  const muscleGroup = sanitizeRoutineText(
    ex?.muscle_group || ex?.grupoMuscular || rawCategory || '',
    80
  );
  const equipmentType = sanitizeRoutineText(ex?.equipment_type || '', 80);
  const machineName = sanitizeRoutineText(ex?.machine_name || '', 80);
  const name =
    sanitizeRoutineText(
      ex?.name || ex?.nombre || ex?.ejercicio || `Ejercicio ${eIdx + 1}`,
      160
    ) || `Ejercicio ${eIdx + 1}`;
  const reps = sanitizeRoutineText(ex?.reps || '12', 60) || '12';
  const rawSeries = sanitizeRoutineText(ex?.series ?? ex?.sets ?? '4', 16) || '4';
  const resolvedMachineId = ex?.machineId || ex?.machine_id ? String(ex?.machineId || ex?.machine_id) : null;
  const supersetGroup = sanitizeRoutineText(ex?.supersetGroup || '', 24)
    .toUpperCase()
    .replace(/[^A-Z0-9 _-]/g, '')
    .trim()
    .slice(0, 16);
  const supersetId = sanitizeRoutineText(ex?.supersetId || '', 64);
  const tempo = sanitizeRoutineText(ex?.tempo || '', 32);
  const techniqueType = sanitizeRoutineText(ex?.techniqueType || '', 32);
  const techniqueNote = sanitizeRoutineText(ex?.techniqueNote || '', 500);
  const dropset = Boolean(ex?.dropset || ex?.drop_set || techniqueType === 'dropset');
  const animationUrl = sanitizeRoutineMediaUrl(ex?.animation_url);
  const candidateUid = sanitizeRoutineText(ex?.uid || '', 80);
  let resolvedUid = candidateUid || `EX-${dIdx + 1}-${eIdx + 1}`;
  if (usedDayUids) {
    if (usedDayUids.has(resolvedUid)) {
      const base = resolvedUid;
      let suffixIdx = eIdx + 1;
      resolvedUid = `${base}-${suffixIdx}`;
      while (usedDayUids.has(resolvedUid)) {
        suffixIdx += 1;
        resolvedUid = `${base}-${suffixIdx}`;
      }
    }
    usedDayUids.add(resolvedUid);
  }
  return {
    uid: resolvedUid,
    sourceType: ex?.sourceType === 'calistenia' || !resolvedMachineId ? 'calistenia' : 'machine',
    machineId: resolvedMachineId,
    machine_id: resolvedMachineId || '',
    category: rawCategory,
    muscle_group: muscleGroup,
    equipment_type: equipmentType,
    machine_name: machineName,
    name,
    series: rawSeries,
    sets: rawSeries,
    reps,
    rest_seconds: restSeconds,
    descansoSeg: restSeconds,
    rest: `${restSeconds}s`,
    notes: notesStr,
    notas: notesStr,
    animation_url: animationUrl,
    ...(supersetGroup ? { supersetGroup } : {}),
    ...(supersetId ? { supersetId } : {}),
    ...(techNote ? { techNote } : {}),
    ...(tempo ? { tempo } : {}),
    ...(techniqueType && techniqueType !== 'normal' ? { techniqueType } : {}),
    ...(techniqueNote ? { techniqueNote } : {}),
    ...(dropset ? { dropset: true } : {}),
  };
}

export function hydrateMemberRoutineRow(row: Record<string, any>) {
  const rawDaysConfig = parseJsonArraySafe(row.days_config ?? row.days ?? row.routine_data ?? row.dias);
  const rawFlatExercises = parseJsonArraySafe(row.exercises);

  let days: any[] = [];
  if (rawDaysConfig.length > 0 && Array.isArray(rawDaysConfig[0]?.exercises)) {
    days = rawDaysConfig.map((d: any, dIdx: number) => {
      const fullDayLabel = String(d?.label || d?.day || d?.name || `Día ${dIdx + 1}`).trim();
      const splitFocus = fullDayLabel.includes('·')
        ? fullDayLabel.split('·').slice(1).join('·').trim()
        : '';
      const usedDayUids = new Set<string>();
      const modByMember = Boolean(d?.modified_by_member);
      const modAt = d?.modified_at ? String(d.modified_at).trim() : '';
      const modNote = d?.modified_note ? sanitizeRoutineText(d.modified_note, 220) : '';
      return {
        dayIndex: Number(d?.dayIndex ?? dIdx + 1) || dIdx + 1,
        dayKey: String(d?.dayKey || '').trim(),
        day: String(d?.day || d?.label || fullDayLabel).trim(),
        label: fullDayLabel,
        focus: String(d?.focus || splitFocus).trim(),
        ...(modByMember ? { modified_by_member: true } : {}),
        ...(modAt ? { modified_at: modAt } : {}),
        ...(modNote ? { modified_note: modNote } : {}),
        ...(d?.last_modified_by ? { last_modified_by: sanitizeRoutineText(d.last_modified_by, 40) } : {}),
        ...(d?.last_modified_at ? { last_modified_at: String(d.last_modified_at).trim() } : {}),
        ...(d?.last_change_summary ? { last_change_summary: sanitizeRoutineText(d.last_change_summary, 240) } : {}),
        exercises: Array.isArray(d?.exercises)
          ? d.exercises.map((ex: any, eIdx: number) =>
              normalizeRoutineExerciseItem(ex, dIdx, eIdx, usedDayUids)
            )
          : [],
      };
    });
  } else if (rawFlatExercises.length > 0) {
    // Reconstruir días desde exercises planos agrupando por dayIndex
    const dayMap = new Map<number, { label: string; focus: string; dayKey: string; exercises: any[] }>();
    const uidSetsByDay = new Map<number, Set<string>>();
    rawFlatExercises.forEach((ex: any, idx: number) => {
      const dIdx = Math.max(1, Number(ex?.dayIndex || 1));
      if (!dayMap.has(dIdx)) {
        dayMap.set(dIdx, {
          label: String(ex?.dayLabel || `Día ${dIdx}`),
          focus: String(ex?.dayFocus || ''),
          dayKey: String(ex?.dayKey || ''),
          exercises: [],
        });
        uidSetsByDay.set(dIdx, new Set<string>());
      }
      const bucket = dayMap.get(dIdx)!;
      const dayUidSet = uidSetsByDay.get(dIdx)!;
      bucket.exercises.push(normalizeRoutineExerciseItem(ex, dIdx - 1, idx, dayUidSet));
    });
    days = Array.from(dayMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([dIdx, bucket]) => ({
        dayIndex: dIdx,
        dayKey: bucket.dayKey,
        label: bucket.label,
        focus: bucket.focus,
        exercises: bucket.exercises,
      }));
  }

  const isGeneral = Boolean(row.is_general);
  const coachId = String(row.coach_id || row.coachId || '').trim() || null;
  const coachName = String(row.coach_name || row.assigned_by_name || 'Admin').trim() || 'Admin';
  const assignedRole =
    row.assigned_by_role === 'Admin' || /^admin$/i.test(coachName) ? 'Admin' : 'Coach';

  const flatExercises =
    rawFlatExercises.length > 0
      ? rawFlatExercises.map((ex: any, idx: number) => {
          const dIdx = Math.max(0, (Number(ex?.dayIndex || 1) || 1) - 1);
          const norm = normalizeRoutineExerciseItem(ex, dIdx, idx);
          return {
            ...norm,
            dayIndex: Number(ex?.dayIndex) || dIdx + 1,
            ...(ex?.dayLabel ? { dayLabel: sanitizeRoutineText(ex.dayLabel, 80) } : {}),
            ...(ex?.dayFocus ? { dayFocus: sanitizeRoutineText(ex.dayFocus, 120) } : {}),
            ...(ex?.dayKey ? { dayKey: sanitizeRoutineText(ex.dayKey, 40) } : {}),
          };
        })
      : days.flatMap((d) =>
          (d.exercises || []).map((ex: any) => ({
            ...ex,
            dayIndex: d.dayIndex,
            dayLabel: d.label,
            dayFocus: d.focus,
            dayKey: d.dayKey || '',
          }))
        );

  const metaAuditDay = days.find(
    (d: any) => d?.modified_by_member || d?.last_modified_by === 'member' || d?.last_change_summary
  );
  const derivedLastModifiedBy = String(
    row.last_modified_by ||
      metaAuditDay?.last_modified_by ||
      (metaAuditDay?.modified_by_member ? 'member' : '')
  ).trim();
  const derivedLastModifiedAt = String(
    row.last_modified_at || metaAuditDay?.last_modified_at || metaAuditDay?.modified_at || ''
  ).trim();
  const derivedLastChangeSummary = String(
    row.last_change_summary || metaAuditDay?.last_change_summary || metaAuditDay?.modified_note || ''
  ).trim();

  const normalizedTargetGender = normalizeRoutineTargetGender(
    row.target_gender ?? row.targetGender ?? row.gender ?? row.sexo
  );
  const normalizedGoal = normalizeRoutineGoalKey(row.goal ?? row.objetivo ?? 'general');

  return {
    id: String(row.id || ''),
    gym_id: row.gym_id || 'default',
    member_id: isGeneral ? null : String(row.member_id || '').trim() || null,
    member_name: String(row.member_name || '').trim(),
    is_general: isGeneral,
    target_gender: normalizedTargetGender,
    coach_id: coachId,
    assigned_by_name: coachName,
    coach_name: coachName,
    assigned_by_role: assignedRole,
    goal: normalizedGoal,
    methodology: String(row.methodology || row.metodologia || 'Hipertrofia').trim(),
    days_per_week: Number(row.days_per_week || days.length || 5) || 5,
    title: String(
      row.title || (isGeneral ? 'Rutina General del Gimnasio' : 'Rutina Personalizada')
    ).trim(),
    days_config: days,
    days,
    exercises: flatExercises,
    notes: String(row.notes || '').trim(),
    ...(derivedLastModifiedBy ? { last_modified_by: derivedLastModifiedBy } : {}),
    ...(derivedLastModifiedAt ? { last_modified_at: derivedLastModifiedAt } : {}),
    ...(derivedLastChangeSummary ? { last_change_summary: derivedLastChangeSummary } : {}),
    created_at: row.created_at || new Date().toISOString(),
    updated_at: row.updated_at || new Date().toISOString(),
  };
}

/**
 * Descarga las rutinas de `public.member_routines` incluyendo las 9 Plantillas Maestras de Osvaldo Sánchez
 * (`gym_id = 'black-horse'`, `is_general = true`) junto al gimnasio activo (`currentGymId` y respaldo `'default'`).
 */
export async function fetchMemberRoutinesFromCloud(
  gymId = 'default',
  options: { memberId?: string } = {}
): Promise<{
  ok: boolean;
  routines: Record<string, any>[];
}> {
  const canonicalGymId = resolveCanonicalGymId(gymId);
  const isLegacyDefaultTenant =
    canonicalGymId === 'default' || canonicalGymId === 'black-horse';
  const templateGymCandidates = Array.from(
    new Set(
      [
        canonicalGymId,
        'default',
        ...(isLegacyDefaultTenant ? ['black-horse'] : []),
      ].filter(Boolean)
    )
  );
  const cleanMemberId = String(options?.memberId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '');
  const client = getSupabaseClient();
  if (!client) return { ok: false, routines: [] };
  try {
    let query = client
      .from('member_routines')
      .select('*')
      .in('gym_id', templateGymCandidates);
    if (cleanMemberId) {
      query = query.or(`is_general.eq.true,member_id.eq.${cleanMemberId}`);
    }
    let { data, error } = await query
      .order('updated_at', { ascending: false })
      .limit(500);

    if (
      error &&
      (error.code === 'PGRST204' ||
        error.code === '42703' ||
        /updated_at|created_at/i.test(error.message || ''))
    ) {
      let retryQuery = client
        .from('member_routines')
        .select('*')
        .in('gym_id', templateGymCandidates);
      if (cleanMemberId) {
        retryQuery = retryQuery.or(`is_general.eq.true,member_id.eq.${cleanMemberId}`);
      }
      const retry = await retryQuery.limit(500);
      data = retry.data;
      error = retry.error;
    }

    if (error || !Array.isArray(data)) {
      return { ok: false, routines: [] };
    }
    const hydrated = data
      .map(hydrateMemberRoutineRow)
      .filter((r) => {
        const rCanonicalGym = resolveCanonicalGymId(r.gym_id);
        if (r.is_general) {
          return (
            rCanonicalGym === canonicalGymId ||
            rCanonicalGym === 'default' ||
            (isLegacyDefaultTenant && r.gym_id === 'black-horse')
          );
        }
        return (
          rCanonicalGym === canonicalGymId &&
          (!cleanMemberId || String(r.member_id || '').trim() === cleanMemberId)
        );
      })
      .sort((a, b) => {
        if (Boolean(a.is_general) !== Boolean(b.is_general)) {
          return a.is_general ? 1 : -1;
        }
        if (!a.is_general && !b.is_general) {
          return new Date(b.updated_at || 0).getTime() - new Date(a.updated_at || 0).getTime();
        }
        const aOsvaldo = /osvaldo/i.test(String(a.assigned_by_name || a.coach_name || '')) ? 1 : 0;
        const bOsvaldo = /osvaldo/i.test(String(b.assigned_by_name || b.coach_name || '')) ? 1 : 0;
        if (aOsvaldo !== bOsvaldo) return bOsvaldo - aOsvaldo;
        const aBh = a.gym_id === 'black-horse' ? 1 : 0;
        const bBh = b.gym_id === 'black-horse' ? 1 : 0;
        if (aBh !== bBh) return bBh - aBh;
        return String(b.updated_at || '').localeCompare(String(a.updated_at || ''));
      });
    return {
      ok: true,
      routines: hydrated,
    };
  } catch {
    return { ok: false, routines: [] };
  }
}

/**
 * Busca primero la rutina personalizada del socio (`member_id = X` e `is_general = false`)
 * en `public.member_routines` y, si no tiene una asignada, selecciona plantillas generales
 * estrictamente dentro del gimnasio activo (priorizando Osvaldo / `black-horse` solo en tenant legacy).
 */
export async function fetchMemberEffectiveRoutineFromCloud(
  memberId: string,
  gymId = 'default'
): Promise<{
  ok: boolean;
  routine: Record<string, any> | null;
  allRoutines: Record<string, any>[];
}> {
  const cleanMemberId = String(memberId || '').trim();
  const res = await fetchMemberRoutinesFromCloud(gymId, { memberId: cleanMemberId });
  if (!res.ok) return { ok: false, routine: null, allRoutines: [] };
  const canonicalGymId = resolveCanonicalGymId(gymId);
  const isLegacyDefaultTenant =
    canonicalGymId === 'default' || canonicalGymId === 'black-horse';
  const personal = cleanMemberId
    ? res.routines.find((r) => !r.is_general && String(r.member_id || '') === cleanMemberId) || null
    : null;
  const general =
    (isLegacyDefaultTenant
      ? res.routines.find(
          (r) =>
            r.is_general &&
            /osvaldo/i.test(String(r.assigned_by_name || r.coach_name || '')) &&
            r.gym_id === 'black-horse'
        ) || res.routines.find((r) => r.is_general && r.gym_id === 'black-horse')
      : null) ||
    res.routines.find(
      (r) => r.is_general && resolveCanonicalGymId(r.gym_id) === canonicalGymId
    ) ||
    res.routines.find((r) => r.is_general) ||
    null;
  return {
    ok: true,
    routine: personal || general || null,
    allRoutines: res.routines,
  };
}

/**
 * Valida estructuralmente una rutina antes de escribir en `public.member_routines`.
 */
export function validateRoutinePayload(
  payload: Record<string, any> | null | undefined,
  effectiveGymId = ''
): { ok: true } | { ok: false; error: string } {
  const cleanGymId = String(effectiveGymId || '').trim();
  if (!cleanGymId) {
    return { ok: false, error: 'Falta el identificador del gimnasio (gym_id).' };
  }
  const isGeneral = Boolean(payload?.is_general);
  const cleanMemberId = isGeneral ? null : String(payload?.member_id || '').trim() || null;
  if (!isGeneral && !cleanMemberId) {
    return { ok: false, error: 'Selecciona un socio antes de guardar la rutina.' };
  }
  const daysConfig = Array.isArray(payload?.days_config)
    ? payload.days_config
    : Array.isArray(payload?.days)
    ? payload.days
    : null;
  if (!Array.isArray(daysConfig) || daysConfig.length < 1 || daysConfig.length > 7) {
    return { ok: false, error: 'La rutina debe tener entre 1 y 7 días antes de guardar.' };
  }
  for (let dIdx = 0; dIdx < daysConfig.length; dIdx += 1) {
    const day = daysConfig[dIdx];
    const dayLabel =
      String(day?.label || day?.dayLabel || day?.day || `Día ${dIdx + 1}`).trim() ||
      `Día ${dIdx + 1}`;
    const exercises = Array.isArray(day?.exercises) ? day.exercises : [];
    if (exercises.length === 0) {
      return {
        ok: false,
        error: `El ${dayLabel} no tiene ejercicios. Agrega al menos uno antes de guardar.`,
      };
    }
    for (let eIdx = 0; eIdx < exercises.length; eIdx += 1) {
      const ex = exercises[eIdx];
      const rawName = String(
        ex?.name ?? ex?.nombre ?? ex?.ejercicio ?? ex?.exercise_name ?? ''
      ).trim();
      if (!rawName) {
        return {
          ok: false,
          error: `En ${dayLabel}, el ejercicio #${eIdx + 1} no tiene nombre.`,
        };
      }
    }
  }
  return { ok: true };
}

/**
 * Crea o actualiza una rutina en `public.member_routines` usando las columnas reales:
 * `id, gym_id, member_id, member_name, is_general, title, assigned_by_role, assigned_by_name,
 *  coach_name, goal, methodology, days_per_week, days_config, exercises, notes, updated_at`.
 * Respeta `members.max_routines` (1 por defecto; hasta 4 para perfiles VIP/SuperAdmin) y
 * nunca devuelve `{ ok: true }` fantasma si Supabase rechaza el guardado.
 */
export async function upsertMemberRoutineInCloud(
  routinePayload: Record<string, any>,
  gymId = 'default'
): Promise<{
  ok: boolean;
  routine: Record<string, any>;
  error?: string;
  errorCode?: string;
  message: string;
}> {
  const nowIso = new Date().toISOString();
  const effectiveGymId = resolveCloudGymFilterId(gymId || routinePayload.gym_id);
  const isGeneral = Boolean(routinePayload.is_general);
  const cleanMemberId = isGeneral ? null : String(routinePayload.member_id || '').trim() || null;

  let resolvedId = String(routinePayload.id || '').trim();
  const validation = validateRoutinePayload(routinePayload, effectiveGymId);
  if (!validation.ok) {
    const emptyHydrated = hydrateMemberRoutineRow({
      ...routinePayload,
      id: resolvedId || 'UNSAVED',
      gym_id: effectiveGymId,
      member_id: cleanMemberId,
      is_general: isGeneral,
      updated_at: nowIso,
    });
    return {
      ok: false,
      routine: emptyHydrated,
      error: validation.error,
      errorCode: 'ROUTINE_VALIDATION_ERROR',
      message: validation.error,
    };
  }

  const client = getSupabaseClient();

  if (!client) {
    const emptyHydrated = hydrateMemberRoutineRow({
      ...routinePayload,
      id: resolvedId || 'UNSAVED',
      gym_id: effectiveGymId,
      member_id: cleanMemberId,
      is_general: isGeneral,
      updated_at: nowIso,
    });
    return {
      ok: false,
      routine: emptyHydrated,
      errorCode: 'NO_SUPABASE_CLIENT',
      message: 'Supabase no configurado. No se pudo guardar la rutina.',
    };
  }

  let memberMaxRoutines = Math.max(1, Number(routinePayload.maxRoutines ?? routinePayload.max_routines ?? 1) || 1);
  if (!isGeneral && cleanMemberId && !routinePayload.maxRoutines && !routinePayload.max_routines) {
    try {
      const mRes = await client
        .from('members')
        .select('max_routines')
        .eq('id', cleanMemberId)
        .maybeSingle();
      if (!mRes.error && mRes.data?.max_routines) {
        memberMaxRoutines = Math.max(1, Math.min(4, Number(mRes.data.max_routines) || 1));
      }
    } catch {
      // keep default 1
    }
  }

  if (!resolvedId) {
    if (isGeneral && Boolean(routinePayload.forceNewTemplate)) {
      resolvedId = ensureValidUuid();
    } else {
      try {
        const existingQuery = isGeneral
          ? client
              .from('member_routines')
              .select('id, updated_at')
              .eq('is_general', true)
              .eq('gym_id', effectiveGymId)
              .order('updated_at', { ascending: false })
              .limit(1)
          : client
              .from('member_routines')
              .select('id, updated_at')
              .eq('gym_id', effectiveGymId)
              .eq('is_general', false)
              .eq('member_id', cleanMemberId || '')
              .order('updated_at', { ascending: false })
              .limit(10);
        const existingRes = await existingQuery;
        const existingRows = !existingRes.error && Array.isArray(existingRes.data) ? existingRes.data : [];
        if (isGeneral) {
          if (existingRows[0]?.id) resolvedId = String(existingRows[0].id);
        } else if (
          (Boolean(routinePayload.createNewSlot) && existingRows.length < memberMaxRoutines) ||
          existingRows.length === 0
        ) {
          resolvedId = ensureValidUuid();
        } else if (existingRows[0]?.id) {
          resolvedId = String(existingRows[0].id);
        }
      } catch {
        // fall back to new UUID below
      }
    }
  }

  if (!resolvedId) {
    resolvedId = ensureValidUuid();
  }

  const hydratedLocal = hydrateMemberRoutineRow({
    ...routinePayload,
    id: resolvedId,
    gym_id: effectiveGymId,
    member_id: cleanMemberId,
    is_general: isGeneral,
    updated_at: nowIso,
  });

  const dbRow = {
    id: hydratedLocal.id,
    gym_id: effectiveGymId,
    member_id: hydratedLocal.member_id,
    member_name: hydratedLocal.member_name || (isGeneral ? 'General' : 'Socio'),
    is_general: hydratedLocal.is_general,
    target_gender: normalizeRoutineTargetGender(hydratedLocal.target_gender),
    coach_id: hydratedLocal.coach_id || null,
    title: hydratedLocal.title,
    assigned_by_role: hydratedLocal.assigned_by_role,
    assigned_by_name: hydratedLocal.assigned_by_name,
    coach_name: hydratedLocal.coach_name,
    goal: normalizeRoutineGoalKey(hydratedLocal.goal || 'general'),
    methodology: hydratedLocal.methodology,
    days_per_week: Math.max(1, Math.min(7, Number(hydratedLocal.days_per_week) || hydratedLocal.days.length || 5)),
    days_config: hydratedLocal.days_config,
    exercises: hydratedLocal.exercises,
    notes: hydratedLocal.notes || '',
    updated_at: nowIso,
  };

  try {
    let { data, error } = await client
      .from('member_routines')
      .upsert(dbRow, { onConflict: 'id' })
      .select()
      .single();

    let retryPayload: Record<string, any> = { ...dbRow };
    for (
      let attempt = 0;
      attempt < 2 && error && (error.code === 'PGRST204' || error.code === '42703');
      attempt += 1
    ) {
      const errMsg = String(error.message || '').toLowerCase();
      let stripped = false;
      if (errMsg.includes('target_gender') && 'target_gender' in retryPayload) {
        const { target_gender: _omittedTargetGender, ...rest } = retryPayload;
        retryPayload = rest;
        stripped = true;
      }
      if (errMsg.includes('coach_id') && 'coach_id' in retryPayload) {
        const { coach_id: _omittedCoachId, ...rest } = retryPayload;
        retryPayload = rest;
        stripped = true;
      }
      if (!stripped) break;
      const retry = await client
        .from('member_routines')
        .upsert(retryPayload, { onConflict: 'id' })
        .select()
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      return {
        ok: false,
        routine: hydratedLocal,
        errorCode: error.code || 'MEMBER_ROUTINE_CLOUD_ERROR',
        message: `Error guardando rutina en Supabase: ${error.message}`,
      };
    }

    const finalSaved = hydrateMemberRoutineRow({
      ...dbRow,
      ...(data || {}),
      target_gender: data?.target_gender ?? dbRow.target_gender,
      coach_id: data?.coach_id ?? dbRow.coach_id,
    });
    return {
      ok: true,
      routine: finalSaved,
      message: isGeneral
        ? 'Rutina General guardada en public.member_routines ✓'
        : 'Rutina guardada en public.member_routines ✓',
    };
  } catch (err: any) {
    return {
      ok: false,
      routine: hydratedLocal,
      errorCode: err?.code || 'NETWORK_ERROR',
      message: err instanceof Error ? err.message : 'Error de red guardando rutina en Supabase.',
    };
  }
}

const COACH_FIRST_LOGIN_CACHE_PREFIX = 'jso_coach_first_login_v1_';
const GYM_FEEDBACK_CACHE_PREFIX = 'jso_gym_feedback_cache_v1_';

function loadCachedCoachFirstLogin(coachId = ''): string | null {
  try {
    if (!coachId || typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(`${COACH_FIRST_LOGIN_CACHE_PREFIX}${coachId}`);
    return raw && !Number.isNaN(Date.parse(raw)) ? raw : null;
  } catch {
    return null;
  }
}

function saveCachedCoachFirstLogin(coachId = '', isoDate = '') {
  try {
    if (!coachId || !isoDate || typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(`${COACH_FIRST_LOGIN_CACHE_PREFIX}${coachId}`, isoDate);
  } catch {
    // ignore storage errors
  }
}

export function computeCoachTutorialVisibility(firstLoginIso?: string | null) {
  if (!firstLoginIso || Number.isNaN(Date.parse(firstLoginIso))) {
    return { first_login_at: null, daysElapsed: 0, showTutorialButton: true };
  }
  const diffMs = Math.max(0, Date.now() - Date.parse(firstLoginIso));
  const daysElapsed = diffMs / (1000 * 60 * 60 * 24);
  return {
    first_login_at: firstLoginIso,
    daysElapsed,
    showTutorialButton: daysElapsed < 30,
  };
}

/**
 * Registra `first_login_at` en `public.gym_coaches` y respaldo en `localStorage`
 * la primera vez que entra el Coach, y evalúa si ya pasaron 30 días para ocultar el tutorial.
 */
export async function touchCoachFirstLoginInCloud(
  coach: Record<string, any> | null,
  gymId = 'default'
): Promise<{ first_login_at: string; daysElapsed: number; showTutorialButton: boolean }> {
  const coachId = String(coach?.id || '').trim();
  const cachedLocal = loadCachedCoachFirstLogin(coachId);
  const existingIso = coach?.first_login_at && !Number.isNaN(Date.parse(coach.first_login_at))
    ? coach.first_login_at
    : cachedLocal;

  if (existingIso) {
    saveCachedCoachFirstLogin(coachId, existingIso);
    const computed = computeCoachTutorialVisibility(existingIso);
    return {
      first_login_at: existingIso,
      daysElapsed: computed.daysElapsed,
      showTutorialButton: computed.showTutorialButton,
    };
  }

  const nowIso = new Date().toISOString();
  saveCachedCoachFirstLogin(coachId, nowIso);

  const client = getSupabaseClient();
  if (client && coachId && !/^COACH-/i.test(coachId)) {
    try {
      const checkRes = await client
        .from('gym_coaches')
        .select('id, first_login_at')
        .eq('id', coachId)
        .maybeSingle();
      const cloudExisting = checkRes.data?.first_login_at;
      if (cloudExisting && !Number.isNaN(Date.parse(cloudExisting))) {
        saveCachedCoachFirstLogin(coachId, cloudExisting);
        const computed = computeCoachTutorialVisibility(cloudExisting);
        return {
          first_login_at: cloudExisting,
          daysElapsed: computed.daysElapsed,
          showTutorialButton: computed.showTutorialButton,
        };
      }
      if (!checkRes.error) {
        await client
          .from('gym_coaches')
          .update({ first_login_at: nowIso })
          .eq('id', coachId);
      }
    } catch {
      // keep localStorage fallback cleanly if column doesn't exist
    }
  }

  return { first_login_at: nowIso, daysElapsed: 0, showTutorialButton: true };
}

function hydrateGymFeedbackRow(row: Record<string, any>) {
  const senderRole = String(row.sender_role || row.role || 'socio').toLowerCase() === 'coach' ? 'coach' : 'socio';
  const isAnon = Boolean(row.is_anonymous);
  const rawName = String(row.sender_name || row.member_name || row.reported_by || '').trim();
  return {
    id: String(row.id || `FB-${Date.now()}`),
    gym_id: row.gym_id || 'default',
    sender_role: senderRole,
    sender_name: isAnon ? 'Anónimo' : rawName || (senderRole === 'coach' ? 'Coach' : 'Socio'),
    member_id: row.member_id || null,
    is_anonymous: isAnon,
    category: String(row.category || (senderRole === 'coach' ? 'Fallo de máquina' : 'Sugerencia')).trim(),
    feedback_type: String(row.feedback_type || row.category || 'Sugerencia').trim(),
    machine_id: row.machine_id || null,
    machine_name: String(row.machine_name || '').trim(),
    severity: String(row.severity || '').trim(),
    message: String(row.message || row.issue_note || row.notes || '').trim(),
    status: String(row.status || 'pendiente').trim().toLowerCase(),
    created_at: row.created_at || new Date().toISOString(),
    resolved_at: row.resolved_at || null,
  };
}

function loadCachedGymFeedback(gymId = 'default'): Record<string, any>[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(`${GYM_FEEDBACK_CACHE_PREFIX}${gymId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(hydrateGymFeedbackRow) : [];
  } catch {
    return [];
  }
}

function saveCachedGymFeedbackList(gymId = 'default', items: Record<string, any>[]) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(
      `${GYM_FEEDBACK_CACHE_PREFIX}${gymId}`,
      JSON.stringify(items.slice(0, 120))
    );
  } catch {
    // ignore storage quota errors
  }
}

function upsertCachedGymFeedbackItem(gymId = 'default', item: Record<string, any>) {
  const existing = loadCachedGymFeedback(gymId);
  const hydrated = hydrateGymFeedbackRow(item);
  const next = [hydrated, ...existing.filter((x) => x.id !== hydrated.id)];
  saveCachedGymFeedbackList(gymId, next);
  return hydrated;
}

export async function fetchGymFeedbackFromCloud(gymId = 'default'): Promise<{
  ok: boolean;
  items: Record<string, any>[];
}> {
  const effectiveGymId = resolveCloudGymFilterId(gymId);
  const cached = loadCachedGymFeedback(effectiveGymId);
  const client = getSupabaseClient();
  if (!client) {
    return { ok: true, items: cached };
  }
  try {
    let { data, error } = await client
      .from('gym_feedback')
      .select('*')
      .eq('gym_id', effectiveGymId)
      .order('created_at', { ascending: false })
      .limit(120);

    if (
      error &&
      (error.code === 'PGRST204' ||
        error.code === '42703' ||
        /created_at/i.test(error.message || ''))
    ) {
      const retry = await client
        .from('gym_feedback')
        .select('*')
        .eq('gym_id', effectiveGymId)
        .limit(120);
      data = retry.data;
      error = retry.error;
    }

    if (error || !Array.isArray(data)) {
      return { ok: false, items: cached };
    }

    const hydrated = data
      .filter((r: any) => String(r?.category || '') !== 'workout_fire')
      .map(hydrateGymFeedbackRow);
    const byId = new Map();
    hydrated.forEach((item) => byId.set(item.id, item));
    cached.forEach((c) => {
      if (!byId.has(c.id)) byId.set(c.id, c);
    });
    const merged = Array.from(byId.values()).sort((a, b) =>
      String(b.created_at || '').localeCompare(String(a.created_at || ''))
    );
    saveCachedGymFeedbackList(effectiveGymId, merged);
    return { ok: true, items: merged };
  } catch {
    return { ok: false, items: cached };
  }
}

export async function createGymFeedbackInCloud(payload: Record<string, any>): Promise<{
  ok: boolean;
  item: Record<string, any>;
  message: string;
}> {
  const effectiveGymId = resolveCloudGymFilterId(payload.gym_id || 'default');
  const nowIso = new Date().toISOString();
  const isAnon = Boolean(payload.is_anonymous);
  const cleanMsg = String(payload.message || '').trim();
  const senderRole = String(payload.sender_role || 'socio').toLowerCase() === 'coach' ? 'coach' : 'socio';
  const senderName = isAnon
    ? 'Anónimo'
    : String(payload.sender_name || (senderRole === 'coach' ? 'Coach' : 'Socio')).trim();
  const localId = String(payload.id || `FB-${Date.now().toString(36).toUpperCase()}`);

  const fullRow: Record<string, any> = {
    gym_id: effectiveGymId,
    sender_role: senderRole,
    sender_name: senderName,
    member_id: isAnon ? null : payload.member_id || null,
    is_anonymous: isAnon,
    category: String(payload.category || 'Sugerencia').trim(),
    feedback_type: String(payload.feedback_type || payload.category || 'Sugerencia').trim(),
    machine_id: payload.machine_id || null,
    machine_name: payload.machine_name || null,
    severity: payload.severity || null,
    message: cleanMsg,
    status: 'pendiente',
    created_at: nowIso,
  };

  const cachedItem = upsertCachedGymFeedbackItem(effectiveGymId, { ...fullRow, id: localId });
  const client = getSupabaseClient();
  if (!client) {
    return {
      ok: true,
      item: cachedItem,
      message: 'Guardado localmente en el dispositivo.',
    };
  }

  try {
    let { data, error } = await client
      .from('gym_feedback')
      .insert(fullRow)
      .select()
      .single();

    if (
      error &&
      (error.code === 'PGRST204' ||
        error.code === '42703')
    ) {
      const compactRow = {
        gym_id: effectiveGymId,
        sender_role: senderRole,
        sender_name: senderName,
        is_anonymous: isAnon,
        category: fullRow.category,
        message: cleanMsg,
        status: 'pendiente',
      };
      const retry = await client
        .from('gym_feedback')
        .insert(compactRow)
        .select()
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      return {
        ok: true,
        item: cachedItem,
        message: 'Enviado y respaldado localmente.',
      };
    }

    const cloudItem = hydrateGymFeedbackRow(data || fullRow);
    const listWithoutTemp = loadCachedGymFeedback(effectiveGymId).filter((x) => x.id !== localId);
    saveCachedGymFeedbackList(effectiveGymId, [cloudItem, ...listWithoutTemp]);
    return {
      ok: true,
      item: cloudItem,
      message: 'Enviado correctamente a administración.',
    };
  } catch {
    return {
      ok: true,
      item: cachedItem,
      message: 'Guardado en respaldo local.',
    };
  }
}

export async function resolveGymFeedbackInCloud(
  feedbackId: string,
  gymId = 'default',
  nextStatus = 'resuelta'
): Promise<{ ok: boolean }> {
  const effectiveGymId = resolveCloudGymFilterId(gymId);
  const nowIso = new Date().toISOString();
  const cached = loadCachedGymFeedback(effectiveGymId).map((x) =>
    x.id === feedbackId ? { ...x, status: nextStatus, resolved_at: nowIso } : x
  );
  saveCachedGymFeedbackList(effectiveGymId, cached);

  const client = getSupabaseClient();
  if (!client || !feedbackId || /^FB-/i.test(feedbackId)) {
    return { ok: true };
  }

  try {
    let { error } = await client
      .from('gym_feedback')
      .update({ status: nextStatus, resolved_at: nowIso })
      .eq('id', feedbackId)
      .eq('gym_id', effectiveGymId);

    if (error && (error.code === 'PGRST204' || error.code === '42703')) {
      await client
        .from('gym_feedback')
        .update({ status: nextStatus })
        .eq('id', feedbackId)
        .eq('gym_id', effectiveGymId);
    }
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

/**
 * Reporte exclusivo de Coaches: actualiza estado en `public.gym_machines`
 * (`status`, `issue_note`, `reported_by`, `reported_at`) y registra aviso en `public.gym_feedback`.
 */
export async function reportMachineFaultInCloud({
  machine,
  severity = 'Mantenimiento preventivo',
  issueNote = '',
  coachName = 'Coach',
  gymId = 'default',
}: {
  machine: Record<string, any>;
  severity: 'Mantenimiento preventivo' | 'Fuera de servicio' | string;
  issueNote: string;
  coachName: string;
  gymId?: string;
}): Promise<{ ok: boolean; machine: Record<string, any>; feedback: Record<string, any>; message: string }> {
  const effectiveGymId = resolveCloudGymFilterId(gymId || machine?.gym_id || 'default');
  const nowIso = new Date().toISOString();
  const cleanNote = String(issueNote || '').trim();
  const cleanCoach = String(coachName || 'Coach').trim();
  const isOutOfService = /fuera de servicio/i.test(severity);
  const machineId = String(machine?.id || '');
  const machineName = String(machine?.name || machine?.nombre || 'Máquina').trim();

  const updatedMachineLocal = normalizeMachineRecord({
    ...machine,
    status: severity,
    issue_note: cleanNote,
    reported_by: cleanCoach,
    reported_at: nowIso,
    is_active: isOutOfService ? false : machine?.is_active !== false,
    estado: isOutOfService ? 'mantenimiento' : machine?.estado || 'activa',
    updated_at: nowIso,
  });

  const client = getSupabaseClient();
  if (client && machineId) {
    try {
      const machineUpdateFull: Record<string, any> = {
        status: severity,
        issue_note: cleanNote,
        reported_by: cleanCoach,
        reported_at: nowIso,
        is_active: isOutOfService ? false : machine?.is_active !== false,
        updated_at: nowIso,
      };
      let { error } = await client
        .from('gym_machines')
        .update(machineUpdateFull)
        .eq('id', machineId)
        .eq('gym_id', effectiveGymId);

      if (
        error &&
        (error.code === 'PGRST204' ||
          error.code === '42703' ||
          /status|issue_note|reported_by|reported_at|updated_at/i.test(error.message || ''))
      ) {
        await client
          .from('gym_machines')
          .update({
            is_active: isOutOfService ? false : machine?.is_active !== false,
            notes: `${severity}: ${cleanNote}`.slice(0, 240),
          })
          .eq('id', machineId)
          .eq('gym_id', effectiveGymId);
      }
    } catch {
      // continue to feedback log cleanly
    }
  }

  const fbRes = await createGymFeedbackInCloud({
    gym_id: effectiveGymId,
    sender_role: 'coach',
    sender_name: cleanCoach,
    is_anonymous: false,
    category: 'Fallo de máquina',
    feedback_type: severity,
    machine_id: machineId || null,
    machine_name: machineName,
    severity,
    message: `[${severity}] ${machineName}: ${cleanNote}`,
  });

  return {
    ok: true,
    machine: updatedMachineLocal,
    feedback: fbRes.item,
    message: `Falla reportada en "${machineName}" (${severity}) y enviada a Atención Inmediata.`,
  };
}

/**
 * Marca una máquina reportada como reparada en `public.gym_machines` y resuelve su aviso en `public.gym_feedback`.
 */
export async function markMachineRepairedInCloud({
  machine,
  feedbackId = '',
  gymId = 'default',
}: {
  machine?: Record<string, any> | null;
  feedbackId?: string;
  gymId?: string;
}): Promise<{ ok: boolean; machine?: Record<string, any> }> {
  const effectiveGymId = resolveCloudGymFilterId(gymId || machine?.gym_id || 'default');
  const nowIso = new Date().toISOString();
  const machineId = String(machine?.id || '');
  const client = getSupabaseClient();

  let repairedMachine = machine
    ? normalizeMachineRecord({
        ...machine,
        status: 'operativa',
        issue_note: '',
        reported_by: '',
        reported_at: null,
        is_active: true,
        estado: 'activa',
        unidadesDisponibles: Math.max(1, Number(machine.quantity ?? machine.unidadesTotales ?? 1) || 1),
        updated_at: nowIso,
      })
    : undefined;

  if (client && machineId) {
    try {
      const clearFull = {
        status: 'operativa',
        issue_note: null,
        reported_by: null,
        reported_at: null,
        is_active: true,
        updated_at: nowIso,
      };
      const { error } = await client
        .from('gym_machines')
        .update(clearFull)
        .eq('id', machineId)
        .eq('gym_id', effectiveGymId);

      if (error && (error.code === 'PGRST204' || error.code === '42703')) {
        await client
          .from('gym_machines')
          .update({ is_active: true })
          .eq('id', machineId)
          .eq('gym_id', effectiveGymId);
      }
    } catch {
      // keep local state updated
    }
  }

  if (feedbackId) {
    await resolveGymFeedbackInCloud(feedbackId, effectiveGymId, 'reparada');
  }
  if (client && machineId) {
    try {
      await client
        .from('gym_feedback')
        .update({ status: 'reparada', resolved_at: nowIso })
        .eq('machine_id', machineId)
        .eq('gym_id', effectiveGymId)
        .eq('status', 'pendiente');
    } catch {
      // ignore
    }
  }

  return { ok: true, machine: repairedMachine };
}

export function hydrateProductCloudRow(row: Record<string, any>) {
  return {
    id: String(row.id),
    gym_id: row.gym_id || 'default',
    nombre: String(row.nombre ?? row.name ?? 'Producto').trim(),
    categoria: String(row.categoria ?? row.category ?? 'General').trim(),
    barcode: String(row.barcode ?? '').trim(),
    sku: String(row.sku ?? '').trim(),
    precioMXN:
      Number(row.sale_price ?? row.precio_mxn ?? row.price ?? row.precioMXN ?? 0) || 0,
    ...(row.cost_price !== undefined && row.cost_price !== null
      ? { costoMXN: Number(row.cost_price) || 0 }
      : row.costo_mxn !== undefined && row.costo_mxn !== null
      ? { costoMXN: Number(row.costo_mxn) || 0 }
      : row.cost !== undefined && row.cost !== null
      ? { costoMXN: Number(row.cost) || 0 }
      : {}),
    stock: Number(row.stock ?? 0) || 0,
    stockMinimo: Number(row.stock_minimo ?? row.min_stock ?? row.stockMinimo ?? 5) || 5,
    unidad: String(row.unidad ?? row.unit ?? 'unidad').trim(),
    imagenUrl: String(row.imagen_url ?? row.image_url ?? row.imagenUrl ?? '').trim(),
    is_active: row.is_active !== false && row.activo !== false,
    activo: row.is_active !== false && row.activo !== false,
    created_at: row.created_at || '',
    updated_at: row.updated_at || '',
  };
}

export async function fetchProductsFromCloud(
  gymId = 'black-horse',
  options: { readOnly?: boolean } = {}
): Promise<{
  ok: boolean;
  products: Record<string, any>[];
  productsSyncedFromCloud?: boolean;
}> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, products: [] };
  const canonicalGymId = resolveCanonicalGymId(gymId);

  for (const tableName of ['gym_products', 'products']) {
    try {
      const { count, error: countErr } = await client
        .from(tableName)
        .select('id', { count: 'exact', head: true })
        .eq('gym_id', canonicalGymId);

      if (countErr) {
        const missingTable =
          countErr.code === '42P01' ||
          countErr.code === 'PGRST205' ||
          /relation .* does not exist|could not find the table/i.test(countErr.message || '');
        if (missingTable) continue;
        return { ok: false, products: [] };
      }

      if (count === 0 && !options?.readOnly) {
        let localSeed: Record<string, any>[] = [];
        try {
          if (typeof window !== 'undefined') {
            const localState = loadGymState(canonicalGymId);
            if (Array.isArray(localState?.products) && localState.products.length > 0) {
              localSeed = localState.products.filter(
                (p: any) => p && (!p.gym_id || resolveCanonicalGymId(p.gym_id) === canonicalGymId)
              );
            }
          }
        } catch {
          localSeed = [];
        }
        const sourceItems =
          localSeed.length > 0 ? localSeed : Array.isArray(DEFAULT_PRODUCTS) ? DEFAULT_PRODUCTS : [];

        const seedRows = sourceItems.map((item: Record<string, any>) => {
          const rawKey = String(item?.id || item?.nombre || item?.name || generateUuidV4()).trim();
          const deterministicId = isValidUuid(rawKey)
            ? rawKey
            : deterministicUuidFromKey(`${canonicalGymId}:${rawKey}`);
          const row: Record<string, any> =
            tableName === 'gym_products'
              ? {
                  id: deterministicId,
                  gym_id: canonicalGymId,
                  name: String(item?.nombre ?? item?.name ?? 'Producto').trim() || 'Producto',
                  category: String(item?.categoria ?? item?.category ?? 'General').trim() || 'General',
                  sale_price: Math.max(
                    0,
                    Number(item?.precioMXN ?? item?.sale_price ?? item?.price ?? 0) || 0
                  ),
                  cost_price: Math.max(
                    0,
                    Number(item?.costoMXN ?? item?.cost_price ?? item?.cost ?? 0) || 0
                  ),
                  stock: Math.max(0, Math.round(Number(item?.stock ?? 0) || 0)),
                  is_active: item?.is_active !== false && item?.activo !== false,
                }
              : {
                  id: deterministicId,
                  gym_id: canonicalGymId,
                  nombre: String(item?.nombre ?? item?.name ?? 'Producto').trim() || 'Producto',
                  categoria: String(item?.categoria ?? item?.category ?? 'General').trim() || 'General',
                  precio_mxn: Math.max(
                    0,
                    Number(item?.precioMXN ?? item?.sale_price ?? item?.price ?? 0) || 0
                  ),
                  costo_mxn: Math.max(
                    0,
                    Number(item?.costoMXN ?? item?.cost_price ?? item?.cost ?? 0) || 0
                  ),
                  stock: Math.max(0, Math.round(Number(item?.stock ?? 0) || 0)),
                  is_active: item?.is_active !== false && item?.activo !== false,
                };
          const cleanBarcode = String(item?.barcode || '').trim();
          if (cleanBarcode) {
            row.barcode = cleanBarcode;
          }
          return row;
        });

        if (seedRows.length > 0) {
          const seedRes = await client
            .from(tableName)
            .upsert(seedRows, { onConflict: 'id', ignoreDuplicates: true });
          if (
            seedRes.error &&
            (seedRes.error.code === 'PGRST204' || seedRes.error.code === '42703') &&
            /barcode/i.test(seedRes.error.message || '')
          ) {
            const rowsWithoutBarcode = seedRows.map(({ barcode: _omitBc, ...rest }) => rest);
            await client
              .from(tableName)
              .upsert(rowsWithoutBarcode, { onConflict: 'id', ignoreDuplicates: true });
          }
        }
      }

      let { data, error } = await client
        .from(tableName)
        .select('*')
        .eq('gym_id', canonicalGymId)
        .is('deleted_at', null)
        .limit(1000);
      if (
        error &&
        (error.code === 'PGRST204' || error.code === '42703' || /gym_id|deleted_at/i.test(error.message || ''))
      ) {
        const retry = await client
          .from(tableName)
          .select('*')
          .eq('gym_id', canonicalGymId)
          .limit(1000);
        data = retry.data;
        error = retry.error;
      }
      if (error) {
        const missingTable =
          error.code === '42P01' ||
          error.code === 'PGRST205' ||
          /relation .* does not exist|could not find the table/i.test(error.message || '');
        if (missingTable) continue;
        return { ok: false, products: [] };
      }
      if (Array.isArray(data)) {
        return {
          ok: true,
          products: data.map(hydrateProductCloudRow),
          productsSyncedFromCloud: true,
        };
      }
    } catch {
      continue;
    }
  }
  return { ok: false, products: [] };
}

export async function upsertProductToCloud(
  product: Record<string, any>,
  gymId = 'default'
): Promise<{ ok: boolean; product: Record<string, any>; message?: string }> {
  const nowIso = new Date().toISOString();
  const effectiveGymId = resolveCanonicalGymId(gymId || product?.gym_id || 'default');
  const cleanId = ensureValidUuid(product?.id);
  const hydrated = hydrateProductCloudRow({
    ...product,
    id: cleanId,
    gym_id: effectiveGymId,
    is_active: product?.is_active !== false && product?.activo !== false,
    updated_at: nowIso,
  });

  const client = getSupabaseClient();
  if (!client) {
    return { ok: true, product: hydrated, message: 'Producto guardado localmente.' };
  }

  for (const tableName of ['gym_products', 'products']) {
    try {
      const payload =
        tableName === 'gym_products'
          ? {
              id: hydrated.id,
              name: hydrated.nombre,
              category: hydrated.categoria,
              sale_price: hydrated.precioMXN,
              cost_price: hydrated.costoMXN ?? 0,
              stock: hydrated.stock,
              min_stock: hydrated.stockMinimo,
              unit: hydrated.unidad,
              image_url: hydrated.imagenUrl || '',
              barcode: product?.barcode ? String(product.barcode).trim() : null,
              sku: product?.sku ? String(product.sku).trim() : null,
              is_active: hydrated.is_active,
              gym_id: effectiveGymId,
            }
          : {
              id: hydrated.id,
              gym_id: effectiveGymId,
              nombre: hydrated.nombre,
              categoria: hydrated.categoria,
              precio_mxn: hydrated.precioMXN,
              costo_mxn: hydrated.costoMXN ?? 0,
              stock: hydrated.stock,
              stock_minimo: hydrated.stockMinimo,
              unidad: hydrated.unidad,
              imagen_url: hydrated.imagenUrl,
              barcode: hydrated.barcode,
              sku: hydrated.sku,
              is_active: hydrated.is_active,
              updated_at: nowIso,
            };

      let { data, error } = await client
        .from(tableName)
        .upsert(payload, { onConflict: tableName === 'products' ? 'gym_id,id' : 'id' })
        .select()
        .single();

      if (
        error &&
        (error.code === 'PGRST204' || error.code === '42703') &&
        tableName === 'gym_products' &&
        /barcode|sku|image_url|min_stock|unit/i.test(error.message || '')
      ) {
        const compatGymProd: Record<string, any> = { ...payload };
        const errMsg = String(error.message || '');
        if (/barcode/i.test(errMsg)) delete compatGymProd.barcode;
        if (/sku/i.test(errMsg)) delete compatGymProd.sku;
        if (/image_url/i.test(errMsg)) delete compatGymProd.image_url;
        if (/min_stock/i.test(errMsg)) delete compatGymProd.min_stock;
        if (/unit/i.test(errMsg)) delete compatGymProd.unit;
        const retry = await client
          .from(tableName)
          .upsert(compatGymProd, { onConflict: 'id' })
          .select()
          .single();
        data = retry.data;
        error = retry.error;
      } else if (error && (error.code === 'PGRST204' || error.code === '42703') && tableName === 'products') {
        const {
          is_active: _omitActive,
          barcode: _omitBc,
          sku: _omitSku,
          ...compatPayload
        } = payload as any;
        const retry = await client
          .from(tableName)
          .upsert(compatPayload, { onConflict: 'gym_id,id' })
          .select()
          .single();
        data = retry.data;
        error = retry.error;
      }

      if (error) {
        const missingTable =
          error.code === '42P01' ||
          error.code === 'PGRST205' ||
          /relation .* does not exist|could not find the table/i.test(error.message || '');
        if (missingTable) continue;
        return { ok: false, product: hydrated, message: error.message };
      }

      return {
        ok: true,
        product: data ? hydrateProductCloudRow(data) : hydrated,
        message: 'Producto guardado en Supabase ✓',
      };
    } catch {
      continue;
    }
  }
  return { ok: false, product: hydrated, message: 'No se pudo guardar en public.gym_products.' };
}

export async function decrementGymProductsStockInCloud(
  items: Array<{ id?: string; productId?: string; gym_id?: string; qty?: number; quantity?: number }> = [],
  gymId = 'default'
): Promise<{ ok: boolean; updatedCount: number; message?: string }> {
  const client = getSupabaseClient();
  if (!client || !Array.isArray(items) || items.length === 0) {
    return { ok: false, updatedCount: 0 };
  }
  let updatedCount = 0;
  try {
    for (const item of items) {
      const rawPid = String(item.id || item.productId || '').trim();
      const qty = Math.max(1, Math.round(Number(item.qty ?? item.quantity ?? 1) || 1));
      if (!rawPid) continue;
      const itemGymId = resolveCanonicalGymId(item.gym_id || gymId || 'default');
      const pid = isValidUuid(rawPid)
        ? rawPid
        : deterministicUuidFromKey(`${itemGymId}:${rawPid}`);
      for (const tableName of ['gym_products', 'products']) {
        try {
          const curRes = await client
            .from(tableName)
            .select('id, stock')
            .eq('id', pid)
            .eq('gym_id', itemGymId)
            .maybeSingle();
          if (curRes.error) {
            const missingTable =
              curRes.error.code === '42P01' ||
              curRes.error.code === 'PGRST205' ||
              /relation .* does not exist|could not find the table/i.test(curRes.error.message || '');
            if (missingTable) continue;
            break;
          }
          if (curRes.data) {
            const nextStock = Math.max(0, (Number(curRes.data.stock) || 0) - qty);
            const updRes = await client
              .from(tableName)
              .update({ stock: nextStock })
              .eq('id', pid)
              .eq('gym_id', itemGymId);
            if (!updRes.error) updatedCount += 1;
            break;
          }
        } catch {
          // intentar fallback o continuar con el resto sin bloquear el cobro
        }
      }
    }
    return { ok: true, updatedCount };
  } catch (err: any) {
    return { ok: false, updatedCount, message: err instanceof Error ? err.message : 'Error' };
  }
}

export async function deleteOrDeactivateProductInCloud(
  productId: string,
  gymId = 'default'
): Promise<{ ok: boolean; softDeleted?: boolean; message?: string }> {
  const rawId = String(productId || '').trim();
  if (!rawId) return { ok: false, message: 'ID de producto faltante.' };
  const client = getSupabaseClient();
  if (!client) {
    return { ok: true, softDeleted: false, message: 'Producto eliminado localmente.' };
  }
  const canonicalGymId = resolveCanonicalGymId(gymId);
  const nowIso = new Date().toISOString();
  const isUuidId = isValidUuid(rawId);
  const targetUuid = isUuidId
    ? rawId
    : deterministicUuidFromKey(`${canonicalGymId}:${rawId}`);

  for (const tableName of ['gym_products', 'products']) {
    try {
      let { data: updRows, error } = await client
        .from(tableName)
        .update({ deleted_at: nowIso, is_active: false })
        .eq('id', targetUuid)
        .eq('gym_id', canonicalGymId)
        .select('id');

      if (
        error &&
        (error.code === '42703' || error.code === 'PGRST204') &&
        /deleted_at/i.test(error.message || '')
      ) {
        const retry = await client
          .from(tableName)
          .update({ is_active: false })
          .eq('id', targetUuid)
          .eq('gym_id', canonicalGymId)
          .select('id');
        updRows = retry.data;
        error = retry.error;
      }

      if (!error && Array.isArray(updRows) && updRows.length > 0) {
        return {
          ok: true,
          softDeleted: false,
          message: 'Producto eliminado del catálogo activo (soft delete).',
        };
      }

      const missingTable =
        error &&
        (error.code === '42P01' ||
          error.code === 'PGRST205' ||
          /relation .* does not exist|could not find the table/i.test(error.message || ''));
      if (missingTable) continue;

      if (!isUuidId) {
        return {
          ok: true,
          softDeleted: false,
          message: 'Producto legacy eliminado del catálogo local.',
        };
      }

      if (!error && (!Array.isArray(updRows) || updRows.length === 0)) {
        if (tableName === 'gym_products') {
          return {
            ok: false,
            message: `No se encontró o no se permitió archivar el producto "${rawId}" en public.gym_products.`,
          };
        }
        continue;
      }

      return { ok: false, message: error?.message || 'Error archivando producto en Supabase.' };
    } catch {
      if (!isUuidId) {
        return {
          ok: true,
          softDeleted: false,
          message: 'Producto legacy eliminado del catálogo local.',
        };
      }
      continue;
    }
  }
  return !isUuidId
    ? { ok: true, softDeleted: false, message: 'Producto legacy eliminado del catálogo local.' }
    : { ok: false, message: 'No se pudo archivar el producto en public.gym_products.' };
}

export function hydrateGymExerciseRow(
  row: Record<string, any> = {},
  idx = 0,
  fallbackGymId = 'global'
) {
  const avoidRaw = row.avoid_injuries ?? row.avoidInjuries;
  const avoidArr = Array.isArray(avoidRaw)
    ? avoidRaw.map((v: any) => String(v || '').trim()).filter(Boolean)
    : typeof avoidRaw === 'string' && avoidRaw.trim()
    ? avoidRaw
        .split(/[,|]+/)
        .map((v: string) => v.trim())
        .filter(Boolean)
    : [];
  const rawStations = row.stations_required ?? row.stationsRequired;
  const stationsNum =
    rawStations !== undefined && rawStations !== null && rawStations !== ''
      ? Number(rawStations)
      : null;

  return {
    id: String(row.id || `EX-${idx + 1}`),
    gym_id: String(row.gym_id || fallbackGymId || 'global').trim(),
    name: String(row.name || row.nombre || 'Ejercicio').trim(),
    muscle_group: String(row.muscle_group || row.muscle || 'Pecho').trim(),
    equipment_type: String(row.equipment_type || 'Máquina').trim(),
    machine_name: String(row.machine_name || row.equipment_name || '').trim(),
    movement_pattern: String(row.movement_pattern || row.movementPattern || '').trim(),
    equipment_key: String(row.equipment_key || row.equipmentKey || '').trim(),
    stations_required: Number.isFinite(stationsNum) && stationsNum! > 0 ? Math.round(stationsNum!) : null,
    is_compound: Boolean(row.is_compound ?? row.isCompound),
    min_level: String(row.min_level || row.minLevel || '').trim(),
    avoid_injuries: avoidArr,
    high_lumbar_load: Boolean(row.high_lumbar_load ?? row.highLumbarLoad),
    animation_url: String(row.animation_url || '').trim(),
    aliases: normalizeExerciseAliases(row.aliases),
    notes: String(row.notes || '').trim(),
    is_active: row.is_active !== false,
    sort_order: Number(row.sort_order ?? idx + 1) || idx + 1,
    ...(row.created_at ? { created_at: row.created_at } : {}),
  };
}

export async function fetchGymExercisesFromCloud(gymId = 'default'): Promise<{
  ok: boolean;
  exercises: Record<string, any>[];
}> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, exercises: [] };
  const effectiveGymId = resolveCloudGymFilterId(gymId);
  const scopeGymIds = Array.from(new Set(['global', 'default', effectiveGymId]));
  try {
    let { data, error } = await client
      .from('gym_exercises')
      .select('*')
      .in('gym_id', scopeGymIds)
      .order('sort_order', { ascending: true })
      .limit(1000);

    if (
      error &&
      (error.code === 'PGRST204' || error.code === '42703' || /sort_order/i.test(error.message || ''))
    ) {
      const retry = await client
        .from('gym_exercises')
        .select('*')
        .in('gym_id', scopeGymIds)
        .limit(1000);
      data = retry.data;
      error = retry.error;
    }

    // Fallback seguro si la columna gym_id no existiera todavía en un entorno legacy
    if (error && (error.code === '42703' || /gym_id/i.test(error.message || ''))) {
      const retryNoGym = await client.from('gym_exercises').select('*').limit(1000);
      data = retryNoGym.data;
      error = retryNoGym.error;
    } else if (!error && Array.isArray(data)) {
      // Incluir filas legacy con gym_id IS NULL si las hubiera
      const nullGymRes = await client
        .from('gym_exercises')
        .select('*')
        .is('gym_id', null)
        .limit(500);
      if (!nullGymRes.error && Array.isArray(nullGymRes.data) && nullGymRes.data.length > 0) {
        const seen = new Set(data.map((r: any) => String(r?.id || '')));
        nullGymRes.data.forEach((r: any) => {
          if (r && !seen.has(String(r.id || ''))) {
            data!.push(r);
          }
        });
      }
    }

    if (error || !Array.isArray(data)) {
      return { ok: false, exercises: [] };
    }
    return {
      ok: true,
      exercises: data
        .filter((e: any) => e && e.is_active !== false)
        .map((row: any, idx: number) => hydrateGymExerciseRow(row, idx, row.gym_id || effectiveGymId)),
    };
  } catch {
    return { ok: false, exercises: [] };
  }
}

export function mapCheckinRowToPortalLog(row: Record<string, any>, fallbackGymId = 'default') {
  const createdRaw = String(row?.created_at || '').trim();
  const fecha = createdRaw ? getMexicoDateString(createdRaw) : '';
  const hora = createdRaw ? getMexicoTimeHHMM(createdRaw) : '';
  return {
    id: String(row?.id || `CHK-${Date.now()}`),
    gym_id: String(row?.gym_id || fallbackGymId),
    memberId: String(row?.member_id || ''),
    member_id: String(row?.member_id || ''),
    nombre: String(row?.member_name || ''),
    tipo: 'entrada',
    metodo: String(row?.method || 'Huella'),
    permitido: true,
    motivo: 'Acceso concedido',
    fecha,
    hora,
    created_at: createdRaw,
  };
}

/**
 * Consulta directa en vivo para `/mi-gym`: obtiene `public.members`, `public.checkins`,
 * `public.streak_roulettes`, `public.gym_coaches`, `public.announcements`, `public.gym_exercises`,
 * horarios y planes sin depender de snapshots viejos.
 */
export async function fetchLiveMemberPortalSnapshot({
  memberId = '',
  gymId = 'default',
}: {
  memberId?: string;
  gymId?: string;
} = {}): Promise<{
  ok: boolean;
  members: Record<string, any>[];
  accessLogs: Record<string, any>[];
  streakRoulettes: Record<string, any>[];
  coaches: Record<string, any>[];
  machines: Record<string, any>[];
  gymExercises: Record<string, any>[];
  announcements: Record<string, any>[];
  memberMeasurements: Record<string, any>[];
  schedules: Record<string, any>[];
  plans: Record<string, any>[];
  products?: Record<string, any>[];
  memberInbox?: Record<string, any>[];
  coachRequests: Record<string, any>[];
  memberRoutine: Record<string, any> | null;
  latestCoachRequest: Record<string, any> | null;
  gymRecord: Record<string, any> | null;
  liveOccupancyCount?: number | null;
  errorMessage?: string;
}> {
  const client = getSupabaseClient();
  const effectiveGymId = resolveCloudGymFilterId(gymId);
  const cleanMemberId = String(memberId || '').trim();
  if (!client) {
    return {
      ok: false,
      members: [],
      accessLogs: [],
      streakRoulettes: [],
      coaches: [],
      machines: [],
      gymExercises: [],
      announcements: [],
      memberMeasurements: [],
      schedules: [],
      plans: [],
      products: [],
      memberInbox: [],
      coachRequests: [],
      memberRoutine: null,
      latestCoachRequest: null,
      gymRecord: null,
      liveOccupancyCount: null,
      errorMessage: 'Supabase no configurado.',
    };
  }

  try {
    const [
      ownMemberRes,
      leaderboardRes,
      occupancyRes,
      checkinsRes,
      roulettesRes,
      coachesRes,
      machinesRes,
      exercisesRes,
      announcementsRes,
      schedulesRes,
      plansRes,
      reqsRes,
      routineRes,
      latestReqRes,
      gymRes,
      measurementsRes,
      productsRes,
      inboxRes,
    ] = await Promise.all([
      cleanMemberId
        ? client
            .from('members')
            .select('*')
            .eq('id', cleanMemberId)
            .is('deleted_at', null)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      client.rpc('rpc_get_gym_streak_leaderboard', { p_gym_id: effectiveGymId }),
      client.rpc('rpc_get_gym_live_occupancy', { p_gym_id: effectiveGymId }),
      client
        .from('checkins')
        .select('*')
        .eq('gym_id', effectiveGymId)
        .order('created_at', { ascending: false })
        .limit(500),
      fetchStreakRoulettesFromCloud(effectiveGymId),
      fetchCoachesFromCloud(effectiveGymId, { activeOnly: true }),
      fetchGymMachinesFromCloud(effectiveGymId),
      fetchGymExercisesFromCloud(effectiveGymId),
      fetchAnnouncementsFromCloud(effectiveGymId, { activeOnly: true }),
      fetchGymSchedulesFromCloud(effectiveGymId),
      fetchMembershipPlansFromCloud(effectiveGymId),
      fetchCoachRequestsFromCloud(effectiveGymId),
      cleanMemberId ? fetchMemberEffectiveRoutineFromCloud(cleanMemberId, effectiveGymId) : Promise.resolve({ ok: false, routine: null }),
      cleanMemberId ? fetchLatestMemberCoachRequestFromCloud({ memberId: cleanMemberId, gymId: effectiveGymId }) : Promise.resolve({ latestRequest: null }),
      resolveGymBySlugOrIdFromCloud(effectiveGymId),
      cleanMemberId ? fetchMemberMeasurementsFromCloud(cleanMemberId) : Promise.resolve({ ok: false, measurements: [] }),
      fetchProductsFromCloud(effectiveGymId, { readOnly: true }),
      cleanMemberId ? fetchMemberInboxFromCloud({ memberId: cleanMemberId, gymId: effectiveGymId }) : Promise.resolve({ ok: true, items: [] }),
    ]);

    const hasOwnMember = Boolean(!ownMemberRes?.error && ownMemberRes?.data?.id);
    const leaderboardRows =
      !leaderboardRes?.error && Array.isArray(leaderboardRes?.data) ? leaderboardRes.data : [];

    let hydratedMembers: Record<string, any>[] = [];

    if (!hasOwnMember && leaderboardRows.length === 0) {
      if (cleanMemberId) {
        const ownRetryRes = await client
          .from('members')
          .select('*')
          .eq('id', cleanMemberId)
          .eq('gym_id', effectiveGymId)
          .is('deleted_at', null)
          .maybeSingle();
        if (ownRetryRes.error) {
          return {
            ok: false,
            members: [],
            accessLogs: [],
            streakRoulettes: [],
            coaches: [],
            machines: [],
            gymExercises: [],
            announcements: [],
            memberMeasurements: [],
            schedules: [],
            plans: [],
            coachRequests: [],
            memberRoutine: null,
            latestCoachRequest: null,
            gymRecord: null,
            errorMessage: ownRetryRes.error.message,
          };
        }
        hydratedMembers = ownRetryRes.data?.id
          ? [hydrateMemberFromSupabaseRow(ownRetryRes.data as Record<string, any>)]
          : [];
      } else {
        hydratedMembers = [];
      }
    } else {
      const hydratedLeaderboard = leaderboardRows.map((row: Record<string, any>) =>
        hydrateMemberFromSupabaseRow(row)
      );
      if (hasOwnMember) {
        const freshMe = hydrateMemberFromSupabaseRow(ownMemberRes.data as Record<string, any>);
        let replaced = false;
        hydratedMembers = hydratedLeaderboard.map((m: Record<string, any>) => {
          if (String(m.id) === String(freshMe.id)) {
            replaced = true;
            return freshMe;
          }
          return m;
        });
        if (!replaced) {
          hydratedMembers.unshift(freshMe);
        }
      } else {
        hydratedMembers = hydratedLeaderboard;
      }
    }

    let rawCheckins = !checkinsRes.error && Array.isArray(checkinsRes.data) ? checkinsRes.data : [];
    if (rawCheckins.length === 0 && effectiveGymId === 'default') {
      const legacyCheckinsRes = await client
        .from('checkins')
        .select('*')
        .eq('gym_id', DEFAULT_GYM_ID)
        .order('created_at', { ascending: false })
        .limit(500);
      if (!legacyCheckinsRes.error && Array.isArray(legacyCheckinsRes.data)) {
        rawCheckins = legacyCheckinsRes.data;
      }
    }

    const hydratedLogs = rawCheckins.map((row: Record<string, any>) =>
      mapCheckinRowToPortalLog(row, effectiveGymId)
    );
    const rawOccupancyVal = !occupancyRes?.error ? occupancyRes?.data : null;
    const parsedOccupancy =
      rawOccupancyVal !== null &&
      rawOccupancyVal !== undefined &&
      rawOccupancyVal !== '' &&
      Number.isFinite(Number(rawOccupancyVal))
        ? Math.max(0, Math.round(Number(rawOccupancyVal)))
        : null;

    return {
      ok: true,
      members: hydratedMembers,
      accessLogs: hydratedLogs,
      streakRoulettes: roulettesRes?.ok && Array.isArray(roulettesRes.roulettes) ? roulettesRes.roulettes : [],
      coaches: coachesRes?.ok && Array.isArray(coachesRes.coaches) ? coachesRes.coaches : [],
      machines: machinesRes?.ok && Array.isArray(machinesRes.machines) ? machinesRes.machines : [],
      gymExercises: exercisesRes?.ok && Array.isArray(exercisesRes.exercises) ? exercisesRes.exercises : [],
      announcements: announcementsRes?.ok && Array.isArray(announcementsRes.announcements) ? announcementsRes.announcements : [],
      memberMeasurements: measurementsRes?.ok && Array.isArray(measurementsRes.measurements) ? measurementsRes.measurements : [],
      schedules: schedulesRes?.ok && Array.isArray(schedulesRes.schedules) ? schedulesRes.schedules : [],
      plans: plansRes?.ok && Array.isArray(plansRes.plans) ? plansRes.plans : [],
      products: productsRes?.ok && Array.isArray(productsRes.products) ? productsRes.products : [],
      memberInbox: inboxRes?.ok && Array.isArray(inboxRes.items) ? inboxRes.items : [],
      coachRequests: reqsRes?.ok && Array.isArray(reqsRes.requests) ? reqsRes.requests : [],
      memberRoutine: routineRes?.ok ? routineRes.routine || null : null,
      latestCoachRequest: latestReqRes?.latestRequest || null,
      gymRecord: gymRes?.gym || null,
      liveOccupancyCount: parsedOccupancy,
    };
  } catch (err: any) {
    return {
      ok: false,
      members: [],
      accessLogs: [],
      streakRoulettes: [],
      coaches: [],
      machines: [],
      gymExercises: [],
      announcements: [],
      memberMeasurements: [],
      schedules: [],
      plans: [],
      products: [],
      memberInbox: [],
      coachRequests: [],
      memberRoutine: null,
      latestCoachRequest: null,
      gymRecord: null,
      liveOccupancyCount: null,
      errorMessage: err instanceof Error ? err.message : 'Error consultando portal en vivo.',
    };
  }
}

/**
 * Suscripción Realtime dedicada para `/mi-gym` (`supabase.channel('mobile-gym-realtime')`).
 * Escucha `postgres_changes` (`*`) en `public.members`, `public.checkins`,
 * `public.streak_roulettes`, `public.gym_coaches`, `public.member_routines`,
 * `public.coach_requests`, `public.announcements` y `public.gym_machines`.
 */
export function subscribeRealtimeMemberPortal(
  gymId = 'default',
  onRealtimeEvent?: (evt: {
    table: string;
    eventType: string;
    newRow: Record<string, any> | null;
    oldRow: Record<string, any> | null;
    hydratedMember?: Record<string, any> | null;
    hydratedCheckin?: Record<string, any> | null;
    hydratedMachine?: Record<string, any> | null;
    hydratedExercise?: Record<string, any> | null;
    hydratedGym?: Record<string, any> | null;
  }) => void,
  memberId = ''
) {
  const client = getSupabaseClient();
  if (!client || typeof onRealtimeEvent !== 'function') return () => {};
  const effectiveGymId = resolveCloudGymFilterId(gymId);
  const gymFilter = `gym_id=eq.${effectiveGymId}`;
  const cleanMemberId = String(memberId || '').trim();
  const safeMemberId = cleanMemberId.replace(/[^a-zA-Z0-9_-]/g, '') || 'anon';
  const memberRowFilter = cleanMemberId ? `id=eq.${cleanMemberId}` : gymFilter;
  const memberRoutineFilter = cleanMemberId ? `member_id=eq.${cleanMemberId}` : gymFilter;

  const matchesGym = (row: Record<string, any> | null) => {
    const rowGymId = String(row?.gym_id || '').trim();
    if (!rowGymId) return false;
    if (effectiveGymId === 'default' && (rowGymId === 'default' || rowGymId === DEFAULT_GYM_ID)) {
      return true;
    }
    return rowGymId === effectiveGymId;
  };

  const handleMemberRoutineChange = (payload: any, requireGeneral = false) => {
    const eventType = String(payload?.eventType || '');
    const nextRow = payload?.new && Object.keys(payload.new).length > 0 ? payload.new : null;
    const oldRow = payload?.old && Object.keys(payload.old).length > 0 ? payload.old : null;
    const targetRow = nextRow || oldRow;
    if (requireGeneral && nextRow && !nextRow.is_general) return;
    if (targetRow?.gym_id) {
      if (!matchesGym(targetRow)) return;
    } else if (eventType !== 'DELETE') {
      return;
    }
    if (
      cleanMemberId &&
      targetRow &&
      targetRow.is_general !== undefined &&
      !targetRow.is_general &&
      String(targetRow.member_id || '').trim() !== cleanMemberId
    ) {
      return;
    }
    onRealtimeEvent({
      table: 'member_routines',
      eventType,
      newRow: nextRow,
      oldRow,
    });
  };

  try {
    const channel = client
      .channel(`mobile-gym-realtime-${effectiveGymId}-${safeMemberId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'members', filter: memberRowFilter },
        (payload: any) => {
          const nextRow = payload?.new && Object.keys(payload.new).length > 0 ? payload.new : null;
          const oldRow = payload?.old && Object.keys(payload.old).length > 0 ? payload.old : null;
          const targetRow = nextRow || oldRow;
          if (!matchesGym(targetRow)) return;
          if (cleanMemberId && String(targetRow?.id || '').trim() !== cleanMemberId) return;
          onRealtimeEvent({
            table: 'members',
            eventType: String(payload?.eventType || ''),
            newRow: nextRow,
            oldRow,
            hydratedMember: nextRow ? hydrateMemberFromSupabaseRow(nextRow) : null,
          });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'checkins', filter: gymFilter },
        (payload: any) => {
          const nextRow = payload?.new && Object.keys(payload.new).length > 0 ? payload.new : null;
          const oldRow = payload?.old && Object.keys(payload.old).length > 0 ? payload.old : null;
          if (!matchesGym(nextRow || oldRow)) return;
          onRealtimeEvent({
            table: 'checkins',
            eventType: String(payload?.eventType || ''),
            newRow: nextRow,
            oldRow,
            hydratedCheckin: nextRow ? mapCheckinRowToPortalLog(nextRow, effectiveGymId) : null,
          });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'streak_roulettes', filter: gymFilter },
        (payload: any) => {
          const nextRow = payload?.new && Object.keys(payload.new).length > 0 ? payload.new : null;
          const oldRow = payload?.old && Object.keys(payload.old).length > 0 ? payload.old : null;
          if (!matchesGym(nextRow || oldRow)) return;
          onRealtimeEvent({
            table: 'streak_roulettes',
            eventType: String(payload?.eventType || ''),
            newRow: nextRow,
            oldRow,
          });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'gym_coaches', filter: gymFilter },
        (payload: any) => {
          const nextRow = payload?.new && Object.keys(payload.new).length > 0 ? payload.new : null;
          const oldRow = payload?.old && Object.keys(payload.old).length > 0 ? payload.old : null;
          if (!matchesGym(nextRow || oldRow)) return;
          onRealtimeEvent({
            table: 'gym_coaches',
            eventType: String(payload?.eventType || ''),
            newRow: nextRow,
            oldRow,
          });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'member_routines', filter: cleanMemberId ? memberRoutineFilter : gymFilter },
        (payload: any) => handleMemberRoutineChange(payload, false)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'member_routines', filter: 'is_general=eq.true' },
        (payload: any) => handleMemberRoutineChange(payload, true)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'coach_requests', filter: gymFilter },
        (payload: any) => {
          const nextRow = payload?.new && Object.keys(payload.new).length > 0 ? payload.new : null;
          const oldRow = payload?.old && Object.keys(payload.old).length > 0 ? payload.old : null;
          if (!matchesGym(nextRow || oldRow)) return;
          onRealtimeEvent({
            table: 'coach_requests',
            eventType: String(payload?.eventType || ''),
            newRow: nextRow,
            oldRow,
          });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'announcements', filter: gymFilter },
        (payload: any) => {
          const nextRow = payload?.new && Object.keys(payload.new).length > 0 ? payload.new : null;
          const oldRow = payload?.old && Object.keys(payload.old).length > 0 ? payload.old : null;
          if (!matchesGym(nextRow || oldRow)) return;
          onRealtimeEvent({
            table: 'announcements',
            eventType: String(payload?.eventType || ''),
            newRow: nextRow ? hydrateAnnouncementRow(nextRow) : null,
            oldRow,
          });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'gym_machines', filter: gymFilter },
        (payload: any) => {
          const nextRow = payload?.new && Object.keys(payload.new).length > 0 ? payload.new : null;
          const oldRow = payload?.old && Object.keys(payload.old).length > 0 ? payload.old : null;
          if (!matchesGym(nextRow || oldRow)) return;
          onRealtimeEvent({
            table: 'gym_machines',
            eventType: String(payload?.eventType || ''),
            newRow: nextRow,
            oldRow,
            hydratedMachine: nextRow ? hydrateGymMachineRow(nextRow) : null,
          });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'gym_exercises' },
        (payload: any) => {
          const nextRow = payload?.new && Object.keys(payload.new).length > 0 ? payload.new : null;
          const oldRow = payload?.old && Object.keys(payload.old).length > 0 ? payload.old : null;
          const targetRow = nextRow || oldRow;
          const rowGym = String(targetRow?.gym_id || '').trim().toLowerCase();
          if (
            rowGym &&
            rowGym !== 'global' &&
            rowGym !== 'default' &&
            resolveCloudGymFilterId(rowGym) !== effectiveGymId
          ) {
            return;
          }
          onRealtimeEvent({
            table: 'gym_exercises',
            eventType: String(payload?.eventType || ''),
            newRow: nextRow,
            oldRow,
            hydratedExercise: nextRow
              ? hydrateGymExerciseRow(nextRow, 0, nextRow.gym_id || effectiveGymId)
              : null,
          });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'member_inbox', filter: memberRoutineFilter },
        (payload: any) => {
          const eventType = String(payload?.eventType || '');
          const nextRow = payload?.new && Object.keys(payload.new).length > 0 ? payload.new : null;
          const oldRow = payload?.old && Object.keys(payload.old).length > 0 ? payload.old : null;
          const targetRow = nextRow || oldRow;
          if (!targetRow) return;
          if (targetRow?.gym_id ? !matchesGym(targetRow) : eventType !== 'DELETE' || !cleanMemberId) {
            return;
          }
          if (
            cleanMemberId &&
            targetRow?.member_id &&
            String(targetRow.member_id).trim() !== cleanMemberId
          ) {
            return;
          }
          onRealtimeEvent({
            table: 'member_inbox',
            eventType,
            newRow: nextRow,
            oldRow,
          });
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'gyms' },
        (payload: any) => {
          const nextRow = payload?.new && Object.keys(payload.new).length > 0 ? payload.new : null;
          if (!nextRow) return;
          const rowTokens = [nextRow.id, nextRow.gym_id, nextRow.slug]
            .map((v) => String(v || '').trim().toLowerCase())
            .filter(Boolean);
          const targetTokens =
            effectiveGymId === 'default'
              ? ['default', DEFAULT_GYM_ID, 'black-horse', 'jso-centro']
              : [effectiveGymId.toLowerCase()];
          if (!rowTokens.some((t) => targetTokens.includes(t))) return;
          onRealtimeEvent({
            table: 'gyms',
            eventType: String(payload?.eventType || 'UPDATE'),
            newRow: nextRow,
            oldRow: payload?.old && Object.keys(payload.old).length > 0 ? payload.old : null,
            hydratedGym: hydrateGymFromSupabaseRow(nextRow),
          });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'products', filter: gymFilter },
        (payload: any) => {
          const nextRow = payload?.new && Object.keys(payload.new).length > 0 ? payload.new : null;
          const oldRow = payload?.old && Object.keys(payload.old).length > 0 ? payload.old : null;
          const targetRow = nextRow || oldRow;
          if (targetRow?.gym_id && !matchesGym(targetRow)) return;
          onRealtimeEvent({
            table: 'products',
            eventType: String(payload?.eventType || ''),
            newRow: nextRow,
            oldRow,
          });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'gym_products', filter: gymFilter },
        (payload: any) => {
          const nextRow = payload?.new && Object.keys(payload.new).length > 0 ? payload.new : null;
          const oldRow = payload?.old && Object.keys(payload.old).length > 0 ? payload.old : null;
          const targetRow = nextRow || oldRow;
          if (targetRow?.gym_id && !matchesGym(targetRow)) return;
          onRealtimeEvent({
            table: 'gym_products',
            eventType: String(payload?.eventType || ''),
            newRow: nextRow,
            oldRow,
          });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'community_posts', filter: gymFilter },
        (payload: any) => {
          const nextRow = payload?.new && Object.keys(payload.new).length > 0 ? payload.new : null;
          const oldRow = payload?.old && Object.keys(payload.old).length > 0 ? payload.old : null;
          const targetRow = nextRow || oldRow;
          if (targetRow?.gym_id && !matchesGym(targetRow)) return;
          onRealtimeEvent({
            table: 'community_posts',
            eventType: String(payload?.eventType || ''),
            newRow: nextRow,
            oldRow,
          });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'community_comments', filter: gymFilter },
        (payload: any) => {
          const nextRow = payload?.new && Object.keys(payload.new).length > 0 ? payload.new : null;
          const oldRow = payload?.old && Object.keys(payload.old).length > 0 ? payload.old : null;
          const targetRow = nextRow || oldRow;
          if (targetRow?.gym_id && !matchesGym(targetRow)) return;
          onRealtimeEvent({
            table: 'community_comments',
            eventType: String(payload?.eventType || ''),
            newRow: nextRow,
            oldRow,
          });
        }
      )
      .subscribe();

    return () => {
      try {
        client.removeChannel(channel);
      } catch {
        // ignore channel cleanup
      }
    };
  } catch {
    return () => {};
  }
}

/**
 * Guarda en `public.members.routine` el entreno externo del socio en un día cerrado (`day_status = 'closed'`)
 * sin insertar un check-in físico en `public.checkins`.
 */
export async function saveExternalHomeWorkoutInCloud({
  memberId,
  gymId = 'default',
  dateISO,
  existingRoutine = {},
}: {
  memberId: string;
  gymId?: string;
  dateISO?: string;
  existingRoutine?: Record<string, any>;
  existingStreak?: number;
}): Promise<{ ok: boolean; routine?: Record<string, any>; message?: string }> {
  const client = getSupabaseClient();
  const targetDate = dateISO || getMexicoDateString();
  const nowIso = new Date().toISOString();
  const effectiveGymId = resolveCloudGymFilterId(gymId);

  const baseRoutine =
    existingRoutine && typeof existingRoutine === 'object' ? { ...existingRoutine } : {};
  const prevCompleted =
    baseRoutine.completedDays && typeof baseRoutine.completedDays === 'object'
      ? { ...baseRoutine.completedDays }
      : {};
  const nextRoutine = {
    ...baseRoutine,
    completedDays: {
      ...prevCompleted,
      [targetDate]: {
        status: 'external',
        completedAt: nowIso,
        source: 'home_external_closed_day',
      },
    },
  };

  if (!client || !memberId) {
    return { ok: false, routine: nextRoutine, message: 'Supabase no configurado.' };
  }

  try {
    const { error } = await client
      .from('members')
      .update({
        routine: nextRoutine,
        last_workout_completed_at: nowIso,
        updated_at: nowIso,
      })
      .eq('id', memberId)
      .eq('gym_id', effectiveGymId);

    if (error) {
      return { ok: false, routine: nextRoutine, message: error.message };
    }
    return {
      ok: true,
      routine: nextRoutine,
      message: 'Entreno externo guardado en tu historial personal (la racha oficial solo cuenta con huella).',
    };
  } catch (err: any) {
    return {
      ok: false,
      routine: nextRoutine,
      message: err instanceof Error ? err.message : 'Error guardando entreno externo.',
    };
  }
}

/**
 * Registra o actualiza la suscripción Web Push del socio en `public.push_subscriptions`.
 */
export async function savePushSubscriptionInCloud({
  memberId,
  subscription,
}: {
  memberId: string;
  subscription: {
    endpoint: string;
    keys?: { p256dh?: string; auth?: string };
  };
}): Promise<{ ok: boolean; message?: string }> {
  const client = getSupabaseClient();
  if (!client || !memberId || !subscription?.endpoint) {
    return { ok: false, message: 'Datos de suscripción push incompletos.' };
  }
  const p256dh = String(subscription?.keys?.p256dh || '').trim();
  const auth = String(subscription?.keys?.auth || '').trim();
  if (!p256dh || !auth) {
    return { ok: false, message: 'Llaves de cifrado Web Push inválidas.' };
  }

  try {
    // Eliminar posibles registros previos con mismo endpoint para evitar duplicados si no tiene constraint unique
    await client.from('push_subscriptions').delete().eq('endpoint', subscription.endpoint);
    const { error } = await client.from('push_subscriptions').insert({
      member_id: memberId,
      endpoint: subscription.endpoint,
      p256dh,
      auth,
    });
    if (error) {
      return { ok: false, message: error.message };
    }
    return { ok: true, message: 'Notificaciones activadas en tu celular.' };
  } catch (err: any) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Error guardando suscripción push.',
    };
  }
}

export async function checkPushSubscriptionExistsInCloud({
  memberId,
  endpoint,
}: {
  memberId: string;
  endpoint: string;
}): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client || !memberId || !endpoint) return false;
  try {
    const { data, error } = await client
      .from('push_subscriptions')
      .select('id, endpoint')
      .eq('member_id', memberId)
      .eq('endpoint', endpoint)
      .limit(1);
    return !error && Array.isArray(data) && data.length > 0;
  } catch {
    return false;
  }
}

/**
 * Consulta historial privado de peso y medidas en `public.member_measurements`.
 */
export async function fetchMemberMeasurementsFromCloud(memberId: string): Promise<{
  ok: boolean;
  measurements: Record<string, any>[];
  errorMessage?: string;
}> {
  const client = getSupabaseClient();
  if (!client || !memberId) {
    return { ok: false, measurements: [] };
  }
  try {
    let { data, error } = await client
      .from('member_measurements')
      .select('id, member_id, weight_kg, height_cm, biceps_cm, chest_cm, waist_cm, thigh_cm, measured_at, recorded_by, created_at')
      .eq('member_id', memberId)
      .order('measured_at', { ascending: true })
      .order('created_at', { ascending: true })
      .limit(120);

    if (error && (error.code === 'PGRST204' || error.code === '42703')) {
      const retry = await client
        .from('member_measurements')
        .select('*')
        .eq('member_id', memberId)
        .limit(120);
      data = retry.data;
      error = retry.error;
    }

    if (error || !Array.isArray(data)) {
      return { ok: false, measurements: [], errorMessage: error?.message };
    }

    return {
      ok: true,
      measurements: data.map((row: any) => {
        const measuredISO = row.measured_at
          ? String(row.measured_at).slice(0, 10)
          : getMexicoDateString(row.created_at || new Date());
        return {
          id: String(row.id || ''),
          member_id: String(row.member_id || memberId),
          weight_kg: row.weight_kg !== null && row.weight_kg !== undefined ? Number(row.weight_kg) : null,
          height_cm: row.height_cm !== null && row.height_cm !== undefined ? Number(row.height_cm) : null,
          biceps_cm: row.biceps_cm !== null && row.biceps_cm !== undefined ? Number(row.biceps_cm) : null,
          chest_cm: row.chest_cm !== null && row.chest_cm !== undefined ? Number(row.chest_cm) : null,
          waist_cm: row.waist_cm !== null && row.waist_cm !== undefined ? Number(row.waist_cm) : null,
          thigh_cm: row.thigh_cm !== null && row.thigh_cm !== undefined ? Number(row.thigh_cm) : null,
          measured_at: measuredISO,
          recorded_by: String(row.recorded_by || 'member'),
          fecha: measuredISO,
          created_at: row.created_at || '',
        };
      }),
    };
  } catch (err: any) {
    return {
      ok: false,
      measurements: [],
      errorMessage: err instanceof Error ? err.message : 'Error consultando medidas.',
    };
  }
}

/**
 * Inserta una medición física en `public.member_measurements`.
 */
export async function saveMemberMeasurementInCloud({
  memberId,
  weight_kg,
  height_cm,
  biceps_cm,
  chest_cm,
  waist_cm,
  thigh_cm,
  dateISO,
  recorded_by = 'member',
}: {
  memberId: string;
  weight_kg?: number | null;
  height_cm?: number | null;
  biceps_cm?: number | null;
  chest_cm?: number | null;
  waist_cm?: number | null;
  thigh_cm?: number | null;
  dateISO?: string;
  recorded_by?: string;
}): Promise<{ ok: boolean; measurement?: Record<string, any>; message?: string }> {
  const client = getSupabaseClient();
  const targetDate = dateISO || getMexicoDateString();
  const nowIso = new Date().toISOString();
  const payload = {
    member_id: memberId,
    weight_kg: Number.isFinite(Number(weight_kg)) && Number(weight_kg) > 0 ? Number(weight_kg) : null,
    height_cm: Number.isFinite(Number(height_cm)) && Number(height_cm) > 0 ? Number(height_cm) : null,
    biceps_cm: Number.isFinite(Number(biceps_cm)) && Number(biceps_cm) > 0 ? Number(biceps_cm) : null,
    chest_cm: Number.isFinite(Number(chest_cm)) && Number(chest_cm) > 0 ? Number(chest_cm) : null,
    waist_cm: Number.isFinite(Number(waist_cm)) && Number(waist_cm) > 0 ? Number(waist_cm) : null,
    thigh_cm: Number.isFinite(Number(thigh_cm)) && Number(thigh_cm) > 0 ? Number(thigh_cm) : null,
    measured_at: targetDate,
    recorded_by: String(recorded_by || 'member'),
  };

  if (!client || !memberId) {
    return { ok: false, message: 'Supabase no configurado.' };
  }

  try {
    const { data, error } = await client
      .from('member_measurements')
      .insert(payload)
      .select('id, member_id, weight_kg, height_cm, biceps_cm, chest_cm, waist_cm, thigh_cm, measured_at, recorded_by, created_at')
      .single();

    if (error) {
      return { ok: false, message: error.message };
    }

    const savedDate = data?.measured_at ? String(data.measured_at).slice(0, 10) : targetDate;
    return {
      ok: true,
      measurement: {
        ...(data || payload),
        measured_at: savedDate,
        fecha: savedDate,
        created_at: data?.created_at || nowIso,
      },
      message: 'Medidas guardadas en tu historial privado.',
    };
  } catch (err: any) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Error guardando en member_measurements.',
    };
  }
}

export async function saveMemberAthleticProfileToCloud({
  memberId,
  gymId = 'default',
  birth_date,
  experience_level,
  discipline,
  sub_goal,
  injury_zone,
  injury_severity,
  coach_id,
  gender,
}: {
  memberId: string;
  gymId?: string;
  birth_date?: string | null;
  experience_level?: string | null;
  discipline?: string | null;
  sub_goal?: string | null;
  injury_zone?: string | null;
  injury_severity?: string | null;
  coach_id?: string | null;
  gender?: string | null;
}): Promise<{ ok: boolean; updatedMember?: Record<string, any> | null; message?: string }> {
  const client = getSupabaseClient();
  const effectiveGymId = resolveCloudGymFilterId(gymId);
  if (!client || !memberId) {
    return { ok: false, message: 'Supabase no configurado.' };
  }
  const nowIso = new Date().toISOString();
  const patchPayload: Record<string, any> = {
    updated_at: nowIso,
    ...(birth_date !== undefined ? { birth_date: birth_date ? String(birth_date).slice(0, 10) : null } : {}),
    ...(experience_level !== undefined
      ? {
          experience_level:
            normalizeCloudExperienceLevel(experience_level) || 'intermediate',
        }
      : {}),
    ...(discipline !== undefined
      ? { discipline: normalizeCloudDiscipline(discipline, sub_goal) }
      : {}),
    ...(sub_goal !== undefined ? { sub_goal: sub_goal || null } : {}),
    ...(injury_zone !== undefined ? { injury_zone: injury_zone || 'none' } : {}),
    ...(injury_severity !== undefined
      ? { injury_severity: normalizeCloudInjurySeverity(injury_severity) }
      : {}),
    ...(coach_id !== undefined ? { coach_id: coach_id || null } : {}),
    ...(gender !== undefined ? { gender: gender || null } : {}),
  };

  try {
    const { data, error } = await client
      .from('members')
      .update(patchPayload)
      .eq('id', memberId)
      .eq('gym_id', effectiveGymId)
      .select('*')
      .maybeSingle();

    if (error) {
      return { ok: false, message: error.message };
    }
    return {
      ok: true,
      updatedMember: data ? hydrateMemberFromSupabaseRow(data) : null,
      message: 'Perfil atlético guardado en la nube.',
    };
  } catch (err: any) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Error guardando perfil atlético.',
    };
  }
}

export async function saveCoachAssignedRoutineToCloud({
  memberId,
  gymId = 'default',
  routine,
  coachId,
}: {
  memberId: string;
  gymId?: string;
  routine: Record<string, any> | null;
  coachId?: string | null;
}): Promise<{ ok: boolean; updatedMember?: Record<string, any> | null; message?: string }> {
  const client = getSupabaseClient();
  const effectiveGymId = resolveCloudGymFilterId(gymId);
  if (!client || !memberId) {
    return { ok: false, message: 'Supabase no configurado.' };
  }
  const nowIso = new Date().toISOString();
  const payload: Record<string, any> = {
    routine,
    updated_at: nowIso,
    ...(coachId !== undefined ? { coach_id: coachId || null } : {}),
  };

  try {
    const { data, error } = await client
      .from('members')
      .update(payload)
      .eq('id', memberId)
      .eq('gym_id', effectiveGymId)
      .select('*')
      .maybeSingle();

    if (error) {
      return { ok: false, message: error.message };
    }
    return {
      ok: true,
      updatedMember: data ? hydrateMemberFromSupabaseRow(data) : null,
      message: routine ? 'Rutina personalizada asignada al alumno.' : 'Rutina automática reactivada.',
    };
  } catch (err: any) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Error asignando rutina.',
    };
  }
}

export async function fetchLatestMeasurementsForMembers(
  memberIds: string[] = []
): Promise<{ ok: boolean; byMemberId: Record<string, Record<string, any>> }> {
  const client = getSupabaseClient();
  const cleanIds = Array.from(new Set(memberIds.filter(Boolean)));
  if (!client || cleanIds.length === 0) {
    return { ok: false, byMemberId: {} };
  }
  try {
    const { data, error } = await client
      .from('member_measurements')
      .select('id, member_id, weight_kg, height_cm, biceps_cm, chest_cm, waist_cm, thigh_cm, created_at')
      .in('member_id', cleanIds)
      .order('created_at', { ascending: false })
      .limit(400);

    if (error || !Array.isArray(data)) {
      return { ok: false, byMemberId: {} };
    }
    const byMemberId: Record<string, Record<string, any>> = {};
    for (const row of data) {
      const mId = String(row?.member_id || '');
      if (mId && !byMemberId[mId]) {
        byMemberId[mId] = row;
      }
    }
    return { ok: true, byMemberId };
  } catch {
    return { ok: false, byMemberId: {} };
  }
}

/**
 * Super Admin (/super-admin): Verifica que el correo autenticado pertenezca a un miembro con `platform_role = 'super_admin'`.
 */
export async function verifySuperAdminByEmailInCloud(email: string): Promise<{
  ok: boolean;
  authorized: boolean;
  member?: Record<string, any> | null;
  message?: string;
}> {
  const client = getSupabaseClient();
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!client || !cleanEmail) {
    return { ok: false, authorized: false, message: 'Correo o cliente Supabase inválido.' };
  }
  try {
    const { data, error } = await client
      .from('members')
      .select('id, name, email, gym_id, platform_role, max_routines, unlocked_skins, active_skin, photo_url')
      .ilike('email', cleanEmail)
      .eq('platform_role', 'super_admin')
      .is('deleted_at', null)
      .limit(1);

    if (error) {
      return { ok: false, authorized: false, message: error.message };
    }
    const row = Array.isArray(data) && data[0] ? data[0] : null;
    if (!row) {
      return {
        ok: true,
        authorized: false,
        message: 'Tu cuenta no tiene privilegios de platform_role = super_admin en public.members.',
      };
    }
    return { ok: true, authorized: true, member: hydrateMemberFromSupabaseRow(row) };
  } catch (err: any) {
    return {
      ok: false,
      authorized: false,
      message: err instanceof Error ? err.message : 'Error verificando Super Admin.',
    };
  }
}

export async function signInSuperAdminWithSupabase({
  email,
  password,
}: {
  email: string;
  password: string;
}): Promise<{
  ok: boolean;
  member?: Record<string, any> | null;
  email?: string;
  message?: string;
}> {
  const client = getSupabaseClient();
  const cleanEmail = String(email || '').trim();
  if (!client || !cleanEmail || !password) {
    return { ok: false, message: 'Ingresa correo y contraseña válidos.' };
  }
  try {
    const { data, error } = await client.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });
    if (error || !data?.user?.email) {
      return {
        ok: false,
        message: error?.message || 'Credenciales incorrectas en Supabase Auth.',
      };
    }
    const verifyRes = await verifySuperAdminByEmailInCloud(data.user.email);
    if (!verifyRes.authorized) {
      await client.auth.signOut().catch(() => {});
      return {
        ok: false,
        message:
          verifyRes.message || 'Acceso denegado: este correo no tiene platform_role = super_admin.',
      };
    }
    return { ok: true, member: verifyRes.member, email: data.user.email };
  } catch (err: any) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Error al iniciar sesión.',
    };
  }
}

export async function fetchSuperAdminDashboardDataFromCloud(): Promise<{
  ok: boolean;
  gyms: Record<string, any>[];
  transactions: Record<string, any>[];
  routines: Record<string, any>[];
  roulettes: Record<string, any>[];
  members: Record<string, any>[];
  coaches: Record<string, any>[];
  checkinsToday: Record<string, any>[];
  machines: Record<string, any>[];
  tickets: Record<string, any>[];
  exercises: Record<string, any>[];
  message?: string;
}> {
  const client = getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      gyms: [],
      transactions: [],
      routines: [],
      roulettes: [],
      members: [],
      coaches: [],
      checkinsToday: [],
      machines: [],
      tickets: [],
      exercises: [],
    };
  }
  try {
    const todayMexicoISO = getMexicoDateString();
    const todayRangeStart = `${todayMexicoISO}T06:00:00.000Z`;
    const [
      gymsRes,
      txRes,
      routinesRes,
      roulettesRes,
      membersRes,
      checkinsRes,
      machinesRes,
      ticketsRes,
      exercisesRes,
      coachesRes,
    ] = await Promise.all([
      client.from('gyms').select('*').order('created_at', { ascending: false }).limit(500),
      client.from('gym_transactions').select('*').order('created_at', { ascending: false }).limit(2000),
      client.from('member_routines').select('*').order('updated_at', { ascending: false }).limit(1000),
      client.from('streak_roulettes').select('*').order('scheduled_at', { ascending: false }).limit(200),
      client
        .from('members')
        .select('id, gym_id, name, phone, pin, email, plan, status, streak, best_streak, gender, last_checkin, expiry_date, max_routines, platform_role, unlocked_skins, active_skin, exclude_from_streak_ranking, photo_url, created_at')
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .limit(3000),
      client
        .from('checkins')
        .select('id, gym_id, member_id, member_name, method, created_at')
        .gte('created_at', todayRangeStart)
        .order('created_at', { ascending: false })
        .limit(3000),
      client.from('gym_machines').select('*').is('deleted_at', null).order('name', { ascending: true }).limit(2000),
      client.from('support_tickets').select('*').order('created_at', { ascending: false }).limit(500),
      client.from('gym_exercises').select('*').order('name', { ascending: true }).limit(1000),
      client.from('gym_coaches').select(COACH_SUPERADMIN_COLUMNS).order('created_at', { ascending: true }).limit(500),
    ]);

    const todayFilteredCheckins =
      !checkinsRes.error && Array.isArray(checkinsRes.data)
        ? checkinsRes.data.filter((c: any) => getMexicoDateString(c.created_at) === todayMexicoISO)
        : [];

    const hydratedTickets =
      !ticketsRes.error && Array.isArray(ticketsRes.data)
        ? ticketsRes.data.map((t: any) => ({
            id: t.id,
            gym_id: t.gym_id || 'default',
            gym_name: t.gym_name || t.gym_id || 'BLACK HORSE',
            category: t.type || 'falla',
            type: t.type || 'falla',
            title: t.title || '',
            description: t.description || '',
            message: t.description || '',
            status: t.status || 'Abierto',
            admin_reply: t.admin_reply || '',
            created_at: t.created_at || '',
          }))
        : [];

    return {
      ok: true,
      gyms: !gymsRes.error && Array.isArray(gymsRes.data) ? gymsRes.data.map(hydrateGymFromSupabaseRow) : [],
      transactions: !txRes.error && Array.isArray(txRes.data) ? txRes.data : [],
      routines:
        !routinesRes.error && Array.isArray(routinesRes.data)
          ? routinesRes.data.map(hydrateMemberRoutineRow)
          : [],
      roulettes: !roulettesRes.error && Array.isArray(roulettesRes.data) ? roulettesRes.data : [],
      members:
        !membersRes.error && Array.isArray(membersRes.data)
          ? membersRes.data.map(hydrateMemberFromSupabaseRow)
          : [],
      coaches: !coachesRes.error && Array.isArray(coachesRes.data) ? coachesRes.data : [],
      checkinsToday: todayFilteredCheckins,
      machines:
        !machinesRes.error && Array.isArray(machinesRes.data)
          ? machinesRes.data.map((m: any) => normalizeMachineRecord(m))
          : [],
      tickets: hydratedTickets,
      exercises: !exercisesRes.error && Array.isArray(exercisesRes.data)
        ? exercisesRes.data.map((row: any, idx: number) =>
            hydrateGymExerciseRow(row, idx, row?.gym_id || 'global')
          )
        : [],
    };
  } catch (err: any) {
    return {
      ok: false,
      gyms: [],
      transactions: [],
      routines: [],
      roulettes: [],
      members: [],
      coaches: [],
      checkinsToday: [],
      machines: [],
      tickets: [],
      exercises: [],
      message: err instanceof Error ? err.message : 'Error cargando datos globales.',
    };
  }
}

/**
 * Provisioning SaaS en 1 clic desde `/super-admin`:
 * 1) Inserta/actualiza sucursal en `public.gyms`.
 * 2) Crea su configuración inicial en `public.gym_branding`.
 * 3) Registra al dueño en `public.gym_coaches` (con permiso POS y Stock).
 */
export async function provisionNewGymSaasInCloud(payload: Record<string, any>): Promise<{
  ok: boolean;
  gym?: Record<string, any>;
  message: string;
}> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, message: 'Supabase no configurado.' };

  const rawSlug = String(payload.slug || payload.name || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const cleanSlug = rawSlug || `gym-${Date.now().toString(36)}`;
  const gymId = String(payload.id || payload.gym_id || cleanSlug).trim();
  const nowIso = new Date().toISOString();

  const gymRes = await upsertGymMasterToCloud({
    ...payload,
    id: gymId,
    slug: cleanSlug,
    status: payload.status || 'active',
  });
  if (!gymRes.ok) {
    return { ok: false, message: gymRes.message };
  }

  // 2. Configuración inicial en public.gym_branding
  const initialBrandingRow = {
    gym_id: gymId,
    gym_name: String(payload.name || payload.nombreGym || 'BLACK HORSE').trim(),
    tagline: String(payload.tagline || 'WE MAKE PRO ATHLETES').trim(),
    logo_url: String(payload.logo_url || '').trim(),
    logo_mobile_url: String(payload.logo_mobile_url || payload.logoMobileUrl || '').trim(),
    primary_color: String(payload.primary_color || '#E10600').trim(),
    accent_color: String(payload.accent_color || '#FFFFFF').trim(),
    bg_color: '#09090B',
    updated_at: nowIso,
  };
  const brandInitRes = await client
    .from('gym_branding')
    .upsert(initialBrandingRow, { onConflict: 'gym_id' });
  if (
    brandInitRes.error &&
    (brandInitRes.error.code === '42703' ||
      brandInitRes.error.code === 'PGRST204' ||
      /logo_mobile_url/i.test(brandInitRes.error.message || ''))
  ) {
    const { logo_mobile_url: _omitInitMobileLogo, ...legacyInitRow } = initialBrandingRow;
    await client.from('gym_branding').upsert(legacyInitRow, { onConflict: 'gym_id' });
  }

  // 3. Registrar al dueño en public.gym_coaches
  const ownerName = String(payload.owner_name || '').trim();
  const ownerPhoneDigits = String(payload.owner_phone || '').replace(/\D/g, '').slice(-10);
  if (ownerName) {
    const ownerPin = ownerPhoneDigits.length >= 4 ? ownerPhoneDigits.slice(-4) : '1234';
    await client.from('gym_coaches').upsert(
      {
        id: ensureValidUuid(payload.ownerCoachId),
        gym_id: gymId,
        name: ownerName,
        phone: ownerPhoneDigits || '',
        pin: ownerPin,
        specialty: 'Dueño / Administración',
        active: true,
        role_type: 'coach',
        can_sell_pos: true,
        can_manage_stock: true,
        created_at: nowIso,
      },
      { onConflict: 'id' }
    );
  }

  return {
    ok: true,
    gym: gymRes.gym,
    message: `✅ Sucursal "${payload.name}" provisionada en gyms, gym_branding y gym_coaches.`,
  };
}

/**
 * Crea o actualiza un ejercicio en `public.gym_exercises` disponible para el botón `↻ Cambiar`.
 */
export async function upsertGymExerciseInCloud(exercise: Record<string, any>): Promise<{
  ok: boolean;
  exercise?: Record<string, any>;
  message?: string;
}> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, message: 'Supabase no configurado.' };
  const cleanName = String(exercise?.name || '').trim();
  if (!cleanName) return { ok: false, message: 'Escribe el nombre del ejercicio.' };

  const rawGym = String(exercise?.gym_id || 'global').trim();
  const resolvedGymId =
    rawGym.toLowerCase() === 'global'
      ? 'global'
      : resolveCloudGymFilterId(rawGym || 'default');
  const cleanAliases = normalizeExerciseAliases(exercise?.aliases);
  const avoidRaw = exercise?.avoid_injuries ?? exercise?.avoidInjuries;
  const cleanAvoid = Array.isArray(avoidRaw)
    ? avoidRaw.map((v: any) => String(v || '').trim()).filter(Boolean)
    : typeof avoidRaw === 'string' && avoidRaw.trim()
    ? avoidRaw
        .split(/[,|]+/)
        .map((v: string) => v.trim())
        .filter(Boolean)
    : [];
  const rawStations = exercise?.stations_required ?? exercise?.stationsRequired;
  const parsedStations =
    rawStations !== undefined && rawStations !== null && rawStations !== ''
      ? Number(rawStations)
      : null;

  const row: Record<string, any> = {
    id: exercise?.id ? String(exercise.id) : ensureValidUuid(),
    gym_id: resolvedGymId,
    name: cleanName,
    muscle_group: String(exercise?.muscle_group || 'Pecho').trim(),
    equipment_type: String(exercise?.equipment_type || 'Máquina').trim(),
    machine_name: String(exercise?.machine_name || '').trim() || null,
    animation_url: String(exercise?.animation_url || '').trim() || null,
    notes: String(exercise?.notes || '').trim(),
    is_active: exercise?.is_active !== false,
    aliases: cleanAliases,
    movement_pattern: String(exercise?.movement_pattern || '').trim() || null,
    equipment_key: String(exercise?.equipment_key || '').trim() || null,
    stations_required:
      Number.isFinite(parsedStations) && parsedStations! > 0 ? Math.round(parsedStations!) : null,
    is_compound: Boolean(exercise?.is_compound),
    min_level: String(exercise?.min_level || '').trim() || null,
    avoid_injuries: cleanAvoid,
    high_lumbar_load: Boolean(exercise?.high_lumbar_load),
    created_at: exercise?.created_at || new Date().toISOString(),
  };
  try {
    let { data, error } = await client
      .from('gym_exercises')
      .upsert(row, { onConflict: 'id' })
      .select()
      .single();

    if (error && (error.code === '42703' || error.code === 'PGRST204')) {
      const optionalKeys = [
        'aliases',
        'movement_pattern',
        'equipment_key',
        'stations_required',
        'is_compound',
        'min_level',
        'avoid_injuries',
        'high_lumbar_load',
        'notes',
      ];
      const reducedRow = { ...row };
      optionalKeys.forEach((k) => {
        if (new RegExp(k, 'i').test(error?.message || '')) {
          delete reducedRow[k];
        }
      });
      if (Object.keys(reducedRow).length === Object.keys(row).length) {
        optionalKeys.forEach((k) => delete reducedRow[k]);
      }
      const retry = await client
        .from('gym_exercises')
        .upsert(reducedRow, { onConflict: 'id' })
        .select()
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error) return { ok: false, message: error.message };
    const hydrated = hydrateGymExerciseRow(data || row, 0, resolvedGymId);
    return {
      ok: true,
      exercise: hydrated,
      message: 'Ejercicio guardado en public.gym_exercises ✓',
    };
  } catch (err: any) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Error guardando en gym_exercises.',
    };
  }
}

export async function updateMemberPrivilegesInCloud({
  memberId,
  gymId,
  max_routines,
  unlocked_skins,
  active_skin,
  exclude_from_streak_ranking,
}: {
  memberId: string;
  gymId?: string;
  max_routines?: number;
  unlocked_skins?: string[];
  active_skin?: string | null;
  exclude_from_streak_ranking?: boolean;
}): Promise<{ ok: boolean; member?: Record<string, any>; message?: string }> {
  const client = getSupabaseClient();
  if (!client || !memberId) return { ok: false, message: 'ID de socio requerido.' };
  const patch: Record<string, any> = { updated_at: new Date().toISOString() };
  if (max_routines !== undefined) {
    patch.max_routines = Math.max(1, Math.min(4, Math.round(Number(max_routines) || 1)));
  }
  if (unlocked_skins !== undefined) {
    patch.unlocked_skins = Array.from(new Set(unlocked_skins.map((s) => String(s).trim()).filter(Boolean)));
  }
  if (active_skin !== undefined) {
    patch.active_skin = active_skin ? String(active_skin).trim() : null;
  }
  if (exclude_from_streak_ranking !== undefined) {
    patch.exclude_from_streak_ranking = Boolean(exclude_from_streak_ranking);
  }
  try {
    let query = client
      .from('members')
      .update(patch)
      .eq('id', memberId);
    if (gymId) {
      query = query.eq('gym_id', resolveCloudGymFilterId(gymId));
    }
    const { data, error } = await query.select().single();
    if (error) return { ok: false, message: error.message };
    return {
      ok: true,
      member: data ? hydrateMemberFromSupabaseRow(data) : undefined,
      message: 'Privilegios VIP / skins actualizados en Supabase ✓',
    };
  } catch (err: any) {
    return { ok: false, message: err instanceof Error ? err.message : 'Error actualizando privilegios.' };
  }
}

export async function fetchMemberInboxFromCloud({
  memberId,
  gymId = 'default',
}: {
  memberId: string;
  gymId?: string;
}): Promise<{ ok: boolean; items: Record<string, any>[]; message?: string }> {
  const client = getSupabaseClient();
  const cleanMemberId = String(memberId || '').trim();
  const effectiveGymId = resolveCloudGymFilterId(gymId || 'default');
  if (!client || !cleanMemberId || !effectiveGymId) return { ok: true, items: [] };
  try {
    const { data, error } = await client
      .from('member_inbox')
      .select('id, gym_id, member_id, sender_name, kind, title, message, payload, claimed_at, created_at')
      .eq('gym_id', effectiveGymId)
      .eq('member_id', cleanMemberId)
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) {
      return { ok: false, items: [], message: error.message };
    }
    return {
      ok: true,
      items: (Array.isArray(data) ? data : []).map((row: any) => ({
        ...row,
        sender_name: 'Yael',
        payload: row?.payload && typeof row.payload === 'object' ? row.payload : {},
      })),
    };
  } catch (err: any) {
    return {
      ok: false,
      items: [],
      message: err instanceof Error ? err.message : 'Error leyendo buzón.',
    };
  }
}

export async function sendMemberInboxGiftInCloud({
  gymId = 'default',
  memberId,
  kind,
  title,
  message = '',
  payload = {},
}: {
  gymId?: string;
  memberId: string;
  kind: 'reward_skin' | 'routine_gift' | 'announcement';
  title: string;
  message?: string;
  payload?: Record<string, any>;
}): Promise<{ ok: boolean; item?: Record<string, any>; message?: string }> {
  const client = getSupabaseClient();
  const cleanMemberId = String(memberId || '').trim();
  const cleanTitle = String(title || '').trim();
  if (!client || !cleanMemberId) {
    return { ok: false, message: 'Socio requerido para enviar regalo.' };
  }
  if (!cleanTitle) {
    return { ok: false, message: 'Escribe un título para el regalo o mensaje.' };
  }
  const effectiveGymId = resolveCloudGymFilterId(gymId || 'default');
  const row = {
    gym_id: effectiveGymId,
    member_id: cleanMemberId,
    sender_name: 'Yael',
    kind,
    title: cleanTitle,
    message: String(message || '').trim(),
    payload: payload && typeof payload === 'object' ? payload : {},
  };
  try {
    const { data, error } = await client
      .from('member_inbox')
      .insert(row)
      .select()
      .single();
    if (error) return { ok: false, message: error.message };
    return {
      ok: true,
      item: data || row,
      message: 'Regalo enviado de Yael al buzón del socio ✓',
    };
  } catch (err: any) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'No se pudo enviar al buzón.',
    };
  }
}

export async function claimMemberInboxGiftInCloud({
  inboxId,
  memberId,
  gymId = 'default',
}: {
  inboxId: string;
  memberId: string;
  gymId?: string;
}): Promise<{ ok: boolean; item?: Record<string, any>; message?: string }> {
  const client = getSupabaseClient();
  const cleanId = String(inboxId || '').trim();
  const cleanMemberId = String(memberId || '').trim();
  if (!client || !cleanId || !cleanMemberId) {
    return { ok: false, message: 'Regalo o socio inválido.' };
  }
  const effectiveGymId = resolveCloudGymFilterId(gymId || 'default');
  const nowIso = new Date().toISOString();
  try {
    const { data, error } = await client
      .from('member_inbox')
      .update({ claimed_at: nowIso })
      .eq('id', cleanId)
      .eq('member_id', cleanMemberId)
      .eq('gym_id', effectiveGymId)
      .is('claimed_at', null)
      .select()
      .maybeSingle();
    if (error) return { ok: false, message: error.message };
    return {
      ok: true,
      item: data || { id: cleanId, claimed_at: nowIso },
      message: 'Regalo reclamado ✓',
    };
  } catch (err: any) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Error reclamando regalo.',
    };
  }
}

export async function upsertSeasonRouletteSuperAdminInCloud(
  roulette: Record<string, any>
): Promise<{ ok: boolean; roulette?: Record<string, any>; message?: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, message: 'Supabase no configurado.' };
  const row = {
    id: ensureValidUuid(roulette?.id),
    gym_id: resolveCloudGymFilterId(roulette?.gym_id || 'default'),
    title: String(roulette?.title || 'Temporada Black Horse').trim(),
    season_label: String(roulette?.season_label || 'T01').trim().toUpperCase(),
    prize_name: String(roulette?.prize_name || 'Premio Black Horse').trim(),
    prize_description: String(roulette?.prize_description || '').trim(),
    prize_image_url: String(roulette?.prize_image_url || '').trim(),
    scheduled_at: roulette?.scheduled_at || new Date(Date.now() + 30 * 86400000).toISOString(),
    min_streak_days: Math.max(1, Math.round(Number(roulette?.min_streak_days ?? 1) || 1)),
    status: String(roulette?.status || 'activa'),
    winner_name: String(roulette?.winner_name || ''),
    created_at: roulette?.created_at || new Date().toISOString(),
  };
  try {
    const { data, error } = await client
      .from('streak_roulettes')
      .upsert(row, { onConflict: 'id' })
      .select()
      .single();
    if (error) return { ok: false, message: error.message };
    return { ok: true, roulette: data || row, message: 'Temporada guardada en Supabase ✓' };
  } catch (err: any) {
    return { ok: false, message: err instanceof Error ? err.message : 'Error guardando temporada.' };
  }
}

export async function deleteSeasonRouletteSuperAdminInCloud(
  rouletteId: string
): Promise<{ ok: boolean; message: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, message: 'Supabase no configurado.' };
  const cleanId = String(rouletteId || '').trim();
  if (!cleanId) return { ok: false, message: 'ID de temporada inválido.' };
  try {
    const { error } = await client
      .from('streak_roulettes')
      .delete()
      .eq('id', cleanId);
    if (error) return { ok: false, message: error.message };
    return { ok: true, message: 'Temporada eliminada de Supabase ✓' };
  } catch (err: any) {
    return { ok: false, message: err instanceof Error ? err.message : 'Error eliminando temporada.' };
  }
}

// ============================================================================
// ARQUITECTURA DE 3 CAPAS + RADAR EN VIVO (active_workout_slots RPCs)
// ============================================================================

export async function generateDailyRoutineRpc({
  gymId,
  memberId,
  splitDayId = null,
  templateId = null,
  forceRegenerate = false,
}: {
  gymId?: string | null;
  memberId: string;
  splitDayId?: string | null;
  templateId?: string | null;
  forceRegenerate?: boolean;
}): Promise<{ data: any; error: any }> {
  const client = getSupabaseClient();
  if (!client || !memberId) {
    return { data: null, error: new Error('Supabase no configurado o memberId vacío.') };
  }
  try {
    const { data, error } = await client.rpc('rpc_generate_daily_routine', {
      p_gym_id: resolveCanonicalGymId(gymId),
      p_member_id: String(memberId).trim(),
      p_split_day_id: splitDayId ?? null,
      p_template_id: templateId ?? null,
      p_force_regenerate: Boolean(forceRegenerate),
    });
    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}

export async function syncMemberActiveSlotsRpc({
  gymId,
  memberId,
  source = 'auto',
  slots = [],
}: {
  gymId?: string | null;
  memberId: string;
  source: 'coach' | 'template' | 'auto';
  slots: Record<string, any>[];
}): Promise<{ data: any; error: any }> {
  const client = getSupabaseClient();
  if (!client || !memberId) {
    return { data: null, error: new Error('Supabase no configurado o memberId vacío.') };
  }
  try {
    const { data, error } = await client.rpc('rpc_sync_member_active_slots', {
      p_gym_id: resolveCanonicalGymId(gymId),
      p_member_id: String(memberId).trim(),
      p_source: source,
      p_slots: Array.isArray(slots) ? slots : [],
    });
    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}

export async function getExerciseAlternativesRpc({
  gymId,
  memberId,
  muscleGroup,
  movementPattern = null,
  excludeNames = [],
  equipmentFilter = null,
  limit = 4,
}: {
  gymId?: string | null;
  memberId: string;
  muscleGroup: string;
  movementPattern?: string | null;
  excludeNames?: string[];
  equipmentFilter?: string | null;
  limit?: number;
}): Promise<{ data: any; error: any }> {
  const client = getSupabaseClient();
  if (!client || !memberId) {
    return { data: null, error: new Error('Supabase no configurado o memberId vacío.') };
  }
  try {
    const { data, error } = await client.rpc('rpc_get_exercise_alternatives', {
      p_gym_id: resolveCanonicalGymId(gymId),
      p_member_id: String(memberId).trim(),
      p_muscle_group: String(muscleGroup || '').trim(),
      p_movement_pattern: movementPattern ?? null,
      p_exclude_names: Array.isArray(excludeNames) ? excludeNames : [],
      p_equipment_filter: equipmentFilter ?? null,
      p_limit: Math.max(1, Number(limit) || 4),
    });
    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}

export async function swapActiveExerciseRpc({
  gymId,
  memberId,
  slotKey,
  newExerciseId,
  expectedMuscleGroup = null,
  slotOrder = 1,
  source = 'auto',
}: {
  gymId?: string | null;
  memberId: string;
  slotKey: string;
  newExerciseId: string | number;
  expectedMuscleGroup?: string | null;
  slotOrder?: number;
  source?: 'coach' | 'template' | 'auto' | string;
}): Promise<{ data: any; error: any }> {
  const client = getSupabaseClient();
  if (!client || !memberId || !slotKey || !newExerciseId) {
    return { data: null, error: new Error('Parámetros insuficientes para rpc_swap_active_exercise.') };
  }
  try {
    const { data, error } = await client.rpc('rpc_swap_active_exercise', {
      p_gym_id: resolveCanonicalGymId(gymId),
      p_member_id: String(memberId).trim(),
      p_slot_key: String(slotKey).trim(),
      p_new_exercise_id: newExerciseId,
      p_expected_muscle_group: expectedMuscleGroup ?? null,
      p_slot_order: Math.max(1, Number(slotOrder) || 1),
      p_source: source || 'auto',
    });
    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}

export async function updateActiveSlotStatusRpc({
  gymId,
  memberId,
  slotKey,
  status,
}: {
  gymId?: string | null;
  memberId: string;
  slotKey: string;
  status: string;
}): Promise<{ data: any; error: any }> {
  const client = getSupabaseClient();
  if (!client || !memberId || !slotKey) {
    return { data: null, error: new Error('Parámetros insuficientes para rpc_update_active_slot_status.') };
  }
  try {
    const { data, error } = await client.rpc('rpc_update_active_slot_status', {
      p_gym_id: resolveCanonicalGymId(gymId),
      p_member_id: String(memberId).trim(),
      p_slot_key: String(slotKey).trim(),
      p_status: String(status || '').trim(),
    });
    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}

export async function triggerCheckinRoutineBackgroundRpc({
  gymId,
  memberId,
}: {
  gymId?: string | null;
  memberId: string;
}): Promise<{ data: any; error: any }> {
  const client = getSupabaseClient();
  if (!client || !memberId) {
    return { data: null, error: new Error('Supabase no configurado o memberId vacío.') };
  }
  try {
    const { data, error } = await client.rpc('rpc_on_member_checkin_background', {
      p_gym_id: resolveCanonicalGymId(gymId),
      p_member_id: String(memberId).trim(),
    });
    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}

export function normalizeExerciseLogKey(name?: unknown): string {
  return String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

export async function fetchMemberExerciseSummaryRpc(
  gymId?: string | null,
  memberId?: string | null
): Promise<{ ok: boolean; summary: Record<string, any> }> {
  const client = getSupabaseClient();
  if (!client || !memberId || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return { ok: false, summary: {} };
  }
  try {
    const { data, error } = await client.rpc('rpc_get_member_exercise_summary', {
      p_gym_id: resolveCanonicalGymId(gymId),
      p_member_id: String(memberId).trim(),
    });
    if (error) {
      return { ok: false, summary: {} };
    }
    if (Array.isArray(data)) {
      const mapped: Record<string, any> = {};
      data.forEach((row) => {
        if (!row) return;
        const k = String(
          row.exercise_key || normalizeExerciseLogKey(row.exercise_name || '')
        ).trim();
        if (k) mapped[k] = row;
      });
      return { ok: true, summary: mapped };
    }
    return {
      ok: true,
      summary: data && typeof data === 'object' ? data : {},
    };
  } catch {
    return { ok: false, summary: {} };
  }
}

export async function logMemberExerciseSetRpc({
  gymId,
  memberId,
  exerciseName,
  weightKg,
  reps,
  setsDone = 1,
  muscleGroup = null,
}: {
  gymId?: string | null;
  memberId: string;
  exerciseName: string;
  weightKg: number | string;
  reps: number | string;
  setsDone?: number | string;
  muscleGroup?: string | null;
}): Promise<{
  ok: boolean;
  is_pr?: boolean;
  weight_kg?: number;
  reps?: number;
  pr_weight_kg?: number;
  pr_reps?: number;
  exercise_key?: string;
  message?: string;
  error?: any;
}> {
  const client = getSupabaseClient();
  if (!client || !memberId) {
    return { ok: false, message: 'Supabase no configurado o socio sin ID.' };
  }
  const rawWeightStr = String(weightKg ?? '').replace(',', '.').trim();
  const parsedWeight = Number(rawWeightStr);
  const rawRepsStr = String(reps ?? '').trim();
  const parsedReps = Number(rawRepsStr);
  const parsedSets = Number(setsDone);
  if (
    rawWeightStr === '' ||
    !Number.isFinite(parsedWeight) ||
    parsedWeight < 0 ||
    rawRepsStr === '' ||
    !Number.isFinite(parsedReps) ||
    parsedReps <= 0
  ) {
    return { ok: false, message: 'Peso o repeticiones inválidos para registrar la carga.' };
  }
  const safeWeightKg = Math.min(1500, Math.max(0, parsedWeight || 0));
  const safeReps = Math.min(500, Math.max(1, Math.round(parsedReps || 1)));
  const safeSetsDone = Math.min(
    50,
    Math.max(1, Math.round(Number.isFinite(parsedSets) && parsedSets > 0 ? parsedSets : 1))
  );
  try {
    const { data, error } = await client.rpc('rpc_log_exercise_set', {
      p_gym_id: resolveCanonicalGymId(gymId),
      p_member_id: String(memberId).trim(),
      p_exercise_name: String(exerciseName || '').trim(),
      p_weight_kg: safeWeightKg,
      p_reps: safeReps,
      p_sets_done: safeSetsDone,
      p_muscle_group: muscleGroup ? String(muscleGroup).trim() : null,
    });
    if (error) {
      return { ok: false, error, message: error.message || 'No se pudo registrar la carga.' };
    }
    if (data && typeof data === 'object') {
      return {
        ok: data.ok !== false,
        ...data,
      };
    }
    return { ok: true };
  } catch (err: any) {
    return {
      ok: false,
      error: err,
      message: err instanceof Error ? err.message : 'Error de red al guardar carga.',
    };
  }
}

export async function fetchMemberExerciseHistoryFromCloud(
  gymId?: string | null,
  memberId?: string | null,
  exerciseName?: string | null
): Promise<{
  ok: boolean;
  exerciseKey: string;
  history: Record<string, any>[];
}> {
  const exerciseKey = normalizeExerciseLogKey(exerciseName);
  const client = getSupabaseClient();
  if (!client || !memberId || !exerciseKey) {
    return { ok: false, exerciseKey, history: [] };
  }
  try {
    const { data, error } = await client
      .from('member_exercise_logs')
      .select(
        'id, exercise_name, weight_kg, reps, sets_done, estimated_1rm, is_pr, logged_date, created_at'
      )
      .eq('gym_id', resolveCanonicalGymId(gymId))
      .eq('member_id', String(memberId).trim())
      .eq('exercise_key', exerciseKey)
      .order('created_at', { ascending: true })
      .limit(40);
    if (error) {
      return { ok: false, exerciseKey, history: [] };
    }
    return {
      ok: true,
      exerciseKey,
      history: Array.isArray(data) ? data : [],
    };
  } catch {
    return { ok: false, exerciseKey, history: [] };
  }
}

// ============================================================================
// PRE-REGISTRO PÚBLICO DE SOCIOS (public.member_preregistrations)
// ============================================================================

export function hydratePreregistrationRow(row: Record<string, any> = {}) {
  const rawType = String(row.registration_type || 'new').trim().toLowerCase();
  const rawGender = String(row.gender ?? row.sexo ?? '').trim().toLowerCase();
  const rawClaimed = String(row.claimed_expiry_date || '').trim();
  const rawBirth = String(row.birth_date || row.birthdate || row.fecha_nacimiento || '').trim();
  return {
    id: String(row.id || ''),
    gym_id: resolveCanonicalGymId(row.gym_id || 'default'),
    nombre: String(row.name || row.full_name || row.nombre || 'Socio').trim(),
    telefono: String(row.phone || row.telefono || '').trim(),
    sexo: /mujer|femenin|fem|f/i.test(rawGender) ? 'mujer' : 'hombre',
    gender: /mujer|femenin|fem|f/i.test(rawGender) ? 'mujer' : 'hombre',
    fechaNacimiento: /^\d{4}-\d{2}-\d{2}/.test(rawBirth) ? rawBirth.slice(0, 10) : '',
    birth_date: /^\d{4}-\d{2}-\d{2}/.test(rawBirth) ? rawBirth.slice(0, 10) : null,
    fotoUrl: String(row.photo_url || row.foto_url || '').trim(),
    photo_url: String(row.photo_url || row.foto_url || '').trim(),
    modalidad: String(
      row.plan_name || row.desired_plan || row.plan || row.modality || row.tarifaHabitual || 'Mensualidad'
    ).trim(),
    plan_id: String(row.plan_id || '').trim() || null,
    registration_type: rawType === 'migrated' ? 'migrated' : 'new',
    claimed_expiry_date: /^\d{4}-\d{2}-\d{2}/.test(rawClaimed) ? rawClaimed.slice(0, 10) : '',
    notes: String(row.notes || row.note || row.notas || '').trim(),
    status: String(row.status || 'pending').trim().toLowerCase(),
    created_at: String(row.created_at || ''),
    reviewed_at: String(row.reviewed_at || ''),
  };
}

export async function submitMemberPreregistrationToCloud(
  payload: Record<string, any> = {}
): Promise<{
  ok: boolean;
  preregistration?: Record<string, any> | null;
  errorCode?: string;
  message: string;
}> {
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, errorCode: 'NO_SUPABASE_CLIENT', message: 'Supabase no configurado.' };
  }
  const canonicalGymId = resolveCanonicalGymId(payload?.gym_id || payload?.gymId || 'default');
  const cleanName = String(payload?.name || payload?.full_name || payload?.nombre || '')
    .replace(/\s+/g, ' ')
    .trim();
  const cleanPhone = normalizePhone(payload?.phone || payload?.telefono || '');
  if (!cleanName || cleanPhone.length < 10) {
    return {
      ok: false,
      errorCode: 'INVALID_PREREG_INPUT',
      message: 'Nombre completo y teléfono de 10 dígitos son obligatorios.',
    };
  }
  const regType = payload?.registration_type === 'migrated' ? 'migrated' : 'new';
  const rawClaimed = String(payload?.claimed_expiry_date || '').trim().slice(0, 10);
  const claimedExpiry =
    regType === 'migrated' && /^\d{4}-\d{2}-\d{2}$/.test(rawClaimed) ? rawClaimed : null;
  const rawBirth = String(payload?.birth_date || payload?.fechaNacimiento || '').trim().slice(0, 10);
  const birthDate = /^\d{4}-\d{2}-\d{2}$/.test(rawBirth) ? rawBirth : null;
  const cleanGender =
    String(payload?.gender || payload?.sexo || '').trim().toLowerCase() === 'mujer'
      ? 'mujer'
      : 'hombre';
  const cleanPlan = String(
    payload?.plan_name || payload?.desired_plan || payload?.plan || payload?.modalidad || 'Mensualidad'
  ).trim();
  const cleanNotes = String(payload?.notes || '').trim().slice(0, 400);
  const cleanPhoto = String(payload?.photo_url || payload?.fotoUrl || '').trim();

  const rowToInsert: Record<string, any> = {
    id: ensureValidUuid(payload?.id),
    gym_id: canonicalGymId,
    name: cleanName,
    phone: cleanPhone,
    gender: cleanGender,
    ...(birthDate ? { birth_date: birthDate } : {}),
    ...(cleanPhoto ? { photo_url: cleanPhoto } : {}),
    plan_name: cleanPlan,
    ...(payload?.plan_id ? { plan_id: String(payload.plan_id).trim() } : {}),
    registration_type: regType,
    ...(claimedExpiry ? { claimed_expiry_date: claimedExpiry } : {}),
    ...(cleanNotes ? { notes: cleanNotes } : {}),
    status: 'pending',
  };

  try {
    let workingRow: Record<string, any> = { ...rowToInsert };
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const { data, error } = await client
        .from('member_preregistrations')
        .insert(workingRow)
        .select()
        .single();

      if (!error) {
        return {
          ok: true,
          preregistration: hydratePreregistrationRow(data || workingRow),
          message: 'Pre-registro enviado correctamente ✓',
        };
      }

      const missingColMatch =
        error.code === 'PGRST204' || error.code === '42703'
          ? String(error.message || '').match(
              /Could not find the '([^']+)' column|column "([^"]+)"/i
            )
          : null;
      const missingCol = missingColMatch ? missingColMatch[1] || missingColMatch[2] : '';
      if (missingCol && Object.prototype.hasOwnProperty.call(workingRow, missingCol)) {
        const nextRow = { ...workingRow };
        const droppedVal = nextRow[missingCol];
        delete nextRow[missingCol];
        if (missingCol === 'name' && !('full_name' in nextRow)) nextRow.full_name = droppedVal;
        else if (missingCol === 'plan_name' && !('plan' in nextRow)) nextRow.plan = droppedVal;
        else if (missingCol === 'plan' && !('desired_plan' in nextRow)) nextRow.desired_plan = droppedVal;
        else if (missingCol === 'desired_plan' && !('modality' in nextRow)) nextRow.modality = droppedVal;
        else if (missingCol === 'gender' && !('sexo' in nextRow)) nextRow.sexo = droppedVal;
        else if (missingCol === 'phone' && !('telefono' in nextRow)) nextRow.telefono = droppedVal;
        workingRow = nextRow;
        continue;
      }

      return {
        ok: false,
        errorCode: error.code || 'PREREG_INSERT_ERROR',
        message: error.message || 'No se pudo enviar tu pre-registro.',
      };
    }
    return { ok: false, errorCode: 'PREREG_SCHEMA_MISMATCH', message: 'No se pudo guardar el pre-registro.' };
  } catch (err: any) {
    return {
      ok: false,
      errorCode: err?.code || 'NETWORK_ERROR',
      message: err instanceof Error ? err.message : 'Error de red enviando pre-registro.',
    };
  }
}

export async function fetchPendingPreregistrationsFromCloud(gymId = 'default'): Promise<{
  ok: boolean;
  preregistrations: Record<string, any>[];
  message?: string;
}> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, preregistrations: [] };
  const canonicalGymId = resolveCanonicalGymId(gymId);
  try {
    const { data, error } = await client
      .from('member_preregistrations')
      .select('*')
      .eq('gym_id', canonicalGymId)
      .eq('status', 'pending')
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) {
      return { ok: false, preregistrations: [], message: error.message };
    }
    return {
      ok: true,
      preregistrations: (Array.isArray(data) ? data : []).map(hydratePreregistrationRow),
    };
  } catch (err: any) {
    return {
      ok: false,
      preregistrations: [],
      message: err instanceof Error ? err.message : 'Error leyendo pre-registros.',
    };
  }
}

export async function updatePreregistrationStatusInCloud(
  id: string,
  status: 'approved' | 'rejected' | string,
  gymId = 'default'
): Promise<{ ok: boolean; message?: string }> {
  const client = getSupabaseClient();
  const cleanId = String(id || '').trim();
  const cleanStatus = status === 'rejected' ? 'rejected' : 'approved';
  if (!client || !cleanId) return { ok: false, message: 'ID o cliente Supabase inválido.' };
  const canonicalGymId = resolveCanonicalGymId(gymId);
  const nowIso = new Date().toISOString();
  try {
    let { error } = await client
      .from('member_preregistrations')
      .update({ status: cleanStatus, reviewed_at: nowIso })
      .eq('id', cleanId)
      .eq('gym_id', canonicalGymId);
    if (error && (error.code === 'PGRST204' || error.code === '42703') && /reviewed_at/i.test(error.message || '')) {
      const retry = await client
        .from('member_preregistrations')
        .update({ status: cleanStatus })
        .eq('id', cleanId)
        .eq('gym_id', canonicalGymId);
      error = retry.error;
    }
    if (error) return { ok: false, message: error.message };
    return { ok: true };
  } catch (err: any) {
    return { ok: false, message: err instanceof Error ? err.message : 'Error actualizando pre-registro.' };
  }
}

export function subscribeRealtimePreregistrations(
  gymId = 'default',
  onChange?: (evt: { eventType: string; newRow: Record<string, any> | null; oldRow: Record<string, any> | null }) => void
): () => void {
  const client = getSupabaseClient();
  if (!client || typeof onChange !== 'function') return () => {};
  const effectiveGymId = resolveCloudGymFilterId(gymId);
  try {
    const channel = client
      .channel(`jso-prereg-${effectiveGymId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'member_preregistrations',
          filter: `gym_id=eq.${effectiveGymId}`,
        },
        (payload: any) => {
          onChange({
            eventType: String(payload?.eventType || ''),
            newRow: payload?.new && Object.keys(payload.new).length > 0 ? payload.new : null,
            oldRow: payload?.old && Object.keys(payload.old).length > 0 ? payload.old : null,
          });
        }
      )
      .subscribe();
    return () => {
      try {
        client.removeChannel(channel);
      } catch {
        // ignore channel cleanup
      }
    };
  } catch {
    return () => {};
  }
}

export async function deleteGymCoachInCloud(
  coachId: string,
  gymId?: string
): Promise<{ ok: boolean; error?: string; message: string }> {
  const client = getSupabaseClient();
  const cleanId = String(coachId || '').trim();
  if (!client || !cleanId) {
    return { ok: false, error: 'ID de coach requerido.', message: 'ID de coach requerido.' };
  }
  try {
    let checkQuery = client.from('gym_coaches').select('id, role_type').eq('id', cleanId);
    if (gymId) {
      checkQuery = checkQuery.eq('gym_id', resolveCloudGymFilterId(gymId));
    }
    const { data: existingRow, error: checkErr } = await checkQuery.maybeSingle();
    if (checkErr) {
      return {
        ok: false,
        error: `Error verificando cuenta en gym_coaches: ${checkErr.message}`,
        message: `Error verificando cuenta en gym_coaches: ${checkErr.message}`,
      };
    }
    if (String(existingRow?.role_type || '').trim().toLowerCase() === 'admin') {
      return {
        ok: false,
        error: 'No se puede eliminar la cuenta principal de administrador.',
        message: 'No se puede eliminar la cuenta principal de administrador.',
      };
    }

    let query = client.from('gym_coaches').delete().eq('id', cleanId);
    if (gymId) {
      query = query.eq('gym_id', resolveCloudGymFilterId(gymId));
    }
    const { data, error } = await query.select('id');
    if (error) {
      return { ok: false, message: `Error eliminando coach en gym_coaches: ${error.message}` };
    }
    if (!Array.isArray(data) || data.length === 0) {
      return {
        ok: false,
        message: 'No se eliminó ningún coach (0 filas afectadas o bloqueo RLS).',
      };
    }
    return { ok: true, message: 'Coach eliminado de Supabase ✓' };
  } catch (err: any) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Error eliminando coach.',
    };
  }
}

export async function deleteMemberRoutineInCloud(
  routineId: string,
  gymId?: string
): Promise<{ ok: boolean; error?: string; message: string }> {
  const client = getSupabaseClient();
  const cleanId = String(routineId || '').trim();
  const cleanGymId = String(gymId || '').trim();
  if (!cleanGymId) {
    return {
      ok: false,
      error: 'gym_id requerido para eliminar rutina.',
      message: 'gym_id requerido para eliminar rutina.',
    };
  }
  if (!client || !cleanId) {
    return { ok: false, message: 'ID de rutina requerido.' };
  }
  try {
    const { data, error } = await client
      .from('member_routines')
      .delete()
      .eq('id', cleanId)
      .eq('gym_id', resolveCloudGymFilterId(cleanGymId))
      .select('id');
    if (error) {
      return { ok: false, message: `Error eliminando rutina en member_routines: ${error.message}` };
    }
    if (!Array.isArray(data) || data.length === 0) {
      return {
        ok: false,
        message: 'No se eliminó ninguna rutina (0 filas afectadas o bloqueo RLS).',
      };
    }
    return { ok: true, message: 'Rutina eliminada de Supabase ✓' };
  } catch (err: any) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Error eliminando rutina.',
    };
  }
}

// ============================================================================
// MURO SOCIAL (public.community_posts) Y RUTINAS COMPARTIDAS (public.shared_routines)
// ============================================================================

export async function uploadCommunityPhotoToStorage(
  blobOrFile: Blob | File,
  memberId?: string | null,
  gymId = 'default'
): Promise<{ ok: boolean; publicUrl?: string; message?: string }> {
  const client = getSupabaseClient();
  if (!client || !blobOrFile) {
    return { ok: false, message: 'Supabase no configurado o archivo inválido.' };
  }
  const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
  const INVALID_PHOTO_MSG =
    'Formato o peso de imagen no compatible; intenta con JPG/PNG o toma otra foto';
  const rawType = String((blobOrFile as File)?.type || '').trim().toLowerCase();
  const rawName = String((blobOrFile as File)?.name || '').trim().toLowerCase();
  if (rawType.includes('heic') || rawType.includes('heif') || /\.(heic|heif)$/i.test(rawName)) {
    return { ok: false, message: INVALID_PHOTO_MSG };
  }
  if (blobOrFile.size <= 0 || blobOrFile.size > MAX_PHOTO_BYTES) {
    return { ok: false, message: INVALID_PHOTO_MSG };
  }
  if (rawType && !/^image\/(jpeg|jpg|png|webp)$/.test(rawType)) {
    return { ok: false, message: INVALID_PHOTO_MSG };
  }
  const effectiveGymId = resolveCloudGymFilterId(gymId || 'default');
  const cleanGym = String(effectiveGymId || 'default').replace(/[^a-zA-Z0-9_-]/g, '') || 'default';
  const safeMember = String(memberId || 'member').replace(/[^a-zA-Z0-9_-]/g, '') || 'member';
  const resolvedExt =
    rawType === 'image/png' ? 'png' : rawType === 'image/webp' ? 'webp' : 'jpg';
  const resolvedMime =
    rawType === 'image/png'
      ? 'image/png'
      : rawType === 'image/webp'
      ? 'image/webp'
      : 'image/jpeg';
  const storagePath = `${cleanGym}/community-${safeMember}-${Date.now()}.${resolvedExt}`;
  try {
    const { error: uploadErr } = await client.storage
      .from('workout-photos')
      .upload(storagePath, blobOrFile, {
        cacheControl: '3600',
        upsert: true,
        contentType: resolvedMime,
      });
    if (uploadErr) {
      return {
        ok: false,
        message: `No se pudo subir la foto a Storage: ${uploadErr.message}`,
      };
    }
    const { data: pubData } = client.storage.from('workout-photos').getPublicUrl(storagePath);
    const publicUrl = String(pubData?.publicUrl || '').trim();
    if (!publicUrl) {
      return { ok: false, message: 'No se obtuvo URL pública de la foto.' };
    }
    return { ok: true, publicUrl };
  } catch (err: any) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Error subiendo foto al Muro.',
    };
  }
}

export async function fetchCommunityPostsFromCloud(
  gymId = 'default',
  limit = 30
): Promise<{ ok: boolean; posts: Record<string, any>[]; message?: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, posts: [], message: 'Supabase no configurado.' };
  const effectiveGymId = resolveCloudGymFilterId(gymId || 'default');
  const safeLimit = Math.max(1, Math.min(100, Math.round(Number(limit) || 30)));
  try {
    const { data, error } = await client
      .from('community_posts')
      .select(
        'id, gym_id, member_id, author_name, author_photo_url, is_anonymous, post_type, content, photo_url, likes_count, reactions, reports_count, status, created_at'
      )
      .eq('gym_id', effectiveGymId)
      .eq('status', 'approved')
      .order('created_at', { ascending: false })
      .limit(safeLimit);
    if (error) {
      return { ok: false, posts: [], message: error.message };
    }
    return { ok: true, posts: Array.isArray(data) ? data : [] };
  } catch (err: any) {
    return {
      ok: false,
      posts: [],
      message: err instanceof Error ? err.message : 'Error cargando publicaciones del Muro.',
    };
  }
}

export async function createCommunityPostInCloud({
  gymId,
  memberId,
  authorName,
  authorPhotoUrl,
  isAnonymous = false,
  postType = 'text',
  content = '',
  photoUrl = '',
}: {
  gymId?: string | null;
  memberId?: string | null;
  authorName?: string | null;
  authorPhotoUrl?: string | null;
  isAnonymous?: boolean;
  postType?: string;
  content?: string;
  photoUrl?: string | null;
}): Promise<{ ok: boolean; data?: Record<string, any>; message?: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, message: 'Supabase no configurado.' };
  const effectiveGymId = resolveCloudGymFilterId(gymId || 'default');
  const anon = false;
  const cleanPhotoUrl = String(photoUrl || '').trim() || null;
  const cleanContent = String(content || '').trim();
  const row = {
    id: ensureValidUuid(),
    gym_id: effectiveGymId,
    member_id: memberId ? String(memberId).trim() : null,
    author_name: anon ? 'Socio Anónimo' : String(authorName || 'Socio').trim(),
    author_photo_url: anon ? null : String(authorPhotoUrl || '').trim() || null,
    is_anonymous: anon,
    post_type: String(postType || (cleanPhotoUrl ? 'photo' : 'text')).trim(),
    content: cleanContent,
    photo_url: cleanPhotoUrl,
    likes_count: 0,
    reports_count: 0,
    status: 'approved',
    created_at: new Date().toISOString(),
  };
  try {
    const { data, error } = await client
      .from('community_posts')
      .insert(row)
      .select()
      .single();
    if (error) {
      return { ok: false, message: error.message || 'No se pudo publicar en el Muro.' };
    }
    return { ok: true, data: data || row, message: 'Publicación compartida en el Muro ✓' };
  } catch (err: any) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Error guardando publicación en el Muro.',
    };
  }
}

export async function likeCommunityPostInCloud(
  postId: string,
  nextLikes: number
): Promise<{ ok: boolean; data?: Record<string, any>; message?: string }> {
  const client = getSupabaseClient();
  const cleanId = String(postId || '').trim();
  if (!client || !cleanId) return { ok: false, message: 'ID de publicación inválido.' };
  const safeLikes = Math.max(0, Math.round(Number(nextLikes) || 0));
  try {
    const { data, error } = await client
      .from('community_posts')
      .update({ likes_count: safeLikes })
      .eq('id', cleanId)
      .select()
      .single();
    if (error) return { ok: false, message: error.message };
    return { ok: true, data };
  } catch (err: any) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Error actualizando like.',
    };
  }
}

export async function reportCommunityPostInCloud(
  postId: string,
  currentReports = 0
): Promise<{
  ok: boolean;
  data?: Record<string, any>;
  flagged?: boolean;
  reportsCount?: number;
  message?: string;
}> {
  const client = getSupabaseClient();
  const cleanId = String(postId || '').trim();
  if (!client || !cleanId) return { ok: false, message: 'ID de publicación inválido.' };
  const nextReports = Math.max(0, Math.round(Number(currentReports) || 0)) + 1;
  const shouldFlag = nextReports >= 3;
  const patch: Record<string, any> = {
    reports_count: nextReports,
    ...(shouldFlag ? { status: 'flagged' } : {}),
  };
  try {
    const { data, error } = await client
      .from('community_posts')
      .update(patch)
      .eq('id', cleanId)
      .select()
      .single();
    if (error) return { ok: false, message: error.message };
    return {
      ok: true,
      data,
      flagged: shouldFlag,
      reportsCount: nextReports,
      message: shouldFlag
        ? 'Publicación ocultada por múltiples reportes.'
        : 'Reporte enviado para revisión.',
    };
  } catch (err: any) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Error reportando publicación.',
    };
  }
}

export async function fetchSharedRoutinesFromCloud(
  gymId = 'default',
  limit = 40
): Promise<{ ok: boolean; routines: Record<string, any>[]; message?: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, routines: [], message: 'Supabase no configurado.' };
  const effectiveGymId = resolveCloudGymFilterId(gymId || 'default');
  const safeLimit = Math.max(1, Math.min(100, Math.round(Number(limit) || 40)));
  try {
    const { data, error } = await client
      .from('shared_routines')
      .select('*')
      .eq('gym_id', effectiveGymId)
      .order('copies_count', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(safeLimit);
    if (error) {
      return { ok: false, routines: [], message: error.message };
    }
    const visibleRoutines = (Array.isArray(data) ? data : []).filter((r: Record<string, any>) => {
      const st = r?.status;
      return st === null || st === undefined || st === '' || String(st).trim().toLowerCase() === 'approved';
    });
    return { ok: true, routines: visibleRoutines };
  } catch (err: any) {
    return {
      ok: false,
      routines: [],
      message: err instanceof Error ? err.message : 'Error cargando rutinas compartidas.',
    };
  }
}

export async function publishSharedRoutineInCloud({
  gymId,
  authorId,
  authorName,
  authorAvatar = '',
  authorRole = 'member',
  routineType = 'single',
  title,
  description = '',
  focus = 'General',
  daysPerWeek = 1,
  payload = {},
}: {
  gymId?: string | null;
  authorId?: string | null;
  authorName?: string | null;
  authorAvatar?: string | null;
  authorRole?: 'coach' | 'member' | string;
  routineType?: 'single' | 'weekly' | string;
  title: string;
  description?: string;
  focus?: string;
  daysPerWeek?: number;
  payload: Record<string, any>;
}): Promise<{ ok: boolean; data?: Record<string, any>; message?: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, message: 'Supabase no configurado.' };
  const cleanTitle = String(title || '').trim();
  if (!cleanTitle) return { ok: false, message: 'Escribe un título para compartir tu rutina.' };
  const effectiveGymId = resolveCloudGymFilterId(gymId || 'default');
  const cleanRole = String(authorRole || 'member').trim().toLowerCase() === 'coach' ? 'coach' : 'member';
  const cleanType = String(routineType || 'single').trim().toLowerCase() === 'weekly' ? 'weekly' : 'single';
  const cleanAvatar = String(authorAvatar || '').trim();
  const basePayload = payload && typeof payload === 'object' ? { ...payload } : {};
  if (cleanAvatar && !basePayload.authorAvatar) {
    basePayload.authorAvatar = cleanAvatar;
  }
  const row = {
    id: ensureValidUuid(),
    gym_id: effectiveGymId,
    author_id: authorId ? String(authorId).trim() : null,
    author_name: String(authorName || 'Socio').trim(),
    author_role: cleanRole,
    routine_type: cleanType,
    title: cleanTitle,
    description: String(description || '').trim(),
    focus: String(focus || 'General').trim(),
    days_per_week: Math.max(1, Math.min(7, Math.round(Number(daysPerWeek) || 1))),
    payload: basePayload,
    copies_count: 0,
    status: 'approved',
    created_at: new Date().toISOString(),
  };
  try {
    let { data, error } = await client
      .from('shared_routines')
      .insert(row)
      .select()
      .single();
    if (
      error &&
      (error.code === 'PGRST204' || error.code === '42703') &&
      String(error.message || '').toLowerCase().includes('status')
    ) {
      const { status: _ignoredStatus, ...rowWithoutStatus } = row;
      const retry = await client
        .from('shared_routines')
        .insert(rowWithoutStatus)
        .select()
        .single();
      data = retry.data;
      error = retry.error;
    }
    if (error) {
      const msgLower = String(error.message || '').toLowerCase();
      const isRls =
        error.code === '42501' ||
        msgLower.includes('row-level security') ||
        msgLower.includes('permission denied');
      return {
        ok: false,
        message: isRls
          ? 'Permiso denegado en Supabase (RLS) al publicar en shared_routines. Pide al admin habilitar la política de inserción.'
          : error.message || 'No se pudo compartir la rutina.',
      };
    }
    return { ok: true, data: data || row, message: 'Tu rutina ya está visible en Comunidad ✓' };
  } catch (err: any) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Error compartiendo rutina en la nube.',
    };
  }
}

export async function deleteSharedRoutineInCloud(
  routineId: string,
  gymId = 'default',
  authorId?: string | null,
  options: { isAdmin?: boolean; authorRole?: string } = {}
): Promise<{ ok: boolean; message?: string }> {
  const client = getSupabaseClient();
  const cleanId = String(routineId || '').trim();
  if (!client || !cleanId) {
    return { ok: false, message: 'ID de rutina inválido para eliminar.' };
  }
  const effectiveGymId = resolveCloudGymFilterId(gymId || 'default');
  try {
    let query = client
      .from('shared_routines')
      .delete()
      .eq('id', cleanId)
      .eq('gym_id', effectiveGymId);
    const cleanAuthor = String(authorId || '').trim();
    const authorLower = cleanAuthor.toLowerCase();
    const roleLower = String(options?.authorRole || '').trim().toLowerCase();
    const isAdminCaller =
      Boolean(options?.isAdmin) ||
      authorLower === 'admin' ||
      authorLower === 'super_admin' ||
      authorLower === 'superadmin' ||
      roleLower === 'admin' ||
      roleLower === 'super_admin' ||
      roleLower === 'superadmin';
    if (cleanAuthor && !isAdminCaller) {
      query = query.eq('author_id', cleanAuthor);
    }
    const { data, error } = await query.select('id');
    if (error) {
      const msgLower = String(error.message || '').toLowerCase();
      const isRls =
        error.code === '42501' ||
        msgLower.includes('row-level security') ||
        msgLower.includes('permission denied');
      return {
        ok: false,
        message: isRls
          ? 'Permiso denegado en Supabase (RLS) al quitar tu rutina de Comunidad.'
          : error.message || 'No se pudo quitar la rutina de Comunidad.',
      };
    }
    if (!Array.isArray(data) || data.length === 0) {
      return {
        ok: false,
        message: 'No se pudo confirmar la eliminación en la nube (revisa permisos RLS de DELETE en shared_routines).',
      };
    }
    return { ok: true, message: 'Rutina quitada de Comunidad ✓' };
  } catch (err: any) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Error quitando rutina de Comunidad.',
    };
  }
}

export async function incrementSharedRoutineCopyInCloud(
  routineId: string,
  currentCopies = 0
): Promise<{ ok: boolean; copiesCount?: number; data?: Record<string, any>; message?: string }> {
  const client = getSupabaseClient();
  const cleanId = String(routineId || '').trim();
  if (!client || !cleanId) return { ok: false, message: 'ID de rutina inválido.' };
  const nextCopies = Math.max(0, Math.round(Number(currentCopies) || 0)) + 1;
  try {
    const { data, error } = await client
      .from('shared_routines')
      .update({ copies_count: nextCopies })
      .eq('id', cleanId)
      .select()
      .single();
    if (error) return { ok: false, message: error.message };
    return { ok: true, copiesCount: nextCopies, data };
  } catch (err: any) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Error actualizando contador de copias.',
    };
  }
}

// ============================================================================
// REACCIONES Y COMENTARIOS EN EL MURO (community_posts.reactions / community_comments)
// ============================================================================

export async function updateCommunityPostReactionsInCloud(
  postId: string,
  nextReactions: Record<string, any>,
  totalLikes: number
): Promise<{ ok: boolean; data?: Record<string, any>; message?: string }> {
  const client = getSupabaseClient();
  const cleanId = String(postId || '').trim();
  if (!client || !cleanId) return { ok: false, message: 'ID de publicación inválido.' };
  const safeLikes = Math.max(0, Math.round(Number(totalLikes) || 0));
  const rawRx = nextReactions && typeof nextReactions === 'object' ? nextReactions : {};
  const rawByUser =
    rawRx._byUser && typeof rawRx._byUser === 'object' && !Array.isArray(rawRx._byUser)
      ? rawRx._byUser
      : {};
  const anonByUser: Record<string, { key: string }> = {};
  Object.entries(rawByUser).forEach(([uid, entry]: [string, any]) => {
    const k = typeof entry === 'string' ? entry : String(entry?.key || '').trim();
    if (uid && k) anonByUser[uid] = { key: k };
  });
  const safeReactions: Record<string, any> = {
    heart: Math.max(0, Math.round(Number(rawRx.heart) || 0)),
    fire: Math.max(0, Math.round(Number(rawRx.fire) || 0)),
    laugh: Math.max(0, Math.round(Number(rawRx.laugh) || 0)),
    sad: Math.max(0, Math.round(Number(rawRx.sad) || 0)),
    ...(Number(rawRx.muscle) > 0 ? { muscle: Math.round(Number(rawRx.muscle)) } : {}),
    ...(Number(rawRx.clap) > 0 ? { clap: Math.round(Number(rawRx.clap)) } : {}),
    ...(Number(rawRx.goat) > 0 ? { goat: Math.round(Number(rawRx.goat)) } : {}),
    ...(Object.keys(anonByUser).length > 0 ? { _byUser: anonByUser } : {}),
  };
  try {
    let { data, error } = await client
      .from('community_posts')
      .update({
        reactions: safeReactions,
        likes_count: safeLikes,
      })
      .eq('id', cleanId)
      .select('id, reactions, likes_count')
      .maybeSingle();

    if (error && (error.code === 'PGRST204' || error.code === '42703') && /reactions/i.test(error.message || '')) {
      const retry = await client
        .from('community_posts')
        .update({ likes_count: safeLikes })
        .eq('id', cleanId)
        .select('id, likes_count')
        .maybeSingle();
      data = retry.data ? { ...retry.data, reactions: safeReactions } : null;
      error = retry.error;
    }

    if (error) return { ok: false, message: error.message };
    if (!data?.id) {
      console.warn('[wall] No se confirmó actualización de reacción en Supabase (0 filas afectadas / RLS).');
      return {
        ok: false,
        message: 'No se pudo guardar tu reacción. Intenta de nuevo.',
      };
    }
    return { ok: true, data };
  } catch (err: any) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Error actualizando reacciones.',
    };
  }
}

export async function toggleCommunityPostReactionInCloud({
  postId,
  memberId,
  reactionKey = 'heart',
}: {
  postId: string;
  memberId: string;
  reactionKey?: string;
}): Promise<{ ok: boolean; data?: Record<string, any>; message?: string }> {
  const client = getSupabaseClient();
  const cleanId = String(postId || '').trim();
  const cleanMemberId = String(memberId || '').trim();
  const cleanKey = ['heart', 'fire', 'laugh', 'sad'].includes(String(reactionKey || '').trim())
    ? String(reactionKey).trim()
    : 'heart';
  if (!client || !cleanId || !cleanMemberId) {
    return { ok: false, message: 'Datos incompletos para guardar tu reacción.' };
  }

  try {
    const rpcRes = await client.rpc('rpc_toggle_community_post_reaction', {
      p_post_id: cleanId,
      p_member_id: cleanMemberId,
      p_reaction_key: cleanKey,
    });
    if (!rpcRes.error && rpcRes.data && typeof rpcRes.data === 'object') {
      if (rpcRes.data.ok) {
        return {
          ok: true,
          data: {
            id: cleanId,
            reactions: rpcRes.data.reactions || {},
            likes_count: Number(rpcRes.data.likes_count || 0) || 0,
          },
        };
      }
      if (rpcRes.data.message) {
        return { ok: false, message: String(rpcRes.data.message) };
      }
    }
  } catch {
    // Fallback a lectura + actualización directa si la RPC aún no está instalada
  }

  try {
    let { data: currentRow, error: readErr } = await client
      .from('community_posts')
      .select('id, reactions, likes_count')
      .eq('id', cleanId)
      .maybeSingle();

    if (readErr && (readErr.code === 'PGRST204' || readErr.code === '42703') && /reactions/i.test(readErr.message || '')) {
      const retryRead = await client
        .from('community_posts')
        .select('id, likes_count')
        .eq('id', cleanId)
        .maybeSingle();
      currentRow = retryRead.data ? { ...retryRead.data, reactions: null } : null;
      readErr = retryRead.error;
    }

    if (readErr || !currentRow?.id) {
      return {
        ok: false,
        message: readErr?.message || 'No se encontró la publicación para guardar tu reacción.',
      };
    }

    const rawRx =
      currentRow.reactions && typeof currentRow.reactions === 'object' && !Array.isArray(currentRow.reactions)
        ? currentRow.reactions
        : {};
    const prevByUser =
      rawRx._byUser && typeof rawRx._byUser === 'object' && !Array.isArray(rawRx._byUser)
        ? rawRx._byUser
        : {};
    const anonByUser: Record<string, { key: string }> = {};
    Object.entries(prevByUser).forEach(([uid, entry]: [string, any]) => {
      const k = typeof entry === 'string' ? entry : String(entry?.key || '').trim();
      if (uid && k) anonByUser[uid] = { key: k };
    });

    const baseCounts: Record<string, number> = {
      heart: Math.max(0, Number(rawRx.heart) || 0),
      fire: Math.max(0, Number(rawRx.fire ?? (rawRx.heart === undefined ? currentRow.likes_count : 0)) || 0),
      laugh: Math.max(0, Number(rawRx.laugh) || 0),
      sad: Math.max(0, Number(rawRx.sad) || 0),
      ...(Number(rawRx.muscle) > 0 ? { muscle: Math.max(0, Number(rawRx.muscle)) } : {}),
      ...(Number(rawRx.clap) > 0 ? { clap: Math.max(0, Number(rawRx.clap)) } : {}),
      ...(Number(rawRx.goat) > 0 ? { goat: Math.max(0, Number(rawRx.goat)) } : {}),
    };

    const prevKey = anonByUser[cleanMemberId]?.key || null;
    if (prevKey === cleanKey) {
      baseCounts[cleanKey] = Math.max(0, (baseCounts[cleanKey] || 0) - 1);
      delete anonByUser[cleanMemberId];
    } else {
      if (prevKey && baseCounts[prevKey] !== undefined) {
        baseCounts[prevKey] = Math.max(0, (baseCounts[prevKey] || 0) - 1);
      }
      baseCounts[cleanKey] = (baseCounts[cleanKey] || 0) + 1;
      anonByUser[cleanMemberId] = { key: cleanKey };
    }

    const totalLikes =
      (baseCounts.heart || 0) +
      (baseCounts.fire || 0) +
      (baseCounts.laugh || 0) +
      (baseCounts.sad || 0) +
      (baseCounts.muscle || 0) +
      (baseCounts.clap || 0) +
      (baseCounts.goat || 0);

    return await updateCommunityPostReactionsInCloud(
      cleanId,
      { ...baseCounts, _byUser: anonByUser },
      totalLikes
    );
  } catch (err: any) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Error guardando reacción en la nube.',
    };
  }
}

export async function fetchCommunityCommentsFromCloud(
  postIds: string[] = []
): Promise<{
  ok: boolean;
  byPostId: Record<string, Record<string, any>[]>;
  message?: string;
}> {
  const client = getSupabaseClient();
  const cleanIds = Array.from(
    new Set((Array.isArray(postIds) ? postIds : []).map((id) => String(id || '').trim()).filter(Boolean))
  );
  if (!client || cleanIds.length === 0) {
    return { ok: true, byPostId: {} };
  }
  try {
    let { data, error } = await client
      .from('community_comments')
      .select(
        'id, post_id, gym_id, member_id, author_name, author_photo_url, is_anonymous, parent_id, content, status, likes_by, created_at'
      )
      .in('post_id', cleanIds)
      .eq('status', 'approved')
      .order('created_at', { ascending: true })
      .limit(400);

    if (
      error &&
      (error.code === 'PGRST204' ||
        error.code === '42703' ||
        /likes_by|parent_id/i.test(String(error.message || '')))
    ) {
      const retry = await client
        .from('community_comments')
        .select('*')
        .in('post_id', cleanIds)
        .eq('status', 'approved')
        .order('created_at', { ascending: true })
        .limit(400);
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      return { ok: false, byPostId: {}, message: error.message };
    }
    const byPostId: Record<string, Record<string, any>[]> = {};
    (Array.isArray(data) ? data : []).forEach((row) => {
      const pid = String(row?.post_id || '').trim();
      if (!pid) return;
      if (!byPostId[pid]) byPostId[pid] = [];
      byPostId[pid].push({
        ...row,
        parent_id: row?.parent_id ? String(row.parent_id).trim() : null,
        likes_by:
          row?.likes_by && typeof row.likes_by === 'object' && !Array.isArray(row.likes_by)
            ? row.likes_by
            : {},
      });
    });
    return { ok: true, byPostId };
  } catch (err: any) {
    return {
      ok: false,
      byPostId: {},
      message: err instanceof Error ? err.message : 'Error cargando comentarios.',
    };
  }
}

export async function toggleCommunityCommentLikeInCloud({
  commentId,
  memberId,
  gymId,
}: {
  commentId: string;
  memberId: string;
  memberName?: string | null;
  gymId?: string | null;
}): Promise<{
  ok: boolean;
  likes_by: Record<string, any>;
  liked?: boolean;
  columnMissing?: boolean;
  message?: string;
}> {
  const client = getSupabaseClient();
  const cleanCommentId = String(commentId || '').trim();
  const cleanMemberId = String(memberId || '').trim();
  if (!client || !cleanCommentId || !cleanMemberId) {
    return { ok: false, likes_by: {}, message: 'Datos inválidos para dar me gusta al comentario.' };
  }

  try {
    const rpcRes = await client.rpc('rpc_toggle_community_comment_like', {
      p_comment_id: cleanCommentId,
      p_member_id: cleanMemberId,
    });
    if (!rpcRes.error && rpcRes.data && typeof rpcRes.data === 'object') {
      if (rpcRes.data.ok) {
        const rpcLikes =
          rpcRes.data.likes_by && typeof rpcRes.data.likes_by === 'object' && !Array.isArray(rpcRes.data.likes_by)
            ? rpcRes.data.likes_by
            : {};
        return {
          ok: true,
          likes_by: rpcLikes,
          liked: Boolean(rpcRes.data.liked),
        };
      }
      if (rpcRes.data.message) {
        return { ok: false, likes_by: {}, message: String(rpcRes.data.message) };
      }
    }
  } catch {
    // Fallback a lectura + update directo si la RPC aún no está instalada
  }

  const effectiveGymId = gymId ? resolveCloudGymFilterId(gymId) : '';
  try {
    let readQuery = client
      .from('community_comments')
      .select('id, gym_id, likes_by')
      .eq('id', cleanCommentId);
    const { data: currentRow, error: readErr } = await readQuery.maybeSingle();

    if (readErr) {
      if (
        readErr.code === 'PGRST204' ||
        readErr.code === '42703' ||
        /likes_by/i.test(String(readErr.message || ''))
      ) {
        return { ok: false, likes_by: {}, columnMissing: true, message: readErr.message };
      }
      return { ok: false, likes_by: {}, message: readErr.message };
    }
    if (!currentRow?.id) {
      return { ok: false, likes_by: {}, message: 'Comentario no encontrado.' };
    }
    if (
      effectiveGymId &&
      currentRow.gym_id &&
      resolveCloudGymFilterId(currentRow.gym_id) !== effectiveGymId
    ) {
      return { ok: false, likes_by: {}, message: 'Comentario fuera del gimnasio actual.' };
    }

    const originalLikesBy =
      currentRow?.likes_by &&
      typeof currentRow.likes_by === 'object' &&
      !Array.isArray(currentRow.likes_by)
        ? { ...currentRow.likes_by }
        : {};
    const nextLikesBy: Record<string, any> = {};
    Object.entries(originalLikesBy).forEach(([uid, val]: [string, any]) => {
      if (uid) nextLikesBy[uid] = { at: val?.at || new Date().toISOString() };
    });
    const alreadyLiked = Boolean(nextLikesBy[cleanMemberId]);
    if (alreadyLiked) {
      delete nextLikesBy[cleanMemberId];
    } else {
      nextLikesBy[cleanMemberId] = {
        at: new Date().toISOString(),
      };
    }

    const { data: updated, error: updateErr } = await client
      .from('community_comments')
      .update({ likes_by: nextLikesBy })
      .eq('id', cleanCommentId)
      .select('id, likes_by')
      .maybeSingle();

    if (updateErr) {
      if (
        updateErr.code === 'PGRST204' ||
        updateErr.code === '42703' ||
        /likes_by/i.test(String(updateErr.message || ''))
      ) {
        return { ok: false, likes_by: originalLikesBy, liked: alreadyLiked, columnMissing: true, message: updateErr.message };
      }
      return { ok: false, likes_by: originalLikesBy, message: updateErr.message };
    }

    if (!updated?.id) {
      console.warn('[wall] No se confirmó el me gusta de comentario en Supabase (posible bloqueo RLS).');
      return {
        ok: false,
        likes_by: originalLikesBy,
        message: 'No se pudo guardar tu reacción. Intenta de nuevo.',
      };
    }

    const finalLikes =
      updated?.likes_by && typeof updated.likes_by === 'object' && !Array.isArray(updated.likes_by)
        ? updated.likes_by
        : nextLikesBy;
    return {
      ok: true,
      likes_by: finalLikes,
      liked: !alreadyLiked,
    };
  } catch (err: any) {
    return {
      ok: false,
      likes_by: {},
      message: err instanceof Error ? err.message : 'Error actualizando me gusta en comentario.',
    };
  }
}

export async function createCommunityCommentInCloud({
  postId,
  gymId,
  memberId,
  authorName,
  authorPhotoUrl,
  isAnonymous = false,
  parentId = null,
  content,
}: {
  postId: string;
  gymId?: string | null;
  memberId?: string | null;
  authorName?: string | null;
  authorPhotoUrl?: string | null;
  isAnonymous?: boolean;
  parentId?: string | null;
  content: string;
}): Promise<{ ok: boolean; data?: Record<string, any>; message?: string }> {
  const client = getSupabaseClient();
  const cleanPostId = String(postId || '').trim();
  const cleanContent = String(content || '').trim();
  if (!client || !cleanPostId || !cleanContent) {
    return { ok: false, message: 'Datos incompletos para comentar.' };
  }
  const effectiveGymId = resolveCloudGymFilterId(gymId || 'default');
  const anon = false;
  const cleanParentId = parentId ? String(parentId).trim() : null;
  const baseRow = {
    id: ensureValidUuid(),
    post_id: cleanPostId,
    gym_id: effectiveGymId,
    member_id: memberId ? String(memberId).trim() : null,
    author_name: anon ? 'Socio Anónimo' : String(authorName || 'Socio').trim(),
    author_photo_url: anon ? null : String(authorPhotoUrl || '').trim() || null,
    is_anonymous: anon,
    content: cleanContent,
    status: 'approved',
    created_at: new Date().toISOString(),
  };
  const rowWithParent = cleanParentId ? { ...baseRow, parent_id: cleanParentId } : baseRow;
  try {
    let { data, error } = await client
      .from('community_comments')
      .insert(rowWithParent)
      .select()
      .single();

    if (
      error &&
      cleanParentId &&
      (error.code === 'PGRST204' ||
        error.code === '42703' ||
        /parent_id/i.test(String(error.message || '')))
    ) {
      const retry = await client
        .from('community_comments')
        .insert(baseRow)
        .select()
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      return { ok: false, message: error.message || 'No se pudo publicar tu comentario.' };
    }
    return {
      ok: true,
      data: {
        ...(data || baseRow),
        parent_id: (data?.parent_id ?? cleanParentId) || null,
      },
      message: 'Comentario publicado ✓',
    };
  } catch (err: any) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Error publicando comentario.',
    };
  }
}

export async function updateCommunityPostContentInCloud({
  postId,
  memberId,
  gymId,
  content,
}: {
  postId: string;
  memberId: string;
  gymId?: string | null;
  content: string;
}): Promise<{ ok: boolean; data?: Record<string, any>; message?: string }> {
  const client = getSupabaseClient();
  const cleanId = String(postId || '').trim();
  const cleanMemberId = String(memberId || '').trim();
  const cleanContent = String(content || '').trim();
  if (!client || !cleanId || !cleanMemberId || !cleanContent) {
    return { ok: false, message: 'Datos incompletos para editar la publicación.' };
  }
  const effectiveGymId = resolveCloudGymFilterId(gymId || 'default');
  try {
    const { data, error } = await client
      .from('community_posts')
      .update({ content: cleanContent })
      .eq('id', cleanId)
      .eq('member_id', cleanMemberId)
      .eq('gym_id', effectiveGymId)
      .select()
      .single();
    if (error) {
      return { ok: false, message: error.message || 'No se pudo editar la publicación.' };
    }
    return { ok: true, data, message: 'Publicación actualizada ✓' };
  } catch (err: any) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Error actualizando publicación.',
    };
  }
}

export async function deleteCommunityPostInCloud({
  postId,
  memberId,
  gymId,
}: {
  postId: string;
  memberId: string;
  gymId?: string | null;
}): Promise<{ ok: boolean; message?: string }> {
  const client = getSupabaseClient();
  const cleanId = String(postId || '').trim();
  const cleanMemberId = String(memberId || '').trim();
  if (!client || !cleanId || !cleanMemberId) {
    return { ok: false, message: 'Datos incompletos para eliminar la publicación.' };
  }
  const effectiveGymId = resolveCloudGymFilterId(gymId || 'default');
  try {
    const { error } = await client
      .from('community_posts')
      .delete()
      .eq('id', cleanId)
      .eq('member_id', cleanMemberId)
      .eq('gym_id', effectiveGymId);
    if (error) {
      return { ok: false, message: error.message || 'No se pudo eliminar la publicación.' };
    }
    return { ok: true, message: 'Publicación eliminada ✓' };
  } catch (err: any) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Error eliminando publicación.',
    };
  }
}

export async function fetchMemberOwnPostsFromCloud({
  memberId,
  gymId,
  limit = 50,
}: {
  memberId: string;
  gymId?: string | null;
  limit?: number;
}): Promise<{ ok: boolean; posts: Record<string, any>[]; message?: string }> {
  const client = getSupabaseClient();
  const cleanMemberId = String(memberId || '').trim();
  if (!client || !cleanMemberId) {
    return { ok: false, posts: [], message: 'Socio o Supabase no válido.' };
  }
  const effectiveGymId = resolveCloudGymFilterId(gymId || 'default');
  const safeLimit = Math.max(1, Math.min(100, Math.round(Number(limit) || 50)));
  try {
    const { data, error } = await client
      .from('community_posts')
      .select(
        'id, gym_id, member_id, author_name, author_photo_url, is_anonymous, post_type, content, photo_url, likes_count, reactions, reports_count, status, created_at'
      )
      .eq('gym_id', effectiveGymId)
      .eq('member_id', cleanMemberId)
      .eq('status', 'approved')
      .order('created_at', { ascending: false })
      .limit(safeLimit);
    if (error) {
      return { ok: false, posts: [], message: error.message };
    }
    return { ok: true, posts: Array.isArray(data) ? data : [] };
  } catch (err: any) {
    return {
      ok: false,
      posts: [],
      message: err instanceof Error ? err.message : 'Error cargando tus publicaciones.',
    };
  }
}

export async function removeWorkoutSessionPhotoInCloud({
  sessionId,
  memberId,
  gymId,
}: {
  sessionId: string;
  memberId: string;
  gymId?: string | null;
}): Promise<{ ok: boolean; message?: string }> {
  const client = getSupabaseClient();
  const cleanSessionId = String(sessionId || '').trim();
  const cleanMemberId = String(memberId || '').trim();
  if (!client || !cleanSessionId || !cleanMemberId) {
    return { ok: false, message: 'Datos incompletos para eliminar la foto del Muro.' };
  }
  const effectiveGymId = resolveCloudGymFilterId(gymId || 'default');
  try {
    const { error } = await client
      .from('workout_sessions')
      .update({ photo_url: null })
      .eq('id', cleanSessionId)
      .eq('member_id', cleanMemberId)
      .eq('gym_id', effectiveGymId);
    if (error) {
      return { ok: false, message: error.message || 'No se pudo eliminar la foto del Muro.' };
    }
    return { ok: true, message: 'Foto eliminada del Muro ✓' };
  } catch (err: any) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Error eliminando foto del Muro.',
    };
  }
}

// ============================================================================
// ANUNCIOS PATROCINADOS GLOBALES & MODERACIÓN SUPER ADMIN (public.global_sponsored_posts)
// ============================================================================

function parseSponsoredDateBoundaryMs(raw: unknown, endOfDay = false): number | null {
  const s = String(raw || '').trim();
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const dt = new Date(`${s}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}`);
    return Number.isFinite(dt.getTime()) ? dt.getTime() : null;
  }
  const dt = new Date(s);
  return Number.isFinite(dt.getTime()) ? dt.getTime() : null;
}

export function hydrateGlobalSponsoredPostRow(row: Record<string, any>) {
  const rawTargets = Array.isArray(row?.target_gym_ids)
    ? row.target_gym_ids
    : typeof row?.target_gym_ids === 'string' && row.target_gym_ids.trim().startsWith('[')
    ? (() => {
        try {
          const parsed = JSON.parse(row.target_gym_ids);
          return Array.isArray(parsed) ? parsed : [];
        } catch {
          return [];
        }
      })()
    : [];
  const target_gym_ids = rawTargets
    .map((g: any) => String(g || '').trim())
    .filter(Boolean);

  return {
    id: String(row?.id || ''),
    sponsor_name: String(row?.sponsor_name || '').trim(),
    title: String(row?.title || '').trim(),
    description: String(row?.description || '').trim(),
    image_url: String(row?.image_url || '').trim(),
    cta_label: String(row?.cta_label || '').trim(),
    cta_url: String(row?.cta_url || '').trim(),
    target_gym_ids,
    starts_at: row?.starts_at ? String(row.starts_at) : null,
    ends_at: row?.ends_at ? String(row.ends_at) : null,
    active: row?.active !== false,
    clicks_count: Number(row?.clicks_count || 0) || 0,
    created_at: row?.created_at || null,
    updated_at: row?.updated_at || null,
  };
}

export async function fetchGlobalSponsoredPostsFromCloud({
  gymId,
  activeOnly = false,
}: {
  gymId?: string | null;
  activeOnly?: boolean;
} = {}): Promise<{ ok: boolean; posts: Record<string, any>[]; message?: string }> {
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, posts: [], message: 'Supabase no configurado.' };
  }
  const cleanGym = gymId ? resolveCloudGymFilterId(gymId) : '';
  try {
    let query = client
      .from('global_sponsored_posts')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100);
    if (activeOnly) {
      query = query.eq('active', true);
    }
    const { data, error } = await query;
    if (error) {
      return { ok: false, posts: [], message: error.message || 'Error consultando patrocinados.' };
    }
    const nowMs = Date.now();
    const hydrated = (Array.isArray(data) ? data : [])
      .map(hydrateGlobalSponsoredPostRow)
      .filter((item) => {
        if (activeOnly && item.active === false) return false;
        if (activeOnly) {
          const startMs = parseSponsoredDateBoundaryMs(item.starts_at, false);
          if (startMs !== null && nowMs < startMs) return false;
          const endMs = parseSponsoredDateBoundaryMs(item.ends_at, true);
          if (endMs !== null && nowMs > endMs) return false;
        }
        if (cleanGym && Array.isArray(item.target_gym_ids) && item.target_gym_ids.length > 0) {
          const normalizedTargets = item.target_gym_ids.map((g) => resolveCloudGymFilterId(g));
          if (!normalizedTargets.includes(cleanGym)) return false;
        }
        return true;
      });
    return { ok: true, posts: hydrated };
  } catch (err: any) {
    return {
      ok: false,
      posts: [],
      message: err instanceof Error ? err.message : 'Error consultando anuncios patrocinados.',
    };
  }
}

export async function upsertGlobalSponsoredPostInCloud(
  payload: Record<string, any>
): Promise<{ ok: boolean; post?: Record<string, any>; message: string }> {
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, message: 'Supabase no configurado.' };
  }
  const cleanTargets = Array.isArray(payload?.target_gym_ids)
    ? payload.target_gym_ids.map((g: any) => resolveCloudGymFilterId(String(g || ''))).filter(Boolean)
    : [];
  const row = {
    id: ensureValidUuid(payload?.id),
    sponsor_name: String(payload?.sponsor_name || 'Patrocinador').trim(),
    title: String(payload?.title || '').trim(),
    description: String(payload?.description || '').trim(),
    image_url: String(payload?.image_url || '').trim() || null,
    cta_label: String(payload?.cta_label || '').trim() || null,
    cta_url: String(payload?.cta_url || '').trim() || null,
    target_gym_ids: cleanTargets.length > 0 ? cleanTargets : null,
    starts_at: payload?.starts_at ? String(payload.starts_at).trim() : null,
    ends_at: payload?.ends_at ? String(payload.ends_at).trim() : null,
    active: payload?.active !== false,
    updated_at: new Date().toISOString(),
  };

  try {
    const { data, error } = await client
      .from('global_sponsored_posts')
      .upsert(row, { onConflict: 'id' })
      .select('*')
      .single();
    if (error) {
      return { ok: false, message: error.message || 'No se pudo guardar el anuncio patrocinado.' };
    }
    return {
      ok: true,
      post: hydrateGlobalSponsoredPostRow(data || row),
      message: 'Anuncio patrocinado guardado ✓',
    };
  } catch (err: any) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Error guardando anuncio patrocinado.',
    };
  }
}

export async function deleteGlobalSponsoredPostInCloud(
  id: string
): Promise<{ ok: boolean; message: string }> {
  const client = getSupabaseClient();
  const cleanId = String(id || '').trim();
  if (!client || !cleanId) {
    return { ok: false, message: 'ID inválido para eliminar anuncio.' };
  }
  try {
    const { error } = await client.from('global_sponsored_posts').delete().eq('id', cleanId);
    if (error) {
      return { ok: false, message: error.message || 'No se pudo eliminar anuncio patrocinado.' };
    }
    return { ok: true, message: 'Anuncio patrocinado eliminado ✓' };
  } catch (err: any) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Error eliminando anuncio patrocinado.',
    };
  }
}

export async function incrementSponsoredPostClickInCloud(
  id: string
): Promise<{ ok: boolean; clicks_count?: number }> {
  const client = getSupabaseClient();
  const cleanId = String(id || '').trim();
  if (!client || !cleanId) return { ok: false };
  try {
    const { data: rpcData, error } = await client.rpc('rpc_increment_sponsored_click', {
      p_post_id: cleanId,
    });
    if (error) return { ok: false };
    return { ok: true, clicks_count: Number(rpcData) || undefined };
  } catch {
    return { ok: false };
  }
}

export async function fetchAllCommunityForModerationInCloud({
  gymId,
  limit = 60,
}: {
  gymId?: string | null;
  limit?: number;
} = {}): Promise<{
  ok: boolean;
  posts: Record<string, any>[];
  comments: Record<string, any>[];
  message?: string;
}> {
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, posts: [], comments: [], message: 'Supabase no configurado.' };
  }
  const safeLimit = Math.max(1, Math.min(200, Math.round(Number(limit) || 60)));
  const cleanGym = gymId && gymId !== 'all' ? resolveCloudGymFilterId(gymId) : '';
  try {
    let postsQuery = client
      .from('community_posts')
      .select(
        'id, gym_id, member_id, author_name, author_photo_url, is_anonymous, post_type, content, photo_url, status, created_at'
      )
      .order('created_at', { ascending: false })
      .limit(safeLimit);
    let commentsQuery = client
      .from('community_comments')
      .select(
        'id, post_id, gym_id, member_id, author_name, is_anonymous, parent_id, content, status, created_at'
      )
      .order('created_at', { ascending: false })
      .limit(safeLimit);

    if (cleanGym) {
      postsQuery = postsQuery.eq('gym_id', cleanGym);
      commentsQuery = commentsQuery.eq('gym_id', cleanGym);
    }

    const [postsRes, commentsRes] = await Promise.all([postsQuery, commentsQuery]);
    if (postsRes.error && commentsRes.error) {
      return {
        ok: false,
        posts: [],
        comments: [],
        message: postsRes.error.message || commentsRes.error.message,
      };
    }

    const rawPosts = Array.isArray(postsRes.data) ? postsRes.data : [];
    const rawComments = Array.isArray(commentsRes.data) ? commentsRes.data : [];

    const memberIds = Array.from(
      new Set(
        [...rawPosts, ...rawComments]
          .map((r: any) => String(r?.member_id || '').trim())
          .filter(Boolean)
      )
    );

    const memberNameById = new Map<string, string>();
    if (memberIds.length > 0) {
      const { data: membersRows } = await client
        .from('members')
        .select('id, name')
        .in('id', memberIds);
      (Array.isArray(membersRows) ? membersRows : []).forEach((m: any) => {
        if (m?.id) {
          memberNameById.set(String(m.id), String(m.name || '').trim());
        }
      });
    }

    const posts = rawPosts.map((p: any) => {
      const mid = String(p?.member_id || '').trim();
      const resolvedReal = (mid && memberNameById.get(mid)) || String(p?.author_name || '').trim() || 'Socio';
      return {
        ...p,
        is_anonymous: Boolean(p?.is_anonymous),
        real_author_name: resolvedReal,
      };
    });

    const comments = rawComments.map((c: any) => {
      const mid = String(c?.member_id || '').trim();
      const resolvedReal = (mid && memberNameById.get(mid)) || String(c?.author_name || '').trim() || 'Socio';
      return {
        ...c,
        is_anonymous: Boolean(c?.is_anonymous),
        real_author_name: resolvedReal,
      };
    });

    return { ok: true, posts, comments };
  } catch (err: any) {
    return {
      ok: false,
      posts: [],
      comments: [],
      message: err instanceof Error ? err.message : 'Error cargando moderación de comunidad.',
    };
  }
}

export async function deleteCommunityCommentInCloud(
  commentId: string
): Promise<{ ok: boolean; message?: string }> {
  const client = getSupabaseClient();
  const cleanId = String(commentId || '').trim();
  if (!client || !cleanId) {
    return { ok: false, message: 'ID de comentario inválido.' };
  }
  try {
    const { error } = await client.from('community_comments').delete().eq('id', cleanId);
    if (error) {
      return { ok: false, message: error.message || 'No se pudo eliminar el comentario.' };
    }
    return { ok: true, message: 'Comentario eliminado ✓' };
  } catch (err: any) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Error eliminando comentario.',
    };
  }
}

export async function deleteCommunityPostAsSuperAdminInCloud(
  postId: string
): Promise<{ ok: boolean; message?: string }> {
  const client = getSupabaseClient();
  const cleanId = String(postId || '').trim();
  if (!client || !cleanId) {
    return { ok: false, message: 'ID de publicación inválido.' };
  }
  try {
    const { error } = await client.from('community_posts').delete().eq('id', cleanId);
    if (error) {
      return { ok: false, message: error.message || 'No se pudo eliminar la publicación.' };
    }
    return { ok: true, message: 'Publicación eliminada ✓' };
  } catch (err: any) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Error eliminando publicación.',
    };
  }
}

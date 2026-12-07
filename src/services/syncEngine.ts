import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  OFFLINE_QUEUE_STORAGE_KEY,
  cleanupOfflineQueueOnBoot,
  clearSyncQueue,
  loadConnectivityMode,
  loadSyncQueue,
  removeSyncedOperations,
} from '../utils/syncQueue.js';
import {
  DEFAULT_GYM_ID,
  loadGymState,
  normalizePhone,
  resolveMemberPortalPin,
  saveGymState,
} from '../utils/storage.js';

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

export { OFFLINE_QUEUE_STORAGE_KEY, cleanupOfflineQueueOnBoot, clearSyncQueue };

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
    gym_id: member.gym_id || 'default',
    branch: member.branch || gymConfig?.nombreGym || 'J$O Centro',
    email: member.email || member.correo || '',
    emergency_contact: member.emergency_contact || member.contactoEmergencia || '',
    notes: member.notes || member.notasRecomendacion || '',
    expiry_date: member.expiry_date || member.fechaVencimiento || null,
    streak: Number(member.streak ?? member.rachaActual ?? member.asistenciasTotales ?? 0) || 0,
    last_checkin: member.last_checkin || member.ultimoCheckin || null,
    photo_url: member.photo_url || member.fotoUrl || '',
    fingerprint_template: member.fingerprint_template || member.huellaTemplate || '',
    routine: member.routine ?? member.rutinaSemanal ?? null,
    weight_history: Array.isArray(member.weight_history)
      ? member.weight_history
      : Array.isArray(member.weightHistory)
      ? member.weightHistory
      : [],
    recommendations: member.recommendations ?? member.recomendaciones ?? null,
    created_at: createdISO,
    updated_at: nowIso,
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
  const cleanPlan = row.plan || 'Mensualidad';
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

  return {
    id: String(row.id),
    gym_id: row.gym_id || 'default',
    branch: row.branch || '',
    name: cleanName,
    nombre: cleanName,
    phone: cleanPhone,
    telefono: cleanPhone,
    pin: cleanPin,
    pinPortal: cleanPin,
    plan: cleanPlan,
    tarifaHabitual: cleanPlan,
    montoHabitualMXN: 750,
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
    rachaActual: Number(row.streak) || 0,
    asistenciasTotales: Number(row.streak) || 0,
    last_checkin: row.last_checkin || '',
    ultimoCheckin: row.last_checkin || '',
    enPiso: false,
    photo_url: row.photo_url || '',
    fotoUrl: row.photo_url || '',
    fingerprint_template: fpTpl,
    huellaTemplate: fpTpl,
    huellaId: fpTpl ? String(row.id) : '',
    routine: row.routine ?? undefined,
    rutinaSemanal: row.routine ?? undefined,
    weight_history: weightHist,
    weightHistory: weightHist,
    recommendations: row.recommendations ?? null,
    recomendaciones: row.recommendations ?? null,
    created_at: row.created_at || '',
    updated_at: row.updated_at || '',
  };
}

/**
 * Verifica el conteo exacto de socios reales guardados en `public.members`.
 */
export async function verifyCloudMembersCount(): Promise<{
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
  try {
    const { count, error } = await client
      .from('members')
      .select('id', { count: 'exact', head: true });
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

  try {
    const { error } = await client.from('members').upsert(row, { onConflict: 'id' });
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

    const cntRes = await verifyCloudMembersCount();
    lastCloudSyncAt = nowIso;
    lastCloudSyncError = '';
    return {
      ok: true,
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
      const { error } = await client.from('members').upsert(chunk, { onConflict: 'id' });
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

    const cntRes = await verifyCloudMembersCount();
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

  const cleanPin = /^\d{4}$/.test(String(pin || '').trim()) ? String(pin).trim() : '1234';
  const nowIso = new Date().toISOString();
  const nextMember = {
    ...(member || {}),
    id: memberId,
    phone: cleanPhone,
    telefono: cleanPhone,
    pin: cleanPin,
    pinPortal: cleanPin,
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
    const updateRes = await client
      .from('members')
      .update({
        phone: cleanPhone,
        pin: cleanPin,
        updated_at: nowIso,
      })
      .eq('id', memberId)
      .select('id');

    if (updateRes.error) {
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

    if (!Array.isArray(updateRes.data) || updateRes.data.length === 0) {
      const fallbackUpsert = await upsertMemberToCloud(nextMember);
      return {
        ok: fallbackUpsert.ok,
        member: nextMember,
        errorCode: fallbackUpsert.errorCode,
        isNetworkError: fallbackUpsert.isNetworkError,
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
  pesoKg,
  estaturaCm,
  fecha,
  existingHistory = [],
}: {
  memberId: string;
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
  const dateISO = fecha || new Date().toISOString().slice(0, 10);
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
    const { error } = await client
      .from('members')
      .update({
        weight_history,
        updated_at: nowIso,
      })
      .eq('id', memberId);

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

/**
 * Marca la rutina diaria de hoy como completada en `public.members` (`routine` + `updated_at`).
 */
export async function completeMemberDailyRoutineInCloud({
  memberId,
  routine = null,
  dayKey,
  dateISO,
  completedExercises = {},
}: {
  memberId: string;
  routine?: Record<string, any> | null;
  dayKey: string;
  dateISO: string;
  completedExercises?: Record<string, any>;
}): Promise<{
  ok: boolean;
  routine?: Record<string, any>;
  errorCode?: string;
  isNetworkError?: boolean;
  message: string;
}> {
  const nowIso = new Date().toISOString();
  const baseRoutine = routine && typeof routine === 'object' ? routine : {};
  const nextRoutine = {
    ...baseRoutine,
    lastCompletedDate: dateISO,
    activeSessionDate: null,
    completedDays: {
      ...(baseRoutine.completedDays && typeof baseRoutine.completedDays === 'object'
        ? baseRoutine.completedDays
        : {}),
      [dateISO]: {
        dayKey,
        status: 'completed',
        completedAt: nowIso,
        exercises: completedExercises,
      },
    },
  };

  const client = getSupabaseClient();
  if (!client || !memberId) {
    return {
      ok: false,
      routine: nextRoutine,
      errorCode: 'NO_SUPABASE_CLIENT',
      message: 'Supabase no configurado.',
    };
  }

  try {
    const { error } = await client
      .from('members')
      .update({
        routine: nextRoutine,
        updated_at: nowIso,
      })
      .eq('id', memberId);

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
      routine: nextRoutine,
      errorCode: err?.code || 'NETWORK_ERROR',
      isNetworkError: isNetworkFailureError(err?.code, msg),
      message: msg,
    };
  }
}

/**
 * Registra asistencia por escaneo del QR del monitor en `public.checkins` evitando duplicados en el día.
 */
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
  const todayStr = dateISO || new Date().toISOString().slice(0, 10);
  const nowIso = new Date().toISOString();

  try {
    const existingRes = await client
      .from('checkins')
      .select('id, created_at')
      .eq('member_id', memberId)
      .gte('created_at', `${todayStr}T00:00:00.000Z`)
      .limit(1);

    if (!existingRes.error && Array.isArray(existingRes.data) && existingRes.data.length > 0) {
      return {
        ok: true,
        alreadyCheckedIn: true,
        checkin: existingRes.data[0],
        message: 'Ya registraste tu asistencia de hoy.',
      };
    }

    const row = {
      id: `CHK-QR-${memberId}-${todayStr}`,
      gym_id: gymId || 'default',
      member_id: memberId,
      member_name: memberName || 'Socio',
      method: 'QR Monitor Recepción',
      created_at: nowIso,
    };
    const { error } = await client.from('checkins').upsert(row, { onConflict: 'id' });
    if (error) {
      return {
        ok: false,
        errorCode: error.code || 'QR_CHECKIN_ERROR',
        isNetworkError: isNetworkFailureError(error.code, error.message),
        message: error.message,
      };
    }

    if (memberSnapshot?.id) {
      await client
        .from('members')
        .update({
          last_checkin: nowIso,
          streak: (Number(memberSnapshot.streak ?? memberSnapshot.asistenciasTotales) || 0) + 1,
          updated_at: nowIso,
        })
        .eq('id', memberId);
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
  membersList: Record<string, any>[] = []
): Promise<{ ok: boolean; updatedCount: number; errorCode?: string; message?: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, updatedCount: 0, errorCode: 'NO_SUPABASE_CLIENT' };
  const nowIso = new Date().toISOString();
  const todayStr = nowIso.slice(0, 10);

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
          .eq('id', m.id);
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
): Promise<{ ok: boolean; errorCode?: string; isNetworkError?: boolean; message: string }> {
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, errorCode: 'NO_SUPABASE_CLIENT', message: 'Supabase no configurado.' };
  }
  const nowIso = checkin?.created_at || checkin?.updated_at || new Date().toISOString();
  const row = {
    id: String(checkin?.id || `CHK-${Date.now()}`),
    gym_id: checkin?.gym_id || memberSnapshot?.gym_id || 'default',
    member_id: checkin?.memberId || checkin?.member_id || memberSnapshot?.id || null,
    member_name: checkin?.nombre || checkin?.member_name || memberSnapshot?.name || memberSnapshot?.nombre || 'Socio',
    method: checkin?.metodo || checkin?.method || 'Huella',
    created_at: nowIso,
  };

  try {
    const { error } = await client.from('checkins').upsert(row, { onConflict: 'id' });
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

    if (memberSnapshot?.id) {
      await upsertMemberToCloud(
        {
          ...memberSnapshot,
          last_checkin: nowIso,
          streak: (Number(memberSnapshot.streak ?? memberSnapshot.asistenciasTotales) || 0) + 1,
        },
        gymStateOrConfig
      );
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

/**
 * Registra o sincroniza un anuncio en `public.announcements`.
 */
export async function upsertAnnouncementToCloud(
  announcement: Record<string, any>
): Promise<{ ok: boolean; errorCode?: string; isNetworkError?: boolean; message: string }> {
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, errorCode: 'NO_SUPABASE_CLIENT', message: 'Supabase no configurado.' };
  }
  const nowIso = announcement?.created_at || new Date().toISOString();
  const row = {
    id: String(announcement?.id || `ANN-${Date.now()}`),
    gym_id: announcement?.gym_id || 'default',
    title: announcement?.title || announcement?.titulo || 'Aviso del gimnasio',
    description: announcement?.description || announcement?.mensaje || announcement?.body || '',
    active: announcement?.active !== false && announcement?.activo !== false,
    created_at: nowIso,
  };

  try {
    const { error } = await client.from('announcements').upsert(row, { onConflict: 'id' });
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
    return { ok: true, message: 'Aviso sincronizado en Supabase.' };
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

/**
 * Cuando un pago/renovación cambia datos del socio, actualiza directamente al socio en `public.members`.
 */
export async function upsertPaymentToCloud(
  payment: Record<string, any>,
  gymStateOrConfig: Record<string, any> = {},
  memberSnapshot?: Record<string, any> | null
): Promise<{ ok: boolean; errorCode?: string; isNetworkError?: boolean; message: string }> {
  if (memberSnapshot?.id) {
    return upsertMemberToCloud(memberSnapshot, gymStateOrConfig);
  }
  return {
    ok: true,
    message: payment?.feeType ? `Movimiento (${payment.feeType}) guardado.` : 'Movimiento registrado.',
  };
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
    if (memberObj?.id) {
      return upsertMemberToCloud(memberObj, gymState);
    }
    return { ok: true, message: 'Renovación local aplicada.' };
  }

  if (type === 'CREATE_ANNOUNCEMENT' || type === 'SYNC_ANNOUNCEMENT') {
    return upsertAnnouncementToCloud(payload);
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

export async function syncLocalOnlyMembersToCloud(
  gymState: Record<string, any> = {}
): Promise<{ ok: boolean; count: number; isNetworkError?: boolean; errorCode?: string; message?: string }> {
  const members = Array.isArray(gymState?.members) ? gymState.members.filter((m: any) => m?.id) : [];
  if (members.length === 0) {
    const cnt = await verifyCloudMembersCount();
    return { ok: cnt.ok, count: cnt.count, isNetworkError: cnt.isNetworkError, errorCode: cnt.errorCode, message: cnt.message };
  }
  const res = await bulkUpsertMembersToCloud(members, gymState);
  return {
    ok: res.ok,
    count: res.count,
    isNetworkError: res.isNetworkError,
    errorCode: res.errorCode,
    message: res.message,
  };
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
  let lastErrorCode: string | undefined;
  let lastErrorMsg = '';
  let netErr = false;

  for (const op of ordered) {
    const res = await pushOperationToSupabase(op.type, op.payload || {}, gymState);
    if (res.ok) {
      confirmedIds.push(op.operationId || op.uuid);
    } else {
      lastErrorCode = res.errorCode;
      lastErrorMsg = res.message;
      if (res.isNetworkError) {
        netErr = true;
      }
      break;
    }
  }

  if (confirmedIds.length > 0) {
    removeSyncedOperations(confirmedIds);
  }

  const remaining = loadSyncQueue().length;
  const cntRes = !lastErrorCode ? await verifyCloudMembersCount() : null;

  return {
    ok: !lastErrorCode,
    synced: confirmedIds.length,
    localMembersSynced: 0,
    remaining,
    count: cntRes?.ok ? cntRes.count : undefined,
    errorCode: lastErrorCode,
    isNetworkError: netErr,
    message: lastErrorCode
      ? `[${lastErrorCode}] ${lastErrorMsg}`
      : cntRes?.ok
      ? cntRes.message
      : `Sincronizado con la nube (${confirmedIds.length} operación(es)).`,
  };
}

/**
 * Descarga las tablas reales de Supabase (`public.members`, `public.checkins`, `public.announcements`).
 */
export async function pullGymDataFromCloud(): Promise<{
  ok: boolean;
  errorCode?: string;
  isNetworkError?: boolean;
  message?: string;
  count?: number;
  members?: Record<string, any>[];
  accessLogs?: Record<string, any>[];
  announcements?: Record<string, any>[];
} | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  try {
    const [membersRes, checkinsRes, announcementsRes] = await Promise.all([
      client.from('members').select('*').order('updated_at', { ascending: false }).limit(2000),
      client.from('checkins').select('*').order('created_at', { ascending: false }).limit(250),
      client.from('announcements').select('*').order('created_at', { ascending: false }).limit(50),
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

    const hydratedMembers = Array.isArray(membersRes.data)
      ? membersRes.data.map(hydrateMemberFromSupabaseRow)
      : [];

    const accessLogs =
      !checkinsRes.error && Array.isArray(checkinsRes.data)
        ? checkinsRes.data.map((c: any) => ({
            id: c.id,
            gym_id: c.gym_id || 'default',
            memberId: c.member_id || '',
            nombre: c.member_name || '',
            tipo: 'entrada',
            metodo: c.method || 'Huella',
            permitido: true,
            motivo: 'Acceso concedido',
            fecha: typeof c.created_at === 'string' ? c.created_at.slice(0, 10) : '',
            hora: typeof c.created_at === 'string' ? c.created_at.slice(11, 16) : '',
          }))
        : [];

    const announcements =
      !announcementsRes.error && Array.isArray(announcementsRes.data)
        ? announcementsRes.data
            .filter((a: any) => a?.active !== false)
            .map((a: any) => ({
              id: a.id,
              gym_id: a.gym_id || 'default',
              title: a.title || '',
              titulo: a.title || '',
              description: a.description || '',
              mensaje: a.description || '',
              active: a.active !== false,
              created_at: a.created_at || '',
            }))
        : [];

    lastCloudSyncAt = new Date().toISOString();
    lastCloudSyncError = '';

    return {
      ok: true,
      count: hydratedMembers.length,
      members: hydratedMembers,
      accessLogs,
      announcements,
      message: `✅ Sincronizado en la nube: ${hydratedMembers.length} socios`,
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

export async function pullGymSnapshotFromCloud() {
  return null;
}

export async function pullMasterRegistryFromCloud() {
  return null;
}

/**
 * Suscripción Realtime de Supabase únicamente sobre `members`, `checkins` y `announcements`.
 */
export function subscribeRealtimeGym(
  gymId: string,
  onRemoteUpdate: (evt: Record<string, any>) => void
): () => void {
  const client = getSupabaseClient();
  if (!client) return () => {};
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
      .channel(`jso-cloud-${gymId || 'default'}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'members' },
        (payload: any) => notifyTableChange('members', payload)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'checkins' },
        (payload: any) => notifyTableChange('checkins', payload)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'announcements' },
        (payload: any) => notifyTableChange('announcements', payload)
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

export function loadScopedLocalGymData(gymId: string) {
  const base = loadGymState(gymId);
  return {
    gymConfig: base.gymConfig,
    members: (base.members || []).filter((m) => (m.gym_id || gymId) === gymId),
    users: (base.users || []).filter((u) => (u.gym_id || gymId) === gymId),
    products: (base.products || []).filter((p) => (p.gym_id || gymId) === gymId),
    transactions: (base.transactions || []).filter((t) => (t.gym_id || gymId) === gymId),
    expenses: (base.expenses || []).filter((e) => (e.gym_id || gymId) === gymId),
    shiftHistory: (base.shiftHistory || []).filter((s) => (s.gym_id || gymId) === gymId),
    machines: (base.machines || []).filter((mac) => (mac.gym_id || gymId) === gymId),
    accessLogs: (base.accessLogs || []).filter((a) => (a.gym_id || gymId) === gymId),
  };
}

/**
 * Autentica a un socio en /mi-gym consultando directo `public.members` por teléfono normalizado
 * (últimos 10 dígitos) y PIN de 4 dígitos, sin bloquear por `gym_id` (`'default'`, `null`, etc.).
 */
export async function authenticateMemberPortalInSupabase({
  phone = '',
  pin = '',
}: {
  gymId?: string;
  phone: string;
  pin: string;
}): Promise<{
  ok: boolean;
  unreachable?: boolean;
  cloudError?: boolean;
  errorCode?: string;
  wrongPin?: boolean;
  notFound?: boolean;
  message?: string;
  member?: Record<string, any>;
  gym?: Record<string, any> | null;
  gymMembers?: Record<string, any>[];
  accessLogs?: Record<string, any>[];
  machines?: Record<string, any>[];
}> {
  const cleanPhone = normalizePhone(phone);
  const cleanPin = String(pin || '').trim();
  const client = getSupabaseClient();

  if (!client || !cleanPhone || !/^\d{4}$/.test(cleanPin)) {
    return {
      ok: false,
      unreachable: !client,
      errorCode: !client ? 'NO_SUPABASE_CLIENT' : 'INVALID_INPUT',
      message: !client ? 'Cliente Supabase no configurado.' : 'Teléfono o PIN inválido.',
    };
  }

  try {
    const membersRes = await client.from('members').select('*').limit(2000);
    if (membersRes.error) {
      return {
        ok: false,
        cloudError: true,
        errorCode: membersRes.error.code || 'SUPABASE_QUERY_ERROR',
        message: membersRes.error.message,
      };
    }

    const pool: Record<string, any>[] = Array.isArray(membersRes.data)
      ? membersRes.data.map(hydrateMemberFromSupabaseRow)
      : [];

    const phoneMatch = pool.find((m) => normalizePhone(m.phone || m.telefono) === cleanPhone) || null;
    if (!phoneMatch) {
      return {
        ok: false,
        notFound: true,
        message: `Número ${cleanPhone} no encontrado en Supabase.`,
      };
    }

    const expectedPin = String(phoneMatch.pin || phoneMatch.pinPortal || '1234').trim();
    if (expectedPin !== cleanPin) {
      return {
        ok: false,
        wrongPin: true,
        message: 'PIN incorrecto para este número de teléfono.',
      };
    }

    const [checkinsRes, announcementsRes] = await Promise.all([
      client.from('checkins').select('*').order('created_at', { ascending: false }).limit(250),
      client.from('announcements').select('*').order('created_at', { ascending: false }).limit(50),
    ]);

    const logsList =
      !checkinsRes.error && Array.isArray(checkinsRes.data)
        ? checkinsRes.data.map((c: any) => ({
            id: c.id,
            gym_id: c.gym_id || 'default',
            memberId: c.member_id || '',
            nombre: c.member_name || '',
            tipo: 'entrada',
            metodo: c.method || 'Huella',
            permitido: true,
            motivo: 'Acceso concedido',
            fecha: typeof c.created_at === 'string' ? c.created_at.slice(0, 10) : '',
            hora: typeof c.created_at === 'string' ? c.created_at.slice(11, 16) : '',
          }))
        : [];

    const avisos =
      !announcementsRes.error && Array.isArray(announcementsRes.data)
        ? announcementsRes.data
            .filter((a: any) => a?.active !== false)
            .map((a: any) => ({
              id: a.id,
              titulo: a.title || '',
              mensaje: a.description || '',
              created_at: a.created_at || '',
            }))
        : [];

    lastCloudSyncAt = new Date().toISOString();
    lastCloudSyncError = '';

    return {
      ok: true,
      member: phoneMatch,
      gym: {
        gym_id: phoneMatch.gym_id || DEFAULT_GYM_ID,
        nombreGym: phoneMatch.branch || 'J$O Centro',
        capacidadMaxima: 120,
        enPisoCount: pool.filter((m) => Boolean(m.enPiso)).length,
        avisosComunidad: avisos,
      },
      gymMembers: pool,
      accessLogs: logsList,
      machines: [],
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

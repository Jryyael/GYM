import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from './apiClient.js';
import { enqueueSyncOperation, loadConnectivityMode, loadSyncQueue } from '../utils/syncQueue.js';
import { DEFAULT_GYM_ID, loadGymState, saveGymState } from '../utils/storage.js';

let cachedSupabaseClient: SupabaseClient | null = null;
let lastCloudSyncAt = '';
let lastCloudSyncError = '';

export function isSupabaseConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (!cachedSupabaseClient) {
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
  }
  return cachedSupabaseClient;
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
 * Sincroniza un snapshot completo indexado por gym_id con Supabase
 * o encola localmente si no hay internet o credenciales activas.
 */
export async function syncGymStateToCloud(
  gymState: Record<string, any>,
  options: { force?: boolean } = {}
): Promise<{ ok: boolean; syncedToCloud: boolean; queued: boolean; message: string }> {
  if (!gymState || typeof gymState !== 'object') {
    return { ok: false, syncedToCloud: false, queued: false, message: 'Estado vacío' };
  }

  const gymId = gymState.gymConfig?.gym_id || DEFAULT_GYM_ID;
  // Garantiza persistencia síncrona local primero (jso_${gym_id}_*)
  saveGymState(gymState);

  const client = getSupabaseClient();
  const mode = loadConnectivityMode();
  const online = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;

  if (!client || (!options.force && (mode === 'offline' || !online))) {
    enqueueSyncOperation({
      gym_id: gymId,
      type: 'SYNC_GYM_SNAPSHOT',
      payload: {
        gym_id: gymId,
        nombreGym: gymState.gymConfig?.nombreGym || 'J$O',
        membersCount: Array.isArray(gymState.members) ? gymState.members.length : 0,
        updatedAt: new Date().toISOString(),
      },
      updated_at: new Date().toISOString(),
    });
    return {
      ok: true,
      syncedToCloud: false,
      queued: true,
      message: client
        ? 'Guardado local en J$O · En cola para sincronizar con Supabase.'
        : 'Guardado local en J$O (Supabase pendiente de credenciales .env).',
    };
  }

  try {
    const nowIso = new Date().toISOString();
    const gymsList = Array.isArray(gymState.gyms) ? gymState.gyms : [];
    const currentGymRow =
      gymsList.find((g: any) => g.gym_id === gymId) || {
        gym_id: gymId,
        nombreGym: gymState.gymConfig?.nombreGym || 'J$O',
        whatsappNumero: gymState.gymConfig?.whatsappNumero || '',
        activo: true,
        suspended: false,
      };

    await client.from('gyms').upsert(
      {
        gym_id: currentGymRow.gym_id,
        nombre_gym: currentGymRow.nombreGym || gymState.gymConfig?.nombreGym || 'J$O',
        ciudad: currentGymRow.ciudad || '',
        dueno_nombre: currentGymRow.duenoNombre || '',
        telefono: currentGymRow.telefono || currentGymRow.whatsappNumero || '',
        email: currentGymRow.email || '',
        plan: currentGymRow.plan || 'Pro Mensual',
        vigencia_iso: currentGymRow.vigenciaISO || null,
        activo: currentGymRow.activo !== false,
        suspended: Boolean(currentGymRow.suspended),
        updated_at: nowIso,
      },
      { onConflict: 'gym_id' }
    );

    await client.from('gym_settings').upsert(
      {
        gym_id: gymId,
        nombre_gym: gymState.gymConfig?.nombreGym || 'J$O',
        logo_url: gymState.gymConfig?.logoUrl || '',
        whatsapp_numero: gymState.gymConfig?.whatsappNumero || '',
        capacidad_maxima: Number(gymState.gymConfig?.capacidadMaxima) || 120,
        colores_por_zona: gymState.gymConfig?.coloresPorZona || {},
        monitor2_config: gymState.gymConfig?.monitor2Config || {},
        precios_planes: gymState.gymConfig?.preciosPlanes || {},
        horario_operacion: gymState.gymConfig?.horarioOperacion || {},
        dias_apertura: gymState.gymConfig?.diasApertura || {},
        payload: gymState.gymConfig || {},
        updated_at: nowIso,
      },
      { onConflict: 'gym_id' }
    );

    const gymMembers = (gymState.members || []).filter(
      (m: any) => (m.gym_id || DEFAULT_GYM_ID) === gymId
    );
    if (gymMembers.length > 0) {
      await client.from('members').upsert(
        gymMembers.map((m: any) => ({
          id: m.id,
          gym_id: gymId,
          nombre: m.nombre,
          telefono: m.telefono || '',
          pin_portal: m.pinPortal || '1234',
          huella_id: m.huellaId || '',
          tarifa_habitual: m.tarifaHabitual || 'Mensualidad',
          monto_habitual_mxn: Number(m.montoHabitualMXN) || 750,
          fecha_inicio_gym: m.fechaInicioGym || null,
          fecha_vencimiento: m.fechaVencimiento || null,
          en_piso: Boolean(m.enPiso),
          objetivo: m.objetivo || '',
          estatura_cm: m.estaturaCm || null,
          payload: m,
          updated_at: nowIso,
        })),
        { onConflict: 'gym_id,id' }
      );
    }

    await client.from('gym_snapshots').upsert(
      {
        gym_id: gymId,
        snapshot: {
          ...gymState,
          gym_id: gymId,
          syncedAt: nowIso,
        },
        updated_at: nowIso,
      },
      { onConflict: 'gym_id' }
    );

    lastCloudSyncAt = nowIso;
    lastCloudSyncError = '';
    return {
      ok: true,
      syncedToCloud: true,
      queued: false,
      message: `Sincronizado con la nube (${gymId})`,
    };
  } catch (err) {
    lastCloudSyncError = err instanceof Error ? err.message : 'Error de sincronización';
    enqueueSyncOperation({
      gym_id: gymId,
      type: 'SYNC_GYM_SNAPSHOT',
      payload: { gym_id: gymId, updatedAt: new Date().toISOString() },
      updated_at: new Date().toISOString(),
    });
    return {
      ok: false,
      syncedToCloud: false,
      queued: true,
      message: `Respaldado localmente (${lastCloudSyncError})`,
    };
  }
}

/**
 * Lee el snapshot más reciente desde Supabase para un gimnasio específico (`gym_id`).
 */
export async function pullGymSnapshotFromCloud(gymId: string) {
  const client = getSupabaseClient();
  if (!client || !gymId) return null;
  try {
    const { data, error } = await client
      .from('gym_snapshots')
      .select('snapshot, updated_at')
      .eq('gym_id', gymId)
      .maybeSingle();
    if (error || !data?.snapshot) return null;
    lastCloudSyncAt = data.updated_at || new Date().toISOString();
    return data.snapshot;
  } catch {
    return null;
  }
}

/**
 * Descarga métricas y lista global de gimnasios y solicitudes para /jri-command.
 */
export async function pullMasterRegistryFromCloud() {
  const client = getSupabaseClient();
  if (!client) return null;
  try {
    const [gymsRes, reqsRes, snapsRes] = await Promise.all([
      client.from('gyms').select('*'),
      client.from('gym_requests').select('*'),
      client.from('gym_snapshots').select('gym_id, snapshot, updated_at'),
    ]);
    return {
      gyms: Array.isArray(gymsRes.data) ? gymsRes.data : [],
      requests: Array.isArray(reqsRes.data) ? reqsRes.data : [],
      snapshots: Array.isArray(snapsRes.data) ? snapsRes.data : [],
    };
  } catch {
    return null;
  }
}

/**
 * Suscripción en tiempo real a cambios de un gimnasio vía Supabase Realtime.
 */
export function subscribeRealtimeGym(
  gymId: string,
  onRemoteSnapshot: (snapshot: Record<string, any>) => void
): () => void {
  const client = getSupabaseClient();
  if (!client || !gymId) return () => {};
  try {
    const channel = client
      .channel(`jso-gym-${gymId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'gym_snapshots',
          filter: `gym_id=eq.${gymId}`,
        },
        (payload: any) => {
          const snap = payload?.new?.snapshot;
          if (snap && typeof snap === 'object') {
            lastCloudSyncAt = new Date().toISOString();
            onRemoteSnapshot(snap);
          }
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

/**
 * Resuelve el estado local de un gimnasio concreto (`gym_id`) sin perder datos existentes.
 */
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

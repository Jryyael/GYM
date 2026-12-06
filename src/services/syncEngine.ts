import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  OFFLINE_QUEUE_STORAGE_KEY,
  enqueueSyncOperation,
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
    // Fall back safely so createClient never throws "Invalid supabaseUrl"
  }
  return DEFAULT_SUPABASE_URL;
}

function resolveSafeSupabaseKey(rawKey: unknown): string {
  const cleaned = String(rawKey || '')
    .trim()
    .replace(/^["']|["']$/g, '');
  if (!cleaned || cleaned.includes('PEGA_AQUI')) {
    return DEFAULT_SUPABASE_ANON_KEY.trim();
  }
  return cleaned;
}

export const SUPABASE_URL = resolveSafeSupabaseUrl(envMeta.VITE_SUPABASE_URL);
export const SUPABASE_ANON_KEY = resolveSafeSupabaseKey(envMeta.VITE_SUPABASE_ANON_KEY);

let cachedSupabaseClient: SupabaseClient | null = null;
let lastCloudSyncAt = '';
let lastCloudSyncError = '';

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
): Promise<{
  ok: boolean;
  syncedToCloud: boolean;
  queued: boolean;
  errorCode?: string;
  message: string;
}> {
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
    const gymsToUpsert =
      gymsList.length > 0
        ? gymsList
        : [
            {
              gym_id: gymId,
              nombreGym: gymState.gymConfig?.nombreGym || 'J$O',
              whatsappNumero: gymState.gymConfig?.whatsappNumero || '',
              activo: true,
              suspended: false,
            },
          ];

    const gymsRes = await client.from('gyms').upsert(
      gymsToUpsert.map((g: any) => ({
        gym_id: g.gym_id || gymId,
        nombre_gym: g.nombreGym || 'J$O',
        ciudad: g.ciudad || '',
        dueno_nombre: g.duenoNombre || '',
        telefono: normalizePhone(g.telefono || g.whatsappNumero || ''),
        email: g.email || '',
        plan: g.plan || 'Pro Mensual',
        vigencia_iso: g.vigenciaISO || null,
        activo: g.activo !== false,
        suspended: Boolean(g.suspended),
        updated_at: nowIso,
      })),
      { onConflict: 'gym_id' }
    );
    if (gymsRes.error) {
      throw Object.assign(new Error(gymsRes.error.message), { code: gymsRes.error.code });
    }

    const requestsList = Array.isArray(gymState.gymRequests) ? gymState.gymRequests : [];
    if (requestsList.length > 0) {
      await client.from('gym_requests').upsert(
        requestsList.map((r: any) => ({
          id: r.id,
          nombre_gym: r.nombreGym,
          ciudad: r.ciudad || '',
          dueno_nombre: r.duenoNombre || '',
          telefono: normalizePhone(r.telefono || ''),
          email: r.email || '',
          plan: r.plan || 'Pro Mensual',
          estado: r.estado || 'pendiente',
          gym_id_asignado: r.gymIdAsignado || null,
          updated_at: nowIso,
        })),
        { onConflict: 'id' }
      );
    }

    const settingsRes = await client.from('gym_settings').upsert(
      {
        gym_id: gymId,
        nombre_gym: gymState.gymConfig?.nombreGym || 'J$O',
        logo_url: gymState.gymConfig?.logoUrl || '',
        whatsapp_numero: normalizePhone(gymState.gymConfig?.whatsappNumero || ''),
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
    if (settingsRes.error) {
      throw Object.assign(new Error(settingsRes.error.message), { code: settingsRes.error.code });
    }

    const byActiveGym = (arr: any[]) =>
      Array.isArray(arr)
        ? arr.filter((item: any) => (item?.gym_id || DEFAULT_GYM_ID) === gymId)
        : [];

    const gymMembers = byActiveGym(gymState.members || []);
    if (gymMembers.length > 0) {
      const membersRes = await client.from('members').upsert(
        gymMembers.map((m: any) => {
          const cleanTel = normalizePhone(m.telefono || '');
          const cleanPin = resolveMemberPortalPin({ ...m, telefono: cleanTel });
          return {
            id: m.id,
            gym_id: gymId,
            nombre: m.nombre,
            telefono: cleanTel,
            pin_portal: cleanPin,
            huella_id: m.huellaId || '',
            tarifa_habitual: m.tarifaHabitual || 'Mensualidad',
            monto_habitual_mxn: Number(m.montoHabitualMXN) || 750,
            fecha_inicio_gym: m.fechaInicioGym || null,
            fecha_vencimiento: m.fechaVencimiento || null,
            en_piso: Boolean(m.enPiso),
            objetivo: m.objetivo || '',
            estatura_cm: m.estaturaCm || null,
            payload: { ...m, telefono: cleanTel, pinPortal: cleanPin },
            updated_at: nowIso,
          };
        }),
        { onConflict: 'gym_id,id' }
      );
      if (membersRes.error) {
        throw Object.assign(new Error(membersRes.error.message), { code: membersRes.error.code });
      }
    }

    const gymStaff = byActiveGym(gymState.users || []);
    if (gymStaff.length > 0) {
      await client.from('staff').upsert(
        gymStaff.map((u: any) => ({
          id: u.id,
          gym_id: gymId,
          nombre: u.nombre,
          rol: u.rol || 'Recepcionista',
          telefono: u.telefono || '',
          email: u.email || '',
          pin: u.pin || '2020',
          activo: u.activo !== false,
          permisos: u.permisos || {},
          updated_at: nowIso,
        })),
        { onConflict: 'gym_id,id' }
      );
    }

    const gymInventory = byActiveGym(gymState.products || []);
    if (gymInventory.length > 0) {
      await client.from('inventory').upsert(
        gymInventory.map((p: any) => ({
          id: p.id,
          gym_id: gymId,
          nombre: p.nombre,
          categoria: p.categoria || 'General',
          barcode: p.barcode || '',
          precio_mxn: Number(p.precioMXN) || 0,
          costo_mxn: Number(p.costoMXN) || 0,
          stock: Number(p.stock) || 0,
          stock_minimo: Number(p.stockMinimo) || 5,
          unidad: p.unidad || 'pieza',
          imagen_url: p.imagenUrl || '',
          updated_at: nowIso,
        })),
        { onConflict: 'gym_id,id' }
      );
    }

    const gymTransactions = byActiveGym(gymState.transactions || []);
    const gymExpenses = byActiveGym(gymState.expenses || []);
    const movementRows = [
      ...gymTransactions.map((t: any) => ({
        id: t.id,
        gym_id: gymId,
        tipo: 'ingreso',
        origen: t.origen || 'Mostrador',
        concepto: t.concepto || 'Cobro',
        metodo: t.metodo || 'Efectivo',
        monto_mxn: Number(t.montoMXN) || 0,
        turno: t.turno || 'Matutino',
        operador: t.trabajadorNombre || '',
        fecha: t.fecha || nowIso.slice(0, 10),
        hora: t.hora || '',
        anulada: Boolean(t.anulada),
        payload: t,
      })),
      ...gymExpenses.map((e: any) => ({
        id: e.id,
        gym_id: gymId,
        tipo: 'gasto',
        origen: e.tipo === 'compra' ? 'Compra / Surtido' : 'Gasto',
        concepto: e.concepto || 'Egreso',
        metodo: e.metodo || 'Efectivo',
        monto_mxn: Number(e.montoMXN) || 0,
        turno: e.turno || 'Matutino',
        operador: e.trabajadorNombre || '',
        fecha: e.fecha || nowIso.slice(0, 10),
        hora: e.hora || '',
        anulada: false,
        payload: e,
      })),
    ];
    if (movementRows.length > 0) {
      await client.from('movements').upsert(movementRows, { onConflict: 'gym_id,id' });
    }

    const gymShifts = byActiveGym(gymState.shiftHistory || []);
    if (gymShifts.length > 0) {
      await client.from('shifts').upsert(
        gymShifts.map((s: any) => ({
          id: s.id,
          gym_id: gymId,
          turno: s.turno || 'Matutino',
          fecha_iso: s.fechaISO || null,
          hora_cierre: s.horaCierre || '',
          trabajador_nombre: s.trabajadorNombre || '',
          fondo_inicial_mxn: Number(s.fondoInicialMXN) || 0,
          efectivo_ingresos_mxn: Number(s.efectivoIngresosMXN) || 0,
          efectivo_egresos_mxn: Number(s.efectivoEgresosMXN) || 0,
          efectivo_esperado_mxn: Number(s.efectivoEsperadoMXN) || 0,
          efectivo_contado_mxn: s.efectivoContadoMXN ?? null,
          diferencia_efectivo_mxn: s.diferenciaEfectivoMXN ?? null,
          fondo_siguiente_turno_mxn: Number(s.fondoSiguienteTurnoMXN) || 0,
          efectivo_retirar_mxn: Number(s.efectivoRetirarMXN) || 0,
          neto_mxn: Number(s.netoMXN) || 0,
          payload: s,
        })),
        { onConflict: 'gym_id,id' }
      );
    }

    const gymMachines = byActiveGym(gymState.machines || []);
    if (gymMachines.length > 0) {
      await client.from('machines').upsert(
        gymMachines.map((mac: any) => ({
          id: mac.id,
          gym_id: gymId,
          nombre: mac.nombre,
          zona: mac.zona || '',
          grupo_muscular: mac.grupoMuscular || '',
          estado: mac.estado || 'activa',
          unidades_totales: Number(mac.unidadesTotales) || 1,
          unidades_disponibles: Number(mac.unidadesDisponibles) || 1,
          ocupacion_actual: Number(mac.ocupacionActual) || 0,
          payload: mac,
          updated_at: nowIso,
        })),
        { onConflict: 'gym_id,id' }
      );
    }

    const gymAccessLogs = byActiveGym(gymState.accessLogs || []).slice(0, 100);
    if (gymAccessLogs.length > 0) {
      await client.from('access_logs').upsert(
        gymAccessLogs.map((a: any) => ({
          id: a.id,
          gym_id: gymId,
          member_id: a.memberId || a.socioId || null,
          member_nombre: a.nombre || a.memberNombre || '',
          tipo: a.tipo || a.tipoEvento || 'entrada',
          metodo: a.metodo || 'Huella',
          permitido: a.permitido !== false,
          motivo: a.motivo || '',
          fecha: a.fecha || null,
          hora: a.hora || '',
        })),
        { onConflict: 'gym_id,id' }
      );
    }

    const snapRes = await client.from('gym_snapshots').upsert(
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
    if (snapRes.error) {
      throw Object.assign(new Error(snapRes.error.message), { code: snapRes.error.code });
    }

    lastCloudSyncAt = nowIso;
    lastCloudSyncError = '';
    return {
      ok: true,
      syncedToCloud: true,
      queued: false,
      message: `Sincronizado con la nube (${gymId})`,
    };
  } catch (err: any) {
    const errCode = err?.code || 'SUPABASE_SYNC_ERROR';
    const rawMsg = err instanceof Error ? err.message : 'Error de sincronización';
    lastCloudSyncError = `[${errCode}] ${rawMsg}`;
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
      errorCode: errCode,
      message:
        errCode === 'PGRST205'
          ? `[PGRST205] Falta ejecutar supabase_schema.sql en Supabase (${rawMsg}).`
          : `[${errCode}] ${rawMsg}`,
    };
  }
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
    hay.includes('fetch')
  );
}

export { OFFLINE_QUEUE_STORAGE_KEY };

async function ensureCloudGymRow(
  client: NonNullable<ReturnType<typeof getSupabaseClient>>,
  gymId: string,
  gymConfig: Record<string, any>,
  nowIso: string
) {
  return client.from('gyms').upsert(
    {
      gym_id: gymId,
      nombre_gym: gymConfig?.nombreGym || 'BLACK HORSE GYM',
      telefono: normalizePhone(gymConfig?.whatsappNumero || ''),
      activo: true,
      suspended: false,
      updated_at: nowIso,
    },
    { onConflict: 'gym_id' }
  );
}

function buildMemberCloudRow(member: Record<string, any>, gymId: string, nowIso: string) {
  const digits = String(member.telefono ?? member.phone ?? '').replace(/\D/g, '');
  const cleanPhone = digits.length >= 10 ? normalizePhone(digits) : '';
  const cleanPin = resolveMemberPortalPin({
    ...member,
    pinPortal: member.pinPortal || member.pin || '1234',
    telefono: cleanPhone,
  });
  return {
    id: member.id,
    gym_id: gymId,
    nombre: member.nombre || member.name || 'Socio',
    telefono: cleanPhone,
    pin_portal: cleanPin,
    huella_id: member.huellaId || '',
    tarifa_habitual: member.tarifaHabitual || 'Mensualidad',
    monto_habitual_mxn: Number(member.montoHabitualMXN) || 750,
    fecha_inicio_gym: member.fechaInicioGym || null,
    fecha_vencimiento: member.fechaVencimiento || null,
    en_piso: Boolean(member.enPiso),
    objetivo: member.objetivo || '',
    estatura_cm: member.estaturaCm || null,
    payload: {
      ...member,
      gym_id: gymId,
      name: member.name || member.nombre || 'Socio',
      nombre: member.nombre || member.name || 'Socio',
      phone: cleanPhone,
      telefono: cleanPhone,
      pin: cleanPin,
      pinPortal: cleanPin,
    },
    updated_at: nowIso,
  };
}

/**
 * Escritura/upsert directa e inmediata de un socio en Supabase (`public.members`)
 * asegurando teléfono normalizado a 10 dígitos y PIN limpio.
 */
export async function upsertMemberToCloud(
  member: Record<string, any>,
  gymStateOrConfig: Record<string, any> = {}
): Promise<{ ok: boolean; errorCode?: string; isNetworkError?: boolean; message: string }> {
  if (!member?.id) {
    return { ok: false, errorCode: 'INVALID_MEMBER', message: 'Socio sin ID.' };
  }
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, errorCode: 'NO_SUPABASE_CLIENT', message: 'Supabase no configurado.' };
  }

  const gymConfig = gymStateOrConfig?.gymConfig || gymStateOrConfig || {};
  const gymId = member.gym_id || gymConfig?.gym_id || DEFAULT_GYM_ID;
  const nowIso = new Date().toISOString();

  try {
    const gymUpsert = await ensureCloudGymRow(client, gymId, gymConfig, nowIso);
    if (gymUpsert.error) {
      return {
        ok: false,
        errorCode: gymUpsert.error.code || 'GYM_UPSERT_ERROR',
        isNetworkError: isNetworkFailureError(gymUpsert.error.code, gymUpsert.error.message),
        message: gymUpsert.error.message,
      };
    }

    const row = buildMemberCloudRow(member, gymId, nowIso);
    const { error } = await client
      .from('members')
      .upsert(row, { onConflict: 'gym_id,id' });

    if (error) {
      lastCloudSyncError = `[${error.code || 'MEMBER_UPSERT'}] ${error.message}`;
      return {
        ok: false,
        errorCode: error.code || 'MEMBER_UPSERT_ERROR',
        isNetworkError: isNetworkFailureError(error.code, error.message),
        message:
          error.code === 'PGRST205'
            ? `[PGRST205] Tabla 'public.members' no existe en Supabase. Ejecuta supabase_schema.sql.`
            : error.message,
      };
    }

    lastCloudSyncAt = nowIso;
    lastCloudSyncError = '';
    return {
      ok: true,
      message: `Socio ${row.nombre} guardado en la nube (${gymId}).`,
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
 * Sincroniza en lote un arreglo de socios locales hacia `public.members` en Supabase
 * aplicando normalización de teléfono (10 dígitos) y PIN de 4 dígitos.
 */
export async function bulkUpsertMembersToCloud(
  members: Record<string, any>[] = [],
  gymStateOrConfig: Record<string, any> = {},
  options: { preferredConflict?: 'id' | 'gym_id,id' } = {}
): Promise<{ ok: boolean; count: number; errorCode?: string; isNetworkError?: boolean; message: string }> {
  const client = getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      count: 0,
      errorCode: 'NO_SUPABASE_CLIENT',
      message: 'Cliente Supabase no configurado.',
    };
  }

  const gymConfig = gymStateOrConfig?.gymConfig || gymStateOrConfig || {};
  const defaultGymId = gymConfig?.gym_id || DEFAULT_GYM_ID;
  const validMembers = (Array.isArray(members) ? members : []).filter((m) => m && m.id);
  if (validMembers.length === 0) {
    return {
      ok: true,
      count: 0,
      message: 'No hay socios locales pendientes por sincronizar.',
    };
  }

  const nowIso = new Date().toISOString();
  const dedupedRowsMap = new Map<string, Record<string, any>>();
  const gymIds = new Set<string>();

  for (const m of validMembers) {
    const gid = m.gym_id || defaultGymId;
    gymIds.add(gid);
    const conflictKey = options?.preferredConflict === 'id' ? String(m.id) : `${gid}::${m.id}`;
    dedupedRowsMap.set(conflictKey, buildMemberCloudRow(m, gid, nowIso));
  }

  const rows = Array.from(dedupedRowsMap.values());
  let conflictTarget = options?.preferredConflict === 'id' ? 'id' : 'gym_id,id';

  try {
    for (const gid of gymIds) {
      const gymUpsert = await ensureCloudGymRow(client, gid, gymConfig, nowIso);
      if (gymUpsert.error) {
        const code = gymUpsert.error.code || 'GYM_UPSERT_ERROR';
        lastCloudSyncError = `[${code}] ${gymUpsert.error.message}`;
        return {
          ok: false,
          count: 0,
          errorCode: code,
          isNetworkError: isNetworkFailureError(code, gymUpsert.error.message),
          message:
            code === 'PGRST205'
              ? `[PGRST205] Tabla 'public.gyms' no existe en Supabase. Ejecuta supabase_schema.sql.`
              : gymUpsert.error.message,
        };
      }
    }

    const CHUNK_SIZE = 200;
    for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
      const chunk = rows.slice(i, i + CHUNK_SIZE);
      let { error } = await client
        .from('members')
        .upsert(chunk, { onConflict: conflictTarget });
      if (error && error.code === '42P10' && conflictTarget === 'id') {
        conflictTarget = 'gym_id,id';
        const retry = await client
          .from('members')
          .upsert(chunk, { onConflict: conflictTarget });
        error = retry.error;
      }
      if (error) {
        const code = error.code || 'BULK_UPSERT_ERROR';
        lastCloudSyncError = `[${code}] ${error.message}`;
        return {
          ok: false,
          count: 0,
          errorCode: code,
          isNetworkError: isNetworkFailureError(code, error.message),
          message:
            code === 'PGRST205'
              ? `[PGRST205] Tabla 'public.members' no existe en Supabase. Ejecuta supabase_schema.sql.`
              : error.message,
        };
      }
    }

    lastCloudSyncAt = nowIso;
    lastCloudSyncError = '';
    return {
      ok: true,
      count: rows.length,
      message: `${rows.length} socios sincronizados con Supabase (${Array.from(gymIds).join(', ')}).`,
    };
  } catch (err: any) {
    const code = err?.code || 'NETWORK_ERROR';
    const msg = err instanceof Error ? err.message : 'Error de red al sincronizar socios.';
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
 * Actualiza inmediatamente el WhatsApp (10 dígitos) y PIN del portal en `public.members`
 * para que un socio sin teléfono pueda iniciar sesión al instante en /mi-gym.
 */
export async function updateMemberPhoneInCloud({
  memberId,
  gymId = DEFAULT_GYM_ID,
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
  const resolvedGymId = member?.gym_id || gymId || DEFAULT_GYM_ID;
  const nowIso = new Date().toISOString();
  const nextMember = {
    ...(member || {}),
    id: memberId,
    gym_id: resolvedGymId,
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
        telefono: cleanPhone,
        pin_portal: cleanPin,
        payload: nextMember,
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
      const fallbackUpsert = await upsertMemberToCloud(nextMember, {
        gymConfig: { gym_id: resolvedGymId },
      });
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
 * Registra un check-in en Supabase (`public.access_logs` + espejo en `public.checkins`)
 * y actualiza el estado `en_piso` del socio en `public.members`.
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
  const gymConfig = gymStateOrConfig?.gymConfig || gymStateOrConfig || {};
  const gymId = checkin?.gym_id || gymConfig?.gym_id || DEFAULT_GYM_ID;
  const nowIso = checkin?.updated_at || new Date().toISOString();
  const id = checkin?.id || `CHK-${Date.now()}`;
  const fecha = checkin?.fecha || nowIso.slice(0, 10);
  const hora = checkin?.hora || nowIso.slice(11, 16);

  try {
    const gymUpsert = await ensureCloudGymRow(client, gymId, gymConfig, nowIso);
    if (gymUpsert.error) {
      const code = gymUpsert.error.code || 'GYM_UPSERT_ERROR';
      return {
        ok: false,
        errorCode: code,
        isNetworkError: isNetworkFailureError(code, gymUpsert.error.message),
        message: gymUpsert.error.message,
      };
    }

    const memberId = checkin?.memberId || checkin?.member_id || memberSnapshot?.id || null;
    const memberNombre =
      checkin?.nombre || checkin?.memberNombre || memberSnapshot?.nombre || 'Socio';

    const accessRow = {
      id,
      gym_id: gymId,
      member_id: memberId,
      member_nombre: memberNombre,
      tipo: checkin?.tipo || 'entrada',
      metodo: checkin?.metodo || checkin?.method || 'Huella',
      permitido: checkin?.permitido !== false,
      motivo: checkin?.motivo || '',
      fecha,
      hora,
    };

    const { error } = await client
      .from('access_logs')
      .upsert(accessRow, { onConflict: 'gym_id,id' });
    if (error) {
      const code = error.code || 'CHECKIN_UPSERT_ERROR';
      return {
        ok: false,
        errorCode: code,
        isNetworkError: isNetworkFailureError(code, error.message),
        message: error.message,
      };
    }

    // Espejo no bloqueante en public.checkins si la tabla existe
    try {
      await client.from('checkins').upsert(
        {
          id,
          gym_id: gymId,
          member_id: memberId,
          member_nombre: memberNombre,
          metodo: accessRow.metodo,
          permitido: accessRow.permitido,
          motivo: accessRow.motivo,
          fecha,
          hora,
          updated_at: nowIso,
        },
        { onConflict: 'gym_id,id' }
      );
    } catch {
      // ignore if optional checkins table is not yet created
    }

    if (memberSnapshot?.id) {
      await upsertMemberToCloud(memberSnapshot, gymStateOrConfig).catch(() => {});
    }

    lastCloudSyncAt = nowIso;
    lastCloudSyncError = '';
    return { ok: true, message: `Check-in registrado en Supabase (${memberNombre}).` };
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
 * Registra o sincroniza un anuncio de comunidad en Supabase (`public.announcements`).
 */
export async function upsertAnnouncementToCloud(
  announcement: Record<string, any>,
  gymStateOrConfig: Record<string, any> = {}
): Promise<{ ok: boolean; errorCode?: string; isNetworkError?: boolean; message: string }> {
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, errorCode: 'NO_SUPABASE_CLIENT', message: 'Supabase no configurado.' };
  }
  const gymConfig = gymStateOrConfig?.gymConfig || gymStateOrConfig || {};
  const gymId = announcement?.gym_id || gymConfig?.gym_id || DEFAULT_GYM_ID;
  const nowIso = announcement?.updated_at || new Date().toISOString();

  try {
    const { error } = await client.from('announcements').upsert(
      {
        id: announcement?.id || `ANN-${Date.now()}`,
        gym_id: gymId,
        titulo: announcement?.titulo || announcement?.title || 'Aviso del gimnasio',
        mensaje: announcement?.mensaje || announcement?.body || announcement?.texto || '',
        tipo: announcement?.tipo || 'info',
        activo: announcement?.activo !== false,
        updated_at: nowIso,
      },
      { onConflict: 'gym_id,id' }
    );
    if (error && error.code !== 'PGRST205') {
      return {
        ok: false,
        errorCode: error.code || 'ANNOUNCEMENT_ERROR',
        isNetworkError: isNetworkFailureError(error.code, error.message),
        message: error.message,
      };
    }
    return { ok: true, message: 'Aviso sincronizado en Supabase.' };
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : 'Error de red al guardar aviso.';
    return {
      ok: false,
      errorCode: err?.code || 'NETWORK_ERROR',
      isNetworkError: isNetworkFailureError(err?.code, msg),
      message: msg,
    };
  }
}

/**
 * Registra un pago, renovación, venta POS o gasto en `public.movements`
 * y actualiza al socio en `public.members` si aplica.
 */
export async function upsertPaymentToCloud(
  payment: Record<string, any>,
  gymStateOrConfig: Record<string, any> = {},
  memberSnapshot?: Record<string, any> | null
): Promise<{ ok: boolean; errorCode?: string; isNetworkError?: boolean; message: string }> {
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, errorCode: 'NO_SUPABASE_CLIENT', message: 'Supabase no configurado.' };
  }
  const gymConfig = gymStateOrConfig?.gymConfig || gymStateOrConfig || {};
  const gymId = payment?.gym_id || gymConfig?.gym_id || DEFAULT_GYM_ID;
  const nowIso = payment?.updated_at || new Date().toISOString();

  try {
    const gymUpsert = await ensureCloudGymRow(client, gymId, gymConfig, nowIso);
    if (gymUpsert.error) {
      return {
        ok: false,
        errorCode: gymUpsert.error.code || 'GYM_UPSERT_ERROR',
        isNetworkError: isNetworkFailureError(gymUpsert.error.code, gymUpsert.error.message),
        message: gymUpsert.error.message,
      };
    }

    const row = {
      id: payment?.id || payment?.operationId || `MOV-${Date.now()}`,
      gym_id: gymId,
      tipo: payment?.tipo === 'gasto' ? 'gasto' : 'ingreso',
      origen: payment?.origen || (payment?.memberId ? 'Membresía' : 'Mostrador'),
      concepto:
        payment?.concepto ||
        (payment?.feeType ? `Renovación ${payment.feeType}` : 'Movimiento en caja'),
      metodo: payment?.metodo || payment?.method || 'Efectivo',
      monto_mxn: Number(payment?.montoMXN ?? payment?.amount ?? payment?.totalMXN ?? 0) || 0,
      turno: payment?.turno || 'Matutino',
      operador: payment?.trabajadorNombre || payment?.operador || '',
      fecha: payment?.fecha || nowIso.slice(0, 10),
      hora: payment?.hora || nowIso.slice(11, 16),
      anulada: Boolean(payment?.anulada),
      payload: { ...payment, gym_id: gymId, updated_at: nowIso },
    };

    const { error } = await client.from('movements').upsert(row, { onConflict: 'gym_id,id' });
    if (error) {
      return {
        ok: false,
        errorCode: error.code || 'MOVEMENT_UPSERT_ERROR',
        isNetworkError: isNetworkFailureError(error.code, error.message),
        message: error.message,
      };
    }

    if (memberSnapshot?.id) {
      const mRes = await upsertMemberToCloud(memberSnapshot, gymStateOrConfig);
      if (!mRes.ok) {
        return {
          ok: false,
          errorCode: mRes.errorCode,
          isNetworkError: isNetworkFailureError(mRes.errorCode, mRes.message),
          message: mRes.message,
        };
      }
    }

    lastCloudSyncAt = nowIso;
    lastCloudSyncError = '';
    return { ok: true, message: 'Pago sincronizado con Supabase.' };
  } catch (err: any) {
    const code = err?.code || 'NETWORK_ERROR';
    const msg = err instanceof Error ? err.message : 'Error de red al subir movimiento.';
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
 * Envía una operación individual hacia Supabase según su tipo.
 */
export async function pushOperationToSupabase(
  type: string,
  payload: Record<string, any> = {},
  gymState: Record<string, any> = {}
): Promise<{ ok: boolean; errorCode?: string; isNetworkError?: boolean; message: string }> {
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, errorCode: 'NO_SUPABASE_CLIENT', message: 'Supabase no configurado.' };
  }
  const gymId = payload?.gym_id || gymState?.gymConfig?.gym_id || DEFAULT_GYM_ID;
  const membersList = Array.isArray(gymState?.members) ? gymState.members : [];
  const findMember = (id?: string) =>
    id ? membersList.find((m: any) => m?.id === id) || null : null;

  if (type === 'CREATE_MEMBER' || type === 'UPDATE_MEMBER') {
    const memberObj =
      payload?.member && payload.member.id
        ? payload.member
        : findMember(payload?.id) || payload;
    return upsertMemberToCloud(memberObj, gymState);
  }

  if (type === 'IMPORT_MEMBERS') {
    const list = Array.isArray(payload?.members) ? payload.members : [];
    const res = await bulkUpsertMembersToCloud(list, gymState, { preferredConflict: 'id' });
    return {
      ok: res.ok,
      errorCode: res.errorCode,
      isNetworkError: (res as any).isNetworkError,
      message: res.message,
    };
  }

  if (type === 'CHECKIN_MEMBER') {
    const memberObj = payload?.memberSnapshot || findMember(payload?.memberId);
    return upsertCheckinToCloud({ ...payload, gym_id: gymId }, gymState, memberObj);
  }

  if (type === 'RENEW_MEMBER' || type === 'POS_SALE' || type === 'REGISTER_EXPENSE') {
    const memberObj = payload?.memberSnapshot || findMember(payload?.memberId);
    return upsertPaymentToCloud(
      {
        ...payload,
        gym_id: gymId,
        tipo: type === 'REGISTER_EXPENSE' ? 'gasto' : 'ingreso',
      },
      gymState,
      memberObj
    );
  }

  if (type === 'LOG_MEMBER_WEIGHT' || type === 'LOG_EXERCISE') {
    const memberObj = findMember(payload?.memberId);
    if (memberObj) {
      return upsertMemberToCloud(memberObj, gymState);
    }
  }

  if (type === 'CREATE_ANNOUNCEMENT' || type === 'SYNC_ANNOUNCEMENT') {
    return upsertAnnouncementToCloud({ ...payload, gym_id: gymId }, gymState);
  }

  const snapRes = await syncGymStateToCloud(gymState, { force: true });
  return {
    ok: snapRes.ok,
    errorCode: snapRes.errorCode,
    isNetworkError: isNetworkFailureError(snapRes.errorCode, snapRes.message),
    message: snapRes.message,
  };
}

/**
 * Sube socios que existen únicamente en localStorage (o con cambios más recientes) hacia `public.members`.
 */
export async function syncLocalOnlyMembersToCloud(
  gymState: Record<string, any> = {}
): Promise<{ ok: boolean; count: number; isNetworkError?: boolean; errorCode?: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, count: 0, errorCode: 'NO_SUPABASE_CLIENT' };
  const gymId = gymState?.gymConfig?.gym_id || DEFAULT_GYM_ID;
  const localMembers = (Array.isArray(gymState?.members) ? gymState.members : []).filter(
    (m: any) => m && m.id && (m.gym_id || gymId) === gymId
  );
  if (localMembers.length === 0) return { ok: true, count: 0 };

  try {
    const { data, error } = await client
      .from('members')
      .select('id, updated_at')
      .eq('gym_id', gymId);
    if (error) {
      return {
        ok: false,
        count: 0,
        errorCode: error.code,
        isNetworkError: isNetworkFailureError(error.code, error.message),
      };
    }
    const cloudMap = new Map((Array.isArray(data) ? data : []).map((r: any) => [r.id, r]));
    const pending = localMembers.filter((m: any) => {
      const remote = cloudMap.get(m.id);
      if (!remote) return true;
      return Boolean(m.updated_at && (!remote.updated_at || m.updated_at > remote.updated_at));
    });
    if (pending.length === 0) return { ok: true, count: 0 };
    const pushRes = await bulkUpsertMembersToCloud(pending, gymState);
    return {
      ok: pushRes.ok,
      count: pushRes.ok ? pushRes.count : 0,
      errorCode: pushRes.errorCode,
      isNetworkError: (pushRes as any).isNetworkError,
    };
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : '';
    return {
      ok: false,
      count: 0,
      errorCode: err?.code || 'NETWORK_ERROR',
      isNetworkError: isNetworkFailureError(err?.code, msg),
    };
  }
}

/**
 * Worker de drenado Cloud-First de `jso_offline_queue`:
 * vacía operaciones pendientes hacia Supabase en orden cronológico y sube socios locales faltantes.
 */
export async function flushOfflineQueueToSupabase({
  gymId = DEFAULT_GYM_ID,
  gymState = {},
  backendOnline = false,
  syncBatchFn,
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
  isNetworkError?: boolean;
  message: string;
}> {
  const queue = loadSyncQueue();
  const pendingForGym = queue
    .filter((item: any) => (item?.gym_id || gymId) === gymId)
    .sort((a: any, b: any) => {
      const ta = Date.parse(a.updated_at || a.payload?.updated_at || a.createdAt || 0) || 0;
      const tb = Date.parse(b.updated_at || b.payload?.updated_at || b.createdAt || 0) || 0;
      return ta - tb;
    });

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

  const confirmedIds: string[] = [];
  let netErr = false;

  for (const op of pendingForGym) {
    const res = await pushOperationToSupabase(op.type, op.payload || {}, gymState);
    if (res.ok) {
      confirmedIds.push(op.operationId || op.uuid);
    } else if (res.isNetworkError) {
      netErr = true;
      break;
    }
  }

  if (confirmedIds.length > 0) {
    removeSyncedOperations(confirmedIds);
    if (backendOnline && typeof syncBatchFn === 'function') {
      const confirmedOps = pendingForGym.filter((op: any) =>
        confirmedIds.includes(op.operationId || op.uuid)
      );
      syncBatchFn({ gym_id: gymId, operations: confirmedOps }).catch(() => {});
    }
  }

  let localMembersSynced = 0;
  if (!netErr) {
    const missingRes = await syncLocalOnlyMembersToCloud(gymState);
    if (missingRes.ok) {
      localMembersSynced = missingRes.count;
    } else if (missingRes.isNetworkError) {
      netErr = true;
    }
  }

  const remaining = loadSyncQueue().length;
  return {
    ok: !netErr,
    synced: confirmedIds.length,
    localMembersSynced,
    remaining,
    isNetworkError: netErr,
    message:
      confirmedIds.length > 0 || localMembersSynced > 0
        ? `Sincronizado con la nube (${confirmedIds.length} ops, ${localMembersSynced} socios).`
        : remaining === 0
        ? 'En línea · Sincronizado'
        : 'Pendiente de subir a Supabase.',
  };
}

/**
 * Descarga tablas vivas de Supabase para un gimnasio (`members`, `gym_settings`, `machines`, `access_logs`, `gym_snapshots`)
 * para hidratar cualquier dispositivo nuevo sin depender de localStorage.
 */
export async function pullGymDataFromCloud(gymId: string = DEFAULT_GYM_ID): Promise<{
  ok: boolean;
  errorCode?: string;
  isNetworkError?: boolean;
  message?: string;
  members?: Record<string, any>[];
  gymConfig?: Record<string, any> | null;
  machines?: Record<string, any>[];
  accessLogs?: Record<string, any>[];
  announcements?: Record<string, any>[];
  snapshot?: Record<string, any> | null;
} | null> {
  const client = getSupabaseClient();
  if (!client || !gymId) return null;
  try {
    const membersQuery =
      gymId === DEFAULT_GYM_ID
        ? client.from('members').select('*').in('gym_id', [gymId, 'default'])
        : client.from('members').select('*').eq('gym_id', gymId);

    const [membersRes, settingsRes, machinesRes, logsRes, snapRes, checkinsRes, announcementsRes] =
      await Promise.all([
        membersQuery,
        client.from('gym_settings').select('*').eq('gym_id', gymId).maybeSingle(),
        client.from('machines').select('*').eq('gym_id', gymId),
        client
          .from('access_logs')
          .select('*')
          .eq('gym_id', gymId)
          .order('created_at', { ascending: false })
          .limit(250),
        client.from('gym_snapshots').select('snapshot, updated_at').eq('gym_id', gymId).maybeSingle(),
        client
          .from('checkins')
          .select('*')
          .eq('gym_id', gymId)
          .order('updated_at', { ascending: false })
          .limit(250),
        client
          .from('announcements')
          .select('*')
          .eq('gym_id', gymId)
          .order('updated_at', { ascending: false })
          .limit(50),
      ]);

    if (membersRes.error) {
      return {
        ok: false,
        errorCode: membersRes.error.code || 'SUPABASE_READ_ERROR',
        isNetworkError: isNetworkFailureError(membersRes.error.code, membersRes.error.message),
        message: membersRes.error.message,
      };
    }

    const snap = snapRes?.data?.snapshot && typeof snapRes.data.snapshot === 'object' ? snapRes.data.snapshot : null;
    const directMembers = Array.isArray(membersRes.data)
      ? membersRes.data.map(hydrateMemberFromSupabaseRow)
      : [];
    const hydratedMembers =
      directMembers.length > 0
        ? directMembers
        : Array.isArray(snap?.members)
        ? snap.members
        : [];

    const directAnnouncements =
      !announcementsRes?.error && Array.isArray(announcementsRes?.data)
        ? announcementsRes.data
            .filter((a: any) => a?.activo !== false)
            .map((a: any) => ({
              id: a.id,
              gym_id: a.gym_id,
              titulo: a.titulo || 'Aviso',
              mensaje: a.mensaje || '',
              tipo: a.tipo || 'info',
              updated_at: a.updated_at || '',
            }))
        : [];

    const settingsPayload =
      settingsRes?.data?.payload && typeof settingsRes.data.payload === 'object'
        ? settingsRes.data.payload
        : null;
    const hydratedConfig = settingsRes?.data
      ? {
          ...(snap?.gymConfig || {}),
          ...(settingsPayload || {}),
          gym_id: gymId,
          nombreGym: settingsRes.data.nombre_gym || settingsPayload?.nombreGym || snap?.gymConfig?.nombreGym || 'BLACK HORSE GYM',
          capacidadMaxima:
            Number(settingsRes.data.capacidad_maxima || settingsPayload?.capacidadMaxima || snap?.gymConfig?.capacidadMaxima) || 120,
          ...(directAnnouncements.length > 0 ? { avisosComunidad: directAnnouncements } : {}),
        }
      : snap?.gymConfig || null;

    const directMachines = Array.isArray(machinesRes?.data)
      ? machinesRes.data.map((row: any) => ({
          ...(row.payload && typeof row.payload === 'object' ? row.payload : {}),
          id: row.id,
          gym_id: row.gym_id,
          nombre: row.nombre,
          zona: row.zona || row.payload?.zona || '',
          grupoMuscular: row.grupo_muscular || row.payload?.grupoMuscular || '',
          estado: row.estado || 'activa',
          unidadesTotales: Number(row.unidades_totales) || 1,
          unidadesDisponibles: Number(row.unidades_disponibles) || 1,
          ocupacionActual: Number(row.ocupacion_actual) || 0,
        }))
      : [];

    const logsRaw =
      Array.isArray(logsRes?.data) && logsRes.data.length > 0
        ? logsRes.data
        : !checkinsRes?.error && Array.isArray(checkinsRes?.data)
        ? checkinsRes.data
        : [];

    const directLogs = logsRaw.map((l: any) => ({
      id: l.id,
      gym_id: l.gym_id,
      memberId: l.member_id || '',
      nombre: l.member_nombre || '',
      tipo: l.tipo || 'entrada',
      metodo: l.metodo || 'Huella',
      permitido: l.permitido !== false,
      motivo: l.motivo || '',
      fecha:
        l.fecha ||
        (typeof l.created_at === 'string'
          ? l.created_at.slice(0, 10)
          : typeof l.updated_at === 'string'
          ? l.updated_at.slice(0, 10)
          : ''),
      hora: l.hora || '',
    }));

    lastCloudSyncAt = new Date().toISOString();
    lastCloudSyncError = '';

    return {
      ok: true,
      members: hydratedMembers,
      gymConfig: hydratedConfig,
      machines: directMachines.length > 0 ? directMachines : snap?.machines || [],
      accessLogs: directLogs.length > 0 ? directLogs : snap?.accessLogs || [],
      announcements: directAnnouncements,
      snapshot: snap,
    };
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : 'Error al consultar Supabase.';
    return {
      ok: false,
      errorCode: err?.code || 'SUPABASE_PULL_ERROR',
      isNetworkError: isNetworkFailureError(err?.code, msg),
      message: msg,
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
 * Suscripción en tiempo real a cambios de un gimnasio vía Supabase Realtime
 * (`gym_snapshots`, `members`, `access_logs`, `checkins`, `announcements`).
 */
export function subscribeRealtimeGym(
  gymId: string,
  onRemoteSnapshot: (snapshot: Record<string, any>) => void
): () => void {
  const client = getSupabaseClient();
  if (!client || !gymId) return () => {};
  try {
    const notifyTableChange = (table: string, payload: any) => {
      lastCloudSyncAt = new Date().toISOString();
      onRemoteSnapshot({
        __tableChange: true,
        table,
        eventType: payload?.eventType || 'UPDATE',
        newRow: payload?.new || null,
        oldRow: payload?.old || null,
      });
    };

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
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'members', filter: `gym_id=eq.${gymId}` },
        (payload: any) => notifyTableChange('members', payload)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'access_logs', filter: `gym_id=eq.${gymId}` },
        (payload: any) => notifyTableChange('access_logs', payload)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'checkins', filter: `gym_id=eq.${gymId}` },
        (payload: any) => notifyTableChange('checkins', payload)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'announcements', filter: `gym_id=eq.${gymId}` },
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

export function hydrateMemberFromSupabaseRow(row: Record<string, any>) {
  const payload = row?.payload && typeof row.payload === 'object' ? row.payload : {};
  const digits = String(row.telefono || payload.telefono || payload.phone || '').replace(/\D/g, '');
  const cleanPhone = digits.length >= 10 ? normalizePhone(digits) : '';
  const rawPin = String(row.pin_portal || payload.pinPortal || payload.pin || '').trim();
  const cleanPin = /^\d{4}$/.test(rawPin)
    ? rawPin
    : cleanPhone
    ? resolveMemberPortalPin({ telefono: cleanPhone })
    : '1234';
  return {
    ...payload,
    id: row.id || payload.id,
    gym_id: row.gym_id || payload.gym_id || DEFAULT_GYM_ID,
    nombre: row.nombre || payload.nombre || payload.name || '',
    name: row.nombre || payload.name || payload.nombre || '',
    phone: cleanPhone,
    telefono: cleanPhone,
    pin: cleanPin,
    pinPortal: cleanPin,
    huellaId: row.huella_id || payload.huellaId || '',
    tarifaHabitual: row.tarifa_habitual || payload.tarifaHabitual || 'Mensualidad',
    montoHabitualMXN:
      row.monto_habitual_mxn !== undefined && row.monto_habitual_mxn !== null
        ? Number(row.monto_habitual_mxn)
        : Number(payload.montoHabitualMXN) || 750,
    fechaInicioGym: row.fecha_inicio_gym || payload.fechaInicioGym || '',
    fechaVencimiento: row.fecha_vencimiento || payload.fechaVencimiento || '',
    enPiso: typeof row.en_piso === 'boolean' ? row.en_piso : Boolean(payload.enPiso),
    objetivo: row.objetivo || payload.objetivo || 'Hipertrofia',
    estaturaCm:
      row.estatura_cm !== undefined && row.estatura_cm !== null
        ? Number(row.estatura_cm)
        : payload.estaturaCm ?? null,
    updated_at: row.updated_at || payload.updated_at || '',
  };
}

/**
 * Autentica a un socio en /mi-gym consultando directamente Supabase por teléfono
 * (normalizado a últimos 10 dígitos, con o sin espacios/+52) y PIN de 4 dígitos.
 */
export async function authenticateMemberPortalInSupabase({
  gymId = DEFAULT_GYM_ID,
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
    const membersRes =
      gymId === DEFAULT_GYM_ID
        ? await client.from('members').select('*').in('gym_id', [gymId, 'default'])
        : await client.from('members').select('*').eq('gym_id', gymId);
    if (membersRes.error) {
      return {
        ok: false,
        cloudError: true,
        errorCode: membersRes.error.code || 'SUPABASE_QUERY_ERROR',
        message:
          membersRes.error.code === 'PGRST205'
            ? `Tabla 'public.members' no existe en Supabase (PGRST205). Ejecuta supabase_schema.sql en el editor SQL de Supabase.`
            : membersRes.error.message,
      };
    }

    let pool: Record<string, any>[] = Array.isArray(membersRes.data)
      ? membersRes.data.map(hydrateMemberFromSupabaseRow)
      : [];

    let phoneMatch = pool.find((m) => normalizePhone(m.telefono) === cleanPhone) || null;

    // Fallback a snapshot de nube si aún no hay filas directas en members
    if (!phoneMatch) {
      const snap = await pullGymSnapshotFromCloud(gymId);
      if (Array.isArray(snap?.members)) {
        phoneMatch =
          snap.members.find((m: any) => normalizePhone(m?.telefono) === cleanPhone) || null;
        if (phoneMatch && pool.length === 0) {
          pool = snap.members.map((m: any) => ({ ...m, telefono: normalizePhone(m?.telefono) }));
        }
      }
    }

    // Si es /mi-gym genérico, busca también en otras sucursales registradas en Supabase
    if (!phoneMatch && gymId === DEFAULT_GYM_ID) {
      const allRes = await client.from('members').select('*').limit(500);
      if (!allRes.error && Array.isArray(allRes.data)) {
        const allHydrated = allRes.data.map(hydrateMemberFromSupabaseRow);
        const crossMatch =
          allHydrated.find((m) => normalizePhone(m.telefono) === cleanPhone) || null;
        if (crossMatch) {
          phoneMatch = crossMatch;
          pool = allHydrated.filter((m) => m.gym_id === crossMatch.gym_id);
        }
      }
    }

    if (!phoneMatch) {
      return {
        ok: false,
        notFound: true,
        message: `Número ${cleanPhone} no encontrado en este gimnasio en Supabase.`,
      };
    }

    const expectedPin = String(resolveMemberPortalPin(phoneMatch)).trim();
    if (expectedPin !== cleanPin) {
      return {
        ok: false,
        wrongPin: true,
        message: 'PIN incorrecto para este número de teléfono.',
      };
    }

    const resolvedGymId = phoneMatch.gym_id || gymId;
    const [settingsRes, machinesRes, logsRes] = await Promise.all([
      client.from('gym_settings').select('*').eq('gym_id', resolvedGymId).maybeSingle(),
      client.from('machines').select('*').eq('gym_id', resolvedGymId),
      client
        .from('access_logs')
        .select('*')
        .eq('gym_id', resolvedGymId)
        .order('created_at', { ascending: false })
        .limit(250),
    ]);

    const settingsPayload =
      settingsRes?.data?.payload && typeof settingsRes.data.payload === 'object'
        ? settingsRes.data.payload
        : {};
    const gymInfo = settingsRes?.data
      ? {
          ...settingsPayload,
          gym_id: resolvedGymId,
          nombreGym: settingsRes.data.nombre_gym || settingsPayload.nombreGym || 'BLACK HORSE GYM',
          capacidadMaxima:
            Number(settingsRes.data.capacidad_maxima || settingsPayload.capacidadMaxima) || 120,
          enPisoCount: pool.filter((m) => Boolean(m.enPiso)).length,
        }
      : {
          gym_id: resolvedGymId,
          nombreGym: 'BLACK HORSE GYM',
          capacidadMaxima: 120,
          enPisoCount: pool.filter((m) => Boolean(m.enPiso)).length,
        };

    const machinesList = Array.isArray(machinesRes?.data)
      ? machinesRes.data.map((row: any) => ({
          ...(row.payload && typeof row.payload === 'object' ? row.payload : {}),
          id: row.id,
          gym_id: row.gym_id,
          nombre: row.nombre,
          zona: row.zona || row.payload?.zona || '',
          grupoMuscular: row.grupo_muscular || row.payload?.grupoMuscular || '',
          estado: row.estado || 'activa',
          unidadesTotales: Number(row.unidades_totales) || 1,
          unidadesDisponibles: Number(row.unidades_disponibles) || 1,
          ocupacionActual: Number(row.ocupacion_actual) || 0,
        }))
      : [];

    const logsList = Array.isArray(logsRes?.data)
      ? logsRes.data.map((l: any) => ({
          id: l.id,
          gym_id: l.gym_id,
          memberId: l.member_id || '',
          nombre: l.member_nombre || '',
          tipo: l.tipo || 'entrada',
          metodo: l.metodo || 'Huella',
          permitido: l.permitido !== false,
          motivo: l.motivo || '',
          fecha: l.fecha || (typeof l.created_at === 'string' ? l.created_at.slice(0, 10) : ''),
          hora: l.hora || '',
        }))
      : [];

    lastCloudSyncAt = new Date().toISOString();
    lastCloudSyncError = '';

    return {
      ok: true,
      member: phoneMatch,
      gym: gymInfo,
      gymMembers: pool,
      accessLogs: logsList,
      machines: machinesList,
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

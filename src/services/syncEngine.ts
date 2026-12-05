import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { enqueueSyncOperation, loadConnectivityMode, loadSyncQueue } from '../utils/syncQueue.js';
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

/**
 * Escritura/upsert directa e inmediata de un socio en Supabase (`public.members`)
 * asegurando teléfono normalizado a 10 dígitos y PIN limpio.
 */
export async function upsertMemberToCloud(
  member: Record<string, any>,
  gymStateOrConfig: Record<string, any> = {}
): Promise<{ ok: boolean; errorCode?: string; message: string }> {
  if (!member?.id) {
    return { ok: false, errorCode: 'INVALID_MEMBER', message: 'Socio sin ID.' };
  }
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, errorCode: 'NO_SUPABASE_CLIENT', message: 'Supabase no configurado.' };
  }

  const gymConfig = gymStateOrConfig?.gymConfig || gymStateOrConfig || {};
  const gymId = member.gym_id || gymConfig?.gym_id || DEFAULT_GYM_ID;
  const cleanPhone = normalizePhone(member.telefono || '');
  const cleanPin = resolveMemberPortalPin({ ...member, telefono: cleanPhone });
  const nowIso = new Date().toISOString();

  try {
    const gymUpsert = await client.from('gyms').upsert(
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
    if (gymUpsert.error) {
      return {
        ok: false,
        errorCode: gymUpsert.error.code || 'GYM_UPSERT_ERROR',
        message: gymUpsert.error.message,
      };
    }

    const row = {
      id: member.id,
      gym_id: gymId,
      nombre: member.nombre || 'Socio',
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
        telefono: cleanPhone,
        pinPortal: cleanPin,
      },
      updated_at: nowIso,
    };

    const { error } = await client
      .from('members')
      .upsert(row, { onConflict: 'gym_id,id' });

    if (error) {
      lastCloudSyncError = `[${error.code || 'MEMBER_UPSERT'}] ${error.message}`;
      return {
        ok: false,
        errorCode: error.code || 'MEMBER_UPSERT_ERROR',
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
    return { ok: false, errorCode: code, message: msg };
  }
}

/**
 * Descarga tablas vivas de Supabase para un gimnasio (`members`, `gym_settings`, `machines`, `access_logs`, `gym_snapshots`)
 * para hidratar cualquier dispositivo nuevo sin depender de localStorage.
 */
export async function pullGymDataFromCloud(gymId: string = DEFAULT_GYM_ID): Promise<{
  ok: boolean;
  errorCode?: string;
  message?: string;
  members?: Record<string, any>[];
  gymConfig?: Record<string, any> | null;
  machines?: Record<string, any>[];
  accessLogs?: Record<string, any>[];
  snapshot?: Record<string, any> | null;
} | null> {
  const client = getSupabaseClient();
  if (!client || !gymId) return null;
  try {
    const [membersRes, settingsRes, machinesRes, logsRes, snapRes] = await Promise.all([
      client.from('members').select('*').eq('gym_id', gymId),
      client.from('gym_settings').select('*').eq('gym_id', gymId).maybeSingle(),
      client.from('machines').select('*').eq('gym_id', gymId),
      client
        .from('access_logs')
        .select('*')
        .eq('gym_id', gymId)
        .order('created_at', { ascending: false })
        .limit(250),
      client.from('gym_snapshots').select('snapshot, updated_at').eq('gym_id', gymId).maybeSingle(),
    ]);

    if (membersRes.error) {
      return {
        ok: false,
        errorCode: membersRes.error.code || 'SUPABASE_READ_ERROR',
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

    const directLogs = Array.isArray(logsRes?.data)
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
      members: hydratedMembers,
      gymConfig: hydratedConfig,
      machines: directMachines.length > 0 ? directMachines : snap?.machines || [],
      accessLogs: directLogs.length > 0 ? directLogs : snap?.accessLogs || [],
      snapshot: snap,
    };
  } catch (err: any) {
    return {
      ok: false,
      errorCode: err?.code || 'SUPABASE_PULL_ERROR',
      message: err instanceof Error ? err.message : 'Error al consultar Supabase.',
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

function hydrateMemberFromSupabaseRow(row: Record<string, any>) {
  const payload = row?.payload && typeof row.payload === 'object' ? row.payload : {};
  const cleanPhone = normalizePhone(row.telefono || payload.telefono || '');
  const cleanPin = String(row.pin_portal || payload.pinPortal || payload.pin || '').trim();
  return {
    ...payload,
    id: row.id || payload.id,
    gym_id: row.gym_id || payload.gym_id || DEFAULT_GYM_ID,
    nombre: row.nombre || payload.nombre || '',
    telefono: cleanPhone,
    pinPortal: cleanPin || resolveMemberPortalPin({ telefono: cleanPhone }),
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
    const membersRes = await client.from('members').select('*').eq('gym_id', gymId);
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

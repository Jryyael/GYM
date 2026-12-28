function normalizeOrigin(url) {
  return String(url || '').trim().replace(/\/+$/, '');
}

function toApiBase(originOrBase) {
  const clean = normalizeOrigin(originOrBase);
  if (!clean) return '';
  return clean.endsWith('/api') ? clean : `${clean}/api`;
}

const envMeta =
  typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : {};

const DEFAULT_SUPABASE_URL = 'https://nfuaycfauiozemhqbnhp.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_Pq2IMmkKtizi2PTqLveGEg_Jp6F9hTF'.trim();

function resolveSafeSupabaseUrl(rawUrl) {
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
    // Fallback to clean project URL
  }
  return DEFAULT_SUPABASE_URL;
}

function resolveSafeSupabaseKey(rawKey) {
  const cleaned = String(rawKey || '')
    .trim()
    .replace(/^["']|["']$/g, '');
  if (!cleaned || cleaned.includes('PEGA_AQUI')) {
    return DEFAULT_SUPABASE_ANON_KEY.trim();
  }
  return cleaned;
}

export const LOCAL_BRIDGE_ORIGIN =
  normalizeOrigin(envMeta.VITE_LOCAL_BRIDGE_URL) || 'http://localhost:4000';
export const CLOUD_API_ORIGIN = normalizeOrigin(envMeta.VITE_API_URL || '');
export const SUPABASE_URL = resolveSafeSupabaseUrl(envMeta.VITE_SUPABASE_URL);
export const SUPABASE_ANON_KEY = resolveSafeSupabaseKey(envMeta.VITE_SUPABASE_ANON_KEY);
const SUPABASE_KEY_READY = Boolean(
  SUPABASE_URL &&
    SUPABASE_ANON_KEY &&
    !SUPABASE_ANON_KEY.includes('PEGA_AQUI')
);

const LOCAL_BRIDGE_API_BASE = toApiBase(LOCAL_BRIDGE_ORIGIN);
const API_BASE = toApiBase(CLOUD_API_ORIGIN || LOCAL_BRIDGE_ORIGIN);

const HARDWARE_BRIDGE_PREFIXES = [
  '/access',
  '/torniquete',
  '/gym/usb',
  '/gym/torniquete',
];

export function resolveApiBaseForPath(path = '') {
  const cleanPath = String(path || '');
  const isHardwareRoute = HARDWARE_BRIDGE_PREFIXES.some(
    (prefix) => cleanPath === prefix || cleanPath.startsWith(`${prefix}/`)
  );
  return isHardwareRoute ? LOCAL_BRIDGE_API_BASE : API_BASE;
}

export function getApiEndpointsConfig() {
  return {
    apiBase: API_BASE,
    localBridgeOrigin: LOCAL_BRIDGE_ORIGIN,
    localBridgeApiBase: LOCAL_BRIDGE_API_BASE,
    cloudApiOrigin: CLOUD_API_ORIGIN,
    supabaseConfigured: SUPABASE_KEY_READY,
  };
}

/**
 * Best-effort HTTP bridge to `server/`.
 * Never blocks or crashes the UI if the backend server is offline;
 * `localStorage` acts as automatic local persistence fallback.
 */
let activeUserRole = 'Admin';
let activeUserName = 'Dueño / Administrador';
let activeUserCanCoach = true;
let activeGymId = String(envMeta.VITE_DEFAULT_GYM_ID || '').trim() || 'gym-centro-01';
let apiForceOffline = false;

export function setApiGymId(gymId) {
  if (typeof gymId === 'string' && gymId.trim()) {
    activeGymId = gymId.trim();
  }
}

export function getApiGymId() {
  return activeGymId;
}

export function setApiForceOffline(forced) {
  apiForceOffline = Boolean(forced);
}

export function setApiUserRole(role, name, canCoach = false) {
  const normalized = String(role || '').trim().toLowerCase();
  if (normalized === 'socio' || normalized === 'cliente') {
    activeUserRole = 'socio';
    activeUserCanCoach = false;
  } else {
    activeUserRole =
      role === 'Encargado'
        ? 'Encargado'
        : role === 'Coach'
        ? 'Coach'
        : role === 'Trabajador'
        ? 'Trabajador'
        : 'Admin';
    activeUserCanCoach =
      activeUserRole === 'Admin' ||
      activeUserRole === 'Encargado' ||
      activeUserRole === 'Coach' ||
      Boolean(canCoach);
  }
  if (typeof name === 'string' && name.trim()) {
    activeUserName = name.trim();
  }
}

async function requestJson(path, options = {}, includeErrorBody = false) {
  const {
    timeoutMs = 1600,
    signal: externalSignal,
    allowWhenOfflineForced = false,
    ...fetchOptions
  } = options;

  if (apiForceOffline && !allowWhenOfflineForced) {
    return includeErrorBody
      ? {
          ok: false,
          offlineForced: true,
          error: { code: 'OFFLINE_MODE', message: 'Modo Offline activado.' },
        }
      : null;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timeout);
      return includeErrorBody
        ? { ok: false, aborted: true, error: { code: 'ABORTED', message: 'Lectura cancelada.' } }
        : null;
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const baseUrl = resolveApiBaseForPath(path);
    const res = await fetch(`${baseUrl}${path}`, {
      ...fetchOptions,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'X-Gym-Id': activeGymId,
        'X-User-Role': activeUserRole,
        'X-User-Name': activeUserName,
        'X-User-Can-Coach': activeUserCanCoach ? 'true' : 'false',
        ...(fetchOptions.headers || {}),
      },
    });
    clearTimeout(timeout);
    if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
    if (!res.ok) {
      if (!includeErrorBody) return null;
      const errJson = await res.json().catch(() => null);
      return errJson || { ok: false, error: { message: `HTTP ${res.status}` } };
    }
    return await res.json();
  } catch (err) {
    clearTimeout(timeout);
    if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
    if (includeErrorBody && externalSignal?.aborted) {
      return { ok: false, aborted: true, error: { code: 'ABORTED', message: 'Lectura cancelada.' } };
    }
    return null;
  }
}

function safeRequest(path, options = {}) {
  return requestJson(path, options, false);
}

function requestWithError(path, options = {}) {
  return requestJson(path, options, true);
}

export function hasRemoteBackendApi() {
  if (CLOUD_API_ORIGIN) return true;
  if (typeof window !== 'undefined' && window.location?.hostname) {
    return /^(localhost|127\.0\.0\.1)$/i.test(window.location.hostname);
  }
  return false;
}

export async function checkBackendHealth(allowWhenOfflineForced = false) {
  if (!hasRemoteBackendApi()) return false;
  const data = await safeRequest('/health', {
    method: 'GET',
    allowWhenOfflineForced,
  });
  return Boolean(data?.ok);
}

/**
 * Checks specifically whether the local hardware bridge (`VITE_LOCAL_BRIDGE_URL`, e.g. http://localhost:4000)
 * is reachable from this computer without modifying cloud API status or throwing user-facing errors.
 */
export async function checkLocalBridgeHealth() {
  if (apiForceOffline || typeof fetch === 'undefined') return false;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 1400);
  try {
    const res = await fetch(`${LOCAL_BRIDGE_API_BASE}/health`, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'X-Gym-Id': activeGymId,
      },
    });
    clearTimeout(timeout);
    if (!res.ok) return false;
    const json = await res.json().catch(() => null);
    return Boolean(json?.ok);
  } catch {
    clearTimeout(timeout);
    return false;
  }
}

export const backendSync = {
  updateGym: (patch) =>
    safeRequest('/gym', { method: 'PATCH', body: JSON.stringify(patch) }),

  openTurnstile: (
    origen = 'manual',
    motivo = 'Apertura desde recepción',
    ventanaSegundos = 5,
    puertoUsb = 'AUTO',
    baudRate = 9600
  ) =>
    requestWithError('/torniquete/abrir', {
      method: 'POST',
      allowWhenOfflineForced: true,
      body: JSON.stringify({ origen, motivo, ventanaSegundos, puertoUsb, baudRate }),
    }),

  renewMember: (memberId, payload) =>
    safeRequest(`/members/${memberId}/renovar`, {
      method: 'POST',
      body: JSON.stringify({
        tipo: String(payload.feeType || 'mensualidad').toLowerCase(),
        metodo: String(payload.method || 'efectivo').toLowerCase(),
        montoMXN: payload.amount,
      }),
    }),

  getMembers: () => safeRequest('/members', { method: 'GET' }),

  createMember: (payload) =>
    safeRequest('/members', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateMember: (memberId, patch) =>
    safeRequest(`/members/${memberId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  registerFingerprint: (memberId, payload = {}, { timeoutMs = 30000, signal } = {}) =>
    requestWithError(`/members/${memberId}/fingerprint`, {
      method: 'POST',
      timeoutMs,
      signal,
      body: JSON.stringify(payload),
    }),

  getMemberHistory: (memberId) => safeRequest(`/members/${memberId}/history`, { method: 'GET' }),

  createProduct: (product) =>
    safeRequest('/products', {
      method: 'POST',
      body: JSON.stringify({
        nombre: product.nombre,
        categoria: product.categoria?.toLowerCase().includes('scoop')
          ? 'scoops'
          : product.categoria?.toLowerCase().includes('ropa')
          ? 'ropa'
          : 'bebidas',
        precioMXN: product.precioMXN,
        stock: product.stock,
        stockMinimo: product.stockMinimo,
        imagenUrl: product.imagenUrl,
      }),
    }),

  updateProduct: (productId, patch) =>
    safeRequest(`/products/${productId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  checkinMember: (memberId, franjaHoraria) =>
    safeRequest('/access/checkin', {
      method: 'POST',
      body: JSON.stringify({ memberId, franjaHoraria }),
    }),

  checkinWithPhysicalReader: ({ franjaHoraria, timeoutMs = 25000, signal } = {}) =>
    requestWithError('/access/checkin', {
      method: 'POST',
      allowWhenOfflineForced: true,
      timeoutMs: timeoutMs + 5000,
      signal,
      body: JSON.stringify({ scanFromReader: true, timeoutMs, franjaHoraria }),
    }),

  checkout: (payload = {}) =>
    safeRequest('/access/checkout', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  posSale: (items, method) =>
    safeRequest('/pos/sale', {
      method: 'POST',
      body: JSON.stringify({
        items: items.map((i) => ({ productId: i.productId, cantidad: i.qty })),
        metodo: String(method || 'efectivo').toLowerCase(),
      }),
    }),

  cancelPosSale: (saleId) =>
    safeRequest(`/pos/sale/${saleId}/cancel`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  submitPhysicalCount: (counts) =>
    safeRequest('/pos/physical-count', {
      method: 'POST',
      body: JSON.stringify({ counts }),
    }),

  getDailySalesHistory: () => safeRequest('/pos/daily-history', { method: 'GET' }),

  registerExpense: (payload) =>
    safeRequest('/cash-register/expense', {
      method: 'POST',
      body: JSON.stringify({
        concepto: payload.concepto,
        montoMXN: payload.montoMXN,
        metodo: String(payload.metodo || 'efectivo').toLowerCase(),
      }),
    }),

  closeShift: () =>
    safeRequest('/cash-register/close', { method: 'POST', body: JSON.stringify({}) }),

  createMachine: (machine) =>
    safeRequest('/machines', {
      method: 'POST',
      body: JSON.stringify({
        id: machine.id,
        nombre: machine.nombre,
        grupoMuscular: machine.grupoMuscular,
        patronMovimiento: machine.patronMovimiento,
        unidadesTotales: Number(machine.unidadesTotales ?? machine.unidadesDisponibles ?? 1),
        unidadesDisponibles: Number(machine.unidadesDisponibles ?? machine.unidadesTotales ?? 1),
        ocupacionEstimada: Number(machine.ocupacionActual ?? machine.ocupacionEstimada ?? 35),
        tiempoPromedioMin: Number(machine.tiempoPromedioMin || 12),
        estado: machine.estado || 'activa',
        alternativaId: machine.alternativaId || '',
        zona: machine.zona || 'Máquinas Guiadas',
      }),
    }),

  updateMachine: (machineId, patch) =>
    safeRequest(`/machines/${machineId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        ...patch,
        ...(patch.ocupacionActual !== undefined && patch.ocupacionEstimada === undefined
          ? { ocupacionEstimada: Number(patch.ocupacionActual) }
          : {}),
      }),
    }),

  deleteMachine: (machineId) =>
    safeRequest(`/machines/${machineId}`, {
      method: 'DELETE',
    }),

  deleteMember: (memberId) =>
    safeRequest(`/members/${memberId}`, {
      method: 'DELETE',
    }),

  updateClosedCut: (cutId, patch) =>
    safeRequest(`/cash-register/history/${cutId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  createUser: (user) =>
    safeRequest('/users', {
      method: 'POST',
      body: JSON.stringify(user),
    }),

  updateUser: (userId, patch) =>
    safeRequest(`/users/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  deleteUser: (userId) =>
    safeRequest(`/users/${userId}`, {
      method: 'DELETE',
    }),

  restoreBackup: (backupPayload) =>
    safeRequest('/backup/restore', {
      method: 'POST',
      body: JSON.stringify({ data: backupPayload }),
    }),

  detectUsbPorts: () =>
    safeRequest('/access/ports', { method: 'GET', allowWhenOfflineForced: true }),

  testUsbReader: (puerto, extra = {}) =>
    requestWithError('/access/test-usb', {
      method: 'POST',
      allowWhenOfflineForced: true,
      timeoutMs: 12000,
      body: JSON.stringify({ puerto, ...extra }),
    }),

  pollUsbCaptureStep: ({ puerto, step, priorSamples = [], timeoutMs = 25000, signal }) =>
    requestWithError('/access/capture-usb-step', {
      method: 'POST',
      allowWhenOfflineForced: true,
      timeoutMs: timeoutMs + 5000,
      signal,
      body: JSON.stringify({ puerto, step, priorSamples, timeoutMs }),
    }),

  captureFingerprintStream: async ({
    memberId = '',
    puerto = '',
    timeoutMs = 30000,
    onEvent,
    signal,
  } = {}) => {
    const controller = new AbortController();
    const overallTimer = setTimeout(() => controller.abort(), timeoutMs * 3 + 12000);
    const onExternalAbort = () => controller.abort();
    if (signal) {
      if (signal.aborted) {
        clearTimeout(overallTimer);
        return { ok: false, aborted: true, error: { message: 'Lectura cancelada.' } };
      }
      signal.addEventListener('abort', onExternalAbort, { once: true });
    }

    try {
      const bridgeBase = resolveApiBaseForPath('/access/capture-usb-stream');
      const res = await fetch(`${bridgeBase}/access/capture-usb-stream`, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          'X-Gym-Id': activeGymId,
          'X-User-Role': activeUserRole,
          'X-User-Name': activeUserName,
          'X-User-Can-Coach': activeUserCanCoach ? 'true' : 'false',
        },
        body: JSON.stringify({ memberId, puerto, timeoutMs }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => null);
        return errJson || { ok: false, error: { message: `HTTP ${res.status}` } };
      }

      const reader = res.body?.getReader();
      if (!reader) {
        return {
          ok: false,
          error: { message: 'El navegador no soporta streaming de lectura.' },
        };
      }

      const decoder = new TextDecoder();
      let buf = '';
      let finalPayload = null;
      let streamError = null;

      const processLine = (line) => {
        const trimmed = line.trim();
        if (!trimmed) return;
        let parsed;
        try {
          parsed = JSON.parse(trimmed);
        } catch {
          return;
        }
        if (parsed.ok === false || parsed.type === 'error') {
          streamError = parsed;
        } else if (parsed.type === 'complete' || parsed.completado) {
          finalPayload = parsed;
        }
        onEvent?.(parsed);
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let idx = buf.indexOf('\n');
        while (idx !== -1) {
          processLine(buf.slice(0, idx));
          buf = buf.slice(idx + 1);
          idx = buf.indexOf('\n');
        }
      }
      if (buf.trim()) {
        processLine(buf);
      }

      if (streamError) {
        return streamError;
      }
      return (
        finalPayload || {
          ok: false,
          error: { message: 'La captura finalizó sin plantilla válida.' },
        }
      );
    } catch {
      if (signal?.aborted) {
        return { ok: false, aborted: true, error: { code: 'ABORTED', message: 'Lectura cancelada.' } };
      }
      return null;
    } finally {
      clearTimeout(overallTimer);
      if (signal) signal.removeEventListener('abort', onExternalAbort);
    }
  },

  testTurnstileUsb: ({ puerto, baudRate = 9600, ventanaSegundos } = {}) =>
    requestWithError('/access/test-turnstile', {
      method: 'POST',
      allowWhenOfflineForced: true,
      body: JSON.stringify({ puerto, baudRate, ventanaSegundos }),
    }),

  saveManualCoachRoutine: (payload) =>
    safeRequest('/routines/manual', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  syncBatch: ({ gym_id, operations }) =>
    requestWithError('/sync/batch', {
      method: 'POST',
      timeoutMs: 12000,
      body: JSON.stringify({ gym_id, operations }),
    }),

  getTenants: () => safeRequest('/tenants', { method: 'GET' }),

  createTenant: (payload) =>
    requestWithError('/tenants', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  portalLogin: ({ gym_id, whatsapp, pin }) =>
    requestWithError('/portal/login', {
      method: 'POST',
      body: JSON.stringify({ gym_id, whatsapp, pin }),
    }),

  portalMe: (portalToken, gymId = '') =>
    requestWithError('/portal/me', {
      method: 'GET',
      headers: {
        ...(portalToken ? { 'X-Portal-Token': portalToken } : {}),
        ...(gymId ? { 'X-Gym-Id': gymId } : {}),
      },
    }),

  createPaymentNotice: (payload, portalToken = '') =>
    requestWithError('/portal/payment-notice', {
      method: 'POST',
      headers: portalToken ? { 'X-Portal-Token': portalToken } : undefined,
      body: JSON.stringify(payload),
    }),

  getPaymentNotices: (estado = '') =>
    safeRequest(`/portal/payment-notices${estado ? `?estado=${encodeURIComponent(estado)}` : ''}`, {
      method: 'GET',
    }),

  confirmPaymentNotice: (noticeId, payload = {}) =>
    requestWithError(`/portal/payment-notices/${noticeId}/confirm`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  confirmAllPaymentNotices: () =>
    requestWithError('/portal/payment-notices/confirm-all', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  savePortalWeight: (payload, portalToken = '') =>
    requestWithError('/portal/weight', {
      method: 'POST',
      headers: portalToken ? { 'X-Portal-Token': portalToken } : undefined,
      body: JSON.stringify(payload),
    }),

  cancelPaymentNotice: (noticeId) =>
    requestWithError(`/portal/payment-notices/${noticeId}/cancel`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  logPortalExercise: (payload, portalToken = '') =>
    requestWithError('/portal/exercise-log', {
      method: 'POST',
      headers: portalToken ? { 'X-Portal-Token': portalToken } : undefined,
      body: JSON.stringify(payload),
    }),

  createFrequencyRequest: (payload, portalToken = '') =>
    requestWithError('/portal/frequency-request', {
      method: 'POST',
      headers: portalToken ? { 'X-Portal-Token': portalToken } : undefined,
      body: JSON.stringify(payload),
    }),

  getFrequencyRequests: (portalToken = '') =>
    safeRequest('/portal/frequency-requests', {
      method: 'GET',
      headers: portalToken ? { 'X-Portal-Token': portalToken } : undefined,
    }),

  resolveFrequencyRequest: (requestId, payload = {}) =>
    requestWithError(`/portal/frequency-requests/${requestId}/resolve`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  setCashShift: (turno) =>
    requestWithError('/cash-register/shift', {
      method: 'POST',
      body: JSON.stringify({ turno }),
    }),

  openCashRegister: ({ turno, fondoInicialMXN }) =>
    requestWithError('/cash-register/open', {
      method: 'POST',
      body: JSON.stringify({ turno, fondoInicialMXN }),
    }),

  importMembersBulk: (members) =>
    requestWithError('/members/import-bulk', {
      method: 'POST',
      timeoutMs: 12000,
      body: JSON.stringify({ members }),
    }),

  staffLogin: ({ email, password }) =>
    requestWithError('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  registerGymOwner: ({ nombreGym, email, password, telefono, nombreAdmin }) =>
    requestWithError('/auth/register-gym', {
      method: 'POST',
      body: JSON.stringify({ nombreGym, email, password, telefono, nombreAdmin }),
    }),

  forgotStaffPassword: (email) =>
    requestWithError('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  resetStaffPassword: ({ email, code, newPassword }) =>
    requestWithError('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ email, code, newPassword }),
    }),
};

export function subscribeAccessStream({
  onSnapshot,
  onCheckin,
  onMonitorStatus,
  onRetry,
  onPaymentNotice,
  onPaymentNoticeConfirmed,
  onPortalExerciseLogged,
  onFrequencyRequestCreated,
  onFrequencyRequestResolved,
  onError,
} = {}) {
  if (typeof window === 'undefined' || typeof EventSource === 'undefined') {
    return () => {};
  }

  const bridgeBase = resolveApiBaseForPath('/access/stream');
  const es = new EventSource(`${bridgeBase}/access/stream?gym_id=${encodeURIComponent(activeGymId)}`);

  const parseAndCall = (cb) => (event) => {
    if (!cb || !event?.data) return;
    try {
      const parsed = JSON.parse(event.data);
      cb(parsed);
    } catch {
      // ignore malformed SSE JSON frame
    }
  };

  es.addEventListener('snapshot', parseAndCall(onSnapshot));
  es.addEventListener('checkin', parseAndCall(onCheckin));
  es.addEventListener('monitor_status', parseAndCall(onMonitorStatus));
  es.addEventListener('reader_retry', parseAndCall(onRetry));
  es.addEventListener('payment_notice', parseAndCall(onPaymentNotice));
  es.addEventListener('payment_notice_confirmed', parseAndCall(onPaymentNoticeConfirmed));
  es.addEventListener('portal_exercise_logged', parseAndCall(onPortalExerciseLogged));
  es.addEventListener('frequency_request_created', parseAndCall(onFrequencyRequestCreated));
  es.addEventListener('frequency_request_resolved', parseAndCall(onFrequencyRequestResolved));
  es.onerror = (err) => {
    onError?.(err);
  };

  return () => {
    try {
      es.close();
    } catch {
      // ignore
    }
  };
}

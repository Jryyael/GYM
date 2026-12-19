import { triggerCheckinRoutineBackgroundRpc } from './syncEngine';

export const HARDWARE_BRIDGE_BASE_URL = 'http://127.0.0.1:5000';
export const HARDWARE_BRIDGE_LOCALHOST_URL = 'http://localhost:5000';
export const HARDWARE_BRIDGE_FALLBACK_URL = 'http://localhost:3000';
export const CHECKIN_BROADCAST_CHANNEL = 'jso_checkin_display';
export const JSO_CHECKIN_CHANNEL_NAME = 'jso-checkin';
export const LAST_CHECKIN_STORAGE_KEY = 'jso_last_checkin';

const STATUS_TIMEOUT_MS = 2200;
const OPEN_GATE_TIMEOUT_MS = 7000;
const CAPTURE_TIMEOUT_MS = 25000;
const VERIFY_TIMEOUT_MS = 22000;

let activeBridgeBaseUrl = HARDWARE_BRIDGE_BASE_URL;

export function isNativeWebView2() {
  try {
    return Boolean(
      typeof window !== 'undefined' &&
        window.chrome &&
        window.chrome.webview &&
        typeof window.chrome.webview.postMessage === 'function'
    );
  } catch {
    return false;
  }
}

const webViewSubscribers = new Set();
const webViewPendingRequests = new Map();
let webViewListenerAttached = false;
let latestNativeStatus = null;

function resolvePendingWebViewRequest(reqId, payload) {
  if (!reqId || !webViewPendingRequests.has(reqId)) return;
  const entry = webViewPendingRequests.get(reqId);
  webViewPendingRequests.delete(reqId);
  clearTimeout(entry.timer);
  entry.resolve(payload);
}

function handleNativeWebViewMessage(evt) {
  const raw = evt && evt.data;
  if (!raw || typeof raw !== 'object') return;
  const msgType = String(raw.type || '').trim();
  const reqId = String(raw.requestId || '').trim();

  if (msgType === 'HARDWARE_STATUS') {
    latestNativeStatus = raw;
    try {
      if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
        window.dispatchEvent(new CustomEvent('jso:hardware-status', { detail: raw }));
      }
    } catch {}
    if (reqId) resolvePendingWebViewRequest(reqId, raw);
    webViewSubscribers.forEach((sub) => {
      try {
        sub.onStatus?.(raw);
      } catch {
        // ignore subscriber errors
      }
    });
    return;
  }

  if (
    msgType === 'TURNSTILE_RESULT' ||
    msgType === 'PRINT_RESULT' ||
    msgType === 'READER_STATUS' ||
    msgType === 'RELEASE_READER_RESULT'
  ) {
    if (reqId) resolvePendingWebViewRequest(reqId, raw);
    if (msgType === 'TURNSTILE_RESULT' && raw.ok) {
      webViewSubscribers.forEach((sub) => {
        try {
          sub.onGateOpened?.(raw);
        } catch {}
      });
    } else if (msgType === 'TURNSTILE_RESULT' && !raw.ok && raw.busy) {
      webViewSubscribers.forEach((sub) => {
        try {
          sub.onError?.({
            source: 'turnstile',
            busy: true,
            port: raw.port || '',
            message: raw.message || raw.error || 'Puerto COM ocupado por otro programa.',
          });
        } catch {}
      });
    }
    return;
  }

  if (msgType === 'HARDWARE_ERROR') {
    if (reqId) resolvePendingWebViewRequest(reqId, { ok: false, error: raw.message, ...raw });
    webViewSubscribers.forEach((sub) => {
      try {
        sub.onError?.(raw);
      } catch {}
    });
    return;
  }

  if (msgType === 'FINGERPRINT_MATCH') {
    if (raw.matched && (raw.memberId || raw.member?.id)) {
      const cachedM = raw.member || {};
      const displayPayload = {
        memberId: raw.memberId || cachedM.id || '',
        nombre: raw.memberName || cachedM.name || 'Socio',
        plan: cachedM.plan || 'Mensualidad',
        diasRestantes: 0,
        status: raw.active === false ? 'denied' : 'granted',
        motivo: raw.active === false ? 'Membresía vencida' : 'Acceso concedido · Puerta abierta',
        member: cachedM,
        timestamp: Date.now(),
      };
      broadcastJsoCheckinDisplay(displayPayload, { skipNativeRelay: true });
      webViewSubscribers.forEach((sub) => {
        try {
          sub.onCheckinDisplay?.(displayPayload);
        } catch {}
      });
    }
    webViewSubscribers.forEach((sub) => {
      try {
        sub.onFingerprintMatch?.(raw);
        sub.onScan?.({
          mode: 'verify',
          matched: Boolean(raw.matched),
          verified: Boolean(raw.matched),
          gateOpened: Boolean(raw.gateOpened),
          memberId: raw.memberId || '',
          memberName: raw.memberName || '',
          member: raw.member || null,
          templateBase64: raw.templateBase64 || '',
          sample: raw.sampleBase64 || raw.templateBase64 || '',
          huellaId: raw.huellaId || '',
          fpHash: raw.fpHash || '',
          nativeMatch: true,
        });
      } catch {}
    });
    return;
  }

  if (msgType === 'CHECKIN_DISPLAY') {
    webViewSubscribers.forEach((sub) => {
      try {
        sub.onCheckinDisplay?.(raw);
      } catch {}
    });
    return;
  }

  if (msgType === 'ENROLLMENT_PROGRESS' || msgType === 'FINGERPRINT_ENROLL_PROGRESS') {
    webViewSubscribers.forEach((sub) => {
      try {
        sub.onScan?.({
          mode: 'enroll',
          type: raw.failed ? 'retry' : 'progress',
          progress: Number(raw.step) || 0,
          step: Number(raw.step) || 0,
          featuresNeeded: Number(raw.featuresNeeded) || 0,
          memberId: raw.memberId || '',
          message: raw.message || '',
        });
      } catch {}
    });
    return;
  }

  if (msgType === 'ENROLLMENT_COMPLETE' || msgType === 'ENROLLMENT_ERROR') {
    for (const [pendingId, entry] of webViewPendingRequests.entries()) {
      if (entry.kind === 'enrollment') {
        webViewPendingRequests.delete(pendingId);
        clearTimeout(entry.timer);
        entry.resolve(raw);
      }
    }
  }
}

function ensureWebViewListenerAttached() {
  if (webViewListenerAttached || !isNativeWebView2()) return;
  try {
    window.chrome.webview.addEventListener('message', handleNativeWebViewMessage);
    webViewListenerAttached = true;
  } catch {
    // ignore listener error
  }
}

if (typeof window !== 'undefined' && isNativeWebView2()) {
  ensureWebViewListenerAttached();
}

function postNativeWebViewRequest(payload, { timeoutMs = 4000, kind = 'rpc', signal } = {}) {
  if (!isNativeWebView2()) {
    return Promise.resolve({ ok: false, unreachable: true, error: 'WebView2 no disponible.' });
  }
  ensureWebViewListenerAttached();
  const requestId = `wv-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve({ ok: false, aborted: true, error: 'Operación cancelada.' });
      return;
    }
    const timer = setTimeout(() => {
      webViewPendingRequests.delete(requestId);
      resolve({ ok: false, timeout: true, error: 'Tiempo de espera agotado con host nativo.' });
    }, timeoutMs);

    const onAbort = () => {
      webViewPendingRequests.delete(requestId);
      clearTimeout(timer);
      if (kind === 'enrollment') {
        try {
          window.chrome.webview.postMessage({ type: 'CANCEL_ENROLLMENT', requestId });
        } catch {}
      }
      resolve({ ok: false, aborted: true, error: 'Operación cancelada por el usuario.' });
    };

    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }

    webViewPendingRequests.set(requestId, {
      kind,
      timer,
      resolve: (res) => {
        if (signal) signal.removeEventListener('abort', onAbort);
        resolve(res);
      },
    });

    try {
      window.chrome.webview.postMessage({ ...payload, requestId });
    } catch (err) {
      webViewPendingRequests.delete(requestId);
      clearTimeout(timer);
      resolve({ ok: false, error: err instanceof Error ? err.message : 'Error postMessage.' });
    }
  });
}

export function syncNativeMembersCache(gymId = 'default', members = []) {
  if (!isNativeWebView2()) return false;
  try {
    ensureWebViewListenerAttached();
    const compactMembers = (Array.isArray(members) ? members : []).map((m) => {
      const tpl = String(m.huellaTemplate || m.fingerprint_template || '').trim();
      const tplAlt = String(m.huellaTemplateAlt || m.fingerprint_template_alt || '').trim();
      const extraTemplates = Array.isArray(m.memberFingerprints)
        ? m.memberFingerprints
            .filter((fp) => fp && fp.fingerprint_template)
            .map((fp) => ({
              id: String(fp.id || ''),
              member_id: String(fp.member_id || m.id || ''),
              fingerprint_id: String(fp.fingerprint_id || ''),
              fingerprint_template: String(fp.fingerprint_template || '').trim(),
              finger_label: String(fp.finger_label || ''),
              updated_at: String(fp.updated_at || ''),
            }))
        : [];
      const rawFpId = String(m.fingerprint_id || m.huellaId || '').trim();
      const resolvedFpId =
        rawFpId && rawFpId.toUpperCase() !== 'ACTIVA' ? rawFpId : tpl ? String(m.id || '').trim() : '';
      return {
        id: String(m.id || ''),
        name: String(m.nombre || m.name || 'Socio'),
        phone: String(m.telefono || m.phone || ''),
        gym_id: String(m.gym_id || gymId || 'default'),
        status: String(m.status || m.estado || 'active'),
        plan: String(m.tarifaHabitual || m.plan || 'Mensualidad'),
        expiry_date: m.fechaVencimiento || m.expiry_date || '',
        expires_at: m.fechaVencimiento || m.expires_at || m.expiry_date || '',
        streak: Number(m.asistenciasTotales ?? m.streak ?? 0) || 0,
        fingerprint_id: resolvedFpId,
        fingerprint_template: tpl,
        fingerprint_template_alt: tplAlt,
        fingerprint_templates: extraTemplates,
      };
    });
    window.chrome.webview.postMessage({
      type: 'SYNC_MEMBERS_CACHE',
      gymId: String(gymId || 'default'),
      members: compactMembers,
    });
    return true;
  } catch {
    return false;
  }
}

export function syncNativeMemberTemplate({
  memberId = '',
  memberName = '',
  status = 'active',
  fingerprint_template = '',
  fingerprintId = '',
  gymId = 'default',
  slot = 'primary',
} = {}) {
  if (!isNativeWebView2() || !memberId || !fingerprint_template) return false;
  try {
    ensureWebViewListenerAttached();
    window.chrome.webview.postMessage({
      type: 'SYNC_MEMBER_TEMPLATE',
      memberId: String(memberId),
      memberName: String(memberName || ''),
      status: String(status || 'active'),
      fingerprint_template: String(fingerprint_template).trim(),
      fingerprint_id: String(fingerprintId || ''),
      fingerprintId: String(fingerprintId || ''),
      slot: String(slot || 'primary'),
      gymId: String(gymId || 'default'),
    });
    return true;
  } catch {
    return false;
  }
}

export function logNativeCheckinCloud({ memberId = '', memberName = '', gymId = 'default', method = 'fingerprint' } = {}) {
  if (!isNativeWebView2()) return false;
  try {
    window.chrome.webview.postMessage({
      type: 'LOG_CHECKIN_CLOUD',
      memberId: String(memberId || ''),
      memberName: String(memberName || 'Socio'),
      gymId: String(gymId || 'default'),
      method: String(method || 'fingerprint'),
    });
    if (memberId) {
      void triggerCheckinRoutineBackgroundRpc({
        gymId: gymId || 'default',
        memberId: String(memberId),
      }).catch(() => {});
    }
    return true;
  } catch {
    return false;
  }
}

export function deleteNativeMemberFingerprint(memberId = '') {
  if (!isNativeWebView2() || !memberId) return false;
  try {
    ensureWebViewListenerAttached();
    window.chrome.webview.postMessage({
      type: 'DELETE_MEMBER_FINGERPRINT',
      memberId: String(memberId),
    });
    return true;
  } catch {
    return false;
  }
}

export function activateNativeCheckinCooldown() {
  if (!isNativeWebView2()) return false;
  try {
    ensureWebViewListenerAttached();
    window.chrome.webview.postMessage({
      type: 'ACTIVATE_CHECKIN_COOLDOWN',
    });
    return true;
  } catch {
    return false;
  }
}

export function getLatestNativeHardwareStatus() {
  return latestNativeStatus;
}

export function notifyNativeScannerActivity() {
  if (!isNativeWebView2()) return false;
  try {
    ensureWebViewListenerAttached();
    window.chrome.webview.postMessage({ type: 'SCANNER_ACTIVITY' });
    return true;
  } catch {
    return false;
  }
}

export function getHardwareBridgeUrl() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const custom = String(window.localStorage.getItem('jso_hardware_bridge_url') || '').trim();
      if (custom && /^https?:\/\//i.test(custom)) {
        return custom.replace(/\/+$/, '');
      }
    }
  } catch {
    // Ignore storage access errors
  }
  return activeBridgeBaseUrl || HARDWARE_BRIDGE_BASE_URL;
}

export function getHardwareBridgeWsUrl() {
  const httpUrl = getHardwareBridgeUrl();
  if (/^https:\/\//i.test(httpUrl)) {
    return httpUrl.replace(/^https:\/\//i, 'wss://');
  }
  return httpUrl.replace(/^http:\/\//i, 'ws://');
}

async function fetchBridgeJson(
  path,
  { method = 'GET', body, timeoutMs = STATUS_TIMEOUT_MS, signal, baseUrlOverride } = {}
) {
  const controller = new AbortController();
  let timedOut = false;
  let onExternalAbort = null;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  if (signal) {
    if (signal.aborted) {
      clearTimeout(timer);
      return { ok: false, aborted: true, error: 'Operación cancelada por el usuario.' };
    }
    onExternalAbort = () => controller.abort();
    signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const baseUrl = baseUrlOverride || getHardwareBridgeUrl();
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || data?.ok === false) {
      return {
        ...data,
        ok: false,
        status: res.status,
        error: data?.error || data?.message || `Error del puente local (${res.status}).`,
      };
    }

    return { ok: true, ...data };
  } catch (err) {
    if (signal?.aborted) {
      return { ok: false, aborted: true, error: 'Operación cancelada por el usuario.' };
    }
    if (timedOut) {
      return {
        ok: false,
        timeout: true,
        unreachable: true,
        error: 'Tiempo de espera agotado al comunicar con el Conector PC.',
      };
    }
    return {
      ok: false,
      unreachable: true,
      error:
        err instanceof Error && err.message
          ? `Conector PC sin conexión (${err.message})`
          : 'Conector PC no detectado en http://localhost:5000 / 3000.',
    };
  } finally {
    clearTimeout(timer);
    if (signal && onExternalAbort) {
      signal.removeEventListener('abort', onExternalAbort);
    }
  }
}

/**
 * Clasifica errores comunes de apertura de puerto serial COM en Windows.
 */
export function classifyComOpenError(rawMsg = '', portName = 'COM5') {
  const raw = String(rawMsg || '').trim();
  const portLabel = String(portName || 'COM5').trim() || 'COM5';
  if (/gimnasio\.exe/i.test(raw)) {
    return raw;
  }
  if (/access is denied|acceso denegado|in use|en uso|busy|locked|ebusy|eacces|permission|ocupado|opening com|unauthorizedaccess/i.test(raw)) {
    return `Cierra el programa viejo Gimnasio.exe para liberar ${portLabel}`;
  }
  if (/file not found|cannot find|cannot open|does not exist|no existe|enoent|no such file|not found|no encontrado/i.test(raw)) {
    return 'Puerto no encontrado';
  }
  return raw || `Error en puerto ${portLabel}`;
}

async function fetchBridgeWithFallbackRoutes(routes, { method = 'POST', body, timeoutMs, signal } = {}) {
  let lastRes = null;
  for (let i = 0; i < routes.length; i++) {
    const route = routes[i];
    const reqMethod = typeof route === 'object' ? route.method : method;
    const reqPath = typeof route === 'object' ? route.path : route;
    const res = await fetchBridgeJson(reqPath, {
      method: reqMethod,
      body: reqMethod === 'GET' ? undefined : body,
      timeoutMs,
      signal,
    });
    lastRes = res;
    if (res?.ok || res?.aborted || res?.unreachable) {
      return res;
    }
    if (res?.status !== 404) {
      return res;
    }
  }
  return lastRes || { ok: false, error: 'Ruta no disponible en el conector PC.' };
}

/**
 * Consulta GET http://127.0.0.1:5000/status o /health (con respaldo a localhost:5000 y localhost:3000)
 */
export async function getBridgeStatus() {
  if (isNativeWebView2()) {
    const res = await postNativeWebViewRequest({ type: 'GET_HARDWARE_STATUS' }, { timeoutMs: 2500 });
    const src = res?.ok ? res : latestNativeStatus || {};
    const templatesCount = Number(src?.enrolledTemplatesCount) || 0;
    const lectorOn = Boolean(
      src?.fingerprintConnected ?? (templatesCount > 0 ? true : true)
    );
    const readerLabel = src?.readerLabel || 'DigitalPersona U.are.U 4500';
    const defPort = src?.detectedComPort || src?.defaultPort || 'AUTO';
    const comPorts = Array.isArray(src?.comPorts) ? src.comPorts : [];
    const printers = Array.isArray(src?.printers) ? src.printers : [];
    const physicalPrinters = Array.isArray(src?.physicalPrinters) ? src.physicalPrinters : [];
    const turnstileOn = Boolean(
      src?.turnstileConnected ?? (comPorts.length > 0)
    );
    const scannerOn = Boolean(src?.scannerConnected);
    const printerOn = Boolean(
      src?.printerConnected ?? (physicalPrinters.length > 0)
    );
    const capturingOn = Boolean(src?.capturing ?? src?.connected ?? lectorOn);
    return {
      ok: true,
      online: true,
      nativeApp: true,
      connected: lectorOn,
      capturing: capturingOn,
      fingerprintConnected: lectorOn,
      turnstileConnected: turnstileOn,
      scannerConnected: scannerOn,
      printerConnected: printerOn,
      readerLabel,
      physicalPrinters,
      defaultPort: defPort,
      detectedComPort: src?.detectedComPort || defPort,
      sdkPath: src?.sdkPath || '',
      enrolledTemplatesCount: templatesCount,
      hardware: {
        lector: {
          connected: lectorOn,
          label: readerLabel,
          status: lectorOn ? 'connected' : 'standby',
        },
        torniquete: {
          connected: turnstileOn,
          port: defPort,
          status: turnstileOn ? 'connected' : 'disconnected',
        },
        escaner: {
          connected: scannerOn,
          status: scannerOn ? 'connected' : 'disconnected',
        },
        impresora: {
          connected: printerOn,
          status: printerOn ? 'connected' : 'disconnected',
        },
      },
      comPorts,
      printers,
      biometricReaders: Array.isArray(src?.biometricReaders)
        ? src.biometricReaders
        : lectorOn
        ? [readerLabel]
        : [],
      message: 'Modo Nativo Windows activo (WebView2)',
      error: '',
    };
  }

  const probeBaseUrl = async (baseUrl, timeoutMs) => {
    let res = await fetchBridgeJson('/status', {
      method: 'GET',
      timeoutMs,
      baseUrlOverride: baseUrl,
    });
    if (!res?.ok && !res?.unreachable && res?.status === 404) {
      res = await fetchBridgeJson('/health', {
        method: 'GET',
        timeoutMs,
        baseUrlOverride: baseUrl,
      });
    }
    return res;
  };

  try {
    let data = await probeBaseUrl(HARDWARE_BRIDGE_BASE_URL, STATUS_TIMEOUT_MS);
    if (data?.ok) {
      activeBridgeBaseUrl = HARDWARE_BRIDGE_BASE_URL;
    } else if (data?.unreachable) {
      const localhostData = await probeBaseUrl(HARDWARE_BRIDGE_LOCALHOST_URL, 1400);
      if (localhostData?.ok) {
        activeBridgeBaseUrl = HARDWARE_BRIDGE_LOCALHOST_URL;
        data = localhostData;
      } else {
        const fallbackData = await probeBaseUrl(HARDWARE_BRIDGE_FALLBACK_URL, 1200);
        if (fallbackData?.ok) {
          activeBridgeBaseUrl = HARDWARE_BRIDGE_FALLBACK_URL;
          data = fallbackData;
        }
      }
    }

    const rawLector = data?.hardware?.lector;
    const lectorConnected = Boolean(
      data?.fingerprintConnected ?? (typeof rawLector === 'boolean' ? rawLector : rawLector?.connected)
    );
    const lector =
      typeof rawLector === 'boolean'
        ? {
            connected: lectorConnected,
            label: 'DigitalPersona U.are.U 4500',
            status: lectorConnected ? 'connected' : 'disconnected',
          }
        : rawLector
        ? { ...rawLector, connected: lectorConnected }
        : {
            connected: lectorConnected,
            label: 'U.are.U 4500',
            status: lectorConnected ? 'connected' : 'offline',
          };
    const rawTorniquete = data?.hardware?.torniquete;
    const resolvedDefaultPort =
      data?.defaultPort ||
      (typeof rawTorniquete === 'object' ? rawTorniquete?.port : '') ||
      data?.config?.turnstilePort ||
      'COM5';
    const torniquete =
      typeof rawTorniquete === 'boolean'
        ? {
            connected: rawTorniquete,
            port: resolvedDefaultPort,
            status: rawTorniquete ? 'connected' : 'disconnected',
          }
        : rawTorniquete
        ? { ...rawTorniquete, port: rawTorniquete.port || resolvedDefaultPort }
        : {
            connected: Array.isArray(data?.comPorts) && data.comPorts.length > 0,
            port: resolvedDefaultPort,
            status: 'offline',
          };

    return {
      ok: Boolean(data?.ok),
      online: Boolean(data?.ok),
      fingerprintConnected: lectorConnected,
      defaultPort: resolvedDefaultPort,
      hardware: { lector, torniquete },
      comPorts: Array.isArray(data?.comPorts) ? data.comPorts : [],
      printers: Array.isArray(data?.printers) ? data.printers : [],
      biometricReaders: Array.isArray(data?.biometricReaders) ? data.biometricReaders : [],
      config: data?.config || null,
      version: data?.version || '',
      message: data?.message || (data?.ok ? 'Puente local conectado.' : data?.error || ''),
      error: data?.ok ? '' : data?.error || 'Conector PC fuera de línea.',
    };
  } catch {
    return {
      ok: false,
      online: false,
      fingerprintConnected: false,
      defaultPort: 'COM5',
      comPorts: [],
      printers: [],
      biometricReaders: [],
      config: null,
      hardware: {
        lector: { connected: false, label: 'U.are.U 4500', status: 'offline' },
        torniquete: { connected: false, port: 'COM5', status: 'offline' },
      },
      message: 'Conector PC fuera de línea.',
      error: 'Conector PC fuera de línea.',
    };
  }
}

/**
 * Consulta GET http://127.0.0.1:5000/devices para autodetectar puertos COM, lectores e impresoras reales.
 */
export async function getBridgeDevices() {
  if (isNativeWebView2()) {
    const st = await getBridgeStatus();
    return {
      ok: true,
      online: true,
      nativeApp: true,
      comPorts: st.comPorts || [],
      printers: st.printers || [],
      biometricReaders: st.biometricReaders || [],
      config: null,
    };
  }
  try {
    let data = await fetchBridgeJson('/devices', {
      method: 'GET',
      timeoutMs: STATUS_TIMEOUT_MS,
    });
    if (!data?.ok && data?.unreachable) {
      const alt = await fetchBridgeJson('/devices', {
        method: 'GET',
        timeoutMs: 1400,
        baseUrlOverride:
          getHardwareBridgeUrl() === HARDWARE_BRIDGE_BASE_URL
            ? HARDWARE_BRIDGE_LOCALHOST_URL
            : HARDWARE_BRIDGE_BASE_URL,
      });
      if (alt?.ok) data = alt;
    }
    return {
      ok: Boolean(data?.ok),
      online: Boolean(data?.ok),
      comPorts: Array.isArray(data?.comPorts) ? data.comPorts : [],
      printers: Array.isArray(data?.printers) ? data.printers : [],
      biometricReaders: Array.isArray(data?.biometricReaders) ? data.biometricReaders : [],
      config: data?.config || null,
    };
  } catch {
    return {
      ok: false,
      online: false,
      comPorts: [],
      printers: [],
      biometricReaders: [],
      config: null,
    };
  }
}

/**
 * Envía POST http://127.0.0.1:5000/open-turnstile (o /open-gate) para abrir el torniquete al instante.
 */
async function dispatchTurnstileOpen(options = {}, routeOrder = ['/open-turnstile', '/turnstile/open', '/open-gate']) {
  if (isNativeWebView2()) {
    const port = options.port || 'AUTO';
    const res = await postNativeWebViewRequest(
      {
        type: 'OPEN_TURNSTILE',
        port,
        baudRate: Number(options.baudRate) || 9600,
        command: options.command || 'OPEN',
        pulseMs: Number(options.pulseMs) || 350,
      },
      { timeoutMs: OPEN_GATE_TIMEOUT_MS }
    );
    const errText = res?.ok ? '' : classifyComOpenError(res?.error || res?.message, port);
    return {
      ok: Boolean(res?.ok),
      opened: Boolean(res?.opened ?? res?.ok),
      unreachable: false,
      nativeApp: true,
      port: res?.port || port,
      message: res?.ok ? res?.message || `Torniquete abierto en ${port} ✓` : errText,
      error: errText,
    };
  }
  try {
    const body = {
      port: options.port || 'COM5',
      baudRate: Number(options.baudRate) || 9600,
      command: options.command || 'OPEN',
      pulseMs: Number(options.pulseMs) || 600,
      reason: options.reason || 'Apertura desde J$O',
    };
    const data = await fetchBridgeWithFallbackRoutes(routeOrder, {
      method: 'POST',
      body,
      timeoutMs: OPEN_GATE_TIMEOUT_MS,
    });
    const rawError = data?.error || data?.message || '';
    const cleanError = data?.ok
      ? ''
      : data?.unreachable
      ? rawError || 'Conector PC fuera de línea.'
      : classifyComOpenError(rawError, body.port);
    return {
      ok: Boolean(data?.ok),
      opened: Boolean(data?.opened ?? data?.ok),
      unreachable: Boolean(data?.unreachable),
      status: data?.status || 0,
      port: data?.port || body.port,
      hardware: data?.hardware || null,
      message: data?.ok
        ? data?.message || `Pulso enviado a ${body.port} ✓`
        : cleanError,
      error: cleanError,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error al abrir torniquete.';
    return { ok: false, opened: false, unreachable: false, port: options.port || 'COM5', message: msg, error: msg };
  }
}

/**
 * Envía POST http://127.0.0.1:5000/open-turnstile (con respaldo /turnstile/open y /open-gate).
 */
export async function openBridgeTurnstile(options = {}) {
  return dispatchTurnstileOpen(
    { reason: 'Prueba directa desde J$O', ...options },
    ['/open-turnstile', '/turnstile/open', '/open-gate']
  );
}

/**
 * Envía POST http://127.0.0.1:5000/open-turnstile (o /turnstile/open, /open-gate) para abrir el torniquete manualmente.
 */
export async function openBridgeGate(options = {}) {
  return dispatchTurnstileOpen(
    { reason: 'Apertura manual desde J$O', ...options },
    ['/open-turnstile', '/turnstile/open', '/open-gate']
  );
}

/**
 * Envía POST http://127.0.0.1:5000/fingerprint/capture (respaldo /capture-fingerprint y /capture)
 * Devuelve `data.template` en Base64 para guardar al registrar o editar un socio.
 */
export async function captureBridgeFingerprint({ memberId = '', signal } = {}) {
  if (isNativeWebView2()) {
    const res = await postNativeWebViewRequest(
      { type: 'START_ENROLLMENT', memberId: String(memberId || '') },
      { timeoutMs: 45000, kind: 'enrollment', signal }
    );
    const tpl = String(res?.templateBase64 || res?.template || '').trim();
    if (!res?.ok || tpl.length <= 20) {
      return {
        ok: false,
        aborted: Boolean(res?.aborted),
        unreachable: false,
        templateBase64: '',
        template: '',
        message: res?.error || res?.message || 'No se capturó una plantilla biométrica válida.',
        error: res?.error || 'No se capturó una plantilla biométrica válida.',
      };
    }
    return {
      ok: true,
      templateBase64: tpl,
      template: tpl,
      sample: tpl,
      huellaId: res.huellaId || `FP-${Date.now().toString().slice(-6)}`,
      fpHash: res.fpHash || '',
      format: 'DPFP_TEMPLATE',
      message: res.message || 'Huella registrada correctamente (3/3) ✓',
      error: '',
    };
  }
  try {
    const data = await fetchBridgeWithFallbackRoutes(
      [
        { method: 'POST', path: '/fingerprint/capture' },
        { method: 'POST', path: '/capture-fingerprint' },
        { method: 'GET', path: '/fingerprint/capture' },
        { method: 'POST', path: '/capture' },
      ],
      {
        body: { memberId },
        timeoutMs: CAPTURE_TIMEOUT_MS,
        signal,
      }
    );
    const tpl = String(data?.templateBase64 || data?.template || data?.sample || '').trim();
    if (!data?.ok || tpl.length <= 20) {
      return {
        ok: false,
        aborted: Boolean(data?.aborted),
        unreachable: Boolean(data?.unreachable),
        status: data?.status || 0,
        templateBase64: '',
        template: '',
        message: data?.error || data?.message || 'No se capturó ninguna huella válida.',
        error: data?.error || 'No se capturó ninguna huella válida.',
      };
    }
    return {
      ok: true,
      templateBase64: tpl,
      template: tpl,
      sample: String(data?.sample || tpl),
      huellaId: data.huellaId || `FP-${Date.now().toString().slice(-6)}`,
      fpHash: data.fpHash || '',
      format: data.format || 'DPFP_FEATURESET',
      sdkPath: data.sdkPath || '',
      hardware: data.hardware || null,
      message: data.message || 'Huella capturada correctamente ✓',
      error: '',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error al capturar huella.';
    return { ok: false, templateBase64: '', template: '', message: msg, error: msg };
  }
}

export async function captureBridgeSample({ signal } = {}) {
  try {
    const data = await fetchBridgeWithFallbackRoutes(
      [
        { method: 'POST', path: '/capture-sample' },
        { method: 'POST', path: '/fingerprint/capture' },
        { method: 'POST', path: '/capture' },
      ],
      {
        body: { mode: 'sample' },
        timeoutMs: CAPTURE_TIMEOUT_MS,
        signal,
      }
    );
    const tpl = String(data?.templateBase64 || data?.template || data?.sample || '').trim();
    if (!data?.ok || !tpl) {
      return {
        ok: false,
        aborted: Boolean(data?.aborted),
        unreachable: Boolean(data?.unreachable),
        templateBase64: '',
        template: '',
        message: data?.error || data?.message || 'No se capturó ninguna muestra.',
        error: data?.error || 'No se capturó ninguna muestra.',
      };
    }
    return {
      ok: true,
      templateBase64: tpl,
      template: tpl,
      fpHash: data.fpHash || '',
      format: data.format || 'DPFP_FEATURESET',
      message: data.message || 'Muestra capturada correctamente ✓',
      error: '',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error al capturar muestra.';
    return { ok: false, templateBase64: '', template: '', message: msg, error: msg };
  }
}

/**
 * Envía POST http://127.0.0.1:5000/fingerprint/identify (respaldo /verify-fingerprint y /fingerprint/verify)
 * Ejecuta identificación 1:N contra los socios y abre el torniquete COM5 si `openGate` y `allowed === true`.
 */
export async function identifyBridgeFingerprint({
  sample = '',
  templateBase64 = '',
  templates = [],
  openGate = true,
  port = '',
  signal,
} = {}) {
  if (isNativeWebView2() && !sample && !templateBase64) {
    const st = await getBridgeStatus();
    const active = Boolean(st?.fingerprintConnected || st?.nativeApp);
    return {
      ok: active,
      pendingNativeTouch: active,
      unreachable: !active,
      verified: false,
      matched: false,
      allowed: false,
      gateOpened: false,
      message: active
        ? 'Lector DigitalPersona U.are.U 4500 activo en Windows · Coloca el dedo en el sensor para leer huella.'
        : 'Conecta el lector DigitalPersona U.are.U 4500 por USB.',
      error: active ? '' : 'Lector U.are.U 4500 no detectado.',
    };
  }
  try {
    const cleanSample = String(sample || templateBase64 || '').trim();
    const cleanTemplates = Array.isArray(templates) ? templates.filter(Boolean) : [];
    const payload = {
      ...(cleanSample ? { sample: cleanSample, templateBase64: cleanSample } : {}),
      templates: cleanTemplates,
      sampleFormat: 'Intermediate',
      targetFalseMatchRate: 214748,
      openGate: Boolean(openGate),
      ...(port ? { port } : {}),
    };
    const data = await fetchBridgeWithFallbackRoutes(
      ['/fingerprint/identify', '/verify-fingerprint', '/fingerprint/verify'],
      {
        method: 'POST',
        body: payload,
        timeoutMs: VERIFY_TIMEOUT_MS,
        signal,
      }
    );
    const resolvedSample = String(
      data?.templateBase64 || data?.template || data?.sample || cleanSample || ''
    ).trim();
    return {
      ok: Boolean(data?.ok),
      aborted: Boolean(data?.aborted),
      timeout: Boolean(data?.timeout || data?.code === 'CAPTURE_TIMEOUT'),
      unreachable: Boolean(data?.unreachable),
      verified: Boolean(data?.verified),
      matched: Boolean(data?.matched ?? data?.verified),
      matchedId: data?.matchedId || data?.memberId || '',
      memberId: data?.memberId || data?.matchedId || '',
      huellaId: data?.huellaId || '',
      matchedIndex: typeof data?.matchedIndex === 'number' ? data.matchedIndex : -1,
      allowed: data?.allowed !== false,
      gateOpened: Boolean(data?.gateOpened),
      gateError: data?.gateError || '',
      fpHash: data?.fpHash || '',
      templateBase64: resolvedSample,
      template: resolvedSample,
      sample: resolvedSample,
      message:
        data?.message ||
        (data?.verified
          ? 'Huella verificada ✓ Torniquete abierto.'
          : data?.error || 'Huella no reconocida.'),
      error: data?.ok ? '' : data?.error || 'Error al verificar huella.',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error al verificar huella.';
    return {
      ok: false,
      timeout: false,
      verified: false,
      matched: false,
      gateOpened: false,
      templateBase64: '',
      template: '',
      sample: '',
      message: msg,
      error: msg,
    };
  }
}

export async function requestNativeReadFingerprint() {
  if (!isNativeWebView2()) {
    return { ok: false, unreachable: true, connected: false, capturing: false };
  }
  const res = await postNativeWebViewRequest(
    {
      type: 'READ_FINGERPRINT',
      sampleFormat: 'Intermediate',
      acceptedQuality: ['Good', 'Fair'],
      rejectedQuality: ['NoFinger', 'TooLight', 'TooDark'],
      targetFalseMatchRate: 214748,
    },
    { timeoutMs: 2500 }
  );
  return {
    ok: Boolean(res?.ok ?? res?.connected ?? res?.capturing),
    connected: Boolean(res?.connected ?? res?.capturing),
    capturing: Boolean(res?.capturing),
    readerBusy: Boolean(res?.readerBusy),
    readerLabel: res?.readerLabel || 'DigitalPersona U.are.U 4500',
    message: res?.message || '',
  };
}

export async function releaseAndRestartHardware({ target = 'all' } = {}) {
  if (isNativeWebView2()) {
    const res = await postNativeWebViewRequest(
      { type: 'RELEASE_AND_RESTART_READER', target },
      { timeoutMs: 12000 }
    );
    return {
      ok: Boolean(res?.ok),
      connected: Boolean(res?.connected),
      capturing: Boolean(res?.capturing),
      readerBusy: Boolean(res?.readerBusy),
      turnstileBusy: Boolean(res?.turnstileBusy),
      message:
        res?.message ||
        (res?.ok
          ? 'Lector liberado y reiniciado correctamente.'
          : res?.error || 'No se pudo liberar el hardware automáticamente.'),
    };
  }
  const data = await fetchBridgeWithFallbackRoutes(['/release-reader', '/repair'], {
    method: 'POST',
    body: { target },
    timeoutMs: 12000,
  });
  return {
    ok: Boolean(data?.ok),
    connected: Boolean(data?.status?.fingerprintConnected ?? data?.ok),
    capturing: Boolean(data?.status?.capturing ?? data?.ok),
    readerBusy: false,
    turnstileBusy: false,
    message:
      (Array.isArray(data?.actions) ? data.actions.join(' · ') : '') ||
      data?.message ||
      data?.error ||
      'Reparación ejecutada.',
  };
}

export async function verifyBridgeFingerprint(options = {}) {
  return identifyBridgeFingerprint(options);
}

/**
 * Cambia el modo del listener en segundo plano ('verify' | 'enroll').
 */
export async function setBridgeListenerMode(mode = 'verify') {
  return fetchBridgeJson('/listener-mode', {
    method: 'POST',
    body: { mode: mode === 'enroll' ? 'enroll' : 'verify' },
    timeoutMs: STATUS_TIMEOUT_MS,
  });
}

/**
 * Long-polling rápido a GET http://localhost:5000/next-scan
 */
export async function waitForBridgeNextScan({ mode = 'verify', timeoutMs = 25000, signal } = {}) {
  const qs = `?mode=${encodeURIComponent(mode)}&timeoutMs=${encodeURIComponent(timeoutMs)}`;
  return fetchBridgeJson(`/next-scan${qs}`, {
    method: 'GET',
    timeoutMs: timeoutMs + 2000,
    signal,
  });
}

/**
 * Suscripción en tiempo real a localhost:5000 (WebSocket ws://localhost:5000 + SSE /events)
 * con reconexión automática silenciosa cada 2 segundos si el lector o puente se desconecta.
 */
export function subscribeBridgeEvents({
  onScan,
  onStatus,
  onMode,
  onGateOpened,
  onCheckinDisplay,
  onFingerprintMatch,
  onReconnectState,
  onError,
} = {}) {
  if (isNativeWebView2()) {
    ensureWebViewListenerAttached();
    const entry = {
      onScan,
      onStatus,
      onMode,
      onGateOpened,
      onCheckinDisplay,
      onFingerprintMatch,
      onError,
    };
    webViewSubscribers.add(entry);
    try {
      onReconnectState?.(true);
      if (latestNativeStatus) onStatus?.(latestNativeStatus);
      window.chrome.webview.postMessage({ type: 'GET_HARDWARE_STATUS' });
    } catch {}
    return () => {
      webViewSubscribers.delete(entry);
    };
  }

  const RECONNECT_DELAY_MS = 2000;
  let ws = null;
  let es = null;
  let closed = false;
  let reconnectTimer = null;
  let sseFallbackActive = false;

  const cleanupTransport = () => {
    try {
      ws?.close();
    } catch {
      // ignore
    }
    ws = null;
    try {
      es?.close();
    } catch {
      // ignore
    }
    es = null;
    sseFallbackActive = false;
  };

  const scheduleReconnect = () => {
    if (closed || reconnectTimer) return;
    onReconnectState?.(false);
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      if (!closed) {
        connect();
      }
    }, RECONNECT_DELAY_MS);
  };

  const startSseFallback = () => {
    if (closed || sseFallbackActive || typeof EventSource === 'undefined') {
      if (!closed) scheduleReconnect();
      return;
    }
    sseFallbackActive = true;
    try {
      es = new EventSource(`${getHardwareBridgeUrl()}/events`);
      es.onopen = () => {
        if (!closed) onReconnectState?.(true);
      };
      es.addEventListener('status', (evt) => {
        if (closed) return;
        try {
          onStatus?.(JSON.parse(evt.data));
        } catch {
          // ignore
        }
      });
      es.addEventListener('mode', (evt) => {
        if (closed) return;
        try {
          onMode?.(JSON.parse(evt.data));
        } catch {
          // ignore
        }
      });
      es.addEventListener('scan', (evt) => {
        if (closed) return;
        try {
          onScan?.(JSON.parse(evt.data));
        } catch {
          // ignore
        }
      });
      es.addEventListener('gate_opened', (evt) => {
        if (closed) return;
        try {
          onGateOpened?.(JSON.parse(evt.data));
        } catch {
          // ignore
        }
      });
      es.addEventListener('checkin_display', (evt) => {
        if (closed) return;
        try {
          const parsed = JSON.parse(evt.data);
          onCheckinDisplay?.(parsed?.payload || parsed);
        } catch {
          // ignore
        }
      });
      es.onerror = (err) => {
        if (closed) return;
        onError?.(err);
        cleanupTransport();
        scheduleReconnect();
      };
    } catch (err) {
      onError?.(err);
      cleanupTransport();
      scheduleReconnect();
    }
  };

  const connect = () => {
    if (closed) return;
    cleanupTransport();
    if (typeof WebSocket !== 'undefined') {
      try {
        ws = new WebSocket(getHardwareBridgeWsUrl());
        let opened = false;
        ws.onopen = () => {
          opened = true;
          if (!closed) onReconnectState?.(true);
        };
        ws.onmessage = (evt) => {
          if (closed) return;
          try {
            const parsed = JSON.parse(evt.data);
            const kind = parsed?.event || parsed?.type;
            if (kind === 'hello' && parsed.status) {
              onStatus?.(parsed.status);
            } else if (kind === 'status') {
              onStatus?.(parsed);
            } else if (kind === 'mode') {
              onMode?.(parsed);
            } else if (kind === 'scan') {
              onScan?.(parsed);
            } else if (kind === 'gate_opened') {
              onGateOpened?.(parsed);
            } else if (kind === 'checkin_display') {
              onCheckinDisplay?.(parsed?.payload || parsed);
            }
          } catch {
            // ignore malformed frames
          }
        };
        ws.onerror = () => {
          if (closed) return;
          if (!opened) {
            try { ws?.close(); } catch {}
            ws = null;
            startSseFallback();
          }
        };
        ws.onclose = () => {
          if (closed) return;
          if (!opened) {
            startSseFallback();
          } else {
            cleanupTransport();
            scheduleReconnect();
          }
        };
        return;
      } catch {
        startSseFallback();
        return;
      }
    }
    startSseFallback();
  };

  connect();

  return () => {
    closed = true;
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    cleanupTransport();
  };
}

export async function printBridgeTicket({ printerName = '', paperWidth = '58mm', title = '', lines = [] } = {}) {
  if (isNativeWebView2()) {
    return postNativeWebViewRequest(
      { type: 'PRINT_TICKET', printerName, paperWidth, title, lines },
      { timeoutMs: 12000 }
    );
  }
  return fetchBridgeJson('/print-ticket', {
    method: 'POST',
    body: { printerName, paperWidth, title, lines },
    timeoutMs: 12000,
  });
}

/**
 * Emite el resultado de check-in hacia el 2.º monitor vía BroadcastChannel('jso_checkin_display'),
 * localStorage('jso_last_checkin') y puente WebSocket/HTTP localhost:5000.
 */
export function broadcastJsoCheckinDisplay(
  {
    memberId = '',
    nombre = '',
    foto = '',
    plan = '',
    diasRestantes = 0,
    status = 'granted',
    motivo = '',
    member = null,
    timestamp = Date.now(),
  } = {},
  { skipNativeRelay = false } = {}
) {
  const payload = {
    memberId,
    nombre,
    foto,
    plan,
    diasRestantes,
    status,
    motivo,
    ...(member ? { member } : {}),
    timestamp,
  };
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const serialized = JSON.stringify(payload);
      window.localStorage.setItem(LAST_CHECKIN_STORAGE_KEY, serialized);
      window.localStorage.setItem(JSO_CHECKIN_CHANNEL_NAME, serialized);
    }
  } catch {
    // ignore quota errors
  }
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(CHECKIN_BROADCAST_CHANNEL);
      ch.postMessage(payload);
      ch.close();
      const ch2 = new BroadcastChannel(JSO_CHECKIN_CHANNEL_NAME);
      ch2.postMessage(payload);
      ch2.close();
    }
  } catch {
    // ignore BroadcastChannel errors
  }
  try {
    if (!skipNativeRelay && isNativeWebView2()) {
      window.chrome.webview.postMessage({
        type: 'CHECKIN_DISPLAY',
        ...payload,
      });
    }
  } catch {
    // ignore WebView2 relay error
  }
  try {
    if (!isNativeWebView2() && typeof fetch !== 'undefined' && typeof window !== 'undefined') {
      fetch(`${getHardwareBridgeUrl()}/checkin-display`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }).catch(() => {});
    }
  } catch {
    // ignore unreachable local bridge
  }
  return payload;
}

export async function syncBridgeTemplates() {
  if (isNativeWebView2()) {
    const res = await postNativeWebViewRequest({ type: 'SYNC_TEMPLATES' }, { timeoutMs: 8000 });
    return {
      ok: Boolean(res?.ok),
      enrolledTemplatesCount: Number(res?.enrolledTemplatesCount) || 0,
      message: res?.message || 'Plantillas sincronizadas en memoria nativa.',
    };
  }
  return fetchBridgeWithFallbackRoutes(
    [
      { method: 'POST', path: '/sync-templates' },
      { method: 'POST', path: '/api/sync-templates' },
      { method: 'POST', path: '/reload-templates' },
    ],
    { method: 'POST', body: {}, timeoutMs: 8000 }
  );
}

const hardwareBridge = {
  HARDWARE_BRIDGE_BASE_URL,
  CHECKIN_BROADCAST_CHANNEL,
  LAST_CHECKIN_STORAGE_KEY,
  isNativeWebView2,
  syncNativeMembersCache,
  syncNativeMemberTemplate,
  syncBridgeTemplates,
  logNativeCheckinCloud,
  getHardwareBridgeUrl,
  getHardwareBridgeWsUrl,
  getBridgeStatus,
  openBridgeGate,
  captureBridgeFingerprint,
  captureBridgeSample,
  verifyBridgeFingerprint,
  setBridgeListenerMode,
  waitForBridgeNextScan,
  subscribeBridgeEvents,
  printBridgeTicket,
  broadcastJsoCheckinDisplay,
};

export default hardwareBridge;

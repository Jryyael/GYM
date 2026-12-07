export const HARDWARE_BRIDGE_BASE_URL = 'http://127.0.0.1:5000';
export const HARDWARE_BRIDGE_LOCALHOST_URL = 'http://localhost:5000';
export const HARDWARE_BRIDGE_FALLBACK_URL = 'http://localhost:3000';
export const CHECKIN_BROADCAST_CHANNEL = 'jso_checkin_display';
export const LAST_CHECKIN_STORAGE_KEY = 'jso_last_checkin';

const STATUS_TIMEOUT_MS = 2200;
const OPEN_GATE_TIMEOUT_MS = 7000;
const CAPTURE_TIMEOUT_MS = 25000;
const VERIFY_TIMEOUT_MS = 22000;

let activeBridgeBaseUrl = HARDWARE_BRIDGE_BASE_URL;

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
 * Consulta GET http://127.0.0.1:5000/status (con respaldo a localhost:5000 y localhost:3000)
 */
export async function getBridgeStatus() {
  try {
    let data = await fetchBridgeJson('/status', {
      method: 'GET',
      timeoutMs: STATUS_TIMEOUT_MS,
      baseUrlOverride: HARDWARE_BRIDGE_BASE_URL,
    });
    if (data?.ok) {
      activeBridgeBaseUrl = HARDWARE_BRIDGE_BASE_URL;
    } else if (data?.unreachable) {
      const localhostData = await fetchBridgeJson('/status', {
        method: 'GET',
        timeoutMs: 1400,
        baseUrlOverride: HARDWARE_BRIDGE_LOCALHOST_URL,
      });
      if (localhostData?.ok) {
        activeBridgeBaseUrl = HARDWARE_BRIDGE_LOCALHOST_URL;
        data = localhostData;
      } else {
        const fallbackData = await fetchBridgeJson('/status', {
          method: 'GET',
          timeoutMs: 1200,
          baseUrlOverride: HARDWARE_BRIDGE_FALLBACK_URL,
        });
        if (fallbackData?.ok) {
          activeBridgeBaseUrl = HARDWARE_BRIDGE_FALLBACK_URL;
          data = fallbackData;
        }
      }
    }

    const rawLector = data?.hardware?.lector;
    const lector =
      typeof rawLector === 'boolean'
        ? {
            connected: rawLector,
            label: 'DigitalPersona U.are.U 4500',
            status: rawLector ? 'connected' : 'disconnected',
          }
        : rawLector || {
            connected: false,
            label: 'U.are.U 4500',
            status: 'offline',
          };
    const rawTorniquete = data?.hardware?.torniquete;
    const torniquete =
      typeof rawTorniquete === 'boolean'
        ? {
            connected: rawTorniquete,
            port: 'COM5',
            status: rawTorniquete ? 'connected' : 'disconnected',
          }
        : rawTorniquete || {
            connected: false,
            port: 'COM5',
            status: 'offline',
          };

    return {
      ok: Boolean(data?.ok),
      online: Boolean(data?.ok),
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
export async function openBridgeTurnstile(options = {}) {
  try {
    const body = {
      port: options.port || 'COM5',
      baudRate: Number(options.baudRate) || 9600,
      command: options.command || 'OPEN',
      pulseMs: Number(options.pulseMs) || 600,
      reason: options.reason || 'Prueba directa desde J$O',
    };
    let data = await fetchBridgeJson('/open-turnstile', {
      method: 'POST',
      body,
      timeoutMs: OPEN_GATE_TIMEOUT_MS,
    });
    if (!data?.ok && data?.status === 404) {
      data = await fetchBridgeJson('/open-gate', {
        method: 'POST',
        body,
        timeoutMs: OPEN_GATE_TIMEOUT_MS,
      });
    }
    return {
      ok: Boolean(data?.ok),
      opened: Boolean(data?.opened ?? data?.ok),
      port: data?.port || body.port,
      message:
        data?.message ||
        (data?.ok
          ? `Pulso enviado a ${body.port} ✓`
          : data?.error || 'No se pudo abrir el torniquete.'),
      error: data?.ok ? '' : data?.error || 'No se pudo abrir el torniquete.',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error al abrir torniquete.';
    return { ok: false, opened: false, message: msg, error: msg };
  }
}

/**
 * Envía POST http://localhost:5000/open-gate para abrir el torniquete manualmente.
 */
export async function openBridgeGate(options = {}) {
  try {
    const body = {
      port: options.port || 'COM5',
      baudRate: Number(options.baudRate) || 9600,
      command: options.command || 'OPEN',
      reason: options.reason || 'Apertura manual desde J$O',
    };
    let data = await fetchBridgeJson('/open-gate', {
      method: 'POST',
      body,
      timeoutMs: OPEN_GATE_TIMEOUT_MS,
    });
    if (!data?.ok && data?.status === 404) {
      data = await fetchBridgeJson('/open-turnstile', {
        method: 'POST',
        body,
        timeoutMs: OPEN_GATE_TIMEOUT_MS,
      });
    }
    return {
      ok: Boolean(data?.ok),
      opened: Boolean(data?.opened ?? data?.ok),
      hardware: data?.hardware || null,
      message:
        data?.message ||
        (data?.ok
          ? 'Pulso enviado al torniquete (COM5) ✓'
          : data?.error || 'No se pudo abrir el torniquete.'),
      error: data?.ok ? '' : data?.error || 'No se pudo abrir el torniquete.',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error al abrir torniquete.';
    return { ok: false, opened: false, message: msg, error: msg };
  }
}

/**
 * Envía POST http://localhost:5000/capture-fingerprint (timeout 20s)
 * Devuelve `data.template` en Base64 para guardar al registrar o editar un socio.
 */
export async function captureBridgeFingerprint({ memberId = '', signal } = {}) {
  try {
    const data = await fetchBridgeJson('/capture-fingerprint', {
      method: 'POST',
      body: { memberId },
      timeoutMs: CAPTURE_TIMEOUT_MS,
      signal,
    });
    if (!data?.ok || !data?.template) {
      return {
        ok: false,
        aborted: Boolean(data?.aborted),
        unreachable: Boolean(data?.unreachable),
        template: '',
        message: data?.error || data?.message || 'No se capturó ninguna huella.',
        error: data?.error || 'No se capturó ninguna huella.',
      };
    }
    return {
      ok: true,
      template: String(data.template),
      huellaId: data.huellaId || `FP-${Date.now().toString().slice(-6)}`,
      fpHash: data.fpHash || '',
      format: data.format || 'DPFP_TEMPLATE',
      hardware: data.hardware || null,
      message: data.message || 'Huella capturada correctamente ✓',
      error: '',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error al capturar huella.';
    return { ok: false, template: '', message: msg, error: msg };
  }
}

export async function captureBridgeSample({ signal } = {}) {
  try {
    const data = await fetchBridgeJson('/capture-sample', {
      method: 'POST',
      body: {},
      timeoutMs: CAPTURE_TIMEOUT_MS,
      signal,
    });
    if (!data?.ok || !data?.template) {
      return {
        ok: false,
        aborted: Boolean(data?.aborted),
        unreachable: Boolean(data?.unreachable),
        template: '',
        message: data?.error || data?.message || 'No se capturó ninguna muestra.',
        error: data?.error || 'No se capturó ninguna muestra.',
      };
    }
    return {
      ok: true,
      template: String(data.template),
      fpHash: data.fpHash || '',
      format: data.format || 'DPFP_FEATURESET',
      message: data.message || 'Muestra capturada correctamente ✓',
      error: '',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error al capturar muestra.';
    return { ok: false, template: '', message: msg, error: msg };
  }
}

/**
 * Envía POST http://localhost:5000/verify-fingerprint con `{ sample?, templates: [...], openGate }`
 * Valida la muestra contra todos los DPFP.Template y abre el torniquete si `openGate` y `verified === true`.
 */
export async function verifyBridgeFingerprint({
  sample = '',
  templates = [],
  openGate = true,
  signal,
} = {}) {
  try {
    const cleanTemplates = Array.isArray(templates) ? templates.filter(Boolean) : [];
    const payload = {
      ...(sample ? { sample } : {}),
      templates: cleanTemplates,
      openGate: Boolean(openGate),
    };
    const data = await fetchBridgeJson('/verify-fingerprint', {
      method: 'POST',
      body: payload,
      timeoutMs: VERIFY_TIMEOUT_MS,
      signal,
    });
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
      fpHash: data?.fpHash || '',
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
      message: msg,
      error: msg,
    };
  }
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
  onReconnectState,
  onError,
} = {}) {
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

export async function printBridgeTicket({ printerName = '', title = '', lines = [] } = {}) {
  return fetchBridgeJson('/print-ticket', {
    method: 'POST',
    body: { printerName, title, lines },
    timeoutMs: 12000,
  });
}

/**
 * Emite el resultado de check-in hacia el 2.º monitor vía BroadcastChannel('jso_checkin_display'),
 * localStorage('jso_last_checkin') y puente WebSocket/HTTP localhost:5000.
 */
export function broadcastJsoCheckinDisplay({
  memberId = '',
  nombre = '',
  foto = '',
  plan = '',
  diasRestantes = 0,
  status = 'granted',
  motivo = '',
  timestamp = Date.now(),
} = {}) {
  const payload = {
    memberId,
    nombre,
    foto,
    plan,
    diasRestantes,
    status,
    motivo,
    timestamp,
  };
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(LAST_CHECKIN_STORAGE_KEY, JSON.stringify(payload));
    }
  } catch {
    // ignore quota errors
  }
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(CHECKIN_BROADCAST_CHANNEL);
      ch.postMessage(payload);
      ch.close();
    }
  } catch {
    // ignore BroadcastChannel errors
  }
  try {
    if (typeof fetch !== 'undefined' && typeof window !== 'undefined') {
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

const hardwareBridge = {
  HARDWARE_BRIDGE_BASE_URL,
  CHECKIN_BROADCAST_CHANNEL,
  LAST_CHECKIN_STORAGE_KEY,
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

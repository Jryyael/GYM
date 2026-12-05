export const HARDWARE_BRIDGE_BASE_URL = 'http://localhost:5000';

const STATUS_TIMEOUT_MS = 3000;
const OPEN_GATE_TIMEOUT_MS = 7000;
const CAPTURE_TIMEOUT_MS = 20000;
const VERIFY_TIMEOUT_MS = 22000;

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
  return HARDWARE_BRIDGE_BASE_URL;
}

async function fetchBridgeJson(path, { method = 'GET', body, timeoutMs = STATUS_TIMEOUT_MS, signal } = {}) {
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
    const res = await fetch(`${getHardwareBridgeUrl()}${path}`, {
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
        error: 'Tiempo de espera agotado al comunicar con el Conector PC (localhost:5000).',
      };
    }
    return {
      ok: false,
      unreachable: true,
      error:
        err instanceof Error && err.message
          ? `Conector PC sin conexión (${err.message})`
          : 'Conector PC no detectado en http://localhost:5000.',
    };
  } finally {
    clearTimeout(timer);
    if (signal && onExternalAbort) {
      signal.removeEventListener('abort', onExternalAbort);
    }
  }
}

/**
 * Consulta GET http://localhost:5000/status (timeout 3s)
 * Devuelve estado en vivo de `hardware.lector` (U.are.U 4500) y `hardware.torniquete` (COM5).
 */
export async function getBridgeStatus() {
  try {
    const data = await fetchBridgeJson('/status', {
      method: 'GET',
      timeoutMs: STATUS_TIMEOUT_MS,
    });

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
      version: data?.version || '',
      message: data?.message || (data?.ok ? 'Puente local conectado.' : data?.error || ''),
      error: data?.ok ? '' : data?.error || 'Conector PC fuera de línea.',
    };
  } catch {
    return {
      ok: false,
      online: false,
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
 * Envía POST http://localhost:5000/open-gate para abrir el torniquete manualmente.
 */
export async function openBridgeGate(options = {}) {
  try {
    const data = await fetchBridgeJson('/open-gate', {
      method: 'POST',
      body: {
        port: options.port || 'COM5',
        reason: options.reason || 'Apertura manual desde J$O',
      },
      timeoutMs: OPEN_GATE_TIMEOUT_MS,
    });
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
 * Envía POST http://localhost:5000/verify-fingerprint con `{ templates: [...], openGate: true }`
 * Valida la huella y abre el torniquete automáticamente si `data.verified === true`.
 */
export async function verifyBridgeFingerprint({
  templates = [],
  openGate = true,
  signal,
} = {}) {
  try {
    const cleanTemplates = Array.isArray(templates) ? templates.filter(Boolean) : [];
    const data = await fetchBridgeJson('/verify-fingerprint', {
      method: 'POST',
      body: { templates: cleanTemplates, openGate: Boolean(openGate) },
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

const hardwareBridge = {
  HARDWARE_BRIDGE_BASE_URL,
  getHardwareBridgeUrl,
  getBridgeStatus,
  openBridgeGate,
  captureBridgeFingerprint,
  captureBridgeSample,
  verifyBridgeFingerprint,
};

export default hardwareBridge;

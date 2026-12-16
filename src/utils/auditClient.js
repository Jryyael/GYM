export const SESSION_PUBLIC_IP_KEY = 'jso_session_public_ip_v1';
export const AUDIT_LOCAL_BACKUP_KEY = 'jso_audit_events_backup_v1';

let ipFetchPromise = null;
let auditCloudPublisher = null;

/** Registra un callback no bloqueante para subir eventos de auditoría a Supabase. */
export function setAuditCloudPublisher(fn) {
  auditCloudPublisher = typeof fn === 'function' ? fn : null;
}

/**
 * Obtiene la IP pública una sola vez por sesión en segundo plano (timeout 2000ms)
 * y la guarda en sessionStorage para nunca bloquear el mostrador.
 */
export async function initSessionPublicIp(force = false) {
  try {
    if (typeof window === 'undefined') return 'Offline / Local';
    const existing = window.sessionStorage?.getItem(SESSION_PUBLIC_IP_KEY);
    if (!force && existing) {
      return existing;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      window.sessionStorage?.setItem(SESSION_PUBLIC_IP_KEY, 'Offline / Local');
      return 'Offline / Local';
    }
    if (ipFetchPromise) return ipFetchPromise;

    ipFetchPromise = (async () => {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 2000) : null;
      try {
        const res = await fetch('https://api.ipify.org?format=json', {
          method: 'GET',
          signal: controller?.signal,
        });
        if (timer) clearTimeout(timer);
        if (!res?.ok) throw new Error('ip_http_error');
        const json = await res.json().catch(() => null);
        const ip = String(json?.ip || '').trim() || 'Offline / Local';
        window.sessionStorage?.setItem(SESSION_PUBLIC_IP_KEY, ip);
        return ip;
      } catch {
        if (timer) clearTimeout(timer);
        window.sessionStorage?.setItem(SESSION_PUBLIC_IP_KEY, 'Offline / Local');
        return 'Offline / Local';
      } finally {
        ipFetchPromise = null;
      }
    })();

    return await ipFetchPromise;
  } catch {
    return 'Offline / Local';
  }
}

export function getCachedSessionPublicIp() {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return 'Offline / Local';
    return window.sessionStorage.getItem(SESSION_PUBLIC_IP_KEY) || 'Offline / Local';
  } catch {
    return 'Offline / Local';
  }
}

/** Detecta dispositivo (PC o Móvil), sistema operativo y navegador desde navigator.userAgent. */
export function getClientDeviceSummary() {
  try {
    if (typeof navigator === 'undefined') return 'PC · Navegador';
    const ua = String(navigator.userAgent || '');
    const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
    const formFactor = isMobile ? 'Móvil' : 'PC';

    let os = 'Sistema';
    if (/Windows/i.test(ua)) os = 'Windows';
    else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
    else if (/Android/i.test(ua)) os = 'Android';
    else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
    else if (/Linux/i.test(ua)) os = 'Linux';

    let browser = 'Navegador';
    if (/Edg\//i.test(ua)) browser = 'Edge';
    else if (/OPR\//i.test(ua) || /Opera/i.test(ua)) browser = 'Opera';
    else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
    else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';
    else if (/Firefox\//i.test(ua)) browser = 'Firefox';

    return `${formFactor} · ${os} · ${browser}`;
  } catch {
    return 'PC · Navegador';
  }
}

export function loadLocalAuditBackup(gymId = '') {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(AUDIT_LOCAL_BACKUP_KEY);
    const list = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) return [];
    if (!gymId) return list;
    const cleanGym = String(gymId).trim();
    return list.filter((it) => {
      const itemGym = String(it?.gym_id || '').trim();
      if (!itemGym || itemGym === cleanGym) return true;
      return (
        (cleanGym === 'default' || cleanGym === 'gym-centro-01') &&
        (itemGym === 'default' || itemGym === 'gym-centro-01')
      );
    });
  } catch {
    return [];
  }
}

export function persistAuditEventBackup(entry) {
  if (!entry || typeof entry !== 'object') return;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const existing = loadLocalAuditBackup();
      const next = [entry, ...existing.filter((it) => it?.id !== entry.id)].slice(0, 150);
      window.localStorage.setItem(AUDIT_LOCAL_BACKUP_KEY, JSON.stringify(next));
    }
  } catch {
    // Non-fatal quota protection
  }
  if (auditCloudPublisher) {
    Promise.resolve()
      .then(() => auditCloudPublisher(entry))
      .catch(() => {});
  }
}

export function clearLocalAuditBackup() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(AUDIT_LOCAL_BACKUP_KEY);
    }
  } catch {
    // ignore
  }
}

const metaEnv =
  typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : {};

export const DEFAULT_SUPERADMIN_PIN = '202699';
export const DEFAULT_GYMS_PUBLIC_DOMAIN = 'gym-tau-puce.vercel.app';

export function getSuperAdminPin() {
  const raw = String(metaEnv.VITE_SUPERADMIN_PIN || DEFAULT_SUPERADMIN_PIN).trim();
  return raw || DEFAULT_SUPERADMIN_PIN;
}

export function getSuperAdminHostConfig() {
  return String(metaEnv.VITE_SUPERADMIN_HOST || '').trim().toLowerCase();
}

export function isLocalhostHostname(hostname = '') {
  const host = String(hostname || '').toLowerCase().trim().split(':')[0];
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}

export function isSuperAdminHostname(hostname = '', superAdminHostOverride = getSuperAdminHostConfig()) {
  const host = String(hostname || '').toLowerCase().trim().split(':')[0];
  if (!host) return false;
  const configured = String(superAdminHostOverride || '').toLowerCase().trim().split(':')[0];
  if (configured && host === configured) return true;
  return (
    host.startsWith('admin.') ||
    host.startsWith('supremo.') ||
    host.includes('jso-supremo')
  );
}

export function getGymsPublicBaseUrl(currentOrigin = '') {
  const configuredDomain = String(metaEnv.VITE_GYMS_PUBLIC_DOMAIN || '').trim();
  if (configuredDomain) {
    const clean = configuredDomain.replace(/\/+$/, '');
    return /^https?:\/\//i.test(clean) ? clean : `https://${clean}`;
  }
  const rawOrigin = String(currentOrigin || '').trim().replace(/\/+$/, '');
  if (rawOrigin && /^https?:\/\//i.test(rawOrigin)) {
    try {
      const u = new URL(rawOrigin);
      if (!isSuperAdminHostname(u.hostname) && !isLocalhostHostname(u.hostname)) {
        return rawOrigin;
      }
    } catch {
      // ignore invalid origin
    }
  }
  return `https://${DEFAULT_GYMS_PUBLIC_DOMAIN}`;
}

export function slugifyGymName(rawName = '') {
  const base = String(rawName || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
  return base || `gym-${Date.now().toString().slice(-4)}`;
}

export function buildGymTenantLinks(slug = 'default', currentOrigin = '') {
  const cleanSlug = String(slug || 'default').trim().toLowerCase() || 'default';
  const base = getGymsPublicBaseUrl(currentOrigin);
  if (cleanSlug === 'default') {
    return {
      adminUrl: `${base}/admin`,
      portalUrl: `${base}/mi-gym`,
    };
  }
  return {
    adminUrl: `${base}/gym/${cleanSlug}/admin`,
    portalUrl: `${base}/gym/${cleanSlug}/mi-gym`,
  };
}

/**
 * Resuelve la ruta multi-tenant y el bloqueo estricto por dominio para Admin Supremo vs Gimnasios.
 */
export function resolveTenantRoute({
  hostname = typeof window !== 'undefined' ? window.location.hostname : '',
  pathname = typeof window !== 'undefined' ? window.location.pathname : '/',
  search = typeof window !== 'undefined' ? window.location.search : '',
  superAdminHost = getSuperAdminHostConfig(),
} = {}) {
  const cleanPath = (String(pathname || '/').replace(/\/+$/, '') || '/').trim();
  const params = new URLSearchParams(search || '');
  const viewParam = String(params.get('view') || '').toLowerCase();
  const gymQuerySlug = String(params.get('gym') || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '');
  const resolvedDefaultOrQuerySlug = gymQuerySlug || 'default';

  // 1. Dominio/subdominio dedicado exclusivamente para Admin Supremo
  if (isSuperAdminHostname(hostname, superAdminHost)) {
    return {
      mode: 'superadmin',
      gymSlug: null,
      loginOnly: false,
      isSuperAdmin: true,
      redirectTo: null,
    };
  }

  // 2. Ruta privada /super-admin (protegida por correo+contraseña Supabase Auth y members.platform_role = 'super_admin')
  if (/^\/super-admin(\/.*)?$/i.test(cleanPath)) {
    return {
      mode: 'superadmin',
      gymSlug: null,
      loginOnly: false,
      isSuperAdmin: true,
      redirectTo: null,
    };
  }

  // 3. Desarrollo local: permite probar Admin Supremo únicamente entrando a /supremo
  const isLocal = isLocalhostHostname(hostname);
  if (isLocal && /^\/supremo(\/.*)?$/i.test(cleanPath)) {
    return {
      mode: 'superadmin',
      gymSlug: null,
      loginOnly: false,
      isSuperAdmin: true,
      redirectTo: null,
    };
  }

  // 4. Bloqueo absoluto de rutas heredadas de Admin Supremo en dominio público de gimnasios
  if (/^\/(supremo|jri-command|admin-master)(\/.*)?$/i.test(cleanPath)) {
    return {
      mode: 'admin',
      gymSlug: 'default',
      loginOnly: false,
      isSuperAdmin: false,
      redirectTo: '/admin',
    };
  }

  // 4. Rutas dinámicas Multi-Tenant por slug: /gym/:slug/admin, /gym/:slug/coach, /gym/:slug/mi-gym, /gym/:slug/registro y /gym/:slug/monitor
  const gymSubMatch = cleanPath.match(/^\/gym\/([a-z0-9-]+)\/(mi-gym|portal|coach|admin|monitor|registro)$/i);
  if (gymSubMatch) {
    const slug = gymSubMatch[1].toLowerCase();
    const subRoute = gymSubMatch[2].toLowerCase();
    return {
      mode:
        subRoute === 'mi-gym' || subRoute === 'portal'
          ? 'portal'
          : subRoute === 'registro'
          ? 'registro'
          : subRoute === 'coach'
          ? 'coach'
          : subRoute === 'monitor'
          ? 'monitor'
          : 'admin',
      gymSlug: slug,
      loginOnly: false,
      isSuperAdmin: false,
      redirectTo: null,
    };
  }

  const gymRootMatch = cleanPath.match(/^\/gym\/([a-z0-9-]+)$/i);
  if (gymRootMatch) {
    const slug = gymRootMatch[1].toLowerCase();
    return {
      mode:
        viewParam === 'portal'
          ? 'portal'
          : viewParam === 'registro'
          ? 'registro'
          : viewParam === 'coach'
          ? 'coach'
          : viewParam === 'monitor'
          ? 'monitor'
          : 'admin',
      gymSlug: slug,
      loginOnly: false,
      isSuperAdmin: false,
      redirectTo: null,
    };
  }

  // 5. Rutas estándar (con soporte opcional ?gym=slug)
  if (/^\/monitor$/i.test(cleanPath) || viewParam === 'monitor') {
    return {
      mode: 'monitor',
      gymSlug: resolvedDefaultOrQuerySlug,
      loginOnly: false,
      isSuperAdmin: false,
      redirectTo: null,
    };
  }

  if (/^\/(portal|mi-gym)$/i.test(cleanPath) || viewParam === 'portal') {
    return {
      mode: 'portal',
      gymSlug: resolvedDefaultOrQuerySlug,
      loginOnly: false,
      isSuperAdmin: false,
      redirectTo: null,
    };
  }

  if (/^\/registro$/i.test(cleanPath) || viewParam === 'registro') {
    return {
      mode: 'registro',
      gymSlug: resolvedDefaultOrQuerySlug,
      loginOnly: false,
      isSuperAdmin: false,
      redirectTo: null,
    };
  }

  if (/^\/coach$/i.test(cleanPath) || viewParam === 'coach') {
    return {
      mode: 'coach',
      gymSlug: resolvedDefaultOrQuerySlug,
      loginOnly: false,
      isSuperAdmin: false,
      redirectTo: null,
    };
  }

  if (/^\/login$/i.test(cleanPath)) {
    return {
      mode: 'admin',
      gymSlug: resolvedDefaultOrQuerySlug,
      loginOnly: true,
      isSuperAdmin: false,
      redirectTo: null,
    };
  }

  return {
    mode: 'admin',
    gymSlug: resolvedDefaultOrQuerySlug,
    loginOnly: false,
    isSuperAdmin: false,
    redirectTo: null,
  };
}

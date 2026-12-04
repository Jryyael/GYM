import { SUPABASE_ANON_KEY, SUPABASE_URL } from './apiClient.js';

export function isSupabaseAuthConfigured() {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

async function supabaseAuthRequest(path, { method = 'POST', body, accessToken } = {}) {
  if (!isSupabaseAuthConfigured()) {
    return null;
  }
  const res = await fetch(`${SUPABASE_URL}/auth/v1${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_ANON_KEY,
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return {
      ok: false,
      error: data?.error_description || data?.msg || data?.message || `Error HTTP ${res.status}`,
    };
  }
  return { ok: true, data };
}

export async function signInStaffWithSupabase({ email, password }) {
  const res = await supabaseAuthRequest('/token?grant_type=password', {
    method: 'POST',
    body: { email, password },
  });
  if (!res) return null;
  if (!res.ok) return res;
  const user = res.data?.user || {};
  const meta = user.user_metadata || {};
  return {
    ok: true,
    provider: 'supabase',
    token: res.data?.access_token || '',
    user: {
      id: user.id,
      email: user.email || email,
      nombre: meta.nombre || user.email || 'Usuario',
      rol: meta.rol || 'Admin',
      gym_id: meta.gym_id || 'gym-centro-01',
      nombreGym: meta.nombreGym || '',
      activo: true,
    },
  };
}

export async function signUpGymOwnerWithSupabase({ email, password, nombreGym, telefono }) {
  const res = await supabaseAuthRequest('/signup', {
    method: 'POST',
    body: {
      email,
      password,
      data: {
        nombre: `Admin ${nombreGym}`,
        nombreGym,
        telefono,
        rol: 'Admin',
      },
    },
  });
  if (!res) return null;
  if (!res.ok) return res;
  const user = res.data?.user || {};
  return {
    ok: true,
    provider: 'supabase',
    token: res.data?.access_token || '',
    confirmationRequired: !res.data?.access_token,
    user: {
      id: user.id || `SB-${Date.now().toString().slice(-5)}`,
      email: user.email || email,
      nombre: `Admin ${nombreGym}`,
      rol: 'Admin',
      gym_id: user.user_metadata?.gym_id || `gym-${Date.now().toString().slice(-5)}`,
      nombreGym,
      telefono,
      activo: true,
    },
  };
}

export async function sendPasswordRecoveryWithSupabase(email) {
  const res = await supabaseAuthRequest('/recover', {
    method: 'POST',
    body: {
      email,
      ...(typeof window !== 'undefined' ? { redirect_to: `${window.location.origin}/login` } : {}),
    },
  });
  if (!res) return null;
  if (!res.ok) return res;
  return {
    ok: true,
    provider: 'supabase',
    message: `Enviamos un enlace de recuperación a ${email}. Revisa tu bandeja de entrada o spam.`,
  };
}

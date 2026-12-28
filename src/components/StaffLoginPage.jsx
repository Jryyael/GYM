import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
} from 'lucide-react';
import { backendSync } from '../services/apiClient';
import {
  authenticateStaffLocal,
  filterCollectionByGymId,
  registerGymOwnerLocal,
  switchOperatorWithPin,
} from '../services/gymApi';
import BlackHorseLogo from './BlackHorseLogo';
import { RoleIcon } from './RoleBadge';
import {
  isSupabaseAuthConfigured,
  sendPasswordRecoveryWithSupabase,
  signInStaffWithSupabase,
  signUpGymOwnerWithSupabase,
} from '../services/supabaseAuth';
import {
  fetchCoachesFromCloud,
  getSupabaseClient,
  isSupabaseConfigured,
  resolveCanonicalGymId,
  verifyStaffPinInCloud,
} from '../services/syncEngine';
import {
  isValidEmail,
  normalizarTelefono,
  normalizeEmail,
  saveStaffSession,
} from '../utils/storage';

const OFFICIAL_STAFF_ROLES = ['Admin', 'Recepcionista', 'Coach'];
const DEFAULT_SEED_USER_IDS = new Set(['USR-ADMIN', 'USR-RECEP', 'USR-COACH']);
const BLOCKED_GYM_STATUSES = new Set([
  'suspended',
  'suspendido',
  'deleted',
  'eliminado',
  'inactive',
  'inactivo',
]);

function formatStaffRole(rol) {
  if (rol === 'Admin') return 'Admin';
  if (rol === 'Coach') return 'Coach';
  return 'Recepcionista';
}

function isSuperAdminGhostUser(u) {
  if (!u) return false;
  const uid = String(u.id || u.userId || '').trim();
  const uname = String(u.nombre || u.name || '').trim();
  return uid === 'super-admin-impersonate' || /super\s*admin\s*\(due[ñn]o\)/i.test(uname);
}

function isDefaultSeedStaffUser(u) {
  if (!u) return false;
  return DEFAULT_SEED_USER_IDS.has(String(u.id || '').trim());
}

function resolveCoachRosterRole(coachRow, activeGymObj) {
  const roleType = String(coachRow?.role_type || '').trim().toLowerCase();
  const specialty = String(coachRow?.specialty || '').trim();
  if (roleType === 'admin' || /due[ñn]o|admin/i.test(specialty)) {
    return 'Admin';
  }
  const ownerPhone = normalizarTelefono(activeGymObj?.telefono || activeGymObj?.owner_phone || '');
  const coachPhone = normalizarTelefono(coachRow?.phone || '');
  if (ownerPhone.length === 10 && ownerPhone === coachPhone) {
    return 'Admin';
  }
  if (roleType === 'receptionist' || roleType === 'recepcionista') {
    return 'Recepcionista';
  }
  return 'Coach';
}

export default function StaffLoginPage({
  gymState,
  allowMasterGymRegister = false,
  initialMode = 'login',
  onSelectGymWorkspace,
  onAuthSuccess,
}) {
  const safeInitialMode =
    allowMasterGymRegister && initialMode === 'register' ? 'register' : 'login';
  const [mode, setMode] = useState(safeInitialMode); // 'login' | 'register' (solo admin privado) | 'forgot'
  const [staffAuthMethod, setStaffAuthMethod] = useState('pin'); // 'pin' | 'email'

  const [cloudGyms, setCloudGyms] = useState([]);
  const [cloudStaffByGym, setCloudStaffByGym] = useState({});
  const [isLoadingStaff, setIsLoadingStaff] = useState(false);

  // Cargar todos los gimnasios activos desde public.gyms (+ gym_branding) en Supabase
  useEffect(() => {
    if (!isSupabaseConfigured()) return undefined;
    const client = getSupabaseClient();
    if (!client) return undefined;
    let active = true;

    Promise.all([
      client
        .from('gyms')
        .select('id, name, slug, status, owner_name, owner_phone, hardware_config, expires_at')
        .order('created_at', { ascending: false })
        .limit(200),
      client
        .from('gym_branding')
        .select('gym_id, gym_name, logo_url, logo_mobile_url, primary_color, accent_color, tagline')
        .limit(200),
    ])
      .then(([gymsRes, brandingRes]) => {
        if (!active) return;
        const brandMap = new Map();
        if (!brandingRes?.error && Array.isArray(brandingRes.data)) {
          brandingRes.data.forEach((b) => {
            const bid = resolveCanonicalGymId(b?.gym_id);
            if (bid) brandMap.set(bid, b);
          });
        }

        if (!gymsRes?.error && Array.isArray(gymsRes.data)) {
          const filtered = gymsRes.data
            .filter((row) => {
              if (!row) return false;
              const st = String(row.status || 'active').trim().toLowerCase();
              return !BLOCKED_GYM_STATUSES.has(st) && row.activo !== false && row.suspended !== true;
            })
            .map((row) => {
              const canonicalId = resolveCanonicalGymId(row.id);
              const brand = brandMap.get(canonicalId);
              const hwBrand = row.hardware_config?.brandConfig || {};
              return {
                gym_id: canonicalId,
                id: String(row.id || canonicalId),
                slug: String(row.slug || canonicalId).toLowerCase(),
                nombreGym: String(brand?.gym_name || row.name || hwBrand.nombreGym || canonicalId).trim(),
                logoUrl: String(
                  brand?.logo_url || brand?.logo_mobile_url || hwBrand.logoUrl || hwBrand.logoMobileUrl || ''
                ).trim(),
                eslogan: String(brand?.tagline || hwBrand.eslogan || '').trim(),
                brandPrimary: String(brand?.primary_color || hwBrand.brandPrimary || '#E10600').trim(),
                brandAccent: String(brand?.accent_color || hwBrand.brandAccent || '#FFFFFF').trim(),
                duenoNombre: String(row.owner_name || '').trim(),
                owner_phone: String(row.owner_phone || '').trim(),
                telefono: String(row.owner_phone || '').trim(),
                status: String(row.status || 'active').trim(),
                activo: true,
                suspended: false,
              };
            });
          if (filtered.length > 0) {
            setCloudGyms(filtered);
          }
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  const gymsList = useMemo(() => {
    const byId = new Map();
    const localList = Array.isArray(gymState?.gyms) ? gymState.gyms : [];
    const baseSource = cloudGyms.length > 0 ? cloudGyms : localList;

    baseSource.forEach((g) => {
      if (!g) return;
      const st = String(g.status || 'active').trim().toLowerCase();
      if (BLOCKED_GYM_STATUSES.has(st) || g.activo === false || g.suspended === true) return;
      const cid = resolveCanonicalGymId(g.gym_id || g.id);
      if (!byId.has(cid)) {
        byId.set(cid, {
          ...g,
          gym_id: cid,
          nombreGym: String(g.nombreGym || g.name || cid).trim(),
        });
      }
    });

    if (byId.size === 0) {
      const fallbackCid = resolveCanonicalGymId(gymState?.gymConfig?.gym_id || 'default');
      byId.set(fallbackCid, {
        gym_id: fallbackCid,
        slug: gymState?.gymConfig?.slug || fallbackCid,
        nombreGym: gymState?.gymConfig?.nombreGym || 'BLACK HORSE',
        logoUrl: gymState?.gymConfig?.logoUrl || gymState?.gymConfig?.logoMobileUrl || '',
        eslogan: gymState?.gymConfig?.eslogan || '',
        activo: true,
        suspended: false,
      });
    }

    return Array.from(byId.values());
  }, [cloudGyms, gymState?.gyms, gymState?.gymConfig]);

  const activeGymId = resolveCanonicalGymId(
    gymState?.gymConfig?.gym_id || gymsList[0]?.gym_id || 'default'
  );
  const activeGymObj =
    gymsList.find((g) => resolveCanonicalGymId(g.gym_id || g.id) === activeGymId) || gymsList[0];
  const isDefaultGym = activeGymId === 'default';

  const activeGymDisplayName =
    String(activeGymObj?.nombreGym || gymState?.gymConfig?.nombreGym || 'Panel del Gimnasio').trim() ||
    'Panel del Gimnasio';
  const activeGymLogoUrl = String(
    activeGymObj?.logoUrl || gymState?.gymConfig?.logoUrl || gymState?.gymConfig?.logoMobileUrl || ''
  ).trim();
  const activeGymBrandPrimary =
    activeGymObj?.brandPrimary || gymState?.gymConfig?.brandPrimary || '#E10600';
  const activeGymBrandAccent =
    activeGymObj?.brandAccent || gymState?.gymConfig?.brandAccent || '#FFFFFF';

  const isSelectedGymSuspended = Boolean(
    activeGymObj && (activeGymObj.activo === false || activeGymObj.suspended)
  );

  // Cargar coaches/staff activos reales del gimnasio seleccionado desde Supabase (strictCloud: true)
  useEffect(() => {
    if (!activeGymId || !isSupabaseConfigured()) return undefined;
    let active = true;
    setIsLoadingStaff(true);

    fetchCoachesFromCloud(activeGymId, { activeOnly: true, strictCloud: true })
      .then((res) => {
        if (!active) return;
        const rows = res?.ok && Array.isArray(res.coaches) ? res.coaches : [];
        setCloudStaffByGym((prev) => ({
          ...prev,
          [activeGymId]: rows,
        }));
      })
      .catch(() => {
        if (!active) return;
        setCloudStaffByGym((prev) =>
          prev[activeGymId] === undefined ? { ...prev, [activeGymId]: [] } : prev
        );
      })
      .finally(() => {
        if (active) setIsLoadingStaff(false);
      });

    return () => {
      active = false;
    };
  }, [activeGymId]);

  const staffRoster = useMemo(() => {
    const cloudRows = Array.isArray(cloudStaffByGym[activeGymId])
      ? cloudStaffByGym[activeGymId]
      : [];

    const mappedCloudStaff = cloudRows
      .filter((c) => c && c.active !== false && c.is_active !== false && !isSuperAdminGhostUser(c))
      .map((c) => ({
        id: String(c.id),
        gym_id: activeGymId,
        nombre: String(c.name || 'Coach').trim(),
        telefono: String(c.phone || '').trim(),
        email: '',
        pin: '',
        rol: resolveCoachRosterRole(c, activeGymObj),
        specialty: String(c.specialty || '').trim(),
        source: 'cloud_coach',
        activo: true,
      }));

    if (!isDefaultGym) {
      // Regla estricta: NUNCA usar DEFAULT_STAFF_USERS fuera de default / Black Horse
      const localNonSeedUsers = (gymState?.users || []).filter(
        (u) =>
          u &&
          u.activo !== false &&
          OFFICIAL_STAFF_ROLES.includes(u.rol) &&
          !isSuperAdminGhostUser(u) &&
          !isDefaultSeedStaffUser(u) &&
          resolveCanonicalGymId(u.gym_id) === activeGymId
      );

      const seenKeys = new Set();
      const combined = [];
      [...mappedCloudStaff, ...localNonSeedUsers].forEach((u) => {
        const key = normalizarTelefono(u.telefono || '') || String(u.nombre || '').toLowerCase();
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          combined.push(u);
        }
      });
      return combined;
    }

    // Sede raíz ('default'): combinar coaches reales de nube + cuentas locales oficiales sin duplicar ni Super Admin
    const scopedDefaultUsers = filterCollectionByGymId(gymState?.users || [], activeGymId).filter(
      (u) =>
        u &&
        u.activo !== false &&
        OFFICIAL_STAFF_ROLES.includes(u.rol) &&
        !isSuperAdminGhostUser(u)
    );

    const cloudNamesSet = new Set(
      mappedCloudStaff.map((c) => String(c.nombre || '').trim().toLowerCase()).filter(Boolean)
    );
    const cloudPhonesSet = new Set(
      mappedCloudStaff.map((c) => normalizarTelefono(c.telefono || '')).filter((p) => p.length === 10)
    );
    const hasCloudAdminOrRecep = mappedCloudStaff.some(
      (c) => c.rol === 'Admin' || c.rol === 'Recepcionista'
    );
    const seenIds = new Set();
    const merged = [];

    [...mappedCloudStaff, ...scopedDefaultUsers].forEach((u) => {
      if (!u || seenIds.has(u.id)) return;
      if (u.source !== 'cloud_coach') {
        if (hasCloudAdminOrRecep && isDefaultSeedStaffUser(u)) {
          return;
        }
        const uName = String(u.nombre || '').trim().toLowerCase();
        const uPhone = normalizarTelefono(u.telefono || '');
        if ((uName && cloudNamesSet.has(uName)) || (uPhone.length === 10 && cloudPhonesSet.has(uPhone))) {
          return;
        }
      }
      seenIds.add(u.id);
      merged.push(u);
    });

    return merged;
  }, [cloudStaffByGym, activeGymId, activeGymObj, isDefaultGym, gymState?.users]);

  const isCloudStaffPending =
    isSupabaseConfigured() && cloudStaffByGym[activeGymId] === undefined;
  const [selectedStaffId, setSelectedStaffId] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Esperar carga inicial de nube antes de seleccionar tarjeta para evitar que el foco salte de lado al cargar mappedCloudStaff
  useEffect(() => {
    if (isCloudStaffPending) return;
    if (staffRoster.length === 0) {
      setSelectedStaffId('');
      return;
    }
    if (!staffRoster.some((u) => u.id === selectedStaffId)) {
      setSelectedStaffId(staffRoster[0].id);
    }
  }, [staffRoster, selectedStaffId, isCloudStaffPending]);

  // Register gym fields
  const [nombreGym, setNombreGym] = useState('');
  const [telefono, setTelefono] = useState('');

  // Forgot / reset password fields
  const [resetStage, setResetStage] = useState('request'); // 'request' | 'verify'
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const supabaseEnabled = isSupabaseAuthConfigured();

  const clearFeedback = () => {
    setErrorMsg('');
    setInfoMsg('');
  };

  const handleGymSelectChange = (targetGymId) => {
    clearFeedback();
    setSelectedStaffId('');
    setPinInput('');
    const matchedGym =
      gymsList.find((g) => resolveCanonicalGymId(g.gym_id || g.id) === resolveCanonicalGymId(targetGymId)) ||
      null;
    onSelectGymWorkspace?.(targetGymId, matchedGym);
  };

  const handlePinLoginSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    clearFeedback();
    if (isSelectedGymSuspended) {
      setErrorMsg('Este gimnasio se encuentra temporalmente suspendido.');
      return;
    }
    const targetUser =
      staffRoster.find((u) => u.id === selectedStaffId) || staffRoster[0];
    const cleanPin = String(pinInput || '').replace(/\D/g, '').trim();
    if (!targetUser) {
      setErrorMsg('No hay perfil de personal seleccionado para este gimnasio.');
      return;
    }
    if (!/^\d{4}$/.test(cleanPin)) {
      setErrorMsg('Ingresa el PIN numérico de 4 dígitos.');
      return;
    }

    setIsSubmitting(true);
    try {
      let verifiedRemotely = false;
      let remoteToken = '';
      let remoteRefreshToken = '';
      let cloudSessionStatus = '';
      let effectiveTargetUser = targetUser;

      let cloudCandidate = targetUser.source === 'cloud_coach' ? targetUser : null;
      if (!cloudCandidate && isSupabaseConfigured()) {
        const cloudRows = Array.isArray(cloudStaffByGym[activeGymId])
          ? cloudStaffByGym[activeGymId]
          : [];
        const tName = String(targetUser.nombre || '').trim().toLowerCase();
        const tPhone = normalizarTelefono(targetUser.telefono || '');
        const matchedRow =
          cloudRows.find((c) => {
            if (!c || c.active === false || c.is_active === false) return false;
            const cName = String(c.name || '').trim().toLowerCase();
            const cPhone = normalizarTelefono(c.phone || '');
            return (tPhone.length === 10 && cPhone === tPhone) || (tName && cName === tName);
          }) ||
          cloudRows.find(
            (c) =>
              c &&
              c.active !== false &&
              c.is_active !== false &&
              resolveCoachRosterRole(c, activeGymObj) === targetUser.rol
          );
        if (matchedRow?.id) {
          cloudCandidate = {
            ...targetUser,
            id: String(matchedRow.id),
            nombre: String(matchedRow.name || targetUser.nombre).trim(),
            telefono: String(matchedRow.phone || targetUser.telefono).trim(),
            rol: resolveCoachRosterRole(matchedRow, activeGymObj),
            source: 'cloud_coach',
          };
        }
      }

      if (cloudCandidate) {
        const rpcRes = await verifyStaffPinInCloud({
          gymId: activeGymId,
          coachId: cloudCandidate.id,
          pin: cleanPin,
        });
        if (!rpcRes?.ok) {
          setErrorMsg(rpcRes?.message || 'PIN incorrecto. Verifica e intenta de nuevo.');
          return;
        }
        verifiedRemotely = true;
        remoteToken = String(rpcRes.token || '').trim();
        remoteRefreshToken = String(rpcRes.refreshToken || '').trim();
        cloudSessionStatus = String(rpcRes.sessionStatus || '').trim();
        if (rpcRes.coach) {
          effectiveTargetUser = {
            ...cloudCandidate,
            nombre: String(rpcRes.coach.name || cloudCandidate.nombre).trim(),
            telefono: String(rpcRes.coach.phone || cloudCandidate.telefono).trim(),
            rol: resolveCoachRosterRole(rpcRes.coach, activeGymObj),
            pin: '',
          };
        } else {
          effectiveTargetUser = cloudCandidate;
        }

        const isOnlineBrowser =
          typeof navigator === 'undefined' || navigator.onLine !== false;
        if (
          isSupabaseConfigured() &&
          isOnlineBrowser &&
          (!remoteToken || rpcRes.sessionAttached === false)
        ) {
          let attachedFallbackToken = '';
          try {
            const client = getSupabaseClient();
            const sessRes = await client?.auth?.getSession?.();
            const existingSession = sessRes?.data?.session;
            const existingRole = String(existingSession?.user?.app_metadata?.bh_role || '')
              .trim()
              .toLowerCase();
            if (existingSession?.access_token && existingRole !== 'member') {
              attachedFallbackToken = String(existingSession.access_token);
              remoteRefreshToken = String(existingSession.refresh_token || '');
            }
          } catch {
            // ignore session lookup fallback
          }
          if (!attachedFallbackToken) {
            setErrorMsg(
              `No se pudo activar la sesión cloud de Supabase Auth (${cloudSessionStatus || 'session === null'}). Verifica /api/portal-auth o inicia sesión desde la pestaña Correo.`
            );
            return;
          }
          remoteToken = attachedFallbackToken;
        }
      }

      const existingUsers = Array.isArray(gymState?.users) ? gymState.users : [];
      const mergedUsersForAuth = existingUsers.some((u) => u.id === effectiveTargetUser.id)
        ? existingUsers.map((u) => (u.id === effectiveTargetUser.id ? { ...u, ...effectiveTargetUser } : u))
        : [...existingUsers, effectiveTargetUser];
      const stateForPin = {
        ...gymState,
        users: mergedUsersForAuth,
        gymConfig: {
          ...(gymState?.gymConfig || {}),
          gym_id: activeGymId,
          ...(activeGymObj?.slug ? { slug: activeGymObj.slug } : {}),
          nombreGym: activeGymDisplayName,
        },
      };

      const res = switchOperatorWithPin(stateForPin, {
        identifier: effectiveTargetUser.telefono || effectiveTargetUser.email || effectiveTargetUser.id,
        pin: cleanPin,
        verifiedRemotely,
      });
      const loggedUser = res.user || effectiveTargetUser;

      let effectiveAuthProvider =
        effectiveTargetUser.source === 'cloud_coach'
          ? remoteToken
            ? 'supabase'
            : 'cloud_pin'
          : 'local_pin';

      if (!remoteToken && isSupabaseConfigured()) {
        try {
          const client = getSupabaseClient();
          const sessRes = await client?.auth?.getSession?.();
          const existingSession = sessRes?.data?.session;
          const existingRole = String(existingSession?.user?.app_metadata?.bh_role || '')
            .trim()
            .toLowerCase();
          if (existingSession?.access_token && existingRole !== 'member') {
            remoteToken = String(existingSession.access_token);
            remoteRefreshToken = String(existingSession.refresh_token || '');
            effectiveAuthProvider = 'supabase';
          }
        } catch {
          // ignore session lookup fallback
        }
      }

      const isOnlineBrowser =
        typeof navigator === 'undefined' || navigator.onLine !== false;
      if (!remoteToken && isSupabaseConfigured() && isOnlineBrowser) {
        setErrorMsg(
          `El perfil "${targetUser.nombre}" es solo local y no devolvió sesión de Supabase Auth (session === null). Entra primero con Correo o registra este perfil con Rol Admin en Configuración → Coaches para iniciar por PIN con acceso a los socios.`
        );
        return;
      }

      if (remoteToken && typeof window !== 'undefined' && window.localStorage) {
        try {
          window.localStorage.setItem('jso_staff_access_token', remoteToken);
        } catch {
          // ignore storage error
        }
      }

      const saved = saveStaffSession({
        userId: loggedUser.id,
        email: loggedUser.email || '',
        nombre: loggedUser.nombre,
        rol: loggedUser.rol,
        gym_id: activeGymId,
        nombreGym: activeGymDisplayName,
        token: remoteToken,
        authProvider: effectiveAuthProvider,
      });
      onAuthSuccess?.({
        session: {
          ...saved,
          ...(remoteRefreshToken ? { refreshToken: remoteRefreshToken } : {}),
        },
        user: { ...loggedUser, gym_id: activeGymId },
        gym: {
          gym_id: activeGymId,
          slug: activeGymObj?.slug || activeGymId,
          nombreGym: activeGymDisplayName,
        },
        nextState: res.state,
      });
    } catch (err) {
      setErrorMsg(err?.message || 'PIN incorrecto. Verifica e intenta de nuevo.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    clearFeedback();
    if (isSelectedGymSuspended) {
      setErrorMsg('Este gimnasio se encuentra temporalmente suspendido.');
      return;
    }

    const cleanEmail = normalizeEmail(email);
    const cleanPass = String(password || '').trim();

    if (!isValidEmail(cleanEmail)) {
      setErrorMsg('Ingresa un correo electrónico real válido (ej. dueño@gmail.com).');
      return;
    }
    if (!cleanPass) {
      setErrorMsg('Ingresa tu contraseña para continuar.');
      return;
    }

    setIsSubmitting(true);
    try {
      let authResult = null;

      if (supabaseEnabled) {
        const sbRes = await signInStaffWithSupabase({
          email: cleanEmail,
          password: cleanPass,
        });
        if (sbRes?.ok) {
          authResult = {
            user: sbRes.user,
            gym: {
              gym_id: sbRes.user.gym_id || activeGymId,
              slug: activeGymObj?.slug,
              nombreGym: sbRes.user.nombreGym || activeGymDisplayName,
            },
            token: sbRes.token,
            provider: 'supabase',
          };
        } else if (sbRes && !sbRes.ok) {
          const msg = String(sbRes.error || '');
          if (!msg.toLowerCase().includes('fetch')) {
            const backendRes = await backendSync
              .staffLogin({ email: cleanEmail, password: cleanPass })
              .catch(() => null);
            if (backendRes?.ok && backendRes.user) {
              authResult = {
                user: backendRes.user,
                gym: backendRes.gym,
                token: backendRes.token || '',
                provider: 'backend',
              };
            } else {
              try {
                const localRes = authenticateStaffLocal(gymState, {
                  email: cleanEmail,
                  password: cleanPass,
                });
                authResult = {
                  user: localRes.user,
                  gym: localRes.gym,
                  nextState: localRes.state,
                  token: '',
                  provider: 'local',
                };
              } catch {
                setErrorMsg(sbRes.error || 'Correo o contraseña incorrectos.');
                return;
              }
            }
          }
        }
      }

      let backendErrorMsg = '';
      if (!authResult) {
        const backendRes = await backendSync
          .staffLogin({ email: cleanEmail, password: cleanPass })
          .catch(() => null);
        if (backendRes?.ok && backendRes.user) {
          authResult = {
            user: backendRes.user,
            gym: backendRes.gym,
            token: backendRes.token || '',
            provider: 'backend',
          };
        } else if (
          backendRes &&
          backendRes.ok === false &&
          !backendRes.offlineForced &&
          backendRes.error?.code
        ) {
          backendErrorMsg = backendRes.error?.message || 'Correo o contraseña incorrectos.';
        }
      }

      if (!authResult) {
        try {
          const localRes = authenticateStaffLocal(gymState, {
            email: cleanEmail,
            password: cleanPass,
          });
          authResult = {
            user: localRes.user,
            gym: localRes.gym,
            nextState: localRes.state,
            token: '',
            provider: 'local',
          };
        } catch (localErr) {
          setErrorMsg(backendErrorMsg || localErr?.message || 'Correo o contraseña incorrectos.');
          return;
        }
      }

      const saved = saveStaffSession({
        userId: authResult.user.id,
        email: authResult.user.email || cleanEmail,
        nombre: authResult.user.nombre,
        rol: authResult.user.rol,
        gym_id: authResult.user.gym_id || authResult.gym?.gym_id || activeGymId,
        nombreGym: authResult.gym?.nombreGym || activeGymDisplayName,
        token: authResult.token,
        authProvider: authResult.provider,
      });

      onAuthSuccess?.({
        session: saved,
        user: authResult.user,
        gym: authResult.gym,
        nextState: authResult.nextState,
      });
    } catch (err) {
      setErrorMsg(err?.message || 'No se pudo iniciar sesión. Verifica tus credenciales.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    clearFeedback();

    const cleanGym = nombreGym.trim();
    const cleanEmail = normalizeEmail(email);
    const cleanPass = String(password || '').trim();
    const cleanPhone = normalizarTelefono(telefono);

    if (cleanGym.length < 2) {
      setErrorMsg('Ingresa el nombre de tu gimnasio (mínimo 2 caracteres).');
      return;
    }
    if (!isValidEmail(cleanEmail)) {
      setErrorMsg('Ingresa un correo electrónico real válido (ej. dueño@gmail.com).');
      return;
    }
    if (cleanPass.length < 6) {
      setErrorMsg('La contraseña debe tener al menos 6 caracteres.');
      return;
    }
    if (cleanPhone.length !== 10) {
      setErrorMsg('Ingresa un teléfono de contacto válido de 10 dígitos.');
      return;
    }

    setIsSubmitting(true);
    try {
      let regOutcome = null;

      if (supabaseEnabled) {
        const sbReg = await signUpGymOwnerWithSupabase({
          email: cleanEmail,
          password: cleanPass,
          nombreGym: cleanGym,
          telefono: cleanPhone,
        });
        if (sbReg && !sbReg.ok) {
          setErrorMsg(sbReg.error || 'No se pudo completar el registro en Supabase.');
          return;
        }
        if (sbReg?.ok) {
          if (sbReg.confirmationRequired) {
            registerGymOwnerLocal(gymState, {
              nombreGym: cleanGym,
              email: cleanEmail,
              password: cleanPass,
              telefono: cleanPhone,
              gymIdOverride: sbReg.user.gym_id,
              userIdOverride: sbReg.user.id,
            });
            setInfoMsg(
              `Cuenta creada para "${cleanGym}". Revisa ${cleanEmail} para confirmar tu correo e inicia sesión.`
            );
            setMode('login');
            return;
          }
          regOutcome = {
            user: sbReg.user,
            gym: {
              gym_id: sbReg.user.gym_id,
              nombreGym: cleanGym,
              whatsappNumero: cleanPhone,
            },
            token: sbReg.token || '',
            provider: 'supabase',
          };
        }
      }

      if (!regOutcome) {
        const backendRes = await backendSync
          .registerGymOwner({
            nombreGym: cleanGym,
            email: cleanEmail,
            password: cleanPass,
            telefono: cleanPhone,
          })
          .catch(() => null);

        if (backendRes?.ok && backendRes.user) {
          regOutcome = {
            user: backendRes.user,
            gym: backendRes.gym,
            token: backendRes.token || '',
            provider: 'backend',
          };
        } else if (
          backendRes &&
          backendRes.ok === false &&
          !backendRes.offlineForced &&
          backendRes.error?.code
        ) {
          setErrorMsg(backendRes.error?.message || 'No se pudo registrar el gimnasio.');
          return;
        }
      }

      const localReg = registerGymOwnerLocal(gymState, {
        nombreGym: cleanGym,
        email: cleanEmail,
        password: cleanPass,
        telefono: cleanPhone,
        gymIdOverride: regOutcome?.gym?.gym_id,
        userIdOverride: regOutcome?.user?.id,
      });

      const finalUser = regOutcome?.user || localReg.user;
      const finalGym = regOutcome?.gym || localReg.gym;

      const saved = saveStaffSession({
        userId: finalUser.id,
        email: cleanEmail,
        nombre: finalUser.nombre,
        rol: 'Admin',
        gym_id: finalGym.gym_id,
        nombreGym: finalGym.nombreGym,
        token: regOutcome?.token || '',
        authProvider: regOutcome?.provider || 'local',
      });

      onAuthSuccess?.({
        session: saved,
        user: finalUser,
        gym: finalGym,
        nextState: localReg.state,
      });
    } catch (err) {
      setErrorMsg(err?.message || 'Error al registrar el gimnasio.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    clearFeedback();

    const cleanEmail = normalizeEmail(email);
    if (!isValidEmail(cleanEmail)) {
      setErrorMsg('Ingresa un correo electrónico válido para enviar la recuperación.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (resetStage === 'request') {
        if (supabaseEnabled) {
          const sbRec = await sendPasswordRecoveryWithSupabase(cleanEmail);
          if (sbRec?.ok) {
            setInfoMsg(sbRec.message);
            return;
          }
          if (sbRec && !sbRec.ok) {
            setErrorMsg(sbRec.error || 'No se pudo enviar el correo de recuperación.');
            return;
          }
        }

        const apiRes = await backendSync.forgotStaffPassword(cleanEmail).catch(() => null);
        if (apiRes?.ok) {
          setInfoMsg(
            apiRes.devResetCode
              ? `${apiRes.message} (Código generado: ${apiRes.devResetCode})`
              : apiRes.message
          );
          if (apiRes.found) {
            setResetStage('verify');
            if (apiRes.devResetCode) setResetCode(apiRes.devResetCode);
          }
          return;
        }

        setInfoMsg(
          'Para restablecer tu contraseña sin correo SMTP conectado, solicita a un Administrador o usa la conexión al servidor.'
        );
      } else {
        const cleanPass = String(newPassword || '').trim();
        if (!resetCode.trim()) {
          setErrorMsg('Ingresa el código de recuperación recibido.');
          return;
        }
        if (cleanPass.length < 6) {
          setErrorMsg('La nueva contraseña debe tener mínimo 6 caracteres.');
          return;
        }
        const resetRes = await backendSync
          .resetStaffPassword({
            email: cleanEmail,
            code: resetCode.trim(),
            newPassword: cleanPass,
          })
          .catch(() => null);
        if (!resetRes?.ok) {
          setErrorMsg(resetRes?.error?.message || 'El código es inválido o expiró.');
          return;
        }
        setInfoMsg('Contraseña actualizada correctamente. Ya puedes iniciar sesión.');
        setResetStage('request');
        setResetCode('');
        setNewPassword('');
        setMode('login');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="bh-light-shell min-h-screen w-full bg-[#F8FAFC] text-[#0F172A] flex flex-col">
      <header className="w-full bg-[#09090B] border-b border-[#27272A] px-4 sm:px-6 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="w-full max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 min-h-[36px] max-w-full flex items-center gap-2.5 overflow-hidden">
            {activeGymLogoUrl ? (
              <BlackHorseLogo
                variant="auto"
                brandName={activeGymDisplayName}
                slogan=""
                logoUrl={activeGymLogoUrl}
                primaryColor={activeGymBrandPrimary}
                accentColor={activeGymBrandAccent}
                lightText
                size="sm"
                className="max-w-full"
              />
            ) : (
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  style={{ backgroundColor: activeGymBrandPrimary }}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-white font-black text-xs shrink-0"
                >
                  {activeGymDisplayName.slice(0, 2).toUpperCase()}
                </span>
                <div className="min-w-0 leading-tight">
                  <div className="text-sm font-black uppercase tracking-wider text-white truncate">
                    {activeGymDisplayName}
                  </div>
                  <div className="text-[10px] font-bold uppercase tracking-widest text-zinc-400">
                    Panel Administrativo
                  </div>
                </div>
              </div>
            )}
          </div>

          <nav
            aria-label="Selector de paneles"
            className="inline-flex rounded-xl border border-[#27272A] bg-[#18181B] p-1 gap-1 shadow-2xs shrink-0"
          >
            <a
              href="/admin"
              onClick={(e) => {
                e.preventDefault();
                if (typeof window !== 'undefined') window.location.href = '/admin';
              }}
              className="rounded-lg bg-[#E10600] px-3 py-1.5 text-xs font-extrabold text-white"
            >
              Admin
            </a>
            <a
              href="/coach"
              onClick={(e) => {
                e.preventDefault();
                if (typeof window !== 'undefined') window.location.href = '/coach';
              }}
              className="rounded-lg px-3 py-1.5 text-xs font-bold text-zinc-200 hover:bg-zinc-800 hover:text-white transition"
            >
              Coach
            </a>
            <a
              href="/mi-gym"
              onClick={(e) => {
                e.preventDefault();
                if (typeof window !== 'undefined') window.location.href = '/mi-gym';
              }}
              className="rounded-lg px-3 py-1.5 text-xs font-bold text-zinc-200 hover:bg-zinc-800 hover:text-white transition"
            >
              Portal Socios
            </a>
          </nav>
        </div>
      </header>

      {/* Main Centered Auth Container (top-anchored so async roster updates never bounce vertically) */}
      <main className="w-full max-w-2xl mx-auto flex-1 pt-6 sm:pt-10 pb-6 px-4 space-y-4">
        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-7 shadow-sm space-y-5">
          <div className="flex flex-col items-center text-center space-y-2.5">
            <div className="w-full min-h-[68px] flex items-center justify-center">
              {activeGymLogoUrl ? (
                <div className="max-w-full min-h-[60px] rounded-2xl bg-[#09090B] px-4 py-2.5 shadow-sm overflow-hidden flex items-center justify-center">
                  <BlackHorseLogo
                    variant="auto"
                    brandName={activeGymDisplayName}
                    slogan=""
                    logoUrl={activeGymLogoUrl}
                    primaryColor={activeGymBrandPrimary}
                    accentColor={activeGymBrandAccent}
                    lightText
                    size="md"
                    className="max-w-full"
                  />
                </div>
              ) : (
                <div className="h-[60px] rounded-2xl bg-[#09090B] px-5 flex items-center gap-2.5 text-white shadow-sm">
                  <span
                    style={{ backgroundColor: activeGymBrandPrimary }}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-white font-black text-xs shrink-0"
                  >
                    {activeGymDisplayName.slice(0, 2).toUpperCase()}
                  </span>
                  <span className="text-sm font-black uppercase tracking-wider truncate max-w-[220px]">
                    {activeGymDisplayName}
                  </span>
                </div>
              )}
            </div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-neutral-500">
              <ShieldCheck className="h-3.5 w-3.5" />
              {mode === 'register' && allowMasterGymRegister
                ? 'Alta Privada de Gimnasio'
                : mode === 'forgot'
                ? 'Recuperación de Cuenta'
                : 'Iniciar sesión'}
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-zinc-900">
              {mode === 'register' && allowMasterGymRegister
                ? 'Registrar Nuevo Gimnasio'
                : mode === 'forgot'
                ? '¿Olvidaste tu contraseña?'
                : `Acceso · ${activeGymDisplayName}`}
            </h1>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700 flex items-start gap-2"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {infoMsg && (
            <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{infoMsg}</span>
            </div>
          )}

          {mode === 'login' && (
            <div className="space-y-4">
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-extrabold text-neutral-950">
                    Acceso Staff · Administración, Coach y Recepción (/admin)
                  </h2>
                  <div className="inline-flex rounded-lg bg-neutral-100 p-0.5 text-[11px] font-bold">
                    <button
                      type="button"
                      onClick={() => {
                        clearFeedback();
                        setStaffAuthMethod('pin');
                      }}
                      className={`rounded-md px-2.5 py-1 cursor-pointer ${
                        staffAuthMethod === 'pin'
                          ? 'bg-white text-neutral-950 shadow-xs'
                          : 'text-neutral-600'
                      }`}
                    >
                      PIN rápido
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        clearFeedback();
                        setStaffAuthMethod('email');
                      }}
                      className={`rounded-md px-2.5 py-1 cursor-pointer ${
                        staffAuthMethod === 'email'
                          ? 'bg-white text-neutral-950 shadow-xs'
                          : 'text-neutral-600'
                      }`}
                    >
                      Correo
                    </button>
                  </div>
                </div>

                {gymsList.length > 0 && (
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-neutral-500 mb-1">
                      Gimnasio activo
                    </label>
                    <select
                      aria-label="Seleccionar gimnasio activo"
                      value={activeGymId}
                      onChange={(e) => handleGymSelectChange(e.target.value)}
                      className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs font-bold text-neutral-950 focus:border-neutral-950 focus:outline-none"
                    >
                      {gymsList.map((g) => (
                        <option key={g.gym_id} value={g.gym_id}>
                          {g.nombreGym}
                          {g.activo === false || g.suspended ? ' (Suspendido)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {isSelectedGymSuspended && (
                  <div
                    role="alert"
                    className="rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-xs font-bold text-red-800"
                  >
                    Gimnasio temporalmente suspendido. Contacta a soporte.
                  </div>
                )}

                {staffAuthMethod === 'pin' ? (
                  <form onSubmit={handlePinLoginSubmit} className="space-y-3.5">
                    <div className="min-h-[136px] max-h-64 overflow-y-auto [scrollbar-gutter:stable] pr-1 space-y-2">
                      {isCloudStaffPending || (isLoadingStaff && staffRoster.length === 0) ? (
                        <div
                          aria-label={`Cargando personal de ${activeGymDisplayName}`}
                          className="grid grid-cols-1 sm:grid-cols-3 gap-2"
                        >
                          {[0, 1, 2, 3, 4, 5].map((slot) => (
                            <div
                              key={slot}
                              className="h-[58px] rounded-xl border border-neutral-200 bg-neutral-100/80 animate-pulse"
                            />
                          ))}
                        </div>
                      ) : staffRoster.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-neutral-300 bg-neutral-50 px-3.5 py-3 text-xs text-neutral-600 text-center space-y-1">
                          <div className="font-bold text-neutral-800">
                            No hay perfiles rápidos de PIN cargados para {activeGymDisplayName}.
                          </div>
                          <div>
                            Usa la pestaña <strong>Correo</strong> o registra un entrenador/dueño en la nube.
                          </div>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          {staffRoster.map((u) => {
                            const isSelected = u.id === selectedStaffId;
                            return (
                              <button
                                key={u.id}
                                type="button"
                                onClick={() => {
                                  clearFeedback();
                                  setSelectedStaffId(u.id);
                                }}
                                className={`min-h-[58px] flex flex-col items-start justify-center gap-1 rounded-xl border p-2.5 text-left text-xs transition cursor-pointer ${
                                  isSelected
                                    ? 'border-neutral-950 bg-neutral-950 text-white shadow-xs'
                                    : 'border-neutral-200 bg-neutral-50 text-neutral-800 hover:border-neutral-950'
                                }`}
                              >
                                <div className="inline-flex items-center gap-1.5 font-extrabold w-full min-w-0">
                                  <RoleIcon rol={u.rol} className="h-3.5 w-3.5 shrink-0" />
                                  <span className="truncate">{u.nombre}</span>
                                </div>
                                <span
                                  className={`text-[10px] font-semibold truncate w-full ${
                                    isSelected ? 'text-neutral-300' : 'text-neutral-500'
                                  }`}
                                >
                                  {u.source === 'cloud_coach'
                                    ? `${u.specialty || formatStaffRole(u.rol)} · Nube`
                                    : `${formatStaffRole(u.rol)} · Solo local`}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-neutral-700 mb-1">
                        PIN de 4 dígitos
                      </label>
                      <div className="relative">
                        <KeyRound className="h-4 w-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={4}
                          value={pinInput}
                          onChange={(e) =>
                            setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))
                          }
                          placeholder="••••"
                          className="w-full rounded-xl border border-neutral-300 bg-white pl-10 pr-3.5 py-2.5 text-lg font-mono tracking-widest text-neutral-950 focus:border-neutral-950 focus:outline-none"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={isSubmitting || staffRoster.length === 0}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 text-white py-3 text-sm font-bold hover:bg-emerald-700 disabled:opacity-50 transition cursor-pointer"
                    >
                      <span>{isSubmitting ? 'Verificando PIN...' : 'Entrar al panel'}</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleLoginSubmit} className="space-y-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-neutral-700 mb-1">
                        Correo electrónico
                      </label>
                      <div className="relative">
                        <Mail className="h-4 w-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="email"
                          autoComplete="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="correo@tugimnasio.com"
                          className="w-full rounded-xl border border-neutral-300 bg-white pl-10 pr-3.5 py-2.5 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-xs font-semibold text-neutral-700">
                          Contraseña
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            clearFeedback();
                            setResetStage('request');
                            setMode('forgot');
                          }}
                          className="text-xs font-semibold text-neutral-600 hover:text-neutral-950 underline cursor-pointer"
                        >
                          Olvidé mi contraseña
                        </button>
                      </div>
                      <div className="relative">
                        <Lock className="h-4 w-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="current-password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="••••••••"
                          className="w-full rounded-xl border border-neutral-300 bg-white pl-10 pr-10 py-2.5 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-neutral-900 cursor-pointer"
                          aria-label="Mostrar u ocultar contraseña"
                        >
                          {showPassword ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 text-white py-3 text-sm font-bold hover:bg-emerald-700 disabled:opacity-50 transition cursor-pointer"
                    >
                      <span>{isSubmitting ? 'Verificando acceso...' : 'Entrar al panel'}</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>

                    {isDefaultGym && (
                      <div className="pt-2 border-t border-neutral-100 space-y-1.5">
                        <p className="text-[11px] font-semibold text-neutral-500">
                          Accesos rápidos:
                        </p>
                        <div className="grid grid-cols-3 gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              clearFeedback();
                              setEmail('admin@gymflow.mx');
                              setPassword('admin1234');
                            }}
                            className="rounded-lg border border-neutral-200 bg-neutral-50 px-2 py-1.5 text-[11px] font-bold text-neutral-800 hover:border-neutral-950 cursor-pointer"
                          >
                            Admin
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              clearFeedback();
                              setEmail('coach@gymflow.mx');
                              setPassword('coach2222');
                            }}
                            className="rounded-lg border border-neutral-200 bg-neutral-50 px-2 py-1.5 text-[11px] font-bold text-neutral-800 hover:border-neutral-950 cursor-pointer"
                          >
                            Coach
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              clearFeedback();
                              setEmail('recepcion@gymflow.mx');
                              setPassword('recep1234');
                            }}
                            className="rounded-lg border border-neutral-200 bg-neutral-50 px-2 py-1.5 text-[11px] font-bold text-neutral-800 hover:border-neutral-950 cursor-pointer"
                          >
                            Recepcionista
                          </button>
                        </div>
                      </div>
                    )}
                  </form>
                )}
              </div>
            </div>
          )}

          {mode === 'register' && allowMasterGymRegister && (
            <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Nombre del Gimnasio *
                </label>
                <div className="relative">
                  <Building2 className="h-4 w-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={nombreGym}
                    onChange={(e) => setNombreGym(e.target.value)}
                    placeholder="Ej. Body Fitness"
                    className="w-full rounded-xl border border-neutral-300 bg-white pl-10 pr-3.5 py-2.5 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Correo electrónico real *
                </label>
                <div className="relative">
                  <Mail className="h-4 w-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="dueño@gmail.com"
                    className="w-full rounded-xl border border-neutral-300 bg-white pl-10 pr-3.5 py-2.5 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Teléfono (10 dígitos) *
                </label>
                <div className="relative">
                  <Phone className="h-4 w-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    value={telefono}
                    onChange={(e) => setTelefono(e.target.value)}
                    placeholder="9711234567"
                    className="w-full rounded-xl border border-neutral-300 bg-white pl-10 pr-3.5 py-2.5 text-sm font-mono text-neutral-950 focus:border-neutral-950 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Contraseña (mín. 6 caracteres) *
                </label>
                <div className="relative">
                  <Lock className="h-4 w-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-neutral-300 bg-white pl-10 pr-10 py-2.5 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-neutral-900 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-neutral-950 text-white py-3 text-sm font-bold hover:opacity-90 disabled:opacity-50 transition cursor-pointer"
              >
                <span>{isSubmitting ? 'Creando gimnasio...' : 'Crear cuenta y entrar'}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          )}

          {mode === 'forgot' && (
            <form onSubmit={handleForgotSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                  Correo electrónico registrado
                </label>
                <div className="relative">
                  <Mail className="h-4 w-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@tugimnasio.com"
                    className="w-full rounded-xl border border-neutral-300 bg-white pl-10 pr-3.5 py-2.5 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none"
                  />
                </div>
              </div>

              {resetStage === 'verify' && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                      Código de recuperación
                    </label>
                    <div className="relative">
                      <KeyRound className="h-4 w-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={resetCode}
                        onChange={(e) => setResetCode(e.target.value)}
                        placeholder="6 dígitos"
                        className="w-full rounded-xl border border-neutral-300 bg-white pl-10 pr-3.5 py-2.5 text-sm font-mono text-neutral-950 focus:border-neutral-950 focus:outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                      Nueva contraseña
                    </label>
                    <input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Mínimo 6 caracteres"
                      className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none"
                    />
                  </div>
                </>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    clearFeedback();
                    setMode('login');
                  }}
                  className="rounded-xl border border-neutral-300 px-4 py-2.5 text-xs font-bold text-neutral-700 hover:border-neutral-950 cursor-pointer"
                >
                  Volver
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex-1 rounded-xl bg-neutral-950 text-white py-2.5 text-xs font-bold hover:opacity-90 disabled:opacity-50 transition cursor-pointer"
                >
                  {isSubmitting
                    ? 'Procesando...'
                    : resetStage === 'verify'
                    ? 'Guardar nueva contraseña'
                    : 'Enviar recuperación al correo'}
                </button>
              </div>
            </form>
          )}
        </div>
      </main>

      <footer className="text-center text-xs font-mono font-semibold text-zinc-500 px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {activeGymDisplayName} · Acceso Staff
      </footer>
    </div>
  );
}

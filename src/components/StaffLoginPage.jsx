import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Dumbbell,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { backendSync } from '../services/apiClient';
import {
  authenticateStaffLocal,
  filterCollectionByGymId,
  registerGymOwnerLocal,
  switchOperatorWithPin,
} from '../services/gymApi';
import BlackHorseLogo from './BlackHorseLogo';
import RoleBadge, { RoleIcon } from './RoleBadge';
import {
  isSupabaseAuthConfigured,
  sendPasswordRecoveryWithSupabase,
  signInStaffWithSupabase,
  signUpGymOwnerWithSupabase,
} from '../services/supabaseAuth';
import {
  isValidEmail,
  normalizarTelefono,
  normalizeEmail,
  saveStaffSession,
} from '../utils/storage';

const OFFICIAL_STAFF_ROLES = ['Admin', 'Recepcionista', 'Coach'];

function formatStaffRole(rol) {
  if (rol === 'Admin') return 'Admin';
  if (rol === 'Coach') return 'Coach';
  return 'Recepcionista';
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
  const gymsList = Array.isArray(gymState?.gyms) && gymState.gyms.length > 0
    ? gymState.gyms
    : [{ gym_id: gymState?.gymConfig?.gym_id || 'default', nombreGym: gymState?.gymConfig?.nombreGym || 'BLACK HORSE', activo: true }];
  const activeGymId = gymState?.gymConfig?.gym_id || gymsList[0]?.gym_id || 'gym-centro-01';
  const activeGymObj = gymsList.find((g) => g.gym_id === activeGymId) || gymsList[0];
  const isSelectedGymSuspended = Boolean(
    activeGymObj && (activeGymObj.activo === false || activeGymObj.suspended)
  );
  const scopedGymUsers = filterCollectionByGymId(gymState?.users || [], activeGymId);
  const staffRoster = (scopedGymUsers.length > 0 ? scopedGymUsers : gymState?.users || []).filter(
    (u, idx, arr) =>
      u?.activo !== false &&
      OFFICIAL_STAFF_ROLES.includes(u?.rol) &&
      arr.findIndex((other) => other.id === u.id) === idx
  );
  const [selectedStaffId, setSelectedStaffId] = useState(
    () => staffRoster[0]?.id || 'USR-ADMIN'
  );
  const [pinInput, setPinInput] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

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

  const handlePinLoginSubmit = (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    clearFeedback();
    if (isSelectedGymSuspended) {
      setErrorMsg('Este gimnasio se encuentra temporalmente suspendido. Contacta a J$O.');
      return;
    }
    const targetUser =
      staffRoster.find((u) => u.id === selectedStaffId) || staffRoster[0];
    const cleanPin = String(pinInput || '').replace(/\D/g, '').trim();
    if (!targetUser) {
      setErrorMsg('Selecciona un perfil de personal.');
      return;
    }
    if (!/^\d{4}$/.test(cleanPin)) {
      setErrorMsg('Ingresa el PIN numérico de 4 dígitos.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = switchOperatorWithPin(gymState, {
        identifier: targetUser.telefono || targetUser.email || targetUser.id,
        pin: cleanPin,
      });
      const loggedUser = res.user || targetUser;
      const saved = saveStaffSession({
        userId: loggedUser.id,
        email: loggedUser.email || '',
        nombre: loggedUser.nombre,
        rol: loggedUser.rol,
        gym_id: loggedUser.gym_id || gymState?.gymConfig?.gym_id || 'gym-centro-01',
        nombreGym: gymState?.gymConfig?.nombreGym || '',
        token: '',
        authProvider: 'local_pin',
      });
      onAuthSuccess?.({
        session: saved,
        user: loggedUser,
        gym: {
          gym_id: loggedUser.gym_id || gymState?.gymConfig?.gym_id || 'gym-centro-01',
          nombreGym: gymState?.gymConfig?.nombreGym || '',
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
      setErrorMsg('Este gimnasio se encuentra temporalmente suspendido. Contacta a J$O.');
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

      // 1. Try Supabase Auth first if configured
      if (supabaseEnabled) {
        const sbRes = await signInStaffWithSupabase({
          email: cleanEmail,
          password: cleanPass,
        });
        if (sbRes?.ok) {
          authResult = {
            user: sbRes.user,
            gym: {
              gym_id: sbRes.user.gym_id,
              nombreGym: sbRes.user.nombreGym || gymState?.gymConfig?.nombreGym || 'BLACK HORSE',
            },
            token: sbRes.token,
            provider: 'supabase',
          };
        } else if (sbRes && !sbRes.ok) {
          // If backend or local accounts exist, fallback smoothly or surface Supabase error
          const msg = String(sbRes.error || '');
          if (!msg.toLowerCase().includes('fetch')) {
            // Try backend/local before failing so local pilot accounts still work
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

      // 2. Try backend API `/api/auth/login` if not yet signed in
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
        } else if (backendRes && backendRes.ok === false && !backendRes.offlineForced && backendRes.error?.code) {
          backendErrorMsg = backendRes.error?.message || 'Correo o contraseña incorrectos.';
        }
      }

      // 3. Offline / local fallback against workspace state users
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
        gym_id: authResult.user.gym_id || authResult.gym?.gym_id || 'gym-centro-01',
        nombreGym: authResult.gym?.nombreGym || '',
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
            // Still provision local tenant & notify user to check inbox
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
        } else if (backendRes && backendRes.ok === false && !backendRes.offlineForced && backendRes.error?.code) {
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
    <div className="bh-light-shell min-h-screen w-full bg-[#F8FAFC] text-[#0F172A] flex flex-col justify-between">
      <header className="w-full bg-[#09090B] border-b border-[#27272A] px-4 sm:px-6 py-3">
        <div className="w-full max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <BlackHorseLogo
            variant="horizontal"
            brandName={gymState?.gymConfig?.nombreGym || 'BLACK HORSE'}
            slogan={gymState?.gymConfig?.eslogan ?? 'WE MAKE PRO ATHLETES'}
            logoUrl={gymState?.gymConfig?.logoUrl || gymState?.gymConfig?.logoMobileUrl || ''}
            primaryColor={gymState?.gymConfig?.brandPrimary || '#E10600'}
            accentColor={gymState?.gymConfig?.brandAccent || '#FFFFFF'}
            lightText
            size="md"
          />
          <nav
            aria-label="Selector de paneles"
            className="inline-flex rounded-xl border border-[#27272A] bg-[#18181B] p-1 gap-1 shadow-2xs"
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

      {/* Main Centered Auth Container */}
      <main className="w-full max-w-2xl mx-auto my-8 px-4 space-y-4">
        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-6 sm:p-7 shadow-sm space-y-5">
          <div className="flex flex-col items-center text-center space-y-2">
            <div className="rounded-2xl bg-[#09090B] px-5 py-3 shadow-sm">
              <BlackHorseLogo
                variant="horizontal"
                brandName={gymState?.gymConfig?.nombreGym || 'BLACK HORSE'}
                slogan={gymState?.gymConfig?.eslogan ?? 'WE MAKE PRO ATHLETES'}
                logoUrl={gymState?.gymConfig?.logoUrl || gymState?.gymConfig?.logoMobileUrl || ''}
                accentColor={gymState?.gymConfig?.brandAccent || '#E10600'}
                lightText
                size="md"
              />
            </div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-neutral-500">
              <ShieldCheck className="h-3.5 w-3.5" />
              {mode === 'register' && allowMasterGymRegister
                ? 'Alta Privada de Gimnasio'
                : mode === 'forgot'
                ? 'Recuperación de Cuenta'
                : 'Iniciar sesión'}
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-white">
              {mode === 'register' && allowMasterGymRegister
                ? 'Registrar Nuevo Gimnasio'
                : mode === 'forgot'
                ? '¿Olvidaste tu contraseña?'
                : `Acceso · ${gymState?.gymConfig?.nombreGym || 'BLACK HORSE'}`}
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
              {/* Acceso exclusivo Staff: Administración, Coach y Recepción (/admin) */}
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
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
                      onChange={(e) => {
                        clearFeedback();
                        onSelectGymWorkspace?.(e.target.value);
                      }}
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
                    Gimnasio temporalmente suspendido. Contacta al administrador de J$O.
                  </div>
                )}

                {staffAuthMethod === 'pin' ? (
                  <form onSubmit={handlePinLoginSubmit} className="space-y-3.5">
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
                            className={`flex flex-col items-start gap-1 rounded-xl border p-2.5 text-left text-xs transition cursor-pointer ${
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
                              className={`text-[10px] font-semibold ${
                                isSelected ? 'text-neutral-300' : 'text-neutral-500'
                              }`}
                            >
                              {formatStaffRole(u.rol)}
                            </span>
                          </button>
                        );
                      })}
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
                      disabled={isSubmitting}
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
                          placeholder="admin@gymflow.mx"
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

                    <div className="pt-2 border-t border-neutral-100 space-y-1.5">
                      <p className="text-[11px] font-semibold text-neutral-500">
                        Accesos de prueba rápida:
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
                    placeholder="Ej. Black Horse Sport Gym"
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

      <footer className="text-center text-xs font-mono font-semibold text-zinc-500">
        {gymState?.gymConfig?.nombreGym || 'BLACK HORSE'} · {gymState?.gymConfig?.eslogan || 'WE MAKE PRO ATHLETES'}
      </footer>
    </div>
  );
}

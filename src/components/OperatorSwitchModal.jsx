import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  KeyRound,
  Lock,
  LogOut,
  Phone,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import RoleBadge, { RoleIcon } from './RoleBadge';

const OFFICIAL_ROLES = ['Admin', 'Recepcionista', 'Coach'];

function formatOfficialRole(rol) {
  if (rol === 'Admin') return 'Admin';
  if (rol === 'Coach') return 'Coach';
  return 'Recepcionista';
}

export default function OperatorSwitchModal({
  gymConfig,
  users = [],
  activeUser,
  onUnlockOperator,
  onLogoutGymAccount,
  onClose,
}) {
  const [identifier, setIdentifier] = useState('');
  const [pin, setPin] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const pinInputRef = useRef(null);

  const activeStaff = (users || []).filter((u, idx, arr) => {
    if (u?.activo === false || !OFFICIAL_ROLES.includes(u?.rol)) return false;
    const cleanName = String(u?.nombre || '').trim().toLowerCase();
    if (/^recepci[oó]n\s*[\/·-]\s*trabajador$/i.test(cleanName)) return false;
    return arr.findIndex((other) => other.id === u.id) === idx;
  });

  useEffect(() => {
    if (!onClose) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorMsg('');

    const cleanId = String(identifier ?? '').trim();
    const cleanPin = String(pin ?? '').replace(/\D/g, '').trim();
    if (!cleanId) {
      setErrorMsg('Ingresa el número de teléfono, correo o nombre del operador.');
      return;
    }
    if (!/^\d{4}$/.test(cleanPin)) {
      setErrorMsg('Ingresa un PIN numérico de 4 dígitos.');
      return;
    }

    setIsSubmitting(true);
    try {
      const ok = onUnlockOperator?.({ identifier: cleanId, pin: cleanPin });
      if (ok === false) {
        setErrorMsg('Operador o PIN incorrecto. Verifica tus datos.');
      } else {
        setPin('');
      }
    } catch (err) {
      setErrorMsg(err?.message || 'No se pudo validar el operador y PIN.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Cambio de Operador y Turno"
      onClick={() => onClose?.()}
      className="fixed inset-0 z-50 bg-neutral-950/80 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white text-neutral-950 shadow-2xl overflow-hidden"
      >
        <div className="bg-neutral-950 text-white px-6 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
              <Lock className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                {gymConfig?.nombreGym || 'BLACK HORSE'} · Terminal Bloqueada
              </p>
              <h2 className="text-base font-extrabold truncate">
                Ingreso de Operador / Nuevo Turno
              </h2>
            </div>
          </div>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar modal"
              title="Cerrar (Esc)"
              className="rounded-lg p-1.5 text-neutral-400 hover:bg-white/10 hover:text-white transition cursor-pointer shrink-0"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-600">
            <span>Elige tu perfil o ingresa teléfono y PIN de 4 dígitos.</span>
            {activeUser?.nombre ? (
              <span className="inline-flex items-center gap-1.5 font-semibold text-neutral-800">
                <span>Último:</span>
                <RoleBadge nombre={activeUser.nombre} rol={activeUser.rol} />
              </span>
            ) : null}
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

          {/* Quick 3 Official Staff Cards (fills phone automatically and focuses 4-digit PIN) */}
          {activeStaff.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                Seleccionar trabajador del gimnasio
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {activeStaff.map((u) => {
                  const pickValue = String(u?.telefono || u?.email || u?.nombre || '');
                  const isPicked = Boolean(pickValue && identifier === pickValue);
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => {
                        setIdentifier(pickValue);
                        setErrorMsg('');
                        setTimeout(() => pinInputRef.current?.focus(), 0);
                      }}
                      className={`flex flex-col items-start gap-1 rounded-xl border p-2.5 text-left text-xs transition cursor-pointer ${
                        isPicked
                          ? 'border-neutral-950 bg-neutral-950 text-white shadow-xs'
                          : 'border-neutral-200 bg-neutral-50 text-neutral-800 hover:border-neutral-950'
                      }`}
                    >
                      <div className="inline-flex items-center gap-1.5 font-extrabold w-full min-w-0">
                        <RoleIcon rol={u.rol} className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{u?.nombre || 'Operador'}</span>
                      </div>
                      <div
                        className={`text-[11px] font-semibold truncate w-full ${
                          isPicked ? 'text-neutral-300' : 'text-neutral-500'
                        }`}
                      >
                        {formatOfficialRole(u.rol)}
                      </div>
                      {u?.telefono && (
                        <div
                          className={`text-[10px] font-mono ${
                            isPicked ? 'text-emerald-300' : 'text-neutral-500'
                          }`}
                        >
                          {u.telefono}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
              Teléfono (10 dígitos) o Usuario
            </label>
            <div className="relative">
              <Phone className="h-4 w-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                autoFocus
                value={identifier ?? ''}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="Ej. 9711000001 o usuario"
                className="w-full rounded-xl border border-neutral-300 bg-white pl-10 pr-3.5 py-2.5 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
              PIN de 4 dígitos
            </label>
            <div className="relative">
              <KeyRound className="h-4 w-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                ref={pinInputRef}
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={pin ?? ''}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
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
            <UserCheck className="h-4 w-4" />
            <span>{isSubmitting ? 'Verificando PIN...' : 'Recibir Turno y Desbloquear'}</span>
          </button>

          {onLogoutGymAccount && (
            <div className="pt-2 border-t border-neutral-100 flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1 text-neutral-500">
                <ShieldCheck className="h-3.5 w-3.5" />
                Vinculado a {gymConfig?.gym_id || 'gym-centro-01'}
              </span>
              <button
                type="button"
                onClick={onLogoutGymAccount}
                className="inline-flex items-center gap-1 font-semibold text-neutral-600 hover:text-red-700 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Cambiar cuenta del gym</span>
              </button>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}

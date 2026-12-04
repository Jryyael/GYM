import React from 'react';
import { Crown, Dumbbell, Headset } from 'lucide-react';

export function normalizeRoleKey(rawRol) {
  const low = String(rawRol || '').trim().toLowerCase();
  if (low === 'admin' || low === 'dueño / admin' || low === 'dueno / admin') return 'Admin';
  if (low === 'coach' || low === 'entrenador') return 'Coach';
  return 'Recepcionista';
}

export function getRoleDisplayLabel(rawRol) {
  const key = normalizeRoleKey(rawRol);
  if (key === 'Admin') return 'Dueño / Admin';
  if (key === 'Coach') return 'Coach';
  return 'Recepcionista';
}

export function RoleIcon({ rol, className = 'h-3.5 w-3.5 shrink-0' }) {
  const key = normalizeRoleKey(rol);
  if (key === 'Admin') {
    return <Crown className={`${className} text-amber-500`} aria-hidden="true" />;
  }
  if (key === 'Coach') {
    return <Dumbbell className={`${className} text-emerald-600`} aria-hidden="true" />;
  }
  return <Headset className={`${className} text-sky-600`} aria-hidden="true" />;
}

export default function RoleBadge({
  nombre,
  rol,
  showRoleText = true,
  className = '',
  iconClassName = 'h-3.5 w-3.5 shrink-0',
}) {
  const roleLabel = getRoleDisplayLabel(rol);
  return (
    <span className={`inline-flex items-center gap-1.5 min-w-0 ${className}`}>
      <RoleIcon rol={rol} className={iconClassName} />
      {nombre ? <span className="truncate font-bold">{nombre}</span> : null}
      {showRoleText ? <span className="opacity-75 font-semibold">({roleLabel})</span> : null}
    </span>
  );
}

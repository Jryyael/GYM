import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Dumbbell,
  KeyRound,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  X,
} from 'lucide-react';
import { compressCoachAvatarJpeg } from '../utils/avatarCompress';
import { uploadCoachAvatarToStorageAndCloud } from '../services/syncEngine';
import { normalizarTelefono } from '../utils/storage';

const SPECIALTY_SUGGESTIONS = [
  'Hipertrofia, Fuerza y Recomposición',
  'Acondicionamiento Deportivo y Fuerza',
  'Pérdida de grasa / Recomposición',
  'Fuerza y Powerlifting',
  'Glúteo y Pierna',
];

function generate4DigitPin() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

export default function CoachesManagerSection({
  gymId = 'default',
  coaches = [],
  memberRoutines = null,
  theme,
  onSaveCoach,
  onToggleCoachActive,
  onRefreshCoaches,
}) {
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [specialty, setSpecialty] = useState('Hipertrofia, Fuerza y Recomposición');
  const [roleType, setRoleType] = useState('coach');
  const [canSellPos, setCanSellPos] = useState(false);
  const [canManageStock, setCanManageStock] = useState(false);
  const [pin, setPin] = useState(() => generate4DigitPin());
  const [activeField, setActiveField] = useState(true);
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [togglingId, setTogglingId] = useState('');
  const [uploadingAvatarCoachId, setUploadingAvatarCoachId] = useState('');
  const [editingAvatarUrl, setEditingAvatarUrl] = useState('');
  const adminAvatarInputRef = useRef(null);
  const avatarTargetCoachRef = useRef(null);

  const handleAdminCoachAvatarPick = async (file) => {
    const targetCoach = avatarTargetCoachRef.current;
    avatarTargetCoachRef.current = null;
    if (!file || !targetCoach?.id || uploadingAvatarCoachId) return;
    setFormError('');
    setFormSuccess('');
    setUploadingAvatarCoachId(targetCoach.id);
    try {
      const compressed = await compressCoachAvatarJpeg(file, {
        maxDim: 500,
        initialQuality: 0.8,
        maxBytes: 100 * 1024,
      });
      const res = await uploadCoachAvatarToStorageAndCloud({
        blobOrFile: compressed,
        coachId: targetCoach.id,
        coachName: targetCoach.name || '',
        gymId: targetCoach.gym_id || 'default',
      });
      if (!res?.ok || !(res.photoUrl || res.avatarUrl)) {
        setFormError(res?.message || 'No se pudo subir la foto del coach.');
        return;
      }
      setFormSuccess(`Foto de ${targetCoach.name || 'coach'} actualizada en la nube ✓`);
      if (onRefreshCoaches) {
        await onRefreshCoaches();
      }
    } catch (err) {
      setFormError(err?.message || 'Error subiendo la foto del coach.');
    } finally {
      setUploadingAvatarCoachId('');
    }
  };

  const handleLoadFromCloud = async () => {
    if (!onRefreshCoaches || isRefreshing) return;
    setIsRefreshing(true);
    try {
      const res = await onRefreshCoaches();
      if (res && res.ok === false && res.message) {
        setFormError(res.message);
      }
    } finally {
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    handleLoadFromCloud();
  }, []);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setPhone('');
    setSpecialty('Hipertrofia, Fuerza y Recomposición');
    setRoleType('coach');
    setCanSellPos(false);
    setCanManageStock(false);
    setPin(generate4DigitPin());
    setActiveField(true);
    setEditingAvatarUrl('');
    setFormError('');
  };

  const openNewForm = () => {
    resetForm();
    setFormSuccess('');
    setShowForm(true);
  };

  const openEditForm = (coach) => {
    const isAct = coach.active !== undefined ? Boolean(coach.active) : coach.is_active !== false;
    const cleanPhone = normalizarTelefono(coach.phone || '');
    setEditingId(coach.id);
    setName(coach.name || '');
    setPhone(cleanPhone);
    setSpecialty(coach.specialty || 'Hipertrofia, Fuerza y Recomposición');
    const rawRole = String(coach.role_type || 'coach').trim().toLowerCase();
    const rType =
      rawRole === 'admin'
        ? 'admin'
        : rawRole === 'receptionist' || rawRole === 'recepcionista'
        ? 'receptionist'
        : 'coach';
    setRoleType(rType);
    setCanSellPos(Boolean(coach.can_sell_pos ?? (rType === 'receptionist' || rType === 'admin')));
    setCanManageStock(Boolean(coach.can_manage_stock ?? (rType === 'admin')));
    setPin('');
    setActiveField(isAct);
    setEditingAvatarUrl(String(coach.photo_url || coach.avatar_url || '').trim());
    setFormError('');
    setFormSuccess('');
    setShowForm(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSaving) return;
    setFormError('');
    setFormSuccess('');
    const cleanName = String(name || '').trim();
    const cleanPhone = normalizarTelefono(phone || '');
    if (!cleanName) {
      setFormError('Ingresa el nombre del coach.');
      return;
    }
    if (!cleanPhone || cleanPhone.length < 10) {
      setFormError('Ingresa un WhatsApp válido de 10 dígitos.');
      return;
    }
    const rawPinDigits = String(pin || '').replace(/\D/g, '').trim();
    if (rawPinDigits && !/^\d{4}$/.test(rawPinDigits)) {
      setFormError('El PIN debe tener exactamente 4 dígitos numéricos.');
      return;
    }
    const cleanPin = editingId
      ? rawPinDigits
      : rawPinDigits || cleanPhone.slice(-4);
    if (!editingId) {
      setPin(cleanPin);
    }

    setIsSaving(true);
    try {
      const normalizedGymId =
        String(gymId || '').trim() === 'gym-centro-01' || !String(gymId || '').trim()
          ? 'default'
          : String(gymId).trim();
      const effectiveCanSellPos = roleType === 'admin' ? true : canSellPos;
      const effectiveCanManageStock = roleType === 'admin' ? true : canManageStock;
      const res = await onSaveCoach?.({
        id: editingId || undefined,
        gym_id: normalizedGymId,
        name: cleanName,
        phone: cleanPhone,
        specialty: String(specialty || (roleType === 'admin' ? 'Administración General' : 'General')).trim(),
        role_type: roleType,
        can_sell_pos: effectiveCanSellPos,
        can_manage_stock: effectiveCanManageStock,
        pin: cleanPin,
        active: activeField,
        is_active: activeField,
        ...(editingAvatarUrl ? { photo_url: editingAvatarUrl, avatar_url: editingAvatarUrl } : {}),
      });

      if (res && res.ok === false) {
        setFormError(res.message || 'Supabase rechazó el guardado del coach.');
        return;
      }

      setFormSuccess(
        roleType === 'admin'
          ? 'Perfil Admin guardado en Supabase ✓ (listo para entrar con PIN en /admin)'
          : res?.message || 'Coach actualizado en la nube'
      );
      setShowForm(false);
      resetForm();
    } catch (err) {
      setFormError(err?.message || 'No se pudo guardar el coach.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggle = async (coachId) => {
    if (!onToggleCoachActive || togglingId) return;
    setFormError('');
    setFormSuccess('');
    setTogglingId(coachId);
    try {
      const res = await onToggleCoachActive(coachId);
      if (res && res.ok === false) {
        setFormError(res.message || 'No se pudo actualizar el estado en Supabase.');
      } else {
        setFormSuccess(res?.message || 'Coach actualizado en la nube');
      }
    } catch (err) {
      setFormError(err?.message || 'Error actualizando estado en Supabase.');
    } finally {
      setTogglingId('');
    }
  };

  const visibleCoaches = (Array.isArray(coaches) ? coaches : []).filter((c) => {
    if (!c) return false;
    const rt = String(c.role_type || 'coach').trim().toLowerCase();
    return rt === 'coach' || !c.role_type;
  });

  const activeCount = visibleCoaches.filter(
    (c) => (c.active !== undefined ? Boolean(c.active) : c.is_active !== false)
  ).length;

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white text-zinc-900 p-5 sm:p-6 shadow-sm space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded bg-red-50 border border-red-200 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#E10600]">
            EQUIPO DE COACHES
          </div>
          <h1 className="text-lg sm:text-xl font-black text-zinc-900 mt-1">
            Coaches del Gimnasio ({activeCount} activos / {visibleCoaches.length} total)
          </h1>
          <p className="text-xs text-zinc-600">
            Entrenadores y rutinas vinculadas. Los permisos de Caja y Recepción se gestionan aparte en{' '}
            <strong className="text-zinc-800">Ajustes &gt; Personal y Roles</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onRefreshCoaches && (
            <button
              type="button"
              disabled={isRefreshing}
              onClick={handleLoadFromCloud}
              className="whitespace-nowrap inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-bold text-zinc-700 hover:border-zinc-400 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              {isRefreshing ? 'Cargando...' : 'Actualizar lista'}
            </button>
          )}

          <button
            type="button"
            onClick={openNewForm}
            className="whitespace-nowrap inline-flex items-center gap-1.5 rounded-xl bg-[#E10600] px-4 py-2 text-xs font-extrabold text-white hover:brightness-110 cursor-pointer shadow-sm"
          >
            <Plus className="h-4 w-4" />
            Agregar Coach
          </button>
        </div>
      </div>

      {formError && !showForm && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-700">
          {formError}
        </div>
      )}

      {formSuccess && (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-700">
          {formSuccess}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-zinc-200 bg-slate-50 p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-black text-zinc-900">
              {editingId ? 'Editar Coach' : 'Nuevo Coach'}
            </h2>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                resetForm();
              }}
              className="rounded-lg p-1 text-zinc-500 hover:bg-zinc-200 hover:text-zinc-900 cursor-pointer"
              aria-label="Cerrar formulario de coach"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {formError && (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label className="block text-xs font-bold text-zinc-700 mb-1">
                Nombre completo *
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej. Osvaldo Sánchez"
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder-zinc-400 focus:border-[#E10600] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-zinc-700 mb-1">
                Teléfono WhatsApp (10 dígitos) *
              </label>
              <input
                type="tel"
                maxLength={14}
                value={phone}
                onChange={(e) => {
                  const val = e.target.value.replace(/[^\d\s+-]/g, '');
                  setPhone(val);
                  if (!editingId) {
                    const digits = normalizarTelefono(val);
                    if (digits.length >= 4) {
                      setPin(digits.slice(-4));
                    }
                  }
                }}
                placeholder="9711234567"
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm font-mono text-zinc-900 placeholder-zinc-400 focus:border-[#E10600] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-zinc-700 mb-1">
                Especialidad
              </label>
              <input
                type="text"
                list="jso-coach-specialties"
                value={specialty}
                onChange={(e) => setSpecialty(e.target.value)}
                placeholder="Hipertrofia y Fuerza"
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder-zinc-400 focus:border-[#E10600] focus:outline-none"
              />
              <datalist id="jso-coach-specialties">
                {SPECIALTY_SUGGESTIONS.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-bold text-zinc-700 mb-1">
                {editingId ? 'PIN de acceso (opcional)' : 'PIN de 4 dígitos (auto últimos 4)'}
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder={
                    editingId
                      ? 'Dejar vacío para mantener PIN actual'
                      : normalizarTelefono(phone).length >= 4
                      ? normalizarTelefono(phone).slice(-4)
                      : '1234'
                  }
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm font-mono font-bold text-zinc-900 placeholder-zinc-400 focus:border-[#E10600] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-zinc-700 mb-1">
                Estado
              </label>
              <button
                type="button"
                onClick={() => setActiveField((prev) => !prev)}
                className={`w-full rounded-xl border px-3 py-2 text-sm font-extrabold transition cursor-pointer ${
                  activeField
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                    : 'border-zinc-300 bg-white text-zinc-600'
                }`}
              >
                {activeField ? 'Activo' : 'Inactivo'}
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-[11px] font-semibold text-zinc-600">
            Los accesos de Caja, POS e Inventario se administran desde <strong className="text-zinc-900">Ajustes &gt; Personal y Roles</strong>.
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                resetForm();
              }}
              className="rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-700 hover:border-zinc-400 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#E10600] px-4 py-2 text-xs font-extrabold text-white hover:brightness-110 disabled:opacity-50 cursor-pointer shadow-sm"
            >
              <Check className="h-3.5 w-3.5" />
              {isSaving ? 'Guardando...' : 'Guardar'}
            </button>
          </div>
        </form>
      )}

      {visibleCoaches.length === 0 ? (
        <div className="rounded-2xl border border-zinc-200 bg-slate-50 p-8 text-center text-sm text-zinc-600">
          No hay coaches registrados aún. Usa &ldquo;Agregar Coach&rdquo; para dar de alta al primero.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          <input
            ref={adminAvatarInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) handleAdminCoachAvatarPick(f);
            }}
          />
          {visibleCoaches.map((c) => {
            const isActive = c.active !== undefined ? Boolean(c.active) : c.is_active !== false;
            const busy = togglingId === c.id;
            const uploadingAvatar = uploadingAvatarCoachId === c.id;
            const rawPhoneDigits = String(c.phone || '').replace(/\D/g, '');
            const hasValidPhone = Boolean(rawPhoneDigits) && !/^0+$/.test(rawPhoneDigits);
            const hasSavedPin =
              Boolean(c.has_pin) ||
              Boolean(c.pin_hash) ||
              String(c.pin || '').replace(/\D/g, '').length >= 4;
            const hasRoutinesPool = Array.isArray(memberRoutines);
            const cId = String(c.id || '').trim();
            const cNameNorm = String(c.name || '').trim().toLowerCase();
            const linkedRoutinesCount = hasRoutinesPool
              ? memberRoutines.filter((r) => {
                  if (!r) return false;
                  const rCoachId = String(r.coach_id || '').trim();
                  if (rCoachId && cId && rCoachId === cId) return true;
                  const rCoachName = String(r.coach_name || r.assigned_by_name || '')
                    .trim()
                    .toLowerCase();
                  return Boolean(!rCoachId && cNameNorm && rCoachName && rCoachName === cNameNorm);
                }).length
              : 0;
            return (
              <div
                key={c.id}
                className={`rounded-2xl border p-4 space-y-3 transition ${
                  isActive
                    ? 'border-zinc-200 bg-slate-50/70 shadow-sm'
                    : 'border-zinc-200 bg-slate-100 opacity-70'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <button
                      type="button"
                      disabled={uploadingAvatar}
                      onClick={() => {
                        avatarTargetCoachRef.current = c;
                        adminAvatarInputRef.current?.click();
                      }}
                      title="Subir o cambiar foto de perfil"
                      className="relative h-11 w-11 rounded-full bg-white border border-zinc-200 flex items-center justify-center shrink-0 overflow-hidden cursor-pointer hover:border-[#E10600] transition disabled:opacity-60"
                    >
                      {(c.photo_url || c.avatar_url) ? (
                        <img
                          src={c.photo_url || c.avatar_url}
                          alt={c.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Dumbbell className="h-4 w-4 text-[#E10600]" />
                      )}
                      <span className="absolute bottom-0 right-0 h-4 w-4 rounded-tl-md bg-zinc-900/90 text-white flex items-center justify-center">
                        {uploadingAvatar ? (
                          <RefreshCw className="h-2.5 w-2.5 animate-spin" />
                        ) : (
                          <Camera className="h-2.5 w-2.5" />
                        )}
                      </span>
                    </button>
                    <div className="min-w-0">
                      <h3 className="text-sm sm:text-base font-black text-zinc-900 truncate">
                        {c.name}
                      </h3>
                      <p className="text-xs text-zinc-600 mt-0.5 truncate">
                        {c.specialty || 'Entrenador General'}
                      </p>
                    <div className="mt-1 flex flex-wrap items-center gap-1">
                      <span className="rounded-md bg-white border border-zinc-200 px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-zinc-700">
                        {String(c.role_type || 'coach').toLowerCase() === 'admin'
                          ? 'Admin'
                          : String(c.role_type || 'coach').toLowerCase() === 'receptionist'
                          ? 'Recepcionista'
                          : 'Coach'}
                      </span>
                      {Boolean(c.can_sell_pos) && (
                        <span className="rounded-md bg-red-50 border border-red-200 px-1.5 py-0.5 text-[10px] font-bold text-[#E10600]">
                          POS
                        </span>
                      )}
                      {Boolean(c.can_manage_stock) && (
                        <span className="rounded-md bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                          Stock
                        </span>
                      )}
                    </div>
                  </div>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    disabled={busy}
                    aria-checked={isActive}
                    onClick={() => handleToggle(c.id)}
                    className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-extrabold transition cursor-pointer disabled:opacity-50 ${
                      isActive
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                        : 'border-zinc-200 bg-white text-zinc-600 hover:border-zinc-400'
                    }`}
                  >
                    {busy ? '...' : isActive ? 'Activo' : 'Inactivo'}
                  </button>
                </div>

                <div className="rounded-xl border border-zinc-200 bg-white px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span
                    className={`inline-flex items-center gap-1 ${
                      hasValidPhone
                        ? 'font-mono font-semibold text-zinc-800'
                        : 'text-zinc-400 italic font-medium'
                    }`}
                  >
                    <Phone className="h-3.5 w-3.5 text-zinc-400" />
                    {hasValidPhone ? c.phone : 'Sin teléfono'}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {hasRoutinesPool && (
                      <span
                        title="Rutinas vinculadas a este coach"
                        className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-slate-50 px-2 py-0.5 text-[11px] font-bold text-zinc-700"
                      >
                        <Dumbbell className="h-3 w-3 text-[#E10600]" />
                        {linkedRoutinesCount} {linkedRoutinesCount === 1 ? 'rutina' : 'rutinas'}
                      </span>
                    )}
                    {hasSavedPin ? (
                      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-extrabold text-emerald-700">
                        <KeyRound className="h-3 w-3 text-emerald-600" />
                        PIN activo ••••
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-extrabold text-amber-800">
                        <KeyRound className="h-3 w-3 text-amber-600" />
                        Sin PIN
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => openEditForm(c)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs font-bold text-zinc-900 hover:border-zinc-400 hover:bg-slate-50 cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Editar
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleToggle(c.id)}
                    className="rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:border-zinc-400 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                  >
                    {busy ? 'Guardando...' : isActive ? 'Desactivar' : 'Activar'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

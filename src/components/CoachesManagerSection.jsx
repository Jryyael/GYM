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
  coaches = [],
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
    const autoPin = cleanPhone.length >= 4 ? cleanPhone.slice(-4) : String(coach.pin || '').slice(0, 4);
    setEditingId(coach.id);
    setName(coach.name || '');
    setPhone(cleanPhone);
    setSpecialty(coach.specialty || 'Hipertrofia, Fuerza y Recomposición');
    const rType = String(coach.role_type || 'coach').toLowerCase() === 'receptionist' ? 'receptionist' : 'coach';
    setRoleType(rType);
    setCanSellPos(Boolean(coach.can_sell_pos ?? (rType === 'receptionist')));
    setCanManageStock(Boolean(coach.can_manage_stock ?? false));
    setPin(autoPin || generate4DigitPin());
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
    const cleanPin = cleanPhone.slice(-4);
    setPin(cleanPin);

    setIsSaving(true);
    try {
      const res = await onSaveCoach?.({
        id: editingId || undefined,
        name: cleanName,
        phone: cleanPhone,
        specialty: String(specialty || 'General').trim(),
        role_type: roleType,
        can_sell_pos: canSellPos,
        can_manage_stock: canManageStock,
        pin: cleanPin,
        active: activeField,
        is_active: activeField,
        ...(editingAvatarUrl ? { photo_url: editingAvatarUrl, avatar_url: editingAvatarUrl } : {}),
      });

      if (res && res.ok === false) {
        setFormError(res.message || 'Supabase rechazó el guardado del coach.');
        return;
      }

      setFormSuccess(res?.message || 'Coach actualizado en la nube');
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

  const activeCount = (coaches || []).filter(
    (c) => (c.active !== undefined ? Boolean(c.active) : c.is_active !== false)
  ).length;

  return (
    <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6 space-y-5 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded bg-[#09090B] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white">
            COACHES · public.gym_coaches
          </div>
          <h1 className="text-lg sm:text-xl font-black text-[#0F172A] mt-1">
            Gestión de Coaches ({activeCount} activos / {coaches.length} total)
          </h1>
          <p className="text-xs text-slate-500">
            Sincronización real con <span className="font-mono">public.gym_coaches</span> (Black Horse: Osvaldo Sánchez, Jesús Vilchis y equipo).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onRefreshCoaches && (
            <button
              type="button"
              disabled={isRefreshing}
              onClick={handleLoadFromCloud}
              className="whitespace-nowrap inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs font-bold text-[#0F172A] hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              {isRefreshing ? 'Cargando...' : 'Recargar Supabase'}
            </button>
          )}

          <button
            type="button"
            onClick={openNewForm}
            style={{ backgroundColor: '#E10600', color: '#FFFFFF' }}
            className="whitespace-nowrap inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold hover:brightness-110 cursor-pointer shadow-xs"
          >
            <Plus className="h-4 w-4" />
            Agregar Coach
          </button>
        </div>
      </div>

      {formError && !showForm && (
        <div role="alert" className="rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-800">
          {formError}
        </div>
      )}

      {formSuccess && (
        <div role="status" className="rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-900">
          {formSuccess}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-black text-[#0F172A]">
              {editingId ? 'Editar Coach en Supabase' : 'Nuevo Coach en Supabase'}
            </h2>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                resetForm();
              }}
              className="rounded-lg p-1 text-slate-500 hover:bg-white hover:text-[#0F172A] cursor-pointer"
              aria-label="Cerrar formulario de coach"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {formError && (
            <div role="alert" className="rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-xs font-bold text-red-700">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Nombre completo *
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej. Osvaldo Sánchez"
                className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#E10600] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Teléfono WhatsApp (10 dígitos) *
              </label>
              <input
                type="tel"
                maxLength={14}
                value={phone}
                onChange={(e) => {
                  const val = e.target.value.replace(/[^\d\s+-]/g, '');
                  setPhone(val);
                  const digits = normalizarTelefono(val);
                  if (digits.length >= 4) {
                    setPin(digits.slice(-4));
                  }
                }}
                placeholder="9711234567"
                className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-sm font-mono text-[#0F172A] focus:border-[#E10600] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Especialidad
              </label>
              <input
                type="text"
                list="jso-coach-specialties"
                value={specialty}
                onChange={(e) => setSpecialty(e.target.value)}
                placeholder="Hipertrofia y Fuerza"
                className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#E10600] focus:outline-none"
              />
              <datalist id="jso-coach-specialties">
                {SPECIALTY_SUGGESTIONS.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                PIN auto (últimos 4 dígitos del tel.)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  readOnly
                  value={normalizarTelefono(phone).length >= 4 ? normalizarTelefono(phone).slice(-4) : pin}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-slate-100 px-3 py-2 text-sm font-mono font-bold text-[#0F172A] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Estado (active)
              </label>
              <button
                type="button"
                onClick={() => setActiveField((prev) => !prev)}
                className={`w-full rounded-xl border px-3 py-2 text-sm font-extrabold transition cursor-pointer ${
                  activeField
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                    : 'border-slate-300 bg-white text-slate-600'
                }`}
              >
                {activeField ? 'Activo' : 'Inactivo'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Rol Staff (role_type)
              </label>
              <select
                value={roleType}
                onChange={(e) => {
                  const next = e.target.value === 'receptionist' ? 'receptionist' : 'coach';
                  setRoleType(next);
                  if (next === 'receptionist') setCanSellPos(true);
                }}
                className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-sm font-bold text-[#0F172A] focus:border-[#E10600] focus:outline-none"
              >
                <option value="coach">Coach</option>
                <option value="receptionist">Recepcionista</option>
              </select>
            </div>

            <label className="flex items-center justify-between rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-bold text-slate-800 cursor-pointer">
              <span>Cobrar / Vender POS (can_sell_pos)</span>
              <input
                type="checkbox"
                checked={canSellPos}
                onChange={(e) => setCanSellPos(e.target.checked)}
                className="h-4 w-4 accent-[#E10600]"
              />
            </label>

            <label className="flex items-center justify-between rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-bold text-slate-800 cursor-pointer">
              <span>Gestionar Stock (can_manage_stock)</span>
              <input
                type="checkbox"
                checked={canManageStock}
                onChange={(e) => setCanManageStock(e.target.checked)}
                className="h-4 w-4 accent-[#E10600]"
              />
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                resetForm();
              }}
              className="rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:border-slate-400 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSaving}
              style={{ backgroundColor: '#E10600', color: '#FFFFFF' }}
              className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold hover:brightness-110 disabled:opacity-50 cursor-pointer"
            >
              <Check className="h-3.5 w-3.5" />
              {isSaving ? 'Guardando en Supabase...' : 'Guardar'}
            </button>
          </div>
        </form>
      )}

      {coaches.length === 0 ? (
        <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-8 text-center text-sm text-slate-500">
          No hay coaches registrados en <span className="font-mono">public.gym_coaches</span>. Usa &ldquo;Agregar Coach&rdquo; para dar de alta al primero.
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
          {coaches.map((c) => {
            const isActive = c.active !== undefined ? Boolean(c.active) : c.is_active !== false;
            const busy = togglingId === c.id;
            const uploadingAvatar = uploadingAvatarCoachId === c.id;
            return (
              <div
                key={c.id}
                className={`rounded-2xl border p-4 space-y-3 transition ${
                  isActive
                    ? 'border-[#E2E8F0] bg-white'
                    : 'border-[#E2E8F0] bg-[#F8FAFC] opacity-75'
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
                      className="relative h-11 w-11 rounded-full bg-slate-100 border border-[#E2E8F0] flex items-center justify-center shrink-0 overflow-hidden cursor-pointer hover:border-[#E10600] transition disabled:opacity-60"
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
                      <span className="absolute bottom-0 right-0 h-4 w-4 rounded-tl-md bg-[#09090B]/90 text-white flex items-center justify-center">
                        {uploadingAvatar ? (
                          <RefreshCw className="h-2.5 w-2.5 animate-spin" />
                        ) : (
                          <Camera className="h-2.5 w-2.5" />
                        )}
                      </span>
                    </button>
                    <div className="min-w-0">
                      <h3 className="text-sm sm:text-base font-black text-[#0F172A] truncate">
                        {c.name}
                      </h3>
                      <p className="text-xs text-slate-600 mt-0.5 truncate">
                        {c.specialty || 'Entrenador General'}
                      </p>
                    <div className="mt-1 flex flex-wrap items-center gap-1">
                      <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-slate-700">
                        {String(c.role_type || 'coach').toLowerCase() === 'receptionist'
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
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                        : 'border-slate-300 bg-white text-slate-600 hover:border-slate-500'
                    }`}
                  >
                    {busy ? '...' : isActive ? 'Activo' : 'Inactivo'}
                  </button>
                </div>

                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1 font-mono font-semibold text-[#0F172A]">
                    <Phone className="h-3.5 w-3.5 text-slate-500" />
                    {c.phone || 'Sin teléfono'}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2 py-0.5 font-mono font-extrabold text-[#0F172A]">
                    <KeyRound className="h-3 w-3 text-slate-500" />
                    PIN {c.pin || '----'}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => openEditForm(c)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-bold text-[#0F172A] hover:border-[#0F172A] cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Editar
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleToggle(c.id)}
                    className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#0F172A] disabled:opacity-50 cursor-pointer"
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

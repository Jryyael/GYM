import React, { useState } from 'react';
import { Check, Dumbbell, KeyRound, Pencil, Phone, Plus, UserCheck, X } from 'lucide-react';
import { formatMXN, normalizarTelefono } from '../utils/storage';

const SPECIALTY_SUGGESTIONS = [
  'Hipertrofia y Fuerza',
  'Pérdida de grasa / Recomposición',
  'Fuerza y Powerlifting',
  'Funcional y Acondicionamiento',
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
}) {
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [specialty, setSpecialty] = useState('Hipertrofia y Fuerza');
  const [pin, setPin] = useState(() => generate4DigitPin());
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setPhone('');
    setSpecialty('Hipertrofia y Fuerza');
    setPin(generate4DigitPin());
    setFormError('');
  };

  const openNewForm = () => {
    resetForm();
    setFormSuccess('');
    setShowForm(true);
  };

  const openEditForm = (coach) => {
    setEditingId(coach.id);
    setName(coach.name || '');
    setPhone(normalizarTelefono(coach.phone || ''));
    setSpecialty(coach.specialty || 'Hipertrofia y Fuerza');
    setPin(String(coach.pin || generate4DigitPin()).slice(0, 4));
    setFormError('');
    setFormSuccess('');
    setShowForm(true);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    setFormError('');
    setFormSuccess('');
    const cleanName = String(name || '').trim();
    const cleanPhone = normalizarTelefono(phone || '');
    const cleanPin = String(pin || '').replace(/\D/g, '').slice(0, 4);
    if (!cleanName) {
      setFormError('Ingresa el nombre del coach.');
      return;
    }
    if (!cleanPhone || cleanPhone.length < 10) {
      setFormError('Ingresa un WhatsApp válido de 10 dígitos.');
      return;
    }
    if (!/^\d{4}$/.test(cleanPin)) {
      setFormError('El PIN debe ser de 4 dígitos numéricos.');
      return;
    }
    try {
      const res = onSaveCoach?.({
        id: editingId || undefined,
        name: cleanName,
        phone: cleanPhone,
        specialty: String(specialty || 'General').trim(),
        pin: cleanPin,
        is_active: true,
      });
      setFormSuccess(
        res?.message || `Coach ${cleanName} guardado (PIN de acceso: ${cleanPin}).`
      );
      setShowForm(false);
      resetForm();
    } catch (err) {
      setFormError(err?.message || 'No se pudo guardar el coach.');
    }
  };

  const activeCount = (coaches || []).filter((c) => c.is_active !== false).length;

  return (
    <section className="rounded-2xl border border-neutral-200 bg-white p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded bg-neutral-950 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white">
            COACHES · /coach
          </div>
          <h1 className="text-lg sm:text-xl font-extrabold text-neutral-950 mt-1">
            Gestión de Coaches ({activeCount} activos / {coaches.length} total)
          </h1>
          <p className="text-xs text-neutral-500">
            Administra coaches de Black Horse conectados a <span className="font-mono">public.gym_coaches</span> (como Osvaldo Sánchez y Jesús Vilchis) para asignar rutinas, recibir solicitudes y acceder a <span className="font-mono">/coach</span>.
          </p>
        </div>

        <button
          type="button"
          onClick={openNewForm}
          style={theme?.buttonStyle}
          className="whitespace-nowrap inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold hover:opacity-90 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          + Agregar Coach
        </button>
      </div>

      {formSuccess && (
        <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-900">
          {formSuccess}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-neutral-300 bg-neutral-50 p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-neutral-950">
              {editingId ? 'Editar Coach' : 'Nuevo Coach'}
            </h2>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                resetForm();
              }}
              className="rounded-lg p-1 text-neutral-500 hover:bg-white hover:text-neutral-950 cursor-pointer"
              aria-label="Cerrar formulario de coach"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {formError && (
            <div className="rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">
                Nombre completo *
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej. Roberto Méndez"
                className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">
                WhatsApp (10 dígitos) *
              </label>
              <input
                type="tel"
                maxLength={14}
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/[^\d\s+-]/g, ''))}
                placeholder="9711234567"
                className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm font-mono text-neutral-950 focus:border-neutral-950 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">
                Especialidad
              </label>
              <input
                type="text"
                list="jso-coach-specialties"
                value={specialty}
                onChange={(e) => setSpecialty(e.target.value)}
                placeholder="Hipertrofia y Fuerza"
                className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none"
              />
              <datalist id="jso-coach-specialties">
                {SPECIALTY_SUGGESTIONS.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">
                PIN de acceso (4 dígitos)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm font-mono font-bold text-neutral-950 focus:border-neutral-950 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setPin(generate4DigitPin())}
                  className="shrink-0 rounded-xl border border-neutral-300 bg-white px-2.5 py-2 text-[11px] font-bold text-neutral-800 hover:border-neutral-950 cursor-pointer"
                >
                  Auto
                </button>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                resetForm();
              }}
              className="rounded-xl border border-neutral-300 bg-white px-3.5 py-2 text-xs font-semibold text-neutral-700 hover:border-neutral-950 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              style={theme?.buttonStyle}
              className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold hover:opacity-90 cursor-pointer"
            >
              <Check className="h-3.5 w-3.5" />
              {editingId ? 'Guardar cambios' : 'Guardar Coach'}
            </button>
          </div>
        </form>
      )}

      {coaches.length === 0 ? (
        <div className="rounded-2xl border border-neutral-200 bg-neutral-50 p-8 text-center text-sm text-neutral-500">
          No hay coaches registrados aún. Usa "+ Agregar Coach" para dar de alta al primero.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {coaches.map((c) => {
            const isActive = c.is_active !== false;
            return (
              <div
                key={c.id}
                className={`rounded-2xl border p-4 space-y-3 transition ${
                  isActive
                    ? 'border-neutral-200 bg-white'
                    : 'border-neutral-200 bg-neutral-50 opacity-75'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Dumbbell className="h-4 w-4 text-neutral-700 shrink-0" />
                      <h3 className="text-sm sm:text-base font-extrabold text-neutral-950 truncate">
                        {c.name}
                      </h3>
                    </div>
                    <p className="text-xs text-neutral-600 mt-0.5 truncate">
                      {c.specialty || 'Entrenador General'}
                    </p>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={isActive}
                    onClick={() => onToggleCoachActive?.(c.id)}
                    className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-extrabold transition cursor-pointer ${
                      isActive
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                        : 'border-neutral-300 bg-white text-neutral-600 hover:border-neutral-950'
                    }`}
                  >
                    {isActive ? 'Activo' : 'Inactivo'}
                  </button>
                </div>

                <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1 font-mono font-semibold text-neutral-800">
                    <Phone className="h-3.5 w-3.5 text-neutral-500" />
                    {c.phone || 'Sin teléfono'}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-md border border-neutral-300 bg-white px-2 py-0.5 font-mono font-extrabold text-neutral-950">
                    <KeyRound className="h-3 w-3 text-neutral-500" />
                    PIN {c.pin || '----'}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => openEditForm(c)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3 py-1.5 text-xs font-bold text-neutral-800 hover:border-neutral-950 cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Editar
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleCoachActive?.(c.id)}
                    className="rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:border-neutral-950 cursor-pointer"
                  >
                    {isActive ? 'Desactivar' : 'Activar'}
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

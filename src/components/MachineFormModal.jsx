import React, { useState } from 'react';
import { Dumbbell, Save, X } from 'lucide-react';
import { GYM_MACHINE_CATEGORIES } from '../data/mockData';
import {
  deriveMachineStatus,
  deriveMuscleGroupAndZoneFromCategory,
  normalizeMachineRecord,
} from '../utils/storage';

export default function MachineFormModal({
  machine,
  machines = [],
  theme,
  onClose,
  onSave,
}) {
  const isEditing = Boolean(machine);

  const [category, setCategory] = useState(
    machine?.category && GYM_MACHINE_CATEGORIES.includes(machine.category)
      ? machine.category
      : machine?.category || GYM_MACHINE_CATEGORIES[3]
  );
  const [name, setName] = useState(machine?.name || machine?.nombre || '');
  const [quantity, setQuantity] = useState(
    machine?.quantity ?? machine?.unidadesTotales ?? machine?.unidadesDisponibles ?? 1
  );
  const [notes, setNotes] = useState(machine?.notes ?? machine?.notas ?? '');
  const [isActive, setIsActive] = useState(
    machine ? machine.is_active !== false && machine.estado !== 'mantenimiento' && machine.estado !== 'baja' : true
  );
  const [sortOrder, setSortOrder] = useState(
    machine?.sort_order ?? (Array.isArray(machines) ? machines.length + 1 : 1)
  );
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    const cleanName = String(name || '').trim();
    if (!cleanName) {
      setError('Ingresa el nombre del equipo o estación.');
      return;
    }

    const total = Math.max(1, Math.min(99, Number(quantity) || 1));
    const derived = deriveMuscleGroupAndZoneFromCategory(
      category,
      cleanName,
      machine?.grupoMuscular || ''
    );
    const pct = Math.min(100, Math.max(0, Number(machine?.ocupacionActual ?? 35) || 0));

    setIsSubmitting(true);
    setError('');

    const payload = normalizeMachineRecord({
      ...(machine || {}),
      id: machine?.id || `MAC-${Date.now().toString().slice(-5)}`,
      category,
      name: cleanName,
      nombre: cleanName,
      quantity: total,
      unidadesTotales: total,
      unidadesDisponibles: isActive ? total : 0,
      notes: String(notes || '').trim(),
      notas: String(notes || '').trim(),
      is_active: isActive,
      estado: isActive ? 'activa' : 'mantenimiento',
      sort_order: Number(sortOrder) || 0,
      grupoMuscular: machine?.grupoMuscular || derived.grupoMuscular,
      patronMovimiento: machine?.patronMovimiento || derived.patron || 'Empuje Horizontal',
      zona: machine?.zona || derived.zona || 'Máquinas Guiadas',
      ocupacionActual: pct,
      ocupacionEstimada: pct,
      estadoOcupacion: deriveMachineStatus(pct),
    });

    Promise.resolve(onSave?.(payload)).finally(() => {
      setIsSubmitting(false);
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-[2px] p-4">
      <div className="w-full max-w-xl rounded-2xl border border-neutral-200 bg-white shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between border-b border-neutral-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Dumbbell className="h-5 w-5 text-neutral-900" />
            <h3 className="text-base font-bold text-neutral-950">
              {isEditing
                ? `Editar ${machine.name || machine.nombre}`
                : 'Agregar Máquina / Equipo'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-900 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto">
          {error && (
            <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-2.5 text-sm font-medium text-red-800">
              {error}
            </div>
          )}

          <div>
            <label className="block text-sm font-semibold text-neutral-800 mb-1.5">
              Nombre del equipo o estación *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Caminadora Pro, Rack de Sentadilla, Prensa 45°"
              className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-base text-neutral-950 focus:border-neutral-950 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-sm font-semibold text-neutral-800 mb-1.5">
                Categoría *
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-neutral-950 focus:border-neutral-950 focus:outline-none"
              >
                {GYM_MACHINE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-semibold text-neutral-800 mb-1.5">
                Cantidad *
              </label>
              <input
                type="number"
                min={1}
                max={99}
                value={quantity}
                onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
                className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm font-mono font-bold text-neutral-950 focus:border-neutral-950 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-sm font-semibold text-neutral-800 mb-1.5">
                Estado (`is_active`)
              </label>
              <select
                value={isActive ? 'activa' : 'mantenimiento'}
                onChange={(e) => setIsActive(e.target.value === 'activa')}
                className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-neutral-950 focus:border-neutral-950 focus:outline-none"
              >
                <option value="activa">Disponible</option>
                <option value="mantenimiento">En mantenimiento</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-semibold text-neutral-800 mb-1.5">
                Orden (`sort_order`)
              </label>
              <input
                type="number"
                min={0}
                max={9999}
                value={sortOrder}
                onChange={(e) => setSortOrder(Math.max(0, Number(e.target.value) || 0))}
                className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm font-mono text-neutral-950 focus:border-neutral-950 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-neutral-800 mb-1.5">
              Notas técnicas o descripción (opcional)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej. Capacidad 150 kg, cable revisado en enero, incluye agarre neutro..."
              className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-neutral-200">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-neutral-300 px-4 py-2.5 text-sm font-semibold text-neutral-700 hover:bg-neutral-100 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              style={theme?.buttonStyle}
              className="inline-flex items-center gap-2 rounded-xl bg-neutral-950 px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              <Save className="h-4 w-4" />
              {isSubmitting ? 'Guardando...' : 'Guardar equipo'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

import React, { useState } from 'react';
import { Dumbbell, Save, X } from 'lucide-react';
import { deriveMachineStatus } from '../utils/storage';

const MUSCLE_GROUPS = [
  'Pecho',
  'Espalda',
  'Pierna',
  'Hombro',
  'Brazos',
  'Cardio',
  'Full Body',
];

const MOVEMENT_PATTERNS = [
  'Empuje Horizontal',
  'Empuje Vertical',
  'Tracción Vertical',
  'Tracción Horizontal',
  'Dominante Rodilla',
  'Dominante Cadera',
  'Aislamiento / Polea',
  'Cardio / Metabólico',
  'Peso Libre Multiplanar',
];

const ZONES = ['Peso Libre', 'Máquinas Guiadas', 'Poleas', 'Cardio'];

export default function MachineFormModal({
  machine,
  machines = [],
  theme,
  onClose,
  onSave,
}) {
  const isEditing = Boolean(machine);

  const [nombre, setNombre] = useState(machine?.nombre || '');
  const [grupoMuscular, setGrupoMuscular] = useState(machine?.grupoMuscular || 'Pecho');
  const [patronMovimiento, setPatronMovimiento] = useState(
    machine?.patronMovimiento || 'Empuje Horizontal'
  );
  const [unidadesTotales, setUnidadesTotales] = useState(
    machine?.unidadesTotales ?? machine?.unidadesDisponibles ?? 1
  );
  const [unidadesDisponibles, setUnidadesDisponibles] = useState(
    machine?.unidadesDisponibles ?? machine?.unidadesTotales ?? 1
  );
  const [estado, setEstado] = useState(
    ['activa', 'mantenimiento', 'baja'].includes(machine?.estado) ? machine.estado : 'activa'
  );
  const [alternativaId, setAlternativaId] = useState(machine?.alternativaId || '');
  const [ocupacionActual, setOcupacionActual] = useState(
    machine?.ocupacionActual ?? machine?.ocupacionEstimada ?? 35
  );
  const [tiempoPromedioMin, setTiempoPromedioMin] = useState(machine?.tiempoPromedioMin ?? 12);
  const [zona, setZona] = useState(machine?.zona || 'Máquinas Guiadas');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const alternativeOptions = machines.filter((m) => m.id !== machine?.id);

  const handleTotalesChange = (val) => {
    const nextTotal = Math.max(1, Math.min(30, Number(val) || 1));
    setUnidadesTotales(nextTotal);
    setUnidadesDisponibles((prev) => Math.min(nextTotal, Math.max(0, Number(prev) || 0)));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    const cleanName = nombre.trim();
    if (!cleanName) {
      setError('Ingresa el nombre del equipo o estación.');
      return;
    }

    const total = Math.max(1, Math.min(30, Number(unidadesTotales) || 1));
    const available =
      estado === 'baja'
        ? 0
        : Math.min(total, Math.max(0, Number(unidadesDisponibles) || 0));

    setIsSubmitting(true);
    setError('');

    setTimeout(() => {
      const pct = Math.min(100, Math.max(0, Number(ocupacionActual) || 0));
      onSave({
        id: machine?.id || `MAC-${Date.now().toString().slice(-4)}`,
        nombre: cleanName,
        grupoMuscular,
        patronMovimiento,
        unidadesTotales: total,
        unidadesDisponibles: available,
        estado,
        alternativaId: alternativaId || '',
        ocupacionActual: pct,
        ocupacionEstimada: pct,
        estadoOcupacion: deriveMachineStatus(pct),
        tiempoPromedioMin: Math.max(3, Number(tiempoPromedioMin) || 12),
        zona,
      });
      setIsSubmitting(false);
    }, 150);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-[2px] p-4">
      <div className="w-full max-w-xl rounded-2xl border border-neutral-200 bg-white shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between border-b border-neutral-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Dumbbell className="h-5 w-5 text-neutral-900" />
            <h3 className="text-base font-bold text-neutral-950">
              {isEditing ? `Editar ${machine.nombre}` : 'Agregar Máquina / Equipo'}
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
            <div className="rounded-xl border border-neutral-300 bg-neutral-100 px-4 py-2.5 text-sm font-medium text-neutral-950">
              {error}
            </div>
          )}

          <div>
            <label className="block text-sm font-semibold text-neutral-800 mb-1.5">
              Nombre del equipo o estación
            </label>
            <input
              type="text"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="Ej. Caminadora Pro, Polea Doble, Prensa 45°"
              className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-base text-neutral-950 focus:border-neutral-950 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-sm font-semibold text-neutral-800 mb-1.5">
                Grupo muscular / Tipo
              </label>
              <select
                value={grupoMuscular}
                onChange={(e) => {
                  const g = e.target.value;
                  setGrupoMuscular(g);
                  if (g === 'Cardio') {
                    setPatronMovimiento('Cardio / Metabólico');
                    setZona('Cardio');
                  }
                }}
                className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none"
              >
                {MUSCLE_GROUPS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-semibold text-neutral-800 mb-1.5">
                Patrón de movimiento
              </label>
              <select
                value={patronMovimiento}
                onChange={(e) => setPatronMovimiento(e.target.value)}
                className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none"
              >
                {MOVEMENT_PATTERNS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-sm font-semibold text-neutral-800 mb-1.5">
                Unidades totales
              </label>
              <input
                type="number"
                min={1}
                max={30}
                value={unidadesTotales}
                onChange={(e) => handleTotalesChange(e.target.value)}
                className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2.5 text-sm font-mono text-neutral-950 focus:border-neutral-950 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-neutral-800 mb-1.5">
                Disponibles hoy
              </label>
              <input
                type="number"
                min={0}
                max={unidadesTotales}
                value={estado === 'baja' ? 0 : unidadesDisponibles}
                disabled={estado === 'baja'}
                onChange={(e) =>
                  setUnidadesDisponibles(
                    Math.min(unidadesTotales, Math.max(0, Number(e.target.value) || 0))
                  )
                }
                className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2.5 text-sm font-mono text-neutral-950 disabled:bg-neutral-100 focus:border-neutral-950 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-neutral-800 mb-1.5">
                Estado operativo
              </label>
              <select
                value={estado}
                onChange={(e) => setEstado(e.target.value)}
                className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2.5 text-sm font-semibold text-neutral-950 focus:border-neutral-950 focus:outline-none"
              >
                <option value="activa">Activa</option>
                <option value="mantenimiento">En mantenimiento</option>
                <option value="baja">Baja</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-sm font-semibold text-neutral-800 mb-1.5">
                Equipo sustituto si falla o se satura
              </label>
              <select
                value={alternativaId}
                onChange={(e) => setAlternativaId(e.target.value)}
                className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none"
              >
                <option value="">Automático (por músculo/patrón)</option>
                {alternativeOptions.map((alt) => (
                  <option key={alt.id} value={alt.id}>
                    {alt.nombre} ({alt.grupoMuscular})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-semibold text-neutral-800 mb-1.5">Zona</label>
              <select
                value={zona}
                onChange={(e) => setZona(e.target.value)}
                className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2.5 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none"
              >
                {ZONES.map((z) => (
                  <option key={z} value={z}>
                    {z}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-center rounded-xl border border-neutral-200 bg-neutral-50 p-4">
            <div className="sm:col-span-2">
              <div className="flex items-center justify-between text-sm mb-1.5">
                <span className="font-semibold text-neutral-800">Ocupación estimada base</span>
                <span className="font-mono font-bold text-neutral-950">
                  {ocupacionActual}% ({deriveMachineStatus(ocupacionActual)})
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={ocupacionActual}
                onChange={(e) => setOcupacionActual(Number(e.target.value))}
                className="w-full accent-neutral-950 cursor-pointer"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">
                Min. promedio
              </label>
              <input
                type="number"
                min={3}
                max={60}
                value={tiempoPromedioMin}
                onChange={(e) => setTiempoPromedioMin(e.target.value)}
                className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm font-mono text-neutral-950 focus:border-neutral-950 focus:outline-none"
              />
            </div>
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

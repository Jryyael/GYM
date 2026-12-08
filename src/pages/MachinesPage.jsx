import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Dumbbell,
  Eye,
  Minus,
  Pencil,
  Plus,
  Search,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import MachineFormModal from '../components/MachineFormModal';
import { toISODate } from '../utils/memberEnrich';

function normalizeText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

const STATUS_FILTERS = [
  { id: 'all', label: 'Todas' },
  { id: 'activa', label: 'Operando' },
  { id: 'falla', label: 'Con Falla / Mantenimiento' },
];

function LifterTrainingIcon({ className = 'h-10 w-10' }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
      <circle cx="24" cy="11" r="4.5" fill="currentColor" opacity="0.92" />
      <path
        d="M15 24l9-4 9 4M24 20v12M19 42l5-10 5 10"
        stroke="currentColor"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M8 16h32"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <rect x="4" y="11.5" width="4" height="9" rx="1.5" fill="currentColor" />
      <rect x="40" y="11.5" width="4" height="9" rx="1.5" fill="currentColor" />
    </svg>
  );
}

function GearAlertIcon({ className = 'h-10 w-10' }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
      <path
        d="M21 7l1.5 3.5a11 11 0 014 0L28 7l4 2.3-1 3.7a11 11 0 012.8 2.8l3.7-1 2.3 4-3.5 1.5a11 11 0 010 4l3.5 1.5-2.3 4-3.7-1a11 11 0 01-2.8 2.8l1 3.7-4 2.3-1.5-3.5a11 11 0 01-4 0L21 37.6l-4-2.3 1-3.7a11 11 0 01-2.8-2.8l-3.7 1-2.3-4 3.5-1.5a11 11 0 010-4L9.2 18.8l2.3-4 3.7 1a11 11 0 012.8-2.8l-1-3.7L21 7z"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinejoin="round"
        fill="currentColor"
        fillOpacity="0.14"
      />
      <circle cx="24.5" cy="22.3" r="5" fill="white" stroke="currentColor" strokeWidth="2.4" />
      <path
        d="M37 29l7 12H30l7-12z"
        fill="#ef4444"
        stroke="#991b1b"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M37 33.5v3" stroke="white" strokeWidth="2" strokeLinecap="round" />
      <circle cx="37" cy="38.7" r="1" fill="white" />
    </svg>
  );
}

export default function MachinesPage({
  machines = [],
  theme,
  isAdmin = true,
  onSaveMachine,
  onToggleMaintenance,
  onAdjustUnits,
  onDeleteMachine,
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [groupFilter, setGroupFilter] = useState('Todos');
  const [editingMachine, setEditingMachine] = useState(null);
  const [detailMachineId, setDetailMachineId] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const todayISO = toISODate();

  const muscleGroups = useMemo(() => {
    const groups = new Set(['Todos']);
    machines.forEach((m) => {
      if (m.grupoMuscular) groups.add(m.grupoMuscular);
    });
    return Array.from(groups);
  }, [machines]);

  const stats = useMemo(() => {
    let activeCount = 0;
    let maintenanceOrFailCount = 0;
    let totalUnits = 0;
    let availableUnits = 0;

    machines.forEach((m) => {
      const total = Number(m.unidadesTotales ?? m.unidadesDisponibles ?? 1) || 1;
      const avail = Number(m.unidadesDisponibles) || 0;
      totalUnits += total;
      availableUnits += avail;
      if (m.estado === 'baja' || m.estado === 'mantenimiento' || avail === 0) {
        maintenanceOrFailCount += 1;
      } else {
        activeCount += 1;
      }
    });

    return {
      total: machines.length,
      activeCount,
      maintenanceOrFailCount,
      totalUnits,
      availableUnits,
    };
  }, [machines]);

  const filteredMachines = useMemo(() => {
    const q = normalizeText(search);
    return machines.filter((m) => {
      const avail = Number(m.unidadesDisponibles) || 0;
      const isOperational = m.estado === 'activa' && avail > 0;
      if (statusFilter === 'activa' && !isOperational) return false;
      if (statusFilter === 'falla' && isOperational) return false;
      if (groupFilter !== 'Todos' && m.grupoMuscular !== groupFilter) return false;
      if (!q) return true;
      const haystack = normalizeText(`${m.nombre} ${m.grupoMuscular} ${m.zona} ${m.id}`);
      return haystack.includes(q);
    });
  }, [machines, search, statusFilter, groupFilter]);

  const detailMachine = useMemo(
    () => machines.find((m) => m.id === detailMachineId) || null,
    [machines, detailMachineId]
  );

  const runAction = (id, fn) => {
    if (busyId === id) return;
    setBusyId(id);
    try {
      fn();
    } finally {
      setTimeout(() => setBusyId(null), 160);
    }
  };

  const handleToggleFailure = (m) => {
    const avail = Number(m.unidadesDisponibles) || 0;
    const isOperational = m.estado === 'activa' && avail > 0;
    runAction(m.id, () => {
      if (isOperational) {
        onSaveMachine?.({
          ...m,
          estado: 'mantenimiento',
          ultimoMantenimiento: todayISO,
        });
      } else {
        onToggleMaintenance?.(m.id);
        onSaveMachine?.({
          ...m,
          estado: 'activa',
          unidadesDisponibles: Math.max(1, Number(m.unidadesDisponibles) || 1),
          ultimoMantenimiento: todayISO,
        });
      }
    });
  };

  return (
    <div className="w-full max-w-full overflow-x-hidden space-y-4">
      {/* Compact Header */}
      <section className="rounded-2xl border border-neutral-200 bg-white px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Wrench className="h-5 w-5 text-neutral-950" />
          <h1 className="text-lg font-extrabold text-neutral-950">
            Inventario de Máquinas y Equipo
          </h1>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingMachine(null);
            setShowModal(true);
          }}
          style={theme?.buttonStyle}
          className="whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold hover:opacity-90 transition cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          Nueva máquina / equipo
        </button>
      </section>

      {/* 3 Protagonist Centered KPI Cards */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-neutral-200 bg-white p-5 flex flex-col items-center justify-center text-center gap-2 shadow-2xs">
          <div className="h-12 w-12 rounded-2xl bg-neutral-100 text-neutral-950 flex items-center justify-center">
            <Dumbbell className="h-7 w-7" />
          </div>
          <div className="font-mono text-4xl sm:text-5xl font-black text-neutral-950 leading-none">
            {stats.totalUnits}
          </div>
          <div className="text-xs font-extrabold uppercase tracking-wider text-neutral-600">
            Total de Máquinas
          </div>
          <div className="text-[11px] font-mono text-neutral-400">
            {stats.total} equipo(s) en catálogo
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5 flex flex-col items-center justify-center text-center gap-2 shadow-2xs">
          <div className="h-12 w-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
            <LifterTrainingIcon className="h-9 w-9" />
          </div>
          <div className="font-mono text-4xl sm:text-5xl font-black text-emerald-700 leading-none">
            {stats.activeCount}
          </div>
          <div className="text-xs font-extrabold uppercase tracking-wider text-emerald-900">
            Operando / En Uso
          </div>
          <div className="text-[11px] font-mono text-emerald-700">
            {stats.availableUnits} unidades disponibles
          </div>
        </div>

        <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-5 flex flex-col items-center justify-center text-center gap-2 shadow-2xs">
          <div className="h-12 w-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center">
            <GearAlertIcon className="h-9 w-9" />
          </div>
          <div className="font-mono text-4xl sm:text-5xl font-black text-amber-800 leading-none">
            {stats.maintenanceOrFailCount}
          </div>
          <div className="text-xs font-extrabold uppercase tracking-wider text-amber-900">
            Mantenimiento / Falla
          </div>
          <div className="text-[11px] font-mono text-amber-700">
            {stats.maintenanceOrFailCount === 0 ? 'Todo operando al 100%' : 'Requieren atención'}
          </div>
        </div>
      </section>

      {/* Single-Line Search & Status Quick Filter */}
      <section className="rounded-2xl border border-neutral-200 bg-white px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
          <div className="relative flex-1 min-w-[180px] max-w-sm">
            <Search className="h-4 w-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar máquina, músculo o zona..."
              className="w-full rounded-xl border border-neutral-300 bg-white pl-9 pr-3 py-1.5 text-xs sm:text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none"
            />
          </div>

          <select
            value={groupFilter}
            onChange={(e) => setGroupFilter(e.target.value)}
            aria-label="Filtrar por grupo muscular"
            className="rounded-xl border border-neutral-300 bg-neutral-50 px-3 py-1.5 text-xs font-bold text-neutral-900 focus:border-neutral-950 focus:outline-none"
          >
            {muscleGroups.map((group) => (
              <option key={group} value={group}>
                {group === 'Todos' ? 'Grupo: Todos' : group}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {STATUS_FILTERS.map((f) => {
            const active = statusFilter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                style={active ? theme?.buttonStyle : undefined}
                className={`whitespace-nowrap rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  active
                    ? 'border-transparent'
                    : 'border-neutral-200 bg-neutral-50 text-neutral-700 hover:border-neutral-400'
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Compact High-Density Equipment Grid */}
      {filteredMachines.length === 0 ? (
        <section className="rounded-2xl border border-neutral-200 bg-white p-8 text-center space-y-2">
          <Dumbbell className="h-7 w-7 text-neutral-400 mx-auto" />
          <p className="text-sm font-bold text-neutral-900">No se encontraron máquinas.</p>
        </section>
      ) : (
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
          {filteredMachines.map((m) => {
            const isMaintenance = m.estado === 'mantenimiento';
            const isBaja = m.estado === 'baja';
            const avail = Number(m.unidadesDisponibles) || 0;
            const total = Number(m.unidadesTotales ?? avail ?? 1) || 1;
            const isOperational = m.estado === 'activa' && avail > 0;
            const isBusy = busyId === m.id;

            const statusLabel = isBaja
              ? 'Fuera de Servicio'
              : isMaintenance
              ? 'Mantenimiento'
              : avail === 0
              ? 'Fuera de Servicio'
              : 'Operando';

            const statusClass =
              statusLabel === 'Operando'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : statusLabel === 'Mantenimiento'
                ? 'bg-amber-50 text-amber-900 border-amber-200'
                : 'bg-red-50 text-red-800 border-red-200';

            return (
              <article
                key={m.id}
                className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 transition shadow-2xs ${
                  isOperational
                    ? 'border-neutral-200 bg-white hover:border-neutral-950'
                    : 'border-amber-200 bg-amber-50/25 hover:border-amber-600'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <span className="inline-flex rounded-md bg-neutral-100 border border-neutral-200 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-neutral-700 truncate max-w-[145px]">
                      {m.grupoMuscular}
                      {m.zona ? ` · ${m.zona}` : ''}
                    </span>

                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${statusClass}`}
                    >
                      {statusLabel}
                    </span>
                  </div>

                  <h2 className="text-sm sm:text-base font-extrabold text-neutral-950 leading-snug line-clamp-2">
                    {m.nombre}
                  </h2>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-neutral-100 text-xs">
                  <span className="font-semibold text-neutral-500">Unidades:</span>
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={avail <= 0 || isBaja || isBusy}
                      onClick={() => runAction(m.id, () => onAdjustUnits?.(m.id, -1))}
                      aria-label={`Restar unidad a ${m.nombre}`}
                      className="h-6 w-6 inline-flex items-center justify-center rounded-md border border-neutral-300 bg-white text-neutral-900 hover:border-neutral-950 disabled:opacity-35 cursor-pointer"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="font-mono font-extrabold text-neutral-950 min-w-[38px] text-center">
                      {avail}/{total}
                    </span>
                    <button
                      type="button"
                      disabled={avail >= total || isBaja || isBusy}
                      onClick={() => runAction(m.id, () => onAdjustUnits?.(m.id, 1))}
                      aria-label={`Sumar unidad a ${m.nombre}`}
                      className="h-6 w-6 inline-flex items-center justify-center rounded-md border border-neutral-300 bg-white text-neutral-900 hover:border-neutral-950 disabled:opacity-35 cursor-pointer"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleToggleFailure(m)}
                    className={`flex-1 whitespace-nowrap inline-flex items-center justify-center gap-1 rounded-xl border px-2.5 py-2 text-xs font-bold transition cursor-pointer ${
                      isOperational
                        ? 'border-amber-300 bg-amber-50 text-amber-900 hover:border-amber-600'
                        : 'border-emerald-300 bg-emerald-50 text-emerald-900 hover:border-emerald-600'
                    }`}
                  >
                    {isOperational ? (
                      <>
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> Reportar falla
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> Marcar como Reparada
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDeleteId(null);
                      setDetailMachineId(m.id);
                    }}
                    className="whitespace-nowrap inline-flex items-center justify-center gap-1 rounded-xl border border-neutral-300 bg-white px-2.5 py-2 text-xs font-bold text-neutral-800 hover:border-neutral-950 cursor-pointer shrink-0"
                    title="Ver detalle / historial"
                  >
                    <Eye className="h-3.5 w-3.5" /> Detalle
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Compact Machine Detail & History Modal */}
      {detailMachine && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setDetailMachineId(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-5 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                  {detailMachine.grupoMuscular} · {detailMachine.zona || 'General'}
                </div>
                <h2 className="text-lg font-extrabold text-neutral-950 mt-0.5">
                  {detailMachine.nombre}
                </h2>
                <div className="font-mono text-xs text-neutral-400">ID: {detailMachine.id}</div>
              </div>
              <button
                type="button"
                onClick={() => setDetailMachineId(null)}
                aria-label="Cerrar detalle"
                className="rounded-lg border border-neutral-200 p-1.5 text-neutral-500 hover:border-neutral-950 hover:text-neutral-950 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3.5 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-neutral-500 font-semibold">Estado operativo</span>
                <strong className="text-neutral-950">
                  {detailMachine.estado === 'baja'
                    ? 'Fuera de Servicio'
                    : detailMachine.estado === 'mantenimiento'
                    ? 'Mantenimiento'
                    : 'Operando'}
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-500 font-semibold">Unidades activas</span>
                <strong className="font-mono text-neutral-950">
                  {Number(detailMachine.unidadesDisponibles) || 0}/
                  {Number(detailMachine.unidadesTotales ?? detailMachine.unidadesDisponibles ?? 1) ||
                    1}
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-500 font-semibold">Últ. Mantenimiento</span>
                <strong className="font-mono text-neutral-950">
                  {detailMachine.ultimoMantenimiento ||
                    detailMachine.updated_at?.slice(0, 10) ||
                    'Sin registro'}
                </strong>
              </div>
              {detailMachine.notas && (
                <div className="pt-2 border-t border-neutral-200 text-neutral-700">
                  <span className="font-bold block text-[11px] text-neutral-500 mb-0.5">
                    Notas técnicas:
                  </span>
                  {detailMachine.notas}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setEditingMachine(detailMachine);
                  setDetailMachineId(null);
                  setShowModal(true);
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs font-bold text-neutral-900 hover:border-neutral-950 cursor-pointer"
              >
                <Pencil className="h-3.5 w-3.5" /> Editar equipo
              </button>

              {isAdmin &&
                (confirmDeleteId !== detailMachine.id ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(detailMachine.id)}
                    className="inline-flex items-center justify-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900 hover:border-amber-600 cursor-pointer"
                    title="Desactivar sin borrar rutinas existentes"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Desactivar
                  </button>
                ) : (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteMachine?.(detailMachine.id);
                        setConfirmDeleteId(null);
                        setDetailMachineId(null);
                      }}
                      className="rounded-xl bg-amber-600 px-3 py-2 text-xs font-bold text-white cursor-pointer"
                    >
                      Confirmar (conserva rutinas)
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs font-semibold text-neutral-700 cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {showModal && (
        <MachineFormModal
          machine={editingMachine}
          machines={machines}
          theme={theme}
          onClose={() => {
            setShowModal(false);
            setEditingMachine(null);
          }}
          onSave={(saved) => {
            onSaveMachine?.({ ...saved, ultimoMantenimiento: saved.ultimoMantenimiento || todayISO });
            setShowModal(false);
            setEditingMachine(null);
          }}
        />
      )}
    </div>
  );
}

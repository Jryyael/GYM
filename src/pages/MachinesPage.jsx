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
  Wrench,
  X,
} from 'lucide-react';
import { GYM_MACHINE_CATEGORIES } from '../data/mockData';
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
  { id: 'activa', label: 'Disponible' },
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
      <path d="M8 16h32" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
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
  onSaveMachine,
  onToggleMaintenance,
  onAdjustUnits,
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('Todas');
  const [editingMachine, setEditingMachine] = useState(null);
  const [detailMachineId, setDetailMachineId] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [busyId, setBusyId] = useState(null);

  const todayISO = toISODate();

  const sortedMachines = useMemo(() => {
    return [...(machines || [])].sort((a, b) => {
      const diff = (Number(a?.sort_order) || 0) - (Number(b?.sort_order) || 0);
      if (diff !== 0) return diff;
      return String(a?.name || a?.nombre || '').localeCompare(String(b?.name || b?.nombre || ''));
    });
  }, [machines]);

  const categoryOptions = useMemo(() => {
    const cats = new Set(GYM_MACHINE_CATEGORIES);
    sortedMachines.forEach((m) => {
      if (m.category) cats.add(m.category);
    });
    return ['Todas', ...Array.from(cats)];
  }, [sortedMachines]);

  const stats = useMemo(() => {
    let activeCount = 0;
    let maintenanceCount = 0;
    let totalUnits = 0;
    let availableUnits = 0;

    sortedMachines.forEach((m) => {
      const qty = Math.max(1, Number(m.quantity ?? m.unidadesTotales ?? m.unidadesDisponibles ?? 1) || 1);
      const isOperational = m.is_active !== false && m.estado !== 'mantenimiento' && m.estado !== 'baja';
      const avail = isOperational ? Number(m.unidadesDisponibles ?? qty) || qty : 0;
      totalUnits += qty;
      availableUnits += avail;
      if (isOperational) activeCount += 1;
      else maintenanceCount += 1;
    });

    return {
      total: sortedMachines.length,
      activeCount,
      maintenanceCount,
      totalUnits,
      availableUnits,
    };
  }, [sortedMachines]);

  const filteredMachines = useMemo(() => {
    const q = normalizeText(search);
    return sortedMachines.filter((m) => {
      const isOperational = m.is_active !== false && m.estado !== 'mantenimiento' && m.estado !== 'baja';
      if (statusFilter === 'activa' && !isOperational) return false;
      if (statusFilter === 'falla' && isOperational) return false;
      const cat = m.category || 'Torso, espalda y abdomen';
      if (categoryFilter !== 'Todas' && cat !== categoryFilter) return false;
      if (!q) return true;
      const haystack = normalizeText(
        `${m.name || m.nombre} ${m.category || ''} ${m.notes || m.notas || ''} ${m.grupoMuscular || ''} ${m.id}`
      );
      return haystack.includes(q);
    });
  }, [sortedMachines, search, statusFilter, categoryFilter]);

  const groupedSections = useMemo(() => {
    const groupsMap = new Map();
    GYM_MACHINE_CATEGORIES.forEach((cat) => groupsMap.set(cat, []));
    filteredMachines.forEach((m) => {
      const cat = m.category || 'Torso, espalda y abdomen';
      if (!groupsMap.has(cat)) groupsMap.set(cat, []);
      groupsMap.get(cat).push(m);
    });
    return Array.from(groupsMap.entries())
      .map(([cat, list]) => ({ category: cat, machines: list }))
      .filter((sec) => sec.machines.length > 0);
  }, [filteredMachines]);

  const detailMachine = useMemo(
    () => sortedMachines.find((m) => m.id === detailMachineId) || null,
    [sortedMachines, detailMachineId]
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

  const handleToggleActiveSwitch = (m) => {
    const isOperational = m.is_active !== false && m.estado !== 'mantenimiento' && m.estado !== 'baja';
    const qty = Math.max(1, Number(m.quantity ?? m.unidadesTotales ?? 1) || 1);
    runAction(m.id, () => {
      if (isOperational) {
        onSaveMachine?.({
          ...m,
          is_active: false,
          estado: 'mantenimiento',
          unidadesDisponibles: 0,
          ultimoMantenimiento: todayISO,
        });
      } else {
        onToggleMaintenance?.(m.id);
        onSaveMachine?.({
          ...m,
          is_active: true,
          estado: 'activa',
          quantity: qty,
          unidadesTotales: qty,
          unidadesDisponibles: qty,
          ultimoMantenimiento: todayISO,
        });
      }
    });
  };

  return (
    <div className="w-full max-w-full overflow-x-hidden space-y-4">
      <section className="rounded-2xl border border-neutral-200 bg-white px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Wrench className="h-5 w-5 text-neutral-950" />
            <h1 className="text-lg font-extrabold text-neutral-950">
              Inventario de Máquinas y Equipo
            </h1>
          </div>
          <p className="text-xs text-neutral-500 mt-0.5">
            Conectado a <span className="font-mono">public.gym_machines</span> ordenado por <span className="font-mono">sort_order ASC</span> y agrupado por categoría.
          </p>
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
            {stats.maintenanceCount}
          </div>
          <div className="text-xs font-extrabold uppercase tracking-wider text-amber-900">
            Mantenimiento / Falla
          </div>
          <div className="text-[11px] font-mono text-amber-700">
            {stats.maintenanceCount === 0 ? 'Todo operando al 100%' : 'Requieren atención'}
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-neutral-200 bg-white px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
          <div className="relative flex-1 min-w-[180px] max-w-sm">
            <Search className="h-4 w-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar máquina, categoría o nota..."
              className="w-full rounded-xl border border-neutral-300 bg-white pl-9 pr-3 py-1.5 text-xs sm:text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filtrar por categoría"
            className="rounded-xl border border-neutral-300 bg-neutral-50 px-3 py-1.5 text-xs font-bold text-neutral-900 focus:border-neutral-950 focus:outline-none"
          >
            {categoryOptions.map((cat) => (
              <option key={cat} value={cat}>
                {cat === 'Todas' ? 'Categoría: Todas' : cat}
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

      {groupedSections.length === 0 ? (
        <section className="rounded-2xl border border-neutral-200 bg-white p-8 text-center space-y-2">
          <Dumbbell className="h-7 w-7 text-neutral-400 mx-auto" />
          <p className="text-sm font-bold text-neutral-900">
            No hay máquinas registradas aún en <span className="font-mono">public.gym_machines</span>.
          </p>
          <p className="text-xs text-neutral-500">
            Usa "Nueva máquina / equipo" para agregar el inventario real de tu gimnasio.
          </p>
        </section>
      ) : (
        <div className="space-y-5">
          {groupedSections.map((section) => (
            <section key={section.category} className="space-y-3">
              <div className="flex items-center justify-between border-b border-neutral-200 pb-2 px-1">
                <h2 className="text-sm sm:text-base font-extrabold text-neutral-950">
                  {section.category}
                </h2>
                <span className="rounded-full bg-neutral-100 border border-neutral-200 px-2.5 py-0.5 font-mono text-[11px] font-bold text-neutral-700">
                  {section.machines.length}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
                {section.machines.map((m) => {
                  const isOperational =
                    m.is_active !== false && m.estado !== 'mantenimiento' && m.estado !== 'baja';
                  const qty = Math.max(
                    1,
                    Number(m.quantity ?? m.unidadesTotales ?? m.unidadesDisponibles ?? 1) || 1
                  );
                  const isBusy = busyId === m.id;
                  const notesText = String(m.notes ?? m.notas ?? '').trim();

                  return (
                    <article
                      key={m.id}
                      className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 transition shadow-2xs ${
                        isOperational
                          ? 'border-neutral-200 bg-white hover:border-neutral-950'
                          : 'border-amber-300 bg-amber-50/40 hover:border-amber-600'
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <span className="inline-flex rounded-md bg-neutral-100 border border-neutral-200 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-neutral-700 truncate max-w-[160px]">
                            {m.category || section.category}
                          </span>

                          <button
                            type="button"
                            role="switch"
                            aria-checked={isOperational}
                            disabled={isBusy}
                            onClick={() => handleToggleActiveSwitch(m)}
                            className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold transition cursor-pointer ${
                              isOperational
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                                : 'bg-amber-100 text-amber-900 border-amber-300 hover:bg-amber-200'
                            }`}
                          >
                            {isOperational ? 'Disponible' : 'En mantenimiento'}
                          </button>
                        </div>

                        <h3 className="text-sm sm:text-base font-extrabold text-neutral-950 leading-snug line-clamp-2">
                          {m.name || m.nombre}
                        </h3>

                        {notesText ? (
                          <p className="text-xs text-neutral-600 line-clamp-2">{notesText}</p>
                        ) : (
                          <p className="text-[11px] text-neutral-400 italic">Sin notas adicionales</p>
                        )}
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-neutral-100 text-xs">
                        <span className="font-semibold text-neutral-500">Cantidad:</span>
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={qty <= 1 || isBusy}
                            onClick={() =>
                              runAction(m.id, () =>
                                onSaveMachine?.({
                                  ...m,
                                  quantity: Math.max(1, qty - 1),
                                  unidadesTotales: Math.max(1, qty - 1),
                                  unidadesDisponibles: isOperational ? Math.max(1, qty - 1) : 0,
                                })
                              )
                            }
                            aria-label={`Restar cantidad a ${m.name || m.nombre}`}
                            className="h-6 w-6 inline-flex items-center justify-center rounded-md border border-neutral-300 bg-white text-neutral-900 hover:border-neutral-950 disabled:opacity-35 cursor-pointer"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="font-mono font-extrabold text-neutral-950 min-w-[32px] text-center">
                            {qty}
                          </span>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              runAction(m.id, () => {
                                if (onAdjustUnits) {
                                  onSaveMachine?.({
                                    ...m,
                                    quantity: qty + 1,
                                    unidadesTotales: qty + 1,
                                    unidadesDisponibles: isOperational ? qty + 1 : 0,
                                  });
                                }
                              })
                            }
                            aria-label={`Sumar cantidad a ${m.name || m.nombre}`}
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
                          onClick={() => handleToggleActiveSwitch(m)}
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
                            setEditingMachine(m);
                            setShowModal(true);
                          }}
                          className="h-8 w-8 inline-flex items-center justify-center rounded-xl border border-neutral-200 bg-neutral-50 text-neutral-700 hover:border-neutral-950 hover:text-neutral-950 cursor-pointer shrink-0"
                          title="Editar equipo"
                          aria-label={`Editar ${m.name || m.nombre}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => setDetailMachineId(m.id)}
                          className="h-8 w-8 inline-flex items-center justify-center rounded-xl border border-neutral-200 bg-neutral-50 text-neutral-700 hover:border-neutral-950 hover:text-neutral-950 cursor-pointer shrink-0"
                          title="Ver detalle / historial"
                          aria-label={`Ver detalles de ${m.name || m.nombre}`}
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {detailMachine && (
        <div
          onClick={() => setDetailMachineId(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-2 border-b border-neutral-100 pb-3">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                  {detailMachine.category || 'Equipo'} · #{detailMachine.id}
                </div>
                <h3 className="text-lg font-extrabold text-neutral-950">
                  {detailMachine.name || detailMachine.nombre}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailMachineId(null)}
                className="rounded-lg p-1.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-900 cursor-pointer"
                aria-label="Cerrar detalle"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3.5 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-neutral-500 font-semibold">Estado</span>
                <span className="font-bold text-neutral-950">
                  {detailMachine.is_active !== false ? 'Disponible' : 'En mantenimiento'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-500 font-semibold">Cantidad</span>
                <span className="font-mono font-bold text-neutral-950">
                  {detailMachine.quantity ?? detailMachine.unidadesTotales ?? 1}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-500 font-semibold">Orden (`sort_order`)</span>
                <span className="font-mono font-bold text-neutral-950">
                  {detailMachine.sort_order ?? 0}
                </span>
              </div>
              <div className="pt-1.5 border-t border-neutral-200 text-neutral-600">
                <span className="font-semibold text-neutral-800 block mb-0.5">Notas:</span>
                {detailMachine.notes || detailMachine.notas || 'Sin notas registradas.'}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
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
              <button
                type="button"
                onClick={() => {
                  handleToggleActiveSwitch(detailMachine);
                  setDetailMachineId(null);
                }}
                className="inline-flex items-center justify-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900 hover:border-amber-600 cursor-pointer"
              >
                {detailMachine.is_active !== false ? 'Poner en mantenimiento' : 'Marcar Disponible'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showModal && (
        <MachineFormModal
          machine={editingMachine}
          machines={sortedMachines}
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

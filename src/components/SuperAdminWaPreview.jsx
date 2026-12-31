import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  FileText,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { resolveWaExerciseTrafficLight } from '../utils/routineTextParser';

function normalizeQuick(str = '') {
  try {
    return String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  } catch {
    return String(str || '').toLowerCase().trim();
  }
}

/**
 * Vista previa validada con semáforo estricto contra `public.gym_exercises`:
 * - Verde: UUID real vinculado (`exercise_id`)
 * - Amarillo: Top 3 sugerencias + selector buscable (confirmación en 1 clic)
 * - Rojo: Sin match -> acciones inline (Elegir del catálogo, Alta rápida global en Supabase, Nota del día o Descartar)
 */
export default function SuperAdminWaPreview({
  days = [],
  stats = { total: 0, green: 0, yellow: 0, red: 0, unresolved: 0 },
  catalog = [],
  muscleOptions = [],
  equipmentOptions = [],
  onPickExercise,
  onConvertToNote,
  onDiscardLine,
  onQuickCreateExercise,
  maxHeightClass = 'max-h-72',
}) {
  const [openSearchKey, setOpenSearchKey] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [openCreateKey, setOpenCreateKey] = useState('');
  const [createDraft, setCreateDraft] = useState({
    name: '',
    muscle_group: 'Pecho',
    equipment_type: 'Máquina',
  });
  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  const safeMuscles =
    Array.isArray(muscleOptions) && muscleOptions.length > 0
      ? muscleOptions
      : ['Pecho', 'Espalda', 'Hombros', 'Bíceps', 'Tríceps', 'Cuádriceps', 'Femoral', 'Glúteos', 'Core', 'General'];
  const safeEquipment =
    Array.isArray(equipmentOptions) && equipmentOptions.length > 0
      ? equipmentOptions
      : ['Máquina', 'Mancuernas', 'Barra', 'Polea', 'Peso corporal', 'Libre'];

  const searchResults = useMemo(() => {
    const q = normalizeQuick(searchQuery);
    const list = Array.isArray(catalog) ? catalog.filter((c) => c && c.is_active !== false) : [];
    if (!q) return list.slice(0, 12);
    return list
      .filter((item) => {
        const aliases = Array.isArray(item.aliases) ? item.aliases.join(' ') : String(item.aliases || '');
        const blob = normalizeQuick(
          `${item.name || ''} ${aliases} ${item.muscle_group || ''} ${item.equipment_type || ''}`
        );
        return blob.includes(q);
      })
      .slice(0, 16);
  }, [catalog, searchQuery]);

  const handleConfirmQuickCreate = async (slotKey) => {
    if (isCreating || !onQuickCreateExercise) return;
    const cleanName = String(createDraft.name || '').trim();
    if (!cleanName) {
      setCreateError('Escribe un nombre válido para el ejercicio.');
      return;
    }
    setIsCreating(true);
    setCreateError('');
    try {
      const res = await onQuickCreateExercise(slotKey, {
        name: cleanName,
        muscle_group: createDraft.muscle_group || safeMuscles[0],
        equipment_type: createDraft.equipment_type || safeEquipment[0],
      });
      if (!res?.ok) {
        setCreateError(res?.message || 'No se pudo crear el ejercicio en catálogo.');
        return;
      }
      setOpenCreateKey('');
    } finally {
      setIsCreating(false);
    }
  };

  const hasUnresolved = Number(stats?.unresolved || 0) > 0;

  return (
    <div
      className={`rounded-2xl border p-3.5 space-y-3 ${
        hasUnresolved
          ? 'border-amber-500/35 bg-zinc-950/85'
          : 'border-emerald-500/35 bg-emerald-950/15'
      }`}
    >
      {/* Cabecera semáforo */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-black text-white">
          Vista previa · {days.length} día(s) · {stats.total || 0} ejercicio(s)
        </span>
        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
          <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-emerald-300">
            ● {stats.green || 0} verde
          </span>
          {Number(stats.yellow || 0) > 0 && (
            <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-amber-200">
              ● {stats.yellow} sugerencia
            </span>
          )}
          {Number(stats.red || 0) > 0 && (
            <span className="rounded-full border border-red-500/50 bg-red-500/15 px-2 py-0.5 text-red-200">
              ● {stats.red} sin catálogo
            </span>
          )}
        </div>
      </div>

      {hasUnresolved && (
        <div className="rounded-xl border border-red-500/35 bg-red-950/40 px-3 py-2 flex items-center gap-2 text-[11px] font-bold text-red-200">
          <AlertTriangle className="h-3.5 w-3.5 text-red-400 shrink-0" />
          <span>
            Resuelve {stats.unresolved}{' '}
            {stats.unresolved === 1 ? 'ejercicio sin validar' : 'ejercicios sin validar'} antes de
            guardar (elige del catálogo, créalo en global o conviértelo a nota).
          </span>
        </div>
      )}

      {/* Bloques por día */}
      <div className={`space-y-2.5 ${maxHeightClass} overflow-y-auto pr-1`}>
        {days.map((day, dIdx) => (
          <div
            key={`wa-prev-d-${day.dayIndex || dIdx}`}
            className="rounded-xl border border-white/[0.08] bg-zinc-950/95 p-2.5 space-y-2"
          >
            <div className="text-xs font-black text-white flex items-center justify-between gap-2">
              <span className="truncate">
                {day.label}: {day.focus}
              </span>
              <span className="text-[10px] font-mono text-zinc-400 shrink-0">
                {day.exercises?.length || 0} ej.
              </span>
            </div>

            {Array.isArray(day.dayNotes) && day.dayNotes.length > 0 && (
              <div className="rounded-lg border border-sky-500/25 bg-sky-500/10 px-2.5 py-1.5 text-[10px] text-sky-200">
                <span className="font-black uppercase text-sky-300">Notas del día: </span>
                <span>{day.dayNotes.join(' · ')}</span>
              </div>
            )}

            <div className="space-y-1.5">
              {(day.exercises || []).map((ex, idx) => {
                const slotKey = String(ex.waSlotKey || `${dIdx}-${idx}`);
                const light = resolveWaExerciseTrafficLight(ex);
                const topSug = Array.isArray(ex.topSuggestions) ? ex.topSuggestions.slice(0, 3) : [];
                const extractedNote = String(ex.techNote || ex.notes || '').trim();
                const isSearchOpen = openSearchKey === slotKey;
                const isCreateOpen = openCreateKey === slotKey;

                const rowBorderCls =
                  light === 'green'
                    ? 'border-emerald-500/25 bg-zinc-900/80'
                    : light === 'yellow'
                    ? 'border-amber-400/40 bg-amber-950/20'
                    : 'border-red-500/50 bg-red-950/25';

                return (
                  <div
                    key={ex.uid || slotKey}
                    className={`rounded-lg border px-2.5 py-2 text-[11px] space-y-2 ${rowBorderCls}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="min-w-0 flex-1 flex items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className={`h-2 w-2 rounded-full shrink-0 ${
                            light === 'green'
                              ? 'bg-emerald-400'
                              : light === 'yellow'
                              ? 'bg-amber-400'
                              : 'bg-red-500'
                          }`}
                        />
                        <span className="font-bold text-white break-words">{ex.name}</span>
                        {ex.supersetGroup && (
                          <span className="rounded bg-amber-500/15 border border-amber-400/35 px-1.5 text-[9px] font-black text-amber-200 shrink-0">
                            {ex.supersetGroup}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="font-mono text-zinc-300">
                          {ex.series}×{ex.reps}
                        </span>
                        <span
                          className={`rounded-full border px-1.5 py-0.5 text-[9px] font-black ${
                            light === 'green'
                              ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
                              : light === 'yellow'
                              ? 'border-amber-400/40 bg-amber-500/15 text-amber-200'
                              : 'border-red-500/45 bg-red-500/20 text-red-200'
                          }`}
                        >
                          {light === 'green' ? (
                            <span className="inline-flex items-center gap-0.5">
                              <Check className="h-2.5 w-2.5" /> Catálogo
                            </span>
                          ) : light === 'yellow' ? (
                            'Sugerencia'
                          ) : (
                            'Sin catálogo'
                          )}
                        </span>
                      </div>
                    </div>

                    {extractedNote && (
                      <div className="rounded-md border border-sky-500/25 bg-sky-500/10 px-2 py-1 text-[10px] text-sky-200">
                        <span className="font-bold uppercase text-sky-300">Nota técnica: </span>
                        <span>{extractedNote}</span>
                      </div>
                    )}

                    {/* AMARILLO: Top 3 sugerencias clicables en 1 toque */}
                    {light !== 'green' && topSug.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-[9px] font-bold uppercase text-amber-300">
                          Top sugerencias:
                        </span>
                        {topSug.map((sug) => (
                          <button
                            key={`${slotKey}-${sug.id || sug.name}`}
                            type="button"
                            onClick={() => {
                              setOpenSearchKey('');
                              setOpenCreateKey('');
                              onPickExercise?.(slotKey, sug);
                            }}
                            className="rounded-md border border-amber-400/35 bg-white/[0.06] hover:bg-emerald-500/20 hover:border-emerald-400/50 px-2 py-0.5 text-[10px] font-bold text-white cursor-pointer transition"
                          >
                            {sug.name} · {sug.muscle_group}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Acciones directas para Amarillo / Rojo (y opción rápida Cambiar en Verde) */}
                    {light !== 'green' ? (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            setOpenCreateKey('');
                            setCreateError('');
                            setSearchQuery(isSearchOpen ? '' : String(ex.rawName || ex.name || ''));
                            setOpenSearchKey(isSearchOpen ? '' : slotKey);
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-zinc-900 hover:bg-zinc-800 px-2 py-1 text-[10px] font-bold text-zinc-100 cursor-pointer"
                        >
                          <Search className="h-3 w-3 text-sky-400" />
                          <span>Elegir existente</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setOpenSearchKey('');
                            setCreateError('');
                            if (isCreateOpen) {
                              setOpenCreateKey('');
                            } else {
                              setCreateDraft({
                                name: String(ex.rawName || ex.name || '').trim(),
                                muscle_group: safeMuscles[0],
                                equipment_type: safeEquipment[0],
                              });
                              setOpenCreateKey(slotKey);
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/15 hover:bg-emerald-500/25 px-2 py-1 text-[10px] font-bold text-emerald-200 cursor-pointer"
                        >
                          <Plus className="h-3 w-3" />
                          <span>Alta rápida global</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            onConvertToNote?.(
                              slotKey,
                              String(ex.rawLine || ex.rawName || ex.name || '').trim()
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-md border border-sky-500/30 bg-sky-500/10 hover:bg-sky-500/20 px-2 py-1 text-[10px] font-bold text-sky-200 cursor-pointer"
                        >
                          <FileText className="h-3 w-3" />
                          <span>A nota del día</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onDiscardLine?.(slotKey)}
                          className="inline-flex items-center gap-1 rounded-md border border-red-500/30 bg-red-500/10 hover:bg-red-500/20 px-2 py-1 text-[10px] font-bold text-red-200 cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>Descartar</span>
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between text-[10px] text-zinc-400">
                        <span>
                          {ex.muscle_group || 'General'} · {ex.equipment_type || 'Máquina'}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setOpenCreateKey('');
                            setSearchQuery('');
                            setOpenSearchKey(isSearchOpen ? '' : slotKey);
                          }}
                          className="text-[10px] font-semibold text-zinc-400 hover:text-white underline cursor-pointer"
                        >
                          {isSearchOpen ? 'Cerrar selector' : 'Cambiar'}
                        </button>
                      </div>
                    )}

                    {/* Selector buscable inline contra gym_exercises */}
                    {isSearchOpen && (
                      <div className="rounded-xl border border-white/15 bg-black/75 p-2 space-y-1.5">
                        <input
                          type="search"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Buscar en catálogo por nombre, alias o músculo..."
                          className="w-full rounded-lg border border-white/15 bg-zinc-950 px-2.5 py-1.5 text-[11px] text-white"
                          autoFocus
                        />
                        <div className="max-h-32 overflow-y-auto space-y-1">
                          {searchResults.length === 0 ? (
                            <div className="text-[10px] text-zinc-400 py-1 text-center">
                              Sin coincidencias. Usa "+ Alta rápida global".
                            </div>
                          ) : (
                            searchResults.map((cand) => (
                              <button
                                key={`pick-${slotKey}-${cand.id}`}
                                type="button"
                                onClick={() => {
                                  setOpenSearchKey('');
                                  onPickExercise?.(slotKey, cand);
                                }}
                                className="w-full text-left rounded-lg border border-white/[0.06] bg-zinc-900 hover:border-emerald-400/50 px-2 py-1 text-[10px] text-white flex items-center justify-between gap-2 cursor-pointer"
                              >
                                <span className="font-semibold truncate">{cand.name}</span>
                                <span className="text-[9px] text-zinc-400 shrink-0">
                                  {cand.muscle_group} · {cand.equipment_type}
                                </span>
                              </button>
                            ))
                          )}
                        </div>
                      </div>
                    )}

                    {/* Alta rápida inline directo a public.gym_exercises (gym_id = 'global') */}
                    {isCreateOpen && (
                      <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/25 p-2.5 space-y-2">
                        <div className="text-[10px] font-black uppercase tracking-wider text-emerald-300">
                          Alta rápida al catálogo global
                        </div>
                        <input
                          type="text"
                          value={createDraft.name}
                          onChange={(e) =>
                            setCreateDraft((p) => ({ ...p, name: e.target.value }))
                          }
                          placeholder="Nombre oficial del ejercicio"
                          className="w-full rounded-lg border border-white/15 bg-zinc-950 px-2.5 py-1.5 text-[11px] text-white"
                        />
                        <div className="grid grid-cols-2 gap-1.5">
                          <select
                            value={createDraft.muscle_group}
                            onChange={(e) =>
                              setCreateDraft((p) => ({ ...p, muscle_group: e.target.value }))
                            }
                            style={{ colorScheme: 'dark' }}
                            className="rounded-lg border border-white/15 bg-zinc-950 px-2 py-1.5 text-[11px] text-white"
                          >
                            {safeMuscles.map((m) => (
                              <option key={`qc-m-${m}`} value={m}>
                                {m}
                              </option>
                            ))}
                          </select>
                          <select
                            value={createDraft.equipment_type}
                            onChange={(e) =>
                              setCreateDraft((p) => ({ ...p, equipment_type: e.target.value }))
                            }
                            style={{ colorScheme: 'dark' }}
                            className="rounded-lg border border-white/15 bg-zinc-950 px-2 py-1.5 text-[11px] text-white"
                          >
                            {safeEquipment.map((eq) => (
                              <option key={`qc-eq-${eq}`} value={eq}>
                                {eq}
                              </option>
                            ))}
                          </select>
                        </div>
                        {createError && (
                          <div className="text-[10px] font-bold text-red-300">{createError}</div>
                        )}
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setOpenCreateKey('')}
                            className="rounded-lg border border-white/15 bg-zinc-900 px-2.5 py-1 text-[10px] font-bold text-zinc-300 cursor-pointer"
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            disabled={isCreating}
                            onClick={() => handleConfirmQuickCreate(slotKey)}
                            className="rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-3 py-1 text-[10px] font-black text-white cursor-pointer"
                          >
                            {isCreating ? 'Creando...' : 'Crear y validar'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

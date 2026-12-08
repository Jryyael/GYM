import React, { useMemo, useState } from 'react';
import { Check, Layers, Plus, Trash2 } from 'lucide-react';
import { BLOCK_TYPE_OPTIONS } from '../utils/routineEngine';

function createEmptyBlock(tipo = 'individual', activeMachines = []) {
  const defaultId = activeMachines[0]?.id || '';
  const needed =
    tipo === 'biserie' ? 2 : tipo === 'triserie' ? 3 : tipo === 'circuito' ? 4 : 1;

  const ejercicios = Array.from({ length: needed }, (_, idx) => {
    const picked = activeMachines[idx % Math.max(1, activeMachines.length)];
    return {
      machineId: picked?.id || defaultId,
      machineNombre: picked?.nombre || '',
      grupoMuscular: picked?.grupoMuscular || '',
    };
  });

  return {
    id: `BLK-${Date.now().toString().slice(-4)}-${Math.floor(Math.random() * 90 + 10)}`,
    tipo,
    series: tipo === 'circuito' ? 3 : 4,
    reps: tipo === 'circuito' ? '12–15 reps' : '10–12 reps',
    descansoSeg: tipo === 'circuito' ? 45 : tipo === 'biserie' || tipo === 'triserie' ? 60 : 75,
    ejercicios,
  };
}

export default function CoachRoutineBuilder({
  members = [],
  machines = [],
  gymConfig,
  activeUser,
  theme,
  onSaveManualCoachRoutine,
}) {
  const activeMachines = useMemo(
    () =>
      (machines || []).filter(
        (m) =>
          m.is_active !== false &&
          m.estado === 'activa' &&
          Number(m.unidadesDisponibles ?? m.unidadesTotales ?? 1) > 0
      ),
    [machines]
  );

  const defaultCoachName =
    activeUser?.rol === 'Coach'
      ? activeUser.nombre
      : gymConfig?.coachPrincipal || activeUser?.nombre || 'Coach Principal';

  const [targetMode, setTargetMode] = useState(members.length > 0 ? 'socio' : 'plantilla');
  const [selectedMemberId, setSelectedMemberId] = useState(members[0]?.id || '');
  const [titulo, setTitulo] = useState('Rutina Personalizada (Coach)');
  const [coachNombre, setCoachNombre] = useState(defaultCoachName);
  const [guardarComoPlantilla, setGuardarComoPlantilla] = useState(false);
  const [bloques, setBloques] = useState(() =>
    activeMachines.length > 0 ? [createEmptyBlock('biserie', activeMachines)] : []
  );
  const [newBlockType, setNewBlockType] = useState('individual');
  const [formError, setFormError] = useState('');
  const [savedNotice, setSavedNotice] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const templates = Array.isArray(gymConfig?.plantillasManualesCoach)
    ? gymConfig.plantillasManualesCoach
    : [];

  const handleLoadMemberRoutine = (memberId) => {
    setSelectedMemberId(memberId);
    setFormError('');
    setSavedNotice('');
    const found = members.find((m) => m.id === memberId);
    if (found?.rutinaManual && Array.isArray(found.rutinaManual.bloques) && found.rutinaManual.bloques.length > 0) {
      setTitulo(found.rutinaManual.titulo || `Plan de ${found.nombre}`);
      setCoachNombre(found.rutinaManual.coachNombre || found.coachAsignado || defaultCoachName);
      setBloques(found.rutinaManual.bloques.map((b) => ({ ...b, ejercicios: [...(b.ejercicios || [])] })));
    }
  };

  const handleLoadTemplate = (templateId) => {
    const found = templates.find((t) => t.id === templateId);
    if (!found) return;
    setTitulo(found.titulo || 'Plantilla Coach');
    setCoachNombre(found.coachNombre || defaultCoachName);
    setBloques((found.bloques || []).map((b) => ({ ...b, ejercicios: [...(b.ejercicios || [])] })));
    setFormError('');
    setSavedNotice(`Plantilla "${found.titulo}" cargada en el editor.`);
  };

  const handleAddBlock = (tipo) => {
    if (activeMachines.length === 0) {
      setFormError('No hay máquinas activas en el inventario para asignar ejercicios.');
      return;
    }
    setBloques((prev) => [...prev, createEmptyBlock(tipo, activeMachines)]);
    setFormError('');
  };

  const handleChangeBlockType = (blkId, nextTipo) => {
    const needed =
      nextTipo === 'biserie' ? 2 : nextTipo === 'triserie' ? 3 : nextTipo === 'circuito' ? 4 : 1;
    setBloques((prev) =>
      prev.map((blk) => {
        if (blk.id !== blkId) return blk;
        const curr = [...(blk.ejercicios || [])];
        if (nextTipo === 'circuito') {
          while (curr.length < 4 && activeMachines.length > 0) {
            const pick = activeMachines[curr.length % activeMachines.length];
            curr.push({
              machineId: pick.id,
              machineNombre: pick.nombre,
              grupoMuscular: pick.grupoMuscular,
            });
          }
        } else {
          while (curr.length < needed && activeMachines.length > 0) {
            const pick = activeMachines[curr.length % activeMachines.length];
            curr.push({
              machineId: pick.id,
              machineNombre: pick.nombre,
              grupoMuscular: pick.grupoMuscular,
            });
          }
          if (curr.length > needed) {
            curr.length = needed;
          }
        }
        return { ...blk, tipo: nextTipo, ejercicios: curr };
      })
    );
  };

  const handleChangeExerciseMachine = (blkId, exIdx, machineId) => {
    const mObj = activeMachines.find((m) => m.id === machineId);
    if (!mObj) return;
    setBloques((prev) =>
      prev.map((blk) => {
        if (blk.id !== blkId) return blk;
        const nextEj = blk.ejercicios.map((item, i) =>
          i === exIdx
            ? {
                machineId: mObj.id,
                machineNombre: mObj.nombre,
                grupoMuscular: mObj.grupoMuscular,
              }
            : item
        );
        return { ...blk, ejercicios: nextEj };
      })
    );
  };

  const handleAddCircuitStation = (blkId) => {
    if (activeMachines.length === 0) return;
    setBloques((prev) =>
      prev.map((blk) => {
        if (blk.id !== blkId) return blk;
        const pick = activeMachines[blk.ejercicios.length % activeMachines.length];
        return {
          ...blk,
          ejercicios: [
            ...blk.ejercicios,
            {
              machineId: pick.id,
              machineNombre: pick.nombre,
              grupoMuscular: pick.grupoMuscular,
            },
          ],
        };
      })
    );
  };

  const handleRemoveCircuitStation = (blkId, exIdx) => {
    setBloques((prev) =>
      prev.map((blk) => {
        if (blk.id !== blkId || blk.ejercicios.length <= 4) return blk;
        return {
          ...blk,
          ejercicios: blk.ejercicios.filter((_, i) => i !== exIdx),
        };
      })
    );
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (isSaving) return;
    setFormError('');
    setSavedNotice('');

    if (bloques.length === 0) {
      setFormError('Agrega al menos un bloque de ejercicios.');
      return;
    }

    setIsSaving(true);
    setTimeout(() => {
      try {
        const res = onSaveManualCoachRoutine?.({
          memberId: targetMode === 'socio' ? selectedMemberId : undefined,
          titulo: titulo.trim() || 'Rutina Personalizada (Coach)',
          coachNombre: coachNombre.trim() || defaultCoachName,
          bloques,
          guardarComoPlantilla: targetMode === 'plantilla' || guardarComoPlantilla,
        });
        if (res) {
          setSavedNotice(
            targetMode === 'socio'
              ? 'Rutina guardada para el socio. Visible en 2do Monitor y WhatsApp.'
              : 'Plantilla del Coach guardada correctamente.'
          );
        }
      } catch (err) {
        setFormError(err?.message || 'No se pudo guardar la rutina del Coach.');
      } finally {
        setIsSaving(false);
      }
    }, 160);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="rounded-2xl border border-neutral-200 bg-white p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-neutral-950 flex items-center gap-2">
              <Layers className="h-5 w-5" /> Creador Manual de Rutinas (Coach)
            </h2>
            <p className="text-sm text-neutral-600 mt-0.5">
              Arma rutinas por bloques con máquinas activas reales del inventario. Se sincroniza
              con el 2do Monitor y WhatsApp al instante.
            </p>
          </div>
          <span className="rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-1.5 font-mono text-xs font-bold text-neutral-800 self-start">
            {activeMachines.length} máquinas activas en piso
          </span>
        </div>

        {/* Target & Coach Setup */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 pt-2 border-t border-neutral-200">
          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
              Destino de la rutina
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setTargetMode('socio')}
                style={targetMode === 'socio' ? theme.buttonStyle : undefined}
                className={`rounded-xl border py-2 text-xs font-bold cursor-pointer ${
                  targetMode === 'socio'
                    ? 'border-transparent'
                    : 'border-neutral-200 bg-white text-neutral-700'
                }`}
              >
                Para socio
              </button>
              <button
                type="button"
                onClick={() => setTargetMode('plantilla')}
                style={targetMode === 'plantilla' ? theme.buttonStyle : undefined}
                className={`rounded-xl border py-2 text-xs font-bold cursor-pointer ${
                  targetMode === 'plantilla'
                    ? 'border-transparent'
                    : 'border-neutral-200 bg-white text-neutral-700'
                }`}
              >
                Plantilla
              </button>
            </div>
          </div>

          {targetMode === 'socio' && (
            <div className="md:col-span-4">
              <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                Socio asignado
              </label>
              <select
                value={selectedMemberId}
                onChange={(e) => handleLoadMemberRoutine(e.target.value)}
                className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm font-semibold text-neutral-950 focus:border-neutral-950 focus:outline-none"
              >
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.nombre} {m.rutinaManual ? '· Ya tiene rutina manual' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className={targetMode === 'socio' ? 'md:col-span-3' : 'md:col-span-5'}>
            <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
              Nombre / enfoque de la rutina
            </label>
            <input
              type="text"
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              placeholder="Ej. Pecho + Espalda en Biseries"
              className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm font-semibold text-neutral-950 focus:border-neutral-950 focus:outline-none"
            />
          </div>

          <div className={targetMode === 'socio' ? 'md:col-span-2' : 'md:col-span-4'}>
            <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
              Nombre del Coach (firma)
            </label>
            <input
              type="text"
              value={coachNombre}
              onChange={(e) => setCoachNombre(e.target.value)}
              placeholder="Nombre del Coach"
              className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm font-semibold text-neutral-950 focus:border-neutral-950 focus:outline-none"
            />
          </div>
        </div>

        {/* Saved Templates Quick Loader */}
        {templates.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2.5">
            <span className="text-xs font-bold text-neutral-700">Cargar plantilla guardada:</span>
            <select
              value=""
              onChange={(e) => handleLoadTemplate(e.target.value)}
              className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-neutral-950 focus:outline-none"
            >
              <option value="">Elegir plantilla...</option>
              {templates.map((tpl) => (
                <option key={tpl.id} value={tpl.id}>
                  {tpl.titulo} · Coach {tpl.coachNombre} ({tpl.bloques?.length || 0} bloques)
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Add Block Controls */}
      <div className="rounded-2xl border border-neutral-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-bold text-neutral-950">
            Bloques de entrenamiento ({bloques.length})
          </h3>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={newBlockType}
              onChange={(e) => setNewBlockType(e.target.value)}
              className="rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm font-semibold text-neutral-950 focus:outline-none"
            >
              {BLOCK_TYPE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => handleAddBlock(newBlockType)}
              style={theme.buttonStyle}
              className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-bold hover:opacity-90 cursor-pointer"
            >
              <Plus className="h-4 w-4" /> Agregar bloque
            </button>
          </div>
        </div>

        {bloques.length === 0 ? (
          <div className="rounded-xl border border-dashed border-neutral-300 p-8 text-center text-sm text-neutral-500">
            Agrega un bloque (Individual, Biserie, Triserie o Circuito) para armar la rutina.
          </div>
        ) : (
          <div className="space-y-4">
            {bloques.map((blk, blkIdx) => {
              const typeMeta =
                BLOCK_TYPE_OPTIONS.find((o) => o.id === blk.tipo) || BLOCK_TYPE_OPTIONS[0];
              return (
                <div
                  key={blk.id}
                  className="rounded-2xl border border-neutral-200 bg-neutral-50 p-4 sm:p-5 space-y-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-lg bg-neutral-950 px-2.5 py-1 font-mono text-xs font-extrabold text-white">
                        Bloque #{blkIdx + 1}
                      </span>
                      <select
                        value={blk.tipo}
                        onChange={(e) => handleChangeBlockType(blk.id, e.target.value)}
                        className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1 text-xs font-bold text-neutral-950 focus:outline-none"
                      >
                        {BLOCK_TYPE_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <span className="text-xs text-neutral-500">{typeMeta.label}</span>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setBloques((prev) => prev.filter((item) => item.id !== blk.id))
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-xs font-semibold text-neutral-600 hover:border-neutral-950 hover:text-neutral-950 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Quitar bloque
                    </button>
                  </div>

                  {/* Block Prescription */}
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-neutral-600 mb-1">
                        Series
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={12}
                        value={blk.series}
                        onChange={(e) =>
                          setBloques((prev) =>
                            prev.map((item) =>
                              item.id === blk.id
                                ? { ...item, series: Number(e.target.value) || 1 }
                                : item
                            )
                          )
                        }
                        className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm font-mono font-bold text-neutral-950"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-neutral-600 mb-1">
                        Repeticiones
                      </label>
                      <input
                        type="text"
                        value={blk.reps}
                        onChange={(e) =>
                          setBloques((prev) =>
                            prev.map((item) =>
                              item.id === blk.id ? { ...item, reps: e.target.value } : item
                            )
                          )
                        }
                        placeholder="10–12 reps"
                        className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm font-semibold text-neutral-950"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-neutral-600 mb-1">
                        Descanso (seg)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={300}
                        step={5}
                        value={blk.descansoSeg}
                        onChange={(e) =>
                          setBloques((prev) =>
                            prev.map((item) =>
                              item.id === blk.id
                                ? { ...item, descansoSeg: Number(e.target.value) || 0 }
                                : item
                            )
                          )
                        }
                        className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm font-mono font-bold text-neutral-950"
                      />
                    </div>
                  </div>

                  {/* Active Machines in Block */}
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-neutral-600">
                      Máquinas activas del inventario:
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {blk.ejercicios.map((ej, exIdx) => (
                        <div key={`${blk.id}-ex-${exIdx}`} className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-neutral-500 w-6 shrink-0">
                            {blkIdx + 1}.{exIdx + 1}
                          </span>
                          <select
                            value={ej.machineId}
                            onChange={(e) =>
                              handleChangeExerciseMachine(blk.id, exIdx, e.target.value)
                            }
                            className="flex-1 rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm font-semibold text-neutral-950 focus:border-neutral-950 focus:outline-none"
                          >
                            {activeMachines.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.nombre} ({m.grupoMuscular} · {m.ocupacionActual ?? m.ocupacionEstimada ?? 35}% uso)
                              </option>
                            ))}
                          </select>
                          {blk.tipo === 'circuito' && blk.ejercicios.length > 4 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveCircuitStation(blk.id, exIdx)}
                              className="rounded-lg p-1.5 text-neutral-400 hover:text-neutral-950 cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>

                    {blk.tipo === 'circuito' && (
                      <button
                        type="button"
                        onClick={() => handleAddCircuitStation(blk.id)}
                        className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-bold text-neutral-800 hover:border-neutral-950 cursor-pointer"
                      >
                        + Agregar estación al circuito
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {targetMode === 'socio' && (
          <label className="flex items-center gap-2.5 text-sm font-semibold text-neutral-800 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={guardarComoPlantilla}
              onChange={(e) => setGuardarComoPlantilla(e.target.checked)}
              className="h-4 w-4 accent-neutral-950 cursor-pointer"
            />
            Guardar también como plantilla reutilizable del Coach
          </label>
        )}

        {formError && (
          <div className="rounded-xl border border-neutral-950 bg-neutral-100 px-4 py-2.5 text-sm font-semibold text-neutral-950">
            {formError}
          </div>
        )}

        {savedNotice && (
          <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-2.5 text-sm font-semibold text-neutral-900 flex items-center gap-2">
            <Check className="h-4 w-4" /> {savedNotice}
          </div>
        )}

        {/* Coach Signature + Save Action */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-neutral-200">
          <div className="text-sm font-semibold text-neutral-800">
            Rutina asignada por Coach:{' '}
            <strong className="text-neutral-950">{coachNombre || defaultCoachName}</strong>
          </div>

          <button
            type="submit"
            disabled={isSaving || activeMachines.length === 0}
            style={theme.buttonStyle}
            className="rounded-xl px-5 py-3 text-sm font-extrabold hover:opacity-90 disabled:opacity-50 transition cursor-pointer"
          >
            {isSaving
              ? 'Guardando rutina...'
              : targetMode === 'socio'
              ? 'Guardar rutina para socio'
              : 'Guardar plantilla del Coach'}
          </button>
        </div>
      </div>
    </form>
  );
}

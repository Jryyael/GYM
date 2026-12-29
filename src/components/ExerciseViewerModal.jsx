import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Pause, Play, X } from 'lucide-react';
import ExerciseAnimationStage from './ExerciseAnimationStage';
import ExerciseMotionSVG from './ExerciseMotionSVG';

const PART_LETTERS = ['A', 'B', 'C', 'D'];

function defaultNormalizeText(value = '') {
  try {
    return String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();
  } catch {
    return String(value || '').toLowerCase().trim();
  }
}

function buildGroupEntries(exercises = [], activeIdx = 0, splitComboFn) {
  const list = Array.isArray(exercises) ? exercises : [];
  const ex = list[activeIdx] || null;
  if (!ex) return { kindLabel: '', entries: [], isSupersetList: false };

  const groupKey = String(ex?.supersetGroup || '').trim().toUpperCase();
  if (groupKey && list.length > 1) {
    const peerIndices = [];
    list.forEach((item, idx) => {
      if (String(item?.supersetGroup || '').trim().toUpperCase() === groupKey) {
        peerIndices.push(idx);
      }
    });
    if (peerIndices.length >= 2) {
      return {
        isSupersetList: true,
        kindLabel: peerIndices.length >= 3 ? 'Triserie' : 'Biserie',
        entries: peerIndices.map((peerIdx, pos) => {
          const peer = list[peerIdx];
          return {
            key: `ss-${peerIdx}`,
            letter: PART_LETTERS[pos] || `P${pos + 1}`,
            exerciseIdx: peerIdx,
            rawName: String(peer?.name || peer?.ejercicio || peer?.exercise_name || `Ejercicio ${pos + 1}`).trim(),
            reps: String(peer?.reps || '10–12 reps'),
            exercise: peer,
          };
        }),
      };
    }
  }

  const combo = typeof splitComboFn === 'function' ? splitComboFn(ex) : { isCombo: false, parts: [] };
  if (combo?.isCombo && Array.isArray(combo.parts) && combo.parts.length >= 2) {
    return {
      isSupersetList: false,
      kindLabel: combo.kindLabel || (combo.parts.length >= 3 ? 'Triserie' : 'Biserie'),
      entries: combo.parts.map((part, pos) => ({
        key: `part-${pos}`,
        letter: part.letter || PART_LETTERS[pos] || `P${pos + 1}`,
        exerciseIdx: activeIdx,
        partIdx: pos,
        rawName: String(part.name || `Parte ${pos + 1}`).trim(),
        reps: String(part.reps || ex?.reps || '10–12 reps'),
        partData: part,
        exercise: ex,
      })),
    };
  }

  return { kindLabel: '', entries: [], isSupersetList: false };
}

/**
 * Visor unificado sin saltos de altura para días completos y tarjetas individuales,
 * con auto-scroll en pestañas y soporte real de bloques A | B | C.
 */
export default function ExerciseViewerModal({
  isOpen = false,
  onClose,
  mode = 'day', // 'day' | 'single'
  headerEyebrow = 'Modo Vista · Solo Lectura',
  headerTitle = 'Rutina del día',
  exercises = [],
  initialIndex = 0,
  initialPartIndex = 0,
  onIndexChange,
  remoteExercises = [],
  remoteExerciseByKey = null,
  activeDayFocusLabel = '',
  accentColor = '#38BDF8',
  resolveDisplayName,
  resolveAnimationUrl,
  normalizeMuscleGroup,
  normalizeEquipmentLabel,
  normalizeTextFn = defaultNormalizeText,
  buildTechniqueGuide,
  extractNoteFn,
  splitComboFn,
}) {
  const safeExercises = Array.isArray(exercises) ? exercises : [];
  const [activeIdx, setActiveIdx] = useState(initialIndex);
  const [activePartIdx, setActivePartIdx] = useState(initialPartIndex);
  const [visualMode, setVisualMode] = useState('motion');
  const [paused, setPaused] = useState(false);
  const [techniqueOpen, setTechniqueOpen] = useState(false);
  const tabRefs = useRef([]);

  useEffect(() => {
    if (!isOpen) return;
    const clamped = Math.max(0, Math.min(Number(initialIndex) || 0, Math.max(0, safeExercises.length - 1)));
    setActiveIdx(clamped);
    setActivePartIdx(Math.max(0, Number(initialPartIndex) || 0));
    setVisualMode('motion');
    setPaused(false);
    setTechniqueOpen(false);
  }, [isOpen, initialIndex, initialPartIndex, safeExercises.length]);

  const clampedIdx = Math.max(0, Math.min(activeIdx, Math.max(0, safeExercises.length - 1)));
  const activeEx = safeExercises[clampedIdx] || null;

  useEffect(() => {
    if (!isOpen) return;
    const el = tabRefs.current[clampedIdx];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [isOpen, clampedIdx]);

  const groupInfo = useMemo(
    () => buildGroupEntries(safeExercises, clampedIdx, splitComboFn),
    [safeExercises, clampedIdx, splitComboFn]
  );

  if (!isOpen) return null;

  const hasParts = groupInfo.entries.length >= 2;
  let selectedEntry = null;
  if (hasParts) {
    if (groupInfo.isSupersetList) {
      selectedEntry =
        groupInfo.entries.find((e) => e.exerciseIdx === clampedIdx) || groupInfo.entries[0];
    } else {
      const pIdx = Math.max(0, Math.min(activePartIdx, groupInfo.entries.length - 1));
      selectedEntry = groupInfo.entries[pIdx] || groupInfo.entries[0];
    }
  }

  const targetExerciseObj = selectedEntry?.exercise || activeEx;
  const targetRawName =
    selectedEntry?.rawName ||
    (targetExerciseObj && resolveDisplayName
      ? resolveDisplayName(targetExerciseObj)
      : targetExerciseObj?.name || targetExerciseObj?.ejercicio || `Ejercicio ${clampedIdx + 1}`) ||
    'Descanso';

  const cleanTargetName = String(targetRawName)
    .replace(/^(?:triserie|biserie|superserie|superset)\s*:\s*/i, '')
    .replace(/^[A-Da-d]\s*[.:·-]\s*/, '')
    .trim() || targetRawName;

  const matchedRemote =
    remoteExerciseByKey?.byName?.get(normalizeTextFn(cleanTargetName)) || null;

  // Resuelve músculo propio de la parte A/B/C antes de heredar el del bloque padre
  const inferredPartMuscle =
    normalizeMuscleGroup && cleanTargetName ? normalizeMuscleGroup('', cleanTargetName) : '';
  const explicitTargetMuscle =
    matchedRemote?.muscle_group ||
    selectedEntry?.partData?.muscle ||
    (!hasParts ? targetExerciseObj?.muscle_group || targetExerciseObj?.grupoMuscular : '') ||
    '';

  let canonicalMuscle = inferredPartMuscle;
  if (!canonicalMuscle || /^general$/i.test(canonicalMuscle)) {
    canonicalMuscle = normalizeMuscleGroup
      ? normalizeMuscleGroup(explicitTargetMuscle || activeDayFocusLabel, cleanTargetName)
      : explicitTargetMuscle || 'General';
  }

  const shortEquip = normalizeEquipmentLabel
    ? normalizeEquipmentLabel(
        matchedRemote?.equipment_type ||
          selectedEntry?.partData?.equipment ||
          targetExerciseObj?.equipment_type ||
          targetExerciseObj?.patronMovimiento,
        cleanTargetName
      )
    : '';

  const animUrl = targetExerciseObj
    ? matchedRemote?.animation_url ||
      ((!hasParts || groupInfo.isSupersetList) && targetExerciseObj?.animation_url) ||
      (resolveAnimationUrl ? resolveAnimationUrl(targetExerciseObj, remoteExercises, cleanTargetName) : '') ||
      ''
    : '';

  const stageExerciseProp = targetExerciseObj
    ? {
        ...targetExerciseObj,
        name: cleanTargetName,
        ejercicio: cleanTargetName,
        muscle_group: canonicalMuscle,
        animation_url: animUrl,
        equipment_type:
          /^gimnasio$/i.test(String(targetExerciseObj?.equipment_type || '')) ||
          !targetExerciseObj?.equipment_type ||
          (hasParts && !groupInfo.isSupersetList)
            ? shortEquip || ''
            : targetExerciseObj.equipment_type,
      }
    : null;

  const guide =
    targetExerciseObj && buildTechniqueGuide
      ? buildTechniqueGuide(cleanTargetName, canonicalMuscle, shortEquip)
      : null;

  const setsCount = Math.max(
    1,
    Number(targetExerciseObj?.series ?? targetExerciseObj?.sets ?? 4) || 4
  );
  const repsLabel = String(selectedEntry?.reps || targetExerciseObj?.reps || '10–12 reps');
  const noteText =
    targetExerciseObj && extractNoteFn
      ? extractNoteFn(targetExerciseObj)
      : String(targetExerciseObj?.notas || targetExerciseObj?.notes || '').trim();

  const selectExerciseIndex = (nextIdx) => {
    const clamped = Math.max(0, Math.min(nextIdx, Math.max(0, safeExercises.length - 1)));
    setActiveIdx(clamped);
    setActivePartIdx(0);
    onIndexChange?.(clamped);
  };

  const resolvedTitleForHeader = hasParts && selectedEntry
    ? `${selectedEntry.letter} · ${cleanTargetName}`
    : cleanTargetName || headerTitle;

  const cleanedRepsShort = String(repsLabel || '10–12')
    .replace(/\b(?:repeticiones|reps?)\b/gi, '')
    .trim();

  const metaSummaryParts = [
    `${setsCount} × ${cleanedRepsShort || '10–12'}`,
    canonicalMuscle,
    shortEquip && !/^gimnasio$/i.test(shortEquip) ? shortEquip : '',
  ].filter(Boolean);

  const modalNode = (
    <div
      className="fixed inset-0 z-[120] bg-black/85 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 animate-bh-pop"
      style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
      role="dialog"
      aria-modal="true"
      aria-label={resolvedTitleForHeader}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md h-[88dvh] max-h-[780px] flex flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-white/15 bg-[#0A0A0E] text-white shadow-2xl"
      >
        {/* Header limpio sin repetición ni truncamiento */}
        <div className="shrink-0 px-5 pt-4 pb-3 border-b border-white/[0.08] bg-[#0A0A0E] space-y-2.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-2 text-[11px] font-bold text-zinc-400">
                <span className="font-mono bh-tabular text-zinc-300">
                  {clampedIdx + 1} / {Math.max(1, safeExercises.length)}
                </span>
                {hasParts && (
                  <span className="rounded-full border border-[rgba(var(--bh-accent-rgb),0.45)] bg-[rgba(var(--bh-accent-rgb),0.15)] px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-white">
                    {groupInfo.kindLabel}
                  </span>
                )}
              </div>
              <h3 className="text-lg font-black text-white leading-snug break-words">
                {resolvedTitleForHeader}
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar visor de ejercicios"
              className="h-9 w-9 rounded-full border border-white/15 bg-white/[0.06] text-zinc-200 hover:text-white flex items-center justify-center shrink-0 bh-press cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Tira compacta de ejercicios solo en modo día */}
          {mode === 'day' && safeExercises.length > 1 && (
            <div
              style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
              className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [&::-webkit-scrollbar]:hidden"
            >
              {safeExercises.map((item, idx) => {
                const isActive = idx === clampedIdx;
                return (
                  <button
                    key={`viewer-tab-${item?.uid || idx}`}
                    ref={(el) => {
                      tabRefs.current[idx] = el;
                    }}
                    type="button"
                    onClick={() => selectExerciseIndex(idx)}
                    className={`shrink-0 rounded-full px-3 py-1 text-xs font-black bh-tabular bh-press cursor-pointer transition ${
                      isActive
                        ? 'bg-white text-black shadow-sm'
                        : 'border border-white/12 bg-white/[0.04] text-zinc-300 hover:text-white'
                    }`}
                  >
                    #{idx + 1}
                  </button>
                );
              })}
            </div>
          )}

          {/* Tabs compactos A · B (solo biseries/triseries) */}
          {hasParts && (
            <div
              className={`grid gap-1.5 ${
                groupInfo.entries.length >= 3 ? 'grid-cols-3' : 'grid-cols-2'
              }`}
            >
              {groupInfo.entries.map((part, pIdx) => {
                const isPartActive = groupInfo.isSupersetList
                  ? part.exerciseIdx === clampedIdx
                  : pIdx === (selectedEntry?.partIdx ?? 0);
                return (
                  <button
                    key={part.key}
                    type="button"
                    onClick={() => {
                      if (groupInfo.isSupersetList) {
                        selectExerciseIndex(part.exerciseIdx);
                      } else {
                        setActivePartIdx(pIdx);
                      }
                    }}
                    className={`rounded-xl border px-2.5 py-1.5 text-center text-xs font-black bh-press cursor-pointer transition ${
                      isPartActive
                        ? 'border-white bg-white text-black'
                        : 'border-white/12 bg-white/[0.04] text-zinc-200 hover:bg-white/[0.08]'
                    }`}
                  >
                    Parte {part.letter}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Cuerpo limpio sin títulos repetidos */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3.5">
          {targetExerciseObj ? (
            <>
              <div className="rounded-2xl border border-white/10 bg-black/55 p-2.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2 px-1">
                  <div className="inline-flex items-center rounded-full border border-white/12 bg-white/[0.04] p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setVisualMode('motion')}
                      className={`rounded-full px-3 py-1 font-bold cursor-pointer ${
                        visualMode === 'motion'
                          ? 'bg-white text-black'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      Animación
                    </button>
                    <button
                      type="button"
                      onClick={() => setVisualMode('muscles')}
                      className={`rounded-full px-3 py-1 font-bold cursor-pointer ${
                        visualMode === 'muscles'
                          ? 'bg-white text-black'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      Músculos
                    </button>
                  </div>

                  {visualMode === 'motion' && (
                    <button
                      type="button"
                      onClick={() => setPaused((p) => !p)}
                      className="h-8 w-8 rounded-full border border-white/15 bg-white/[0.06] text-white flex items-center justify-center cursor-pointer"
                      aria-label={paused ? 'Reanudar animación' : 'Pausar animación'}
                    >
                      {paused ? (
                        <Play className="h-3.5 w-3.5 fill-current" />
                      ) : (
                        <Pause className="h-3.5 w-3.5 fill-current" />
                      )}
                    </button>
                  )}
                </div>

                <div className="h-[280px] w-full rounded-xl overflow-hidden bg-[#07070A] flex items-center justify-center">
                  {visualMode === 'muscles' ? (
                    <ExerciseAnimationStage
                      key={`stage-${clampedIdx}-${activePartIdx}-${stageExerciseProp?.name || 'ex'}`}
                      exercise={stageExerciseProp}
                      animationUrl={animUrl}
                      muscleGroup={canonicalMuscle}
                      accentColor={accentColor}
                      className="w-full !h-full !max-h-full"
                    />
                  ) : (
                    <ExerciseMotionSVG
                      key={`motion-${clampedIdx}-${activePartIdx}-${stageExerciseProp?.name || 'ex'}`}
                      exercise={stageExerciseProp}
                      paused={paused}
                      onTogglePause={() => setPaused((p) => !p)}
                      className="w-full !h-full"
                    />
                  )}
                </div>
              </div>

              {/* Una sola línea unificada de metadatos */}
              <div className="text-center">
                <span className="inline-flex items-center justify-center rounded-full border border-white/12 bg-white/[0.05] px-4 py-1.5 text-sm font-bold text-zinc-100 bh-tabular">
                  {metaSummaryParts.join(' · ')}
                </span>
              </div>

              {/* Técnica compacta colapsable (1–2 puntos claros) */}
              {(guide || noteText) && (
                <div className="rounded-2xl border border-white/10 bg-white/[0.03] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setTechniqueOpen((prev) => !prev)}
                    className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-white/[0.03]"
                  >
                    <span className="text-xs font-black uppercase tracking-wider text-zinc-200">
                      Técnica
                    </span>
                    <span className="text-xs font-bold text-zinc-400">
                      {techniqueOpen ? 'Ocultar' : 'Ver puntos clave'}
                    </span>
                  </button>
                  {techniqueOpen && (
                    <div className="px-4 pb-3.5 pt-1 border-t border-white/[0.06] space-y-2 text-sm text-zinc-200">
                      {guide?.cues?.length > 0 && (
                        <ul className="space-y-1.5 list-disc pl-4 leading-relaxed text-xs sm:text-sm">
                          {guide.cues.slice(0, 2).map((cue, cIdx) => (
                            <li key={cIdx}>{cue}</li>
                          ))}
                        </ul>
                      )}
                      {noteText && (
                        <div className="rounded-xl border border-amber-400/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-200 font-semibold">
                          Nota: {noteText}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="h-full flex items-center justify-center text-xs text-zinc-400">
              No hay ejercicios configurados para este día.
            </div>
          )}
        </div>

        {/* Footer fijo clavado abajo */}
        <div
          className="shrink-0 px-5 pt-3 border-t border-white/[0.08] bg-[#0A0A0E]"
          style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 1rem)' }}
        >
          {mode === 'day' && safeExercises.length > 1 ? (
            <div className="flex items-center justify-between gap-2.5">
              <button
                type="button"
                disabled={clampedIdx <= 0}
                onClick={() => selectExerciseIndex(clampedIdx - 1)}
                className="flex-1 rounded-2xl border border-white/15 bg-white/[0.05] hover:bg-white/[0.1] py-3 px-3 text-xs font-bold text-white disabled:opacity-35 disabled:cursor-not-allowed bh-press cursor-pointer"
              >
                ← Anterior
              </button>
              <span className="font-mono text-xs font-black text-zinc-300 px-2 shrink-0 bh-tabular">
                {clampedIdx + 1} / {safeExercises.length}
              </span>
              <button
                type="button"
                disabled={clampedIdx >= safeExercises.length - 1}
                onClick={() => selectExerciseIndex(clampedIdx + 1)}
                className="flex-1 bh-cta-skin rounded-2xl py-3 px-3 text-xs font-black text-white disabled:opacity-35 disabled:cursor-not-allowed bh-press cursor-pointer"
              >
                Siguiente →
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="w-full bh-cta-skin rounded-2xl py-3 px-4 text-xs font-black text-white bh-press cursor-pointer"
            >
              Cerrar vista
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
}

import React, { useEffect, useId, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Pause,
  Play,
  RotateCw,
  X,
} from 'lucide-react';
import bodyFrontWebp from '../assets/portal/body-front.webp';
import bodyBackWebp from '../assets/portal/body-back.webp';
import ExerciseMotionSVG from './ExerciseMotionSVG';
import { isMachineRowInMaintenance, matchMaintenanceMachine } from '../utils/exerciseCatalog';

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

function sanitizeDisplayExerciseTitle(raw = '') {
  return String(raw || '')
    .replace(/^(?:triserie|biserie|superserie|superset)\s*:\s*/i, '')
    .replace(/^[A-Da-d]\s*[.:·-]\s*/, '')
    .replace(/^(?:[aá]rea|zona)\s+de\s+[^/]+?\/\s*/i, '')
    .replace(/\s*\/\s*(?:[aá]rea|zona)\s+de\s+[^/]+$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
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
            rawName: String(
              peer?.name || peer?.ejercicio || peer?.exercise_name || `Ejercicio ${pos + 1}`
            ).trim(),
            reps: String(peer?.reps || '10–12 reps'),
            exercise: peer,
          };
        }),
      };
    }
  }

  const combo =
    typeof splitComboFn === 'function' ? splitComboFn(ex) : { isCombo: false, parts: [] };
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
 * Determina automáticamente la vista (`frontal` | `posterior`), los músculos primarios
 * y secundarios a iluminar sobre el modelo anatómico 3D.
 */
function resolveAnatomicalActivation(exerciseName = '', canonicalMuscle = '') {
  const hay = defaultNormalizeText(`${canonicalMuscle} ${exerciseName}`);
  const primary = new Set();
  const secondary = new Set();
  let autoView = 'frontal';

  const isLegCtx = /(pierna|cuadricep|femoral|isquio|gluteo|cadera|pantorrilla|gemelo|abduct|aduct|sentadilla|prensa|hip thrust|elevacion de pelvis|peso muerto|desplante|zancada|bulgara)/.test(
    hay
  );
  const isRearDelt = /(face pull|pajaro|posterior|deltoide posterior|peck deck inverso|aperturas inversas)/.test(
    hay
  );

  if (/(pecho|pector|press plano|press banca|press inclinado|press declinado|aperturas|cruces|peck deck|pec fly)/.test(hay) && !isRearDelt) {
    primary.add('pecho');
    secondary.add('hombro_ant');
    secondary.add('triceps');
    autoView = 'frontal';
  } else if (/(espalda|dorsal|jalon|pulldown|dominada|remo|trapecio|encogimiento con barra|encogimiento con mancuerna)/.test(hay) && !/(tricep)/.test(hay)) {
    if (/trapecio|encogimiento/.test(hay) && !/(abdom|cuerda|polea)/.test(hay)) {
      primary.add('trapecio');
      secondary.add('espalda');
    } else {
      primary.add('espalda');
      secondary.add('trapecio');
      secondary.add('hombro_post');
      secondary.add('biceps');
    }
    autoView = 'posterior';
  } else if (isRearDelt) {
    primary.add('hombro_post');
    secondary.add('trapecio');
    secondary.add('espalda');
    autoView = 'posterior';
  } else if (/(hombro|deltoid|press militar|arnold|elevaciones? laterales|elevaciones? frontales)/.test(hay)) {
    primary.add('hombro_ant');
    secondary.add('hombro_post');
    secondary.add('triceps');
    autoView = 'frontal';
  } else if (/(tricep|fondo|copa|rompecraneos|frances|press cerrado)/.test(hay) || (/extension/.test(hay) && !isLegCtx)) {
    primary.add('triceps');
    secondary.add('hombro_ant');
    autoView = 'posterior';
  } else if (/(bicep|martillo|predicador|concentrado)/.test(hay) || (/curl/.test(hay) && !isLegCtx)) {
    primary.add('biceps');
    secondary.add('antebrazo');
    autoView = 'frontal';
  } else if (/(antebrazo|muneca)/.test(hay)) {
    primary.add('antebrazo');
    secondary.add('biceps');
    autoView = 'frontal';
  } else if (/(gluteo|hip thrust|elevacion de pelvis|puente de gluteo|patada|abduct|abduccion)/.test(hay)) {
    primary.add('gluteos');
    secondary.add('femoral');
    if (/abduct/.test(hay)) secondary.add('cuadriceps');
    autoView = 'posterior';
  } else if (/(femoral|isquio|curl de pierna|peso muerto rumano|peso muerto|buenos dias)/.test(hay)) {
    primary.add('femoral');
    secondary.add('gluteos');
    secondary.add('lumbar');
    autoView = 'posterior';
  } else if (/(pantorrilla|gemelo|talon|soleo)/.test(hay)) {
    primary.add('pantorrilla');
    secondary.add('femoral');
    autoView = 'posterior';
  } else if (/(aduct|aduccion)/.test(hay)) {
    primary.add('aductores');
    secondary.add('cuadriceps');
    autoView = 'frontal';
  } else if (/(cuadricep|sentadilla|prensa|hack|extension de pierna|extension de cuadricep|zancada|bulgara|desplante|sissy)/.test(hay)) {
    primary.add('cuadriceps');
    secondary.add('gluteos');
    if (/sentadilla|desplante|bulgara|zancada/.test(hay)) secondary.add('femoral');
    autoView = 'frontal';
  } else if (/(abdom|abs|core|plancha|crunch|oblicuo|elevacion de piernas|encogimiento.*(cuerda|polea|abdom))/.test(hay)) {
    primary.add('abdomen');
    secondary.add('lumbar');
    autoView = 'frontal';
  } else if (/(lumbar|hiperextension)/.test(hay)) {
    primary.add('lumbar');
    secondary.add('gluteos');
    autoView = 'posterior';
  } else if (isLegCtx) {
    primary.add('cuadriceps');
    secondary.add('gluteos');
    autoView = 'frontal';
  } else {
    primary.add('pecho');
    secondary.add('abdomen');
    autoView = 'frontal';
  }

  return { autoView, primary, secondary };
}

function buildTempoSpec(rawTempo = '', exerciseName = '') {
  const hay = defaultNormalizeText(exerciseName);
  const customTempo = String(rawTempo || '').trim();
  if (/plancha|plank|isometr|wall\s*sit|dead\s*hang|aguante/.test(hay)) {
    return {
      isIsometric: true,
      badge: 'Isométrico',
      text: 'Mantén firme · Respira continuo · Sin arquear lumbar',
    };
  }
  if (/cardio|caminadora|bici|eliptica|escaladora|trote/.test(hay)) {
    return {
      isIsometric: true,
      badge: 'Ritmo continuo',
      text: 'Paso constante · Respiración nasal rítmica',
    };
  }
  if (customTempo) {
    return {
      isIsometric: false,
      badge: `Tempo ${customTempo}`,
      text: 'Baja controlado 3s · Pausa 1s · Sube 1s',
    };
  }
  return {
    isIsometric: false,
    badge: 'Tempo 3-1-1',
    text: 'Baja controlado 3s · Pausa 1s · Sube 1s',
  };
}

/**
 * Escenario anatómico 3D opcional con auto-orientación Frontal/Posterior y botón manual de giro.
 */
function AnatomicalStage3D({
  primarySet,
  secondarySet,
  view,
  onToggleView,
  primaryMuscleLabel,
}) {
  const uid = useId().replace(/:/g, '');
  const isFrontal = view !== 'posterior';

  const getRegionProps = (regionKey) => {
    const isPrimary = primarySet.has(regionKey);
    const isSecondary = !isPrimary && secondarySet.has(regionKey);
    if (!isPrimary && !isSecondary) return null;

    return {
      fill: isPrimary ? 'var(--bh-accent-bright, #EF4444)' : '#F59E0B',
      fillOpacity: isPrimary ? 0.78 : 0.3,
      stroke: isPrimary ? 'var(--bh-accent-bright, #EF4444)' : '#FBBF24',
      strokeOpacity: isPrimary ? 0.88 : 0.36,
      strokeWidth: isPrimary ? 1.2 : 0.65,
      strokeLinejoin: 'round',
      style: {
        filter: isPrimary
          ? 'drop-shadow(0 0 10px rgba(var(--bh-accent-rgb, 239, 68, 68), 0.88))'
          : 'drop-shadow(0 0 5px rgba(245, 158, 11, 0.38))',
      },
      className: `pointer-events-none ${isPrimary ? 'bh-muscle-active' : ''}`,
    };
  };

  return (
    <div className="relative h-full w-full flex items-center justify-center overflow-hidden bg-[#060609]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-12 top-8 bottom-8 rounded-full blur-3xl opacity-25 bh-pulse-glow"
        style={{ backgroundColor: 'var(--bh-accent, #DC2626)' }}
      />

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={`viewer-3d-${view}`}
          initial={{ opacity: 0, scale: 0.96, rotateY: isFrontal ? -10 : 10 }}
          animate={{ opacity: 1, scale: 1, rotateY: 0 }}
          exit={{ opacity: 0, scale: 0.96, rotateY: isFrontal ? 10 : -10 }}
          transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
          className="relative h-full aspect-[3/4] max-h-full mx-auto select-none"
          style={{
            WebkitMaskImage:
              'radial-gradient(ellipse 70% 86% at 50% 48%, #000 54%, transparent 98%)',
            maskImage:
              'radial-gradient(ellipse 70% 86% at 50% 48%, #000 54%, transparent 98%)',
          }}
        >
          <img
            src={isFrontal ? bodyFrontWebp : bodyBackWebp}
            alt={`Anatomía ${isFrontal ? 'frontal' : 'posterior'}`}
            decoding="async"
            className="h-full w-full object-contain pointer-events-none select-none"
          />

          <svg
            viewBox="0 0 300 400"
            preserveAspectRatio="xMidYMid meet"
            className="absolute inset-0 z-10 h-full w-full pointer-events-none"
            style={{ mixBlendMode: 'color-dodge' }}
          >
            {isFrontal ? (
              <g key={`v-front-${uid}`}>
                {(() => {
                  const s = getRegionProps('hombro_ant');
                  return s ? (
                    <>
                      <path d="M115 83 C101 83 90 91 89 107 C97 112 108 109 114 98 Z" {...s} />
                      <path d="M185 83 C199 83 210 91 211 107 C203 112 192 109 186 98 Z" {...s} />
                    </>
                  ) : null;
                })()}
                {(() => {
                  const s = getRegionProps('pecho');
                  return s ? (
                    <>
                      <path d="M116 88 C126 86 142 88 148 94 L148 117 C132 121 117 117 113 107 C112 100 113 92 116 88 Z" {...s} />
                      <path d="M184 88 C174 86 158 88 152 94 L152 117 C168 121 183 117 187 107 C188 100 187 92 184 88 Z" {...s} />
                    </>
                  ) : null;
                })()}
                {(() => {
                  const s = getRegionProps('biceps');
                  return s ? (
                    <>
                      <path d="M91 114 C85 123 82 135 84 147 C90 149 98 142 101 129 C102 121 97 116 91 114 Z" {...s} />
                      <path d="M209 114 C215 123 218 135 216 147 C210 149 202 142 199 129 C198 121 203 116 209 114 Z" {...s} />
                    </>
                  ) : null;
                })()}
                {(() => {
                  const s = getRegionProps('antebrazo');
                  return s ? (
                    <>
                      <path d="M83 151 C77 163 72 178 70 190 C75 192 81 183 87 169 C90 160 88 154 83 151 Z" {...s} />
                      <path d="M217 151 C223 163 228 178 230 190 C225 192 219 183 213 169 C210 160 212 154 217 151 Z" {...s} />
                    </>
                  ) : null;
                })()}
                {(() => {
                  const s = getRegionProps('abdomen');
                  return s ? (
                    <>
                      <path d="M133 122 L148 122 L148 137 L133 137 Z M152 122 L167 122 L167 137 L152 137 Z M133 140 L148 140 L148 156 L134 156 Z M152 140 L167 140 L166 156 L152 156 Z M135 159 L148 159 L148 177 L138 177 Z M152 159 L165 159 L162 177 L152 177 Z" {...s} />
                      <path d="M121 127 C126 130 130 137 131 151 L132 174 C126 170 121 162 119 149 C118 140 119 132 121 127 Z" {...s} />
                      <path d="M179 127 C174 130 170 137 169 151 L168 174 C174 170 179 162 181 149 C182 140 181 132 179 127 Z" {...s} />
                    </>
                  ) : null;
                })()}
                {(() => {
                  const s = getRegionProps('cuadriceps');
                  return s ? (
                    <>
                      <path d="M112 191 C124 189 140 195 147 210 L140 264 C128 267 116 261 111 247 C108 228 108 208 112 191 Z" {...s} />
                      <path d="M188 191 C176 189 160 195 153 210 L160 264 C172 267 184 261 189 247 C192 228 192 208 188 191 Z" {...s} />
                    </>
                  ) : null;
                })()}
                {(() => {
                  const s = getRegionProps('aductores');
                  return s ? (
                    <>
                      <path d="M136 196 C142 204 146 220 143 245 C135 244 131 227 130 205 Z" {...s} />
                      <path d="M164 196 C158 204 154 220 157 245 C165 244 169 227 170 205 Z" {...s} />
                    </>
                  ) : null;
                })()}
              </g>
            ) : (
              <g key={`v-back-${uid}`}>
                {(() => {
                  const s = getRegionProps('hombro_post');
                  return s ? (
                    <>
                      <path d="M113 84 C100 86 90 94 88 109 C96 113 107 109 113 99 Z" {...s} />
                      <path d="M187 84 C200 86 210 94 212 109 C204 113 193 109 187 99 Z" {...s} />
                    </>
                  ) : null;
                })()}
                {(() => {
                  const s = getRegionProps('trapecio');
                  return s ? (
                    <path d="M134 70 C143 66 157 66 166 70 L180 88 C164 96 136 96 120 88 Z" {...s} />
                  ) : null;
                })()}
                {(() => {
                  const s = getRegionProps('espalda');
                  return s ? (
                    <>
                      <path d="M113 94 C126 92 142 96 148 104 L148 156 C133 151 120 140 113 122 C109 110 110 100 113 94 Z" {...s} />
                      <path d="M187 94 C174 92 158 96 152 104 L152 156 C167 151 180 140 187 122 C191 110 190 100 187 94 Z" {...s} />
                    </>
                  ) : null;
                })()}
                {(() => {
                  const s = getRegionProps('lumbar');
                  return s ? <path d="M142 144 L158 144 L156 172 L144 172 Z" {...s} /> : null;
                })()}
                {(() => {
                  const s = getRegionProps('triceps');
                  return s ? (
                    <>
                      <path d="M90 114 C84 124 81 136 84 148 C91 149 98 141 101 129 C102 121 97 116 90 114 Z" {...s} />
                      <path d="M210 114 C216 124 219 136 216 148 C209 149 202 141 199 129 C198 121 203 116 210 114 Z" {...s} />
                    </>
                  ) : null;
                })()}
                {(() => {
                  const s = getRegionProps('gluteos');
                  return s ? (
                    <>
                      <path d="M114 178 C126 172 141 175 148 188 C145 207 131 216 116 210 C110 202 110 188 114 178 Z" {...s} />
                      <path d="M186 178 C174 172 159 175 152 188 C155 207 169 216 184 210 C190 202 190 188 186 178 Z" {...s} />
                    </>
                  ) : null;
                })()}
                {(() => {
                  const s = getRegionProps('femoral');
                  return s ? (
                    <>
                      <path d="M115 216 C125 218 139 218 144 224 L137 266 C127 268 116 264 112 252 Z" {...s} />
                      <path d="M185 216 C175 218 161 218 156 224 L163 266 C173 268 184 264 188 252 Z" {...s} />
                    </>
                  ) : null;
                })()}
                {(() => {
                  const s = getRegionProps('pantorrilla');
                  return s ? (
                    <>
                      <path d="M113 280 C121 278 131 282 132 294 C131 310 126 326 117 326 C112 313 111 295 113 280 Z" {...s} />
                      <path d="M187 280 C179 278 169 282 168 294 C169 310 174 326 183 326 C188 313 189 295 187 280 Z" {...s} />
                    </>
                  ) : null;
                })()}
              </g>
            )}
          </svg>
        </motion.div>
      </AnimatePresence>

      {/* Botón manual Frontal / Posterior arriba derecha */}
      <button
        type="button"
        onClick={onToggleView}
        aria-label={`Girar vista a ${isFrontal ? 'Posterior' : 'Frontal'}`}
        className="absolute top-2.5 right-2.5 z-20 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/80 hover:bg-white/15 backdrop-blur-md px-2.5 py-1 text-[10px] font-extrabold text-white bh-press cursor-pointer transition"
      >
        <RotateCw className="h-3 w-3 text-[var(--bh-accent-bright,#EF4444)]" />
        <span>{isFrontal ? 'Frontal' : 'Posterior'}</span>
      </button>

      {/* Leyenda sutil abajo */}
      <div className="pointer-events-none absolute bottom-2 inset-x-3 z-20 flex items-center justify-between gap-2 text-[10px] font-semibold text-zinc-300">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-black/70 px-2.5 py-0.5 backdrop-blur-sm border border-white/10">
          <span
            className="h-1.5 w-1.5 rounded-full animate-pulse"
            style={{ backgroundColor: 'var(--bh-accent-bright, #EF4444)' }}
          />
          <span>{primaryMuscleLabel || 'Enfoque muscular'}</span>
        </span>
        {secondarySet.size > 0 && (
          <span className="inline-flex items-center gap-1 rounded-full bg-black/70 px-2 py-0.5 backdrop-blur-sm border border-white/10">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
            <span>Secundario</span>
          </span>
        )}
      </div>
    </div>
  );
}

/**
 * Visor de ejercicios unificado con animación de ejecución como vista principal + switch opcional Músculos 3D,
 * altura estrictamente fija sin saltos, sin fila #1-#8 y sin recortes inferiores.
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
  onSwapExercise,
  machinesList = [],
  remoteExercises = [],
  remoteExerciseByKey = null,
  activeDayFocusLabel = '',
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
  const [stageMode, setStageMode] = useState('motion'); // 'motion' (default) | 'muscles'
  const [motionPaused, setMotionPaused] = useState(false);
  const [anatomyView, setAnatomyView] = useState('frontal');
  const [techniqueOpen, setTechniqueOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const clamped = Math.max(
      0,
      Math.min(Number(initialIndex) || 0, Math.max(0, safeExercises.length - 1))
    );
    setActiveIdx(clamped);
    setActivePartIdx(Math.max(0, Number(initialPartIndex) || 0));
    setStageMode('motion');
    setMotionPaused(false);
    setTechniqueOpen(false);
  }, [isOpen, initialIndex, initialPartIndex, safeExercises.length]);

  const clampedIdx = Math.max(0, Math.min(activeIdx, Math.max(0, safeExercises.length - 1)));
  const activeEx = safeExercises[clampedIdx] || null;

  const groupInfo = useMemo(
    () => buildGroupEntries(safeExercises, clampedIdx, splitComboFn),
    [safeExercises, clampedIdx, splitComboFn]
  );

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

  const cleanTargetName = sanitizeDisplayExerciseTitle(targetRawName) || targetRawName;

  const matchedRemote =
    remoteExerciseByKey?.byName?.get(normalizeTextFn(cleanTargetName)) || null;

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

  const anatomySpec = useMemo(
    () => resolveAnatomicalActivation(cleanTargetName, canonicalMuscle),
    [cleanTargetName, canonicalMuscle]
  );

  useEffect(() => {
    if (!isOpen) return;
    setAnatomyView(anatomySpec.autoView || 'frontal');
  }, [isOpen, clampedIdx, activePartIdx, cleanTargetName, anatomySpec.autoView]);

  if (!isOpen) return null;

  const rawEquipCandidate =
    selectedEntry?.partData?.equipment ||
    targetExerciseObj?.equipment_type ||
    matchedRemote?.equipment_type ||
    targetExerciseObj?.patronMovimiento ||
    '';
  const shortEquip = normalizeEquipmentLabel
    ? normalizeEquipmentLabel(rawEquipCandidate, cleanTargetName)
    : String(rawEquipCandidate || 'Máquina').trim();

  // Limpiar etiquetas heredadas o genéricas ("Máquinas Guiadas") y priorizar el equipo real del ejercicio activo
  const isVagueLabel = (val = '') =>
    /^(gimnasio|general|otro|maquinas?\s*guiadas?|zona\s+de\s+maquinas?)$/i.test(String(val || '').trim());
  const isCleanBodyOrBand = /peso\s*corporal|banda/i.test(shortEquip);
  const rawMachineLabel = sanitizeDisplayExerciseTitle(
    String(
      (!hasParts || groupInfo.isSupersetList ? targetExerciseObj?.machine_name : '') ||
        matchedRemote?.machine_name ||
        ''
    ).trim()
  );
  const displayEquipment = isCleanBodyOrBand
    ? shortEquip
    : rawMachineLabel && !isVagueLabel(rawMachineLabel) && shortEquip !== 'Máquina'
    ? rawMachineLabel
    : shortEquip && !isVagueLabel(shortEquip)
    ? shortEquip
    : rawMachineLabel && !isVagueLabel(rawMachineLabel)
    ? rawMachineLabel
    : 'Máquina';

  const rawAnimOrVideo = targetExerciseObj
    ? String(
        targetExerciseObj?.video_url ||
          targetExerciseObj?.videoUrl ||
          matchedRemote?.video_url ||
          matchedRemote?.videoUrl ||
          ((!hasParts || groupInfo.isSupersetList) &&
            (targetExerciseObj?.animation_url || matchedRemote?.animation_url)) ||
          (resolveAnimationUrl
            ? resolveAnimationUrl(targetExerciseObj, remoteExercises, cleanTargetName)
            : '') ||
          ''
      ).trim()
    : '';
  const isGifOrWebpUrl = Boolean(
    rawAnimOrVideo && /\.(gif|webp)(\?|#|$)/i.test(rawAnimOrVideo)
  );
  const isVideoStreamUrl = Boolean(
    rawAnimOrVideo &&
      !isGifOrWebpUrl &&
      (/\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(rawAnimOrVideo) ||
        Boolean(
          targetExerciseObj?.video_url ||
            targetExerciseObj?.videoUrl ||
            matchedRemote?.video_url ||
            matchedRemote?.videoUrl
        ))
  );
  const hasCustomStageMedia = isVideoStreamUrl || isGifOrWebpUrl;

  const stageExerciseProp = targetExerciseObj
    ? {
        ...targetExerciseObj,
        name: cleanTargetName,
        ejercicio: cleanTargetName,
        muscle_group: canonicalMuscle,
        animation_url: hasCustomStageMedia ? '' : rawAnimOrVideo,
        equipment_type: displayEquipment,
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
  const cleanedRepsShort =
    String(repsLabel || '10–12')
      .replace(/\b(?:repeticiones|reps?)\b/gi, '')
      .trim() || '10–12';

  const noteText =
    targetExerciseObj && extractNoteFn
      ? extractNoteFn(targetExerciseObj)
      : String(targetExerciseObj?.notas || targetExerciseObj?.notes || '').trim();

  const maintResult = targetExerciseObj
    ? matchMaintenanceMachine(targetExerciseObj, machinesList)
    : { matched: false, machine: null };
  const isExerciseInMaintenance = Boolean(
    targetExerciseObj &&
      (targetExerciseObj.enMantenimiento ||
        isMachineRowInMaintenance(targetExerciseObj.machine) ||
        maintResult.matched)
  );
  const maintenanceMachineTitle = sanitizeDisplayExerciseTitle(
    String(
      maintResult?.machine?.name ||
        maintResult?.machine?.nombre ||
        targetExerciseObj?.maintenanceMachineName ||
        ''
    ).trim()
  );

  const tempoSpec = buildTempoSpec(targetExerciseObj?.tempo, cleanTargetName);
  const youtubeSearchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(
    `como hacer ${cleanTargetName} ejercicio gym`
  )}`;

  const selectExerciseIndex = (nextIdx) => {
    const clamped = Math.max(0, Math.min(nextIdx, Math.max(0, safeExercises.length - 1)));
    setActiveIdx(clamped);
    setActivePartIdx(0);
    setMotionPaused(false);
    onIndexChange?.(clamped);
  };

  const resolvedTitleForHeader =
    hasParts && selectedEntry
      ? `${selectedEntry.letter} · ${cleanTargetName}`
      : cleanTargetName || sanitizeDisplayExerciseTitle(headerTitle) || 'Ejercicio';

  const modalNode = (
    <div
      className="fixed inset-0 z-[120] bg-black/85 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 animate-bh-pop"
      style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
      role="dialog"
      aria-modal="true"
      aria-label={resolvedTitleForHeader}
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 20, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 360, damping: 30 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md max-h-[90dvh] sm:max-h-[840px] flex flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-white/15 bg-[#0A0A0E] text-white shadow-2xl"
      >
        {/* Barra superior estilo Stories */}
        <div className="shrink-0 px-4 pt-3 pb-1 bg-[#0A0A0E]">
          <div className="flex items-center gap-1">
            {safeExercises.length > 0 ? (
              safeExercises.map((item, idx) => {
                const isDoneStory = idx <= clampedIdx;
                const isCurrentStory = idx === clampedIdx;
                return (
                  <button
                    key={`story-bar-${item?.uid || idx}`}
                    type="button"
                    aria-label={`Ir al ejercicio ${idx + 1}`}
                    onClick={() => selectExerciseIndex(idx)}
                    className={`h-1.5 flex-1 rounded-full transition-all cursor-pointer ${
                      isCurrentStory
                        ? 'bg-[var(--bh-accent-bright,#EF4444)] shadow-[0_0_8px_rgba(var(--bh-accent-rgb,220,38,38),0.8)]'
                        : isDoneStory
                        ? 'bg-white/75'
                        : 'bg-white/15 hover:bg-white/30'
                    }`}
                  />
                );
              })
            ) : (
              <div className="h-1.5 w-full rounded-full bg-white/15" />
            )}
          </div>
        </div>

        {/* Header limpio sin fila de píldoras #1..#8 */}
        <div className="shrink-0 px-5 pt-2 pb-3 border-b border-white/[0.08] bg-[#0A0A0E] space-y-2">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="inline-flex items-center rounded-xl border border-white/15 bg-white/[0.07] px-2.5 py-0.5 font-mono text-sm font-black text-white bh-tabular">
                  {clampedIdx + 1} / {Math.max(1, safeExercises.length)}
                </span>
                <span className="text-[11px] font-bold text-zinc-400 truncate">
                  {headerEyebrow}
                </span>
                {hasParts && (
                  <span className="rounded-full border border-[rgba(var(--bh-accent-rgb),0.45)] bg-[rgba(var(--bh-accent-rgb),0.18)] px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-white">
                    {groupInfo.kindLabel}
                  </span>
                )}
              </div>
              <div className="h-[46px] flex items-center">
                <h3 className="text-base sm:text-lg font-black text-white leading-snug line-clamp-2 break-words">
                  {resolvedTitleForHeader}
                </h3>
              </div>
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

          {/* Tabs A · B · C en acabado oscuro con acento de skin */}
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
                        ? 'border-[var(--bh-accent,#DC2626)] bg-white/10 text-white shadow-[0_0_14px_rgba(var(--bh-accent-rgb,220,38,38),0.28)]'
                        : 'border-white/12 bg-white/[0.03] text-zinc-300 hover:bg-white/[0.07] hover:text-white'
                    }`}
                  >
                    Parte {part.letter}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Cuerpo con scroll interno limpio sin recortes en borde inferior */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-3.5 pb-6 space-y-3">
          {targetExerciseObj ? (
            <>
              {isExerciseInMaintenance && (
                <div className="rounded-2xl border border-red-500/60 bg-red-950/75 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-red-100 shadow-[0_0_24px_rgba(220,38,38,0.28)]">
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertTriangle className="h-4 w-4 text-red-400 shrink-0" />
                    <span className="leading-snug">
                      Máquina fuera de servicio
                      {maintenanceMachineTitle ? ` (${maintenanceMachineTitle})` : ''}
                    </span>
                  </div>
                  {typeof onSwapExercise === 'function' && (
                    <button
                      type="button"
                      onClick={() => {
                        const swapIdx =
                          selectedEntry?.exerciseIdx !== undefined
                            ? selectedEntry.exerciseIdx
                            : clampedIdx;
                        onSwapExercise(targetExerciseObj, swapIdx);
                      }}
                      className="rounded-xl bg-[#DC2626] hover:bg-[#EF4444] px-3 py-1.5 text-[11px] font-black text-white bh-press cursor-pointer inline-flex items-center gap-1.5 shrink-0"
                    >
                      <ArrowLeftRight className="h-3.5 w-3.5" />
                      <span>Cambiar ejercicio ahora</span>
                    </button>
                  )}
                </div>
              )}

              {/* Escenario de altura estrictamente fija con switch Animación (default) | Músculos 3D */}
              <div className="relative h-[220px] sm:h-[245px] w-full rounded-2xl border border-white/10 bg-[#0b0b0e] overflow-hidden shrink-0">
                {/* Switch compacto esquina superior izquierda */}
                <div
                  role="tablist"
                  aria-label="Modo de visualización del ejercicio"
                  className="absolute top-2.5 left-2.5 z-30 inline-flex items-center rounded-full border border-white/15 bg-black/80 backdrop-blur-md p-0.5 text-[10px] font-extrabold shadow-lg"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={stageMode === 'motion'}
                    onClick={() => setStageMode('motion')}
                    className={`rounded-full px-2.5 py-1 transition cursor-pointer ${
                      stageMode === 'motion'
                        ? 'bg-[var(--bh-accent,#DC2626)] text-white shadow-sm'
                        : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    Animación
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={stageMode === 'muscles'}
                    onClick={() => setStageMode('muscles')}
                    className={`rounded-full px-2.5 py-1 transition cursor-pointer ${
                      stageMode === 'muscles'
                        ? 'bg-[var(--bh-accent,#DC2626)] text-white shadow-sm'
                        : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    Músculos 3D
                  </button>
                </div>

                {/* Botón Pausa/Reanudar arriba derecha en Animación SVG */}
                {stageMode === 'motion' && !hasCustomStageMedia && (
                  <button
                    type="button"
                    onClick={() => setMotionPaused((p) => !p)}
                    aria-label={motionPaused ? 'Reanudar animación' : 'Pausar animación'}
                    className="absolute top-2.5 right-2.5 z-30 h-8 w-8 rounded-full border border-white/15 bg-black/80 hover:bg-white/15 backdrop-blur-md text-white flex items-center justify-center bh-press cursor-pointer transition"
                  >
                    {motionPaused ? (
                      <Play className="h-3.5 w-3.5 fill-current" />
                    ) : (
                      <Pause className="h-3.5 w-3.5 fill-current" />
                    )}
                  </button>
                )}

                {stageMode === 'muscles' ? (
                  <AnatomicalStage3D
                    primarySet={anatomySpec.primary}
                    secondarySet={anatomySpec.secondary}
                    view={anatomyView}
                    onToggleView={() =>
                      setAnatomyView((prev) => (prev === 'frontal' ? 'posterior' : 'frontal'))
                    }
                    primaryMuscleLabel={canonicalMuscle}
                  />
                ) : isVideoStreamUrl ? (
                  <video
                    key={`viewer-video-${clampedIdx}-${activePartIdx}-${rawAnimOrVideo}`}
                    src={rawAnimOrVideo}
                    autoPlay
                    loop
                    muted
                    playsInline
                    className="h-full w-full object-contain bg-black"
                  />
                ) : isGifOrWebpUrl ? (
                  <img
                    key={`viewer-gif-${clampedIdx}-${activePartIdx}-${rawAnimOrVideo}`}
                    src={rawAnimOrVideo}
                    alt={cleanTargetName}
                    className="h-full w-full object-contain mx-auto"
                  />
                ) : (
                  <ExerciseMotionSVG
                    key={`viewer-motion-${clampedIdx}-${activePartIdx}-${cleanTargetName}-${displayEquipment}`}
                    exercise={stageExerciseProp}
                    paused={motionPaused}
                    onTogglePause={() => setMotionPaused((p) => !p)}
                    hideTopBadges
                    className="!h-full !w-full !rounded-none !border-0"
                  />
                )}
              </div>

              {/* Tarjetas grandes y legibles: Series | Reps | Equipo */}
              <div className="grid grid-cols-3 gap-2">
                <div className="bh-glass-panel rounded-2xl p-2.5 text-center border border-white/[0.08]">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    Series
                  </div>
                  <div className="mt-1 text-xl sm:text-2xl font-black text-white bh-tabular leading-none">
                    {setsCount}
                  </div>
                </div>
                <div className="bh-glass-panel rounded-2xl p-2.5 text-center border border-white/[0.08]">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    Reps
                  </div>
                  <div className="mt-1 text-lg sm:text-xl font-black text-white bh-tabular leading-tight truncate">
                    {cleanedRepsShort}
                  </div>
                </div>
                <div className="bh-glass-panel rounded-2xl p-2.5 text-center border border-white/[0.08] flex flex-col justify-center">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    Equipo
                  </div>
                  <div className="mt-1 text-xs sm:text-sm font-extrabold text-zinc-100 leading-tight line-clamp-2">
                    {displayEquipment}
                  </div>
                </div>
              </div>

              {/* Guía de Tempo animada compacta (GPU transform) */}
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-black uppercase tracking-wider text-zinc-300 shrink-0">
                    {tempoSpec.badge}
                  </span>
                  <span className="font-semibold text-zinc-200 truncate">
                    {tempoSpec.text}
                  </span>
                </div>
                <div className="relative h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                  <motion.div
                    aria-hidden="true"
                    animate={
                      tempoSpec.isIsometric
                        ? { opacity: [0.45, 0.95, 0.45] }
                        : { x: ['-10%', '220%'] }
                    }
                    transition={
                      tempoSpec.isIsometric
                        ? { duration: 2.2, repeat: Infinity, ease: 'easeInOut' }
                        : { duration: 3.2, repeat: Infinity, ease: 'easeInOut' }
                    }
                    style={{
                      width: tempoSpec.isIsometric ? '100%' : '32%',
                      background:
                        'linear-gradient(90deg, transparent, var(--bh-accent-bright, #EF4444), transparent)',
                    }}
                    className="h-full rounded-full will-change-transform"
                  />
                </div>
              </div>

              {/* Técnica colapsable + Nota + Link discreto a video */}
              <div className="space-y-2">
                {(guide || noteText) && (
                  <div className="rounded-2xl border border-white/10 bg-white/[0.03] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setTechniqueOpen((prev) => !prev)}
                      className="w-full px-4 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-white/[0.03]"
                    >
                      <span className="text-xs font-black uppercase tracking-wider text-zinc-200">
                        Puntos clave de técnica
                      </span>
                      <span className="text-xs font-bold text-zinc-400">
                        {techniqueOpen ? 'Ocultar' : 'Ver guía'}
                      </span>
                    </button>
                    {techniqueOpen && (
                      <div className="px-4 pb-3.5 pt-1 border-t border-white/[0.06] space-y-2 text-sm text-zinc-200">
                        {guide?.cues?.length > 0 && (
                          <ul className="space-y-1.5 list-disc pl-4 leading-relaxed text-xs sm:text-sm">
                            {guide.cues.slice(0, 3).map((cue, cIdx) => (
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

                <a
                  href={youtubeSearchUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full rounded-2xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.08] px-4 py-2.5 text-xs font-bold text-zinc-300 hover:text-white inline-flex items-center justify-center gap-1.5 transition"
                >
                  <ExternalLink className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                  <span>Ver técnica en video</span>
                </a>
              </div>
            </>
          ) : (
            <div className="h-full flex items-center justify-center text-xs text-zinc-400">
              No hay ejercicios configurados para este día.
            </div>
          )}
        </div>

        {/* Footer fijo clavado abajo sin encimarse con el cuerpo */}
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
                className="flex-1 rounded-2xl border border-white/15 bg-white/[0.05] hover:bg-white/[0.1] py-3 px-3 text-xs font-bold text-white disabled:opacity-35 disabled:cursor-not-allowed bh-press cursor-pointer inline-flex items-center justify-center gap-1"
              >
                <ChevronLeft className="h-4 w-4" />
                <span>Anterior</span>
              </button>
              <span className="font-mono text-xs font-black text-zinc-300 px-2 shrink-0 bh-tabular">
                {clampedIdx + 1} / {safeExercises.length}
              </span>
              <button
                type="button"
                disabled={clampedIdx >= safeExercises.length - 1}
                onClick={() => selectExerciseIndex(clampedIdx + 1)}
                className="flex-1 bh-cta-skin rounded-2xl py-3 px-3 text-xs font-black text-white disabled:opacity-35 disabled:cursor-not-allowed bh-press cursor-pointer inline-flex items-center justify-center gap-1"
              >
                <span>Siguiente</span>
                <ChevronRight className="h-4 w-4" />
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
      </motion.div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
}

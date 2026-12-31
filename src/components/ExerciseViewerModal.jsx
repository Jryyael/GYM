import React, { useEffect, useId, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Focus,
  Maximize2,
  Pause,
  Play,
  RotateCw,
  X,
} from 'lucide-react';
import ExerciseMotionSVG from './ExerciseMotionSVG';
import { isMachineRowInMaintenance, matchMaintenanceMachine } from '../utils/exerciseCatalog';

const OBSIDIAN_ANATOMY_FRONT_SRC = '/assets/anatomy/body-obsidian-front.png';
const OBSIDIAN_ANATOMY_BACK_SRC = '/assets/anatomy/body-obsidian-back.png';

const FRONTAL_MUSCLE_KEYS = new Set([
  'hombro_ant',
  'pecho',
  'biceps',
  'antebrazo',
  'abdomen',
  'cuadriceps',
  'aductores',
]);

const POSTERIOR_MUSCLE_KEYS = new Set([
  'hombro_post',
  'trapecio',
  'espalda',
  'lumbar',
  'triceps',
  'gluteos',
  'femoral',
  'pantorrilla',
]);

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
export function resolveAnatomicalActivation(exerciseName = '', canonicalMuscle = '') {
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

  if (/(cardio|acondicionamiento|caminadora|bicicleta|bici\s*estatica|eliptica|escaladora|trote|remo\s*cardio|burpee|jumping)/.test(hay)) {
    primary.add('cuadriceps');
    primary.add('femoral');
    primary.add('pantorrilla');
    secondary.add('gluteos');
    secondary.add('abdomen');
    autoView = 'frontal';
  } else if (/(pecho|pector|press plano|press banca|press inclinado|press declinado|aperturas|cruces|peck deck|pec fly)/.test(hay) && !isRearDelt) {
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
  } else if (/(aduct|aduccion)/.test(hay) && !/(abduct|abduccion)/.test(hay)) {
    primary.add('aductores');
    secondary.add('cuadriceps');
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

function resolveTempoCues(exercise, rawTempo = '') {
  const safeEx = exercise && typeof exercise === 'object' ? exercise : {};
  const pattern = defaultNormalizeText(
    safeEx.movement_pattern || safeEx.movementPattern || ''
  );
  const name = defaultNormalizeText(
    safeEx.name || safeEx.ejercicio || safeEx.exercise_name || ''
  );
  const customTempo = String(rawTempo || safeEx.tempo || '').trim();

  if (
    pattern === 'anti_extension' ||
    /\b(plancha|plank|hipopresiv|isometr|wall\s*sit|dead\s*hang|aguante)\b/.test(name)
  ) {
    return {
      hideTempoBar: true,
      isIsometric: true,
      badge: 'Isometría',
      text: 'Isometría · Mantén el abdomen firme y respira controlado',
    };
  }

  if (
    pattern === 'cardio' ||
    /\b(cardio|caminadora|bicicleta|bici\s*estatica|eliptica|escaladora|trote|remo\s*cardio|burpee)\b/.test(
      name
    )
  ) {
    return {
      hideTempoBar: true,
      isIsometric: true,
      badge: 'Ritmo continuo',
      text: 'Ritmo continuo · Mantén respiración constante',
    };
  }

  let cueText = 'Baja controlado 3s · Pausa 1s · Empuja 1s';
  let phases = ['Baja 3s', 'Pausa 1s', 'Empuja 1s'];
  if (
    pattern === 'abduccion' ||
    (/\b(abductor(?:es)?|abduccion)\b/.test(name) && !/\b(aductor|aduccion)\b/.test(name))
  ) {
    cueText = 'Cierra controlado 3s · Pausa 1s · Abre 1s';
    phases = ['Cierra 3s', 'Pausa 1s', 'Abre 1s'];
  } else if (
    pattern === 'aduccion_cadera' ||
    pattern === 'aduccion_pecho' ||
    /\b(aductor(?:es)?|aduccion|peck\s*deck|pec\s*deck|pec\s*fly|cristos|aperturas?|crossover|cruces?|mariposa)\b/.test(
      name
    )
  ) {
    cueText = 'Abre controlado 3s · Pausa 1s · Cierra 1s';
    phases = ['Abre 3s', 'Pausa 1s', 'Cierra 1s'];
  } else if (
    pattern === 'jale_vertical' ||
    pattern === 'jale_horizontal' ||
    pattern === 'deltoide_posterior' ||
    (/\b(jalon|pulldown|remo|face\s*pull|pajaro|dominada|pull\s*up|chin\s*up)\b/.test(name) &&
      !/tricep/.test(name))
  ) {
    cueText = 'Estira controlado 3s · Pausa 1s · Jala 1s';
    phases = ['Estira 3s', 'Pausa 1s', 'Jala 1s'];
  } else if (
    pattern === 'extension_rodilla' ||
    pattern === 'extension_codo' ||
    pattern === 'extension_codo_overhead' ||
    /\b(extension|pushdown|copa|frances|rompecraneos)\b/.test(name)
  ) {
    cueText = 'Regresa controlado 3s · Pausa 1s · Extiende 1s';
    phases = ['Regresa 3s', 'Pausa 1s', 'Extiende 1s'];
  } else if (
    pattern === 'flexion_codo' ||
    pattern === 'flexion_braquial' ||
    pattern === 'flexion_rodilla' ||
    /\b(curl|bicep|martillo|predicador|concentrado)\b/.test(name)
  ) {
    cueText = 'Baja controlado 3s · Pausa 1s · Contrae 1s';
    phases = ['Baja 3s', 'Pausa 1s', 'Contrae 1s'];
  } else if (
    [
      'empuje_horizontal',
      'empuje_inclinado',
      'empuje_vertical',
      'empuje_triceps',
      'patron_sentadilla',
      'unilateral_pierna',
      'empuje_cadera',
      'bisagra_cadera',
    ].includes(pattern)
  ) {
    cueText = 'Baja controlado 3s · Pausa 1s · Empuja 1s';
    phases = ['Baja 3s', 'Pausa 1s', 'Empuja 1s'];
  }

  return {
    hideTempoBar: false,
    isIsometric: false,
    badge: customTempo ? `Tempo ${customTempo}` : 'Tempo 3-1-1',
    text: cueText,
    phases,
  };
}

const REGION_DISPLAY_NAMES = {
  pecho: 'Pecho',
  hombro_ant: 'Hombro',
  hombro_post: 'Deltoide post.',
  trapecio: 'Trapecio',
  espalda: 'Espalda',
  biceps: 'Bíceps',
  triceps: 'Tríceps',
  antebrazo: 'Antebrazo',
  abdomen: 'Core',
  lumbar: 'Lumbar',
  gluteos: 'Glúteos',
  cuadriceps: 'Cuádriceps',
  femoral: 'Femoral',
  aductores: 'Aductores',
  pantorrilla: 'Pantorrilla',
};

function resolveCameraFocusTransform(primarySet, primaryMuscleLabel = '') {
  const keys = Array.from(primarySet || []);
  const normLbl = defaultNormalizeText(primaryMuscleLabel);
  if (keys.includes('pantorrilla') || /pantorrilla|gemelo|soleo/.test(normLbl)) {
    return 'scale(1.52) translate3d(0, -25%, 0)';
  }
  if (
    keys.some((k) => ['gluteos', 'femoral', 'cuadriceps', 'aductores'].includes(k)) ||
    /gluteo|femoral|cuadricep|aductor|pierna/.test(normLbl)
  ) {
    return 'scale(1.36) translate3d(0, -14%, 0)';
  }
  if (keys.some((k) => ['abdomen', 'lumbar'].includes(k)) || /abdom|core|lumbar/.test(normLbl)) {
    return 'scale(1.38) translate3d(0, 2%, 0)';
  }
  return 'scale(1.34) translate3d(0, 10%, 0)';
}

/**
 * Escenario anatómico 3D sobre renders obsidiana transparentes, auto-zoom inteligente, giro orbital y aviso de cara opuesta.
 */
export function AnatomicalStage3D({
  primarySet,
  secondarySet,
  view,
  onToggleView,
  primaryMuscleLabel,
  compact = false,
  onStageClick,
  concentricSync = true,
}) {
  const uid = useId().replace(/:/g, '');
  const isFrontal = view !== 'posterior';
  const [cameraZoomed, setCameraZoomed] = useState(true);

  const secondaryLabels = useMemo(() => {
    const out = [];
    (secondarySet || []).forEach((k) => {
      const lbl = REGION_DISPLAY_NAMES[k] || k;
      if (lbl && !out.includes(lbl)) out.push(lbl);
    });
    return out;
  }, [secondarySet]);

  const { hasOppositeOnlyActivation, oppositeViewLabel } = useMemo(() => {
    const primList = Array.from(primarySet || []);
    if (primList.length === 0) {
      return { hasOppositeOnlyActivation: false, oppositeViewLabel: '' };
    }
    const curSet = isFrontal ? FRONTAL_MUSCLE_KEYS : POSTERIOR_MUSCLE_KEYS;
    const oppSet = isFrontal ? POSTERIOR_MUSCLE_KEYS : FRONTAL_MUSCLE_KEYS;
    const anyOnCurrent = primList.some((k) => curSet.has(k));
    const anyOnOpposite = primList.some((k) => oppSet.has(k));
    return {
      hasOppositeOnlyActivation: !anyOnCurrent && anyOnOpposite,
      oppositeViewLabel: isFrontal ? 'Posterior' : 'Frontal',
    };
  }, [primarySet, isFrontal]);

  const cameraTransform = cameraZoomed
    ? resolveCameraFocusTransform(primarySet, primaryMuscleLabel)
    : 'scale(1) translate3d(0, 0, 0)';

  const getRegionProps = (regionKey) => {
    const isPrimary = primarySet?.has?.(regionKey);
    const isSecondary = !isPrimary && secondarySet?.has?.(regionKey);
    if (!isPrimary && !isSecondary) return null;

    return {
      fill: isPrimary ? 'var(--bh-accent-bright, #EF4444)' : '#F59E0B',
      fillOpacity: isPrimary ? 0.78 : 0.3,
      stroke: isPrimary ? 'var(--bh-accent-bright, #EF4444)' : '#FBBF24',
      strokeOpacity: isPrimary ? 0.85 : 0.36,
      strokeWidth: isPrimary ? 0.85 : 0.5,
      strokeLinejoin: 'round',
      style: {
        filter: isPrimary
          ? `url(#bh-muscle-bloom-${uid}) drop-shadow(0 0 8px rgba(var(--bh-accent-rgb, 239, 68, 68), 0.82))`
          : `url(#bh-muscle-bloom-${uid}) drop-shadow(0 0 4px rgba(245, 158, 11, 0.32))`,
      },
      className: `pointer-events-none ${isPrimary && concentricSync ? 'bh-muscle-active' : ''}`,
    };
  };

  return (
    <div
      onClick={onStageClick}
      role={onStageClick ? 'button' : undefined}
      tabIndex={onStageClick ? 0 : undefined}
      className={`relative h-full w-full flex items-center justify-center overflow-hidden bg-transparent ${
        onStageClick ? 'cursor-pointer' : ''
      }`}
    >
      {/* Reflector cenital + atmósfera sin caja rectangular */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2 h-40 w-48"
        style={{
          clipPath: 'polygon(30% 0%, 70% 0%, 100% 100%, 0% 100%)',
          background:
            'linear-gradient(180deg, rgba(255,255,255,0.08) 0%, rgba(var(--bh-accent-rgb, 220, 38, 38), 0.14) 48%, transparent 100%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-10 top-6 bottom-6 rounded-full blur-3xl opacity-25 bh-pulse-glow"
        style={{ backgroundColor: 'var(--bh-accent, #DC2626)' }}
      />

      {/* Aro holográfico sutil en el suelo (sin bordes rectangulares) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 h-7 w-40 rounded-[100%] border opacity-45"
        style={{
          borderColor: 'rgba(var(--bh-accent-rgb, 220, 38, 38), 0.5)',
          boxShadow: '0 0 18px rgba(var(--bh-accent-rgb, 220, 38, 38), 0.25)',
          transform: 'translateX(-50%) rotateX(68deg)',
        }}
      />

      <div style={{ perspective: '900px' }} className="relative h-full w-full flex items-center justify-center pt-3">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={`viewer-3d-${view}`}
            initial={{ opacity: 0, rotateY: isFrontal ? -38 : 38, scale: 0.96 }}
            animate={{ opacity: 1, rotateY: 0, scale: 1 }}
            exit={{ opacity: 0, rotateY: isFrontal ? 38 : -38, scale: 0.96 }}
            transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
            className="relative h-full aspect-[3/4] max-h-full mx-auto select-none overflow-hidden"
            style={{
              WebkitMaskImage:
                'radial-gradient(ellipse 74% 88% at 50% 49%, #000 60%, rgba(0,0,0,0.45) 84%, transparent 100%)',
              maskImage:
                'radial-gradient(ellipse 74% 88% at 50% 49%, #000 60%, rgba(0,0,0,0.45) 84%, transparent 100%)',
            }}
          >
            {/* Cámara 3D Dolly-Zoom enfocado al músculo */}
            <div
              className="relative h-full w-full will-change-transform"
              style={{
                transform: cameraTransform,
                transformOrigin: '50% 44%',
                transition: 'transform 0.65s cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            >
              <img
                src={isFrontal ? OBSIDIAN_ANATOMY_FRONT_SRC : OBSIDIAN_ANATOMY_BACK_SRC}
                alt={`Anatomía ${isFrontal ? 'frontal' : 'posterior'}`}
                decoding="async"
                className="h-full w-full object-contain pointer-events-none select-none"
              />

              <svg
                viewBox="0 0 300 400"
                preserveAspectRatio="xMidYMid meet"
                className="absolute inset-0 z-10 h-full w-full pointer-events-none"
                style={{ mixBlendMode: 'screen' }}
              >
                <defs>
                  <filter id={`bh-muscle-bloom-${uid}`} x="-25%" y="-25%" width="150%" height="150%">
                    <feGaussianBlur stdDeviation="2.4" result="soft" />
                    <feMerge>
                      <feMergeNode in="soft" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                </defs>
                {isFrontal ? (
                  <g key={`v-front-${uid}`}>
                    {(() => {
                      const s = getRegionProps('hombro_ant');
                      return s ? (
                        <>
                          <path d="M118 82 C105 82 97 90 96 107 C103 111 112 105 118 96 Z" {...s} />
                          <path d="M182 82 C195 82 203 90 204 107 C197 111 188 105 182 96 Z" {...s} />
                        </>
                      ) : null;
                    })()}
                    {(() => {
                      const s = getRegionProps('pecho');
                      return s ? (
                        <>
                          <path d="M119 85 C129 83 142 86 148 93 L148 117 C134 120 120 116 116 106 C115 99 116 90 119 85 Z" {...s} />
                          <path d="M181 85 C171 83 158 86 152 93 L152 117 C166 120 180 116 184 106 C185 99 184 90 181 85 Z" {...s} />
                        </>
                      ) : null;
                    })()}
                    {(() => {
                      const s = getRegionProps('biceps');
                      return s ? (
                        <>
                          <path d="M95 110 C90 120 88 133 90 146 C96 147 103 139 105 126 C106 118 101 112 95 110 Z" {...s} />
                          <path d="M205 110 C210 120 212 133 210 146 C204 147 197 139 195 126 C194 118 199 112 205 110 Z" {...s} />
                        </>
                      ) : null;
                    })()}
                    {(() => {
                      const s = getRegionProps('antebrazo');
                      return s ? (
                        <>
                          <path d="M87 148 C81 161 77 175 76 189 C81 190 86 180 91 166 C93 158 92 151 87 148 Z" {...s} />
                          <path d="M213 148 C219 161 223 175 224 189 C219 190 214 180 209 166 C207 158 208 151 213 148 Z" {...s} />
                        </>
                      ) : null;
                    })()}
                    {(() => {
                      const s = getRegionProps('abdomen');
                      return s ? (
                        <>
                          <path d="M135 121 L148 121 L148 136 L135 136 Z M152 121 L165 121 L165 136 L152 136 Z M135 138 L148 138 L148 154 L136 154 Z M152 138 L165 138 L164 154 L152 154 Z M137 156 L148 156 L148 178 L140 178 Z M152 156 L163 156 L160 178 L152 178 Z" {...s} />
                          <path d="M122 127 C126 130 130 138 131 151 L132 174 C126 170 122 161 120 149 C119 140 120 132 122 127 Z" {...s} />
                          <path d="M178 127 C174 130 170 138 169 151 L168 174 C174 170 178 161 180 149 C181 140 180 132 178 127 Z" {...s} />
                        </>
                      ) : null;
                    })()}
                    {(() => {
                      const s = getRegionProps('cuadriceps');
                      return s ? (
                        <>
                          <path d="M115 201 C126 198 139 203 145 217 L139 266 C128 268 118 262 114 248 C111 232 112 215 115 201 Z" {...s} />
                          <path d="M185 201 C174 198 161 203 155 217 L161 266 C172 268 182 262 186 248 C189 232 188 215 185 201 Z" {...s} />
                        </>
                      ) : null;
                    })()}
                    {(() => {
                      const s = getRegionProps('aductores');
                      return s ? (
                        <>
                          <path d="M138 206 C143 215 146 229 143 252 C136 250 132 234 132 214 Z" {...s} />
                          <path d="M162 206 C157 215 154 229 157 252 C164 250 168 234 168 214 Z" {...s} />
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
                          <path d="M116 83 C103 84 96 92 95 107 C102 111 112 106 117 97 Z" {...s} />
                          <path d="M184 83 C197 84 204 92 205 107 C198 111 188 106 183 97 Z" {...s} />
                        </>
                      ) : null;
                    })()}
                    {(() => {
                      const s = getRegionProps('trapecio');
                      return s ? (
                        <path d="M139 69 C145 66 155 66 161 69 L179 86 L150 129 L121 86 Z" {...s} />
                      ) : null;
                    })()}
                    {(() => {
                      const s = getRegionProps('espalda');
                      return s ? (
                        <>
                          <path d="M115 96 C126 93 139 99 146 110 L147 156 C134 150 122 138 115 121 C112 110 112 102 115 96 Z" {...s} />
                          <path d="M185 96 C174 93 161 99 154 110 L153 156 C166 150 178 138 185 121 C188 110 188 102 185 96 Z" {...s} />
                        </>
                      ) : null;
                    })()}
                    {(() => {
                      const s = getRegionProps('lumbar');
                      return s ? <path d="M142 146 L158 146 L156 174 L144 174 Z" {...s} /> : null;
                    })()}
                    {(() => {
                      const s = getRegionProps('triceps');
                      return s ? (
                        <>
                          <path d="M93 112 C88 122 86 134 89 145 C95 146 101 138 104 127 C105 119 100 114 93 112 Z" {...s} />
                          <path d="M207 112 C212 122 214 134 211 145 C205 146 199 138 196 127 C195 119 200 114 207 112 Z" {...s} />
                        </>
                      ) : null;
                    })()}
                    {(() => {
                      const s = getRegionProps('gluteos');
                      return s ? (
                        <>
                          <path d="M118 180 C128 175 142 178 147 190 C145 208 133 216 120 211 C114 203 115 190 118 180 Z" {...s} />
                          <path d="M182 180 C172 175 158 178 153 190 C155 208 167 216 180 211 C186 203 185 190 182 180 Z" {...s} />
                        </>
                      ) : null;
                    })()}
                    {(() => {
                      const s = getRegionProps('femoral');
                      return s ? (
                        <>
                          <path d="M117 219 C126 221 138 221 143 226 L137 265 C128 267 119 262 115 251 Z" {...s} />
                          <path d="M183 219 C174 221 162 221 157 226 L163 265 C172 267 181 262 185 251 Z" {...s} />
                        </>
                      ) : null;
                    })()}
                    {(() => {
                      const s = getRegionProps('pantorrilla');
                      return s ? (
                        <>
                          <path d="M113 279 C121 277 130 281 131 293 C130 310 125 327 117 327 C112 314 111 295 113 279 Z" {...s} />
                          <path d="M187 279 C179 277 170 281 169 293 C170 310 175 327 183 327 C188 314 189 295 187 279 Z" {...s} />
                        </>
                      ) : null;
                    })()}
                  </g>
                )}
              </svg>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Micro-botones de iconos limpios arriba derecha (cero texto invadiendo la cabeza) */}
      {!compact && (
        <div className="absolute top-2.5 right-2.5 z-30 flex items-center gap-1.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setCameraZoomed((prev) => !prev);
            }}
            title={cameraZoomed ? 'Cuerpo completo' : 'Enfoque muscular'}
            aria-label={cameraZoomed ? 'Ver cuerpo completo' : 'Enfocar músculo'}
            className={`h-8 w-8 rounded-full border backdrop-blur-md flex items-center justify-center bh-press cursor-pointer transition ${
              cameraZoomed
                ? 'border-[rgba(var(--bh-accent-rgb,220,38,38),0.5)] bg-black/80 text-[var(--bh-accent-bright,#EF4444)]'
                : 'border-white/15 bg-black/75 hover:bg-white/15 text-zinc-200'
            }`}
          >
            {cameraZoomed ? (
              <Maximize2 className="h-3.5 w-3.5" />
            ) : (
              <Focus className="h-3.5 w-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleView?.();
            }}
            title={`Girar 180° (Vista ${isFrontal ? 'Frontal' : 'Posterior'})`}
            aria-label={`Girar 180° a vista ${isFrontal ? 'Posterior' : 'Frontal'}`}
            className="h-8 w-8 rounded-full border border-white/15 bg-black/80 hover:bg-white/15 backdrop-blur-md text-white flex items-center justify-center bh-press cursor-pointer transition"
          >
            <RotateCw className="h-3.5 w-3.5 text-[var(--bh-accent-bright,#EF4444)]" />
          </button>
        </div>
      )}

      {/* Aviso interactivo cuando la activación principal está en la cara opuesta */}
      {!compact && hasOppositeOnlyActivation && typeof onToggleView === 'function' && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleView();
          }}
          className="absolute bottom-10 left-1/2 -translate-x-1/2 z-30 inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/85 hover:bg-black px-3 py-1 text-[10px] font-bold text-zinc-100 backdrop-blur-md shadow-xl cursor-pointer transition whitespace-nowrap"
        >
          <span>Activación principal en vista {oppositeViewLabel} · Girar ↻</span>
        </button>
      )}

      {/* Leyenda con nombres reales de músculos secundarios */}
      {!compact && (
        <div className="pointer-events-none absolute bottom-2 inset-x-3 z-20 flex items-center justify-between gap-2 text-[10px] font-semibold text-zinc-300">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-black/70 px-2.5 py-0.5 backdrop-blur-sm border border-white/10">
            <span
              className="h-1.5 w-1.5 rounded-full animate-pulse"
              style={{ backgroundColor: 'var(--bh-accent-bright, #EF4444)' }}
            />
            <span>{primaryMuscleLabel || 'Enfoque muscular'}</span>
          </span>
          {secondaryLabels.length > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-black/70 px-2.5 py-0.5 backdrop-blur-sm border border-white/10 truncate max-w-[56%]">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-400 shrink-0" />
              <span className="truncate">{secondaryLabels.slice(0, 2).join(' · ')}</span>
            </span>
          )}
        </div>
      )}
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
  readOnly = false,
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
  const [stageMode, setStageMode] = useState('muscles'); // 'muscles' (default sin media custom) | 'motion'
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
  const hasCustomStageMedia = Boolean(
    isVideoStreamUrl ||
      isGifOrWebpUrl ||
      (rawAnimOrVideo && /^(https?:\/\/|\/|data:(?:image|video))/i.test(rawAnimOrVideo))
  );

  useEffect(() => {
    if (!isOpen) return;
    setAnatomyView(anatomySpec.autoView || 'frontal');
    setStageMode(hasCustomStageMedia ? 'motion' : 'muscles');
  }, [isOpen, clampedIdx, activePartIdx, cleanTargetName, anatomySpec.autoView, hasCustomStageMedia]);

  if (!isOpen) return null;

  const isReadOnlyMode = Boolean(
    readOnly ||
      /solo\s*lectura/i.test(String(headerEyebrow || '')) ||
      typeof onSwapExercise !== 'function'
  );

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

  const stageExerciseProp = targetExerciseObj
    ? {
        ...targetExerciseObj,
        name: cleanTargetName,
        ejercicio: cleanTargetName,
        muscle_group: canonicalMuscle,
        movement_pattern:
          targetExerciseObj?.movement_pattern ||
          targetExerciseObj?.movementPattern ||
          matchedRemote?.movement_pattern ||
          '',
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

  const tempoSpec = resolveTempoCues(
    {
      ...targetExerciseObj,
      name: cleanTargetName,
      movement_pattern:
        targetExerciseObj?.movement_pattern ||
        targetExerciseObj?.movementPattern ||
        matchedRemote?.movement_pattern ||
        '',
    },
    targetExerciseObj?.tempo
  );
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
                  {isReadOnlyMode ? (
                    <span className="text-[11px] font-semibold text-red-200/90 leading-snug">
                      Podrás cambiar este ejercicio en 1 toque al iniciar tu sesión
                    </span>
                  ) : (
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

              {/* Escenario limpio sin caja rectangular con switch [Músculos 3D] (izq) | [Animación] (der) */}
              <div className="relative h-[228px] sm:h-[252px] w-full rounded-2xl overflow-hidden shrink-0">
                {/* Switch compacto esquina superior izquierda */}
                <div
                  role="tablist"
                  aria-label="Modo de visualización del ejercicio"
                  className="absolute top-2.5 left-2.5 z-30 inline-flex items-center rounded-full border border-white/15 bg-black/80 backdrop-blur-md p-0.5 text-[10px] font-extrabold shadow-lg"
                >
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
                ) : isGifOrWebpUrl || hasCustomStageMedia ? (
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

              {/* Guía de Tempo continua de 3 fases (sin saltos al borde) */}
              {tempoSpec.hideTempoBar ? (
                <div className="rounded-2xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                  <span className="font-black uppercase tracking-wider text-zinc-300 shrink-0">
                    {tempoSpec.badge}
                  </span>
                  <span className="font-semibold text-zinc-200 text-right leading-snug">
                    {tempoSpec.text}
                  </span>
                </div>
              ) : (
                <div className="rounded-2xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-black uppercase tracking-wider text-zinc-300 shrink-0">
                      {tempoSpec.badge}
                    </span>
                    <span className="font-semibold text-zinc-200 text-right leading-snug">
                      {tempoSpec.text}
                    </span>
                  </div>
                  <div className="relative h-2 w-full rounded-full bg-white/10 overflow-hidden">
                    <span
                      aria-hidden="true"
                      className="bh-tempo-cycle absolute inset-y-0 w-10 rounded-full"
                      style={{
                        background:
                          'linear-gradient(90deg, rgba(var(--bh-accent-rgb,220,38,38),0.25), var(--bh-accent-bright, #EF4444), rgba(var(--bh-accent-rgb,220,38,38),0.25))',
                        boxShadow: '0 0 12px rgba(var(--bh-accent-rgb,220,38,38),0.75)',
                      }}
                    />
                  </div>
                  {Array.isArray(tempoSpec.phases) && (
                    <div className="grid grid-cols-3 gap-1 text-[10px] font-bold text-zinc-400 text-center">
                      <span>1. {tempoSpec.phases[0]}</span>
                      <span className="text-amber-300/90">2. {tempoSpec.phases[1]}</span>
                      <span style={{ color: 'var(--bh-accent-bright, #EF4444)' }}>
                        3. {tempoSpec.phases[2]}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Técnica colapsable + Nota + Botón con contraste claro Ver técnica en video */}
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
                  className="w-full rounded-2xl border border-white/25 bg-white/[0.09] hover:bg-white/[0.16] px-4 py-3 text-xs font-black text-white shadow-md inline-flex items-center justify-center gap-2 transition"
                >
                  <ExternalLink className="h-3.5 w-3.5 text-[var(--bh-accent-bright,#EF4444)] shrink-0" />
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

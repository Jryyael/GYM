import React, { useEffect, useMemo, useState } from 'react';
import { resolveExerciseMotion } from '../utils/exerciseMotionCatalog';

const BONE = '#e4e4e7';
const JOINT = '#f4f4f5';
const PROP_FILL = '#71717a';
const BENCH_FILL = '#242429';
const BENCH_STROKE = '#3f3f46';

/**
 * Motor visual white-label de animaciones biomecánicas 2D en SVG (60 FPS GPU)
 * con cadena cinemática de huesos rígidos (Hombro->Codo->Muñeca y Cadera->Rodilla->Tobillo).
 */
export default function ExerciseMotionSVG({
  exercise,
  archetype: archetypeOverride,
  equipmentProp: equipmentOverride,
  mediaUrl: mediaUrlOverride,
  paused: pausedProp,
  onTogglePause,
  hideTopBadges = false,
  className = '',
}) {
  const [internalPaused, setInternalPaused] = useState(false);
  const [failedMediaUrl, setFailedMediaUrl] = useState('');

  const resolved = useMemo(() => resolveExerciseMotion(exercise), [exercise]);
  const archetype = archetypeOverride || resolved.archetype || 'bicep_curl';
  const equipmentProp = equipmentOverride || resolved.equipmentProp || 'machine';
  const activeZone = resolved.activeZone || 'Músculo';
  const tempoLabel = resolved.tempoLabel || 'Movimiento controlado';
  const executionCue = resolved.executionCue || tempoLabel;
  const rawMediaUrl = mediaUrlOverride !== undefined ? mediaUrlOverride : resolved.mediaUrl;
  const showMedia = Boolean(rawMediaUrl && rawMediaUrl !== failedMediaUrl);
  const isPaused = typeof pausedProp === 'boolean' ? pausedProp : internalPaused;

  useEffect(() => {
    setFailedMediaUrl('');
  }, [rawMediaUrl, exercise]);

  const handleToggle = () => {
    if (typeof onTogglePause === 'function') {
      onTogglePause();
    } else if (typeof pausedProp !== 'boolean') {
      setInternalPaused((prev) => !prev);
    }
  };

  if (showMedia) {
    return (
      <div
        className={`relative w-full h-[176px] rounded-2xl overflow-hidden bg-[#0b0b0e] border border-white/[0.08] flex items-center justify-center ${className}`}
      >
        <img
          src={rawMediaUrl}
          alt={exercise?.name || activeZone}
          loading="lazy"
          onError={() => setFailedMediaUrl(rawMediaUrl)}
          className="w-full h-full object-contain"
        />
        <span
          className="absolute bottom-2 left-2.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white border border-white/15 bg-black/65"
          style={{ borderColor: 'var(--bh-accent, #ef4444)' }}
        >
          {activeZone}
        </span>
      </div>
    );
  }

  const animStyle = {
    animationPlayState: isPaused ? 'paused' : 'running',
  };

  const rawNameStr = String(exercise?.name || exercise?.ejercicio || '').toLowerCase();
  const isInclinePress = /inclinad/.test(rawNameStr);
  const isBandMentioned = /\b(banda|bandas|elastica|ligas?)\b/i.test(rawNameStr);
  const isBodyweightMentioned = /\b(peso corporal|sin peso|sin equipo|con salto)\b/i.test(rawNameStr);

  const rawEqText = String(exercise?.equipment_type || '').trim();
  const hasRealEqText =
    Boolean(rawEqText) &&
    !/^(gimnasio|general|otro|maquina|maquinas guiadas)$/i.test(rawEqText);
  const eqBadgeLabel =
    equipmentProp === 'band' && isBodyweightMentioned
      ? 'Banda / Peso corporal'
      : equipmentProp === 'band'
      ? 'Banda elástica'
      : equipmentProp === 'bodyweight'
      ? isBandMentioned
        ? 'Banda / Peso corporal'
        : 'Peso corporal'
      : equipmentProp === 'barbell'
      ? 'Barra'
      : equipmentProp === 'dumbbell'
      ? 'Mancuernas'
      : equipmentProp === 'cable'
      ? 'Polea'
      : hasRealEqText
      ? rawEqText
      : 'Máquina';

  return (
    <div
      onClick={handleToggle}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleToggle();
        }
      }}
      aria-label={`Animación biomecánica de ${activeZone}. Toca para ${isPaused ? 'reanudar' : 'pausar'}.`}
      className={`relative w-full h-[176px] rounded-2xl overflow-hidden bg-[#0b0b0e] border border-white/[0.08] select-none cursor-pointer ${className}`}
    >
      {/* Luz ambiental sutil vinculada a la skin del gimnasio */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 h-36 w-52 rounded-full blur-3xl opacity-20"
        style={{ background: 'var(--bh-accent, #ef4444)' }}
      />

      <svg
        viewBox="0 0 220 170"
        preserveAspectRatio="xMidYMid meet"
        className="relative z-10 w-full h-full"
        aria-hidden="true"
      >
        <defs>
          <filter id="bhMotionGlow" x="-35%" y="-35%" width="170%" height="170%">
            <feGaussianBlur stdDeviation="2.8" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <filter id="bhFigureShadow" x="-15%" y="-15%" width="130%" height="130%">
            <feDropShadow dx="0" dy="2" stdDeviation="2.2" floodColor="#000000" floodOpacity="0.55" />
          </filter>
          <style>{`
            /* Press de banca / inclinado: muñeca fija en x=84, baja recto y=(56 -> 70 -> 84) con L1=20, L2=20 */
            @keyframes bhBenchBar {
              0%,100%{transform:translate(0,0)}
              25%,75%{transform:translate(0,14px)}
              50%{transform:translate(0,28px)}
            }
            @keyframes bhBenchUpper {
              0%,100%{transform:rotate(0deg)}
              25%,75%{transform:rotate(-49.5deg)}
              50%{transform:rotate(-72.55deg)}
            }
            @keyframes bhBenchForearm {
              0%,100%{transform:rotate(0deg)}
              25%,75%{transform:rotate(99deg)}
              50%{transform:rotate(145.1deg)}
            }

            /* Press Hammer sentado en máquina: cadena articulada desde hombro S=(92,60) L1=20, L2=22 */
            @keyframes bhHammerUpper {
              0%,100%{transform:rotate(0deg)}
              25%,75%{transform:rotate(-68deg)}
              50%{transform:rotate(-125.6deg)}
            }
            @keyframes bhHammerForearm {
              0%,100%{transform:rotate(0deg)}
              25%,75%{transform:rotate(64deg)}
              50%{transform:rotate(112.5deg)}
            }
            @keyframes bhHammerLever { 0%,100%{transform:rotate(-10deg)} 50%{transform:rotate(14deg)} }

            /* Aperturas / Peck Deck: húmero y antebrazo rígidos girando al frente sin deformar grosor */
            @keyframes bhFlyUpperL { 0%,100%{transform:rotate(0deg)} 50%{transform:rotate(-60deg)} }
            @keyframes bhFlyForeL { 0%,100%{transform:rotate(0deg)} 50%{transform:rotate(96deg)} }
            @keyframes bhFlyUpperR { 0%,100%{transform:rotate(0deg)} 50%{transform:rotate(60deg)} }
            @keyframes bhFlyForeR { 0%,100%{transform:rotate(0deg)} 50%{transform:rotate(-96deg)} }
            @keyframes bhFlyCablePadL { 0%,100%{transform:translateX(0)} 50%{transform:translateX(38px)} }
            @keyframes bhFlyCablePadR { 0%,100%{transform:translateX(0)} 50%{transform:translateX(-38px)} }

            /* Press Militar / Hombros: cadena articulada Hombro->Húmero(24)->Codo->Antebrazo(24)->Muñeca siguiendo barra vertical */
            @keyframes bhOhpBar {
              0%,100%{transform:translate(0,0)}
              25%,75%{transform:translate(0,-17px)}
              50%{transform:translate(0,-34px)}
            }
            @keyframes bhOhpUpperL {
              0%,100%{transform:rotate(0deg)}
              25%,75%{transform:rotate(46deg)}
              50%{transform:rotate(92.25deg)}
            }
            @keyframes bhOhpForeL {
              0%,100%{transform:rotate(0deg)}
              25%,75%{transform:rotate(-26.8deg)}
              50%{transform:rotate(-86.8deg)}
            }
            @keyframes bhOhpUpperR {
              0%,100%{transform:rotate(0deg)}
              25%,75%{transform:rotate(-46deg)}
              50%{transform:rotate(-92.25deg)}
            }
            @keyframes bhOhpForeR {
              0%,100%{transform:rotate(0deg)}
              25%,75%{transform:rotate(26.8deg)}
              50%{transform:rotate(86.8deg)}
            }

            @keyframes bhLatL { 0%,100%{transform:rotate(10deg)} 50%{transform:rotate(82deg)} }
            @keyframes bhLatR { 0%,100%{transform:rotate(-10deg)} 50%{transform:rotate(-82deg)} }

            /* Jalón vertical: húmero + antebrazo rígidos acoplados a la barra */
            @keyframes bhPulldownBar {
              0%,100%{transform:translate(0,0)}
              25%,75%{transform:translate(0,16px)}
              50%{transform:translate(0,32px)}
            }
            @keyframes bhPulldownCable {
              0%,100%{transform:scaleY(1)}
              25%,75%{transform:scaleY(1.94)}
              50%{transform:scaleY(2.88)}
            }
            @keyframes bhPulldownUpperL {
              0%,100%{transform:rotate(0deg)}
              25%,75%{transform:rotate(-29deg)}
              50%{transform:rotate(-66deg)}
            }
            @keyframes bhPulldownForeL {
              0%,100%{transform:rotate(0deg)}
              25%,75%{transform:rotate(24deg)}
              50%{transform:rotate(58deg)}
            }
            @keyframes bhPulldownUpperR {
              0%,100%{transform:rotate(0deg)}
              25%,75%{transform:rotate(29deg)}
              50%{transform:rotate(66deg)}
            }
            @keyframes bhPulldownForeR {
              0%,100%{transform:rotate(0deg)}
              25%,75%{transform:rotate(-24deg)}
              50%{transform:rotate(-58deg)}
            }

            /* Remo sentado: torso y cadena Hombro->Húmero->Antebrazo anidados al torso */
            @keyframes bhRowTorso { 0%,100%{transform:rotate(-5deg)} 50%{transform:rotate(6deg)} }
            @keyframes bhRowUpper { 0%,100%{transform:rotate(0deg)} 50%{transform:rotate(-108deg)} }
            @keyframes bhRowForearm { 0%,100%{transform:rotate(0deg)} 50%{transform:rotate(102deg)} }
            @keyframes bhRowCable { 0%,100%{transform:scaleX(1)} 50%{transform:scaleX(1.9)} }

            /* Curl de bíceps: codo anclado al húmero fijo */
            @keyframes bhCurl { 0%,100%{transform:rotate(74deg)} 50%{transform:rotate(-62deg)} }

            /* Tríceps en polea: 9 keyframes para que el cable siga exactamente la muñeca por todo el arco */
            @keyframes bhTri {
              0%,100%{transform:rotate(-4deg)}
              25%,75%{transform:rotate(41deg)}
              50%{transform:rotate(86deg)}
            }
            @keyframes bhTriCable {
              0%,100%{transform:rotate(0.1deg) scaleY(0.994)}
              12.5%,87.5%{transform:rotate(1.4deg) scaleY(1.206)}
              25%,75%{transform:rotate(5.5deg) scaleY(1.398)}
              37.5%,62.5%{transform:rotate(11.3deg) scaleY(1.552)}
              50%{transform:rotate(17.9deg) scaleY(1.66)}
            }

            @keyframes bhSquatShin { 0%,100%{transform:rotate(0deg)} 50%{transform:rotate(20deg)} }
            @keyframes bhSquatThigh { 0%,100%{transform:rotate(0deg)} 50%{transform:rotate(-76deg)} }
            @keyframes bhSquatTorso { 0%,100%{transform:rotate(0deg)} 50%{transform:rotate(76deg)} }
            @keyframes bhPressSled { 0%,100%{transform:translate(0,0)} 50%{transform:translate(-25.9px,23.3px)} }
            @keyframes bhPressThigh { 0%,100%{transform:rotate(0deg)} 50%{transform:rotate(-52deg)} }
            @keyframes bhPressShin { 0%,100%{transform:rotate(0deg)} 50%{transform:rotate(111deg)} }

            @keyframes bhKickbackLeg { 0%,100%{transform:rotate(4deg)} 50%{transform:rotate(-48deg)} }
            @keyframes bhKickbackKnee { 0%,100%{transform:rotate(0deg)} 50%{transform:rotate(-16deg)} }
            @keyframes bhKickbackCable { 0%,100%{transform:rotate(8deg) scaleX(1)} 50%{transform:rotate(-4deg) scaleX(1.62)} }

            @keyframes bhHingeTorso { 0%,100%{transform:rotate(0deg)} 50%{transform:rotate(56deg)} }
            @keyframes bhHingeArm { 0%,100%{transform:rotate(0deg)} 50%{transform:rotate(-54deg)} }

            @keyframes bhThrustTorso { 0%,100%{transform:rotate(22deg)} 50%{transform:rotate(0deg)} }
            @keyframes bhThrustThigh { 0%,100%{transform:rotate(-31deg)} 50%{transform:rotate(0deg)} }

            @keyframes bhLegExt { 0%,100%{transform:rotate(6deg)} 42%,58%{transform:rotate(-84deg)} }
            @keyframes bhLegCurl { 0%,100%{transform:rotate(6deg)} 42%,58%{transform:rotate(-100deg)} }
            @keyframes bhSeatedLegCurl { 0%,100%{transform:rotate(6deg)} 42%,58%{transform:rotate(88deg)} }
            @keyframes bhStandingLegCurl { 0%,100%{transform:rotate(4deg)} 42%,58%{transform:rotate(78deg)} }

            /* Abductor / Aductor sentado en vista frontal simétrica (x=110) con pausa en contracción máxima */
            @keyframes bhAbductHipL { 0%,100%{transform:rotate(1.5deg)} 42%,58%{transform:rotate(36deg)} }
            @keyframes bhAbductShinL { 0%,100%{transform:rotate(-1.5deg)} 42%,58%{transform:rotate(-28deg)} }
            @keyframes bhAbductHipR { 0%,100%{transform:rotate(-1.5deg)} 42%,58%{transform:rotate(-36deg)} }
            @keyframes bhAbductShinR { 0%,100%{transform:rotate(1.5deg)} 42%,58%{transform:rotate(28deg)} }
            @keyframes bhAdductHipL { 0%,100%{transform:rotate(36deg)} 42%,58%{transform:rotate(1deg)} }
            @keyframes bhAdductShinL { 0%,100%{transform:rotate(-28deg)} 42%,58%{transform:rotate(-1deg)} }
            @keyframes bhAdductHipR { 0%,100%{transform:rotate(-36deg)} 42%,58%{transform:rotate(-1deg)} }
            @keyframes bhAdductShinR { 0%,100%{transform:rotate(28deg)} 42%,58%{transform:rotate(1deg)} }
            @keyframes bhArrowOutL { 0%,100%{transform:translateX(2px);opacity:0.35} 42%,58%{transform:translateX(-12px);opacity:1} }
            @keyframes bhArrowOutR { 0%,100%{transform:translateX(-2px);opacity:0.35} 42%,58%{transform:translateX(12px);opacity:1} }
            @keyframes bhArrowInL { 0%,100%{transform:translateX(-12px);opacity:0.35} 42%,58%{transform:translateX(2px);opacity:1} }
            @keyframes bhArrowInR { 0%,100%{transform:translateX(12px);opacity:0.35} 42%,58%{transform:translateX(-2px);opacity:1} }
            @keyframes bhStandingAbduct { 0%,100%{transform:rotate(0deg)} 42%,58%{transform:rotate(32deg)} }

            @keyframes bhCalfRise { 0%,100%{transform:translate(0,0)} 42%,58%{transform:translate(0,-12px)} }
            @keyframes bhSeatedCalfThigh { 0%,100%{transform:rotate(0deg)} 42%,58%{transform:rotate(-11deg)} }
            @keyframes bhSeatedCalfShin { 0%,100%{transform:rotate(0deg)} 42%,58%{transform:rotate(11deg)} }
            @keyframes bhSeatedCalfFoot { 0%,100%{transform:rotate(0deg)} 42%,58%{transform:rotate(38deg)} }
            @keyframes bhSeatedCalfLever { 0%,100%{transform:rotate(0deg)} 42%,58%{transform:rotate(-8.5deg)} }
            @keyframes bhShrug { 0%,100%{transform:translateY(0px)} 42%,58%{transform:translateY(-9.5px)} }
            @keyframes bhCardioLegL { 0%,100%{transform:rotate(-24deg)} 50%{transform:rotate(24deg)} }
            @keyframes bhCardioLegR { 0%,100%{transform:rotate(24deg)} 50%{transform:rotate(-24deg)} }
            @keyframes bhCardioArmL { 0%,100%{transform:rotate(20deg)} 50%{transform:rotate(-22deg)} }
            @keyframes bhCardioArmR { 0%,100%{transform:rotate(-22deg)} 50%{transform:rotate(20deg)} }
            @keyframes bhCrunch { 0%,100%{transform:rotate(0deg)} 42%,58%{transform:rotate(-34deg)} }
            @keyframes bhContractGlow { 0%,14%,86%,100%{opacity:0.24} 42%,58%{opacity:1} }
            .bh-m { animation-duration: 3.1s; animation-timing-function: cubic-bezier(0.37, 0, 0.2, 1); animation-iteration-count: infinite; }
          `}</style>
        </defs>

        {/* Piso sutil de referencia */}
        <line x1="20" y1="150" x2="200" y2="150" stroke="#27272a" strokeWidth="2" strokeLinecap="round" />

        <g filter="url(#bhFigureShadow)">
          {renderArchetypeRig(archetype, equipmentProp, animStyle, isInclinePress, rawNameStr)}
        </g>
      </svg>

      {/* Badges discretos: Zona muscular + equipo + ritmo */}
      {!hideTopBadges && (
        <div className="pointer-events-none absolute top-2 left-2.5 right-2.5 z-20 flex items-center justify-between gap-2">
          <span
            className="rounded-full border bg-black/55 backdrop-blur-sm px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white"
            style={{ borderColor: 'color-mix(in srgb, var(--bh-accent, #ef4444) 55%, transparent)' }}
          >
            {activeZone}
          </span>
          <span className="rounded-full border border-white/10 bg-black/55 backdrop-blur-sm px-2 py-0.5 text-[9px] font-semibold text-zinc-300">
            {eqBadgeLabel}
          </span>
        </div>
      )}

      <div className="pointer-events-none absolute bottom-2 left-2.5 right-2.5 z-20 flex items-center justify-between gap-2">
        <span className="rounded-full border border-white/10 bg-black/65 backdrop-blur-sm px-2.5 py-0.5 text-[10px] font-semibold text-zinc-200">
          {executionCue}
        </span>
        {isPaused && (
          <span className="rounded-full border border-amber-400/40 bg-amber-500/20 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-amber-200">
            Pausado
          </span>
        )}
      </div>
    </div>
  );
}

function ActiveTarget({ children }) {
  return (
    <g
      fill="#EF4444"
      stroke="#FCA5A5"
      strokeWidth="0.6"
      filter="url(#bhMotionGlow)"
    >
      {children}
    </g>
  );
}

function JointDot({ cx, cy, r = 2.4 }) {
  return <circle cx={cx} cy={cy} r={r} fill={JOINT} fillOpacity="0.88" stroke="#18181b" strokeWidth="1" />;
}

function renderPropBar(x1, y1, x2, y2, equipmentProp) {
  if (equipmentProp === 'bodyweight' || equipmentProp === 'band') return null;
  if (equipmentProp === 'dumbbell') {
    return (
      <g>
        <rect x={x1 - 5} y={y1 - 5} width="10" height="10" rx="2.5" fill={PROP_FILL} stroke={JOINT} strokeWidth="0.9" />
        <rect x={x2 - 5} y={y2 - 5} width="10" height="10" rx="2.5" fill={PROP_FILL} stroke={JOINT} strokeWidth="0.9" />
      </g>
    );
  }
  return (
    <g>
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={equipmentProp === 'cable' ? '#a1a1aa' : PROP_FILL} strokeWidth="3.2" strokeLinecap="round" />
      <rect x={x1 - 3} y={y1 - 6} width="5" height="12" rx="1.5" fill="#52525b" />
      <rect x={x2 - 2} y={y2 - 6} width="5" height="12" rx="1.5" fill="#52525b" />
    </g>
  );
}

function renderArchetypeRig(archetype, equipmentProp, animStyle, isInclinePress = false, rawNameStr = '') {
  switch (archetype) {
    case 'bench_press':
      if (equipmentProp === 'machine') {
        return (
          <g>
            {/* Torre trasera máquina Hammer / Press de pecho sentado */}
            <line x1="68" y1="30" x2="68" y2="148" stroke={BENCH_STROKE} strokeWidth="4" strokeLinecap="round" />
            <rect x="74" y="48" width="9" height="44" rx="2.5" fill={BENCH_FILL} stroke={BENCH_STROKE} />
            <rect x="76" y="96" width="38" height="8" rx="2.5" fill={BENCH_FILL} stroke={BENCH_STROKE} />
            <line x1="94" y1="104" x2="94" y2="148" stroke={BENCH_STROKE} strokeWidth="4" />
            <line x1="50" y1="148" x2="152" y2="148" stroke={BENCH_STROKE} strokeWidth="3.5" strokeLinecap="round" />
            {/* Atleta sentado vertical empujando al frente */}
            <circle cx="92" cy="40" r="8" fill={BONE} />
            <line x1="90" y1="50" x2="92" y2="94" stroke={BONE} strokeWidth="10" strokeLinecap="round" />
            <line x1="94" y1="94" x2="122" y2="96" stroke={BONE} strokeWidth="7.5" strokeLinecap="round" />
            <line x1="122" y1="96" x2="125" y2="148" stroke={BONE} strokeWidth="6.5" strokeLinecap="round" />
            <line x1="121" y1="148" x2="138" y2="148" stroke={BONE} strokeWidth="5" strokeLinecap="round" />
            {/* Pectoral activo con glow */}
            <ActiveTarget>
              <g className="bh-m" style={{ ...animStyle, animationName: 'bhContractGlow' }}>
                <ellipse cx="98" cy="64" rx="9" ry="7.5" />
              </g>
            </ActiveTarget>
            {/* Palanca mecánica Hammer pivote (68,34) */}
            <g className="bh-m" style={{ ...animStyle, animationName: 'bhHammerLever', transformOrigin: '68px 34px' }}>
              <line x1="68" y1="34" x2="112" y2="68" stroke="#52525b" strokeWidth="4.2" strokeLinecap="round" />
              <circle cx="78" cy="42" r="7" fill="#27272a" stroke={PROP_FILL} strokeWidth="2.2" />
            </g>
            {/* Cadena rígida: Hombro (92,60) -> Húmero (L1=20) -> Codo (76,72) -> Antebrazo (L2=22) -> Agarre (98,72) */}
            <g className="bh-m" style={{ ...animStyle, animationName: 'bhHammerUpper', transformOrigin: '92px 60px' }}>
              <line x1="92" y1="60" x2="76" y2="72" stroke={BONE} strokeWidth="5.8" strokeLinecap="round" />
              <g className="bh-m" style={{ ...animStyle, animationName: 'bhHammerForearm', transformOrigin: '76px 72px' }}>
                <line x1="76" y1="72" x2="98" y2="72" stroke={BONE} strokeWidth="5.2" strokeLinecap="round" />
                <circle cx="98" cy="72" r="4" fill={PROP_FILL} stroke={JOINT} strokeWidth="0.9" />
              </g>
              <JointDot cx={76} cy={72} r={2.7} />
            </g>
            <JointDot cx={92} cy={60} />
          </g>
        );
      }

      if (isInclinePress) {
        return (
          <g>
            {/* Banco inclinado con respaldo 30° y rack */}
            <line x1="56" y1="48" x2="56" y2="148" stroke={BENCH_STROKE} strokeWidth="3.5" strokeLinecap="round" />
            <rect x="46" y="88" width="60" height="8" rx="3" transform="rotate(-24 76 92)" fill={BENCH_FILL} stroke={BENCH_STROKE} />
            <rect x="102" y="112" width="38" height="8" rx="3" fill={BENCH_FILL} stroke={BENCH_STROKE} />
            <line x1="68" y1="104" x2="68" y2="148" stroke={BENCH_STROKE} strokeWidth="4" />
            <line x1="128" y1="120" x2="128" y2="148" stroke={BENCH_STROKE} strokeWidth="4" />
            {/* Atleta inclinado hacia arriba */}
            <circle cx="58" cy="68" r="8" fill={BONE} />
            <line x1="68" y1="78" x2="114" y2="104" stroke={BONE} strokeWidth="10" strokeLinecap="round" />
            <line x1="114" y1="104" x2="148" y2="110" stroke={BONE} strokeWidth="7.5" strokeLinecap="round" />
            <line x1="148" y1="110" x2="152" y2="148" stroke={BONE} strokeWidth="6.5" strokeLinecap="round" />
            <line x1="148" y1="148" x2="164" y2="148" stroke={BONE} strokeWidth="5" strokeLinecap="round" />
            {/* Pectoral superior activo */}
            <ActiveTarget>
              <g className="bh-m" style={{ ...animStyle, animationName: 'bhContractGlow' }}>
                <ellipse cx="80" cy="80" rx="11" ry="5.5" transform="rotate(-24 80 80)" />
              </g>
            </ActiveTarget>
            {/* Húmero y antebrazo acoplados exactamente desde hombro (78,84) */}
            <g transform="translate(-6, -12)">
              <g className="bh-m" style={{ ...animStyle, animationName: 'bhBenchUpper', transformOrigin: '84px 96px' }}>
                <line x1="84" y1="96" x2="84" y2="76" stroke={BONE} strokeWidth="5.8" strokeLinecap="round" />
                <g className="bh-m" style={{ ...animStyle, animationName: 'bhBenchForearm', transformOrigin: '84px 76px' }}>
                  <line x1="84" y1="76" x2="84" y2="56" stroke={BONE} strokeWidth="5" strokeLinecap="round" />
                </g>
                <JointDot cx={84} cy={76} r={2.8} />
              </g>
              <g className="bh-m" style={{ ...animStyle, animationName: 'bhBenchBar' }}>
                <line x1="66" y1="56" x2="104" y2="56" stroke={PROP_FILL} strokeWidth="3.2" strokeLinecap="round" />
                {equipmentProp === 'dumbbell' ? (
                  <rect x="78" y="49" width="12" height="14" rx="3" fill="#27272a" stroke={PROP_FILL} strokeWidth="2.2" />
                ) : (
                  <>
                    <circle cx="84" cy="56" r="10.5" fill="#27272a" stroke={PROP_FILL} strokeWidth="2.5" />
                    <circle cx="84" cy="56" r="3.2" fill="#fafafa" />
                  </>
                )}
              </g>
              <JointDot cx={84} cy={96} />
            </g>
          </g>
        );
      }

      return (
        <g>
          {/* Rack lateral + Banco horizontal firme */}
          <line x1="52" y1="62" x2="52" y2="148" stroke={BENCH_STROKE} strokeWidth="3.5" strokeLinecap="round" />
          <rect x="42" y="108" width="106" height="8" rx="3" fill={BENCH_FILL} stroke={BENCH_STROKE} />
          <line x1="62" y1="116" x2="62" y2="148" stroke={BENCH_STROKE} strokeWidth="4" />
          <line x1="134" y1="116" x2="134" y2="148" stroke={BENCH_STROKE} strokeWidth="4" />
          {/* Atleta acostado boca arriba con pies plantados */}
          <circle cx="58" cy="95" r="8" fill={BONE} />
          <line x1="70" y1="99" x2="126" y2="99" stroke={BONE} strokeWidth="10" strokeLinecap="round" />
          <line x1="126" y1="100" x2="152" y2="110" stroke={BONE} strokeWidth="7.5" strokeLinecap="round" />
          <line x1="152" y1="110" x2="155" y2="148" stroke={BONE} strokeWidth="6.5" strokeLinecap="round" />
          <line x1="151" y1="148" x2="167" y2="148" stroke={BONE} strokeWidth="5" strokeLinecap="round" />
          {/* Pectoral activo con glow */}
          <ActiveTarget>
            <g className="bh-m" style={{ ...animStyle, animationName: 'bhContractGlow' }}>
              <ellipse cx="86" cy="95" rx="13" ry="5.5" />
            </g>
          </ActiveTarget>
          {/* Húmero (L1=20) y antebrazo (L2=20) acoplados verticalmente a x=84 */}
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhBenchUpper', transformOrigin: '84px 96px' }}>
            <line x1="84" y1="96" x2="84" y2="76" stroke={BONE} strokeWidth="5.8" strokeLinecap="round" />
            <g className="bh-m" style={{ ...animStyle, animationName: 'bhBenchForearm', transformOrigin: '84px 76px' }}>
              <line x1="84" y1="76" x2="84" y2="56" stroke={BONE} strokeWidth="5" strokeLinecap="round" />
            </g>
            <JointDot cx={84} cy={76} r={2.8} />
          </g>
          {/* Barra / mancuernas subiendo y bajando recto sobre el pecho */}
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhBenchBar' }}>
            <line x1="66" y1="56" x2="104" y2="56" stroke={PROP_FILL} strokeWidth="3.2" strokeLinecap="round" />
            {equipmentProp === 'dumbbell' ? (
              <rect x="78" y="49" width="12" height="14" rx="3" fill="#27272a" stroke={PROP_FILL} strokeWidth="2.2" />
            ) : (
              <>
                <circle cx="84" cy="56" r="10.5" fill="#27272a" stroke={PROP_FILL} strokeWidth="2.5" />
                <circle cx="84" cy="56" r="3.2" fill="#fafafa" />
              </>
            )}
          </g>
          <JointDot cx={84} cy={96} />
        </g>
      );

    case 'chest_fly':
      return (
        <g>
          {/* Estructura máquina Pec Fly / Poleas + asiento + respaldo */}
          {equipmentProp !== 'dumbbell' && (
            <line x1="50" y1="28" x2="170" y2="28" stroke={BENCH_STROKE} strokeWidth="4" strokeLinecap="round" />
          )}
          {equipmentProp === 'cable' && (
            <g>
              <line x1="50" y1="28" x2="50" y2="148" stroke={BENCH_STROKE} strokeWidth="3.5" strokeLinecap="round" />
              <line x1="170" y1="28" x2="170" y2="148" stroke={BENCH_STROKE} strokeWidth="3.5" strokeLinecap="round" />
            </g>
          )}
          <rect x="96" y="42" width="28" height="68" rx="6" fill={BENCH_FILL} stroke={BENCH_STROKE} />
          <rect x="88" y="110" width="44" height="9" rx="3" fill={BENCH_FILL} stroke={BENCH_STROKE} />
          <line x1="110" y1="119" x2="110" y2="148" stroke={BENCH_STROKE} strokeWidth="4" />
          {/* Atleta sentado */}
          <circle cx="110" cy="40" r="8" fill={BONE} />
          <rect x="98" y="52" width="24" height="48" rx="8" fill={BONE} />
          <line x1="102" y1="100" x2="96" y2="148" stroke={BONE} strokeWidth="6.5" strokeLinecap="round" />
          <line x1="118" y1="100" x2="124" y2="148" stroke={BONE} strokeWidth="6.5" strokeLinecap="round" />
          {/* Pectorales con glow en contracción */}
          <ActiveTarget>
            <g className="bh-m" style={{ ...animStyle, animationName: 'bhContractGlow' }}>
              <path d="M98 56 Q105 54 109 59 L109 70 Q101 71 98 66 Z" />
              <path d="M122 56 Q115 54 111 59 L111 70 Q119 71 122 66 Z" />
            </g>
          </ActiveTarget>
          {/* Húmero y antebrazo izquierdos rígidos pivotando sin encogimiento scaleX */}
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhFlyUpperL', transformOrigin: '96px 62px' }}>
            <line x1="96" y1="62" x2="64" y2="62" stroke={BONE} strokeWidth="5.5" strokeLinecap="round" />
            <g className="bh-m" style={{ ...animStyle, animationName: 'bhFlyForeL', transformOrigin: '64px 62px' }}>
              <line x1="64" y1="62" x2="62" y2="38" stroke={BONE} strokeWidth="5" strokeLinecap="round" />
              <rect x="59" y="34" width="6" height="16" rx="2" fill={PROP_FILL} stroke={JOINT} strokeWidth="0.9" />
            </g>
            <JointDot cx={64} cy={62} r={2.5} />
          </g>
          {/* Húmero y antebrazo derechos rígidos */}
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhFlyUpperR', transformOrigin: '124px 62px' }}>
            <line x1="124" y1="62" x2="156" y2="62" stroke={BONE} strokeWidth="5.5" strokeLinecap="round" />
            <g className="bh-m" style={{ ...animStyle, animationName: 'bhFlyForeR', transformOrigin: '156px 62px' }}>
              <line x1="156" y1="62" x2="158" y2="38" stroke={BONE} strokeWidth="5" strokeLinecap="round" />
              <rect x="155" y="34" width="6" height="16" rx="2" fill={PROP_FILL} stroke={JOINT} strokeWidth="0.9" />
            </g>
            <JointDot cx={156} cy={62} r={2.5} />
          </g>
          <JointDot cx={96} cy={62} />
          <JointDot cx={124} cy={62} />
        </g>
      );

    case 'overhead_press':
      return (
        <g>
          {/* Respaldo de soporte discreto si es con mancuernas/máquina */}
          {equipmentProp !== 'barbell' && (
            <rect x="103" y="58" width="14" height="52" rx="4" fill={BENCH_FILL} stroke={BENCH_STROKE} />
          )}
          <circle cx="110" cy="54" r="8.5" fill={BONE} />
          <rect x="98" y="66" width="24" height="44" rx="8" fill={BONE} />
          <line x1="103" y1="110" x2="98" y2="148" stroke={BONE} strokeWidth="7" strokeLinecap="round" />
          <line x1="117" y1="110" x2="122" y2="148" stroke={BONE} strokeWidth="7" strokeLinecap="round" />
          <ActiveTarget>
            <g className="bh-m" style={{ ...animStyle, animationName: 'bhContractGlow' }}>
              <ellipse cx="95" cy="70" rx="6" ry="5.5" />
              <ellipse cx="125" cy="70" rx="6" ry="5.5" />
            </g>
          </ActiveTarget>

          {/* Cadena rígida izquierda: Hombro (95,70) -> Húmero (L1=24) -> Codo (75.3,83.8) -> Antebrazo (L2=24) -> Muñeca (76,59.8) */}
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhOhpUpperL', transformOrigin: '95px 70px' }}>
            <line x1="95" y1="70" x2="75.3" y2="83.8" stroke={BONE} strokeWidth="5.8" strokeLinecap="round" />
            <g className="bh-m" style={{ ...animStyle, animationName: 'bhOhpForeL', transformOrigin: '75.3px 83.8px' }}>
              <line x1="75.3" y1="83.8" x2="76" y2="59.8" stroke={BONE} strokeWidth="5" strokeLinecap="round" />
              <JointDot cx={76} cy={59.8} r={2.3} />
            </g>
            <JointDot cx={75.3} cy={83.8} r={2.7} />
          </g>

          {/* Cadena rígida derecha: Hombro (125,70) -> Húmero (L1=24) -> Codo (144.7,83.8) -> Antebrazo (L2=24) -> Muñeca (144,59.8) */}
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhOhpUpperR', transformOrigin: '125px 70px' }}>
            <line x1="125" y1="70" x2="144.7" y2="83.8" stroke={BONE} strokeWidth="5.8" strokeLinecap="round" />
            <g className="bh-m" style={{ ...animStyle, animationName: 'bhOhpForeR', transformOrigin: '144.7px 83.8px' }}>
              <line x1="144.7" y1="83.8" x2="144" y2="59.8" stroke={BONE} strokeWidth="5" strokeLinecap="round" />
              <JointDot cx={144} cy={59.8} r={2.3} />
            </g>
            <JointDot cx={144.7} cy={83.8} r={2.7} />
          </g>

          {/* Barra o mancuernas acompañando el plano horizontal exacto de las muñecas (y: 60 -> 43 -> 26) */}
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhOhpBar' }}>
            {renderPropBar(70, 59.5, 150, 59.5, equipmentProp)}
          </g>
          <JointDot cx={95} cy={70} />
          <JointDot cx={125} cy={70} />
        </g>
      );

    case 'lateral_raise':
      return (
        <g>
          <circle cx="110" cy="38" r="8.5" fill={BONE} />
          <rect x="98" y="50" width="24" height="48" rx="8" fill={BONE} />
          <line x1="103" y1="98" x2="99" y2="148" stroke={BONE} strokeWidth="7" strokeLinecap="round" />
          <line x1="117" y1="98" x2="121" y2="148" stroke={BONE} strokeWidth="7" strokeLinecap="round" />
          <ActiveTarget>
            <g className="bh-m" style={{ ...animStyle, animationName: 'bhContractGlow' }}>
              <ellipse cx="94" cy="54" rx="6.5" ry="5" />
              <ellipse cx="126" cy="54" rx="6.5" ry="5" />
            </g>
          </ActiveTarget>
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhLatL', transformOrigin: '94px 54px' }}>
            <line x1="94" y1="54" x2="94" y2="75" stroke={BONE} strokeWidth="5.8" strokeLinecap="round" />
            <line x1="94" y1="75" x2="94" y2="96" stroke={BONE} strokeWidth="5" strokeLinecap="round" />
            <JointDot cx={94} cy={75} r={2.4} />
            <rect x="89" y="94" width="10" height="7" rx="2" fill={PROP_FILL} />
          </g>
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhLatR', transformOrigin: '126px 54px' }}>
            <line x1="126" y1="54" x2="126" y2="75" stroke={BONE} strokeWidth="5.8" strokeLinecap="round" />
            <line x1="126" y1="75" x2="126" y2="96" stroke={BONE} strokeWidth="5" strokeLinecap="round" />
            <JointDot cx={126} cy={75} r={2.4} />
            <rect x="121" y="94" width="10" height="7" rx="2" fill={PROP_FILL} />
          </g>
          <JointDot cx={94} cy={54} />
          <JointDot cx={126} cy={54} />
        </g>
      );

    case 'lat_pulldown':
      return (
        <g>
          {/* Torre alta de polea + asiento + rodillera */}
          <line x1="42" y1="14" x2="112" y2="14" stroke={BENCH_STROKE} strokeWidth="4" strokeLinecap="round" />
          <rect x="34" y="14" width="12" height="134" rx="2.5" fill={BENCH_FILL} stroke={BENCH_STROKE} />
          <circle cx="110" cy="18" r="4" fill={PROP_FILL} stroke={JOINT} strokeWidth="0.9" />
          <rect x="86" y="114" width="48" height="8" rx="3" fill={BENCH_FILL} stroke={BENCH_STROKE} />
          <line x1="110" y1="122" x2="110" y2="148" stroke={BENCH_STROKE} strokeWidth="4" />
          <rect x="96" y="102" width="28" height="5" rx="2.5" fill={PROP_FILL} />
          {/* Cable vertical dinámico */}
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhPulldownCable', transformOrigin: '110px 18px' }}>
            <line x1="110" y1="18" x2="110" y2="35" stroke="#a1a1aa" strokeWidth="1.8" vectorEffect="non-scaling-stroke" />
          </g>
          {/* Atleta sentado */}
          <circle cx="110" cy="62" r="8" fill={BONE} />
          <path d="M94 74 L126 74 L120 114 L100 114 Z" fill={BONE} />
          {/* Dorsales activos */}
          <ActiveTarget>
            <g className="bh-m" style={{ ...animStyle, animationName: 'bhContractGlow' }}>
              <path d="M94 76 L104 82 L102 104 L95 96 Z" />
              <path d="M126 76 L116 82 L118 104 L125 96 Z" />
            </g>
          </ActiveTarget>
          {/* Brazos rígidos Hombro->Codo->Muñeca jalando barra */}
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhPulldownUpperL', transformOrigin: '94px 76px' }}>
            <line x1="94" y1="76" x2="77" y2="56" stroke={BONE} strokeWidth="5.6" strokeLinecap="round" />
            <g className="bh-m" style={{ ...animStyle, animationName: 'bhPulldownForeL', transformOrigin: '77px 56px' }}>
              <line x1="77" y1="56" x2="74" y2="35" stroke={BONE} strokeWidth="4.8" strokeLinecap="round" />
              <JointDot cx={74} cy={35} r={2.2} />
            </g>
            <JointDot cx={77} cy={56} r={2.5} />
          </g>
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhPulldownUpperR', transformOrigin: '126px 76px' }}>
            <line x1="126" y1="76" x2="143" y2="56" stroke={BONE} strokeWidth="5.6" strokeLinecap="round" />
            <g className="bh-m" style={{ ...animStyle, animationName: 'bhPulldownForeR', transformOrigin: '143px 56px' }}>
              <line x1="143" y1="56" x2="146" y2="35" stroke={BONE} strokeWidth="4.8" strokeLinecap="round" />
              <JointDot cx={146} cy={35} r={2.2} />
            </g>
            <JointDot cx={143} cy={56} r={2.5} />
          </g>
          {/* Barra ancha descendiendo al pecho superior */}
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhPulldownBar' }}>
            <path d="M68 38 L78 33 H142 L152 38" fill="none" stroke={PROP_FILL} strokeWidth="3.8" strokeLinecap="round" strokeLinejoin="round" />
          </g>
          <JointDot cx={94} cy={76} />
          <JointDot cx={126} cy={76} />
        </g>
      );

    case 'seated_row':
      return (
        <g>
          {/* Torre de polea baja + plataforma para pies + banco */}
          <rect x="24" y="54" width="14" height="94" rx="3" fill={BENCH_FILL} stroke={BENCH_STROKE} />
          <circle cx="40" cy="92" r="4.5" fill={PROP_FILL} stroke={JOINT} strokeWidth="0.9" />
          <line x1="48" y1="106" x2="42" y2="148" stroke={BENCH_STROKE} strokeWidth="4.5" strokeLinecap="round" />
          <rect x="92" y="116" width="66" height="8" rx="3" fill={BENCH_FILL} stroke={BENCH_STROKE} />
          <line x1="126" y1="124" x2="126" y2="148" stroke={BENCH_STROKE} strokeWidth="4" />
          {/* Piernas semi-extendidas apoyadas al frente */}
          <line x1="122" y1="112" x2="88" y2="110" stroke={BONE} strokeWidth="7.5" strokeLinecap="round" />
          <line x1="88" y1="110" x2="50" y2="118" stroke={BONE} strokeWidth="6.5" strokeLinecap="round" />
          <JointDot cx={88} cy={110} r={2.8} />
          {/* Cable tenso */}
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhRowCable', transformOrigin: '40px 92px' }}>
            <line x1="40" y1="92" x2="78" y2="92" stroke="#a1a1aa" strokeWidth="1.8" vectorEffect="non-scaling-stroke" />
          </g>
          {/* Torso con cadena rígida de brazo anidada directamente al hombro */}
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhRowTorso', transformOrigin: '124px 112px' }}>
            <circle cx="130" cy="54" r="8" fill={BONE} />
            <line x1="124" y1="112" x2="126" y2="66" stroke={BONE} strokeWidth="10" strokeLinecap="round" />
            <ActiveTarget>
              <g className="bh-m" style={{ ...animStyle, animationName: 'bhContractGlow' }}>
                <ellipse cx="122" cy="84" rx="6" ry="12" />
              </g>
            </ActiveTarget>
            {/* Hombro (124,74) -> Húmero (L1=26) -> Codo (102,88) -> Antebrazo (L2=24) -> Agarre (78,92) */}
            <g className="bh-m" style={{ ...animStyle, animationName: 'bhRowUpper', transformOrigin: '124px 74px' }}>
              <line x1="124" y1="74" x2="102" y2="88" stroke={BONE} strokeWidth="5.8" strokeLinecap="round" />
              <g className="bh-m" style={{ ...animStyle, animationName: 'bhRowForearm', transformOrigin: '102px 88px' }}>
                <line x1="102" y1="88" x2="78" y2="92" stroke={BONE} strokeWidth="5" strokeLinecap="round" />
                <rect x="74" y="85" width="7" height="14" rx="2" fill={JOINT} stroke={BENCH_STROKE} strokeWidth="0.9" />
              </g>
              <JointDot cx={102} cy={88} r={2.6} />
            </g>
            <JointDot cx={124} cy={74} />
          </g>
        </g>
      );

    case 'bicep_curl':
      return (
        <g>
          <circle cx="104" cy="36" r="8.5" fill={BONE} />
          <rect x="94" y="48" width="20" height="48" rx="8" fill={BONE} />
          <line x1="100" y1="96" x2="96" y2="148" stroke={BONE} strokeWidth="7" strokeLinecap="round" />
          <line x1="110" y1="96" x2="114" y2="148" stroke={BONE} strokeWidth="7" strokeLinecap="round" />
          {/* Húmero anclado desde hombro (106,54) hasta codo (106,85) */}
          <line x1="106" y1="54" x2="106" y2="85" stroke={BONE} strokeWidth="6.5" strokeLinecap="round" />
          <ActiveTarget>
            <g className="bh-m" style={{ ...animStyle, animationName: 'bhContractGlow' }}>
              <ellipse cx="110" cy="69" rx="4.5" ry="9" />
            </g>
          </ActiveTarget>
          {/* Antebrazo rígido L2=30 recorriendo de extensión abajo (+74°) a flexión completa (-62°) */}
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhCurl', transformOrigin: '106px 85px' }}>
            <line x1="106" y1="85" x2="136" y2="85" stroke={BONE} strokeWidth="5.5" strokeLinecap="round" />
            {equipmentProp === 'barbell' ? (
              <rect x="133" y="77" width="8" height="16" rx="2" fill={PROP_FILL} stroke={JOINT} strokeWidth="1" />
            ) : (
              <g>
                <rect x="132" y="78" width="9" height="14" rx="2.5" fill={PROP_FILL} stroke={JOINT} strokeWidth="1" />
                <circle cx="136.5" cy="85" r="2.2" fill={JOINT} />
              </g>
            )}
          </g>
          <JointDot cx={106} cy={54} />
          <JointDot cx={106} cy={85} />
        </g>
      );

    case 'tricep_pushdown':
      return (
        <g>
          {/* Torre de polea ALTA con brazo superior */}
          <rect x="152" y="14" width="12" height="134" rx="2.5" fill={BENCH_FILL} stroke={BENCH_STROKE} />
          <line x1="132" y1="15" x2="164" y2="15" stroke={BENCH_STROKE} strokeWidth="4" strokeLinecap="round" />
          <circle cx="136" cy="18" r="4" fill={PROP_FILL} stroke={JOINT} strokeWidth="0.9" />
          {/* Cable sincronizado con 9 keyframes siguiendo exactamente la muñeca */}
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhTriCable', transformOrigin: '136px 18px' }}>
            <line x1="136" y1="18" x2="136" y2="80" stroke="#a1a1aa" strokeWidth="1.8" vectorEffect="non-scaling-stroke" />
          </g>
          {/* Atleta firme con hombro y codo fijos pegados al torso */}
          <circle cx="94" cy="34" r="8.5" fill={BONE} />
          <rect x="84" y="46" width="20" height="48" rx="8" fill={BONE} />
          <line x1="90" y1="94" x2="86" y2="148" stroke={BONE} strokeWidth="7" strokeLinecap="round" />
          <line x1="100" y1="94" x2="106" y2="148" stroke={BONE} strokeWidth="7" strokeLinecap="round" />
          <line x1="100" y1="52" x2="102" y2="82" stroke={BONE} strokeWidth="6.5" strokeLinecap="round" />
          <ActiveTarget>
            <g className="bh-m" style={{ ...animStyle, animationName: 'bhContractGlow' }}>
              <ellipse cx="97" cy="67" rx="4.5" ry="9" />
            </g>
          </ActiveTarget>
          {/* Antebrazo rígido L2=34 bajando de 90° a 180° con pivote exacto en el codo */}
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhTri', transformOrigin: '102px 82px' }}>
            <line x1="102" y1="82" x2="136" y2="82" stroke={BONE} strokeWidth="5.5" strokeLinecap="round" />
            <rect x="132" y="77" width="8" height="10" rx="2" fill={PROP_FILL} stroke={JOINT} strokeWidth="0.9" />
            <JointDot cx={136} cy={82} r={2.2} />
          </g>
          <JointDot cx={100} cy={52} />
          <JointDot cx={102} cy={82} />
        </g>
      );

    case 'squat': {
      const isFreeBodySquat = equipmentProp === 'bodyweight' || equipmentProp === 'band';
      const isDumbbellSquat = equipmentProp === 'dumbbell';
      return (
        <g>
          {/* Pie fijo apoyado en suelo */}
          <line x1="106" y1="148" x2="128" y2="148" stroke={BONE} strokeWidth="5.5" strokeLinecap="round" />
          {/* Cadena cinemática articulada desde tobillo (112,148) -> rodilla (112,114) -> cadera (106,78) -> torso */}
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhSquatShin', transformOrigin: '112px 148px' }}>
            <line x1="112" y1="148" x2="112" y2="114" stroke={BONE} strokeWidth="7" strokeLinecap="round" />
            <g className="bh-m" style={{ ...animStyle, animationName: 'bhSquatThigh', transformOrigin: '112px 114px' }}>
              <line x1="112" y1="114" x2="106" y2="78" stroke={BONE} strokeWidth="8.5" strokeLinecap="round" />
              <ActiveTarget>
                <g className="bh-m" style={{ ...animStyle, animationName: 'bhContractGlow' }}>
                  <ellipse cx="111" cy="96" rx="5" ry="12" transform="rotate(-10 111 96)" />
                  <ellipse cx="101" cy="82" rx="6.5" ry="6" />
                </g>
              </ActiveTarget>
              <g className="bh-m" style={{ ...animStyle, animationName: 'bhSquatTorso', transformOrigin: '106px 78px' }}>
                <line x1="106" y1="78" x2="112" y2="42" stroke={BONE} strokeWidth="10" strokeLinecap="round" />
                <circle cx="114" cy="30" r="8" fill={BONE} />
                {isFreeBodySquat ? (
                  <>
                    {/* Brazos libres al frente para equilibrio en sentadilla/zancada sin peso o salto */}
                    <line x1="111" y1="47" x2="128" y2="52" stroke={BONE} strokeWidth="4.8" strokeLinecap="round" />
                    <line x1="128" y1="52" x2="140" y2="49" stroke={BONE} strokeWidth="4.5" strokeLinecap="round" />
                  </>
                ) : isDumbbellSquat ? (
                  <>
                    <line x1="111" y1="47" x2="114" y2="66" stroke={BONE} strokeWidth="4.8" strokeLinecap="round" />
                    <rect x="109" y="64" width="10" height="10" rx="2.5" fill={PROP_FILL} stroke={JOINT} strokeWidth="0.9" />
                  </>
                ) : (
                  <>
                    <line x1="111" y1="47" x2="122" y2="57" stroke={BONE} strokeWidth="4.8" strokeLinecap="round" />
                    <line x1="122" y1="57" x2="118" y2="44" stroke={BONE} strokeWidth="4.5" strokeLinecap="round" />
                    {renderPropBar(92, 43, 126, 43, equipmentProp === 'machine' ? 'barbell' : equipmentProp)}
                  </>
                )}
                <JointDot cx={111} cy={47} r={2.8} />
              </g>
              <JointDot cx={106} cy={78} />
            </g>
            <JointDot cx={112} cy={114} />
          </g>
          <JointDot cx={112} cy={148} />
        </g>
      );
    }

    case 'leg_press':
      return (
        <g>
          {/* Estructura y riel diagonal a 45 grados */}
          <line x1="42" y1="148" x2="184" y2="148" stroke={BENCH_STROKE} strokeWidth="3.5" strokeLinecap="round" />
          <line x1="94" y1="124" x2="182" y2="36" stroke={BENCH_STROKE} strokeWidth="4.5" strokeLinecap="round" />
          <line x1="168" y1="50" x2="168" y2="148" stroke={BENCH_STROKE} strokeWidth="3.5" />
          {/* Asiento y respaldo inclinado */}
          <rect x="44" y="88" width="10" height="40" rx="4" transform="rotate(-24 44 88)" fill={BENCH_FILL} stroke={BENCH_STROKE} />
          <rect x="64" y="122" width="32" height="9" rx="3" transform="rotate(14 64 122)" fill={BENCH_FILL} stroke={BENCH_STROKE} />
          {/* Atleta sentado */}
          <circle cx="50" cy="74" r="8" fill={BONE} />
          <line x1="58" y1="86" x2="82" y2="120" stroke={BONE} strokeWidth="10" strokeLinecap="round" />
          <line x1="62" y1="94" x2="78" y2="116" stroke={BONE} strokeWidth="4.5" strokeLinecap="round" />
          {/* Pierna articulada con glow en cuádriceps */}
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhPressThigh', transformOrigin: '82px 120px' }}>
            <line x1="82" y1="120" x2="108" y2="92" stroke={BONE} strokeWidth="8.5" strokeLinecap="round" />
            <ActiveTarget>
              <g className="bh-m" style={{ ...animStyle, animationName: 'bhContractGlow' }}>
                <ellipse cx="93" cy="103" rx="12" ry="5" transform="rotate(-47 93 103)" />
              </g>
            </ActiveTarget>
            <g className="bh-m" style={{ ...animStyle, animationName: 'bhPressShin', transformOrigin: '108px 92px' }}>
              <line x1="108" y1="92" x2="134" y2="70" stroke={BONE} strokeWidth="7" strokeLinecap="round" />
              <JointDot cx={134} cy={70} r={2.8} />
            </g>
            <JointDot cx={108} cy={92} />
          </g>
          <JointDot cx={82} cy={120} />
          {/* Plataforma y discos acoplados al tobillo */}
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhPressSled' }}>
            <line x1="130" y1="54" x2="146" y2="82" stroke="#e4e4e7" strokeWidth="5.5" strokeLinecap="round" />
            <rect x="142" y="56" width="16" height="10" rx="2.5" transform="rotate(-45 142 56)" fill={PROP_FILL} stroke={BENCH_STROKE} />
            <circle cx="158" cy="54" r="9.5" fill="#27272a" stroke={PROP_FILL} strokeWidth="2.5" />
            <circle cx="158" cy="54" r="3" fill="#a1a1aa" />
          </g>
        </g>
      );

    case 'glute_kickback':
      return (
        <g>
          {/* Torre de polea baja al frente */}
          <rect x="26" y="34" width="14" height="114" rx="3" fill={BENCH_FILL} stroke={BENCH_STROKE} />
          <line x1="40" y1="30" x2="40" y2="148" stroke={BENCH_STROKE} strokeWidth="4" strokeLinecap="round" />
          <rect x="28" y="64" width="10" height="44" rx="1.5" fill="#3f3f46" />
          <circle cx="44" cy="134" r="4.5" fill={PROP_FILL} stroke={JOINT} strokeWidth="1" />
          {/* Cable tenso hacia el tobillo */}
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhKickbackCable', transformOrigin: '44px 134px' }}>
            <line x1="44" y1="134" x2="106" y2="134" stroke="#a1a1aa" strokeWidth="1.6" />
          </g>
          {/* Silueta inclinada sujetando poste + pierna de apoyo fija */}
          <circle cx="68" cy="42" r="8" fill={BONE} />
          <line x1="74" y1="53" x2="104" y2="88" stroke={BONE} strokeWidth="10" strokeLinecap="round" />
          <line x1="76" y1="58" x2="44" y2="70" stroke={BONE} strokeWidth="5" strokeLinecap="round" />
          <JointDot cx={44} cy={70} r={2.8} />
          {/* Pierna de apoyo firme */}
          <line x1="100" y1="88" x2="98" y2="148" stroke="#a1a1aa" strokeWidth="6.5" strokeLinecap="round" />
          <line x1="90" y1="148" x2="102" y2="148" stroke="#a1a1aa" strokeWidth="5" strokeLinecap="round" />
          {/* Glúteo activo con glow en contracción */}
          <ActiveTarget>
            <g className="bh-m" style={{ ...animStyle, animationName: 'bhContractGlow' }}>
              <ellipse cx="109" cy="87" rx="11" ry="8" transform="rotate(-15 109 87)" />
            </g>
          </ActiveTarget>
          {/* Cadena articulada Cadera (104,88) -> Fémur (28) -> Rodilla (105,116) -> Tibia (28) -> Tobillo */}
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhKickbackLeg', transformOrigin: '104px 88px' }}>
            <line x1="104" y1="88" x2="105" y2="116" stroke={BONE} strokeWidth="8" strokeLinecap="round" />
            <g className="bh-m" style={{ ...animStyle, animationName: 'bhKickbackKnee', transformOrigin: '105px 116px' }}>
              <line x1="105" y1="116" x2="106" y2="144" stroke={BONE} strokeWidth="6.8" strokeLinecap="round" />
              <rect x="101" y="138" width="10" height="6" rx="2" fill="var(--bh-accent, #ef4444)" />
              <line x1="100" y1="145" x2="112" y2="145" stroke={BONE} strokeWidth="4.5" strokeLinecap="round" />
            </g>
            <JointDot cx={105} cy={116} r={2.6} />
          </g>
          <JointDot cx={104} cy={88} />
        </g>
      );

    case 'hinge_deadlift':
      return (
        <g>
          <line x1="102" y1="148" x2="116" y2="148" stroke={BONE} strokeWidth="5" strokeLinecap="round" />
          <line x1="106" y1="146" x2="104" y2="96" stroke={BONE} strokeWidth="8" strokeLinecap="round" />
          <ActiveTarget>
            <g className="bh-m" style={{ ...animStyle, animationName: 'bhContractGlow' }}>
              <ellipse cx="97" cy="116" rx="5" ry="13" />
              <ellipse cx="100" cy="96" rx="7" ry="6" />
            </g>
          </ActiveTarget>
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhHingeTorso', transformOrigin: '104px 96px' }}>
            <circle cx="106" cy="40" r="8.5" fill={BONE} />
            <line x1="104" y1="96" x2="104" y2="52" stroke={BONE} strokeWidth="10" strokeLinecap="round" />
            {/* Brazos colgando verticalmente hacia el suelo por gravedad al inclinar torso */}
            <g className="bh-m" style={{ ...animStyle, animationName: 'bhHingeArm', transformOrigin: '104px 56px' }}>
              <line x1="104" y1="56" x2="110" y2="98" stroke={BONE} strokeWidth="5.2" strokeLinecap="round" />
              {renderPropBar(94, 100, 126, 100, equipmentProp)}
            </g>
            <JointDot cx={104} cy={56} />
          </g>
          <JointDot cx={104} cy={96} />
        </g>
      );

    case 'hip_thrust': {
      const isMachineThrust = equipmentProp === 'machine';
      const isNoLoadThrust = equipmentProp === 'bodyweight' || equipmentProp === 'band';
      return (
        <g>
          {/* Plataforma + estructura de máquina de glúteo/pelvis cuando aplica */}
          {isMachineThrust && (
            <g>
              <line x1="28" y1="148" x2="182" y2="148" stroke={BENCH_STROKE} strokeWidth="3.5" strokeLinecap="round" />
              <line x1="50" y1="88" x2="50" y2="148" stroke={BENCH_STROKE} strokeWidth="4" />
              <rect x="148" y="136" width="26" height="12" rx="2.5" fill={BENCH_FILL} stroke={BENCH_STROKE} />
              <line x1="138" y1="68" x2="138" y2="148" stroke={BENCH_STROKE} strokeWidth="4" />
            </g>
          )}
          {/* Banco / respaldo apoyo dorsal */}
          <rect x="34" y="96" width="38" height="54" rx="5" fill={BENCH_FILL} stroke={BENCH_STROKE} />
          <rect x="34" y="92" width="40" height="7" rx="3" fill="#3f3f46" />
          {/* Pantorrilla y pie fijos en el suelo/plataforma */}
          <line x1="143" y1="100" x2="152" y2="148" stroke={BONE} strokeWidth="7" strokeLinecap="round" />
          <line x1="148" y1="148" x2="168" y2="148" stroke={BONE} strokeWidth="5.5" strokeLinecap="round" />
          {/* Pivote dorsal apoyado en el borde del banco (70,94) */}
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhThrustTorso', transformOrigin: '70px 94px' }}>
            <circle cx="56" cy="82" r="8" fill={BONE} />
            <line x1="68" y1="94" x2="108" y2="94" stroke={BONE} strokeWidth="10" strokeLinecap="round" />
            <ActiveTarget>
              <g className="bh-m" style={{ ...animStyle, animationName: 'bhContractGlow' }}>
                <ellipse cx="107" cy="96" rx="11" ry="7.5" />
              </g>
            </ActiveTarget>
            {/* Fémur articulado conectando cadera (108,94) con rodilla (143,100) */}
            <g className="bh-m" style={{ ...animStyle, animationName: 'bhThrustThigh', transformOrigin: '108px 94px' }}>
              <line x1="108" y1="94" x2="143" y2="100" stroke={BONE} strokeWidth="8.5" strokeLinecap="round" />
            </g>
            {/* Carga según modalidad: máquina guiada (cinturón/brazo) vs barra con discos vs libre */}
            {isMachineThrust ? (
              <>
                <rect x="97" y="88" width="22" height="10" rx="3" fill={PROP_FILL} stroke={JOINT} strokeWidth="1" />
                <line x1="112" y1="92" x2="138" y2="74" stroke={BENCH_STROKE} strokeWidth="3.2" strokeLinecap="round" />
                <circle cx="138" cy="74" r="7.5" fill="#27272a" stroke={PROP_FILL} strokeWidth="2.2" />
              </>
            ) : !isNoLoadThrust ? (
              <>
                <circle cx="108" cy="84" r="9.5" fill="#27272a" stroke={PROP_FILL} strokeWidth="2.4" />
                <circle cx="108" cy="84" r="3" fill="#fafafa" />
              </>
            ) : null}
            <JointDot cx={108} cy={94} />
          </g>
          <JointDot cx={143} cy={100} />
        </g>
      );
    }

    case 'leg_extension':
      return (
        <g>
          {/* Estructura máquina de extensión de cuádriceps */}
          <line x1="56" y1="148" x2="142" y2="148" stroke={BENCH_STROKE} strokeWidth="3.5" strokeLinecap="round" />
          <line x1="94" y1="114" x2="94" y2="148" stroke={BENCH_STROKE} strokeWidth="4" />
          <rect x="60" y="62" width="12" height="52" rx="4" transform="rotate(-8 60 62)" fill={BENCH_FILL} stroke={BENCH_STROKE} />
          <rect x="66" y="106" width="52" height="10" rx="3" fill={BENCH_FILL} stroke={BENCH_STROKE} />
          {/* Atleta sentado */}
          <circle cx="72" cy="50" r="8" fill={BONE} />
          <line x1="70" y1="62" x2="78" y2="102" stroke={BONE} strokeWidth="10" strokeLinecap="round" />
          <line x1="76" y1="74" x2="88" y2="106" stroke={BONE} strokeWidth="4.5" strokeLinecap="round" />
          <line x1="78" y1="102" x2="118" y2="102" stroke={BONE} strokeWidth="8.5" strokeLinecap="round" />
          <ActiveTarget>
            <g className="bh-m" style={{ ...animStyle, animationName: 'bhContractGlow' }}>
              <ellipse cx="99" cy="97" rx="14" ry="5" />
            </g>
          </ActiveTarget>
          {/* Brazo giratorio de máquina + almohadilla en tobillo */}
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhLegExt', transformOrigin: '118px 102px' }}>
            <line x1="118" y1="102" x2="122" y2="140" stroke={BENCH_STROKE} strokeWidth="3.5" strokeLinecap="round" />
            <line x1="118" y1="102" x2="118" y2="144" stroke={BONE} strokeWidth="7" strokeLinecap="round" />
            <circle cx="123" cy="138" r="5.5" fill={PROP_FILL} stroke={JOINT} strokeWidth="1" />
          </g>
          <circle cx="118" cy="102" r="6" fill="#27272a" stroke={BENCH_STROKE} strokeWidth="1.5" />
          <JointDot cx={118} cy={102} />
        </g>
      );

    case 'leg_curl':
      return (
        <g>
          {/* Camilla inclinada curl femoral acostado (boca abajo) */}
          <line x1="48" y1="148" x2="154" y2="148" stroke={BENCH_STROKE} strokeWidth="3.5" strokeLinecap="round" />
          <line x1="64" y1="110" x2="64" y2="148" stroke={BENCH_STROKE} strokeWidth="4" />
          <line x1="128" y1="108" x2="128" y2="148" stroke={BENCH_STROKE} strokeWidth="4" />
          <rect x="50" y="102" width="46" height="8" rx="3" transform="rotate(-7 50 102)" fill={BENCH_FILL} stroke={BENCH_STROKE} />
          <rect x="92" y="99" width="42" height="9" rx="4" transform="rotate(6 92 99)" fill={BENCH_FILL} stroke={BENCH_STROKE} />
          {/* Agarres frontales debajo de la almohadilla */}
          <line x1="56" y1="108" x2="50" y2="124" stroke={BENCH_STROKE} strokeWidth="3" strokeLinecap="round" />
          {/* Atleta boca abajo */}
          <circle cx="46" cy="94" r="7.5" fill={BONE} />
          <line x1="58" y1="99" x2="51" y2="120" stroke={BONE} strokeWidth="4.8" strokeLinecap="round" />
          <JointDot cx={51} cy={120} r={2.3} />
          <line x1="56" y1="97" x2="98" y2="92" stroke={BONE} strokeWidth="9.5" strokeLinecap="round" />
          <line x1="98" y1="92" x2="132" y2="99" stroke={BONE} strokeWidth="8.5" strokeLinecap="round" />
          <ActiveTarget>
            <g className="bh-m" style={{ ...animStyle, animationName: 'bhContractGlow' }}>
              <ellipse cx="116" cy="91" rx="13" ry="4.5" transform="rotate(10 116 91)" />
            </g>
          </ActiveTarget>
          {/* Talones jalando hacia arriba rumbo al glúteo + rodillo atrás del tobillo */}
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhLegCurl', transformOrigin: '132px 99px' }}>
            <line x1="132" y1="99" x2="171" y2="99" stroke={BENCH_STROKE} strokeWidth="3.5" strokeLinecap="round" />
            <line x1="132" y1="99" x2="169" y2="99" stroke={BONE} strokeWidth="6.5" strokeLinecap="round" />
            <line x1="169" y1="99" x2="171" y2="108" stroke={BONE} strokeWidth="4.5" strokeLinecap="round" />
            <circle cx="163" cy="93" r="5" fill={PROP_FILL} stroke={JOINT} strokeWidth="1" />
          </g>
          <circle cx={132} cy={99} r="5.5" fill="#27272a" stroke={BENCH_STROKE} strokeWidth="1.5" />
          <JointDot cx={132} cy={99} />
        </g>
      );

    case 'seated_leg_curl':
      return (
        <g>
          {/* Máquina curl femoral sentado con respaldo y tope superior de muslos */}
          <line x1="52" y1="148" x2="150" y2="148" stroke={BENCH_STROKE} strokeWidth="3.5" strokeLinecap="round" />
          <line x1="88" y1="112" x2="88" y2="148" stroke={BENCH_STROKE} strokeWidth="4" />
          <rect x="58" y="60" width="12" height="52" rx="4" transform="rotate(-8 58 60)" fill={BENCH_FILL} stroke={BENCH_STROKE} />
          <rect x="64" y="104" width="52" height="10" rx="3" fill={BENCH_FILL} stroke={BENCH_STROKE} />
          {/* Atleta sentado con piernas extendidas al frente */}
          <circle cx="70" cy="48" r="8" fill={BONE} />
          <line x1="68" y1="60" x2="76" y2="100" stroke={BONE} strokeWidth="10" strokeLinecap="round" />
          <line x1="74" y1="72" x2="88" y2="102" stroke={BONE} strokeWidth="4.5" strokeLinecap="round" />
          <line x1="76" y1="100" x2="118" y2="98" stroke={BONE} strokeWidth="8.5" strokeLinecap="round" />
          {/* Almohadilla superior sujetando el muslo */}
          <line x1="107" y1="68" x2="107" y2="84" stroke={BENCH_STROKE} strokeWidth="3" />
          <rect x="98" y="83" width="18" height="8" rx="3" fill={PROP_FILL} stroke={JOINT} strokeWidth="0.9" />
          {/* Isquiotibiales activos bajo el muslo */}
          <ActiveTarget>
            <g className="bh-m" style={{ ...animStyle, animationName: 'bhContractGlow' }}>
              <ellipse cx="99" cy="105" rx="14" ry="4.5" />
            </g>
          </ActiveTarget>
          {/* Almohadilla detrás del tobillo bajando y flexionando hacia atrás */}
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhSeatedLegCurl', transformOrigin: '118px 98px' }}>
            <line x1="118" y1="98" x2="158" y2="98" stroke={BENCH_STROKE} strokeWidth="3.5" strokeLinecap="round" />
            <line x1="118" y1="98" x2="156" y2="98" stroke={BONE} strokeWidth="7" strokeLinecap="round" />
            <line x1="156" y1="98" x2="158" y2="90" stroke={BONE} strokeWidth="4.5" strokeLinecap="round" />
            <circle cx="151" cy="104" r="5.2" fill={PROP_FILL} stroke={JOINT} strokeWidth="1" />
          </g>
          <circle cx="118" cy="98" r="5.8" fill="#27272a" stroke={BENCH_STROKE} strokeWidth="1.5" />
          <JointDot cx={118} cy={98} />
        </g>
      );

    case 'standing_leg_curl':
      return (
        <g>
          {/* Estructura máquina curl femoral DE PIE: base, soporte frontal + almohadilla anterior de muslo */}
          <line x1="56" y1="148" x2="162" y2="148" stroke={BENCH_STROKE} strokeWidth="3.5" strokeLinecap="round" />
          <rect x="142" y="34" width="16" height="114" rx="3" fill={BENCH_FILL} stroke={BENCH_STROKE} />
          <line x1="126" y1="62" x2="142" y2="62" stroke={BENCH_STROKE} strokeWidth="3.5" strokeLinecap="round" />
          <line x1="126" y1="62" x2="126" y2="148" stroke={BENCH_STROKE} strokeWidth="4" />
          {/* Almohadilla frontal contra la que apoya el muslo */}
          <rect x="106" y="84" width="16" height="12" rx="4" fill={BENCH_FILL} stroke={BENCH_STROKE} />
          {/* Atleta DE PIE erguido sujetando agarres frontales */}
          <circle cx="104" cy="34" r="8" fill={BONE} />
          <line x1="103" y1="45" x2="103" y2="82" stroke={BONE} strokeWidth="10" strokeLinecap="round" />
          <line x1="105" y1="52" x2="128" y2="62" stroke={BONE} strokeWidth="4.6" strokeLinecap="round" />
          <JointDot cx={128} cy={62} r={2.3} />
          {/* Pierna de apoyo firme en el suelo */}
          <line x1="106" y1="82" x2="109" y2="148" stroke="#a1a1aa" strokeWidth="6.5" strokeLinecap="round" />
          <line x1="107" y1="148" x2="121" y2="148" stroke="#a1a1aa" strokeWidth="4.8" strokeLinecap="round" />
          {/* Muslo activo vertical */}
          <line x1="99" y1="82" x2="99" y2="106" stroke={BONE} strokeWidth="8.5" strokeLinecap="round" />
          <ActiveTarget>
            <g className="bh-m" style={{ ...animStyle, animationName: 'bhContractGlow' }}>
              <ellipse cx="94" cy="94" rx="4.5" ry="11" />
            </g>
          </ActiveTarget>
          {/* Pierna activa flexionando el talón hacia atrás y arriba */}
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhStandingLegCurl', transformOrigin: '99px 106px' }}>
            <line x1="99" y1="106" x2="99" y2="144" stroke={BONE} strokeWidth="7" strokeLinecap="round" />
            <line x1="99" y1="144" x2="108" y2="144" stroke={BONE} strokeWidth="4.6" strokeLinecap="round" />
            <circle cx="92" cy="136" r="5" fill={PROP_FILL} stroke={JOINT} strokeWidth="1" />
          </g>
          <JointDot cx={99} cy={82} />
          <JointDot cx={99} cy={106} />
        </g>
      );

    case 'hip_abduction':
      if (equipmentProp === 'cable') {
        return (
          <g>
            {/* Polea baja lateral de pie (Abducción en polea) */}
            <rect x="34" y="34" width="12" height="114" rx="2.5" fill={BENCH_FILL} stroke={BENCH_STROKE} />
            <circle cx="48" cy="138" r="4" fill={PROP_FILL} stroke={JOINT} strokeWidth="0.9" />
            <circle cx="102" cy="36" r="8.5" fill={BONE} />
            <rect x="92" y="48" width="20" height="46" rx="8" fill={BONE} />
            <line x1="97" y1="94" x2="95" y2="148" stroke={BONE} strokeWidth="7" strokeLinecap="round" />
            <ActiveTarget>
              <g className="bh-m" style={{ ...animStyle, animationName: 'bhContractGlow' }}>
                <ellipse cx="113" cy="94" rx="7" ry="6" />
              </g>
            </ActiveTarget>
            <g className="bh-m" style={{ ...animStyle, animationName: 'bhStandingAbduct', transformOrigin: '108px 94px' }}>
              <line x1="108" y1="94" x2="112" y2="144" stroke={BONE} strokeWidth="7" strokeLinecap="round" />
              <rect x="107" y="138" width="9" height="6" rx="2" fill="var(--bh-accent, #ef4444)" />
            </g>
            <JointDot cx={108} cy={94} />
          </g>
        );
      }
      if (equipmentProp === 'bodyweight' || equipmentProp === 'band') {
        const showElasticBand = equipmentProp === 'band' || /\b(banda|elastica|liga)\b/i.test(rawNameStr);
        return (
          <g>
            {/* Abducción lateral de pie con banda elástica o peso corporal (SIN máquina guiada) */}
            <circle cx="108" cy="34" r="8.5" fill={BONE} />
            <rect x="98" y="46" width="20" height="46" rx="8" fill={BONE} />
            <line x1="98" y1="54" x2="86" y2="82" stroke={BONE} strokeWidth="4.6" strokeLinecap="round" />
            <line x1="118" y1="54" x2="128" y2="82" stroke={BONE} strokeWidth="4.6" strokeLinecap="round" />
            {/* Pierna de apoyo firme */}
            <line x1="103" y1="92" x2="101" y2="148" stroke={BONE} strokeWidth="7" strokeLinecap="round" />
            <line x1="96" y1="148" x2="107" y2="148" stroke={BONE} strokeWidth="4.8" strokeLinecap="round" />
            <ActiveTarget>
              <g className="bh-m" style={{ ...animStyle, animationName: 'bhContractGlow' }}>
                <ellipse cx="119" cy="94" rx="7" ry="6" />
              </g>
            </ActiveTarget>
            <g className="bh-m" style={{ ...animStyle, animationName: 'bhStandingAbduct', transformOrigin: '114px 92px' }}>
              <line x1="114" y1="92" x2="119" y2="145" stroke={BONE} strokeWidth="7" strokeLinecap="round" />
              {showElasticBand && (
                <rect x="113" y="132" width="10" height="5" rx="2" fill="var(--bh-accent, #ef4444)" />
              )}
            </g>
            {showElasticBand && (
              <line x1="101" y1="135" x2="119" y2="135" stroke="var(--bh-accent, #ef4444)" strokeWidth="2.6" strokeDasharray="3 2" strokeLinecap="round" />
            )}
            <JointDot cx={114} cy={92} />
          </g>
        );
      }
      return (
        <g>
          {/* Máquina ABDUCTOR vista FRONTAL simétrica: cojines EXTERNOS y apertura hacia afuera (←  →) */}
          <line x1="56" y1="148" x2="164" y2="148" stroke={BENCH_STROKE} strokeWidth="3.5" strokeLinecap="round" />
          <line x1="110" y1="100" x2="110" y2="148" stroke={BENCH_STROKE} strokeWidth="4.5" />
          {/* Respaldo detrás del atleta + asiento frontal */}
          <rect x="89" y="34" width="42" height="54" rx="8" fill={BENCH_FILL} stroke={BENCH_STROKE} />
          <rect x="78" y="88" width="64" height="12" rx="4" fill={BENCH_FILL} stroke={BENCH_STROKE} />
          {/* Agarraderas laterales */}
          <line x1="78" y1="90" x2="68" y2="82" stroke={BENCH_STROKE} strokeWidth="3" strokeLinecap="round" />
          <line x1="142" y1="90" x2="152" y2="82" stroke={BENCH_STROKE} strokeWidth="3" strokeLinecap="round" />
          {/* Atleta sentado mirando al frente */}
          <circle cx="110" cy="24" r="8" fill={BONE} />
          <rect x="95" y="35" width="30" height="47" rx="10" fill={BONE} />
          <line x1="95" y1="43" x2="77" y2="66" stroke={BONE} strokeWidth="4.6" strokeLinecap="round" />
          <line x1="77" y1="66" x2="70" y2="82" stroke={BONE} strokeWidth="4.4" strokeLinecap="round" />
          <line x1="125" y1="43" x2="143" y2="66" stroke={BONE} strokeWidth="4.6" strokeLinecap="round" />
          <line x1="143" y1="66" x2="150" y2="82" stroke={BONE} strokeWidth="4.4" strokeLinecap="round" />
          <JointDot cx={70} cy={82} r={2.3} />
          <JointDot cx={150} cy={82} r={2.3} />
          {/* Glúteo medio / cara externa de cadera iluminada */}
          <ActiveTarget>
            <g className="bh-m" style={{ ...animStyle, animationName: 'bhContractGlow' }}>
              <ellipse cx="89" cy="85" rx="6.5" ry="7.5" />
              <ellipse cx="131" cy="85" rx="6.5" ry="7.5" />
            </g>
          </ActiveTarget>
          {/* Pierna izquierda frontal: inicia junta al centro y ABRE hacia la izquierda con pad EXTERNO */}
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhAbductHipL', transformOrigin: '97px 86px' }}>
            <line x1="97" y1="86" x2="96" y2="122" stroke={BONE} strokeWidth="8.5" strokeLinecap="round" />
            {/* Pad por FUERA del muslo/rodilla izquierda */}
            <line x1="91" y1="112" x2="86" y2="112" stroke={BENCH_STROKE} strokeWidth="2.8" />
            <rect x="82" y="102" width="6.5" height="17" rx="3" fill={PROP_FILL} stroke={JOINT} strokeWidth="1" />
            <g className="bh-m" style={{ ...animStyle, animationName: 'bhAbductShinL', transformOrigin: '96px 122px' }}>
              <line x1="96" y1="122" x2="95" y2="144" stroke={BONE} strokeWidth="6.8" strokeLinecap="round" />
              <rect x="89" y="143" width="12" height="4.5" rx="1.8" fill={PROP_FILL} />
            </g>
            <JointDot cx={96} cy={122} r={2.7} />
          </g>
          {/* Pierna derecha frontal: inicia junta al centro y ABRE hacia la derecha con pad EXTERNO */}
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhAbductHipR', transformOrigin: '123px 86px' }}>
            <line x1="123" y1="86" x2="124" y2="122" stroke={BONE} strokeWidth="8.5" strokeLinecap="round" />
            {/* Pad por FUERA del muslo/rodilla derecha */}
            <line x1="129" y1="112" x2="134" y2="112" stroke={BENCH_STROKE} strokeWidth="2.8" />
            <rect x="131.5" y="102" width="6.5" height="17" rx="3" fill={PROP_FILL} stroke={JOINT} strokeWidth="1" />
            <g className="bh-m" style={{ ...animStyle, animationName: 'bhAbductShinR', transformOrigin: '124px 122px' }}>
              <line x1="124" y1="122" x2="125" y2="144" stroke={BONE} strokeWidth="6.8" strokeLinecap="round" />
              <rect x="119" y="143" width="12" height="4.5" rx="1.8" fill={PROP_FILL} />
            </g>
            <JointDot cx={124} cy={122} r={2.7} />
          </g>
          <JointDot cx={97} cy={86} />
          <JointDot cx={123} cy={86} />
          {/* 2 flechas nítidas rojas animadas apuntando hacia AFUERA (←  →) */}
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhArrowOutL' }} filter="url(#bhMotionGlow)">
            <line x1="74" y1="112" x2="54" y2="112" stroke="#EF4444" strokeWidth="3.2" strokeLinecap="round" />
            <polygon points="48,112 57,106.5 57,117.5" fill="#EF4444" />
          </g>
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhArrowOutR' }} filter="url(#bhMotionGlow)">
            <line x1="146" y1="112" x2="166" y2="112" stroke="#EF4444" strokeWidth="3.2" strokeLinecap="round" />
            <polygon points="172,112 163,106.5 163,117.5" fill="#EF4444" />
          </g>
        </g>
      );

    case 'hip_adduction':
      return (
        <g>
          {/* Máquina ADUCTOR vista FRONTAL simétrica: cojines INTERNOS y cierre hacia adentro (→  ←) */}
          <line x1="56" y1="148" x2="164" y2="148" stroke={BENCH_STROKE} strokeWidth="3.5" strokeLinecap="round" />
          <line x1="110" y1="100" x2="110" y2="148" stroke={BENCH_STROKE} strokeWidth="4.5" />
          {/* Respaldo detrás del atleta + asiento frontal */}
          <rect x="89" y="34" width="42" height="54" rx="8" fill={BENCH_FILL} stroke={BENCH_STROKE} />
          <rect x="78" y="88" width="64" height="12" rx="4" fill={BENCH_FILL} stroke={BENCH_STROKE} />
          {/* Agarraderas laterales */}
          <line x1="78" y1="90" x2="68" y2="82" stroke={BENCH_STROKE} strokeWidth="3" strokeLinecap="round" />
          <line x1="142" y1="90" x2="152" y2="82" stroke={BENCH_STROKE} strokeWidth="3" strokeLinecap="round" />
          {/* Atleta sentado mirando al frente */}
          <circle cx="110" cy="24" r="8" fill={BONE} />
          <rect x="95" y="35" width="30" height="47" rx="10" fill={BONE} />
          <line x1="95" y1="43" x2="77" y2="66" stroke={BONE} strokeWidth="4.6" strokeLinecap="round" />
          <line x1="77" y1="66" x2="70" y2="82" stroke={BONE} strokeWidth="4.4" strokeLinecap="round" />
          <line x1="125" y1="43" x2="143" y2="66" stroke={BONE} strokeWidth="4.6" strokeLinecap="round" />
          <line x1="143" y1="66" x2="150" y2="82" stroke={BONE} strokeWidth="4.4" strokeLinecap="round" />
          <JointDot cx={70} cy={82} r={2.3} />
          <JointDot cx={150} cy={82} r={2.3} />
          {/* Cara interna de ambos muslos (aductores) iluminada al cerrar apretando */}
          <ActiveTarget>
            <g className="bh-m" style={{ ...animStyle, animationName: 'bhContractGlow' }}>
              <ellipse cx="101" cy="103" rx="4.5" ry="10.5" transform="rotate(-12 101 103)" />
              <ellipse cx="119" cy="103" rx="4.5" ry="10.5" transform="rotate(12 119 103)" />
            </g>
          </ActiveTarget>
          {/* Pierna izquierda frontal: inicia ABIERTA y CIERRA al centro con pad INTERNO */}
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhAdductHipL', transformOrigin: '97px 86px' }}>
            <line x1="97" y1="86" x2="96" y2="122" stroke={BONE} strokeWidth="8.5" strokeLinecap="round" />
            {/* Pad por DENTRO del muslo/rodilla izquierda */}
            <line x1="100" y1="112" x2="104" y2="112" stroke={BENCH_STROKE} strokeWidth="2.8" />
            <rect x="102" y="102" width="6.5" height="17" rx="3" fill={PROP_FILL} stroke={JOINT} strokeWidth="1" />
            <g className="bh-m" style={{ ...animStyle, animationName: 'bhAdductShinL', transformOrigin: '96px 122px' }}>
              <line x1="96" y1="122" x2="95" y2="144" stroke={BONE} strokeWidth="6.8" strokeLinecap="round" />
              <rect x="89" y="143" width="12" height="4.5" rx="1.8" fill={PROP_FILL} />
            </g>
            <JointDot cx={96} cy={122} r={2.7} />
          </g>
          {/* Pierna derecha frontal: inicia ABIERTA y CIERRA al centro con pad INTERNO */}
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhAdductHipR', transformOrigin: '123px 86px' }}>
            <line x1="123" y1="86" x2="124" y2="122" stroke={BONE} strokeWidth="8.5" strokeLinecap="round" />
            {/* Pad por DENTRO del muslo/rodilla derecha */}
            <line x1="116" y1="112" x2="120" y2="112" stroke={BENCH_STROKE} strokeWidth="2.8" />
            <rect x="111.5" y="102" width="6.5" height="17" rx="3" fill={PROP_FILL} stroke={JOINT} strokeWidth="1" />
            <g className="bh-m" style={{ ...animStyle, animationName: 'bhAdductShinR', transformOrigin: '124px 122px' }}>
              <line x1="124" y1="122" x2="125" y2="144" stroke={BONE} strokeWidth="6.8" strokeLinecap="round" />
              <rect x="119" y="143" width="12" height="4.5" rx="1.8" fill={PROP_FILL} />
            </g>
            <JointDot cx={124} cy={122} r={2.7} />
          </g>
          <JointDot cx={97} cy={86} />
          <JointDot cx={123} cy={86} />
          {/* 2 flechas nítidas rojas animadas apuntando hacia ADENTRO (→  ←) */}
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhArrowInL' }} filter="url(#bhMotionGlow)">
            <line x1="52" y1="114" x2="72" y2="114" stroke="#EF4444" strokeWidth="3.2" strokeLinecap="round" />
            <polygon points="78,114 69,108.5 69,119.5" fill="#EF4444" />
          </g>
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhArrowInR' }} filter="url(#bhMotionGlow)">
            <line x1="168" y1="114" x2="148" y2="114" stroke="#EF4444" strokeWidth="3.2" strokeLinecap="round" />
            <polygon points="142,114 151,108.5 151,119.5" fill="#EF4444" />
          </g>
        </g>
      );

    case 'calf_raise':
      return (
        <g>
          {/* Máquina de pantorrilla parado: columna trasera + plataforma bajo puntas de los pies */}
          {equipmentProp === 'machine' && (
            <g>
              <line x1="72" y1="22" x2="72" y2="148" stroke={BENCH_STROKE} strokeWidth="4.5" strokeLinecap="round" />
              <rect x="64" y="54" width="16" height="44" rx="2" fill="#3f3f46" />
            </g>
          )}
          <rect x="92" y="138" width="34" height="10" rx="2.5" fill={BENCH_FILL} stroke={BENCH_STROKE} />
          {/* Puntas de los pies fijas en el borde del escalón */}
          <line x1="108" y1="138" x2="119" y2="138" stroke={BONE} strokeWidth="4.8" strokeLinecap="round" />
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhCalfRise' }}>
            {equipmentProp === 'machine' ? (
              <g>
                <line x1="72" y1="42" x2="110" y2="42" stroke={BENCH_STROKE} strokeWidth="3.8" strokeLinecap="round" />
                <rect x="96" y="38" width="19" height="8" rx="3" fill={PROP_FILL} stroke={JOINT} strokeWidth="0.9" />
              </g>
            ) : (
              renderPropBar(86, 48, 126, 48, equipmentProp)
            )}
            <circle cx="106" cy="30" r="8" fill={BONE} />
            <rect x="96" y="42" width="20" height="44" rx="8" fill={BONE} />
            <line x1="105" y1="86" x2="105" y2="136" stroke={BONE} strokeWidth="7.5" strokeLinecap="round" />
            <line x1="97" y1="140" x2="111" y2="138" stroke={BONE} strokeWidth="4.8" strokeLinecap="round" />
            <ActiveTarget>
              <g className="bh-m" style={{ ...animStyle, animationName: 'bhContractGlow' }}>
                <ellipse cx="99" cy="114" rx="5.5" ry="10.5" />
              </g>
            </ActiveTarget>
            <JointDot cx={105} cy={136} r={2.8} />
          </g>
        </g>
      );

    case 'seated_calf_raise':
      return (
        <g>
          {/* Máquina costurera (pantorrilla sentado) + banco + escalón */}
          <line x1="42" y1="148" x2="156" y2="148" stroke={BENCH_STROKE} strokeWidth="3.5" strokeLinecap="round" />
          <line x1="60" y1="98" x2="60" y2="148" stroke={BENCH_STROKE} strokeWidth="4" />
          <line x1="54" y1="86" x2="54" y2="148" stroke={BENCH_STROKE} strokeWidth="4" />
          <rect x="44" y="92" width="38" height="8" rx="3" fill={BENCH_FILL} stroke={BENCH_STROKE} />
          <rect x="122" y="138" width="24" height="10" rx="2.5" fill={BENCH_FILL} stroke={BENCH_STROKE} />
          {/* Atleta sentado con rodillas a 90° */}
          <circle cx="62" cy="44" r="8" fill={BONE} />
          <line x1="62" y1="56" x2="66" y2="90" stroke={BONE} strokeWidth="10" strokeLinecap="round" />
          <line x1="68" y1="66" x2="110" y2="82" stroke={BONE} strokeWidth="4.5" strokeLinecap="round" />
          {/* Pierna elevándose en punta de pie */}
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhSeatedCalfThigh', transformOrigin: '66px 90px' }}>
            <line x1="66" y1="90" x2="122" y2="90" stroke={BONE} strokeWidth="8.5" strokeLinecap="round" />
            <g className="bh-m" style={{ ...animStyle, animationName: 'bhSeatedCalfShin', transformOrigin: '122px 90px' }}>
              <line x1="122" y1="90" x2="122" y2="134" stroke={BONE} strokeWidth="7.5" strokeLinecap="round" />
              <ActiveTarget>
                <g className="bh-m" style={{ ...animStyle, animationName: 'bhContractGlow' }}>
                  <ellipse cx="117" cy="114" rx="5.5" ry="11" />
                </g>
              </ActiveTarget>
              <g className="bh-m" style={{ ...animStyle, animationName: 'bhSeatedCalfFoot', transformOrigin: '122px 134px' }}>
                <line x1="115" y1="137" x2="135" y2="137" stroke={BONE} strokeWidth="5" strokeLinecap="round" />
              </g>
              <JointDot cx={122} cy={134} r={2.6} />
            </g>
            <JointDot cx={122} cy={90} />
          </g>
          {/* Palanca con almohadilla sobre los muslos y disco de carga */}
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhSeatedCalfLever', transformOrigin: '54px 86px' }}>
            <line x1="54" y1="86" x2="146" y2="86" stroke={BENCH_STROKE} strokeWidth="3.5" strokeLinecap="round" />
            <rect x="108" y="80" width="22" height="9" rx="3" fill={PROP_FILL} stroke={JOINT} strokeWidth="0.9" />
            <circle cx="146" cy="86" r="10" fill="#27272a" stroke={PROP_FILL} strokeWidth="2.4" />
            <circle cx="146" cy="86" r="3" fill="#fafafa" />
          </g>
          <JointDot cx={66} cy={90} />
        </g>
      );

    case 'shrug':
      return (
        <g>
          {/* Piernas y caderas firmes de frente */}
          <line x1="99" y1="92" x2="96" y2="146" stroke={BONE} strokeWidth="7.5" strokeLinecap="round" />
          <line x1="121" y1="92" x2="124" y2="146" stroke={BONE} strokeWidth="7.5" strokeLinecap="round" />
          {/* Torso estable */}
          <path d="M92 50 L128 50 L122 94 L98 94 Z" fill={BONE} />
          <circle cx="110" cy="30" r="8.5" fill={BONE} />
          {/* Trapecio superior + hombros y brazos elevándose */}
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhShrug' }}>
            <ActiveTarget>
              <g className="bh-m" style={{ ...animStyle, animationName: 'bhContractGlow' }}>
                <path d="M92 50 Q110 38 128 50 L122 57 Q110 49 98 57 Z" />
              </g>
            </ActiveTarget>
            <line x1="92" y1="50" x2="84" y2="96" stroke={BONE} strokeWidth="6" strokeLinecap="round" />
            <line x1="128" y1="50" x2="136" y2="96" stroke={BONE} strokeWidth="6" strokeLinecap="round" />
            <JointDot cx={92} cy={50} />
            <JointDot cx={128} cy={50} />
            {equipmentProp === 'dumbbell' ? (
              <g>
                <rect x="75" y="94" width="16" height="8" rx="2.5" fill={PROP_FILL} stroke={JOINT} strokeWidth="0.9" />
                <rect x="129" y="94" width="16" height="8" rx="2.5" fill={PROP_FILL} stroke={JOINT} strokeWidth="0.9" />
              </g>
            ) : (
              renderPropBar(76, 98, 144, 98, equipmentProp === 'bodyweight' ? 'barbell' : equipmentProp)
            )}
          </g>
        </g>
      );

    case 'cardio':
      return (
        <g>
          {/* Base sutil de caminadora / elíptica */}
          <rect x="52" y="141" width="116" height="7" rx="3" fill={BENCH_FILL} stroke={BENCH_STROKE} />
          <line x1="146" y1="74" x2="154" y2="141" stroke={BENCH_STROKE} strokeWidth="4.5" strokeLinecap="round" />
          <line x1="138" y1="74" x2="152" y2="70" stroke={PROP_FILL} strokeWidth="4.5" strokeLinecap="round" />
          {/* Pierna trasera */}
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhCardioLegL', transformOrigin: '104px 92px' }}>
            <line x1="104" y1="92" x2="100" y2="118" stroke="#a1a1aa" strokeWidth="7" strokeLinecap="round" />
            <line x1="100" y1="118" x2="94" y2="139" stroke="#a1a1aa" strokeWidth="6" strokeLinecap="round" />
          </g>
          {/* Pierna delantera activa */}
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhCardioLegR', transformOrigin: '104px 92px' }}>
            <line x1="104" y1="92" x2="108" y2="118" stroke={BONE} strokeWidth="7.5" strokeLinecap="round" />
            <line x1="108" y1="118" x2="104" y2="139" stroke={BONE} strokeWidth="6.5" strokeLinecap="round" />
            <ActiveTarget>
              <g className="bh-m" style={{ ...animStyle, animationName: 'bhContractGlow' }}>
                <ellipse cx="106" cy="108" rx="5.5" ry="11" />
              </g>
            </ActiveTarget>
            <JointDot cx={108} cy={118} r={2.8} />
          </g>
          {/* Torso ligeramente inclinado al frente */}
          <line x1="104" y1="92" x2="114" y2="54" stroke={BONE} strokeWidth="10" strokeLinecap="round" />
          <circle cx="117" cy="39" r="8" fill={BONE} />
          {/* Brazos alternando ritmo */}
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhCardioArmL', transformOrigin: '112px 58px' }}>
            <line x1="112" y1="58" x2="124" y2="80" stroke="#a1a1aa" strokeWidth="5.2" strokeLinecap="round" />
          </g>
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhCardioArmR', transformOrigin: '112px 58px' }}>
            <line x1="112" y1="58" x2="128" y2="78" stroke={BONE} strokeWidth="5.6" strokeLinecap="round" />
            <JointDot cx={112} cy={58} />
          </g>
          <JointDot cx={104} cy={92} />
        </g>
      );

    case 'core_crunch':
    default:
      return (
        <g>
          {/* Colchoneta */}
          <rect x="44" y="138" width="132" height="6" rx="3" fill={BENCH_FILL} stroke={BENCH_STROKE} />
          {/* Piernas flexionadas fijas */}
          <line x1="108" y1="132" x2="132" y2="106" stroke={BONE} strokeWidth="8" strokeLinecap="round" />
          <line x1="132" y1="106" x2="148" y2="136" stroke={BONE} strokeWidth="7" strokeLinecap="round" />
          <JointDot cx={132} cy={106} />
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhCrunch', transformOrigin: '108px 132px' }}>
            <line x1="108" y1="132" x2="66" y2="124" stroke={BONE} strokeWidth="10" strokeLinecap="round" />
            <circle cx="56" cy="120" r="8" fill={BONE} />
            <ActiveTarget>
              <ellipse cx="92" cy="125" rx="12" ry="5" transform="rotate(10 92 125)" />
            </ActiveTarget>
          </g>
          <JointDot cx={108} cy={132} />
        </g>
      );
  }
}

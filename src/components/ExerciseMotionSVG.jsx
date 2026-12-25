import React, { useMemo, useState } from 'react';
import { resolveExerciseMotion } from '../utils/exerciseMotionCatalog';

const BONE = '#d4d4d8';
const JOINT = '#fafafa';
const PROP_FILL = '#71717a';
const BENCH_FILL = '#27272a';
const BENCH_STROKE = '#3f3f46';

/**
 * Motor visual white-label de animaciones biomecánicas 2D en SVG (60 FPS GPU).
 * Hereda el color de acento del gimnasio activo mediante `var(--bh-accent, #ef4444)`.
 */
export default function ExerciseMotionSVG({
  exercise,
  archetype: archetypeOverride,
  equipmentProp: equipmentOverride,
  mediaUrl: mediaUrlOverride,
  paused: pausedProp,
  onTogglePause,
  className = '',
}) {
  const [internalPaused, setInternalPaused] = useState(false);
  const [failedMediaUrl, setFailedMediaUrl] = useState('');

  const resolved = useMemo(() => resolveExerciseMotion(exercise), [exercise]);
  const archetype = archetypeOverride || resolved.archetype || 'bicep_curl';
  const equipmentProp = equipmentOverride || resolved.equipmentProp || 'machine';
  const activeZone = resolved.activeZone || 'Músculo';
  const tempoLabel = resolved.tempoLabel || 'Baja 2s · Sube 1s';
  const rawMediaUrl = mediaUrlOverride !== undefined ? mediaUrlOverride : resolved.mediaUrl;
  const showMedia = Boolean(rawMediaUrl && rawMediaUrl !== failedMediaUrl);
  const isPaused = typeof pausedProp === 'boolean' ? pausedProp : internalPaused;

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

  const eqBadgeLabel =
    equipmentProp === 'barbell'
      ? 'Barra'
      : equipmentProp === 'dumbbell'
      ? 'Mancuernas'
      : equipmentProp === 'cable'
      ? 'Polea'
      : equipmentProp === 'bodyweight'
      ? 'Corporal'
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
        className="relative z-10 w-full h-full"
        aria-hidden="true"
      >
        <defs>
          <filter id="bhMotionGlow" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="2.6" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <style>{`
            @keyframes bhBenchArm { 0%,100%{transform:translate(0,0)} 50%{transform:translate(0,-24px)} }
            @keyframes bhBenchForearm { 0%,100%{transform:rotate(-24deg)} 50%{transform:rotate(0deg)} }
            @keyframes bhFlyL { 0%,100%{transform:rotate(-38deg)} 50%{transform:rotate(12deg)} }
            @keyframes bhFlyR { 0%,100%{transform:rotate(38deg)} 50%{transform:rotate(-12deg)} }
            @keyframes bhOhpBar { 0%,100%{transform:translate(0,0)} 50%{transform:translate(0,-28px)} }
            @keyframes bhLatL { 0%,100%{transform:rotate(12deg)} 50%{transform:rotate(82deg)} }
            @keyframes bhLatR { 0%,100%{transform:rotate(-12deg)} 50%{transform:rotate(-82deg)} }
            @keyframes bhPulldownBar { 0%,100%{transform:translate(0,0)} 50%{transform:translate(0,32px)} }
            @keyframes bhRowArm { 0%,100%{transform:translate(0,0)} 50%{transform:translate(-26px,0)} }
            @keyframes bhRowTorso { 0%,100%{transform:rotate(8deg)} 50%{transform:rotate(-4deg)} }
            @keyframes bhCurl { 0%,100%{transform:rotate(8deg)} 50%{transform:rotate(-108deg)} }
            @keyframes bhTri { 0%,100%{transform:rotate(-10deg)} 50%{transform:rotate(64deg)} }
            @keyframes bhSquatHip { 0%,100%{transform:translate(0,0)} 50%{transform:translate(0,26px)} }
            @keyframes bhSquatThigh { 0%,100%{transform:rotate(0deg)} 50%{transform:rotate(-54deg)} }
            @keyframes bhSquatShin { 0%,100%{transform:rotate(0deg)} 50%{transform:rotate(18deg)} }
            @keyframes bhHingeTorso { 0%,100%{transform:rotate(0deg)} 50%{transform:rotate(58deg)} }
            @keyframes bhHingeArm { 0%,100%{transform:translate(0,0)} 50%{transform:translate(10px,22px)} }
            @keyframes bhThrustHip { 0%,100%{transform:translate(0,18px) rotate(18deg)} 50%{transform:translate(0,0px) rotate(0deg)} }
            @keyframes bhLegExt { 0%,100%{transform:rotate(2deg)} 50%{transform:rotate(-78deg)} }
            @keyframes bhLegCurl { 0%,100%{transform:rotate(0deg)} 50%{transform:rotate(-86deg)} }
            @keyframes bhAbduct { 0%,100%{transform:rotate(0deg)} 50%{transform:rotate(32deg)} }
            @keyframes bhCalfRise { 0%,100%{transform:translate(0,0)} 50%{transform:translate(0,-14px)} }
            @keyframes bhCrunch { 0%,100%{transform:rotate(0deg)} 50%{transform:rotate(-34deg)} }
            @keyframes bhPulse { 0%,100%{opacity:0.75} 50%{opacity:1} }
            .bh-m { animation-duration: 2.8s; animation-timing-function: ease-in-out; animation-iteration-count: infinite; }
          `}</style>
        </defs>

        {/* Piso sutil de referencia */}
        <line x1="20" y1="150" x2="200" y2="150" stroke="#27272a" strokeWidth="2" strokeLinecap="round" />

        {renderArchetypeRig(archetype, equipmentProp, animStyle)}
      </svg>

      {/* Badges discretos: Zona muscular + equipo + ritmo */}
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

      <div className="pointer-events-none absolute bottom-2 left-2.5 right-2.5 z-20 flex items-center justify-between gap-2">
        <span className="rounded-full border border-white/10 bg-black/60 px-2.5 py-0.5 text-[10px] font-semibold text-zinc-300">
          {tempoLabel}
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
      fill="var(--bh-accent, #ef4444)"
      stroke="var(--bh-accent, #ef4444)"
      filter="url(#bhMotionGlow)"
    >
      {children}
    </g>
  );
}

function JointDot({ cx, cy, r = 3.2 }) {
  return <circle cx={cx} cy={cy} r={r} fill={JOINT} stroke="#18181b" strokeWidth="1.2" />;
}

function renderPropBar(x1, y1, x2, y2, equipmentProp) {
  if (equipmentProp === 'bodyweight') return null;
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

function renderArchetypeRig(archetype, equipmentProp, animStyle) {
  switch (archetype) {
    case 'bench_press':
      return (
        <g>
          {/* Banco */}
          <rect x="46" y="108" width="108" height="8" rx="3" fill={BENCH_FILL} stroke={BENCH_STROKE} />
          <line x1="64" y1="116" x2="64" y2="150" stroke={BENCH_STROKE} strokeWidth="4" />
          <line x1="138" y1="116" x2="138" y2="150" stroke={BENCH_STROKE} strokeWidth="4" />
          {/* Cuerpo acostado */}
          <circle cx="62" cy="96" r="8.5" fill={BONE} />
          <line x1="74" y1="100" x2="128" y2="100" stroke={BONE} strokeWidth="10" strokeLinecap="round" />
          <line x1="128" y1="102" x2="154" y2="112" stroke={BONE} strokeWidth="7" strokeLinecap="round" />
          <line x1="154" y1="112" x2="158" y2="148" stroke={BONE} strokeWidth="6" strokeLinecap="round" />
          <ActiveTarget>
            <ellipse cx="86" cy="96" rx="12" ry="5.5" />
          </ActiveTarget>
          {/* Brazo + barra subiendo/bajando */}
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhBenchArm' }}>
            <line x1="86" y1="98" x2="86" y2="70" stroke={BONE} strokeWidth="6" strokeLinecap="round" />
            {renderPropBar(70, 68, 102, 68, equipmentProp)}
            <JointDot cx={86} cy={70} />
          </g>
          <JointDot cx={86} cy={98} />
        </g>
      );

    case 'chest_fly':
      return (
        <g>
          {/* Respaldo */}
          <rect x="94" y="42" width="32" height="72" rx="8" fill={BENCH_FILL} stroke={BENCH_STROKE} />
          <circle cx="110" cy="40" r="8.5" fill={BONE} />
          <rect x="98" y="52" width="24" height="44" rx="8" fill={BONE} />
          <ActiveTarget>
            <path d="M98 56 Q105 54 109 59 L109 70 Q101 71 98 66 Z" />
            <path d="M122 56 Q115 54 111 59 L111 70 Q119 71 122 66 Z" />
          </ActiveTarget>
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhFlyL', transformOrigin: '96px 58px' }}>
            <line x1="96" y1="58" x2="62" y2="72" stroke={BONE} strokeWidth="5.5" strokeLinecap="round" />
            <circle cx="62" cy="72" r="4" fill={PROP_FILL} />
          </g>
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhFlyR', transformOrigin: '124px 58px' }}>
            <line x1="124" y1="58" x2="158" y2="72" stroke={BONE} strokeWidth="5.5" strokeLinecap="round" />
            <circle cx="158" cy="72" r="4" fill={PROP_FILL} />
          </g>
          <JointDot cx={96} cy={58} />
          <JointDot cx={124} cy={58} />
        </g>
      );

    case 'overhead_press':
      return (
        <g>
          <circle cx="110" cy="54" r="8.5" fill={BONE} />
          <rect x="98" y="66" width="24" height="44" rx="8" fill={BONE} />
          <line x1="103" y1="110" x2="98" y2="148" stroke={BONE} strokeWidth="7" strokeLinecap="round" />
          <line x1="117" y1="110" x2="122" y2="148" stroke={BONE} strokeWidth="7" strokeLinecap="round" />
          <ActiveTarget>
            <ellipse cx="95" cy="70" rx="6" ry="5.5" />
            <ellipse cx="125" cy="70" rx="6" ry="5.5" />
          </ActiveTarget>
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhOhpBar' }}>
            <line x1="94" y1="70" x2="82" y2="56" stroke={BONE} strokeWidth="5.5" strokeLinecap="round" />
            <line x1="126" y1="70" x2="138" y2="56" stroke={BONE} strokeWidth="5.5" strokeLinecap="round" />
            {renderPropBar(74, 54, 146, 54, equipmentProp)}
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
            <ellipse cx="94" cy="54" rx="6.5" ry="5" />
            <ellipse cx="126" cy="54" rx="6.5" ry="5" />
          </ActiveTarget>
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhLatL', transformOrigin: '94px 54px' }}>
            <line x1="94" y1="54" x2="94" y2="96" stroke={BONE} strokeWidth="5.5" strokeLinecap="round" />
            <rect x="89" y="94" width="10" height="7" rx="2" fill={PROP_FILL} />
          </g>
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhLatR', transformOrigin: '126px 54px' }}>
            <line x1="126" y1="54" x2="126" y2="96" stroke={BONE} strokeWidth="5.5" strokeLinecap="round" />
            <rect x="121" y="94" width="10" height="7" rx="2" fill={PROP_FILL} />
          </g>
          <JointDot cx={94} cy={54} />
          <JointDot cx={126} cy={54} />
        </g>
      );

    case 'lat_pulldown':
      return (
        <g>
          {/* Marco polea */}
          <line x1="110" y1="12" x2="110" y2="28" stroke="#52525b" strokeWidth="2.5" strokeDasharray="3 2" />
          <rect x="86" y="114" width="48" height="8" rx="3" fill={BENCH_FILL} stroke={BENCH_STROKE} />
          <line x1="110" y1="122" x2="110" y2="150" stroke={BENCH_STROKE} strokeWidth="4" />
          {/* Cuerpo */}
          <circle cx="110" cy="64" r="8" fill={BONE} />
          <path d="M95 74 L125 74 L120 114 L100 114 Z" fill={BONE} />
          <ActiveTarget>
            <path d="M94 76 L104 82 L102 104 L95 96 Z" />
            <path d="M126 76 L116 82 L118 104 L125 96 Z" />
          </ActiveTarget>
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhPulldownBar' }}>
            <line x1="94" y1="76" x2="80" y2="34" stroke={BONE} strokeWidth="5.5" strokeLinecap="round" />
            <line x1="126" y1="76" x2="140" y2="34" stroke={BONE} strokeWidth="5.5" strokeLinecap="round" />
            <line x1="72" y1="34" x2="148" y2="34" stroke={PROP_FILL} strokeWidth="3.5" strokeLinecap="round" />
          </g>
          <JointDot cx={94} cy={76} />
          <JointDot cx={126} cy={76} />
        </g>
      );

    case 'seated_row':
      return (
        <g>
          {/* Polea frontal + asiento */}
          <rect x="34" y="64" width="10" height="86" rx="3" fill={BENCH_FILL} stroke={BENCH_STROKE} />
          <rect x="108" y="116" width="46" height="8" rx="3" fill={BENCH_FILL} stroke={BENCH_STROKE} />
          <line x1="130" y1="124" x2="130" y2="150" stroke={BENCH_STROKE} strokeWidth="4" />
          <line x1="116" y1="116" x2="62" y2="112" stroke={BONE} strokeWidth="7" strokeLinecap="round" />
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhRowTorso', transformOrigin: '124px 112px' }}>
            <circle cx="132" cy="54" r="8" fill={BONE} />
            <line x1="124" y1="112" x2="128" y2="66" stroke={BONE} strokeWidth="10" strokeLinecap="round" />
            <ActiveTarget>
              <ellipse cx="122" cy="82" rx="6" ry="12" />
            </ActiveTarget>
          </g>
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhRowArm' }}>
            <line x1="44" y1="84" x2="96" y2="84" stroke="#71717a" strokeWidth="2.2" strokeDasharray="3 2" />
            <line x1="126" y1="74" x2="96" y2="84" stroke={BONE} strokeWidth="5.5" strokeLinecap="round" />
            <rect x="92" y="78" width="6" height="12" rx="2" fill={JOINT} />
          </g>
          <JointDot cx={126} cy={74} />
        </g>
      );

    case 'bicep_curl':
      return (
        <g>
          <circle cx="106" cy="36" r="8.5" fill={BONE} />
          <rect x="96" y="48" width="20" height="48" rx="8" fill={BONE} />
          <line x1="102" y1="96" x2="98" y2="148" stroke={BONE} strokeWidth="7" strokeLinecap="round" />
          <line x1="112" y1="96" x2="116" y2="148" stroke={BONE} strokeWidth="7" strokeLinecap="round" />
          {/* Brazo superior fijo */}
          <line x1="108" y1="54" x2="108" y2="84" stroke={BONE} strokeWidth="6.5" strokeLinecap="round" />
          <ActiveTarget>
            <ellipse cx="111" cy="69" rx="4.5" ry="9" />
          </ActiveTarget>
          {/* Antebrazo pivotando en codo (108, 84) */}
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhCurl', transformOrigin: '108px 84px' }}>
            <line x1="108" y1="84" x2="138" y2="84" stroke={BONE} strokeWidth="5.5" strokeLinecap="round" />
            {equipmentProp === 'barbell' ? (
              <rect x="134" y="76" width="8" height="16" rx="2" fill={PROP_FILL} stroke={JOINT} strokeWidth="1" />
            ) : (
              <circle cx="138" cy="84" r="5" fill={PROP_FILL} stroke={JOINT} strokeWidth="1" />
            )}
          </g>
          <JointDot cx={108} cy={54} />
          <JointDot cx={108} cy={84} />
        </g>
      );

    case 'tricep_pushdown':
      return (
        <g>
          <line x1="142" y1="16" x2="142" y2="82" stroke="#52525b" strokeWidth="2.2" strokeDasharray="3 2" />
          <circle cx="96" cy="36" r="8.5" fill={BONE} />
          <rect x="86" y="48" width="20" height="48" rx="8" fill={BONE} />
          <line x1="92" y1="96" x2="88" y2="148" stroke={BONE} strokeWidth="7" strokeLinecap="round" />
          <line x1="102" y1="96" x2="108" y2="148" stroke={BONE} strokeWidth="7" strokeLinecap="round" />
          <line x1="102" y1="54" x2="106" y2="84" stroke={BONE} strokeWidth="6.5" strokeLinecap="round" />
          <ActiveTarget>
            <ellipse cx="99" cy="69" rx="4.5" ry="9" />
          </ActiveTarget>
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhTri', transformOrigin: '106px 84px' }}>
            <line x1="106" y1="84" x2="140" y2="84" stroke={BONE} strokeWidth="5.5" strokeLinecap="round" />
            <rect x="136" y="79" width="10" height="7" rx="2" fill={PROP_FILL} stroke={JOINT} strokeWidth="0.9" />
          </g>
          <JointDot cx={102} cy={54} />
          <JointDot cx={106} cy={84} />
        </g>
      );

    case 'squat':
      return (
        <g>
          {/* Pies fijos en suelo */}
          <line x1="108" y1="148" x2="124" y2="148" stroke={BONE} strokeWidth="5" strokeLinecap="round" />
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhSquatHip' }}>
            <circle cx="106" cy="34" r="8.5" fill={BONE} />
            <line x1="102" y1="44" x2="96" y2="86" stroke={BONE} strokeWidth="10" strokeLinecap="round" />
            <line x1="100" y1="52" x2="118" y2="48" stroke={BONE} strokeWidth="5" strokeLinecap="round" />
            {renderPropBar(86, 44, 114, 44, equipmentProp)}
            <ActiveTarget>
              <ellipse cx="106" cy="102" rx="6" ry="13" transform="rotate(-12 106 102)" />
            </ActiveTarget>
          </g>
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhSquatThigh', transformOrigin: '112px 118px' }}>
            <line x1="96" y1="86" x2="116" y2="118" stroke={BONE} strokeWidth="8" strokeLinecap="round" />
            <JointDot cx={116} cy={118} />
          </g>
          <line x1="116" y1="118" x2="110" y2="148" stroke={BONE} strokeWidth="6.5" strokeLinecap="round" />
          <JointDot cx={110} cy={148} />
        </g>
      );

    case 'hinge_deadlift':
      return (
        <g>
          <line x1="102" y1="148" x2="116" y2="148" stroke={BONE} strokeWidth="5" strokeLinecap="round" />
          <line x1="106" y1="146" x2="104" y2="96" stroke={BONE} strokeWidth="8" strokeLinecap="round" />
          <ActiveTarget>
            <ellipse cx="97" cy="116" rx="5" ry="13" />
            <ellipse cx="100" cy="96" rx="7" ry="6" />
          </ActiveTarget>
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhHingeTorso', transformOrigin: '104px 96px' }}>
            <circle cx="106" cy="40" r="8.5" fill={BONE} />
            <line x1="104" y1="96" x2="104" y2="52" stroke={BONE} strokeWidth="10" strokeLinecap="round" />
            <line x1="104" y1="56" x2="112" y2="96" stroke={BONE} strokeWidth="5" strokeLinecap="round" />
            {renderPropBar(96, 98, 128, 98, equipmentProp)}
            <JointDot cx={104} cy={56} />
          </g>
          <JointDot cx={104} cy={96} />
        </g>
      );

    case 'hip_thrust':
      return (
        <g>
          {/* Banco apoyo dorsal */}
          <rect x="44" y="96" width="34" height="54" rx="5" fill={BENCH_FILL} stroke={BENCH_STROKE} />
          {/* Pantorrilla fija */}
          <line x1="138" y1="108" x2="150" y2="148" stroke={BONE} strokeWidth="7" strokeLinecap="round" />
          <line x1="146" y1="148" x2="162" y2="148" stroke={BONE} strokeWidth="5" strokeLinecap="round" />
          <circle cx="62" cy="84" r="8" fill={BONE} />
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhThrustHip', transformOrigin: '76px 96px' }}>
            <line x1="72" y1="96" x2="112" y2="96" stroke={BONE} strokeWidth="10" strokeLinecap="round" />
            <line x1="112" y1="96" x2="138" y2="108" stroke={BONE} strokeWidth="8" strokeLinecap="round" />
            <ActiveTarget>
              <ellipse cx="108" cy="96" rx="10" ry="7" />
            </ActiveTarget>
            {renderPropBar(98, 86, 118, 86, equipmentProp)}
          </g>
          <JointDot cx={138} cy={108} />
        </g>
      );

    case 'leg_extension':
      return (
        <g>
          <rect x="66" y="64" width="12" height="54" rx="4" fill={BENCH_FILL} stroke={BENCH_STROKE} />
          <rect x="68" y="106" width="44" height="10" rx="3" fill={BENCH_FILL} stroke={BENCH_STROKE} />
          <circle cx="80" cy="54" r="8" fill={BONE} />
          <line x1="78" y1="64" x2="80" y2="104" stroke={BONE} strokeWidth="10" strokeLinecap="round" />
          <line x1="80" y1="104" x2="118" y2="104" stroke={BONE} strokeWidth="8.5" strokeLinecap="round" />
          <ActiveTarget>
            <ellipse cx="99" cy="100" rx="13" ry="5" />
          </ActiveTarget>
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhLegExt', transformOrigin: '118px 104px' }}>
            <line x1="118" y1="104" x2="118" y2="144" stroke={BONE} strokeWidth="7" strokeLinecap="round" />
            <circle cx="122" cy="138" r="5" fill={PROP_FILL} stroke={JOINT} strokeWidth="0.9" />
          </g>
          <JointDot cx={118} cy={104} />
        </g>
      );

    case 'leg_curl':
      return (
        <g>
          <rect x="52" y="106" width="104" height="9" rx="4" fill={BENCH_FILL} stroke={BENCH_STROKE} />
          <line x1="70" y1="115" x2="70" y2="150" stroke={BENCH_STROKE} strokeWidth="4" />
          <line x1="138" y1="115" x2="138" y2="150" stroke={BENCH_STROKE} strokeWidth="4" />
          <circle cx="66" cy="94" r="8" fill={BONE} />
          <line x1="76" y1="98" x2="124" y2="98" stroke={BONE} strokeWidth="9.5" strokeLinecap="round" />
          <ActiveTarget>
            <ellipse cx="116" cy="93" rx="12" ry="4.5" />
          </ActiveTarget>
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhLegCurl', transformOrigin: '126px 98px' }}>
            <line x1="126" y1="98" x2="164" y2="98" stroke={BONE} strokeWidth="6.5" strokeLinecap="round" />
            <circle cx="158" cy="93" r="4.5" fill={PROP_FILL} stroke={JOINT} strokeWidth="0.9" />
          </g>
          <JointDot cx={126} cy={98} />
        </g>
      );

    case 'hip_abduction':
      return (
        <g>
          <circle cx="102" cy="36" r="8.5" fill={BONE} />
          <rect x="92" y="48" width="20" height="46" rx="8" fill={BONE} />
          <line x1="97" y1="94" x2="95" y2="148" stroke={BONE} strokeWidth="7" strokeLinecap="round" />
          <ActiveTarget>
            <ellipse cx="112" cy="94" rx="7" ry="6" />
          </ActiveTarget>
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhAbduct', transformOrigin: '108px 94px' }}>
            <line x1="108" y1="94" x2="112" y2="146" stroke={BONE} strokeWidth="7" strokeLinecap="round" />
          </g>
          <JointDot cx={108} cy={94} />
        </g>
      );

    case 'calf_raise':
      return (
        <g>
          {/* Escalón */}
          <rect x="86" y="140" width="44" height="10" rx="2" fill={BENCH_FILL} stroke={BENCH_STROKE} />
          <g className="bh-m" style={{ ...animStyle, animationName: 'bhCalfRise' }}>
            <circle cx="106" cy="32" r="8.5" fill={BONE} />
            <rect x="96" y="44" width="20" height="44" rx="8" fill={BONE} />
            <line x1="106" y1="88" x2="106" y2="140" stroke={BONE} strokeWidth="8" strokeLinecap="round" />
            <ActiveTarget>
              <ellipse cx="102" cy="118" rx="5.5" ry="10" />
            </ActiveTarget>
            {renderPropBar(86, 48, 126, 48, equipmentProp)}
          </g>
          <JointDot cx={106} cy={140} />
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

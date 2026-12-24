import React from 'react';

function resolveMuscleHighlightFlags(muscleGroup = '', exerciseName = '') {
  const raw = `${muscleGroup} ${exerciseName}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  const isChest = /pecho|pector|chest|press plano|press inclinado|aperturas|cruces|empuje/.test(raw);
  const isBack = /espalda|dorsal|back|remo|jalon|dominada|lumbar|trapecio|jale/.test(raw);
  const isShoulder = /hombro|deltoid|shoulder|elevaciones laterales|press militar|face pull/.test(raw);
  const isBiceps = /bicep|curl/.test(raw);
  const isLegContext = /pierna|cuadricep|femoral|gluteo|rodilla|cadera|pantorrilla|gemelo/.test(raw);
  const isTriceps =
    /tricep|fondo|copa|rompecraneos/.test(raw) || (/extension/.test(raw) && !isLegContext);
  const isQuads = /cuadricep|sentadilla|prensa|extension de pierna|zancada|bulgara|quad/.test(raw);
  const isPosteriorLeg = /femoral|isquio|gluteo|hip thrust|peso muerto|pantorrilla|gemelo|abductor/.test(raw);
  const isGenericLeg = /pierna|leg|lower/.test(raw) && !isQuads && !isPosteriorLeg;
  const isCore = /abdomen|abs|core|plancha|crunch|oblicuo/.test(raw);

  return {
    chest: isChest,
    back: isBack,
    shoulders: isShoulder,
    biceps: isBiceps,
    triceps: isTriceps,
    quads: isQuads || isGenericLeg,
    hamstrings: isPosteriorLeg || isGenericLeg,
    glutes: /gluteo|hip thrust|peso muerto|sentadilla|zancada|bulgara/.test(raw) || isGenericLeg,
    core: isCore,
    hasMatch:
      isChest ||
      isBack ||
      isShoulder ||
      isBiceps ||
      isTriceps ||
      isQuads ||
      isPosteriorLeg ||
      isGenericLeg ||
      isCore,
  };
}

function resolveMovementPattern(exerciseName = '', muscleGroup = '', equipmentType = '') {
  const raw = `${exerciseName} ${muscleGroup} ${equipmentType}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  if (/jalon|pulldown|dominada|polea alta/.test(raw)) return 'pulldown';
  if (/remo|row/.test(raw)) return 'row';
  if (/sentadilla|prensa|extension|desplante|pelvis|hip|femoral|gluteo|zancada|bulgara|pantorrilla|gemelo|pierna/.test(raw)) {
    return 'legs';
  }
  if (/press|banca|militar|pecho|apertura|peck|empuje/.test(raw)) return 'press';
  if (/curl|bicep|tricep|copa|fondo|lateral|elevacion/.test(raw)) return 'arms';
  return 'press';
}

function MovementLoopSvg({ pattern = 'press', neon = '#38BDF8', mini = false }) {
  const sizeCls = mini ? 'h-10 w-10' : 'h-24 sm:h-28 w-24 sm:w-28';
  return (
    <svg
      viewBox="0 0 96 96"
      className={`${sizeCls} shrink-0 select-none`}
      aria-hidden="true"
    >
      <rect x="6" y="6" width="84" height="84" rx="18" fill="#0E0F14" stroke="#222430" strokeWidth="1.2" />

      {pattern === 'pulldown' && (
        <g>
          {/* Estructura polea */}
          <line x1="22" y1="18" x2="74" y2="18" stroke="#3F3F46" strokeWidth="2.5" strokeLinecap="round" />
          <line x1="48" y1="18" x2="48" y2="30" stroke="#52525B" strokeWidth="1.5" />
          {/* Barra bajando y subiendo */}
          <g>
            <animateTransform
              attributeName="transform"
              type="translate"
              values="0 0; 0 22; 0 0"
              dur="2.1s"
              repeatCount="indefinite"
            />
            <line x1="26" y1="30" x2="70" y2="30" stroke={neon} strokeWidth="3.2" strokeLinecap="round" />
            <circle cx="32" cy="34" r="3.2" fill="#E4E4E7" />
            <circle cx="64" cy="34" r="3.2" fill="#E4E4E7" />
          </g>
          {/* Dorsal iluminado */}
          <path d="M35 54 L61 54 L56 76 L40 76 Z" fill={neon} fillOpacity="0.28" stroke={neon} strokeWidth="1.4" />
        </g>
      )}

      {pattern === 'row' && (
        <g>
          {/* Polea frontal */}
          <line x1="20" y1="22" x2="20" y2="74" stroke="#3F3F46" strokeWidth="2.5" strokeLinecap="round" />
          <line x1="20" y1="48" x2="40" y2="48" stroke="#52525B" strokeWidth="1.5" strokeDasharray="3 2" />
          {/* Maneral jalando horizontalmente */}
          <g>
            <animateTransform
              attributeName="transform"
              type="translate"
              values="0 0; 20 0; 0 0"
              dur="2s"
              repeatCount="indefinite"
            />
            <rect x="34" y="40" width="8" height="16" rx="3" fill={neon} />
            <circle cx="44" cy="48" r="3.5" fill="#E4E4E7" />
          </g>
          {/* Espalda media iluminada */}
          <rect x="64" y="34" width="12" height="32" rx="5" fill={neon} fillOpacity="0.28" stroke={neon} strokeWidth="1.4" />
        </g>
      )}

      {pattern === 'press' && (
        <g>
          {/* Banco base */}
          <rect x="26" y="66" width="44" height="7" rx="3.5" fill="#27272A" />
          {/* Pecho / Hombro iluminado */}
          <ellipse cx="48" cy="56" rx="14" ry="7" fill={neon} fillOpacity="0.25" stroke={neon} strokeWidth="1.3" />
          {/* Barra subiendo y bajando */}
          <g>
            <animateTransform
              attributeName="transform"
              type="translate"
              values="0 0; 0 -20; 0 0"
              dur="2.1s"
              repeatCount="indefinite"
            />
            <line x1="20" y1="46" x2="76" y2="46" stroke="#E4E4E7" strokeWidth="2.6" strokeLinecap="round" />
            <rect x="18" y="39" width="6" height="14" rx="2" fill={neon} />
            <rect x="72" y="39" width="6" height="14" rx="2" fill={neon} />
          </g>
        </g>
      )}

      {pattern === 'legs' && (
        <g>
          {/* Eje cadera/rodilla */}
          <circle cx="34" cy="34" r="5" fill="#27272A" stroke="#52525B" strokeWidth="1.4" />
          <line x1="34" y1="34" x2="54" y2="46" stroke={neon} strokeWidth="5" strokeLinecap="round" />
          {/* Pierna en flexión/extensión */}
          <g>
            <animateTransform
              attributeName="transform"
              type="rotate"
              values="0 54 46; -40 54 46; 0 54 46"
              dur="2.1s"
              repeatCount="indefinite"
            />
            <line x1="54" y1="46" x2="54" y2="74" stroke="#E4E4E7" strokeWidth="4.5" strokeLinecap="round" />
            <circle cx="54" cy="74" r="5" fill={neon} />
          </g>
          <circle cx="54" cy="46" r="4" fill={neon} />
        </g>
      )}

      {pattern === 'arms' && (
        <g>
          {/* Brazo superior */}
          <line x1="36" y1="26" x2="36" y2="54" stroke="#52525B" strokeWidth="5.5" strokeLinecap="round" />
          <ellipse cx="36" cy="40" rx="5" ry="10" fill={neon} fillOpacity="0.28" stroke={neon} strokeWidth="1.2" />
          {/* Antebrazo + mancuerna en flexión */}
          <g>
            <animateTransform
              attributeName="transform"
              type="rotate"
              values="0 36 54; -52 36 54; 0 36 54"
              dur="1.9s"
              repeatCount="indefinite"
            />
            <line x1="36" y1="54" x2="62" y2="54" stroke="#E4E4E7" strokeWidth="4.5" strokeLinecap="round" />
            <rect x="60" y="47" width="8" height="14" rx="2.5" fill={neon} />
          </g>
          <circle cx="36" cy="54" r="4" fill={neon} />
        </g>
      )}
    </svg>
  );
}

/**
 * Escenario visual del ejercicio activo: prioridad absoluta para video/GIF real (`animation_url`),
 * o fallback dual animado (patrón de movimiento SVG en loop + mapa muscular anatómico).
 * Soporta `mini` para miniaturas compactas en buscadores/plantillas.
 */
export default function ExerciseAnimationStage({
  exercise,
  animationUrl = '',
  muscleGroup = '',
  accentColor = '#38BDF8',
  mini = false,
  className = '',
}) {
  const cleanUrl = String(animationUrl || exercise?.animation_url || '').trim();
  const isVideo = /\.(mp4|webm)(\?|#|$)/i.test(cleanUrl);
  const exTitle = exercise?.name || exercise?.ejercicio || exercise?.exercise_name || 'Ejercicio';
  const flags = resolveMuscleHighlightFlags(
    muscleGroup || exercise?.muscle_group || '',
    exTitle
  );
  const pattern = resolveMovementPattern(
    exTitle,
    muscleGroup || exercise?.muscle_group || '',
    exercise?.equipment_type || ''
  );
  const neon = accentColor || '#38BDF8';
  const showBackPrimary = flags.back || flags.hamstrings || flags.glutes || flags.triceps;

  if (mini) {
    if (cleanUrl) {
      return (
        <div
          className={`relative w-14 h-14 rounded-xl border border-white/10 bg-[#07070A] overflow-hidden flex items-center justify-center shrink-0 ${className}`}
        >
          {isVideo ? (
            <video
              src={cleanUrl}
              autoPlay
              loop
              muted
              playsInline
              className="w-full h-full object-cover"
            />
          ) : (
            <img
              src={cleanUrl}
              alt={exTitle}
              className="w-full h-full object-cover"
              loading="lazy"
            />
          )}
          <span className="absolute bottom-0.5 right-0.5 rounded bg-black/80 px-1 py-[1px] text-[7px] font-black tracking-wider text-white">
            ▶ LOOP
          </span>
        </div>
      );
    }

    return (
      <div
        className={`relative w-14 h-14 rounded-xl border border-white/10 bg-[#07070A] overflow-hidden flex items-center justify-center shrink-0 ${className}`}
      >
        <MovementLoopSvg pattern={pattern} neon={neon} mini />
      </div>
    );
  }

  if (cleanUrl) {
    return (
      <div
        className={`relative w-full h-40 rounded-2xl border border-white/[0.08] bg-[#07070A] overflow-hidden flex items-center justify-center ${className}`}
      >
        {isVideo ? (
          <video
            src={cleanUrl}
            autoPlay
            loop
            muted
            playsInline
            className="h-40 w-full object-contain"
          />
        ) : (
          <img
            src={cleanUrl}
            alt={exTitle}
            className="h-40 w-full object-contain"
            loading="lazy"
          />
        )}
        {muscleGroup && (
          <span className="absolute top-2.5 left-2.5 rounded-full border border-white/10 bg-black/70 backdrop-blur-sm px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-zinc-200">
            {muscleGroup}
          </span>
        )}
      </div>
    );
  }

  return (
    <div
      className={`relative w-full h-40 rounded-2xl border border-white/[0.08] bg-[#07070A] overflow-hidden flex items-center justify-center gap-3 px-4 ${className}`}
    >
      {/* Resplandor sutil ambiental */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-25"
        style={{
          background: `radial-gradient(circle at 50% 45%, ${neon}33 0%, transparent 65%)`,
        }}
      />

      {muscleGroup && (
        <span className="absolute top-2.5 left-2.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-zinc-300">
          {muscleGroup}
        </span>
      )}
      <span className="absolute top-2.5 right-2.5 rounded-full border border-white/10 bg-white/[0.03] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-widest text-zinc-500">
        {showBackPrimary ? 'Posterior' : 'Frontal'}
      </span>

      <MovementLoopSvg pattern={pattern} neon={neon} />

      <svg
        viewBox="0 0 260 176"
        className="h-28 sm:h-32 w-auto select-none"
        role="img"
        aria-label={`Mapa muscular: ${muscleGroup || exTitle}`}
      >
        <defs>
          <filter id="bhNeonGlow" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="2.6" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* VISTA FRONTAL (izquierda) */}
        <g transform="translate(18, 8)">
          {/* Cabeza y cuello */}
          <circle cx="48" cy="14" r="9.5" fill="#14141A" stroke="#2D2D39" strokeWidth="1.2" />
          <rect x="43.5" y="23" width="9" height="7" rx="3" fill="#14141A" stroke="#2D2D39" strokeWidth="1.1" />
          {/* Torso base */}
          <path
            d="M28 33 Q48 28 68 33 L63 82 Q48 86 33 82 Z"
            fill="#131319"
            stroke="#2D2D39"
            strokeWidth="1.2"
          />
          {/* Brazos base */}
          <path d="M26 35 L16 60 L13 84 L21 85 L26 62 L30 43 Z" fill="#131319" stroke="#2D2D39" strokeWidth="1.1" />
          <path d="M70 35 L80 60 L83 84 L75 85 L70 62 L66 43 Z" fill="#131319" stroke="#2D2D39" strokeWidth="1.1" />
          {/* Piernas base */}
          <path d="M33 84 L46 84 L44 122 L41 156 L32 156 L30 120 Z" fill="#131319" stroke="#2D2D39" strokeWidth="1.1" />
          <path d="M50 84 L63 84 L66 120 L64 156 L55 156 L52 122 Z" fill="#131319" stroke="#2D2D39" strokeWidth="1.1" />

          {/* Hombros (Frontal) */}
          <g
            fill={flags.shoulders ? neon : '#1C1C24'}
            fillOpacity={flags.shoulders ? 0.92 : 0.7}
            filter={flags.shoulders ? 'url(#bhNeonGlow)' : undefined}
            className={flags.shoulders ? 'animate-pulse' : ''}
          >
            <ellipse cx="27" cy="36" rx="6.5" ry="5" />
            <ellipse cx="69" cy="36" rx="6.5" ry="5" />
          </g>

          {/* Pecho */}
          <g
            fill={flags.chest ? neon : '#1C1C24'}
            fillOpacity={flags.chest ? 0.92 : 0.7}
            filter={flags.chest ? 'url(#bhNeonGlow)' : undefined}
            className={flags.chest ? 'animate-pulse' : ''}
          >
            <path d="M32 36 Q40 34 47 38 L47 50 Q38 52 32 47 Z" />
            <path d="M64 36 Q56 34 49 38 L49 50 Q58 52 64 47 Z" />
          </g>

          {/* Bíceps */}
          <g
            fill={flags.biceps ? neon : '#1C1C24'}
            fillOpacity={flags.biceps ? 0.92 : 0.7}
            filter={flags.biceps ? 'url(#bhNeonGlow)' : undefined}
            className={flags.biceps ? 'animate-pulse' : ''}
          >
            <ellipse cx="23" cy="52" rx="3.4" ry="8" transform="rotate(14 23 52)" />
            <ellipse cx="73" cy="52" rx="3.4" ry="8" transform="rotate(-14 73 52)" />
          </g>

          {/* Abdomen / Core */}
          <g
            fill={flags.core || !flags.hasMatch ? neon : '#1C1C24'}
            fillOpacity={flags.core ? 0.92 : !flags.hasMatch ? 0.45 : 0.7}
            filter={flags.core ? 'url(#bhNeonGlow)' : undefined}
            className={flags.core || !flags.hasMatch ? 'animate-pulse' : ''}
          >
            <rect x="40" y="53" width="7" height="6" rx="1.5" />
            <rect x="49" y="53" width="7" height="6" rx="1.5" />
            <rect x="40" y="61" width="7" height="6" rx="1.5" />
            <rect x="49" y="61" width="7" height="6" rx="1.5" />
            <rect x="41" y="69" width="6" height="6" rx="1.5" />
            <rect x="49" y="69" width="6" height="6" rx="1.5" />
          </g>

          {/* Cuádriceps */}
          <g
            fill={flags.quads ? neon : '#1C1C24'}
            fillOpacity={flags.quads ? 0.92 : 0.7}
            filter={flags.quads ? 'url(#bhNeonGlow)' : undefined}
            className={flags.quads ? 'animate-pulse' : ''}
          >
            <path d="M33 88 L45 88 L43 119 L34 119 Z" />
            <path d="M51 88 L63 88 L62 119 L53 119 Z" />
          </g>
        </g>

        {/* Línea divisoria sutil */}
        <line x1="130" y1="22" x2="130" y2="156" stroke="#22222B" strokeDasharray="3 3" strokeWidth="1" />

        {/* VISTA POSTERIOR (derecha) */}
        <g transform="translate(146, 8)">
          {/* Cabeza y cuello */}
          <circle cx="48" cy="14" r="9.5" fill="#14141A" stroke="#2D2D39" strokeWidth="1.2" />
          <rect x="43.5" y="23" width="9" height="7" rx="3" fill="#14141A" stroke="#2D2D39" strokeWidth="1.1" />
          {/* Torso posterior */}
          <path
            d="M28 33 Q48 28 68 33 L63 82 Q48 86 33 82 Z"
            fill="#131319"
            stroke="#2D2D39"
            strokeWidth="1.2"
          />
          {/* Brazos */}
          <path d="M26 35 L16 60 L13 84 L21 85 L26 62 L30 43 Z" fill="#131319" stroke="#2D2D39" strokeWidth="1.1" />
          <path d="M70 35 L80 60 L83 84 L75 85 L70 62 L66 43 Z" fill="#131319" stroke="#2D2D39" strokeWidth="1.1" />
          {/* Piernas */}
          <path d="M33 84 L46 84 L44 122 L41 156 L32 156 L30 120 Z" fill="#131319" stroke="#2D2D39" strokeWidth="1.1" />
          <path d="M50 84 L63 84 L66 120 L64 156 L55 156 L52 122 Z" fill="#131319" stroke="#2D2D39" strokeWidth="1.1" />

          {/* Hombro posterior */}
          <g
            fill={flags.shoulders ? neon : '#1C1C24'}
            fillOpacity={flags.shoulders ? 0.92 : 0.7}
            filter={flags.shoulders ? 'url(#bhNeonGlow)' : undefined}
            className={flags.shoulders ? 'animate-pulse' : ''}
          >
            <ellipse cx="27" cy="36" rx="6" ry="4.8" />
            <ellipse cx="69" cy="36" rx="6" ry="4.8" />
          </g>

          {/* Espalda / Dorsales / Trapecio */}
          <g
            fill={flags.back ? neon : '#1C1C24'}
            fillOpacity={flags.back ? 0.92 : 0.7}
            filter={flags.back ? 'url(#bhNeonGlow)' : undefined}
            className={flags.back ? 'animate-pulse' : ''}
          >
            <path d="M40 31 L56 31 L52 44 L44 44 Z" />
            <path d="M31 39 L46 44 L44 68 L34 62 Z" />
            <path d="M65 39 L50 44 L52 68 L62 62 Z" />
          </g>

          {/* Tríceps */}
          <g
            fill={flags.triceps ? neon : '#1C1C24'}
            fillOpacity={flags.triceps ? 0.92 : 0.7}
            filter={flags.triceps ? 'url(#bhNeonGlow)' : undefined}
            className={flags.triceps ? 'animate-pulse' : ''}
          >
            <ellipse cx="22.5" cy="52" rx="3.3" ry="8" transform="rotate(14 22.5 52)" />
            <ellipse cx="73.5" cy="52" rx="3.3" ry="8" transform="rotate(-14 73.5 52)" />
          </g>

          {/* Glúteos */}
          <g
            fill={flags.glutes ? neon : '#1C1C24'}
            fillOpacity={flags.glutes ? 0.92 : 0.7}
            filter={flags.glutes ? 'url(#bhNeonGlow)' : undefined}
            className={flags.glutes ? 'animate-pulse' : ''}
          >
            <ellipse cx="40.5" cy="83" rx="6.5" ry="6.5" />
            <ellipse cx="55.5" cy="83" rx="6.5" ry="6.5" />
          </g>

          {/* Femorales */}
          <g
            fill={flags.hamstrings ? neon : '#1C1C24'}
            fillOpacity={flags.hamstrings ? 0.92 : 0.7}
            filter={flags.hamstrings ? 'url(#bhNeonGlow)' : undefined}
            className={flags.hamstrings ? 'animate-pulse' : ''}
          >
            <path d="M33 91 L45 91 L43 119 L34 119 Z" />
            <path d="M51 91 L63 91 L62 119 L53 119 Z" />
          </g>
        </g>
      </svg>
    </div>
  );
}

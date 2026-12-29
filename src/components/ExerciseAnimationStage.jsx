function resolveMuscleHighlightFlags(muscleGroup = '', exerciseName = '') {
  const raw = `${muscleGroup} ${exerciseName}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  const isChest = /pecho|pector|chest|press plano|press inclinado|aperturas|cruces|empuje/.test(raw);
  const isBack = /espalda|dorsal|back|remo|jalon|dominada|lumbar|trapecio|jale/.test(raw);
  const isShoulder = /hombro|deltoid|shoulder|elevaciones laterales|press militar|face pull/.test(raw);
  const isBiceps = /bicep/.test(raw) || (/curl/.test(raw) && !/femoral|isquio|pierna|hamstring/.test(raw));
  const isLegContext = /pierna|cuadricep|femoral|gluteo|rodilla|cadera|pantorrilla|gemelo/.test(raw);
  const isTriceps =
    /tricep|fondo|copa|rompecraneos|press cerrado/.test(raw) || (/extension/.test(raw) && !isLegContext);
  const isQuads = /cuadricep|sentadilla|prensa|extension de pierna|extension a [12] pierna|zancada|bulgara|quad/.test(raw);
  const isPosteriorLeg = /femoral|isquio|gluteo|hip thrust|peso muerto|pantorrilla|gemelo|abductor/.test(raw);
  const isGenericLeg = /pierna|leg|lower/.test(raw) && !isQuads && !isPosteriorLeg;
  const isCore = /abdomen|abs|core|plancha|crunch|oblicuo/.test(raw) || /encogimiento.*(cuerda|polea|maquina|abdom)/.test(raw);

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

function resolveBiomechCue(pattern = 'press', exerciseName = '', muscleGroup = '') {
  const hay = `${pattern} ${exerciseName} ${muscleGroup}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  if (/sentadilla|prensa|cuadricep|hack|extens.*piern|zancada|bulgara/.test(hay)) {
    return 'Controla la bajada en 2s · Empuja desde el talón sin bloquear rodillas arriba.';
  }
  if (/hip thrust|glute|femoral|isquio|peso muerto/.test(hay)) {
    return 'Controla el descenso · Sostén 1s arriba apretando fuerte el músculo objetivo.';
  }
  if (/jalon|pulldown|dominada|espalda|dorsal/.test(hay)) {
    return 'Pecho alto y hombros abajo · Lleva los codos al torso con pausa de 1s.';
  }
  if (/remo|row/.test(hay)) {
    return 'Columna neutra · Tracciona hacia el abdomen juntando escápulas al final.';
  }
  if (/curl|bicep|tricep|copa|fondo|rompecraneos/.test(hay)) {
    return 'Codos fijos sin balanceo · Baja controlado en 2s sintiendo la tensión continua.';
  }
  if (/hombro|elevacion|militar|face pull/.test(hay)) {
    return 'Controla la subida hasta la altura del hombro · Descenso lento sin impulso.';
  }
  if (/abdom|abs|core|plancha|crunch/.test(hay)) {
    return 'Exhala al contraer el abdomen · Mantén la zona lumbar estable en todo el recorrido.';
  }
  return 'Controla la bajada 2s · Pausa 1s en máxima contracción con rango completo.';
}

/**
 * Escenario visual del ejercicio activo: reproductor full-bleed 16:9 cuando hay `animation_url`,
 * o fallback anatómico limpio de 2 columnas (mapa muscular carmesí + guía biomecánica de 2 líneas).
 */
export default function ExerciseAnimationStage({
  exercise,
  animationUrl = '',
  muscleGroup = '',
  accentColor = '#E10600',
  mini = false,
  className = '',
}) {
  const cleanUrl = String(animationUrl || exercise?.animation_url || '').trim();
  const isVideo = /\.(mp4|webm)(\?|#|$)/i.test(cleanUrl);
  const exTitle = exercise?.name || exercise?.ejercicio || exercise?.exercise_name || 'Ejercicio';
  const resolvedMuscle = String(muscleGroup || exercise?.muscle_group || '').trim();
  const resolvedEquipment = String(
    exercise?.machine_name || exercise?.equipment_type || ''
  ).trim();
  const flags = resolveMuscleHighlightFlags(resolvedMuscle, exTitle);
  const pattern = resolveMovementPattern(exTitle, resolvedMuscle, resolvedEquipment);
  const neon = accentColor || '#E10600';
  const showBackPrimary = flags.back || flags.hamstrings || flags.glutes || flags.triceps;
  const quickCue = String(exercise?.cue || exercise?.notes || '').trim() ||
    resolveBiomechCue(pattern, exTitle, resolvedMuscle);

  if (mini) {
    if (cleanUrl) {
      return (
        <div
          className={`relative w-12 h-12 rounded-xl border border-white/10 bg-[#07070A] overflow-hidden flex items-center justify-center shrink-0 ${className}`}
        >
          {isVideo ? (
            <video
              src={cleanUrl}
              muted
              playsInline
              preload="metadata"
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
          <span className="absolute bottom-0.5 right-0.5 rounded bg-black/80 px-1 py-[1px] text-[7px] font-black text-white">
            ▶
          </span>
        </div>
      );
    }

    return (
      <div
        className={`relative w-12 h-12 rounded-xl border border-white/10 bg-[#0E0E14] overflow-hidden flex items-center justify-center shrink-0 ${className}`}
      >
        <span className="text-[10px] font-black uppercase tracking-tight text-zinc-400">
          {(resolvedMuscle || 'EX').slice(0, 3)}
        </span>
      </div>
    );
  }

  if (cleanUrl) {
    return (
      <div
        className={`relative w-full aspect-video max-h-56 rounded-2xl overflow-hidden bg-[#07070A]/95 border border-white/[0.08] flex items-center justify-center ${className}`}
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
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B0B0F]/90 via-transparent to-transparent"
        />
        {resolvedMuscle && (
          <span className="absolute top-2.5 left-2.5 rounded-full border border-white/10 bg-black/50 backdrop-blur-md px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-zinc-100">
            {resolvedMuscle}
          </span>
        )}
        <span className="absolute top-2.5 right-2.5 rounded-full border border-white/10 bg-black/50 backdrop-blur-md px-2.5 py-0.5 text-[9px] font-black uppercase tracking-widest text-amber-200/95">
          ▶ LOOP 3D
        </span>
      </div>
    );
  }

  return (
    <div
      className={`relative w-full min-h-[148px] rounded-2xl border border-white/[0.08] bg-[#07070A]/95 overflow-hidden grid grid-cols-[112px_1fr] items-center gap-3.5 px-3.5 py-3 ${className}`}
    >
      {/* Resplandor carmesí ambiental */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-8 top-1/2 -translate-y-1/2 h-40 w-40 rounded-full opacity-35 blur-2xl"
        style={{ background: neon }}
      />

      {/* Columna izquierda: Vista única relevante (Frontal o Posterior) */}
      <div className="relative flex flex-col items-center justify-center rounded-xl border border-white/[0.06] bg-white/[0.02] py-2 px-1">
        <svg
          viewBox="0 0 96 168"
          className="h-28 w-auto select-none"
          role="img"
          aria-label={`Mapa muscular ${showBackPrimary ? 'posterior' : 'frontal'}: ${resolvedMuscle || exTitle}`}
        >
          <defs>
            <filter id="bhCrimsonGlow" x="-35%" y="-35%" width="170%" height="170%">
              <feGaussianBlur stdDeviation="2.8" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Cabeza y cuello */}
          <circle cx="48" cy="14" r="9.5" fill="#14141A" stroke="#2D2D39" strokeWidth="1.2" />
          <rect x="43.5" y="23" width="9" height="7" rx="3" fill="#14141A" stroke="#2D2D39" strokeWidth="1.1" />
          {/* Torso */}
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

          {!showBackPrimary ? (
            <g>
              {/* Hombros Frontal */}
              <g
                fill={flags.shoulders ? neon : '#1C1C24'}
                fillOpacity={flags.shoulders ? 0.95 : 0.7}
                filter={flags.shoulders ? 'url(#bhCrimsonGlow)' : undefined}
              >
                <ellipse cx="27" cy="36" rx="6.5" ry="5" />
                <ellipse cx="69" cy="36" rx="6.5" ry="5" />
              </g>
              {/* Pecho */}
              <g
                fill={flags.chest ? neon : '#1C1C24'}
                fillOpacity={flags.chest ? 0.95 : 0.7}
                filter={flags.chest ? 'url(#bhCrimsonGlow)' : undefined}
              >
                <path d="M32 36 Q40 34 47 38 L47 50 Q38 52 32 47 Z" />
                <path d="M64 36 Q56 34 49 38 L49 50 Q58 52 64 47 Z" />
              </g>
              {/* Bíceps */}
              <g
                fill={flags.biceps ? neon : '#1C1C24'}
                fillOpacity={flags.biceps ? 0.95 : 0.7}
                filter={flags.biceps ? 'url(#bhCrimsonGlow)' : undefined}
              >
                <ellipse cx="23" cy="52" rx="3.4" ry="8" transform="rotate(14 23 52)" />
                <ellipse cx="73" cy="52" rx="3.4" ry="8" transform="rotate(-14 73 52)" />
              </g>
              {/* Core */}
              <g
                fill={flags.core || !flags.hasMatch ? neon : '#1C1C24'}
                fillOpacity={flags.core ? 0.95 : !flags.hasMatch ? 0.45 : 0.7}
                filter={flags.core ? 'url(#bhCrimsonGlow)' : undefined}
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
                fillOpacity={flags.quads ? 0.95 : 0.7}
                filter={flags.quads ? 'url(#bhCrimsonGlow)' : undefined}
              >
                <path d="M33 88 L45 88 L43 119 L34 119 Z" />
                <path d="M51 88 L63 88 L62 119 L53 119 Z" />
              </g>
            </g>
          ) : (
            <g>
              {/* Hombro posterior */}
              <g
                fill={flags.shoulders ? neon : '#1C1C24'}
                fillOpacity={flags.shoulders ? 0.95 : 0.7}
                filter={flags.shoulders ? 'url(#bhCrimsonGlow)' : undefined}
              >
                <ellipse cx="27" cy="36" rx="6" ry="4.8" />
                <ellipse cx="69" cy="36" rx="6" ry="4.8" />
              </g>
              {/* Espalda / Dorsales / Trapecio */}
              <g
                fill={flags.back ? neon : '#1C1C24'}
                fillOpacity={flags.back ? 0.95 : 0.7}
                filter={flags.back ? 'url(#bhCrimsonGlow)' : undefined}
              >
                <path d="M40 31 L56 31 L52 44 L44 44 Z" />
                <path d="M31 39 L46 44 L44 68 L34 62 Z" />
                <path d="M65 39 L50 44 L52 68 L62 62 Z" />
              </g>
              {/* Tríceps */}
              <g
                fill={flags.triceps ? neon : '#1C1C24'}
                fillOpacity={flags.triceps ? 0.95 : 0.7}
                filter={flags.triceps ? 'url(#bhCrimsonGlow)' : undefined}
              >
                <ellipse cx="22.5" cy="52" rx="3.3" ry="8" transform="rotate(14 22.5 52)" />
                <ellipse cx="73.5" cy="52" rx="3.3" ry="8" transform="rotate(-14 73.5 52)" />
              </g>
              {/* Glúteos */}
              <g
                fill={flags.glutes ? neon : '#1C1C24'}
                fillOpacity={flags.glutes ? 0.95 : 0.7}
                filter={flags.glutes ? 'url(#bhCrimsonGlow)' : undefined}
              >
                <ellipse cx="40.5" cy="83" rx="6.5" ry="6.5" />
                <ellipse cx="55.5" cy="83" rx="6.5" ry="6.5" />
              </g>
              {/* Femorales */}
              <g
                fill={flags.hamstrings ? neon : '#1C1C24'}
                fillOpacity={flags.hamstrings ? 0.95 : 0.7}
                filter={flags.hamstrings ? 'url(#bhCrimsonGlow)' : undefined}
              >
                <path d="M33 91 L45 91 L43 119 L34 119 Z" />
                <path d="M51 91 L63 91 L62 119 L53 119 Z" />
              </g>
            </g>
          )}
        </svg>
        <span className="mt-1 text-[9px] font-bold uppercase tracking-widest text-zinc-500">
          {showBackPrimary ? 'Posterior' : 'Frontal'}
        </span>
      </div>

      {/* Columna derecha: Guía técnica corta + etiquetas */}
      <div className="relative min-w-0 space-y-2 pr-1">
        <div className="flex flex-wrap items-center gap-1.5">
          {resolvedMuscle && (
            <span className="rounded-full border border-red-500/35 bg-red-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-red-200">
              {resolvedMuscle}
            </span>
          )}
          {resolvedEquipment && (
            <span className="rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-0.5 text-[10px] font-semibold text-zinc-300">
              {resolvedEquipment}
            </span>
          )}
        </div>
        <p className="text-xs font-medium text-zinc-300 leading-relaxed whitespace-normal">
          {quickCue}
        </p>
      </div>
    </div>
  );
}

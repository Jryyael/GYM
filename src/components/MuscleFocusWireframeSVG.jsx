import React from 'react';

function normalizeWireframeText(str = '') {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/**
 * Determina el enfoque visual wireframe a partir del título del día y los ejercicios activos.
 */
export function resolveMuscleFocusFromPlan(focusTitle = '', exercises = [], isRestState = false) {
  if (isRestState) return 'rest';

  const muscleCounts = new Map();
  (Array.isArray(exercises) ? exercises : []).forEach((ex) => {
    const rawMuscle = normalizeWireframeText(ex?.muscle_group || ex?.grupoMuscular || '');
    if (rawMuscle && rawMuscle !== 'general') {
      muscleCounts.set(rawMuscle, (muscleCounts.get(rawMuscle) || 0) + 1);
    }
  });

  let topMuscle = '';
  let topCount = 0;
  muscleCounts.forEach((cnt, key) => {
    if (cnt > topCount) {
      topCount = cnt;
      topMuscle = key;
    }
  });

  const combined = `${normalizeWireframeText(focusTitle)} ${topMuscle} ${normalizeWireframeText(
    (Array.isArray(exercises) ? exercises : [])
      .slice(0, 3)
      .map((ex) => ex?.name || ex?.ejercicio || '')
      .join(' ')
  )}`;

  if (/(glute|hip thrust|femoral|isquio|cuad|pierna|sentadilla|prensa|zancada|pantorrilla)/.test(combined)) {
    return 'lower';
  }
  if (/(pecho|pectoral|press banca|aperturas|pec deck|pec fly)/.test(combined)) {
    return 'chest';
  }
  if (/(espalda|dorsal|jalon|remo|pull|lat|lumbar)/.test(combined)) {
    return 'back';
  }
  if (/(bicep|tricep|brazo|hombro|deltoid|mancuerna|scott|predicador|elevacion lateral)/.test(combined)) {
    return 'arms_shoulders';
  }
  return 'full_cardio';
}

/**
 * Ilustración wireframe minimalista pintada dinámicamente con los tokens CSS de la skin activa.
 */
export default function MuscleFocusWireframeSVG({ focusKey = 'full_cardio', className = '' }) {
  const accent = 'var(--bh-accent, #DC2626)';
  const accentBright = 'var(--bh-accent-bright, #EF4444)';
  const accentGlow = 'rgba(var(--bh-accent-rgb, 220, 38, 38), 0.16)';
  const frameStroke = 'rgba(255, 255, 255, 0.34)';
  const frameMuted = 'rgba(255, 255, 255, 0.14)';

  return (
    <div
      aria-hidden="true"
      className={`relative mx-auto flex items-center justify-center w-[164px] h-[74px] select-none ${className}`}
    >
      <div
        className="pointer-events-none absolute inset-x-4 inset-y-2 rounded-full blur-xl opacity-80"
        style={{ background: accentGlow }}
      />
      <svg
        viewBox="0 0 180 84"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="relative w-full h-full overflow-visible"
      >
        {/* Piso base */}
        <line
          x1="18"
          y1="74"
          x2="162"
          y2="74"
          stroke={frameMuted}
          strokeWidth="1.5"
          strokeLinecap="round"
        />

        {focusKey === 'lower' && (
          <g>
            {/* Rack de Sentadilla / Hip Thrust con barra y discos */}
            <path
              d="M44 74V16M136 74V16M44 16H136M34 74H54M126 74H146"
              stroke={frameStroke}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Soportes J-Cup */}
            <path d="M44 36H49M136 36H131" stroke={accentBright} strokeWidth="2.2" strokeLinecap="round" />
            {/* Barra olímpica horizontal */}
            <line x1="20" y1="36" x2="160" y2="36" stroke={accentBright} strokeWidth="2.5" strokeLinecap="round" />
            {/* Discos laterales destacados con skin */}
            <rect x="26" y="21" width="7" height="30" rx="2.5" fill={accentGlow} stroke={accentBright} strokeWidth="2" />
            <rect x="35" y="25" width="5" height="22" rx="2" fill={accentGlow} stroke={accent} strokeWidth="1.8" />
            <rect x="147" y="21" width="7" height="30" rx="2.5" fill={accentGlow} stroke={accentBright} strokeWidth="2" />
            <rect x="140" y="25" width="5" height="22" rx="2" fill={accentGlow} stroke={accent} strokeWidth="1.8" />
            {/* Banco bajo / plataforma Hip Thrust */}
            <rect x="70" y="54" width="40" height="7" rx="3" stroke={frameStroke} strokeWidth="1.6" fill="rgba(255,255,255,0.03)" />
            <line x1="78" y1="61" x2="75" y2="74" stroke={frameMuted} strokeWidth="1.6" strokeLinecap="round" />
            <line x1="102" y1="61" x2="105" y2="74" stroke={frameMuted} strokeWidth="1.6" strokeLinecap="round" />
          </g>
        )}

        {focusKey === 'chest' && (
          <g>
            {/* Banco Press Banca horizontal con postes */}
            <path
              d="M52 74V26M128 74V26M42 74H62M118 74H138"
              stroke={frameStroke}
              strokeWidth="2"
              strokeLinecap="round"
            />
            {/* Colchón del banco */}
            <rect
              x="56"
              y="52"
              width="68"
              height="9"
              rx="4"
              fill="rgba(255,255,255,0.04)"
              stroke={frameStroke}
              strokeWidth="1.8"
            />
            <line x1="74" y1="61" x2="74" y2="74" stroke={frameStroke} strokeWidth="1.8" strokeLinecap="round" />
            <line x1="106" y1="61" x2="106" y2="74" stroke={frameStroke} strokeWidth="1.8" strokeLinecap="round" />
            {/* Barra sobre el banco */}
            <line x1="22" y1="28" x2="158" y2="28" stroke={accentBright} strokeWidth="2.5" strokeLinecap="round" />
            {/* Discos */}
            <rect x="28" y="13" width="7" height="30" rx="2.5" fill={accentGlow} stroke={accentBright} strokeWidth="2" />
            <rect x="37" y="17" width="5" height="22" rx="2" fill={accentGlow} stroke={accent} strokeWidth="1.8" />
            <rect x="145" y="13" width="7" height="30" rx="2.5" fill={accentGlow} stroke={accentBright} strokeWidth="2" />
            <rect x="138" y="17" width="5" height="22" rx="2" fill={accentGlow} stroke={accent} strokeWidth="1.8" />
          </g>
        )}

        {focusKey === 'back' && (
          <g>
            {/* Torre Lat Pulldown */}
            <path
              d="M58 74V14H120M52 74H126"
              stroke={frameStroke}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Stack de placas de peso */}
            <rect x="44" y="34" width="24" height="32" rx="3" fill="rgba(255,255,255,0.03)" stroke={frameStroke} strokeWidth="1.6" />
            <line x1="48" y1="42" x2="64" y2="42" stroke={frameMuted} strokeWidth="1.4" />
            <line x1="48" y1="49" x2="64" y2="49" stroke={accent} strokeWidth="1.8" />
            <line x1="48" y1="56" x2="64" y2="56" stroke={frameMuted} strokeWidth="1.4" />
            {/* Polea superior */}
            <circle cx="116" cy="18" r="4.5" stroke={accentBright} strokeWidth="1.8" fill={accentGlow} />
            {/* Cable y agarre ancho jalón al pecho */}
            <line x1="116" y1="22.5" x2="116" y2="35" stroke={accentBright} strokeWidth="1.8" strokeDasharray="2 2" />
            <path d="M90 40L100 35H132L142 40" stroke={accentBright} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
            {/* Asiento y rodillo de rodillas */}
            <rect x="102" y="55" width="28" height="7" rx="3" stroke={frameStroke} strokeWidth="1.8" fill="rgba(255,255,255,0.04)" />
            <line x1="116" y1="62" x2="116" y2="74" stroke={frameStroke} strokeWidth="1.8" strokeLinecap="round" />
            <circle cx="127" cy="48" r="3.5" stroke={frameStroke} strokeWidth="1.6" />
          </g>
        )}

        {focusKey === 'arms_shoulders' && (
          <g>
            {/* Banco Scott / Predicador + Mancuernas */}
            <path
              d="M42 74L54 44L78 30M58 74V46M82 74H40"
              stroke={frameStroke}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Almohadilla angulada del banco Scott */}
            <path d="M51 44L76 28L82 34L57 50Z" fill={accentGlow} stroke={accentBright} strokeWidth="1.8" strokeLinejoin="round" />
            {/* Asiento */}
            <rect x="34" y="54" width="22" height="6" rx="3" stroke={frameStroke} strokeWidth="1.6" />
            {/* Mancuerna hexagonal estilizada a la derecha */}
            <g>
              <line x1="110" y1="50" x2="146" y2="50" stroke={accentBright} strokeWidth="3" strokeLinecap="round" />
              <rect x="103" y="39" width="8" height="22" rx="2.5" fill={accentGlow} stroke={accentBright} strokeWidth="2" />
              <rect x="145" y="39" width="8" height="22" rx="2.5" fill={accentGlow} stroke={accentBright} strokeWidth="2" />
              {/* Segunda mancuerna inclinada */}
              <line x1="116" y1="65" x2="140" y2="65" stroke={accent} strokeWidth="2.4" strokeLinecap="round" />
              <rect x="111" y="58" width="6" height="14" rx="2" fill={accentGlow} stroke={accent} strokeWidth="1.8" />
              <rect x="139" y="58" width="6" height="14" rx="2" fill={accentGlow} stroke={accent} strokeWidth="1.8" />
            </g>
          </g>
        )}

        {focusKey === 'full_cardio' && (
          <g>
            {/* Barra olímpica con discos + Kettlebell */}
            <line x1="20" y1="54" x2="112" y2="54" stroke={accentBright} strokeWidth="2.5" strokeLinecap="round" />
            <circle cx="38" cy="54" r="16" fill={accentGlow} stroke={accentBright} strokeWidth="2" />
            <circle cx="38" cy="54" r="5" stroke={frameStroke} strokeWidth="1.6" />
            <circle cx="94" cy="54" r="16" fill={accentGlow} stroke={accentBright} strokeWidth="2" />
            <circle cx="94" cy="54" r="5" stroke={frameStroke} strokeWidth="1.6" />
            {/* Kettlebell */}
            <path d="M132 42C132 34 148 34 148 42" stroke={accentBright} strokeWidth="2.2" strokeLinecap="round" />
            <circle cx="140" cy="56" r="13" fill={accentGlow} stroke={accentBright} strokeWidth="2" />
            <line x1="133" y1="69" x2="147" y2="69" stroke={frameStroke} strokeWidth="2" strokeLinecap="round" />
          </g>
        )}

        {focusKey === 'rest' && (
          <g>
            {/* Pulso sereno de recuperación */}
            <circle cx="90" cy="40" r="22" fill={accentGlow} stroke={accentBright} strokeWidth="1.8" strokeDasharray="4 4" />
            <path
              d="M52 44H74L81 30L89 52L96 36L102 44H128"
              stroke={accentBright}
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        )}
      </svg>
    </div>
  );
}

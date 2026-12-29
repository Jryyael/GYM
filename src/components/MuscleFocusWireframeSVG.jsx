import React, { useId } from 'react';

function normalizeWireframeText(str = '') {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/**
 * Determina el enfoque visual 3D isométrico a partir del título del día y los ejercicios activos.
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
 * Ilustración wireframe 3D isométrica con plano de piso cuadriculado y brillo neón en color de la skin activa.
 */
export default function MuscleFocusWireframeSVG({ focusKey = 'full_cardio', className = '' }) {
  const uid = useId().replace(/:/g, '');
  const neonFilterId = `bh-iso-neon-${uid}`;
  const floorGlowId = `bh-iso-floor-${uid}`;

  const accent = 'var(--bh-accent, #DC2626)';
  const accentBright = 'var(--bh-accent-bright, #EF4444)';
  const accentSoft = 'rgba(var(--bh-accent-rgb, 220, 38, 38), 0.16)';
  const accentDeep = 'rgba(var(--bh-accent-rgb, 220, 38, 38), 0.08)';
  const frameMain = 'rgba(255, 255, 255, 0.56)';
  const frameSide = 'rgba(255, 255, 255, 0.26)';
  const gridStroke = 'rgba(255, 255, 255, 0.09)';

  return (
    <div
      aria-hidden="true"
      className={`relative select-none flex items-center justify-center w-[140px] h-[126px] sm:w-[154px] sm:h-[136px] ${className}`}
    >
      <svg
        viewBox="0 0 180 160"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full overflow-visible"
      >
        <defs>
          <filter id={neonFilterId} x="-35%" y="-35%" width="170%" height="170%">
            <feDropShadow
              dx="0"
              dy="0"
              stdDeviation="2.6"
              floodColor={accentBright}
              floodOpacity="0.72"
            />
          </filter>
          <radialGradient id={floorGlowId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={accentBright} stopOpacity="0.32" />
            <stop offset="70%" stopColor={accent} stopOpacity="0.09" />
            <stop offset="100%" stopColor={accent} stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Piso isométrico 3D cuadriculado en perspectiva */}
        <g>
          <ellipse cx="90" cy="124" rx="58" ry="20" fill={`url(#${floorGlowId})`} />
          <path
            d="M90 96 L158 123 L90 150 L22 123 Z"
            fill="rgba(255,255,255,0.015)"
            stroke="rgba(var(--bh-accent-rgb, 220, 38, 38), 0.26)"
            strokeWidth="1"
          />
          {/* Líneas de cuadrícula paralelas X/Y en perspectiva 30° */}
          <line x1="39" y1="116.25" x2="107" y2="143.25" stroke={gridStroke} strokeWidth="0.9" />
          <line x1="56" y1="109.5" x2="124" y2="136.5" stroke={gridStroke} strokeWidth="0.9" />
          <line x1="73" y1="102.75" x2="141" y2="129.75" stroke={gridStroke} strokeWidth="0.9" />
          <line x1="141" y1="116.25" x2="73" y2="143.25" stroke={gridStroke} strokeWidth="0.9" />
          <line x1="124" y1="109.5" x2="56" y2="136.5" stroke={gridStroke} strokeWidth="0.9" />
          <line x1="107" y1="102.75" x2="39" y2="129.75" stroke={gridStroke} strokeWidth="0.9" />
        </g>

        {focusKey === 'chest' && (
          <g>
            {/* Base del banco y soportes traseros en 3D isométrico */}
            <path d="M54 128 L124 100" stroke={frameSide} strokeWidth="2.2" strokeLinecap="round" />
            <path d="M62 126 V108 M112 106 V88" stroke={frameMain} strokeWidth="2" strokeLinecap="round" />
            {/* Torres verticales J-Cup */}
            <path d="M98 112 V54 M126 101 V44" stroke={frameMain} strokeWidth="2.2" strokeLinecap="round" />
            <path d="M94 59 H102 M122 49 H130" stroke={accentBright} strokeWidth="2.2" strokeLinecap="round" />
            {/* Colchón del banco con extrusión 3D */}
            <polygon
              points="46,105 112,79 124,84 58,110"
              fill={accentDeep}
              stroke={frameMain}
              strokeWidth="1.7"
              strokeLinejoin="round"
            />
            <polygon
              points="46,105 58,110 58,117 46,112"
              fill="rgba(255,255,255,0.06)"
              stroke={frameSide}
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
            <polygon
              points="58,110 124,84 124,91 58,117"
              fill="rgba(255,255,255,0.04)"
              stroke={frameSide}
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
            {/* Barra olímpica en perspectiva + Discos 3D con relieve */}
            <g filter={`url(#${neonFilterId})`}>
              <line x1="42" y1="77" x2="148" y2="35" stroke={accentBright} strokeWidth="2.6" strokeLinecap="round" />
              {/* Disco izquierdo 3D */}
              <ellipse cx="48" cy="74" rx="8" ry="15" transform="rotate(-14 48 74)" fill={accentSoft} stroke={accent} strokeWidth="1.8" />
              <ellipse cx="53" cy="72" rx="8" ry="15" transform="rotate(-14 53 72)" fill="rgba(11,12,16,0.72)" stroke={accentBright} strokeWidth="2" />
              <ellipse cx="53" cy="72" rx="2.5" ry="4.5" transform="rotate(-14 53 72)" stroke={frameMain} strokeWidth="1.3" />
              {/* Disco derecho 3D */}
              <ellipse cx="142" cy="37" rx="8" ry="15" transform="rotate(-14 142 37)" fill={accentSoft} stroke={accent} strokeWidth="1.8" />
              <ellipse cx="137" cy="39" rx="8" ry="15" transform="rotate(-14 137 39)" fill="rgba(11,12,16,0.72)" stroke={accentBright} strokeWidth="2" />
              <ellipse cx="137" cy="39" rx="2.5" ry="4.5" transform="rotate(-14 137 39)" stroke={frameMain} strokeWidth="1.3" />
            </g>
          </g>
        )}

        {focusKey === 'lower' && (
          <g>
            {/* Estructura 3D isométrica de Prensa Inclinada 45° / Hip Thrust */}
            <path
              d="M44 121 L118 92 L134 99 L60 128 Z"
              fill="rgba(255,255,255,0.03)"
              stroke={frameSide}
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
            {/* Rieles inclinados 45° en perspectiva */}
            <line x1="60" y1="112" x2="118" y2="42" stroke={frameMain} strokeWidth="2.1" strokeLinecap="round" />
            <line x1="76" y1="118" x2="134" y2="48" stroke={frameMain} strokeWidth="2.1" strokeLinecap="round" />
            {/* Respaldo angulado 3D */}
            <polygon
              points="45,108 62,82 78,89 61,115"
              fill={accentDeep}
              stroke={frameMain}
              strokeWidth="1.7"
              strokeLinejoin="round"
            />
            <polygon
              points="61,115 78,89 78,96 61,122"
              fill="rgba(255,255,255,0.04)"
              stroke={frameSide}
              strokeWidth="1.3"
              strokeLinejoin="round"
            />
            {/* Plataforma inclinada + Discos laterales con neón */}
            <g filter={`url(#${neonFilterId})`}>
              <polygon
                points="100,40 138,55 126,75 88,60"
                fill={accentSoft}
                stroke={accentBright}
                strokeWidth="2.1"
                strokeLinejoin="round"
              />
              <line x1="99" y1="53" x2="127" y2="64" stroke={accentBright} strokeWidth="1.4" strokeOpacity="0.7" />
              {/* Cuerno de carga y discos 3D */}
              <line x1="86" y1="74" x2="138" y2="54" stroke={accentBright} strokeWidth="2" strokeLinecap="round" />
              <ellipse cx="83" cy="75" rx="7" ry="13" transform="rotate(-15 83 75)" fill={accentSoft} stroke={accentBright} strokeWidth="2" />
              <ellipse cx="141" cy="53" rx="7" ry="13" transform="rotate(-15 141 53)" fill={accentSoft} stroke={accentBright} strokeWidth="2" />
            </g>
          </g>
        )}

        {focusKey === 'back' && (
          <g>
            {/* Torre Lat Pulldown 3D isométrica */}
            <path d="M54 124 L54 34 L106 54 L106 38" stroke={frameMain} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M68 118 L68 28 L120 48" stroke={frameSide} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            <line x1="54" y1="34" x2="68" y2="28" stroke={frameMain} strokeWidth="2" strokeLinecap="round" />
            <line x1="106" y1="54" x2="120" y2="48" stroke={frameMain} strokeWidth="2" strokeLinecap="round" />

            {/* Columna de placas 3D extruida */}
            <polygon points="48,66 64,72 64,118 48,112" fill="rgba(255,255,255,0.04)" stroke={frameMain} strokeWidth="1.6" strokeLinejoin="round" />
            <polygon points="64,72 76,66 76,112 64,118" fill="rgba(255,255,255,0.02)" stroke={frameSide} strokeWidth="1.5" strokeLinejoin="round" />
            <polygon points="48,66 60,60 76,66 64,72" fill={accentDeep} stroke={frameMain} strokeWidth="1.5" strokeLinejoin="round" />
            {/* Pin selector en color skin */}
            <line x1="50" y1="90" x2="62" y2="95" stroke={accentBright} strokeWidth="2.2" strokeLinecap="round" />

            {/* Asiento isométrico y soporte */}
            <line x1="112" y1="126" x2="112" y2="102" stroke={frameMain} strokeWidth="2" strokeLinecap="round" />
            <polygon
              points="96,101 114,93 130,99 112,107"
              fill={accentDeep}
              stroke={frameMain}
              strokeWidth="1.7"
              strokeLinejoin="round"
            />
            <polygon
              points="96,101 112,107 112,113 96,107"
              fill="rgba(255,255,255,0.04)"
              stroke={frameSide}
              strokeWidth="1.3"
              strokeLinejoin="round"
            />

            {/* Polea superior, cable y agarre ancho neón */}
            <g filter={`url(#${neonFilterId})`}>
              <ellipse cx="113" cy="52" rx="5.5" ry="6.5" fill={accentSoft} stroke={accentBright} strokeWidth="1.9" />
              <line x1="113" y1="58" x2="113" y2="73" stroke={accentBright} strokeWidth="1.9" strokeDasharray="2.5 2" />
              <path d="M88 83 L98 73 L128 73 L138 83" stroke={accentBright} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
            </g>
          </g>
        )}

        {focusKey === 'arms_shoulders' && (
          <g>
            {/* Banco Scott 3D isométrico */}
            <path d="M44 122 L62 114 L62 84 M82 112 L82 68" stroke={frameMain} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            <line x1="56" y1="128" x2="88" y2="114" stroke={frameSide} strokeWidth="1.9" strokeLinecap="round" />
            {/* Asiento */}
            <polygon points="38,94 56,86 70,92 52,100" fill="rgba(255,255,255,0.04)" stroke={frameMain} strokeWidth="1.6" strokeLinejoin="round" />
            {/* Almohadilla angulada Scott con brillo */}
            <g filter={`url(#${neonFilterId})`}>
              <polygon points="62,64 90,50 100,66 72,80" fill={accentSoft} stroke={accentBright} strokeWidth="2" strokeLinejoin="round" />
              <polygon points="72,80 100,66 105,69 77,83" fill={accentDeep} stroke={accent} strokeWidth="1.4" strokeLinejoin="round" />
            </g>
            {/* Par de mancuernas hexagonales 3D sobre el piso */}
            <g filter={`url(#${neonFilterId})`}>
              <line x1="100" y1="108" x2="132" y2="95" stroke={accentBright} strokeWidth="2.8" strokeLinecap="round" />
              <polygon points="94,104 102,100 106,108 102,116 94,116 90,109" fill={accentSoft} stroke={accentBright} strokeWidth="1.8" strokeLinejoin="round" />
              <polygon points="128,90 136,86 140,94 136,102 128,102 124,95" fill={accentSoft} stroke={accentBright} strokeWidth="1.8" strokeLinejoin="round" />

              <line x1="112" y1="122" x2="142" y2="110" stroke={accent} strokeWidth="2.4" strokeLinecap="round" />
              <polygon points="107,118 114,115 117,122 114,128 107,128 104,122" fill={accentDeep} stroke={accent} strokeWidth="1.6" strokeLinejoin="round" />
              <polygon points="138,105 145,102 148,109 145,115 138,115 135,109" fill={accentDeep} stroke={accent} strokeWidth="1.6" strokeLinejoin="round" />
            </g>
          </g>
        )}

        {focusKey === 'full_cardio' && (
          <g>
            {/* Power Rack 3D isométrico */}
            <path d="M52 118 V44 L98 25 V99" stroke={frameSide} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M78 129 V55 L124 36 V110" stroke={frameMain} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            <line x1="52" y1="44" x2="78" y2="55" stroke={frameMain} strokeWidth="2" strokeLinecap="round" />
            <line x1="98" y1="25" x2="124" y2="36" stroke={frameMain} strokeWidth="2" strokeLinecap="round" />
            {/* Barra olímpica cargada + Kettlebell 3D neón */}
            <g filter={`url(#${neonFilterId})`}>
              <line x1="40" y1="84" x2="138" y2="44" stroke={accentBright} strokeWidth="2.4" strokeLinecap="round" />
              <ellipse cx="46" cy="81" rx="7" ry="13" transform="rotate(-14 46 81)" fill={accentSoft} stroke={accentBright} strokeWidth="1.9" />
              <ellipse cx="132" cy="47" rx="7" ry="13" transform="rotate(-14 132 47)" fill={accentSoft} stroke={accentBright} strokeWidth="1.9" />
              {/* Kettlebell */}
              <path d="M116 99 C116 91 128 91 128 99" stroke={accentBright} strokeWidth="2.1" strokeLinecap="round" />
              <ellipse cx="122" cy="111" rx="11" ry="11" fill={accentSoft} stroke={accentBright} strokeWidth="2" />
            </g>
          </g>
        )}

        {focusKey === 'rest' && (
          <g>
            {/* Plataforma de descanso + pulso luminoso 3D */}
            <polygon
              points="90,82 126,96 90,111 54,96"
              fill={accentDeep}
              stroke={frameMain}
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
            <g filter={`url(#${neonFilterId})`}>
              <ellipse cx="90" cy="64" rx="26" ry="18" fill={accentSoft} stroke={accentBright} strokeWidth="1.8" strokeDasharray="4 3" />
              <path
                d="M58 66 H75 L82 52 L90 76 L98 58 L104 66 H122"
                stroke={accentBright}
                strokeWidth="2.3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </g>
          </g>
        )}
      </svg>
    </div>
  );
}

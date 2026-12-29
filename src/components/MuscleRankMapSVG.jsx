import React, { useId } from 'react';

function resolveRankMetalPalette(tierId = 'unranked') {
  const id = String(tierId || 'unranked').toLowerCase();
  if (id.startsWith('diamond')) {
    return {
      key: 'diamond',
      c1: '#E9D5FF',
      c2: '#A855F7',
      c3: '#38BDF8',
      stroke: '#F3E8FF',
      glow: 'rgba(168, 85, 247, 0.55)',
      ranked: true,
    };
  }
  if (id.startsWith('platinum')) {
    return {
      key: 'platinum',
      c1: '#E0F2FE',
      c2: '#38BDF8',
      c3: '#0284C7',
      stroke: '#BAE6FD',
      glow: 'rgba(56, 189, 248, 0.5)',
      ranked: true,
    };
  }
  if (id.startsWith('gold')) {
    return {
      key: 'gold',
      c1: '#FEF08A',
      c2: '#FACC15',
      c3: '#B45309',
      stroke: '#FEF9C3',
      glow: 'rgba(250, 204, 21, 0.52)',
      ranked: true,
    };
  }
  if (id.startsWith('silver')) {
    return {
      key: 'silver',
      c1: '#F8FAFC',
      c2: '#CBD5E1',
      c3: '#64748B',
      stroke: '#F1F5F9',
      glow: 'rgba(226, 232, 240, 0.42)',
      ranked: true,
    };
  }
  if (id.startsWith('bronze')) {
    return {
      key: 'bronze',
      c1: '#FED7AA',
      c2: '#F97316',
      c3: '#9A3412',
      stroke: '#FFEDD5',
      glow: 'rgba(249, 115, 22, 0.48)',
      ranked: true,
    };
  }
  return {
    key: 'unranked',
    c1: '#2A2D39',
    c2: '#1D1F28',
    c3: '#14151C',
    stroke: 'rgba(255,255,255,0.16)',
    glow: 'rgba(255,255,255,0.22)',
    ranked: false,
  };
}

const PALETTE_GRADIENT_SPECS = [
  { key: 'diamond', c1: '#E9D5FF', c2: '#A855F7', c3: '#38BDF8' },
  { key: 'platinum', c1: '#E0F2FE', c2: '#38BDF8', c3: '#0284C7' },
  { key: 'gold', c1: '#FEF08A', c2: '#FACC15', c3: '#B45309' },
  { key: 'silver', c1: '#F8FAFC', c2: '#CBD5E1', c3: '#64748B' },
  { key: 'bronze', c1: '#FED7AA', c2: '#F97316', c3: '#9A3412' },
  { key: 'unranked', c1: '#2A2D39', c2: '#1D1F28', c3: '#14151C' },
];

/**
 * Escáner anatómico atlético 2D/3D-shaded de rangos musculares (`frontal` | `posterior`).
 * Renderiza topografía muscular detallada, plataforma holográfica circular bajo los pies
 * y brillo/pulso suave en la zona seleccionada sin superponer tarjetas sobre las piernas.
 */
export default function MuscleRankMapSVG({
  view = 'frontal',
  zoneRanks = {},
  selectedZone = 'Pecho',
  onSelectMuscle,
}) {
  const uid = useId().replace(/:/g, '');
  const isFrontal = view !== 'posterior';
  const viewKey = isFrontal ? 'frontal' : 'posterior';

  const selectedPalette = resolveRankMetalPalette(zoneRanks?.[selectedZone]?.tierId || 'unranked');
  const activeBeamColor = selectedPalette.ranked ? selectedPalette.c2 : '#EF4444';

  const getMuscleProps = (zoneKey) => {
    const info = zoneRanks?.[zoneKey];
    const pal = resolveRankMetalPalette(info?.tierId || 'unranked');
    const isSelected = selectedZone === zoneKey;

    return {
      fill: `url(#bh-mgrad-${uid}-${viewKey}-${pal.key})`,
      fillOpacity: isSelected ? 1 : pal.ranked ? 0.88 : 0.74,
      stroke: isSelected ? (pal.ranked ? '#FFFFFF' : 'rgba(255,255,255,0.78)') : pal.stroke,
      strokeWidth: isSelected ? 1.55 : 0.72,
      strokeLinejoin: 'round',
      style: {
        filter: isSelected
          ? `drop-shadow(0 0 11px ${pal.ranked ? pal.glow : 'rgba(255,255,255,0.34)'})`
          : pal.ranked
          ? `drop-shadow(0 0 4px ${pal.glow})`
          : undefined,
      },
      className: `cursor-pointer transition-[fill-opacity] duration-150 hover:brightness-115 ${
        isSelected ? 'bh-muscle-active' : ''
      }`,
      onClick: () => onSelectMuscle?.(zoneKey),
    };
  };

  return (
    <svg
      key={`muscle-scanner-${viewKey}`}
      viewBox="0 0 240 442"
      className="relative z-10 w-full max-w-[224px] h-auto select-none mx-auto"
      role="img"
      aria-label={`Modelo anatómico ${isFrontal ? 'frontal' : 'posterior'}`}
    >
      <defs>
        <linearGradient id={`bh-body-shell-${uid}-${viewKey}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#202331" />
          <stop offset="45%" stopColor="#131620" />
          <stop offset="100%" stopColor="#090A10" />
        </linearGradient>
        <radialGradient id={`bh-platform-glow-${uid}-${viewKey}`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={activeBeamColor} stopOpacity="0.45" />
          <stop offset="55%" stopColor={activeBeamColor} stopOpacity="0.16" />
          <stop offset="100%" stopColor={activeBeamColor} stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`bh-ring-stroke-${uid}-${viewKey}`} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="rgba(255,255,255,0.08)" />
          <stop offset="50%" stopColor={activeBeamColor} stopOpacity="0.8" />
          <stop offset="100%" stopColor="rgba(255,255,255,0.08)" />
        </linearGradient>
        {PALETTE_GRADIENT_SPECS.map((g) => (
          <linearGradient
            key={g.key}
            id={`bh-mgrad-${uid}-${viewKey}-${g.key}`}
            x1="0%"
            y1="0%"
            x2="100%"
            y2="100%"
          >
            <stop offset="0%" stopColor={g.c1} />
            <stop offset="50%" stopColor={g.c2} />
            <stop offset="100%" stopColor={g.c3} />
          </linearGradient>
        ))}
      </defs>

      {/* Plataforma circular holográfica bajo los pies */}
      <g aria-hidden="true">
        <ellipse
          cx="120"
          cy="415"
          rx="84"
          ry="18"
          fill={`url(#bh-platform-glow-${uid}-${viewKey})`}
        />
        <ellipse
          cx="120"
          cy="416"
          rx="74"
          ry="14"
          fill="rgba(10,12,18,0.85)"
          stroke={`url(#bh-ring-stroke-${uid}-${viewKey})`}
          strokeWidth="1.4"
        />
        <ellipse
          cx="120"
          cy="415"
          rx="54"
          ry="9"
          fill="none"
          stroke="rgba(255,255,255,0.16)"
          strokeWidth="0.75"
          strokeDasharray="4 4"
        />
      </g>

      {/* Rejilla biomecánica fina de escáner */}
      <g opacity="0.16" stroke="rgba(255,255,255,0.22)" strokeWidth="0.6" strokeDasharray="3 5">
        <line x1="120" y1="10" x2="120" y2="412" />
        <line x1="28" y1="92" x2="212" y2="92" />
        <line x1="36" y1="212" x2="204" y2="212" />
        <line x1="48" y1="322" x2="192" y2="322" />
      </g>

      {/* Silueta atlética masculina 3D-shaded */}
      <path
        d="M120 14
           C108 14 99 24 99 37
           C99 47 105 56 110 60
           L108 70
           C90 74 64 82 54 97
           C45 111 38 142 33 170
           L26 213
           C25 221 31 225 38 220
           L53 176
           L63 139
           L68 174
           C70 191 74 206 73 221
           L66 284
           C63 312 67 339 70 365
           L73 406
           L94 406
           L98 338
           L108 271
           C112 251 115 242 120 242
           C125 242 128 251 132 271
           L142 338
           L146 406
           L167 406
           L170 365
           C173 339 177 312 174 284
           L167 221
           C166 206 170 191 172 174
           L177 139
           L187 176
           L202 220
           C209 225 215 221 214 213
           L207 170
           C202 142 195 111 186 97
           C176 82 150 74 132 70
           L130 60
           C135 56 141 47 141 37
           C141 24 132 14 120 14 Z"
        fill={`url(#bh-body-shell-${uid}-${viewKey})`}
        stroke="rgba(255,255,255,0.16)"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />

      {/* Sombreado craneofacial y cuello atlético */}
      <g aria-hidden="true" opacity="0.45">
        <path
          d="M111 60 Q120 64 129 60"
          fill="none"
          stroke="rgba(255,255,255,0.22)"
          strokeWidth="0.9"
          strokeLinecap="round"
        />
        <path
          d="M113 42 Q120 46 127 42"
          fill="none"
          stroke="rgba(255,255,255,0.15)"
          strokeWidth="0.8"
          strokeLinecap="round"
        />
      </g>

      {isFrontal ? (
        <g key="frontal-muscle-paths">
          {/* Clavículas + esternón */}
          <path
            d="M93 78 Q120 86 147 78 M120 85 L120 130"
            fill="none"
            stroke="rgba(255,255,255,0.16)"
            strokeWidth="1"
            strokeLinecap="round"
          />

          {/* Hombros: Deltoides anterior, medio y fibras */}
          <path
            d="M78 81 C65 83 55 93 52 111 C60 116 71 113 77 102 C80 95 81 88 78 81 Z"
            {...getMuscleProps('Hombros')}
          />
          <path
            d="M162 81 C175 83 185 93 188 111 C180 116 169 113 163 102 C160 95 159 88 162 81 Z"
            {...getMuscleProps('Hombros')}
          />
          <path
            d="M62 93 L72 103 M178 93 L168 103"
            fill="none"
            stroke="rgba(255,255,255,0.18)"
            strokeWidth="0.7"
            strokeLinecap="round"
            pointerEvents="none"
          />

          {/* Pecho: Pectorales mayor + haz clavicular */}
          <path
            d="M80 87 C92 82 110 86 118 96 L118 128 C100 134 83 128 77 115 C75 106 76 95 80 87 Z"
            {...getMuscleProps('Pecho')}
          />
          <path
            d="M160 87 C148 82 130 86 122 96 L122 128 C140 134 157 128 163 115 C165 106 164 95 160 87 Z"
            {...getMuscleProps('Pecho')}
          />
          <path
            d="M83 103 Q100 107 114 103 M157 103 Q140 107 126 103"
            fill="none"
            stroke="rgba(0,0,0,0.28)"
            strokeWidth="0.8"
            strokeLinecap="round"
            pointerEvents="none"
          />

          {/* Brazos: Bíceps + Braquial + Antebrazos */}
          <path
            d="M53 115 C47 128 44 144 47 159 C54 162 62 152 65 137 C66 127 61 119 53 115 Z"
            {...getMuscleProps('Brazos')}
          />
          <path
            d="M187 115 C193 128 196 144 193 159 C186 162 178 152 175 137 C174 127 179 119 187 115 Z"
            {...getMuscleProps('Brazos')}
          />
          <path
            d="M46 163 C40 177 35 196 34 213 C39 215 46 205 50 187 C53 177 52 167 46 163 Z"
            {...getMuscleProps('Brazos')}
          />
          <path
            d="M194 163 C200 177 205 196 206 213 C201 215 194 205 190 187 C187 177 188 167 194 163 Z"
            {...getMuscleProps('Brazos')}
          />

          {/* Core: 8-pack recto abdominal + serratos + oblicuos externos */}
          <path
            d="M101 134 L118 134 L118 151 L102 151 Z M122 134 L139 134 L138 151 L122 151 Z
               M102 154 L118 154 L118 171 L103 171 Z M122 154 L138 154 L137 171 L122 171 Z
               M103 174 L118 174 L118 191 L105 191 Z M122 174 L137 174 L135 191 L122 191 Z
               M106 194 L118 194 L118 211 L110 211 Z M122 194 L134 194 L130 211 L122 211 Z"
            {...getMuscleProps('Core')}
          />
          <path
            d="M83 137 C90 140 96 149 97 167 L99 199 C91 194 82 183 80 166 C79 155 80 144 83 137 Z"
            {...getMuscleProps('Core')}
          />
          <path
            d="M157 137 C150 140 144 149 143 167 L141 199 C149 194 158 183 160 166 C161 155 160 144 157 137 Z"
            {...getMuscleProps('Core')}
          />

          {/* Piernas: Cuádriceps (vasto lateral, recto femoral, vasto medial) + Pantorrillas */}
          <path
            d="M76 221 C88 219 105 227 113 243 L103 315 C91 319 79 312 73 295 C69 272 70 245 76 221 Z"
            {...getMuscleProps('Piernas')}
          />
          <path
            d="M164 221 C152 219 135 227 127 243 L137 315 C149 319 161 312 167 295 C171 272 170 245 164 221 Z"
            {...getMuscleProps('Piernas')}
          />
          <path
            d="M91 232 Q88 272 92 308 M149 232 Q152 272 148 308"
            fill="none"
            stroke="rgba(0,0,0,0.32)"
            strokeWidth="0.9"
            strokeLinecap="round"
            pointerEvents="none"
          />
          <path
            d="M75 330 C83 328 92 332 95 346 C94 365 88 381 80 381 C74 367 73 347 75 330 Z"
            {...getMuscleProps('Piernas')}
          />
          <path
            d="M165 330 C157 328 148 332 145 346 C146 365 152 381 160 381 C166 367 167 347 165 330 Z"
            {...getMuscleProps('Piernas')}
          />
        </g>
      ) : (
        <g key="posterior-muscle-paths">
          {/* Trapecio superior + Deltoides posterior */}
          <path
            d="M104 69 C113 65 127 65 136 69 L151 88 C134 95 106 95 89 88 Z"
            {...getMuscleProps('Hombros')}
          />
          <path
            d="M78 82 C65 85 55 95 52 112 C61 116 72 112 77 101 Z"
            {...getMuscleProps('Hombros')}
          />
          <path
            d="M162 82 C175 85 185 95 188 112 C179 116 168 112 163 101 Z"
            {...getMuscleProps('Hombros')}
          />

          {/* Espalda: Dorsales en V + romboides + erectores espinales */}
          <path
            d="M80 95 C94 93 111 97 118 106 L118 184 C102 178 88 164 80 140 C74 123 75 106 80 95 Z"
            {...getMuscleProps('Espalda')}
          />
          <path
            d="M160 95 C146 93 129 97 122 106 L122 184 C138 178 152 164 160 140 C166 123 165 106 160 95 Z"
            {...getMuscleProps('Espalda')}
          />
          <path
            d="M120 96 L120 185 M94 122 Q107 132 116 132 M146 122 Q133 132 124 132"
            fill="none"
            stroke="rgba(0,0,0,0.34)"
            strokeWidth="0.9"
            strokeLinecap="round"
            pointerEvents="none"
          />

          {/* Brazos posteriores: Tríceps en herradura + Antebrazos */}
          <path
            d="M53 115 C47 129 45 145 47 160 C55 160 62 150 65 136 C66 126 61 119 53 115 Z"
            {...getMuscleProps('Brazos')}
          />
          <path
            d="M187 115 C193 129 195 145 193 160 C185 160 178 150 175 136 C174 126 179 119 187 115 Z"
            {...getMuscleProps('Brazos')}
          />
          <path
            d="M46 164 C40 178 35 196 34 213 C40 214 46 204 50 186 C53 176 52 168 46 164 Z"
            {...getMuscleProps('Brazos')}
          />
          <path
            d="M194 164 C200 178 205 196 206 213 C200 214 194 204 190 186 C187 176 188 168 194 164 Z"
            {...getMuscleProps('Brazos')}
          />

          {/* Piernas posteriores: Glúteos, Isquiotibiales y Gemelos */}
          <path
            d="M78 198 C91 192 108 195 117 211 C114 234 98 244 80 238 C71 228 71 210 78 198 Z"
            {...getMuscleProps('Piernas')}
          />
          <path
            d="M162 198 C149 192 132 195 123 211 C126 234 142 244 160 238 C169 228 169 210 162 198 Z"
            {...getMuscleProps('Piernas')}
          />
          <path
            d="M78 245 C90 248 106 248 112 256 L103 314 C91 317 79 312 73 296 Z"
            {...getMuscleProps('Piernas')}
          />
          <path
            d="M162 245 C150 248 134 248 128 256 L137 314 C149 317 161 312 167 296 Z"
            {...getMuscleProps('Piernas')}
          />
          <path
            d="M75 327 C85 324 96 329 97 344 C96 362 90 378 80 378 C74 363 73 343 75 327 Z"
            {...getMuscleProps('Piernas')}
          />
          <path
            d="M165 327 C155 324 144 329 143 344 C144 362 150 378 160 378 C166 363 167 343 165 327 Z"
            {...getMuscleProps('Piernas')}
          />
        </g>
      )}
    </svg>
  );
}

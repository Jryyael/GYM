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
 * Escáner biomecánico 2D de rangos musculares (`frontal` | `posterior`).
 * Usa `<svg key={view}>` y `<g key={view}>` independientes para eliminar por completo
 * polígonos fantasma al alternar de cara.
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

  const getMuscleProps = (zoneKey) => {
    const info = zoneRanks?.[zoneKey];
    const pal = resolveRankMetalPalette(info?.tierId || 'unranked');
    const isSelected = selectedZone === zoneKey;

    return {
      fill: `url(#bh-mgrad-${uid}-${viewKey}-${pal.key})`,
      fillOpacity: isSelected ? 1 : pal.ranked ? 0.86 : 0.72,
      stroke: isSelected ? (pal.ranked ? pal.stroke : 'rgba(255,255,255,0.65)') : pal.stroke,
      strokeWidth: isSelected ? 1.45 : 0.75,
      strokeLinejoin: 'round',
      style: {
        filter: isSelected
          ? `drop-shadow(0 0 9px ${pal.glow})`
          : pal.ranked
          ? `drop-shadow(0 0 4px ${pal.glow})`
          : undefined,
      },
      className: 'cursor-pointer transition-[fill-opacity] duration-150 hover:brightness-115',
      onClick: () => onSelectMuscle?.(zoneKey),
    };
  };

  return (
    <svg
      key={`muscle-scanner-${viewKey}`}
      viewBox="0 0 240 420"
      className="relative z-10 w-full max-w-[218px] h-auto select-none mx-auto"
      role="img"
      aria-label={`Escáner muscular ${isFrontal ? 'frontal' : 'posterior'}`}
    >
      <defs>
        <linearGradient id={`bh-body-shell-${uid}-${viewKey}`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#161822" />
          <stop offset="55%" stopColor="#10121A" />
          <stop offset="100%" stopColor="#090A0F" />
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

      {/* Rejilla sutil biomecánica de fondo */}
      <g opacity="0.16" stroke="rgba(255,255,255,0.22)" strokeWidth="0.6" strokeDasharray="3 5">
        <line x1="120" y1="8" x2="120" y2="412" />
        <line x1="28" y1="92" x2="212" y2="92" />
        <line x1="36" y1="212" x2="204" y2="212" />
      </g>

      {/* Silueta atlética estilizada */}
      <path
        d="M120 14
           C108 14 100 24 100 37
           C100 47 106 56 111 60
           L109 70
           C92 75 66 82 56 97
           C47 111 40 142 35 170
           L28 212
           C27 220 33 224 39 219
           L54 176
           L64 139
           L69 173
           C71 190 75 206 74 221
           L67 284
           C64 312 68 338 71 364
           L74 404
           L93 404
           L97 338
           L107 271
           C111 251 115 242 120 242
           C125 242 129 251 133 271
           L143 338
           L147 404
           L166 404
           L169 364
           C172 338 176 312 173 284
           L166 221
           C165 206 169 190 171 173
           L176 139
           L186 176
           L201 219
           C207 224 213 220 212 212
           L205 170
           C200 142 193 111 184 97
           C174 82 148 75 131 70
           L129 60
           C134 56 140 47 140 37
           C140 24 132 14 120 14 Z"
        fill={`url(#bh-body-shell-${uid}-${viewKey})`}
        stroke="rgba(255,255,255,0.12)"
        strokeWidth="1.15"
        strokeLinejoin="round"
      />

      {isFrontal ? (
        <g key="frontal-muscle-paths">
          {/* Clavícula / cuello anatómico sutil */}
          <path
            d="M95 79 Q120 85 145 79"
            fill="none"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth="1"
            strokeLinecap="round"
          />

          {/* Hombros: Deltoides anterior y lateral */}
          <path
            d="M78 82 C66 84 56 94 54 111 C61 115 71 113 77 102 C80 95 81 88 78 82 Z"
            {...getMuscleProps('Hombros')}
          />
          <path
            d="M162 82 C174 84 184 94 186 111 C179 115 169 113 163 102 C160 95 159 88 162 82 Z"
            {...getMuscleProps('Hombros')}
          />

          {/* Pecho: Pectorales */}
          <path
            d="M80 87 C92 83 110 87 118 96 L118 128 C100 133 83 127 77 114 C75 105 76 95 80 87 Z"
            {...getMuscleProps('Pecho')}
          />
          <path
            d="M160 87 C148 83 130 87 122 96 L122 128 C140 133 157 127 163 114 C165 105 164 95 160 87 Z"
            {...getMuscleProps('Pecho')}
          />

          {/* Brazos: Bíceps + Antebrazos */}
          <path
            d="M54 116 C48 128 45 144 48 159 C54 162 62 152 65 137 C66 127 61 119 54 116 Z"
            {...getMuscleProps('Brazos')}
          />
          <path
            d="M186 116 C192 128 195 144 192 159 C186 162 178 152 175 137 C174 127 179 119 186 116 Z"
            {...getMuscleProps('Brazos')}
          />
          <path
            d="M47 163 C41 177 36 195 35 212 C40 214 46 204 51 186 C54 176 53 167 47 163 Z"
            {...getMuscleProps('Brazos')}
          />
          <path
            d="M193 163 C199 177 204 195 205 212 C200 214 194 204 189 186 C186 176 187 167 193 163 Z"
            {...getMuscleProps('Brazos')}
          />

          {/* Core: Recto abdominal + oblicuos */}
          <path
            d="M101 135 L118 135 L118 154 L102 154 Z M122 135 L139 135 L138 154 L122 154 Z
               M102 157 L118 157 L118 176 L103 176 Z M122 157 L138 157 L137 176 L122 176 Z
               M103 179 L118 179 L118 205 L107 205 Z M122 179 L137 179 L133 205 L122 205 Z"
            {...getMuscleProps('Core')}
          />
          <path
            d="M84 139 C90 142 96 150 97 168 L99 197 C91 193 83 182 81 166 C80 155 81 145 84 139 Z"
            {...getMuscleProps('Core')}
          />
          <path
            d="M156 139 C150 142 144 150 143 168 L141 197 C149 193 157 182 159 166 C160 155 159 145 156 139 Z"
            {...getMuscleProps('Core')}
          />

          {/* Piernas: Cuádriceps + Tibial/Pantorrilla */}
          <path
            d="M77 222 C89 220 105 227 113 243 L103 314 C91 318 79 311 74 295 C70 272 71 245 77 222 Z"
            {...getMuscleProps('Piernas')}
          />
          <path
            d="M163 222 C151 220 135 227 127 243 L137 314 C149 318 161 311 166 295 C170 272 169 245 163 222 Z"
            {...getMuscleProps('Piernas')}
          />
          <path
            d="M75 330 C83 328 92 332 94 345 C93 364 88 380 80 380 C74 366 73 347 75 330 Z"
            {...getMuscleProps('Piernas')}
          />
          <path
            d="M165 330 C157 328 148 332 146 345 C147 364 152 380 160 380 C166 366 167 347 165 330 Z"
            {...getMuscleProps('Piernas')}
          />
        </g>
      ) : (
        <g key="posterior-muscle-paths">
          {/* Hombros posteriores + Trapecio superior */}
          <path
            d="M104 70 C113 66 127 66 136 70 L150 88 C134 95 106 95 90 88 Z"
            {...getMuscleProps('Hombros')}
          />
          <path
            d="M78 83 C66 86 56 96 54 112 C62 116 72 112 77 101 Z"
            {...getMuscleProps('Hombros')}
          />
          <path
            d="M162 83 C174 86 184 96 186 112 C178 116 168 112 163 101 Z"
            {...getMuscleProps('Hombros')}
          />

          {/* Espalda: Dorsales en V */}
          <path
            d="M80 96 C94 94 111 98 118 106 L118 178 C102 174 89 161 81 139 C75 123 76 107 80 96 Z"
            {...getMuscleProps('Espalda')}
          />
          <path
            d="M160 96 C146 94 129 98 122 106 L122 178 C138 174 151 161 159 139 C165 123 164 107 160 96 Z"
            {...getMuscleProps('Espalda')}
          />

          {/* Brazos: Tríceps + Antebrazos */}
          <path
            d="M54 116 C48 129 46 145 48 160 C55 160 62 150 65 136 C66 126 61 119 54 116 Z"
            {...getMuscleProps('Brazos')}
          />
          <path
            d="M186 116 C192 129 194 145 192 160 C185 160 178 150 175 136 C174 126 179 119 186 116 Z"
            {...getMuscleProps('Brazos')}
          />
          <path
            d="M47 164 C41 178 36 196 35 212 C41 213 47 203 51 186 C54 176 53 168 47 164 Z"
            {...getMuscleProps('Brazos')}
          />
          <path
            d="M193 164 C199 178 204 196 205 212 C199 213 193 203 189 186 C186 176 187 168 193 164 Z"
            {...getMuscleProps('Brazos')}
          />

          {/* Piernas: Glúteos, Femorales y Gemelos */}
          <path
            d="M79 199 C91 193 108 196 117 211 C114 233 98 243 80 237 C72 228 72 211 79 199 Z"
            {...getMuscleProps('Piernas')}
          />
          <path
            d="M161 199 C149 193 132 196 123 211 C126 233 142 243 160 237 C168 228 168 211 161 199 Z"
            {...getMuscleProps('Piernas')}
          />
          <path
            d="M78 245 C90 248 106 248 112 255 L103 313 C91 316 79 311 74 296 Z"
            {...getMuscleProps('Piernas')}
          />
          <path
            d="M162 245 C150 248 134 248 128 255 L137 313 C149 316 161 311 166 296 Z"
            {...getMuscleProps('Piernas')}
          />
          <path
            d="M75 327 C85 324 96 329 97 343 C96 361 90 377 80 377 C74 362 73 343 75 327 Z"
            {...getMuscleProps('Piernas')}
          />
          <path
            d="M165 327 C155 324 144 329 143 343 C144 361 150 377 160 377 C166 362 167 343 165 327 Z"
            {...getMuscleProps('Piernas')}
          />
        </g>
      )}
    </svg>
  );
}

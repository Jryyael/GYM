import React from 'react';

export const MUSCLE_RANK_ZONES = [
  { id: 'Pecho', label: 'Pecho' },
  { id: 'Espalda', label: 'Espalda' },
  { id: 'Hombros', label: 'Hombros' },
  { id: 'Brazos', label: 'Brazos' },
  { id: 'Piernas', label: 'Piernas' },
  { id: 'Core', label: 'Core' },
];

export function resolveRankZonePalette(tierId = 'unranked') {
  const id = String(tierId || 'unranked').toLowerCase();
  if (id.startsWith('diamond') || id.startsWith('platinum')) {
    return {
      fill: id.startsWith('diamond') ? '#A855F7' : '#38BDF8',
      stroke: id.startsWith('diamond') ? '#E9D5FF' : '#BAE6FD',
      opacity: 0.9,
      badgeText: 'Platino / Diamante',
    };
  }
  if (id.startsWith('gold')) {
    return {
      fill: '#FACC15',
      stroke: '#FEF08A',
      opacity: 0.88,
      badgeText: 'Oro',
    };
  }
  if (id.startsWith('silver')) {
    return {
      fill: '#CBD5E1',
      stroke: '#F8FAFC',
      opacity: 0.85,
      badgeText: 'Plata',
    };
  }
  if (id.startsWith('bronze')) {
    return {
      fill: '#F97316',
      stroke: '#FED7AA',
      opacity: 0.86,
      badgeText: 'Bronce',
    };
  }
  return {
    fill: '#1E2028',
    stroke: '#323644',
    opacity: 0.85,
    badgeText: 'Sin rango',
  };
}

/**
 * Mapa anatómico interactivo de rangos musculares (vista frontal y posterior)
 * que colorea cada grupo según la fuerza registrada por el socio.
 */
export default function MuscleRankBodyMap({
  zoneRanks = {},
  selectedZone = 'Pecho',
  onSelectZone,
}) {
  const hasSelection = Boolean(selectedZone);
  const getStyle = (zoneId) => {
    const info = zoneRanks?.[zoneId];
    const pal = resolveRankZonePalette(info?.tierId || 'unranked');
    const isSelected = selectedZone === zoneId;
    const isRanked = Boolean(info?.tierId && info.tierId !== 'unranked');
    const fill = isSelected
      ? isRanked
        ? pal.fill
        : 'var(--bh-accent-bright, #EF4444)'
      : pal.fill;
    const fillOpacity = isSelected
      ? isRanked
        ? 0.95
        : 0.72
      : hasSelection
      ? isRanked
        ? 0.17
        : 0.18
      : pal.opacity;
    return {
      fill,
      fillOpacity,
      stroke: isSelected ? '#FFFFFF' : pal.stroke,
      strokeOpacity: isSelected ? 1 : hasSelection ? 0.22 : 0.75,
      strokeWidth: isSelected ? 1.8 : 0.85,
      filter: isSelected ? 'url(#bhRankGlow)' : undefined,
      className: `cursor-pointer transition-all duration-200 hover:brightness-125 ${
        isSelected ? 'bh-muscle-active' : ''
      }`,
    };
  };

  return (
    <div className="rounded-3xl border border-white/10 bg-[#0B0B0F]/90 p-4 space-y-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
      <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-widest text-zinc-400 px-1">
        <span>Frontal</span>
        <span className="text-zinc-500">Toca un músculo</span>
        <span>Posterior</span>
      </div>

      <div className="flex justify-center">
        <svg
          viewBox="0 0 260 176"
          className="w-full max-w-[330px] h-auto select-none"
          role="img"
          aria-label="Mapa corporal de rangos musculares"
        >
          <defs>
            <filter id="bhRankGlow" x="-25%" y="-25%" width="150%" height="150%">
              <feGaussianBlur stdDeviation="2.1" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* VISTA FRONTAL (izquierda) */}
          <g transform="translate(18, 8)">
            <circle cx="48" cy="14" r="9.5" fill="#14141A" stroke="#2D2D39" strokeWidth="1.2" />
            <rect x="43.5" y="23" width="9" height="7" rx="3" fill="#14141A" stroke="#2D2D39" strokeWidth="1.1" />
            <path d="M28 33 Q48 28 68 33 L63 82 Q48 86 33 82 Z" fill="#121318" stroke="#282A36" strokeWidth="1.1" />
            <path d="M26 35 L16 60 L13 84 L21 85 L26 62 L30 43 Z" fill="#121318" stroke="#282A36" strokeWidth="1.0" />
            <path d="M70 35 L80 60 L83 84 L75 85 L70 62 L66 43 Z" fill="#121318" stroke="#282A36" strokeWidth="1.0" />
            <path d="M33 84 L46 84 L44 122 L41 156 L32 156 L30 120 Z" fill="#121318" stroke="#282A36" strokeWidth="1.0" />
            <path d="M50 84 L63 84 L66 120 L64 156 L55 156 L52 122 Z" fill="#121318" stroke="#282A36" strokeWidth="1.0" />

            {/* Hombros */}
            <ellipse cx="26" cy="37" rx="6.5" ry="5.5" {...getStyle('Hombros')} onClick={() => onSelectZone?.('Hombros')} />
            <ellipse cx="70" cy="37" rx="6.5" ry="5.5" {...getStyle('Hombros')} onClick={() => onSelectZone?.('Hombros')} />

            {/* Pecho */}
            <path d="M31 35 Q40 33 47 38 L47 52 Q38 54 31 48 Z" {...getStyle('Pecho')} onClick={() => onSelectZone?.('Pecho')} />
            <path d="M65 35 Q56 33 49 38 L49 52 Q58 54 65 48 Z" {...getStyle('Pecho')} onClick={() => onSelectZone?.('Pecho')} />

            {/* Core */}
            <rect x="40" y="54" width="16" height="24" rx="4" {...getStyle('Core')} onClick={() => onSelectZone?.('Core')} />

            {/* Brazos (Bíceps / Antebrazos) */}
            <ellipse cx="21" cy="54" rx="4.2" ry="9.5" transform="rotate(14 21 54)" {...getStyle('Brazos')} onClick={() => onSelectZone?.('Brazos')} />
            <ellipse cx="75" cy="54" rx="4.2" ry="9.5" transform="rotate(-14 75 54)" {...getStyle('Brazos')} onClick={() => onSelectZone?.('Brazos')} />

            {/* Piernas (Cuádriceps frontal) */}
            <path d="M34 86 L46 86 L44 121 L32 120 Z" {...getStyle('Piernas')} onClick={() => onSelectZone?.('Piernas')} />
            <path d="M50 86 L62 86 L64 120 L52 121 Z" {...getStyle('Piernas')} onClick={() => onSelectZone?.('Piernas')} />
          </g>

          {/* VISTA POSTERIOR (derecha) */}
          <g transform="translate(146, 8)">
            <circle cx="48" cy="14" r="9.5" fill="#14141A" stroke="#2D2D39" strokeWidth="1.2" />
            <rect x="43.5" y="23" width="9" height="7" rx="3" fill="#14141A" stroke="#2D2D39" strokeWidth="1.1" />
            <path d="M28 33 Q48 28 68 33 L63 82 Q48 86 33 82 Z" fill="#121318" stroke="#282A36" strokeWidth="1.1" />
            <path d="M26 35 L16 60 L13 84 L21 85 L26 62 L30 43 Z" fill="#121318" stroke="#282A36" strokeWidth="1.0" />
            <path d="M70 35 L80 60 L83 84 L75 85 L70 62 L66 43 Z" fill="#121318" stroke="#282A36" strokeWidth="1.0" />
            <path d="M33 84 L46 84 L44 122 L41 156 L32 156 L30 120 Z" fill="#121318" stroke="#282A36" strokeWidth="1.0" />
            <path d="M50 84 L63 84 L66 120 L64 156 L55 156 L52 122 Z" fill="#121318" stroke="#282A36" strokeWidth="1.0" />

            {/* Hombros posteriores */}
            <ellipse cx="26" cy="37" rx="6.5" ry="5.5" {...getStyle('Hombros')} onClick={() => onSelectZone?.('Hombros')} />
            <ellipse cx="70" cy="37" rx="6.5" ry="5.5" {...getStyle('Hombros')} onClick={() => onSelectZone?.('Hombros')} />

            {/* Espalda */}
            <path d="M31 35 L65 35 L59 68 L37 68 Z" {...getStyle('Espalda')} onClick={() => onSelectZone?.('Espalda')} />

            {/* Brazos (Tríceps) */}
            <ellipse cx="21" cy="54" rx="4.2" ry="9.5" transform="rotate(14 21 54)" {...getStyle('Brazos')} onClick={() => onSelectZone?.('Brazos')} />
            <ellipse cx="75" cy="54" rx="4.2" ry="9.5" transform="rotate(-14 75 54)" {...getStyle('Brazos')} onClick={() => onSelectZone?.('Brazos')} />

            {/* Piernas (Glúteos, femorales y pantorrillas) */}
            <ellipse cx="40" cy="86" rx="7" ry="6.5" {...getStyle('Piernas')} onClick={() => onSelectZone?.('Piernas')} />
            <ellipse cx="56" cy="86" rx="7" ry="6.5" {...getStyle('Piernas')} onClick={() => onSelectZone?.('Piernas')} />
            <path d="M33 93 L45 93 L44 122 L32 120 Z" {...getStyle('Piernas')} onClick={() => onSelectZone?.('Piernas')} />
            <path d="M51 93 L63 93 L64 120 L52 122 Z" {...getStyle('Piernas')} onClick={() => onSelectZone?.('Piernas')} />
            <ellipse cx="36.5" cy="136" rx="4.2" ry="12" {...getStyle('Piernas')} onClick={() => onSelectZone?.('Piernas')} />
            <ellipse cx="59.5" cy="136" rx="4.2" ry="12" {...getStyle('Piernas')} onClick={() => onSelectZone?.('Piernas')} />
          </g>
        </svg>
      </div>

      {/* Pills rápidas por zona */}
      <div className="flex flex-wrap items-center justify-center gap-1.5">
        {MUSCLE_RANK_ZONES.map((z) => {
          const info = zoneRanks?.[z.id];
          const pal = resolveRankZonePalette(info?.tierId || 'unranked');
          const active = selectedZone === z.id;
          return (
            <button
              key={z.id}
              type="button"
              onClick={() => onSelectZone?.(z.id)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                active
                  ? 'border-white bg-white text-zinc-950'
                  : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:border-white/25'
              }`}
            >
              <span
                className="h-2 w-2 rounded-full shrink-0"
                style={{ backgroundColor: pal.fill === '#1E2028' ? '#52525B' : pal.fill }}
              />
              <span>{z.label}</span>
            </button>
          );
        })}
      </div>

      {/* Leyenda */}
      <div className="flex flex-wrap items-center justify-center gap-3 pt-1 border-t border-white/[0.06] text-[10px] font-semibold text-zinc-400">
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-[#F97316]" /> Bronce
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-[#CBD5E1]" /> Plata
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-[#FACC15]" /> Oro
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-[#38BDF8]" /> Platino / Diamante
        </span>
      </div>
    </div>
  );
}

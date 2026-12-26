import React, { useId } from 'react';

const SIZE_CLASSES = {
  sm: 'w-7 h-7',
  md: 'w-10 h-10',
  lg: 'w-12 h-12',
  xl: 'w-16 h-16',
};

function resolveTierVisualSpec(tierId = 'unranked') {
  const id = String(tierId || 'unranked').toLowerCase();
  if (id.startsWith('diamond')) {
    return {
      family: 'diamond',
      marks: 3,
      c1: '#F5D0FE',
      c2: '#A855F7',
      c3: '#38BDF8',
      stroke: '#F3E8FF',
      glow: 'rgba(192, 132, 252, 0.55)',
    };
  }
  if (id.startsWith('platinum')) {
    return {
      family: 'platinum',
      marks: 2,
      c1: '#E0F2FE',
      c2: '#38BDF8',
      c3: '#0369A1',
      stroke: '#BAE6FD',
      glow: 'rgba(56, 189, 248, 0.5)',
    };
  }
  if (id.startsWith('gold')) {
    const marks = id.endsWith('3') ? 3 : id.endsWith('2') ? 2 : 1;
    return {
      family: 'gold',
      marks,
      c1: '#FEF08A',
      c2: '#F59E0B',
      c3: '#92400E',
      stroke: '#FDE68A',
      glow: 'rgba(250, 204, 21, 0.48)',
    };
  }
  if (id.startsWith('silver')) {
    const marks = id.endsWith('3') ? 3 : id.endsWith('2') ? 2 : 1;
    return {
      family: 'silver',
      marks,
      c1: '#F8FAFC',
      c2: '#94A3B8',
      c3: '#475569',
      stroke: '#E2E8F0',
      glow: 'rgba(203, 213, 225, 0.4)',
    };
  }
  if (id.startsWith('bronze')) {
    const marks = id.endsWith('3') ? 3 : id.endsWith('2') ? 2 : 1;
    return {
      family: 'bronze',
      marks,
      c1: '#FED7AA',
      c2: '#EA580C',
      c3: '#7C2D12',
      stroke: '#FDBA74',
      glow: 'rgba(249, 115, 22, 0.45)',
    };
  }
  return {
    family: 'unranked',
    marks: 0,
    c1: '#52525B',
    c2: '#27272A',
    c3: '#18181B',
    stroke: '#71717A',
    glow: 'rgba(113, 113, 122, 0.25)',
  };
}

/**
 * Emblema metálico vectorial SVG exclusivo por liga de fuerza.
 */
export default function RankEmblemSVG({
  tierId = 'unranked',
  size = 'md',
  animated = false,
  className = '',
}) {
  const uid = useId().replace(/:/g, '');
  const spec = resolveTierVisualSpec(tierId);
  const sizeCls = SIZE_CLASSES[size] || SIZE_CLASSES.md;
  const gradMain = `bh-rank-main-${uid}`;
  const gradDark = `bh-rank-dark-${uid}`;

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${sizeCls} ${className}`}
      aria-hidden="true"
    >
      {animated && (
        <span
          className="pointer-events-none absolute -inset-1.5 rounded-full blur-md bh-pulse-glow-soft"
          style={{ backgroundColor: spec.glow }}
        />
      )}

      <svg
        viewBox="0 0 64 64"
        className="relative z-10 w-full h-full overflow-visible"
        style={animated ? { filter: `drop-shadow(0 0 10px ${spec.glow})` } : undefined}
      >
        <defs>
          <linearGradient id={gradMain} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={spec.c1} />
            <stop offset="52%" stopColor={spec.c2} />
            <stop offset="100%" stopColor={spec.c3} />
          </linearGradient>
          <linearGradient id={gradDark} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#1E2028" />
            <stop offset="100%" stopColor="#090A0E" />
          </linearGradient>
        </defs>

        {spec.family === 'unranked' && (
          <g>
            <polygon
              points="32,7 53,18 53,42 32,57 11,42 11,18"
              fill={`url(#${gradDark})`}
              stroke={spec.stroke}
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            <polygon
              points="32,14 46,22 46,39 32,49 18,39 18,22"
              fill={`url(#${gradMain})`}
              opacity="0.35"
            />
            <circle cx="32" cy="31" r="4.5" fill={spec.stroke} opacity="0.7" />
          </g>
        )}

        {spec.family === 'bronze' && (
          <g>
            <path
              d="M32 6L52 14V31C52 44 43 53 32 58C21 53 12 44 12 31V14L32 6Z"
              fill={`url(#${gradMain})`}
              stroke={spec.stroke}
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <path
              d="M32 12L46 18V31C46 40 40 47 32 51C24 47 18 40 18 31V18L32 12Z"
              fill={`url(#${gradDark})`}
            />
            {[0, 1, 2].slice(0, spec.marks).map((i) => {
              const y = 26 + i * 7;
              return (
                <path
                  key={i}
                  d={`M23 ${y}L32 ${y + 5}L41 ${y}`}
                  fill="none"
                  stroke={spec.c1}
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              );
            })}
          </g>
        )}

        {spec.family === 'silver' && (
          <g>
            {/* Alas laterales estilizadas */}
            <path
              d="M7 20L17 24V37L9 33L7 20ZM57 20L47 24V37L55 33L57 20Z"
              fill={`url(#${gradMain})`}
              opacity="0.85"
            />
            <path
              d="M32 6L50 14V31C50 43 42 52 32 58C22 52 14 43 14 31V14L32 6Z"
              fill={`url(#${gradMain})`}
              stroke={spec.stroke}
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <path
              d="M32 12L44 18V31C44 40 39 46 32 50C25 46 20 40 20 31V18L32 12Z"
              fill={`url(#${gradDark})`}
            />
            <g fill={spec.c1}>
              {Array.from({ length: spec.marks }).map((_, idx) => {
                const offset = (idx - (spec.marks - 1) / 2) * 8.5;
                return <polygon key={idx} points={`${32 + offset},24 ${35 + offset},31 ${32 + offset},38 ${29 + offset},31`} />;
              })}
            </g>
          </g>
        )}

        {spec.family === 'gold' && (
          <g>
            {/* Corona superior */}
            <path
              d="M21 15L24 7L32 12L40 7L43 15H21Z"
              fill={`url(#${gradMain})`}
              stroke="#FEF9C3"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
            <path
              d="M32 13L52 20V34C52 45 43 53 32 58C21 53 12 45 12 34V20L32 13Z"
              fill={`url(#${gradMain})`}
              stroke="#FEF08A"
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <path
              d="M32 18L46 23V34C46 42 40 48 32 52C24 48 18 42 18 34V23L32 18Z"
              fill={`url(#${gradDark})`}
            />
            {Array.from({ length: spec.marks }).map((_, idx) => {
              const offset = (idx - (spec.marks - 1) / 2) * 9;
              return (
                <polygon
                  key={idx}
                  points={`${32 + offset},27 ${35.5 + offset},34 ${32 + offset},41 ${28.5 + offset},34`}
                  fill="#FEF08A"
                />
              );
            })}
          </g>
        )}

        {spec.family === 'platinum' && (
          <g>
            <polygon
              points="32,5 56,22 48,53 16,53 8,22"
              fill={`url(#${gradMain})`}
              stroke={spec.stroke}
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <polygon
              points="32,12 48,25 42,47 22,47 16,25"
              fill={`url(#${gradDark})`}
            />
            <polygon
              points="32,17 41,29 32,43 23,29"
              fill={`url(#${gradMain})`}
              stroke="#E0F2FE"
              strokeWidth="1.2"
            />
          </g>
        )}

        {spec.family === 'diamond' && (
          <g>
            <polygon
              points="32,4 56,24 32,60 8,24"
              fill={`url(#${gradMain})`}
              stroke="#FAF5FF"
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <polygon
              points="32,11 46,25 32,50 18,25"
              fill={`url(#${gradDark})`}
              opacity="0.82"
            />
            <polygon
              points="32,15 41,26 32,43 23,26"
              fill={`url(#${gradMain})`}
            />
            <path d="M18 25H46M32 11V50" stroke="#F5D0FE" strokeWidth="1.2" opacity="0.7" />
            <circle cx="48" cy="14" r="2.2" fill="#FFFFFF" />
            <circle cx="15" cy="16" r="1.5" fill="#E0F2FE" />
          </g>
        )}
      </svg>
    </div>
  );
}

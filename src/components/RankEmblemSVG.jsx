import React, { useId } from 'react';
import { motion } from 'framer-motion';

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
      c2: '#C084FC',
      c3: '#38BDF8',
      stroke: '#E9D5FF',
      glow: 'rgba(192, 132, 252, 0.38)',
    };
  }
  if (id.startsWith('platinum')) {
    return {
      family: 'platinum',
      marks: 2,
      c1: '#E0F2FE',
      c2: '#7DD3FC',
      c3: '#0284C7',
      stroke: '#BAE6FD',
      glow: 'rgba(56, 189, 248, 0.34)',
    };
  }
  if (id.startsWith('gold')) {
    const marks = id.endsWith('3') ? 3 : id.endsWith('2') ? 2 : 1;
    return {
      family: 'gold',
      marks,
      c1: '#FEF08A',
      c2: '#F59E0B',
      c3: '#B45309',
      stroke: '#FDE68A',
      glow: 'rgba(250, 204, 21, 0.32)',
    };
  }
  if (id.startsWith('silver')) {
    const marks = id.endsWith('3') ? 3 : id.endsWith('2') ? 2 : 1;
    return {
      family: 'silver',
      marks,
      c1: '#F8FAFC',
      c2: '#CBD5E1',
      c3: '#64748B',
      stroke: '#E2E8F0',
      glow: 'rgba(203, 213, 225, 0.28)',
    };
  }
  if (id.startsWith('bronze')) {
    const marks = id.endsWith('3') ? 3 : id.endsWith('2') ? 2 : 1;
    return {
      family: 'bronze',
      marks,
      c1: '#FED7AA',
      c2: '#EA580C',
      c3: '#9A3412',
      stroke: '#FDBA74',
      glow: 'rgba(249, 115, 22, 0.30)',
    };
  }
  return {
    family: 'unranked',
    marks: 0,
    c1: '#A1A1AA',
    c2: '#52525B',
    c3: '#27272A',
    stroke: '#71717A',
    glow: 'rgba(113, 113, 122, 0.20)',
  };
}

/**
 * Emblema espacial minimalista SVG exclusivo por liga de fuerza (Apple Spatial UI / Whoop).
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
  const gradStroke = `bh-rank-stroke-${uid}`;
  const gradGlass = `bh-rank-glass-${uid}`;
  const gradCore = `bh-rank-core-${uid}`;

  return (
    <motion.div
      animate={animated ? { y: [0, -5, 0] } : undefined}
      transition={
        animated
          ? { duration: 3.4, repeat: Infinity, ease: 'easeInOut' }
          : undefined
      }
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${sizeCls} ${className}`}
      aria-hidden="true"
    >
      {animated && (
        <motion.span
          animate={{ scale: [0.95, 1.15, 0.95], opacity: [0.45, 0.85, 0.45] }}
          transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
          className="pointer-events-none absolute -inset-1.5 rounded-full blur-md"
          style={{ backgroundColor: spec.glow }}
        />
      )}

      {animated && (
        <span className="pointer-events-none absolute inset-0 z-20 overflow-hidden rounded-full">
          <motion.span
            aria-hidden="true"
            animate={{ x: ['-140%', '160%'] }}
            transition={{
              duration: 2.6,
              repeat: Infinity,
              repeatDelay: 2.2,
              ease: 'easeInOut',
            }}
            className="block h-full w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-white/35 to-transparent"
          />
        </span>
      )}

      <svg
        viewBox="0 0 64 64"
        className="relative z-10 w-full h-full overflow-visible"
        style={animated ? { filter: `drop-shadow(0 0 10px ${spec.glow})` } : undefined}
      >
        <defs>
          <linearGradient id={gradStroke} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={spec.c1} />
            <stop offset="55%" stopColor={spec.c2} />
            <stop offset="100%" stopColor={spec.c3} />
          </linearGradient>
          <linearGradient id={gradGlass} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="rgba(255,255,255,0.08)" />
            <stop offset="100%" stopColor="rgba(10,11,16,0.90)" />
          </linearGradient>
          <radialGradient id={gradCore} cx="50%" cy="35%" r="65%">
            <stop offset="0%" stopColor={spec.c1} stopOpacity="0.22" />
            <stop offset="100%" stopColor={spec.c3} stopOpacity="0.02" />
          </radialGradient>
        </defs>

        {spec.family === 'unranked' && (
          <g>
            <polygon
              points="32,8 49,15 56,32 49,49 32,56 15,49 8,32 15,15"
              fill={`url(#${gradGlass})`}
              stroke={`url(#${gradStroke})`}
              strokeWidth="1.35"
              strokeLinejoin="round"
            />
            <circle
              cx="32"
              cy="32"
              r="14"
              fill="none"
              stroke={spec.stroke}
              strokeWidth="1.1"
              strokeOpacity="0.45"
            />
            <circle cx="32" cy="32" r="3" fill={spec.c1} opacity="0.7" />
          </g>
        )}

        {spec.family === 'bronze' && (
          <g>
            <polygon
              points="32,7 53,19 53,45 32,57 11,45 11,19"
              fill={`url(#${gradGlass})`}
              stroke={`url(#${gradStroke})`}
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
            <polygon
              points="32,12 48,21 48,43 32,52 16,43 16,21"
              fill={`url(#${gradCore})`}
              stroke={spec.stroke}
              strokeWidth="0.8"
              strokeOpacity="0.35"
              strokeLinejoin="round"
            />
            {[0, 1, 2].slice(0, spec.marks).map((i) => {
              const offset = (i - (spec.marks - 1) / 2) * 6.5;
              const y = 30 + offset;
              return (
                <path
                  key={i}
                  d={`M22 ${y - 2.5}L32 ${y + 3}L42 ${y - 2.5}`}
                  fill="none"
                  stroke={`url(#${gradStroke})`}
                  strokeWidth="1.65"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              );
            })}
          </g>
        )}

        {spec.family === 'silver' && (
          <g>
            <path
              d="M32 7L53 16V33C53 45 43.5 53 32 57C20.5 53 11 45 11 33V16L32 7Z"
              fill={`url(#${gradGlass})`}
              stroke={`url(#${gradStroke})`}
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
            <path
              d="M32 12L48 19V33C48 42.5 40.5 48.5 32 52C23.5 48.5 16 42.5 16 33V19L32 12Z"
              fill={`url(#${gradCore})`}
              stroke={spec.stroke}
              strokeWidth="0.9"
              strokeOpacity="0.4"
              strokeLinejoin="round"
            />
            <path
              d="M19 25L32 19L45 25"
              fill="none"
              stroke={spec.c1}
              strokeWidth="1.2"
              strokeLinecap="round"
              strokeOpacity="0.8"
            />
            {Array.from({ length: spec.marks }).map((_, idx) => {
              const x = 32 + (idx - (spec.marks - 1) / 2) * 8;
              return (
                <line
                  key={idx}
                  x1={x}
                  y1="27"
                  x2={x}
                  y2="41"
                  stroke={`url(#${gradStroke})`}
                  strokeWidth="1.75"
                  strokeLinecap="round"
                />
              );
            })}
          </g>
        )}

        {spec.family === 'gold' && (
          <g>
            <circle
              cx="32"
              cy="33"
              r="22"
              fill={`url(#${gradGlass})`}
              stroke={`url(#${gradStroke})`}
              strokeWidth="1.35"
            />
            <circle
              cx="32"
              cy="33"
              r="18"
              fill={`url(#${gradCore})`}
              stroke={spec.c1}
              strokeWidth="0.75"
              strokeOpacity="0.35"
            />
            {/* Corona geométrica minimalista */}
            <path
              d="M20 28L23.5 17L32 23.5L40.5 17L44 28Z"
              fill={`url(#${gradCore})`}
              stroke={`url(#${gradStroke})`}
              strokeWidth="1.35"
              strokeLinejoin="round"
            />
            {Array.from({ length: spec.marks }).map((_, idx) => {
              const offset = (idx - (spec.marks - 1) / 2) * 8.5;
              return (
                <polygon
                  key={idx}
                  points={`${32 + offset},32 ${35 + offset},37 ${32 + offset},42 ${29 + offset},37`}
                  fill={`url(#${gradStroke})`}
                />
              );
            })}
          </g>
        )}

        {spec.family === 'platinum' && (
          <g>
            <polygon
              points="32,6 54,19 50,48 32,58 14,48 10,19"
              fill={`url(#${gradGlass})`}
              stroke={`url(#${gradStroke})`}
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
            {/* Prisma hueco facetado */}
            <polygon
              points="32,14 44,30 32,49 20,30"
              fill={`url(#${gradCore})`}
              stroke={spec.c1}
              strokeWidth="1.35"
              strokeLinejoin="round"
            />
            <polygon
              points="32,20 38,30 32,42 26,30"
              fill="none"
              stroke={spec.stroke}
              strokeWidth="1"
              strokeOpacity="0.75"
              strokeLinejoin="round"
            />
            <path
              d="M20 30H44"
              stroke={spec.c1}
              strokeWidth="0.9"
              strokeOpacity="0.55"
            />
          </g>
        )}

        {spec.family === 'diamond' && (
          <g>
            <polygon
              points="32,5 55,25 32,59 9,25"
              fill={`url(#${gradGlass})`}
              stroke={`url(#${gradStroke})`}
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
            <polygon
              points="32,11 47,26 32,51 17,26"
              fill={`url(#${gradCore})`}
              stroke={spec.c1}
              strokeWidth="1"
              strokeOpacity="0.65"
              strokeLinejoin="round"
            />
            <polygon
              points="32,17 40,26 32,42 24,26"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="1.15"
              strokeOpacity="0.85"
              strokeLinejoin="round"
            />
            <path
              d="M17 26H47M32 11V51"
              stroke={spec.c1}
              strokeWidth="0.85"
              strokeOpacity="0.5"
            />
          </g>
        )}
      </svg>
    </motion.div>
  );
}

import React, { useId } from 'react';
import { motion, useReducedMotion } from 'framer-motion';

export const BLACK_HORSE_MASCOT_PRESET = 'preset:black-horse';

/**
 * Emblema/Mascota SVG animada "Caballo Obsidiana" estilo Black Horse
 * (silueta obsidiana, filo plateado, crin y destello ocular carmesí con animación GPU).
 */
export default function ObsidianHorseMascotSVG({
  className = 'h-7 w-7',
  animated = true,
  withHalo = true,
}) {
  const prefersReduced = useReducedMotion();
  const shouldAnimate = Boolean(animated && !prefersReduced);
  const uid = useId().replace(/:/g, '');
  const bodyGradId = `bh-horse-body-${uid}`;
  const silverGradId = `bh-horse-silver-${uid}`;
  const crimsonGradId = `bh-horse-crimson-${uid}`;

  return (
    <motion.div
      animate={shouldAnimate ? { y: [0, -1.6, 0], scale: [1, 1.03, 1] } : undefined}
      transition={
        shouldAnimate
          ? { duration: 3.1, repeat: Infinity, ease: 'easeInOut' }
          : undefined
      }
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${className}`}
      aria-hidden="true"
    >
      {withHalo && (
        <motion.span
          animate={
            shouldAnimate
              ? { rotate: [0, 360], opacity: [0.5, 0.85, 0.5] }
              : undefined
          }
          transition={
            shouldAnimate
              ? {
                  rotate: { duration: 10, repeat: Infinity, ease: 'linear' },
                  opacity: { duration: 2.8, repeat: Infinity, ease: 'easeInOut' },
                }
              : undefined
          }
          className="pointer-events-none absolute -inset-1 rounded-full border border-dashed border-[#EF4444]/45 shadow-[0_0_10px_rgba(239,68,68,0.28)]"
        />
      )}

      <svg
        viewBox="0 0 64 64"
        fill="none"
        className="relative z-10 h-full w-full overflow-visible drop-shadow-[0_2px_8px_rgba(239,68,68,0.35)]"
      >
        <defs>
          <linearGradient id={bodyGradId} x1="12" y1="8" x2="54" y2="56" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#27272F" />
            <stop offset="52%" stopColor="#111218" />
            <stop offset="100%" stopColor="#07070A" />
          </linearGradient>
          <linearGradient id={silverGradId} x1="10" y1="10" x2="56" y2="54" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="55%" stopColor="#CBD5E1" />
            <stop offset="100%" stopColor="#64748B" />
          </linearGradient>
          <linearGradient id={crimsonGradId} x1="14" y1="12" x2="36" y2="48" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FCA5A5" />
            <stop offset="45%" stopColor="#EF4444" />
            <stop offset="100%" stopColor="#991B1B" />
          </linearGradient>
        </defs>

        {/* Crin dinámica carmesí al viento */}
        <motion.path
          d="M23 13C17 16 12 22 11 30C15 27 18 26 21 27C16 32 14 38 15 46C18 42 21 40 24 41"
          stroke={`url(#${crimsonGradId})`}
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          animate={shouldAnimate ? { opacity: [0.75, 1, 0.75] } : undefined}
          transition={shouldAnimate ? { duration: 2.2, repeat: Infinity, ease: 'easeInOut' } : undefined}
        />

        {/* Silueta obsidiana estilizada de Caballo de perfil */}
        <path
          d="M22 54L24 38C22 31 23 22 28 16L29 9L35 14L40 10L41 17C46 21 51 28 53 34C54 37 51 40 47 41L41 40L37 44C38 48 41 51 44 54H22Z"
          fill={`url(#${bodyGradId})`}
          stroke={`url(#${silverGradId})`}
          strokeWidth="2.1"
          strokeLinejoin="round"
        />

        {/* Trazo anatómico interno plateado (quijada y cuello) */}
        <path
          d="M32 28C35 31 37 35 36 40M41 26L46 31"
          stroke={`url(#${silverGradId})`}
          strokeWidth="1.35"
          strokeOpacity="0.6"
          strokeLinecap="round"
        />

        {/* Destello en crin superior */}
        <path
          d="M26 17C22 21 20 27 21 34"
          stroke={`url(#${crimsonGradId})`}
          strokeWidth="1.8"
          strokeLinecap="round"
        />

        {/* Ojo vivo carmesí con brillo */}
        <motion.circle
          cx="38.5"
          cy="24.5"
          r="2.2"
          fill="#EF4444"
          animate={shouldAnimate ? { scale: [0.92, 1.24, 0.92], opacity: [0.85, 1, 0.85] } : undefined}
          transition={shouldAnimate ? { duration: 2.1, repeat: Infinity, ease: 'easeInOut' } : undefined}
        />
        <circle cx="38.9" cy="24.1" r="0.75" fill="#FFFFFF" />
      </svg>
    </motion.div>
  );
}

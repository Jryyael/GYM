import React from 'react';
import { motion } from 'framer-motion';

const TAB_LAYOUT_POSES = {
  inicio: {
    primary: { x: 0, y: 0, scale: 1, opacity: 1 },
    secondary: { x: 0, y: 0, scale: 1, opacity: 0.9 },
    goldTop: { opacity: 0, scale: 0.94, y: -18 },
    coolTop: { opacity: 0, scale: 0.95, y: -12 },
    obsidianVip: { opacity: 0, scale: 0.96, y: 12 },
  },
  rutinas: {
    primary: { x: -24, y: 18, scale: 0.94, opacity: 0.72 },
    secondary: { x: 18, y: -22, scale: 1.04, opacity: 0.8 },
    goldTop: { opacity: 0, scale: 0.94, y: -18 },
    coolTop: { opacity: 1, scale: 1.02, y: 0 },
    obsidianVip: { opacity: 0, scale: 0.96, y: 12 },
  },
  comunidad: {
    primary: { x: 26, y: 40, scale: 0.92, opacity: 0.68 },
    secondary: { x: -24, y: 12, scale: 1.08, opacity: 0.78 },
    goldTop: { opacity: 1, scale: 1.04, y: 0 },
    coolTop: { opacity: 0, scale: 0.95, y: -12 },
    obsidianVip: { opacity: 0, scale: 0.96, y: 12 },
  },
  perfil: {
    primary: { x: 14, y: -10, scale: 0.96, opacity: 0.82 },
    secondary: { x: -16, y: 24, scale: 1, opacity: 0.74 },
    goldTop: { opacity: 0, scale: 0.94, y: -18 },
    coolTop: { opacity: 0, scale: 0.95, y: -12 },
    obsidianVip: { opacity: 1, scale: 1.02, y: 0 },
  },
};

const ATMOSPHERE_TRANSITION = {
  duration: 0.68,
  ease: [0.22, 1, 0.36, 1],
};

/**
 * Atmósfera global viva detrás de `/mi-gym`:
 * micro-retícula táctica con máscara radial superior + focos de luz aurora en GPU por pestaña.
 */
export default function PortalAmbientStage({ activeTab = 'inicio', gymAccentRgb = '' }) {
  const resolvedTab =
    activeTab === 'rutinas' || activeTab === 'comunidad' || activeTab === 'perfil'
      ? activeTab
      : 'inicio';
  const pose = TAB_LAYOUT_POSES[resolvedTab] || TAB_LAYOUT_POSES.inicio;
  const effectiveRgbVar =
    resolvedTab === 'comunidad' && gymAccentRgb
      ? gymAccentRgb
      : 'var(--bh-accent-rgb, 220, 38, 38)';

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-0 overflow-hidden bg-[#050507]"
    >
      {/* Micro-retícula táctica sutil desvanecida hacia los bordes e inferior */}
      <div
        className="absolute inset-0"
        style={{
          backgroundImage:
            'radial-gradient(circle, rgba(255, 255, 255, 0.14) 1px, transparent 1px)',
          backgroundSize: '22px 22px',
          opacity: resolvedTab === 'rutinas' ? 0.32 : 0.24,
          WebkitMaskImage:
            'radial-gradient(ellipse 92% 68% at 50% 14%, #000 18%, rgba(0,0,0,0.42) 56%, transparent 94%)',
          maskImage:
            'radial-gradient(ellipse 92% 68% at 50% 14%, #000 18%, rgba(0,0,0,0.42) 56%, transparent 94%)',
          transition: 'opacity 450ms ease',
        }}
      />

      {/* Foco 1 (Aurora principal ligada a la skin activa o color del gym en Comunidad) */}
      <motion.div
        animate={pose.primary}
        transition={ATMOSPHERE_TRANSITION}
        className="absolute -top-36 left-1/2 -translate-x-1/2 h-[30rem] w-[42rem] max-w-[155vw] rounded-full will-change-transform"
        style={{
          background:
            `radial-gradient(ellipse 68% 58% at 50% 34%, rgba(${effectiveRgbVar}, 0.25) 0%, rgba(${effectiveRgbVar}, 0.09) 46%, transparent 74%)`,
        }}
      />

      {/* Foco 2 (Halo lateral profundo dinámico) */}
      <motion.div
        animate={pose.secondary}
        transition={ATMOSPHERE_TRANSITION}
        className="absolute top-[28%] -right-28 h-[28rem] w-[28rem] rounded-full will-change-transform"
        style={{
          background:
            `radial-gradient(circle at center, rgba(${effectiveRgbVar}, 0.14) 0%, rgba(${effectiveRgbVar}, 0.04) 48%, transparent 72%)`,
        }}
      />

      {/* Foco 3A: Atmósfera Rutinas (halo superior frío de precisión + acento de skin) */}
      <motion.div
        animate={pose.coolTop}
        transition={ATMOSPHERE_TRANSITION}
        className="absolute -top-28 left-1/2 -translate-x-1/2 h-[26rem] w-[38rem] max-w-[150vw] rounded-full will-change-transform"
        style={{
          background:
            'radial-gradient(ellipse 70% 56% at 50% 24%, rgba(148, 163, 184, 0.15) 0%, rgba(var(--bh-accent-rgb, 220, 38, 38), 0.11) 46%, transparent 76%)',
        }}
      />

      {/* Foco 3B: Atmósfera Comunidad (baño cinematográfico de oro campeonato cayendo desde el techo) */}
      <motion.div
        animate={pose.goldTop}
        transition={ATMOSPHERE_TRANSITION}
        className="absolute -top-24 inset-x-0 mx-auto h-[36rem] w-[44rem] max-w-[165vw] will-change-transform"
        style={{
          background:
            `radial-gradient(ellipse 74% 58% at 50% 18%, rgba(245, 158, 11, 0.24) 0%, rgba(251, 191, 36, 0.10) 40%, rgba(${effectiveRgbVar}, 0.10) 64%, transparent 82%)`,
        }}
      />

      {/* Foco 3C: Atmósfera Perfil (obsidiana VIP con destello profundo de la skin equipada) */}
      <motion.div
        animate={pose.obsidianVip}
        transition={ATMOSPHERE_TRANSITION}
        className="absolute -top-20 -left-20 h-[32rem] w-[34rem] rounded-full will-change-transform"
        style={{
          background:
            'radial-gradient(circle at 42% 38%, rgba(71, 85, 105, 0.22) 0%, rgba(30, 41, 59, 0.14) 44%, rgba(var(--bh-accent-rgb, 220, 38, 38), 0.10) 64%, transparent 78%)',
        }}
      />

      {/* Viñeta sutil inferior para integrar contenido al borde del dock */}
      <div
        className="absolute inset-x-0 bottom-0 h-44"
        style={{
          background:
            'linear-gradient(180deg, transparent 0%, rgba(5, 5, 7, 0.55) 65%, rgba(5, 5, 7, 0.92) 100%)',
        }}
      />
    </div>
  );
}

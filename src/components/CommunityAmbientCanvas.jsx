import React, { useEffect, useRef } from 'react';

const MAX_PARTICLES = 32;

function parseAccentRgb(el) {
  if (typeof window === 'undefined' || !el) return [220, 38, 38];
  const raw = window.getComputedStyle(el).getPropertyValue('--bh-accent-rgb').trim();
  const parts = raw
    .split(',')
    .map((n) => Number(n.trim()))
    .filter((n) => Number.isFinite(n));
  return parts.length >= 3 ? [parts[0], parts[1], parts[2]] : [220, 38, 38];
}

/**
 * Fondo ambiental vivo en `<canvas>` ultraligero para la pestaña `Comunidad`.
 * Reacciona suavemente al movimiento de dedo/cursor y scroll, pausando `rAF` en segundo plano.
 */
export default function CommunityAmbientCanvas({ active = true }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    if (!active || typeof window === 'undefined') return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const reduceMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId = 0;
    let driftVx = 0;
    let driftVy = 0;
    let lastScrollY = window.scrollY || 0;
    let lastPointerX = null;
    let lastPointerY = null;

    const resize = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      width = window.innerWidth || 390;
      height = window.innerHeight || 844;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const particles = Array.from({ length: MAX_PARTICLES }, (_, idx) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 0.9 + (idx % 4) * 0.55,
      vx: (Math.random() - 0.5) * 0.24,
      vy: -0.14 - Math.random() * 0.22,
      alpha: 0.18 + (idx % 5) * 0.08,
      isGold: idx % 3 !== 0,
      phase: Math.random() * Math.PI * 2,
    }));

    const accentAnchor = canvas.parentElement || document.documentElement;
    let accentRgb = parseAccentRgb(accentAnchor);
    let colorSyncCounter = 0;

    const renderFrame = (timeMs) => {
      if (colorSyncCounter++ % 45 === 0) {
        accentRgb = parseAccentRgb(accentAnchor);
      }

      ctx.clearRect(0, 0, width, height);

      // 2 nebulosas tenues reactivas (oro arena + skin activa)
      const t = timeMs * 0.00035;
      const neb1X = width * (0.28 + Math.sin(t) * 0.06) + driftVx * 24;
      const neb1Y = height * (0.22 + Math.cos(t * 0.9) * 0.04) + driftVy * 18;
      const grad1 = ctx.createRadialGradient(neb1X, neb1Y, 0, neb1X, neb1Y, width * 0.55);
      grad1.addColorStop(0, 'rgba(245, 196, 81, 0.09)');
      grad1.addColorStop(1, 'rgba(245, 196, 81, 0)');
      ctx.fillStyle = grad1;
      ctx.fillRect(0, 0, width, height);

      const neb2X = width * (0.76 + Math.cos(t * 0.8) * 0.06) - driftVx * 20;
      const neb2Y = height * (0.64 + Math.sin(t * 1.1) * 0.05) - driftVy * 16;
      const grad2 = ctx.createRadialGradient(neb2X, neb2Y, 0, neb2X, neb2Y, width * 0.58);
      grad2.addColorStop(0, `rgba(${accentRgb[0]}, ${accentRgb[1]}, ${accentRgb[2]}, 0.085)`);
      grad2.addColorStop(1, `rgba(${accentRgb[0]}, ${accentRgb[1]}, ${accentRgb[2]}, 0)`);
      ctx.fillStyle = grad2;
      ctx.fillRect(0, 0, width, height);

      // Partículas ambientales
      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        p.x += p.vx + driftVx * (0.4 + p.r * 0.35);
        p.y += p.vy + driftVy * (0.4 + p.r * 0.35);

        if (p.y < -12) p.y = height + 12;
        if (p.y > height + 12) p.y = -12;
        if (p.x < -12) p.x = width + 12;
        if (p.x > width + 12) p.x = -12;

        const twinkle = 0.72 + 0.28 * Math.sin(timeMs * 0.002 + p.phase);
        const a = Math.min(0.65, p.alpha * twinkle);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = p.isGold
          ? `rgba(251, 191, 36, ${a.toFixed(3)})`
          : `rgba(${accentRgb[0]}, ${accentRgb[1]}, ${accentRgb[2]}, ${(a * 0.95).toFixed(3)})`;
        ctx.fill();
      }

      driftVx *= 0.93;
      driftVy *= 0.93;
    };

    const tick = (now) => {
      if (document.hidden) {
        rafId = 0;
        return;
      }
      renderFrame(now);
      rafId = window.requestAnimationFrame(tick);
    };

    if (reduceMotion) {
      renderFrame(0);
    } else {
      rafId = window.requestAnimationFrame(tick);
    }

    const handleVisibility = () => {
      if (document.hidden) {
        if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else if (!reduceMotion && !rafId) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const handleScroll = () => {
      const curY = window.scrollY || 0;
      const dy = Math.max(-24, Math.min(24, curY - lastScrollY));
      lastScrollY = curY;
      driftVy = Math.max(-2.2, Math.min(2.2, driftVy - dy * 0.045));
    };

    const applyPointerDelta = (clientX, clientY) => {
      if (lastPointerX !== null && lastPointerY !== null) {
        const dx = Math.max(-28, Math.min(28, clientX - lastPointerX));
        const dy = Math.max(-28, Math.min(28, clientY - lastPointerY));
        driftVx = Math.max(-1.8, Math.min(1.8, driftVx + dx * 0.028));
        driftVy = Math.max(-1.8, Math.min(1.8, driftVy + dy * 0.028));
      }
      lastPointerX = clientX;
      lastPointerY = clientY;
    };

    const handlePointerMove = (e) => {
      applyPointerDelta(e.clientX, e.clientY);
    };

    const handleTouchMove = (e) => {
      const touch = e.touches?.[0];
      if (touch) applyPointerDelta(touch.clientX, touch.clientY);
    };

    const handleTouchEnd = () => {
      lastPointerX = null;
      lastPointerY = null;
    };

    window.addEventListener('resize', resize, { passive: true });
    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: true });
    window.addEventListener('touchend', handleTouchEnd, { passive: true });
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [active]);

  if (!active) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[2]"
    />
  );
}

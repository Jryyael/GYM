import React, { useEffect, useRef } from 'react';

const MAX_EMBERS = 44;
const MAX_TRAIL_POINTS = 14;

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
 * Fondo ambiental vivo en `<canvas>` a 60 FPS para la pestaña `Comunidad`:
 * - 3 haces de bokeh cálido/oro campeonato mezclados con la skin activa
 * - Brasas y partículas doradas ascendentes
 * - Estela sutil reactiva al deslizar dedo/cursor y al scroll
 * Pausa automáticamente cuando `document.hidden` o fuera de `Comunidad`.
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
    let scrollPulse = 0;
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

    const bokehBeams = [
      {
        baseX: 0.24,
        baseY: 0.24,
        radiusRatio: 0.48,
        speedX: 0.85,
        speedY: 0.7,
        kind: 'gold',
        alpha: 0.125,
      },
      {
        baseX: 0.78,
        baseY: 0.46,
        radiusRatio: 0.44,
        speedX: 0.65,
        speedY: 0.95,
        kind: 'skin',
        alpha: 0.11,
      },
      {
        baseX: 0.48,
        baseY: 0.74,
        radiusRatio: 0.52,
        speedX: 0.55,
        speedY: 0.6,
        kind: 'warm',
        alpha: 0.085,
      },
    ];

    const embers = Array.from({ length: MAX_EMBERS }, (_, idx) => {
      const isHeroEmber = idx % 7 === 0;
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        r: isHeroEmber ? 2.1 + (idx % 3) * 0.45 : 0.95 + (idx % 4) * 0.45,
        vx: (Math.random() - 0.5) * 0.22,
        vy: -(0.24 + (idx % 5) * 0.075 + Math.random() * 0.14),
        alpha: isHeroEmber ? 0.52 : 0.24 + (idx % 5) * 0.075,
        isGold: idx % 4 !== 0,
        hasHalo: isHeroEmber,
        phase: Math.random() * Math.PI * 2,
      };
    });

    const trailPoints = [];
    let lastTrailStamp = 0;

    const pushTrailPoint = (x, y, vx = 0, vy = 0, isGold = true) => {
      trailPoints.push({
        x,
        y,
        vx: vx * 0.15,
        vy: vy * 0.15 - 0.18,
        life: 1,
        radius: 8 + Math.min(8, Math.hypot(vx, vy) * 0.45),
        isGold,
      });
      if (trailPoints.length > MAX_TRAIL_POINTS) {
        trailPoints.shift();
      }
    };

    const accentAnchor = canvas.parentElement || document.documentElement;
    let accentRgb = parseAccentRgb(accentAnchor);
    let colorSyncCounter = 0;

    const renderFrame = (timeMs) => {
      if (colorSyncCounter++ % 45 === 0) {
        accentRgb = parseAccentRgb(accentAnchor);
      }

      ctx.clearRect(0, 0, width, height);

      // 3 haces de bokeh cálido / oro campeonato + skin activa
      const t = timeMs * 0.0004;
      for (let i = 0; i < bokehBeams.length; i += 1) {
        const b = bokehBeams[i];
        const bx = width * (b.baseX + Math.sin(t * b.speedX + i * 1.4) * 0.06) + driftVx * (18 - i * 4);
        const by = height * (b.baseY + Math.cos(t * b.speedY + i * 1.1) * 0.05) + driftVy * (14 - i * 3);
        const br = Math.max(150, width * b.radiusRatio);
        const grad = ctx.createRadialGradient(bx, by, 0, bx, by, br);

        if (b.kind === 'gold') {
          grad.addColorStop(0, `rgba(245, 196, 81, ${b.alpha})`);
          grad.addColorStop(0.45, `rgba(245, 158, 11, ${(b.alpha * 0.42).toFixed(3)})`);
          grad.addColorStop(1, 'rgba(245, 158, 11, 0)');
        } else if (b.kind === 'warm') {
          grad.addColorStop(0, `rgba(251, 191, 36, ${b.alpha})`);
          grad.addColorStop(0.5, `rgba(${accentRgb[0]}, ${accentRgb[1]}, ${accentRgb[2]}, ${(b.alpha * 0.38).toFixed(3)})`);
          grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        } else {
          grad.addColorStop(0, `rgba(${accentRgb[0]}, ${accentRgb[1]}, ${accentRgb[2]}, ${b.alpha})`);
          grad.addColorStop(0.48, `rgba(${accentRgb[0]}, ${accentRgb[1]}, ${accentRgb[2]}, ${(b.alpha * 0.35).toFixed(3)})`);
          grad.addColorStop(1, `rgba(${accentRgb[0]}, ${accentRgb[1]}, ${accentRgb[2]}, 0)`);
        }

        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);
      }

      // Estela sutil al deslizar dedo / cursor y scroll
      if (trailPoints.length > 0) {
        for (let i = trailPoints.length - 1; i >= 0; i -= 1) {
          const tp = trailPoints[i];
          tp.x += tp.vx;
          tp.y += tp.vy;
          tp.life -= 0.042;
          if (tp.life <= 0) {
            trailPoints.splice(i, 1);
            continue;
          }
          const tAlpha = tp.life * 0.22;
          const tGrad = ctx.createRadialGradient(tp.x, tp.y, 0, tp.x, tp.y, tp.radius * (1.25 - tp.life * 0.25));
          const colorPrefix = tp.isGold
            ? '251, 191, 36'
            : `${accentRgb[0]}, ${accentRgb[1]}, ${accentRgb[2]}`;
          tGrad.addColorStop(0, `rgba(${colorPrefix}, ${tAlpha.toFixed(3)})`);
          tGrad.addColorStop(0.5, `rgba(${colorPrefix}, ${(tAlpha * 0.35).toFixed(3)})`);
          tGrad.addColorStop(1, `rgba(${colorPrefix}, 0)`);
          ctx.fillStyle = tGrad;
          ctx.beginPath();
          ctx.arc(tp.x, tp.y, tp.radius * 1.25, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Brasas doradas ascendentes y chispas de la skin
      const scrollBoost = Math.abs(scrollPulse) * 0.35;
      for (let i = 0; i < embers.length; i += 1) {
        const p = embers[i];
        const swayX = Math.sin(timeMs * 0.0014 + p.phase) * 0.14;
        p.x += p.vx + swayX + driftVx * (0.45 + p.r * 0.3);
        p.y += p.vy - scrollBoost + driftVy * (0.4 + p.r * 0.3);

        if (p.y < -16) {
          p.y = height + 14;
          p.x = Math.random() * width;
        } else if (p.y > height + 16) {
          p.y = -14;
        }
        if (p.x < -16) p.x = width + 14;
        if (p.x > width + 16) p.x = -14;

        const twinkle = 0.7 + 0.3 * Math.sin(timeMs * 0.0026 + p.phase);
        const a = Math.min(0.75, p.alpha * twinkle);
        const rgb = p.isGold
          ? '251, 191, 36'
          : `${accentRgb[0]}, ${accentRgb[1]}, ${accentRgb[2]}`;

        if (p.hasHalo) {
          const halo = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 4.2);
          halo.addColorStop(0, `rgba(${rgb}, ${(a * 0.45).toFixed(3)})`);
          halo.addColorStop(1, `rgba(${rgb}, 0)`);
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r * 4.2, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb}, ${a.toFixed(3)})`;
        ctx.fill();
      }

      driftVx *= 0.92;
      driftVy *= 0.92;
      scrollPulse *= 0.88;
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
      const dy = Math.max(-28, Math.min(28, curY - lastScrollY));
      lastScrollY = curY;
      driftVy = Math.max(-2.4, Math.min(2.4, driftVy - dy * 0.05));
      scrollPulse = Math.max(-3.5, Math.min(3.5, scrollPulse + Math.abs(dy) * 0.08));
      const nowStamp = performance.now();
      if (Math.abs(dy) > 3 && nowStamp - lastTrailStamp > 55) {
        lastTrailStamp = nowStamp;
        pushTrailPoint(width * (0.18 + Math.random() * 0.64), height * (dy > 0 ? 0.78 : 0.24), 0, -dy * 0.12, Math.random() > 0.3);
      }
    };

    const applyPointerDelta = (clientX, clientY) => {
      let dx = 0;
      let dy = 0;
      if (lastPointerX !== null && lastPointerY !== null) {
        dx = Math.max(-28, Math.min(28, clientX - lastPointerX));
        dy = Math.max(-28, Math.min(28, clientY - lastPointerY));
        driftVx = Math.max(-2.1, Math.min(2.1, driftVx + dx * 0.032));
        driftVy = Math.max(-2.1, Math.min(2.1, driftVy + dy * 0.032));
      }
      const nowStamp = performance.now();
      if (nowStamp - lastTrailStamp > 24 && Math.hypot(dx, dy) > 2) {
        lastTrailStamp = nowStamp;
        pushTrailPoint(clientX, clientY, dx, dy, trailPoints.length % 3 !== 0);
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

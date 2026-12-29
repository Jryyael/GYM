import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Lock, Sparkles } from 'lucide-react';

const SKIN_HALO_COLOR = {
  default: 'rgba(220, 38, 38, 0.24)',
  gold_champion: 'rgba(245, 158, 11, 0.3)',
  obsidian_vip: 'rgba(203, 213, 225, 0.24)',
  blood_crimson: 'rgba(225, 6, 0, 0.32)',
  black_horse_pro: 'rgba(59, 130, 246, 0.28)',
};

/**
 * Selector táctil horizontal 2.5D en arco (`framer-motion` + scroll-snap) para Skins VIP.
 */
export default function VipSkinsArcCarousel({
  catalog = [],
  skinVisualMeta = {},
  unlockedSet,
  normalizedActiveSkin = 'default',
  isUpdatingSkin = false,
  onSelectSkin,
}) {
  const trackRef = useRef(null);
  const cardRefs = useRef([]);
  const hasInitializedRef = useRef(false);

  const initialIdx = Math.max(
    0,
    catalog.findIndex((c) => c.id === normalizedActiveSkin)
  );
  const [centeredIdx, setCenteredIdx] = useState(initialIdx);

  const scrollToCardIdx = useCallback((idx, smooth = true) => {
    const track = trackRef.current;
    const card = cardRefs.current[idx];
    if (!track || !card) return;
    const targetLeft = card.offsetLeft - track.clientWidth / 2 + card.offsetWidth / 2;
    track.scrollTo({
      left: Math.max(0, targetLeft),
      behavior: smooth ? 'smooth' : 'auto',
    });
  }, []);

  useEffect(() => {
    const targetIdx = Math.max(
      0,
      catalog.findIndex((c) => c.id === normalizedActiveSkin)
    );
    setCenteredIdx(targetIdx);
    const id = window.requestAnimationFrame(() => {
      scrollToCardIdx(targetIdx, hasInitializedRef.current);
      hasInitializedRef.current = true;
    });
    return () => window.cancelAnimationFrame(id);
  }, [normalizedActiveSkin, catalog.length, scrollToCardIdx]);

  const handleTrackScroll = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    const centerPos = track.scrollLeft + track.clientWidth / 2;
    let bestIdx = 0;
    let bestDist = Infinity;
    cardRefs.current.forEach((node, idx) => {
      if (!node) return;
      const nodeCenter = node.offsetLeft + node.offsetWidth / 2;
      const dist = Math.abs(nodeCenter - centerPos);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = idx;
      }
    });
    setCenteredIdx((prev) => (prev !== bestIdx ? bestIdx : prev));
  }, []);

  const centeredSkin = catalog[centeredIdx] || catalog[0];
  const haloColor = SKIN_HALO_COLOR[centeredSkin?.id] || 'rgba(245, 158, 11, 0.24)';

  return (
    <section className="relative overflow-hidden bh-glass rounded-[28px] py-5 space-y-3.5">
      {/* Halo ambiental reactivo al color de la skin centrada */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-10 left-1/2 -translate-x-1/2 h-44 w-72 rounded-full blur-3xl transition-colors duration-500"
        style={{ backgroundColor: haloColor }}
      />

      <div className="relative px-5 flex items-center justify-between gap-2">
        <span className="text-[11px] font-black uppercase tracking-[0.16em] text-amber-300 flex items-center gap-1.5">
          <Sparkles className="h-3.5 w-3.5" /> Skins VIP
        </span>
        <span className="text-[11px] text-zinc-400 bh-tabular">
          {unlockedSet?.size ?? 1} / {catalog.length} desbloqueadas
        </span>
      </div>

      {/* Carrusel 2.5D en arco con scroll-snap suave */}
      <div
        ref={trackRef}
        onScroll={handleTrackScroll}
        style={{ paddingInline: 'max(18px, calc(50% - 92px))' }}
        className="relative flex items-center gap-3 overflow-x-auto snap-x snap-mandatory py-3 no-scrollbar"
      >
        {catalog.map((opt, idx) => {
          const meta = skinVisualMeta[opt.id] || {
            swatch: 'from-amber-400 via-red-600 to-zinc-900 border-white/30',
            cardBg: 'from-amber-500/20 via-zinc-900/60 to-black border-white/25',
            req: 'Premio VIP',
            label: opt.label,
          };
          const isUnlocked = Boolean(unlockedSet?.has(opt.id));
          const isSelected = normalizedActiveSkin === opt.id;
          const offset = idx - centeredIdx;
          const isCenter = offset === 0;
          const arcRotate = Math.max(-4, Math.min(4, offset * 3));

          return (
            <motion.button
              key={opt.id}
              ref={(el) => {
                cardRefs.current[idx] = el;
              }}
              type="button"
              disabled={isUpdatingSkin && isUnlocked}
              whileTap={{ scale: 0.96 }}
              animate={{
                scale: isCenter ? 1 : 0.92,
                y: isCenter ? 0 : 8,
                rotate: isCenter ? 0 : arcRotate,
                opacity: isUnlocked ? (isCenter ? 1 : 0.88) : isCenter ? 0.82 : 0.56,
              }}
              transition={{ type: 'spring', stiffness: 380, damping: 28 }}
              onClick={() => {
                scrollToCardIdx(idx, true);
                setCenteredIdx(idx);
                if (!isUnlocked) return;
                onSelectSkin?.(opt.id === 'default' ? '' : isSelected ? '' : opt.id);
              }}
              className={`relative shrink-0 snap-center w-[184px] overflow-hidden rounded-2xl border bg-gradient-to-br p-4 text-left flex flex-col justify-between gap-3.5 min-h-[112px] ${
                meta.cardBg
              } ${
                isSelected
                  ? 'ring-2 ring-amber-400/85 ring-offset-2 ring-offset-[#050507] shadow-[0_14px_30px_rgba(0,0,0,0.6)] cursor-pointer'
                  : isUnlocked
                  ? 'hover:brightness-110 cursor-pointer'
                  : 'grayscale-[30%] cursor-pointer'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  aria-hidden="true"
                  className={`h-7 w-7 rounded-xl border bg-gradient-to-br shrink-0 ${meta.swatch}`}
                />
                {isSelected ? (
                  <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[9px] font-black uppercase text-zinc-950 shadow">
                    ✓ Activa
                  </span>
                ) : !isUnlocked ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/50 px-2 py-0.5 text-[9px] font-bold text-zinc-300">
                    <Lock className="h-2.5 w-2.5 shrink-0" />
                    <span>{meta.req}</span>
                  </span>
                ) : null}
              </div>

              <div className="min-w-0">
                <div
                  className={`text-sm font-black tracking-tight truncate ${
                    isSelected ? 'text-amber-200' : 'text-white'
                  }`}
                >
                  {meta.label}
                </div>
                <div className="text-[11px] text-zinc-300/85 truncate mt-0.5">
                  {isUnlocked ? (isSelected ? 'Equipada ahora' : 'Tocar para usar') : 'Bloqueada'}
                </div>
              </div>
            </motion.button>
          );
        })}
      </div>

      {/* Indicadores compactos de arco */}
      <div className="relative flex items-center justify-center gap-1.5 pt-0.5">
        {catalog.map((opt, idx) => {
          const activeDot = idx === centeredIdx;
          return (
            <button
              key={`skin-dot-${opt.id}`}
              type="button"
              aria-label={`Ver skin ${opt.label}`}
              onClick={() => {
                setCenteredIdx(idx);
                scrollToCardIdx(idx, true);
              }}
              className={`h-1.5 rounded-full transition-all cursor-pointer ${
                activeDot ? 'w-5 bg-white' : 'w-1.5 bg-white/25 hover:bg-white/45'
              }`}
            />
          );
        })}
      </div>
    </section>
  );
}

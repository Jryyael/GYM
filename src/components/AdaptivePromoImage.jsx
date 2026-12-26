import React, { useEffect, useState } from 'react';
import { Maximize2 } from 'lucide-react';

// Caché persistente en memoria durante la sesión para eliminar cualquier brinco ("pop-in") al cambiar de pestaña
const promoImageRatioCache = new Map();

/**
 * Imagen adaptativa para anuncios y flyers:
 * - Cero pop-in al cambiar de pestaña gracias a `promoImageRatioCache` + `loading="eager"`.
 * - Si es vertical/flyer (`ratio < 0.92`): `object-contain` amplio sobre fondo ambiental difuminado.
 * - Si es horizontal/cuadrada (`ratio >= 0.92`): `object-cover` a todo lo ancho.
 * - Discreto ícono inferior derecho y toque directo para abrir Lightbox completo.
 */
export default function AdaptivePromoImage({
  src,
  alt = 'Anuncio del gimnasio',
  onExpand,
  className = '',
  showExpandHint = true,
}) {
  const cleanSrc = String(src || '').trim();
  const [meta, setMeta] = useState(() =>
    cleanSrc ? promoImageRatioCache.get(cleanSrc) || null : null
  );

  useEffect(() => {
    if (!cleanSrc) {
      setMeta(null);
      return;
    }
    const cached = promoImageRatioCache.get(cleanSrc) || null;
    setMeta(cached);
  }, [cleanSrc]);

  if (!cleanSrc) return null;

  const ratio = meta?.ratio || null;
  const isVerticalFlyer = ratio !== null && ratio < 0.92;

  const handleImgLoad = (e) => {
    const imgEl = e?.currentTarget;
    if (!imgEl) return;
    const w = Number(imgEl.naturalWidth || 0);
    const h = Number(imgEl.naturalHeight || 0);
    if (w > 0 && h > 0) {
      const nextRatio = w / h;
      const entry = { width: w, height: h, ratio: nextRatio };
      promoImageRatioCache.set(cleanSrc, entry);
      setMeta((prev) =>
        prev && Math.abs(prev.ratio - nextRatio) < 0.01 ? prev : entry
      );
    }
  };

  const handleExpandClick = (e) => {
    if (onExpand) {
      e.stopPropagation();
      onExpand({ url: cleanSrc, title: alt });
    }
  };

  return (
    <div
      role={onExpand ? 'button' : undefined}
      tabIndex={onExpand ? 0 : undefined}
      onClick={onExpand ? handleExpandClick : undefined}
      onKeyDown={
        onExpand
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleExpandClick(e);
              }
            }
          : undefined
      }
      style={
        ratio === null
          ? { aspectRatio: '16 / 10', minHeight: '220px' }
          : isVerticalFlyer
          ? { aspectRatio: String(Math.max(0.62, Math.min(0.92, ratio))), maxHeight: '480px' }
          : { aspectRatio: String(Math.max(0.92, Math.min(2.2, ratio))), maxHeight: '380px' }
      }
      className={`relative w-full rounded-2xl overflow-hidden border border-white/[0.08] bg-[#0B0C10] ${
        onExpand ? 'cursor-zoom-in group' : ''
      } ${className}`}
    >
      {/* Skeleton sutil oscuro mientras aún no se conoce proporción en primera carga */}
      {ratio === null && (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-br from-white/[0.05] via-white/[0.02] to-transparent animate-pulse"
        />
      )}

      {/* Fondo ambiental difuminado para flyers verticales */}
      {isVerticalFlyer && (
        <img
          src={cleanSrc}
          alt=""
          aria-hidden="true"
          loading="eager"
          decoding="async"
          className="pointer-events-none absolute inset-0 w-full h-full object-cover blur-2xl opacity-35 scale-110 select-none"
        />
      )}

      <img
        src={cleanSrc}
        alt={alt}
        loading="eager"
        decoding="async"
        onLoad={handleImgLoad}
        className={`relative z-10 w-full h-full transition-opacity duration-200 ${
          isVerticalFlyer ? 'object-contain max-h-[480px] mx-auto' : 'object-cover max-h-[380px]'
        }`}
      />

      {showExpandHint && onExpand && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-2.5 right-2.5 z-20 h-7 w-7 rounded-full border border-white/20 bg-black/60 backdrop-blur-md flex items-center justify-center text-white/90 group-hover:scale-105 transition"
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </span>
      )}
    </div>
  );
}

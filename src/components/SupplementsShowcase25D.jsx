import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ChevronLeft,
  ChevronRight,
  MessageCircle,
  Sparkles,
  X,
} from 'lucide-react';
import { formatMXN } from '../utils/storage';

const DEFAULT_FALLBACK_SUPPLEMENTS = [
  {
    id: 'sup-fallback-iso',
    nombre: 'Proteína ISO Zero',
    categoria: 'Suplementos / Scoops',
    sabor: 'Chocolate Suizo',
    formato: 'Scoop · 28g prot.',
    precioMXN: 55,
    stock: 20,
    stockMinimo: 5,
    imagenUrl: '',
    isFallbackSample: true,
  },
  {
    id: 'sup-fallback-pre',
    nombre: 'Pre-Entreno Nitro',
    categoria: 'Pre-entreno / Energía',
    sabor: 'Frutos Rojos',
    formato: 'Servicio · 300mg caf.',
    precioMXN: 45,
    stock: 16,
    stockMinimo: 5,
    imagenUrl: '',
    isFallbackSample: true,
  },
  {
    id: 'sup-fallback-hydra',
    nombre: 'Hydra Electrolitos Ice',
    categoria: 'Hidratación / Bebidas',
    sabor: 'Blue Ice',
    formato: 'Botella · 600ml',
    precioMXN: 30,
    stock: 24,
    stockMinimo: 6,
    imagenUrl: '',
    isFallbackSample: true,
  },
];

const CATEGORY_THEMES = {
  preworkout: {
    key: 'preworkout',
    badgeLabel: 'Energía',
    hex: '#EF4444',
    brightHex: '#FCA5A5',
    deepHex: '#991B1B',
    rgb: '239, 68, 68',
    haloGlow: 'rgba(239, 68, 68, 0.30)',
    cardBgGradient:
      'linear-gradient(160deg, rgba(185, 28, 28, 0.28) 0%, rgba(18, 9, 12, 0.94) 56%, rgba(7, 7, 10, 0.98) 100%)',
    activeBorder: 'rgba(248, 113, 113, 0.56)',
    idleBorder: 'rgba(239, 68, 68, 0.2)',
    ctaBg: 'rgba(220, 38, 38, 0.2)',
  },
  hydration: {
    key: 'hydration',
    badgeLabel: 'Hidratación',
    hex: '#22D3EE',
    brightHex: '#A5F3FC',
    deepHex: '#0E7490',
    rgb: '34, 211, 238',
    haloGlow: 'rgba(34, 211, 238, 0.28)',
    cardBgGradient:
      'linear-gradient(160deg, rgba(14, 116, 144, 0.28) 0%, rgba(9, 15, 22, 0.94) 56%, rgba(6, 8, 12, 0.98) 100%)',
    activeBorder: 'rgba(103, 232, 249, 0.54)',
    idleBorder: 'rgba(34, 211, 238, 0.2)',
    ctaBg: 'rgba(34, 211, 238, 0.16)',
  },
  protein: {
    key: 'protein',
    badgeLabel: 'Suplemento',
    hex: '#FBBF24',
    brightHex: '#FDE68A',
    deepHex: '#B45309',
    rgb: '251, 191, 36',
    haloGlow: 'rgba(245, 158, 11, 0.28)',
    cardBgGradient:
      'linear-gradient(160deg, rgba(180, 83, 9, 0.28) 0%, rgba(18, 13, 7, 0.94) 56%, rgba(8, 8, 10, 0.98) 100%)',
    activeBorder: 'rgba(253, 224, 71, 0.52)',
    idleBorder: 'rgba(245, 158, 11, 0.2)',
    ctaBg: 'rgba(245, 158, 11, 0.17)',
  },
  obsidian: {
    key: 'obsidian',
    badgeLabel: 'Barra',
    hex: '#CBD5E1',
    brightHex: '#F1F5F9',
    deepHex: '#475569',
    rgb: '203, 213, 225',
    haloGlow: 'rgba(203, 213, 225, 0.20)',
    cardBgGradient:
      'linear-gradient(160deg, rgba(148, 163, 184, 0.2) 0%, rgba(15, 16, 22, 0.95) 56%, rgba(7, 8, 11, 0.98) 100%)',
    activeBorder: 'rgba(226, 232, 240, 0.45)',
    idleBorder: 'rgba(255, 255, 255, 0.12)',
    ctaBg: 'rgba(255, 255, 255, 0.1)',
  },
};

function resolveSupplementCategoryTheme(item) {
  const hay = `${item?.categoria || item?.category || ''} ${item?.nombre || item?.name || ''}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (
    /pre[-\s]*entreno|pre\s*workout|nitro|c4|energ|cafein|monster|celsius|red\s*bull|burner|termogen/.test(
      hay
    )
  ) {
    return CATEGORY_THEMES.preworkout;
  }
  if (/agua|hidrat|hydra|electrolit|isotoni|suero\s*oral|gatorade|powerade|bebida|botella/.test(hay)) {
    return CATEGORY_THEMES.hydration;
  }
  if (
    /prote|whey|iso|isolate|casein|creatin|suplement|scoop|bcaa|amino|glutam|mass|gainer|colagen/.test(
      hay
    )
  ) {
    return CATEGORY_THEMES.protein;
  }
  if (/snack|barrita|barra|galleta|cookie|brownie|avena/.test(hay)) {
    return CATEGORY_THEMES.obsidian;
  }
  return CATEGORY_THEMES.obsidian;
}

function inferSupplementFlavor(item) {
  const explicit = String(item?.sabor || item?.flavor || '').trim();
  if (explicit) return explicit;
  const name = String(item?.nombre || '').trim();
  if (/choc/i.test(name)) return 'Chocolate';
  if (/vainilla|vanilla/i.test(name)) return 'Vainilla';
  if (/fresa|berry|frutos/i.test(name)) return 'Frutos Rojos';
  if (/c4|pre-entreno|pre\s*entreno/i.test(name)) return 'Punch / Citrus';
  if (/creatina/i.test(name)) return 'Pura 5g';
  if (/iso|isolate|suero|prote/i.test(name)) return 'Chocolate Suizo';
  if (/agua|electrolit|hydra/i.test(name)) return 'Fría · Barra';
  return 'Disponible';
}

function inferSupplementFormat(item) {
  const explicit = String(item?.formato || '').trim();
  if (explicit) return explicit;
  const unit = String(item?.unidad || '').trim().toLowerCase();
  const perBox = Number(item?.unidadesPorEnvase || 0);
  if (unit === 'scoop' || /scoop/i.test(item?.nombre || '')) {
    return perBox > 0 ? `Scoop (${perBox}/bote)` : '1 Scoop';
  }
  if (/bote|tarro|kg|lb/i.test(item?.nombre || '')) return 'Envase completo';
  if (unit && unit !== 'unidad') return unit.charAt(0).toUpperCase() + unit.slice(1);
  return 'Barra Gym';
}

function hasTransparentAlphaCandidate(src = '') {
  const s = String(src || '').trim();
  if (!s) return false;
  if (s.startsWith('/assets/')) return true;
  if (/^data:image\/(png|webp|svg\+xml)/i.test(s)) return true;
  return /\.(png|webp)(\?.*)?$/i.test(s);
}

function buildWhatsAppAskUrl(rawPhone, gymName, item, memberName = '') {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (digits.length < 10) return '';
  const e164 = digits.length === 10 ? `52${digits}` : digits;
  const cleanMember = String(memberName || '').trim();
  const cleanProduct = String(item?.nombre || '').trim() || 'este producto';
  const priceNum = Number(item?.precioMXN || 0);
  const priceTag = priceNum > 0 ? ` (${formatMXN(priceNum)})` : '';
  const memberPrefix = cleanMember ? `Soy ${cleanMember}. ` : '';
  const msg = `Hola ${gymName}, ${memberPrefix}quiero apartar o preguntar por ${cleanProduct}${priceTag} en barra.`;
  return `https://wa.me/${e164}?text=${encodeURIComponent(msg)}`;
}

/**
 * Emblema metálico/cristal con gradiente e iluminado interno por categoría cuando falta foto PNG.
 */
function CategorySilhouetteSVG({
  category = '',
  nombre = '',
  theme = CATEGORY_THEMES.obsidian,
  className = 'h-24 w-24',
}) {
  const uid = useId().replace(/:/g, '');
  const hay = `${category} ${nombre}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const gradGlassId = `bh-sup-glass-${uid}`;
  const gradCapId = `bh-sup-cap-${uid}`;
  const gradCoreId = `bh-sup-core-${uid}`;

  const defs = (
    <defs>
      <linearGradient id={gradGlassId} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor={theme.brightHex} stopOpacity="0.48" />
        <stop offset="48%" stopColor={theme.hex} stopOpacity="0.22" />
        <stop offset="100%" stopColor="#090A0F" stopOpacity="0.88" />
      </linearGradient>
      <linearGradient id={gradCapId} x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stopColor={theme.deepHex} stopOpacity="0.95" />
        <stop offset="45%" stopColor={theme.brightHex} stopOpacity="0.85" />
        <stop offset="100%" stopColor={theme.deepHex} stopOpacity="0.9" />
      </linearGradient>
      <radialGradient id={gradCoreId} cx="50%" cy="45%" r="55%">
        <stop offset="0%" stopColor={theme.brightHex} stopOpacity="0.52" />
        <stop offset="60%" stopColor={theme.hex} stopOpacity="0.18" />
        <stop offset="100%" stopColor={theme.hex} stopOpacity="0" />
      </radialGradient>
    </defs>
  );

  // Botella / Bebida / Hidratación
  if (/bebida|agua|electrolit|hydra|isotoni|suero\s*oral|botella|gatorade|powerade|monster|celsius/.test(hay)) {
    return (
      <svg viewBox="0 0 96 96" fill="none" aria-hidden="true" className={className}>
        {defs}
        <circle cx="48" cy="52" r="30" fill={`url(#${gradCoreId})`} />
        <rect x="39" y="10" width="18" height="8" rx="2.5" fill={`url(#${gradCapId})`} stroke={theme.brightHex} strokeOpacity="0.65" strokeWidth="1.4" />
        <path d="M36 22C36 19.5 38 18 40.5 18H55.5C58 18 60 19.5 60 22L63 31V76C63 80.4 59.4 84 55 84H41C36.6 84 33 80.4 33 76V31L36 22Z" fill={`url(#${gradGlassId})`} stroke={theme.brightHex} strokeOpacity="0.62" strokeWidth="1.7" />
        <path d="M38 28V74" stroke="#FFFFFF" strokeOpacity="0.34" strokeWidth="2.2" strokeLinecap="round" />
        <rect x="34" y="42" width="28" height="19" rx="3.5" fill={theme.hex} fillOpacity="0.22" stroke={theme.brightHex} strokeOpacity="0.38" strokeWidth="1" />
        <path d="M48 45.5L43.5 52.5H47.6L46.7 57.5L52.2 50H48L48 45.5Z" fill={theme.brightHex} />
      </svg>
    );
  }

  // Barra / Snack / Galleta
  if (/snack|barra|barrita|galleta|cookie|brownie|avena/.test(hay)) {
    return (
      <svg viewBox="0 0 96 96" fill="none" aria-hidden="true" className={className}>
        {defs}
        <circle cx="48" cy="48" r="28" fill={`url(#${gradCoreId})`} />
        <rect x="17" y="33" width="62" height="30" rx="8" transform="rotate(-11 48 48)" fill={`url(#${gradGlassId})`} stroke={theme.brightHex} strokeOpacity="0.6" strokeWidth="1.7" />
        <path d="M26 39L64 31" stroke="#FFFFFF" strokeOpacity="0.35" strokeWidth="2" strokeLinecap="round" />
        <rect x="35" y="40" width="26" height="16" rx="4" transform="rotate(-11 48 48)" fill={theme.hex} fillOpacity="0.28" stroke={theme.brightHex} strokeOpacity="0.45" strokeWidth="1.1" />
        <circle cx="48" cy="48" r="3.5" fill={theme.brightHex} />
      </svg>
    );
  }

  // Bote Pre-entreno / Energía
  if (/pre|nitro|c4|energ|cafein|burner|termogen/.test(hay)) {
    return (
      <svg viewBox="0 0 96 96" fill="none" aria-hidden="true" className={className}>
        {defs}
        <circle cx="48" cy="52" r="30" fill={`url(#${gradCoreId})`} />
        <rect x="30" y="19" width="36" height="10" rx="3.5" fill={`url(#${gradCapId})`} stroke={theme.brightHex} strokeOpacity="0.65" strokeWidth="1.4" />
        <rect x="26" y="29" width="44" height="50" rx="10" fill={`url(#${gradGlassId})`} stroke={theme.brightHex} strokeOpacity="0.62" strokeWidth="1.7" />
        <path d="M32 35V72" stroke="#FFFFFF" strokeOpacity="0.32" strokeWidth="2.2" strokeLinecap="round" />
        <rect x="27" y="42" width="42" height="22" rx="3" fill={theme.hex} fillOpacity="0.22" stroke={theme.brightHex} strokeOpacity="0.4" strokeWidth="1" />
        <path d="M49.5 45L43.5 54H48.5L47 61L54 51.5H49L49.5 45Z" fill={theme.brightHex} />
      </svg>
    );
  }

  // Bote grande Proteína / Creatina / Suplemento
  return (
    <svg viewBox="0 0 96 96" fill="none" aria-hidden="true" className={className}>
      {defs}
      <circle cx="48" cy="52" r="31" fill={`url(#${gradCoreId})`} />
      <rect x="27" y="13" width="42" height="11" rx="3.8" fill={`url(#${gradCapId})`} stroke={theme.brightHex} strokeOpacity="0.65" strokeWidth="1.4" />
      <path d="M25 24H71L73.5 32.5V74.5C73.5 79.5 69.5 83.5 64.5 83.5H31.5C26.5 83.5 22.5 79.5 22.5 74.5V32.5L25 24Z" fill={`url(#${gradGlassId})`} stroke={theme.brightHex} strokeOpacity="0.62" strokeWidth="1.7" />
      <path d="M29 33V73" stroke="#FFFFFF" strokeOpacity="0.32" strokeWidth="2.2" strokeLinecap="round" />
      <rect x="24" y="40" width="48" height="25" rx="3" fill={theme.hex} fillOpacity="0.22" stroke={theme.brightHex} strokeOpacity="0.42" strokeWidth="1" />
      <circle cx="48" cy="52.5" r="7.5" fill={theme.hex} fillOpacity="0.2" stroke={theme.brightHex} strokeWidth="1.7" />
      <path d="M44.5 52.5H51.5M48 49V56" stroke={theme.brightHex} strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Vitrina Coverflow 3D infinita (60 FPS GPU, zero scrollbar) para Barra & Suplementos en `/mi-gym`.
 */
function SupplementsShowcase25D({
  products = [],
  gymName = 'BLACK HORSE',
  gymAccentHex = '#DC2626',
  whatsappNumber = '',
  memberName = '',
}) {
  const scrollerRef = useRef(null);
  const cardRefs = useRef([]);
  const rafRef = useRef(0);
  const loopSettleTimerRef = useRef(null);
  const isRepositioningRef = useRef(false);
  const activeRenderIdxRef = useRef(0);
  const [activeRenderIdx, setActiveRenderIdx] = useState(0);
  const [activeIdx, setActiveIdx] = useState(0);
  const [selectedItem, setSelectedItem] = useState(null);
  const [failedImageIds, setFailedImageIds] = useState({});

  const showcaseItems = useMemo(() => {
    const rawList = (Array.isArray(products) ? products : []).filter(
      (p) => p && typeof p === 'object' && p.is_active !== false && p.activo !== false
    );
    const supplementList = rawList.filter((p) => {
      const cat = String(p.categoria || p.category || '').toLowerCase();
      const name = String(p.nombre || p.name || '').toLowerCase();
      return /suplement|scoop|prote|creatina|pre|amino|bcaa|l-carnitina|hydra|electrolit|barra|bebida|agua/.test(
        `${cat} ${name}`
      );
    });
    const source = supplementList.length > 0 ? supplementList : rawList;
    const mapped =
      source.length > 0
        ? source.slice(0, 14).map((p, idx) => {
            const name = String(p.nombre || p.name || `Suplemento ${idx + 1}`).trim();
            const rawImg = String(p.imagenUrl || p.imagen_url || p.image_url || '').trim();
            return {
              id: String(p.id || `sup-${idx}`),
              nombre: name,
              categoria: String(p.categoria || p.category || 'Suplementos').trim(),
              sabor: inferSupplementFlavor(p),
              formato: inferSupplementFormat(p),
              precioMXN: Math.max(0, Number(p.precioMXN ?? p.sale_price ?? p.price ?? 0) || 0),
              stock: Math.max(0, Number(p.stock ?? 0) || 0),
              stockMinimo: Math.max(1, Number(p.stockMinimo ?? p.stock_minimo ?? 5) || 5),
              imagenUrl: rawImg,
              isFallbackSample: false,
            };
          })
        : DEFAULT_FALLBACK_SUPPLEMENTS;

    // Agotados siempre al final conservando orden relativo
    return [...mapped].sort((a, b) => {
      const aOut = Number(a.stock) <= 0 ? 1 : 0;
      const bOut = Number(b.stock) <= 0 ? 1 : 0;
      return aOut - bOut;
    });
  }, [products]);

  const itemCount = showcaseItems.length;
  const isInfinite = itemCount >= 2;
  const renderList = useMemo(() => {
    if (!isInfinite) {
      return showcaseItems.map((item, realIdx) => ({
        item,
        realIdx,
        copyIdx: 0,
        renderKey: `${item.id}-0`,
      }));
    }
    const copies = [];
    for (let c = 0; c < 3; c += 1) {
      showcaseItems.forEach((item, realIdx) => {
        copies.push({
          item,
          realIdx,
          copyIdx: c,
          renderKey: `${item.id}-c${c}`,
        });
      });
    }
    return copies;
  }, [showcaseItems, isInfinite]);

  const centerOnRenderIndex = useCallback((el, renderIdx, smooth = false) => {
    const card = cardRefs.current[renderIdx];
    if (!el || !card) return;
    const leftTarget = card.offsetLeft - (el.clientWidth - card.offsetWidth) / 2;
    if (!smooth) {
      const prevBehavior = el.style.scrollBehavior;
      el.style.scrollBehavior = 'auto';
      el.scrollLeft = Math.max(0, leftTarget);
      el.style.scrollBehavior = prevBehavior;
    } else {
      el.scrollTo({ left: Math.max(0, leftTarget), behavior: 'smooth' });
    }
  }, []);

  const apply3DCoverflowTransforms = useCallback(() => {
    const el = scrollerRef.current;
    if (!el || itemCount === 0) return;
    const viewportCenter = el.scrollLeft + el.clientWidth / 2;
    let closestRenderIdx = 0;
    let minDistance = Infinity;

    cardRefs.current.forEach((node, idx) => {
      if (!node) return;
      const cardCenter = node.offsetLeft + node.offsetWidth / 2;
      const norm = Math.max(
        -1.35,
        Math.min(1.35, (cardCenter - viewportCenter) / Math.max(190, node.offsetWidth))
      );
      const absNorm = Math.abs(norm);
      if (absNorm < minDistance) {
        minDistance = absNorm;
        closestRenderIdx = idx;
      }

      const scale = Math.max(0.88, 1 - Math.min(1, absNorm) * 0.115);
      const rotateY = Math.max(-22, Math.min(22, -norm * 19));
      const translateY = Math.min(1, absNorm) * 10;
      const translateZ = -Math.min(1.2, absNorm) * 28;
      const opacity = Math.max(0.56, 1 - absNorm * 0.36);
      const zIdx = Math.max(1, Math.round(40 - absNorm * 22));

      node.style.transform = `perspective(1050px) translate3d(0, ${translateY.toFixed(
        2
      )}px, ${translateZ.toFixed(2)}px) scale(${scale.toFixed(4)}) rotateY(${rotateY.toFixed(
        2
      )}deg)`;
      node.style.opacity = opacity.toFixed(3);
      node.style.zIndex = String(zIdx);
    });

    activeRenderIdxRef.current = closestRenderIdx;
    const realIdx = ((closestRenderIdx % itemCount) + itemCount) % itemCount;
    setActiveRenderIdx((prev) => (prev !== closestRenderIdx ? closestRenderIdx : prev));
    setActiveIdx((prev) => (prev !== realIdx ? realIdx : prev));
  }, [itemCount]);

  // Recentrarse silenciosamente al entrar a la copia 0 o 2 tras terminar desplazamiento
  const recenterLoopIfNeeded = useCallback(() => {
    const el = scrollerRef.current;
    if (!el || !isInfinite || itemCount < 2 || isRepositioningRef.current) return;
    const currRender = activeRenderIdxRef.current;
    if (currRender >= itemCount && currRender < itemCount * 2) return;
    const realIdx = ((currRender % itemCount) + itemCount) % itemCount;
    const middleIdx = itemCount + realIdx;
    const currNode = cardRefs.current[currRender];
    const middleNode = cardRefs.current[middleIdx];
    if (!currNode || !middleNode) return;

    const deltaX = middleNode.offsetLeft - currNode.offsetLeft;
    if (deltaX === 0) return;

    isRepositioningRef.current = true;
    const prevBehavior = el.style.scrollBehavior;
    el.style.scrollBehavior = 'auto';
    el.scrollLeft += deltaX;
    el.style.scrollBehavior = prevBehavior;
    activeRenderIdxRef.current = middleIdx;
    apply3DCoverflowTransforms();
    requestAnimationFrame(() => {
      isRepositioningRef.current = false;
    });
  }, [isInfinite, itemCount, apply3DCoverflowTransforms]);

  useEffect(() => {
    cardRefs.current = cardRefs.current.slice(0, renderList.length);
    const el = scrollerRef.current;
    if (el && isInfinite && itemCount >= 2) {
      requestAnimationFrame(() => {
        centerOnRenderIndex(el, itemCount, false);
        activeRenderIdxRef.current = itemCount;
        apply3DCoverflowTransforms();
      });
    } else if (el && itemCount === 1) {
      requestAnimationFrame(() => {
        centerOnRenderIndex(el, 0, false);
        activeRenderIdxRef.current = 0;
        apply3DCoverflowTransforms();
      });
    } else {
      apply3DCoverflowTransforms();
    }

    const onResize = () => apply3DCoverflowTransforms();
    window.addEventListener('resize', onResize, { passive: true });
    return () => {
      window.removeEventListener('resize', onResize);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (loopSettleTimerRef.current) clearTimeout(loopSettleTimerRef.current);
    };
  }, [renderList.length, isInfinite, itemCount, centerOnRenderIndex, apply3DCoverflowTransforms]);

  const handleScroll = () => {
    if (isRepositioningRef.current) return;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(apply3DCoverflowTransforms);

    if (isInfinite) {
      if (loopSettleTimerRef.current) clearTimeout(loopSettleTimerRef.current);
      loopSettleTimerRef.current = setTimeout(recenterLoopIfNeeded, 110);
    }
  };

  const scrollStepBy = (delta) => {
    const el = scrollerRef.current;
    if (!el || itemCount === 0) return;
    if (!isInfinite) {
      const target = Math.max(0, Math.min(itemCount - 1, activeRenderIdxRef.current + delta));
      centerOnRenderIndex(el, target, true);
      return;
    }
    const curr = activeRenderIdxRef.current;
    let next = curr + delta;
    if (next < 0 || next >= renderList.length) {
      const realIdx = ((curr % itemCount) + itemCount) % itemCount;
      const middleBase = itemCount + realIdx;
      centerOnRenderIndex(el, middleBase, false);
      next = middleBase + delta;
    }
    centerOnRenderIndex(el, next, true);
  };

  const scrollToRealIndex = (targetRealIdx) => {
    const el = scrollerRef.current;
    if (!el || itemCount === 0) return;
    const clampedReal = ((targetRealIdx % itemCount) + itemCount) % itemCount;
    const targetRender = isInfinite ? itemCount + clampedReal : clampedReal;
    centerOnRenderIndex(el, targetRender, true);
  };

  if (itemCount === 0) return null;

  const centeredItem = showcaseItems[activeIdx] || showcaseItems[0];
  const centeredTheme = resolveSupplementCategoryTheme(centeredItem);
  const selectedTheme = selectedItem ? resolveSupplementCategoryTheme(selectedItem) : null;

  return (
    <>
      <section
        aria-label="Suplementos en barra"
        className="relative overflow-hidden bh-glass-panel bh-specular-top rounded-[28px] pt-5 pb-4 space-y-1.5"
      >
        {/* Halo ambiental superior reactivo a la categoría del producto centrado */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-12 left-1/2 -translate-x-1/2 h-48 w-72 rounded-full transition-colors duration-300"
          style={{
            background: `radial-gradient(circle, ${centeredTheme.haloGlow} 0%, transparent 72%)`,
          }}
        />

        <div className="relative z-10 flex items-center justify-between gap-2 px-4 sm:px-5">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles
              className="h-3.5 w-3.5 shrink-0 transition-colors duration-300"
              style={{ color: centeredTheme.hex || gymAccentHex }}
            />
            <h2 className="bh-kicker text-zinc-100 truncate">Barra &amp; Suplementos</h2>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {itemCount > 1 && (
              <div className="hidden sm:flex items-center gap-1 mr-1">
                <button
                  type="button"
                  onClick={() => scrollStepBy(-1)}
                  aria-label="Anterior suplemento"
                  className="h-7 w-7 rounded-full border border-white/10 bg-white/[0.04] hover:bg-white/[0.1] flex items-center justify-center text-zinc-200 cursor-pointer transition"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollStepBy(1)}
                  aria-label="Siguiente suplemento"
                  className="h-7 w-7 rounded-full border border-white/10 bg-white/[0.04] hover:bg-white/[0.1] flex items-center justify-center text-zinc-200 cursor-pointer transition"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
            <span className="rounded-full border border-white/[0.1] bg-black/35 px-2.5 py-0.5 font-mono text-[10px] font-bold text-zinc-300 bh-tabular">
              {itemCount}
            </span>
          </div>
        </div>

        {/* Carrusel Coverflow 3D infinito sin scrollbar visible */}
        <div
          ref={scrollerRef}
          onScroll={handleScroll}
          style={{
            scrollbarWidth: 'none',
            msOverflowStyle: 'none',
            perspective: '1100px',
            perspectiveOrigin: '50% 56%',
            paddingInline: itemCount === 1 ? 'max(16px, calc(50% - 112px))' : '14px',
          }}
          className="no-scrollbar relative z-10 flex items-stretch gap-3 overflow-x-auto snap-x snap-mandatory pt-14 pb-3"
        >
          {renderList.map(({ item, renderKey }, renderIdx) => {
            const theme = resolveSupplementCategoryTheme(item);
            const imgFailed = Boolean(failedImageIds[item.id]);
            const resolvedSrc = !imgFailed ? item.imagenUrl || '' : '';
            const isAlphaPng = hasTransparentAlphaCandidate(resolvedSrc);
            const isOutOfStock = Number(item.stock) <= 0;
            const isLowStock = !isOutOfStock && Number(item.stock) <= Number(item.stockMinimo || 5);
            const isCenter = renderIdx === activeRenderIdx;
            const availabilityText = isOutOfStock
              ? 'Agotado'
              : isLowStock
              ? 'Pocas'
              : 'En barra';

            return (
              <article
                key={renderKey}
                ref={(node) => {
                  cardRefs.current[renderIdx] = node;
                }}
                onClick={() => {
                  if (!isCenter && scrollerRef.current) {
                    centerOnRenderIndex(scrollerRef.current, renderIdx, true);
                  }
                }}
                style={{
                  willChange: 'transform, opacity',
                  transformStyle: 'preserve-3d',
                }}
                className="relative w-[224px] sm:w-[240px] shrink-0 snap-center cursor-pointer"
              >
                <div
                  style={{
                    backgroundImage: theme.cardBgGradient,
                    borderColor: isCenter ? theme.activeBorder : theme.idleBorder,
                    boxShadow: isCenter
                      ? `0 22px 46px rgba(0, 0, 0, 0.78), 0 0 28px -8px ${theme.haloGlow}, inset 0 1px 0 rgba(255, 255, 255, 0.22)`
                      : '0 14px 28px rgba(0, 0, 0, 0.58), inset 0 1px 0 rgba(255, 255, 255, 0.08)',
                  }}
                  className={`bh-specular-top relative rounded-[26px] border px-4 pt-2 pb-4 overflow-visible transition-colors duration-200 ${
                    isOutOfStock ? 'opacity-60 saturate-50' : ''
                  }`}
                >
                  {/* Halo radial difuso por categoría detrás del producto */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-8 left-1/2 -translate-x-1/2 h-32 w-40 rounded-full transition-opacity duration-200"
                    style={{
                      opacity: isCenter ? 0.72 : 0.25,
                      background: `radial-gradient(circle, rgba(${theme.rgb}, 0.36) 0%, rgba(${theme.rgb}, 0.1) 52%, transparent 76%)`,
                    }}
                  />

                  {/* Escenario pedestal 2.5D flotante */}
                  <div className="relative -mt-12 mb-2 flex flex-col items-center justify-center h-28 overflow-visible">
                    {/* Aro luminoso elíptico del pedestal */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute bottom-1.5 left-1/2 h-8 w-28 rounded-[100%] border transition-all duration-300"
                      style={{
                        borderColor: `rgba(${theme.rgb}, ${isCenter ? 0.72 : 0.32})`,
                        background: `radial-gradient(ellipse at center, rgba(${theme.rgb}, ${
                          isCenter ? 0.26 : 0.1
                        }) 0%, transparent 72%)`,
                        transform: 'translateX(-50%) perspective(240px) rotateX(69deg)',
                        boxShadow: isCenter ? `0 0 20px rgba(${theme.rgb}, 0.42)` : 'none',
                      }}
                    />

                    {/* Producto PNG o emblema metálico/cristal con levitación GPU */}
                    <div className={isCenter && !isOutOfStock ? 'bh-float-slow' : ''}>
                      {resolvedSrc ? (
                        <img
                          src={resolvedSrc}
                          alt={item.nombre}
                          loading="lazy"
                          decoding="async"
                          onError={() =>
                            setFailedImageIds((prev) => ({ ...prev, [item.id]: true }))
                          }
                          className="relative z-10 h-28 w-28 object-contain pointer-events-none select-none transition-transform duration-300"
                          style={
                            isAlphaPng
                              ? {
                                  filter:
                                    'brightness(0.98) contrast(1.06) drop-shadow(0 18px 22px rgba(0, 0, 0, 0.92))',
                                }
                              : {
                                  WebkitMaskImage:
                                    'radial-gradient(ellipse 72% 76% at 50% 48%, #000 50%, rgba(0,0,0,0.45) 74%, transparent 98%)',
                                  maskImage:
                                    'radial-gradient(ellipse 72% 76% at 50% 48%, #000 50%, rgba(0,0,0,0.45) 74%, transparent 98%)',
                                  filter:
                                    'brightness(0.95) contrast(1.08) drop-shadow(0 16px 20px rgba(0, 0, 0, 0.9))',
                                }
                          }
                        />
                      ) : (
                        <div className="relative z-10 h-24 w-24 flex items-center justify-center drop-shadow-[0_16px_20px_rgba(0,0,0,0.92)]">
                          <CategorySilhouetteSVG
                            category={item.categoria}
                            nombre={item.nombre}
                            theme={theme}
                            className="h-22 w-22"
                          />
                        </div>
                      )}
                    </div>

                    {/* Sombra elíptica de contacto */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none relative z-0 -mt-1.5 h-2.5 w-20 rounded-full bg-black/95 blur-[3.5px]"
                    />
                  </div>

                  {/* Información + badges + CTA */}
                  <div className="relative z-10 space-y-2.5 text-center">
                    <div className="space-y-0.5">
                      <span
                        style={{
                          color: theme.brightHex,
                          borderColor: `rgba(${theme.rgb}, 0.3)`,
                          backgroundColor: `rgba(${theme.rgb}, 0.1)`,
                        }}
                        className="inline-block rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-[0.14em]"
                      >
                        {theme.badgeLabel}
                      </span>
                      <h3 className="text-sm font-black tracking-tight text-white leading-snug line-clamp-1 pt-0.5">
                        {item.nombre}
                      </h3>
                      <div className="font-mono text-sm font-black text-white bh-tabular">
                        {item.precioMXN > 0 ? `${formatMXN(item.precioMXN)}` : 'Consultar'}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-center gap-1 text-[9.5px] font-bold">
                      <span className="rounded-full border border-white/12 bg-black/35 px-2 py-0.5 text-zinc-200 truncate max-w-[100px]">
                        {item.sabor}
                      </span>
                      <span className="rounded-full border border-white/12 bg-black/35 px-2 py-0.5 text-zinc-300 truncate max-w-[96px]">
                        {item.formato}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 ${
                          isOutOfStock
                            ? 'border-zinc-700 bg-zinc-900/80 text-zinc-400'
                            : isLowStock
                            ? 'border-amber-400/35 bg-amber-500/12 text-amber-200'
                            : 'border-emerald-400/35 bg-emerald-500/12 text-emerald-200'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            isOutOfStock
                              ? 'bg-zinc-500'
                              : isLowStock
                              ? 'bg-amber-400'
                              : 'bg-emerald-400'
                          }`}
                        />
                        <span>{availabilityText}</span>
                      </span>
                    </div>

                    <motion.button
                      type="button"
                      disabled={isOutOfStock}
                      whileTap={isOutOfStock ? undefined : { scale: 0.98 }}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (!isCenter && scrollerRef.current) {
                          centerOnRenderIndex(scrollerRef.current, renderIdx, true);
                          return;
                        }
                        if (!isOutOfStock) setSelectedItem(item);
                      }}
                      style={
                        isOutOfStock
                          ? undefined
                          : isCenter
                          ? {
                              borderColor: theme.activeBorder,
                              backgroundColor: theme.ctaBg,
                              boxShadow: `0 6px 20px -6px ${theme.haloGlow}, inset 0 1px 0 rgba(255, 255, 255, 0.22)`,
                            }
                          : {
                              borderColor: 'rgba(255, 255, 255, 0.14)',
                              backgroundColor: 'rgba(255, 255, 255, 0.05)',
                            }
                      }
                      className={`w-full rounded-xl border py-2 px-3 text-[11px] font-extrabold transition-[filter,transform,border-color,background-color] duration-200 active:scale-[0.98] ${
                        isOutOfStock
                          ? 'border-white/10 bg-white/[0.03] text-zinc-400 cursor-not-allowed opacity-75'
                          : 'text-white hover:brightness-115 cursor-pointer backdrop-blur-md'
                      }`}
                    >
                      {isOutOfStock ? 'Temporalmente agotado' : 'Consultar en barra'}
                    </motion.button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        {/* Puntos indicadores sincronizados */}
        {itemCount > 1 && (
          <div className="relative z-10 flex items-center justify-center gap-1.5 pt-0.5">
            {showcaseItems.slice(0, 12).map((it, dotIdx) => {
              const activeDot = dotIdx === activeIdx;
              return (
                <button
                  key={`sup-dot-${it.id}`}
                  type="button"
                  aria-label={`Ver suplemento ${dotIdx + 1}`}
                  onClick={() => scrollToRealIndex(dotIdx)}
                  style={
                    activeDot
                      ? { backgroundColor: centeredTheme.brightHex || '#FFFFFF' }
                      : undefined
                  }
                  className={`h-1.5 rounded-full transition-all cursor-pointer ${
                    activeDot ? 'w-5 shadow-xs' : 'w-1.5 bg-white/25 hover:bg-white/45'
                  }`}
                />
              );
            })}
          </div>
        )}
      </section>

      {/* Sheet de detalle al pulsar Consultar en barra */}
      {selectedItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={selectedItem.nombre}
          onClick={() => setSelectedItem(null)}
          className="fixed inset-0 z-[85] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl border border-white/12 bg-[#0C0D12] p-5 text-white shadow-2xl space-y-4"
            style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 1.25rem)' }}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[10px] font-black uppercase tracking-[0.18em] text-zinc-400">
                  BARRA · {gymName}
                </div>
                <h3 className="text-lg font-black text-white leading-snug mt-0.5">
                  {selectedItem.nombre}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                aria-label="Cerrar detalle"
                className="h-8 w-8 rounded-full border border-white/15 bg-white/[0.06] flex items-center justify-center text-zinc-300 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div
              style={{
                borderColor: `rgba(${(selectedTheme || centeredTheme).rgb}, 0.28)`,
                background: `linear-gradient(155deg, rgba(${(selectedTheme || centeredTheme).rgb}, 0.14) 0%, rgba(255, 255, 255, 0.03) 100%)`,
              }}
              className="flex items-center gap-4 rounded-2xl border p-3.5"
            >
              {selectedItem.imagenUrl && !failedImageIds[selectedItem.id] ? (
                <img
                  src={selectedItem.imagenUrl}
                  alt={selectedItem.nombre}
                  className="h-20 w-20 object-contain shrink-0 pointer-events-none"
                  style={{
                    filter: 'drop-shadow(0 12px 16px rgba(0, 0, 0, 0.9))',
                  }}
                />
              ) : (
                <div className="h-20 w-20 flex items-center justify-center shrink-0">
                  <CategorySilhouetteSVG
                    category={selectedItem.categoria}
                    nombre={selectedItem.nombre}
                    theme={selectedTheme || centeredTheme}
                    className="h-18 w-18"
                  />
                </div>
              )}
              <div className="min-w-0 space-y-1 text-xs">
                <div className="font-mono text-base font-black text-white bh-tabular">
                  {selectedItem.precioMXN > 0 ? formatMXN(selectedItem.precioMXN) : 'Consultar precio'}
                </div>
                <div className="text-zinc-300">Sabor / Perfil: {selectedItem.sabor}</div>
                <div className="text-zinc-400">Formato: {selectedItem.formato}</div>
                <div
                  className={`font-bold ${
                    selectedItem.stock > 0 ? 'text-emerald-300' : 'text-zinc-400'
                  }`}
                >
                  {selectedItem.stock > 0
                    ? `Disponible en recepción (${selectedItem.stock} en stock)`
                    : 'Temporalmente agotado en barra'}
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              {(() => {
                const waUrl = buildWhatsAppAskUrl(
                  whatsappNumber,
                  gymName,
                  selectedItem,
                  memberName
                );
                if (!waUrl) return null;
                return (
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full rounded-2xl border border-emerald-400/40 bg-emerald-500/15 hover:bg-emerald-500/25 py-2.5 px-4 text-xs font-black text-emerald-200 inline-flex items-center justify-center gap-2 transition"
                  >
                    <MessageCircle className="h-4 w-4" />
                    <span>Apartar o preguntar por WhatsApp</span>
                  </a>
                );
              })()}
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                className="w-full rounded-2xl border border-white/12 bg-white/[0.06] hover:bg-white/[0.12] py-2.5 text-xs font-bold text-zinc-200 cursor-pointer"
              >
                {/scoop/i.test(`${selectedItem?.nombre || ''} ${selectedItem?.formato || ''}`)
                  ? 'Pide tu scoop directo en recepción'
                  : 'Pídelo directo en recepción'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default React.memo(SupplementsShowcase25D);

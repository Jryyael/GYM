import React, { useState } from 'react';

export const PRODUCT_CATEGORY_OPTIONS = [
  { id: 'agua', label: 'Aguas' },
  { id: 'energetica', label: 'Bebidas Energéticas' },
  { id: 'electrolitos', label: 'Electrolitos / Hidratación' },
  { id: 'scoop', label: 'Suplementos / Scoop' },
  { id: 'shaker', label: 'Shakers / Vasos' },
  { id: 'playera', label: 'Playeras / Tops' },
  { id: 'straps', label: 'Straps / Accesorios' },
  { id: 'pantalon', label: 'Pantalones / Shorts / Pants' },
];

const CATEGORY_META = {
  agua: {
    label: 'Aguas',
    bgClass: 'bg-sky-50 border-sky-200',
    badgeClass: 'bg-sky-100 text-sky-900 border-sky-300',
  },
  energetica: {
    label: 'Bebidas Energéticas',
    bgClass: 'bg-blue-50 border-blue-200',
    badgeClass: 'bg-blue-100 text-blue-900 border-blue-300',
  },
  electrolitos: {
    label: 'Electrolitos',
    bgClass: 'bg-pink-50 border-pink-200',
    badgeClass: 'bg-pink-100 text-pink-900 border-pink-300',
  },
  scoop: {
    label: 'Suplementos / Scoop',
    bgClass: 'bg-amber-50 border-amber-200',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
  },
  shaker: {
    label: 'Shakers / Vasos',
    bgClass: 'bg-emerald-50 border-emerald-200',
    badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  },
  playera: {
    label: 'Playeras / Tops',
    bgClass: 'bg-slate-100 border-slate-200',
    badgeClass: 'bg-slate-200 text-slate-900 border-slate-300',
  },
  straps: {
    label: 'Straps / Accesorios',
    bgClass: 'bg-zinc-100 border-zinc-300',
    badgeClass: 'bg-zinc-200 text-zinc-900 border-zinc-300',
  },
  pantalon: {
    label: 'Pantalones / Shorts',
    bgClass: 'bg-violet-50 border-violet-200',
    badgeClass: 'bg-violet-100 text-violet-900 border-violet-300',
  },
};

function normText(v = '') {
  return String(v || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/** Mapea cualquier categoría guardada o nombre de producto a una de las 8 categorías SVG oficiales. */
export function resolveProductCategoryKey(category = '', productName = '') {
  const cat = normText(category);
  const name = normText(productName);

  if (cat === 'agua' || cat === 'aguas') return 'agua';
  if (cat === 'energetica' || cat.includes('energet')) return 'energetica';
  if (cat === 'electrolitos' || cat.includes('electrolit') || cat.includes('hidrat')) return 'electrolitos';
  if (cat === 'scoop' || cat.includes('suplement') || cat.includes('prote') || cat.includes('creatin')) return 'scoop';
  if (cat === 'shaker' || cat.includes('shaker') || cat.includes('vaso')) return 'shaker';
  if (cat === 'playera' || cat.includes('playera') || cat.includes('top') || cat.includes('camisa')) return 'playera';
  if (cat === 'straps' || cat.includes('strap') || cat.includes('munequera')) return 'straps';
  if (cat === 'pantalon' || cat.includes('pantalon') || cat.includes('short') || cat.includes('jogger') || cat.includes('pants')) {
    return 'pantalon';
  }

  // Fallback by product name for legacy categories ('Bebidas', 'Ropa / Accesorios', etc.)
  if (name.includes('agua')) return 'agua';
  if (name.includes('electrolit') || name.includes('suero') || name.includes('gatorade')) return 'electrolitos';
  if (name.includes('c4') || name.includes('monster') || name.includes('red bull') || name.includes('energy')) return 'energetica';
  if (name.includes('scoop') || name.includes('prote') || name.includes('creatin') || name.includes('pre-entreno')) return 'scoop';
  if (name.includes('shaker') || name.includes('vaso')) return 'shaker';
  if (name.includes('strap') || name.includes('cinturon') || name.includes('guante')) return 'straps';
  if (name.includes('short') || name.includes('pantalon') || name.includes('jogger') || name.includes('pants')) return 'pantalon';
  if (name.includes('playera') || name.includes('top') || name.includes('hoodie')) return 'playera';

  if (cat.includes('bebida')) return 'agua';
  if (cat.includes('ropa') || cat.includes('accesor')) return 'playera';
  return 'agua';
}

export function getCategoryDisplayLabel(category = '', productName = '') {
  const key = resolveProductCategoryKey(category, productName);
  return CATEGORY_META[key]?.label || category || 'Producto';
}

function CategoryVectorArt({ categoryKey, className = 'h-16 w-16' }) {
  switch (categoryKey) {
    case 'agua':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <rect x="25" y="6" width="14" height="6" rx="2" fill="#0284C7" />
          <path
            d="M24 12h16l3 7v33a6 6 0 0 1-6 6H27a6 6 0 0 1-6-6V19l3-7Z"
            fill="#E0F2FE"
            stroke="#0284C7"
            strokeWidth="2.5"
          />
          <path d="M21 31c4-2 7 2 11 0s7-2 11 0v21a6 6 0 0 1-6 6H27a6 6 0 0 1-6-6V31Z" fill="#7DD3FC" />
          <path d="M27 21h10" stroke="#0369A1" strokeWidth="2" strokeLinecap="round" />
          <path d="M32 37c-2.5 3.4-4 5.5-4 7.5a4 4 0 0 0 8 0c0-2-1.5-4.1-4-7.5Z" fill="#0284C7" />
        </svg>
      );
    case 'energetica':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <rect x="20" y="10" width="24" height="44" rx="5" fill="#2563EB" stroke="#1E3A8A" strokeWidth="2.5" />
          <rect x="22" y="8" width="20" height="4" rx="1.5" fill="#93C5FD" stroke="#1E3A8A" strokeWidth="1.5" />
          <path d="M34 21 25 34h7l-2 10 9-13h-7l2-10Z" fill="#FACC15" stroke="#1E3A8A" strokeWidth="1.4" strokeLinejoin="round" />
        </svg>
      );
    case 'electrolitos':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <rect x="25" y="7" width="14" height="6" rx="2" fill="#BE185D" />
          <path
            d="M25 13h14l4 8v6c-2 1.5-2 4.5 0 6v17a6 6 0 0 1-6 6H27a6 6 0 0 1-6-6V33c2-1.5 2-4.5 0-6v-6l4-8Z"
            fill="#FCE7F3"
            stroke="#DB2777"
            strokeWidth="2.5"
          />
          <rect x="22" y="29" width="20" height="14" rx="2" fill="#F472B6" />
          <path d="M32 32v8M28 36h8" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" />
        </svg>
      );
    case 'scoop':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <path d="M16 32c0-7 7-13 15-13s15 6 15 13H16Z" fill="#F59E0B" />
          <path d="M13 32h29l-4 14a6 6 0 0 1-5.8 4.5H19.5A6 6 0 0 1 13.7 45L13 32Z" fill="#1F2937" stroke="#111827" strokeWidth="2" />
          <path d="M42 36h13a3 3 0 0 1 0 6H40" stroke="#111827" strokeWidth="3.2" strokeLinecap="round" />
          <circle cx="25" cy="14" r="2" fill="#D97706" />
          <circle cx="34" cy="12" r="2.2" fill="#F59E0B" />
          <circle cx="39" cy="17" r="1.6" fill="#D97706" />
        </svg>
      );
    case 'shaker':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <path d="M22 14h20l-2-5H24l-2 5Z" fill="#065F46" />
          <rect x="19" y="14" width="26" height="6" rx="2" fill="#10B981" stroke="#064E3B" strokeWidth="2" />
          <path d="M21 20h22l-3 34a4 4 0 0 1-4 3.5H28a4 4 0 0 1-4-3.5L21 20Z" fill="#ECFDF5" stroke="#065F46" strokeWidth="2.4" />
          <path d="M26 30h8M26 36h6M26 42h8" stroke="#059669" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'playera':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <path
            d="M22 12c3 4 17 4 20 0l10 7-5 11-5-3v25H22V27l-5 3-5-11 10-7Z"
            fill="#1E293B"
            stroke="#0F172A"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <path d="M26 26h12" stroke="#94A3B8" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 'straps':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <rect x="14" y="20" width="26" height="16" rx="8" fill="#27272A" stroke="#09090B" strokeWidth="2.5" />
          <rect x="20" y="24" width="14" height="8" rx="4" fill="#F4F4F5" />
          <path d="M38 30h12a4 4 0 0 1 0 8H24" stroke="#DC2626" strokeWidth="4.5" strokeLinecap="round" />
        </svg>
      );
    case 'pantalon':
    default:
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <path
            d="M20 12h24l4 40h-11l-5-22-5 22H16l4-40Z"
            fill="#4C1D95"
            stroke="#2E1065"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <path d="M20 18h24" stroke="#C4B5FD" strokeWidth="2.2" />
        </svg>
      );
  }
}

/**
 * Muestra la foto personalizada del producto si existe; de lo contrario renderiza el SVG distintivo de la categoría.
 */
export default function ProductCategoryBadge({
  category = '',
  productName = '',
  customImage = '',
  className = 'h-16 w-16 rounded-xl',
  iconClassName = 'h-12 w-12',
}) {
  const [imgError, setImgError] = useState(false);
  const cleanSrc = typeof customImage === 'string' ? customImage.trim() : '';
  const hasImage = Boolean(cleanSrc) && !imgError;

  const categoryKey = resolveProductCategoryKey(category, productName);
  const meta = CATEGORY_META[categoryKey] || CATEGORY_META.agua;

  if (hasImage) {
    return (
      <div className={`overflow-hidden border border-neutral-200 bg-neutral-100 ${className}`}>
        <img
          src={cleanSrc}
          alt={productName || meta.label}
          onError={() => setImgError(true)}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`border flex items-center justify-center overflow-hidden ${meta.bgClass} ${className}`}
      title={meta.label}
    >
      <CategoryVectorArt categoryKey={categoryKey} className={iconClassName} />
    </div>
  );
}

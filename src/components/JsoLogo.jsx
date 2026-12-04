import React from 'react';

const SIZE_MAP = {
  xs: { badge: 'h-7 w-7 rounded-lg', text: 'text-sm', sub: 'text-[9px]' },
  sm: { badge: 'h-9 w-9 rounded-xl', text: 'text-base', sub: 'text-[10px]' },
  md: { badge: 'h-11 w-11 rounded-xl', text: 'text-lg', sub: 'text-[10px]' },
  lg: { badge: 'h-14 w-14 rounded-2xl', text: 'text-2xl', sub: 'text-[11px]' },
};

/**
 * Insignia oficial de J$O:
 * Monograma J-O de alto contraste con 3 barras ascendentes dentro de la O,
 * diseñado para resaltar tanto en fondo claro como oscuro.
 */
export function JsoMarkSvg({ className = 'h-10 w-10' }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect width="64" height="64" rx="16" fill="#0A0A0A" />
      <rect x="2" y="2" width="60" height="60" rx="14" stroke="#3F3F46" strokeWidth="2" />
      {/* J */}
      <path
        d="M17.5 18V37C17.5 42.5 14 45.5 9.5 45.5"
        stroke="#FFFFFF"
        strokeWidth="4.6"
        strokeLinecap="round"
      />
      <path
        d="M13 18H22"
        stroke="#FFFFFF"
        strokeWidth="4.6"
        strokeLinecap="round"
      />
      {/* Conector J-O */}
      <line x1="23.5" y1="32" x2="27" y2="32" stroke="#10B981" strokeWidth="3.2" strokeLinecap="round" />
      {/* O con 3 barras ascendentes internas */}
      <circle cx="42" cy="32" r="14" stroke="#FFFFFF" strokeWidth="4.4" />
      <rect x="34.5" y="34" width="3.5" height="6" rx="1.5" fill="#10B981" />
      <rect x="40.25" y="29.5" width="3.5" height="10.5" rx="1.5" fill="#FFFFFF" />
      <rect x="46" y="24.5" width="3.5" height="15.5" rx="1.5" fill="#10B981" />
    </svg>
  );
}

export default function JsoLogo({
  size = 'md',
  showWordmark = false,
  subtitle = '',
  lightText = false,
  preferPng = false,
  className = '',
}) {
  const dim = SIZE_MAP[size] || SIZE_MAP.md;

  return (
    <div className={`inline-flex items-center gap-2.5 shrink-0 ${className}`}>
      <div
        className={`${dim.badge} overflow-hidden bg-[#0A0A0A] ring-1 ring-white/20 shadow-sm flex items-center justify-center shrink-0`}
      >
        {preferPng ? (
          <img
            src="/logo-jso.png"
            alt="J$O"
            className="h-full w-full object-cover"
          />
        ) : (
          <JsoMarkSvg className="h-full w-full" />
        )}
      </div>

      {(showWordmark || subtitle) && (
        <div className="min-w-0 leading-tight text-left">
          {showWordmark && (
            <div
              className={`font-black tracking-tight ${dim.text} ${
                lightText ? 'text-white' : 'text-neutral-950'
              }`}
            >
              J$O
            </div>
          )}
          {subtitle && (
            <div
              className={`font-semibold uppercase tracking-wider truncate ${dim.sub} ${
                lightText ? 'text-neutral-300' : 'text-neutral-500'
              }`}
            >
              {subtitle}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

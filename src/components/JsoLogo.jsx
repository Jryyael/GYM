import React, { useState } from 'react';

const SIZE_MAP = {
  xs: { badge: 'h-8 w-8 rounded-lg p-1', text: 'text-sm', sub: 'text-[9px]' },
  sm: { badge: 'h-10 w-10 rounded-xl p-1', text: 'text-base', sub: 'text-[10px]' },
  md: { badge: 'h-11 w-11 rounded-xl p-1.5', text: 'text-lg', sub: 'text-[10px]' },
  lg: { badge: 'h-16 w-16 rounded-2xl p-1.5', text: 'text-2xl', sub: 'text-[11px]' },
};

/**
 * Respaldo vectorial del monograma oficial J-O con 3 barras ascendentes.
 */
export function JsoMarkSvg({ className = 'h-10 w-10' }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect width="64" height="64" rx="16" fill="#FFFFFF" />
      {/* J */}
      <path
        d="M17.5 18V37C17.5 42.5 14 45.5 9.5 45.5"
        stroke="#0A0A0A"
        strokeWidth="4.6"
        strokeLinecap="round"
      />
      <path
        d="M13 18H22"
        stroke="#0A0A0A"
        strokeWidth="4.6"
        strokeLinecap="round"
      />
      {/* O con 3 barras ascendentes internas */}
      <circle cx="42" cy="32" r="14" stroke="#0A0A0A" strokeWidth="4.4" />
      <rect x="34.5" y="34" width="3.5" height="6" rx="1.5" fill="#0A0A0A" />
      <rect x="40.25" y="29.5" width="3.5" height="10.5" rx="1.5" fill="#0A0A0A" />
      <rect x="46" y="24.5" width="3.5" height="15.5" rx="1.5" fill="#0A0A0A" />
    </svg>
  );
}

export default function JsoLogo({
  size = 'md',
  showWordmark = false,
  subtitle = '',
  lightText = false,
  preferPng = true,
  src = '/icon-app-192.png?v=2',
  className = '',
}) {
  const dim = SIZE_MAP[size] || SIZE_MAP.md;
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className={`inline-flex items-center gap-2.5 shrink-0 ${className}`}>
      <div
        className={`${dim.badge} overflow-hidden bg-white border border-neutral-200/90 shadow-xs flex items-center justify-center shrink-0`}
      >
        {preferPng && !imgFailed ? (
          <img
            src={src}
            alt="J$O"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-contain select-none"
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

import React, { useEffect, useState } from 'react';

function getInitials(label = '') {
  const parts = String(label).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'GF';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export default function SafeImage({
  src,
  alt = '',
  fallbackLabel = '',
  fallbackIcon = null,
  className = 'h-9 w-9 rounded-lg',
  imgClassName = 'object-cover',
  style = undefined,
}) {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [src]);

  if (src && !hasError) {
    return (
      <img
        src={src}
        alt={alt || fallbackLabel}
        onError={() => setHasError(true)}
        style={style}
        className={`${className} ${imgClassName} border border-neutral-200 bg-neutral-100 shrink-0`}
      />
    );
  }

  return (
    <div
      aria-label={alt || fallbackLabel}
      style={style}
      className={`${className} border border-neutral-200 bg-neutral-100 text-neutral-700 flex items-center justify-center font-mono text-xs font-bold shrink-0 select-none`}
    >
      {fallbackIcon || getInitials(fallbackLabel || alt)}
    </div>
  );
}

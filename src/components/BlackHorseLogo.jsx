import React from 'react';

export const DEFAULT_BRAND_NAME = 'BLACK HORSE';
export const DEFAULT_BRAND_SLOGAN = 'WE MAKE PRO ATHLETES';
export const DEFAULT_BRAND_PRIMARY = '#E10600';
export const DEFAULT_BRAND_ACCENT = '#E10600';

function splitBrandWords(rawTitle) {
  const clean = String(rawTitle || DEFAULT_BRAND_NAME).trim().toUpperCase();
  if (!clean) return ['BLACK', 'HORSE'];
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return [parts[0], parts.slice(1).join(' ')];
  }
  return [clean, ''];
}

function spaceOutSlogan(rawSlogan) {
  const clean = String(rawSlogan || DEFAULT_BRAND_SLOGAN).trim().toUpperCase();
  if (!clean) return '';
  return clean
    .split(/\s+/)
    .map((word) => word.split('').join(' '))
    .join('   ');
}

function HorizontalVectorLogo({
  leftWord,
  rightWord,
  spacedSlogan,
  textColor,
  barColor,
  className = 'h-10 w-auto',
}) {
  const combinedLen = leftWord.length + rightWord.length;
  const isDefaultBlackHorse = leftWord === 'BLACK' && rightWord === 'HORSE';
  const viewW = isDefaultBlackHorse ? 330 : Math.max(280, combinedLen * 28 + 70);
  const barX = isDefaultBlackHorse
    ? 156
    : Math.max(90, Math.round(viewW * (leftWord.length / Math.max(1, combinedLen + 1))));

  return (
    <svg
      viewBox={`0 0 ${viewW} 68`}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label={rightWord ? `${leftWord} ${rightWord}` : leftWord}
      className={`select-none overflow-visible ${className}`}
    >
      {rightWord ? (
        <>
          <text
            x={barX - 16}
            y="37"
            textAnchor="end"
            fill={textColor}
            fontFamily="Inter, 'Montserrat', Arial Black, sans-serif"
            fontSize="33"
            fontWeight="900"
            letterSpacing="2.2"
          >
            {leftWord}
          </text>
          <rect x={barX - 3} y="8" width="6" height="33" rx="1.5" fill={barColor} />
          <text
            x={barX + 16}
            y="37"
            textAnchor="start"
            fill={textColor}
            fontFamily="Inter, 'Montserrat', Arial Black, sans-serif"
            fontSize="33"
            fontWeight="900"
            letterSpacing="2.2"
          >
            {rightWord}
          </text>
        </>
      ) : (
        <>
          <rect x="14" y="8" width="6" height="33" rx="1.5" fill={barColor} />
          <text
            x="32"
            y="37"
            textAnchor="start"
            fill={textColor}
            fontFamily="Inter, 'Montserrat', Arial Black, sans-serif"
            fontSize="33"
            fontWeight="900"
            letterSpacing="2.4"
          >
            {leftWord}
          </text>
        </>
      )}

      {spacedSlogan && (
        <text
          x={viewW / 2}
          y="58"
          textAnchor="middle"
          fill={textColor}
          fillOpacity="0.88"
          fontFamily="Inter, system-ui, sans-serif"
          fontSize="9.2"
          fontWeight="800"
          letterSpacing="1.8"
        >
          {spacedSlogan}
        </text>
      )}
    </svg>
  );
}

function CompactVectorLogo({
  leftWord,
  rightWord,
  textColor,
  barColor,
  className = 'h-9 w-auto',
}) {
  const longest = Math.max(leftWord.length, rightWord.length || 5);
  const viewW = Math.max(126, longest * 21 + 24);
  const cx = viewW / 2;
  return (
    <svg
      viewBox={`0 0 ${viewW} 64`}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label={rightWord ? `${leftWord} ${rightWord}` : leftWord}
      className={`select-none overflow-visible ${className}`}
    >
      <text
        x={cx}
        y="24"
        textAnchor="middle"
        fill={textColor}
        fontFamily="Inter, 'Montserrat', Arial Black, sans-serif"
        fontSize="24"
        fontWeight="900"
        letterSpacing="1.8"
      >
        {leftWord}
      </text>
      {rightWord && (
        <text
          x={cx}
          y="48"
          textAnchor="middle"
          fill={textColor}
          fontFamily="Inter, 'Montserrat', Arial Black, sans-serif"
          fontSize="24"
          fontWeight="900"
          letterSpacing="1.8"
        >
          {rightWord}
        </text>
      )}
      <rect x="10" y="55" width={viewW - 20} height="5" rx="2.5" fill={barColor} />
    </svg>
  );
}

/**
 * Logo vectorial oficial BLACK HORSE (SVG escalable) con variantes horizontal (escritorio)
 * y compacta/apilada (móvil/sidebar), con soporte dinámico Multi-Gym.
 */
export default function BlackHorseLogo({
  variant = 'auto', // 'horizontal' | 'compact' | 'auto'
  brandName = DEFAULT_BRAND_NAME,
  slogan = DEFAULT_BRAND_SLOGAN,
  logoUrl = '',
  lightText = true,
  primaryColor = DEFAULT_BRAND_PRIMARY,
  accentColor = DEFAULT_BRAND_ACCENT,
  size = 'md',
  className = '',
}) {
  const [leftWord, rightWord] = splitBrandWords(brandName);
  const spacedSlogan = spaceOutSlogan(slogan);
  const textColor = lightText ? '#FFFFFF' : '#09090B';
  const barColor = primaryColor || (accentColor && accentColor !== '#FFFFFF' ? accentColor : 'var(--brand-primary, #E10600)');

  const horizSizeClass =
    size === 'lg' ? 'h-14 w-auto' : size === 'sm' ? 'h-9 w-auto' : 'h-11 w-auto';
  const compactSizeClass =
    size === 'lg' ? 'h-12 w-auto' : size === 'sm' ? 'h-8 w-auto' : 'h-10 w-auto';

  if (logoUrl) {
    const imgDim = size === 'lg' ? 'h-14 max-w-[180px]' : size === 'sm' ? 'h-8 max-w-[110px]' : 'h-10 max-w-[140px]';
    return (
      <div className={`inline-flex items-center gap-2.5 shrink-0 ${className}`}>
        <img
          src={logoUrl}
          alt={brandName || DEFAULT_BRAND_NAME}
          className={`${imgDim} rounded-lg object-contain shrink-0 select-none`}
        />
        {brandName && (
          <div className="min-w-0 leading-tight text-left">
            <div
              className={`font-black uppercase tracking-wider truncate ${
                size === 'lg' ? 'text-lg' : size === 'sm' ? 'text-xs sm:text-sm' : 'text-sm sm:text-base'
              } ${lightText ? 'text-white' : 'text-neutral-950'}`}
            >
              {brandName}
            </div>
            {slogan && (
              <div
                className={`text-[9px] font-bold uppercase tracking-[0.2em] truncate ${
                  lightText ? 'text-zinc-400' : 'text-neutral-500'
                }`}
              >
                {slogan}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  if (variant === 'horizontal') {
    return (
      <div className={`inline-flex items-center shrink-0 ${className}`}>
        <HorizontalVectorLogo
          leftWord={leftWord}
          rightWord={rightWord}
          spacedSlogan={spacedSlogan}
          textColor={textColor}
          barColor={barColor}
          className={horizSizeClass}
        />
      </div>
    );
  }

  if (variant === 'compact') {
    return (
      <div className={`inline-flex items-center shrink-0 ${className}`}>
        <CompactVectorLogo
          leftWord={leftWord}
          rightWord={rightWord}
          textColor={textColor}
          barColor={barColor}
          className={compactSizeClass}
        />
      </div>
    );
  }

  return (
    <div className={`inline-flex items-center shrink-0 ${className}`}>
      <div className="hidden sm:inline-flex items-center">
        <HorizontalVectorLogo
          leftWord={leftWord}
          rightWord={rightWord}
          spacedSlogan={spacedSlogan}
          textColor={textColor}
          barColor={barColor}
          className={horizSizeClass}
        />
      </div>
      <div className="inline-flex sm:hidden items-center">
        <CompactVectorLogo
          leftWord={leftWord}
          rightWord={rightWord}
          textColor={textColor}
          barColor={barColor}
          className={compactSizeClass}
        />
      </div>
    </div>
  );
}

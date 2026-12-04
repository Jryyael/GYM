export const DEFAULT_ZONE_COLORS = {
  headerBg: '#FFFFFF',
  headerText: 'auto', // 'auto' | '#FFFFFF' | '#0A0A0A'
  buttonBg: '#0A0A0A',
  buttonText: 'auto', // 'auto' | '#FFFFFF' | '#0A0A0A'
  accentColor: '#0A0A0A',
};

export const DEFAULT_MONITOR2_CONFIG = {
  imagenFondo: '',
  overlayTipo: 'oscuro', // 'oscuro' | 'claro'
  overlayOpacidad: 0.6,
  logoPosicion: 'esquina', // 'esquina' | 'grande'
  ubicacion: 'LA NORIA TEHUANTEPEC',
  subtituloAutorizado: 'PERSONAL AUTORIZADO',
  subtituloBienvenida: 'BIENVENIDOS AL GYM DEL MOMENTO',
  autoLimpiarSegundos: 0,
};

export const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

export function isValidHex(value) {
  return HEX_COLOR_RE.test(String(value || '').trim());
}

export function normalizeHexInput(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  return raw.startsWith('#') ? raw.toUpperCase() : `#${raw.toUpperCase()}`;
}

export function expandShortHex(hex) {
  const clean = normalizeHexInput(hex);
  if (/^#[0-9A-F]{3}$/.test(clean)) {
    return `#${clean[1]}${clean[1]}${clean[2]}${clean[2]}${clean[3]}${clean[3]}`;
  }
  return clean;
}

export function isDarkHex(hex) {
  const valid = isValidHex(hex) ? hex : '#FFFFFF';
  const r = parseInt(valid.slice(1, 3), 16);
  const g = parseInt(valid.slice(3, 5), 16);
  const b = parseInt(valid.slice(5, 7), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance < 0.56;
}

export function getContrastText(bgHex, textMode = 'auto') {
  if (textMode === '#FFFFFF' || textMode === '#0A0A0A') {
    return textMode;
  }
  return isDarkHex(bgHex) ? '#FFFFFF' : '#0A0A0A';
}

export function resolveZoneTheme(gymConfig) {
  const zones = {
    ...DEFAULT_ZONE_COLORS,
    ...(gymConfig?.coloresPorZona || {}),
  };

  const headerBg = isValidHex(zones.headerBg) ? zones.headerBg.toUpperCase() : '#FFFFFF';
  const buttonBg = isValidHex(zones.buttonBg) ? zones.buttonBg.toUpperCase() : '#0A0A0A';
  const accentColor = isValidHex(zones.accentColor) ? zones.accentColor.toUpperCase() : '#0A0A0A';

  const headerFg = getContrastText(headerBg, zones.headerText);
  const buttonFg = getContrastText(buttonBg, zones.buttonText);
  const accentFg = getContrastText(accentColor, 'auto');

  return {
    zones: {
      headerBg,
      headerText: zones.headerText || 'auto',
      buttonBg,
      buttonText: zones.buttonText || 'auto',
      accentColor,
    },
    headerBg,
    headerFg,
    headerIsDark: headerFg === '#FFFFFF',
    buttonBg,
    buttonFg,
    accentColor,
    accentFg,
    headerStyle: {
      backgroundColor: headerBg,
      color: headerFg,
    },
    buttonStyle: {
      backgroundColor: buttonBg,
      color: buttonFg,
      borderColor: buttonBg,
    },
    accentTextStyle: {
      color: accentColor,
    },
    accentSolidStyle: {
      backgroundColor: accentColor,
      color: accentFg,
      borderColor: accentColor,
    },
    accentBorderStyle: {
      borderColor: accentColor,
    },
    // Fallback utility classes alongside inline styles
    primaryBg: 'hover:opacity-90',
    activeTab: 'border-transparent',
    badgeSolid: '',
    exitBtn: 'hover:opacity-90',
    primaryBorder: '',
  };
}

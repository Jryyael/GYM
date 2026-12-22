export const DEFAULT_TENANT_BRAND = 'BLACK HORSE';

/**
 * Resuelve el nombre dinámico del gimnasio activo entre una lista de candidatos,
 * ignorando valores vacíos o el placeholder legado `'J$O'`.
 */
export function resolveTenantBrandName(...candidates) {
  for (let i = 0; i < candidates.length; i += 1) {
    const raw = candidates[i];
    if (raw === null || raw === undefined) continue;
    const trimmed = String(raw).trim();
    if (!trimmed) continue;
    if (/^j\$o(\s+centro)?$/i.test(trimmed)) continue;
    return trimmed;
  }
  return DEFAULT_TENANT_BRAND;
}

/**
 * Convierte el nombre de marca en un prefijo limpio para descargas de archivos.
 * Ej. 'Black Horse' -> 'BlackHorse'
 */
export function slugifyBrandForFile(name) {
  const clean = resolveTenantBrandName(name)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const parts = clean
    .replace(/[^A-Za-z0-9\s_-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1));
  return parts.join('') || 'BlackHorse';
}

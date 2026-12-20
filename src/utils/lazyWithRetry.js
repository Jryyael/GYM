import React from 'react';

const RELOAD_PREFIX = 'bh_chunk_reload_';

function isChunkLoadError(error) {
  const message = String(error?.message || error || '');
  const name = String(error?.name || '');
  return (
    name === 'ChunkLoadError' ||
    /ChunkLoadError/i.test(message) ||
    /Failed to fetch dynamically imported module/i.test(message) ||
    /Importing a module script failed/i.test(message)
  );
}

/**
 * Envuelve React.lazy con reintento único vía recarga de página cuando un chunk
 * antiguo deja de existir tras un nuevo despliegue en Vercel.
 */
export function lazyWithRetry(importer, chunkKey = 'view') {
  return React.lazy(async () => {
    const storageKey = `${RELOAD_PREFIX}${String(chunkKey || 'view')}`;
    try {
      const mod = await importer();
      try {
        window?.sessionStorage?.removeItem(storageKey);
      } catch {
        // Ignorar errores de sessionStorage en navegación privada
      }
      return mod;
    } catch (error) {
      if (typeof window !== 'undefined' && isChunkLoadError(error)) {
        let alreadyReloaded = false;
        try {
          alreadyReloaded = window.sessionStorage?.getItem(storageKey) === '1';
          if (!alreadyReloaded) {
            window.sessionStorage?.setItem(storageKey, '1');
          }
        } catch {
          alreadyReloaded = false;
        }
        if (!alreadyReloaded) {
          window.location.reload();
          return new Promise(() => {});
        }
      }
      throw error;
    }
  });
}

export default lazyWithRetry;

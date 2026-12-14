/**
 * Compresión en cliente para foto de perfil del Coach:
 * Redimensiona en <canvas> a máximo 500x500 px en JPEG (calidad 0.8),
 * ajustando progresivamente si supera 100 KB.
 */
export async function compressCoachAvatarJpeg(
  file,
  { maxDim = 500, initialQuality = 0.8, maxBytes = 100 * 1024 } = {}
) {
  if (!file || typeof document === 'undefined' || typeof URL === 'undefined') {
    throw new Error('Entorno gráfico no disponible para procesar la imagen.');
  }

  const sourceUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('No se pudo leer la imagen seleccionada.'));
      el.src = sourceUrl;
    });

    const origW = Number(img.naturalWidth || img.width) || 0;
    const origH = Number(img.naturalHeight || img.height) || 0;
    if (origW <= 0 || origH <= 0) {
      throw new Error('La imagen no tiene dimensiones válidas.');
    }

    const scale = Math.min(1, maxDim / Math.max(origW, origH));
    const targetW = Math.max(1, Math.round(origW * scale));
    const targetH = Math.max(1, Math.round(origH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('No se pudo inicializar el lienzo de compresión.');
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const qualities = [initialQuality, 0.72, 0.62, 0.5];
    let finalBlob = null;

    for (const q of qualities) {
      const candidate = await new Promise((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', q)
      );
      if (candidate) {
        finalBlob = candidate;
        if (candidate.size <= maxBytes) break;
      }
    }

    if (!finalBlob) {
      throw new Error('No se pudo generar la imagen JPEG comprimida.');
    }

    return finalBlob;
  } finally {
    URL.revokeObjectURL(sourceUrl);
  }
}

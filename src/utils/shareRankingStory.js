/**
 * Generador offscreen 1080×1920 (9:16) para compartir puesto de Ranking en Historias.
 */

function parseHexToRgb(hex = '#DC2626') {
  const clean = String(hex || '').trim().replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    return [220, 38, 38];
  }
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function loadCorsImage(url, timeoutMs = 2400) {
  return new Promise((resolve) => {
    const clean = String(url || '').trim();
    if (!clean) {
      resolve(null);
      return;
    }
    const img = new Image();
    let settled = false;
    const finish = (res) => {
      if (settled) return;
      settled = true;
      resolve(res);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      clearTimeout(timer);
      finish(img.naturalWidth > 0 ? img : null);
    };
    img.onerror = () => {
      clearTimeout(timer);
      finish(null);
    };
    img.src = clean;
  });
}

function getInitials(name = 'Socio') {
  const parts = String(name || 'Socio')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'AT';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
}

export async function generateAndShareRankingStory({
  gymName = 'BLACK HORSE',
  monthLabel = '',
  gymAccentHex = '#DC2626',
  rank = 1,
  athleteName = 'Atleta',
  avatarUrl = '',
  streakDays = 0,
  monthlySessions = 0,
  scopeLabel = 'Este Mes',
  isInTop10 = false,
} = {}) {
  if (typeof document === 'undefined') {
    return { ok: false, mode: 'unsupported' };
  }

  const W = 1080;
  const H = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { ok: false, mode: 'unsupported' };

  const [ar, ag, ab] = parseHexToRgb(gymAccentHex);
  const safeRank = Math.max(1, Number(rank) || 1);
  const safeGym = String(gymName || 'BLACK HORSE').trim().toUpperCase();
  const safeMonth = String(monthLabel || '').trim().toUpperCase();
  const safeAthlete = String(athleteName || 'Atleta').trim();
  const safeStreak = Math.max(0, Number(streakDays) || 0);
  const safeSessions = Math.max(0, Number(monthlySessions) || 0);

  // 1. Fondo Olimpo Obsidiana
  const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
  bgGrad.addColorStop(0, '#050507');
  bgGrad.addColorStop(0.45, '#0B0B11');
  bgGrad.addColorStop(1, '#050507');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // 2. Haces de luz laterales en el color activo del gym + corona superior dorada
  const topGlow = ctx.createRadialGradient(W / 2, 340, 20, W / 2, 340, 620);
  topGlow.addColorStop(0, `rgba(${ar}, ${ag}, ${ab}, 0.28)`);
  topGlow.addColorStop(0.45, 'rgba(245, 196, 81, 0.14)');
  topGlow.addColorStop(1, 'rgba(5, 5, 7, 0)');
  ctx.fillStyle = topGlow;
  ctx.fillRect(0, 0, W, H);

  const leftBeam = ctx.createLinearGradient(0, 0, 520, 1280);
  leftBeam.addColorStop(0, `rgba(${ar}, ${ag}, ${ab}, 0.20)`);
  leftBeam.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = leftBeam;
  ctx.beginPath();
  ctx.moveTo(90, 0);
  ctx.lineTo(390, 0);
  ctx.lineTo(640, 1340);
  ctx.lineTo(120, 1340);
  ctx.closePath();
  ctx.fill();

  const rightBeam = ctx.createLinearGradient(W, 0, 560, 1280);
  rightBeam.addColorStop(0, `rgba(${ar}, ${ag}, ${ab}, 0.18)`);
  rightBeam.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = rightBeam;
  ctx.beginPath();
  ctx.moveTo(W - 90, 0);
  ctx.lineTo(W - 390, 0);
  ctx.lineTo(440, 1340);
  ctx.lineTo(W - 120, 1340);
  ctx.closePath();
  ctx.fill();

  // Micro-retícula táctica discreta
  ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
  for (let gx = 64; gx < W - 40; gx += 44) {
    for (let gy = 64; gy < 760; gy += 44) {
      ctx.beginPath();
      ctx.arc(gx, gy, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 3. Marco metálico exterior (Oro #1, Plata #2, Bronce #3, Obsidiana/Gym #4+)
  let frameGrad = ctx.createLinearGradient(44, 44, W - 44, H - 44);
  let accentTitleColor = `rgb(${ar}, ${ag}, ${ab})`;
  let rankPalette = ['#FFFFFF', '#D4D4D8', '#71717A'];
  if (safeRank === 1) {
    frameGrad.addColorStop(0, '#FEF08A');
    frameGrad.addColorStop(0.5, '#F5C451');
    frameGrad.addColorStop(1, '#B45309');
    accentTitleColor = '#FACC15';
    rankPalette = ['#FEF9C3', '#FACC15', '#B45309'];
  } else if (safeRank === 2) {
    frameGrad.addColorStop(0, '#FFFFFF');
    frameGrad.addColorStop(0.5, '#CBD5E1');
    frameGrad.addColorStop(1, '#64748B');
    accentTitleColor = '#E2E8F0';
    rankPalette = ['#FFFFFF', '#CBD5E1', '#64748B'];
  } else if (safeRank === 3) {
    frameGrad.addColorStop(0, '#FED7AA');
    frameGrad.addColorStop(0.5, '#CD7F32');
    frameGrad.addColorStop(1, '#7C2D12');
    accentTitleColor = '#FDBA74';
    rankPalette = ['#FED7AA', '#EA8C42', '#7C2D12'];
  } else {
    frameGrad.addColorStop(0, `rgba(${ar}, ${ag}, ${ab}, 0.95)`);
    frameGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.35)');
    frameGrad.addColorStop(1, `rgba(${ar}, ${ag}, ${ab}, 0.8)`);
  }

  ctx.save();
  drawRoundedRectPath(ctx, 48, 48, W - 96, H - 96, 52);
  ctx.lineWidth = 4;
  ctx.strokeStyle = frameGrad;
  ctx.stroke();

  drawRoundedRectPath(ctx, 64, 64, W - 128, H - 128, 42);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.stroke();
  ctx.restore();

  // 4. Encabezado del gimnasio y mes
  ctx.textAlign = 'center';
  ctx.fillStyle = accentTitleColor;
  ctx.font = '800 30px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(safeGym, W / 2, 168);

  const headerSub = safeMonth ? `${safeMonth} · ${scopeLabel.toUpperCase()}` : scopeLabel.toUpperCase();
  ctx.fillStyle = 'rgba(228, 228, 231, 0.72)';
  ctx.font = '700 24px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(headerSub, W / 2, 214);

  if (isInTop10) {
    drawRoundedRectPath(ctx, W / 2 - 190, 248, 380, 52, 26);
    ctx.fillStyle = 'rgba(245, 196, 81, 0.14)';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(245, 196, 81, 0.45)';
    ctx.stroke();
    ctx.fillStyle = '#FDE68A';
    ctx.font = '800 21px system-ui, -apple-system, sans-serif';
    ctx.fillText('CLASIFICADO TOP 10', W / 2, 282);
  }

  // 5. Avatar circular con halo
  const avatarImg = await loadCorsImage(avatarUrl);
  const avatarCx = W / 2;
  const avatarCy = 540;
  const avatarR = 148;

  const halo = ctx.createRadialGradient(avatarCx, avatarCy, avatarR * 0.65, avatarCx, avatarCy, avatarR * 1.9);
  if (safeRank <= 3) {
    halo.addColorStop(0, `${rankPalette[1]}66`);
  } else {
    halo.addColorStop(0, `rgba(${ar}, ${ag}, ${ab}, 0.45)`);
  }
  halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(avatarCx, avatarCy, avatarR * 1.9, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(avatarCx, avatarCy, avatarR, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();

  if (avatarImg) {
    const scale = Math.max((avatarR * 2) / avatarImg.naturalWidth, (avatarR * 2) / avatarImg.naturalHeight);
    const dw = avatarImg.naturalWidth * scale;
    const dh = avatarImg.naturalHeight * scale;
    ctx.drawImage(avatarImg, avatarCx - dw / 2, avatarCy - dh / 2, dw, dh);
  } else {
    const avGrad = ctx.createLinearGradient(avatarCx - avatarR, avatarCy - avatarR, avatarCx + avatarR, avatarCy + avatarR);
    avGrad.addColorStop(0, '#1E2028');
    avGrad.addColorStop(1, '#09090D');
    ctx.fillStyle = avGrad;
    ctx.fillRect(avatarCx - avatarR, avatarCy - avatarR, avatarR * 2, avatarR * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 96px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(getInitials(safeAthlete), avatarCx, avatarCy + 4);
    ctx.textBaseline = 'alphabetic';
  }
  ctx.restore();

  // Aro metálico del avatar
  ctx.beginPath();
  ctx.arc(avatarCx, avatarCy, avatarR + 6, 0, Math.PI * 2);
  ctx.lineWidth = 8;
  ctx.strokeStyle = frameGrad;
  ctx.stroke();

  // Corona sutil en #1
  if (safeRank === 1) {
    ctx.save();
    ctx.translate(W / 2 - 44, avatarCy - avatarR - 74);
    ctx.fillStyle = '#FACC15';
    ctx.beginPath();
    ctx.moveTo(6, 50);
    ctx.lineTo(14, 14);
    ctx.lineTo(32, 34);
    ctx.lineTo(44, 4);
    ctx.lineTo(56, 34);
    ctx.lineTo(74, 14);
    ctx.lineTo(82, 50);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(8, 52, 72, 8);
    ctx.restore();
  }

  // 6. Puesto gigante (#1, #4, etc.)
  const rankText = `#${safeRank}`;
  const rankGrad = ctx.createLinearGradient(0, 770, 0, 995);
  rankGrad.addColorStop(0, rankPalette[0]);
  rankGrad.addColorStop(0.55, rankPalette[1]);
  rankGrad.addColorStop(1, rankPalette[2]);

  ctx.save();
  ctx.shadowColor = safeRank === 1 ? 'rgba(250, 204, 21, 0.35)' : `rgba(${ar}, ${ag}, ${ab}, 0.35)`;
  ctx.shadowBlur = 32;
  ctx.fillStyle = rankGrad;
  ctx.font = '900 220px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(rankText, W / 2, 955);
  ctx.restore();

  // Nombre del atleta
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 54px system-ui, -apple-system, sans-serif';
  const maxName = safeAthlete.length > 22 ? `${safeAthlete.slice(0, 21)}…` : safeAthlete;
  ctx.fillText(maxName.toUpperCase(), W / 2, 1052);

  ctx.fillStyle = 'rgba(161, 161, 170, 0.9)';
  ctx.font = '700 26px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    safeRank === 1 ? 'LÍDER DEL OLIMPO' : isInTop10 ? 'ATLETA TOP 10 DE RACHA' : 'TABLA GENERAL DE RACHA',
    W / 2,
    1104
  );

  // 7. Tarjetas métricas (Racha + Sesiones/Entrenos)
  const cardW = 430;
  const cardH = 220;
  const cardGap = 36;
  const leftX = (W - (cardW * 2 + cardGap)) / 2;
  const rightX = leftX + cardW + cardGap;
  const cardY = 1210;

  const drawStatCard = (x, label, value, highlightColor) => {
    drawRoundedRectPath(ctx, x, cardY, cardW, cardH, 32);
    ctx.fillStyle = 'rgba(15, 16, 22, 0.92)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.10)';
    ctx.stroke();

    ctx.fillStyle = 'rgba(161, 161, 170, 0.85)';
    ctx.font = '800 22px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, x + cardW / 2, cardY + 68);

    ctx.fillStyle = highlightColor;
    ctx.font = '900 72px system-ui, -apple-system, sans-serif';
    ctx.fillText(value, x + cardW / 2, cardY + 158);
  };

  drawStatCard(leftX, 'RACHA ACTIVA', `${safeStreak}d`, '#FBBF24');
  drawStatCard(
    rightX,
    scopeLabel === 'Histórico' ? 'ASISTENCIAS' : 'ENTRENOS DEL MES',
    `${safeSessions}`,
    '#FFFFFF'
  );

  // 8. Sello inferior discreto
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  drawRoundedRectPath(ctx, W / 2 - 250, 1710, 500, 62, 31);
  ctx.fill();

  ctx.fillStyle = 'rgba(228, 228, 231, 0.82)';
  ctx.font = '800 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(`RANKING OFICIAL · ${safeGym}`, W / 2, 1749);

  ctx.fillStyle = `rgba(${ar}, ${ag}, ${ab}, 0.85)`;
  ctx.font = '700 20px system-ui, -apple-system, sans-serif';
  ctx.fillText('MI GYM · TEMPORADA DE RACHA', W / 2, 1815);

  // Exportar Blob PNG
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) return { ok: false, mode: 'blob_error' };

  const fileName = `ranking-${safeRank}-${safeGym.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`;
  try {
    if (
      typeof File !== 'undefined' &&
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function'
    ) {
      const file = new File([blob], fileName, { type: 'image/png' });
      const canShareFiles =
        typeof navigator.canShare !== 'function' || navigator.canShare({ files: [file] });
      if (canShareFiles) {
        await navigator.share({
          files: [file],
          title: `Puesto #${safeRank} en ${gymName}`,
          text: `Puesto #${safeRank} con racha de ${safeStreak} días en ${gymName}`,
        });
        return { ok: true, mode: 'shared' };
      }
    }
  } catch (err) {
    if (err?.name === 'AbortError') {
      return { ok: true, mode: 'cancelled' };
    }
  }

  // Fallback descarga directa PNG
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
  return { ok: true, mode: 'downloaded' };
}

/**
 * Builds a friendly check-in WhatsApp message with today's anti-saturation routine,
 * a manual `wa.me` link, and an optional auto-send hook (`sendWhatsAppAuto`).
 */

function normalizePhoneDigits(phone = '') {
  const digits = String(phone).replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `52${digits}`;
  return digits;
}

export function buildCheckinWhatsAppMessage({ gym, member, membershipSummary, routine }) {
  const firstName = (member.nombre || 'Socio').split(' ')[0];
  let exerciseLines = '';

  if (routine?.esManualCoach && Array.isArray(routine.bloques) && routine.bloques.length > 0) {
    exerciseLines = routine.bloques
      .map((blk, bIdx) => {
        const names = (blk.ejercicios || [])
          .map((e) => `${e.maquinaNombre} (${e.ocupacionEstimada}% uso)`)
          .join(' + ');
        return `${bIdx + 1}. [${blk.blockLabel} · ${blk.series}x${blk.reps} · ${blk.descansoSeg}s] ${names}`;
      })
      .join('\n');
  } else {
    exerciseLines = (routine?.ejercicios || [])
      .slice(0, 6)
      .map(
        (ex, idx) =>
          `${idx + 1}. ${ex.maquinaNombre} (${ex.series}x${ex.reps} · ${ex.ocupacionEstimada}% uso)`
      )
      .join('\n');
  }

  const statusNote =
    membershipSummary.estadoVencimiento === 'por_vencer'
      ? `\nAviso: tu membresía vence en ${membershipSummary.diasRestantes} día(s) (${member.fechaVencimiento}).`
      : '';

  const focusLine = routine?.esManualCoach
    ? `Rutina asignada: ${routine.enfoqueDia}`
    : routine?.enfoqueDia
    ? `Hoy (${routine.diaLabel || 'Hoy'}): ${routine.enfoqueDia}`
    : `Tu rutina anti-saturación de hoy (${routine.franjaHorariaLabel}):`;

  const coachFirma = `Rutina asignada por Coach: ${routine?.coachNombre || member?.coachAsignado || gym?.coachPrincipal || 'Coach Principal'}`;

  const text = [
    `Hola ${firstName}, bienvenido a ${gym.nombreGym}.`,
    `${focusLine} (${routine.franjaHorariaLabel})`,
    exerciseLines || 'Circuito libre en piso.',
    `${routine?.esManualCoach ? '' : `Tiempo estimado ahorrado sin espera: ~${routine.minutosAhorradosEstimados} min.\n`}${coachFirma}${statusNote}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const targetPhone = normalizePhoneDigits(member.telefono || gym.whatsappNumero);
  const waLink = targetPhone
    ? `https://wa.me/${targetPhone}?text=${encodeURIComponent(text)}`
    : `https://wa.me/?text=${encodeURIComponent(text)}`;

  return { text, waLink, targetPhone };
}

/**
 * Optional hook for automated WhatsApp delivery when `modoEnvioWhatsapp === "auto_api"`.
 * Gracefully falls back without throwing if no external provider is configured.
 */
export async function sendWhatsAppAuto({ gym, member, text }) {
  if (gym?.modoEnvioWhatsapp !== 'auto_api') {
    return {
      sent: false,
      mode: gym?.modoEnvioWhatsapp || 'manual_link',
      reason: 'MODO_MANUAL_LINK',
    };
  }

  const apiUrl = process.env.WHATSAPP_API_URL?.trim();
  const apiToken = process.env.WHATSAPP_API_TOKEN?.trim();
  const to = normalizePhoneDigits(member?.telefono);

  if (!apiUrl || !apiToken || !to) {
    return {
      sent: false,
      mode: 'auto_api',
      reason: 'EXTERNAL_API_NOT_CONFIGURED_OR_NO_PHONE',
    };
  }

  try {
    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiToken}`,
      },
      body: JSON.stringify({
        from: normalizePhoneDigits(gym.whatsappNumero),
        to,
        message: text,
        memberId: member.id,
      }),
    });

    if (!response.ok) {
      return {
        sent: false,
        mode: 'auto_api',
        reason: `HTTP_${response.status}`,
      };
    }

    return {
      sent: true,
      mode: 'auto_api',
      to,
    };
  } catch (err) {
    return {
      sent: false,
      mode: 'auto_api',
      reason: err?.message || 'FETCH_ERROR',
    };
  }
}

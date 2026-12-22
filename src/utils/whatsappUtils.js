import { getMexicoDateString } from './memberEnrich';
import { formatMXN } from './storage';

/**
 * Normaliza un número mexicano para enlaces wa.me:
 * - Limpia caracteres no numéricos.
 * - Descarta vacíos y placeholders de demo ('525512345678' / '5512345678').
 * - 10 dígitos -> antepone '52'.
 * - 12+ dígitos iniciando con '52' -> conserva tal cual.
 */
export function normalizeMxWhatsappPhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits === '525512345678' || digits === '5512345678') return '';
  if (digits.length === 10) return `52${digits}`;
  if (digits.length >= 12 && digits.startsWith('52')) return digits;
  if (digits.length > 10) return digits;
  return '';
}

/**
 * Genera el texto ejecutivo del Corte de Caja listo para compartir por WhatsApp.
 */
export function buildShiftCutWhatsappText(cut = {}, gymName = 'Black Horse Gym') {
  const cleanGym = String(gymName || 'Black Horse Gym').trim() || 'Black Horse Gym';
  const fecha = String(
    cut?.fechaISO ||
      String(cut?.fecha || '').match(/\d{4}-\d{2}-\d{2}/)?.[0] ||
      getMexicoDateString()
  );
  const hora = String(
    cut?.horaCierre ||
      String(cut?.fecha || '').match(/\d{2}:\d{2}/)?.[0] ||
      '—'
  );
  const turno = String(cut?.turno || 'Matutino');
  const cajero = String(cut?.trabajadorNombre || cut?.closedByName || 'Recepción');

  const fondoInicial = Number(cut?.fondoInicialMXN ?? 0) || 0;
  const efectivoMembresias = Number(cut?.efectivoMembresiasMXN ?? 0) || 0;
  const efectivoMostrador = Number(cut?.efectivoMostradorMXN ?? 0) || 0;
  const porMetodo = cut?.porMetodo || {};
  const efectivoIngresos = Number(
    cut?.efectivoIngresosMXN ?? porMetodo.Efectivo ?? efectivoMembresias + efectivoMostrador
  ) || 0;
  const efectivoEgresos = Number(cut?.efectivoEgresosMXN ?? cut?.gastosMXN ?? 0) || 0;
  const efectivoEsperado = Number(
    cut?.efectivoEsperadoMXN ?? Math.max(0, fondoInicial + efectivoIngresos - efectivoEgresos)
  ) || 0;
  const sinConteo = Boolean(cut?.cierreSinConteoFinal);
  const hasContado =
    !sinConteo &&
    cut?.efectivoContadoMXN !== null &&
    cut?.efectivoContadoMXN !== undefined &&
    cut?.efectivoContadoMXN !== '';
  const efectivoContado = hasContado ? Number(cut.efectivoContadoMXN) || 0 : null;
  const diffRaw =
    !sinConteo &&
    cut?.diferenciaEfectivoMXN !== null &&
    cut?.diferenciaEfectivoMXN !== undefined &&
    cut?.diferenciaEfectivoMXN !== ''
      ? Number(cut.diferenciaEfectivoMXN)
      : efectivoContado !== null
      ? efectivoContado - efectivoEsperado
      : null;

  let diffLabel = '⚠️ Cierre sin conteo final';
  if (!sinConteo && diffRaw !== null && Number.isFinite(diffRaw)) {
    if (Math.abs(diffRaw) < 0.01) {
      diffLabel = `✅ Cuadrado (${formatMXN(0)})`;
    } else if (diffRaw < 0) {
      diffLabel = `⚠️ Faltante (${formatMXN(diffRaw)})`;
    } else {
      diffLabel = `ℹ️ Sobrante (+${formatMXN(diffRaw)})`;
    }
  }

  const transferencia = Number(porMetodo.Transferencia ?? 0) || 0;
  const tarjeta = Number(porMetodo.Tarjeta ?? 0) || 0;
  const totalNeto = Number(cut?.netoMXN ?? cut?.totalNetoMXN ?? 0) || 0;
  const fondoSiguiente = Number(cut?.fondoSiguienteTurnoMXN ?? fondoInicial) || 0;
  const efectivoRetirar = Number(
    cut?.efectivoRetirarMXN ??
      Math.max(0, (efectivoContado !== null ? efectivoContado : efectivoEsperado) - fondoSiguiente)
  ) || 0;
  const aguasCierre =
    cut?.aguasFisicasCierre !== null &&
    cut?.aguasFisicasCierre !== undefined &&
    cut?.aguasFisicasCierre !== ''
      ? Number(cut.aguasFisicasCierre)
      : null;

  const anuladasCount = Number(cut?.ventasAnuladasCount ?? 0) || 0;
  const anuladasMXN = Number(cut?.ventasAnuladasMXN ?? 0) || 0;
  const nota = String(cut?.notaAjuste || cut?.notes || '').trim();

  const lines = [
    `*CORTE DE CAJA — ${cleanGym}*`,
    `📅 Fecha: ${fecha} · 🕒 ${hora}`,
    `🏷️ Turno: ${turno} · 👤 Cajero: ${cajero}`,
    '',
    '*Desglose de Efectivo*',
    `• Fondo inicial: ${formatMXN(fondoInicial)}`,
    `• Ingresos efectivo: +${formatMXN(efectivoIngresos)} (Memb. ${formatMXN(efectivoMembresias)} + Most. ${formatMXN(efectivoMostrador)})`,
    `• Gastos/egresos efectivo: -${formatMXN(efectivoEgresos)}`,
    `• *Efectivo esperado:* ${formatMXN(efectivoEsperado)}`,
    `• *Efectivo contado:* ${efectivoContado !== null ? formatMXN(efectivoContado) : 'Sin conteo'}`,
    `• *Diferencia:* ${diffLabel}`,
    '',
    '*Otros Métodos y Total*',
    `• Transferencia: ${formatMXN(transferencia)}`,
    `• Tarjeta: ${formatMXN(tarjeta)}`,
    `• *Total neto del turno:* ${formatMXN(totalNeto)}`,
    '',
    '*Control Operativo*',
    `• Fondo siguiente turno: ${formatMXN(fondoSiguiente)}`,
    `• Efectivo a retirar: ${formatMXN(efectivoRetirar)}`,
    ...(aguasCierre !== null ? [`• Aguas físicas al cierre: ${aguasCierre} pzas`] : []),
    `• Ventas anuladas: ${anuladasCount} movs · ${formatMXN(anuladasMXN)}`,
    ...(nota ? ['', `📝 Nota: ${nota}`] : []),
  ];

  return lines.join('\n');
}

/**
 * Construye el enlace wa.me del corte de caja usando primero el WhatsApp del Dueño
 * y como respaldo el WhatsApp del gimnasio (o selector de contacto si no hay número).
 */
export function buildShiftCutWhatsappUrl(cut = {}, gymConfig = {}) {
  const gymName = gymConfig?.nombreGym || 'Black Horse Gym';
  const text = buildShiftCutWhatsappText(cut, gymName);
  const ownerPhone = normalizeMxWhatsappPhone(gymConfig?.ownerWhatsappNumero);
  const gymPhone = normalizeMxWhatsappPhone(gymConfig?.whatsappNumero);
  const targetPhone = ownerPhone || gymPhone;
  if (targetPhone) {
    return `https://wa.me/${targetPhone}?text=${encodeURIComponent(text)}`;
  }
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/**
 * Construye el enlace wa.me para recordatorio de cobranza (por vencer o recién vencido).
 * Retorna null si el socio no tiene teléfono válido de 10+ dígitos.
 */
export function buildCollectionReminderWhatsappUrl(member = {}, gymConfig = {}, mode = 'expiring') {
  const phone = normalizeMxWhatsappPhone(member?.telefono || member?.phone || '');
  if (!phone) return null;

  const gymName = String(gymConfig?.nombreGym || 'Black Horse Gym').trim() || 'Black Horse Gym';
  const nombre = String(member?.nombre || member?.name || 'Socio').trim();
  const plan = String(member?.plan || member?.tarifaHabitual || 'Mensualidad').trim();
  const expiry = String(member?.fechaVencimiento || member?.expiry_date || '').trim().slice(0, 10);
  const diasRestantes = Number(member?.diasRestantes ?? 0);
  const diasVencido = Math.max(1, Number(member?.diasVencido ?? 1) || 1);

  let msg = '';
  if (mode === 'overdue') {
    msg = `Hola ${nombre}, te saludamos desde ${gymName}. Notamos que tu membresía (${plan}) venció hace ${diasVencido} ${
      diasVencido === 1 ? 'día' : 'días'
    }${expiry ? ` (${expiry})` : ''}. ¡Te esperamos en recepción para reactivar tu acceso y continuar con tu entrenamiento!`;
  } else {
    const duePart =
      diasRestantes <= 0
        ? 'vence hoy'
        : diasRestantes === 1
        ? `vence mañana (${expiry})`
        : `vence el ${expiry}`;
    msg = `Hola ${nombre}, te recordamos con gusto desde ${gymName} que tu membresía (${plan}) ${duePart}. Renueva a tiempo para conservar tu acceso activo y mantener tu racha.`;
  }

  return `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
}

/**
 * Construye el payload estándar de ticket térmico para imprimir o reimprimir cualquier corte.
 */
export function buildThermalCorteTicketPayload(cut = {}, gymConfig = {}) {
  const porMetodo = cut?.porMetodo || {};
  const fondoInicial = Number(cut?.fondoInicialMXN ?? 0) || 0;
  const efectivoIngresos = Number(cut?.efectivoIngresosMXN ?? porMetodo.Efectivo ?? 0) || 0;
  const efectivoEgresos = Number(cut?.efectivoEgresosMXN ?? cut?.gastosMXN ?? 0) || 0;
  const expected = Number(
    cut?.efectivoEsperadoMXN ?? Math.max(0, fondoInicial + efectivoIngresos - efectivoEgresos)
  ) || 0;
  const counted =
    cut?.efectivoContadoMXN !== null &&
    cut?.efectivoContadoMXN !== undefined &&
    cut?.efectivoContadoMXN !== ''
      ? Number(cut.efectivoContadoMXN) || 0
      : null;
  const diff =
    cut?.diferenciaEfectivoMXN !== null &&
    cut?.diferenciaEfectivoMXN !== undefined &&
    cut?.diferenciaEfectivoMXN !== ''
      ? Number(cut.diferenciaEfectivoMXN)
      : counted !== null
      ? counted - expected
      : null;
  const nextFloat = Number(cut?.fondoSiguienteTurnoMXN ?? fondoInicial) || 0;
  const withdraw = Number(
    cut?.efectivoRetirarMXN ??
      Math.max(0, (counted !== null ? counted : expected) - nextFloat)
  ) || 0;

  return {
    type: 'corte',
    gymName: gymConfig?.nombreGym || 'BLACK HORSE',
    fecha: cut?.fechaISO || '',
    hora: cut?.horaCierre || '',
    turno: cut?.turno || 'Matutino',
    operador: cut?.trabajadorNombre || 'Recepción',
    corteSummary: {
      fondoInicialMXN: fondoInicial,
      membresiasMXN: Number(cut?.membresiasMXN ?? 0) || 0,
      mostradorMXN: Number(cut?.mostradorMXN ?? 0) || 0,
      efectivoMXN: efectivoIngresos,
      efectivoMembresiasMXN: Number(cut?.efectivoMembresiasMXN ?? 0) || 0,
      efectivoMostradorMXN: Number(cut?.efectivoMostradorMXN ?? 0) || 0,
      efectivoEgresosMXN: efectivoEgresos,
      transferenciaMXN: Number(porMetodo.Transferencia ?? 0) || 0,
      tarjetaMXN: Number(porMetodo.Tarjeta ?? 0) || 0,
      transferenciaTarjetaMXN:
        (Number(porMetodo.Transferencia ?? 0) || 0) + (Number(porMetodo.Tarjeta ?? 0) || 0),
      gastosMXN: Number(cut?.gastosMXN ?? 0) || 0,
      efectivoEsperadoMXN: expected,
      efectivoContadoMXN: counted,
      diferenciaEfectivoMXN: diff,
      diferenciaMXN: diff,
      fondoSiguienteTurnoMXN: nextFloat,
      efectivoRetirarMXN: withdraw,
      aguasFisicas:
        cut?.aguasFisicasCierre !== null && cut?.aguasFisicasCierre !== undefined
          ? Number(cut.aguasFisicasCierre)
          : null,
    },
  };
}

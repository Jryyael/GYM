import { jsPDF } from 'jspdf';
import { computeMembershipExpiryISO, normalizeText, toISODate } from './memberEnrich.js';
import { resolveTenantBrandName } from './brandUtils.js';
import {
  WEEKDAY_LABELS,
  WEEKDAY_ORDER,
  generateSmartRoutine,
  resolveManualCoachRoutine,
} from './routineEngine.js';

function sanitizeFileSlug(value = 'socio') {
  return (
    normalizeText(value)
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'socio'
  );
}

function pdfText(str = '') {
  return String(str)
    .replace(/[–—]/g, '-')
    .replace(/×/g, 'x')
    .replace(/✓/g, 'OK');
}

export function buildMonthlyRoutinePdfData({
  machines = [],
  member = null,
  gymConfig = {},
  goal = 'Hipertrofia',
  methodology = 'Hipertrofia / Weider',
  level = 'Intermedio',
  daysPerWeek = 5,
  timeSlot = 'pico',
  rotationIndex = 0,
  coachNombre = 'Osvaldo Sánchez',
  customDays = null,
}) {
  const today = toISODate();
  const cleanDaysCount = Math.min(7, Math.max(1, Number(daysPerWeek) || 5));
  const sexo = member?.sexo === 'mujer' ? 'mujer' : 'hombre';
  const sexoLabel = sexo === 'mujer' ? 'Mujer' : 'Hombre';
  const memberNombre = member?.nombre || 'Socio General';
  const expiryEnd =
    member?.fechaVencimiento && member.fechaVencimiento > today
      ? member.fechaVencimiento
      : computeMembershipExpiryISO(today, 'Mensualidad');
  const resolvedCoach =
    member?.coachAsignado || coachNombre || gymConfig?.coachPrincipal || 'Osvaldo Sánchez';

  const manualResolved = member?.rutinaManual
    ? resolveManualCoachRoutine({
        manualRoutine: member.rutinaManual,
        machines,
        timeSlot,
        memberName: memberNombre,
        fallbackCoachNombre: resolvedCoach,
      })
    : null;

  let days = [];
  if (Array.isArray(customDays) && customDays.length > 0) {
    days = customDays.slice(0, cleanDaysCount).map((d, dIdx) => ({
      dayKey: WEEKDAY_ORDER[dIdx % WEEKDAY_ORDER.length],
      dayLabel: d.label || `Día ${dIdx + 1}`,
      focusLabel: d.focus || 'Entrenamiento del día',
      exercises: (d.exercises || []).map((ex, eIdx) => {
        const restMatch = String(ex.rest || '60').match(/(\d+)/);
        const restSec = restMatch ? Number(restMatch[1]) : 60;
        return {
          uid: ex.uid || `EX-${dIdx}-${eIdx}`,
          ejercicio: ex.name || ex.ejercicio || 'Ejercicio',
          series: ex.series || 4,
          reps: ex.reps || '12',
          descansoSeg: /min/i.test(String(ex.rest || '')) ? restSec * 60 : restSec,
          machine: {
            nombre: ex.name || ex.ejercicio || 'Ejercicio',
            zona: ex.category || 'Gimnasio',
          },
        };
      }),
    }));
  } else {
    const activeDayKeys = WEEKDAY_ORDER.slice(0, cleanDaysCount);
    days = activeDayKeys.map((dayKey) => {
      const dayRoutine = generateSmartRoutine({
        machines,
        timeSlot,
        goal,
        level,
        daysPerWeek: cleanDaysCount,
        memberName: memberNombre,
        sexo,
        dayKey,
        plantillasRutina: gymConfig?.plantillasRutina,
        memberSchedule: member?.rutinaSemanal,
        rotationIndex,
        coachNombre: resolvedCoach,
      });

      return {
        dayKey,
        dayLabel: WEEKDAY_LABELS[dayKey],
        focusLabel: dayRoutine.dayContext?.focusLabel || 'Entrenamiento del día',
        exercises: dayRoutine.exercises || [],
      };
    });
  }

  const resolvedGymName = resolveTenantBrandName(gymConfig?.nombreGym, gymConfig?.gym_name);

  return {
    gymNombre: resolvedGymName,
    gymLogoUrl: gymConfig?.logoUrl || gymConfig?.logoMobileUrl || '',
    memberNombre,
    memberId: member?.id || '',
    telefono: member?.telefono || '',
    sexo,
    sexoLabel,
    goal,
    methodology: methodology || 'Hipertrofia / Weider',
    level,
    daysPerWeek: cleanDaysCount,
    vigenciaInicio: today,
    vigenciaFin: expiryEnd,
    vigenciaLabel: `Del ${today} al ${expiryEnd}`,
    coachNombre: manualResolved?.coachNombre || resolvedCoach,
    manualCoachRoutine: Array.isArray(customDays) && customDays.length > 0 ? null : manualResolved,
    days,
    sello: `Powered by ${resolvedGymName}`,
  };
}

export function createRoutinePdfDoc(planData, scope = 'mensual', options = {}) {
  const resolvedBrandName = resolveTenantBrandName(
    options?.gymName,
    planData?.gymNombre
  );
  const isWeekly = scope === 'semanal';
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 40;
  const contentWidth = pageWidth - marginX * 2;
  let y = 40;

  const drawFooter = () => {
    const footerY = pageHeight - 28;
    doc.setDrawColor(210, 210, 210);
    doc.line(marginX, footerY - 12, pageWidth - marginX, footerY - 12);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(40, 40, 40);
    doc.text(pdfText(`Rutina asignada por Coach: ${planData.coachNombre}`), marginX, footerY);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(110, 110, 110);
    doc.text(pdfText(planData.sello || `Powered by ${resolvedBrandName}`), pageWidth - marginX, footerY, {
      align: 'right',
    });
  };

  const ensureSpace = (neededPt = 40) => {
    if (y + neededPt > pageHeight - 54) {
      drawFooter();
      doc.addPage();
      y = 42;
    }
  };

  // Header Band
  let textStartX = marginX;
  if (typeof planData.gymLogoUrl === 'string' && planData.gymLogoUrl.startsWith('data:image/')) {
    try {
      const fmt = planData.gymLogoUrl.includes('png') ? 'PNG' : 'JPEG';
      doc.addImage(planData.gymLogoUrl, fmt, marginX, y - 4, 40, 40);
      textStartX = marginX + 52;
    } catch {
      // Skip unsupported image formats gracefully
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(10, 10, 10);
  doc.text(resolvedBrandName, textStartX, y + 12);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(80, 80, 80);
  doc.text(
    isWeekly
      ? 'RUTINA SEMANAL DE ENTRENAMIENTO ANTI-SATURACION'
      : 'RUTINA MENSUAL DE ENTRENAMIENTO ANTI-SATURACION',
    textStartX,
    y + 29
  );

  y += 50;
  doc.setDrawColor(10, 10, 10);
  doc.setLineWidth(1.2);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 16;

  // Member Metadata Box
  doc.setFillColor(246, 246, 246);
  doc.setDrawColor(215, 215, 215);
  doc.roundedRect(marginX, y, contentWidth, 56, 6, 6, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(10, 10, 10);
  doc.text(`Socio: ${planData.memberNombre}`, marginX + 12, y + 19);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(55, 55, 55);
  doc.text(
    `Sexo: ${planData.sexoLabel}  |  Objetivo: ${planData.goal}  |  Nivel: ${planData.level}  |  ${planData.daysPerWeek} dias/sem`,
    marginX + 12,
    y + 35
  );
  doc.text(
    isWeekly ? 'Plan semanal: Lunes a Sabado' : `Vigencia del mes: ${planData.vigenciaLabel}`,
    marginX + 12,
    y + 49
  );

  y += 74;

  // Optional Manual Coach Blocks Section
  if (
    planData.manualCoachRoutine &&
    Array.isArray(planData.manualCoachRoutine.bloques) &&
    planData.manualCoachRoutine.bloques.length > 0
  ) {
    ensureSpace(70);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(10, 10, 10);
    doc.text(
      `Plan Personalizado del Coach: ${planData.manualCoachRoutine.titulo || 'Bloques'}`,
      marginX,
      y
    );
    y += 14;

    planData.manualCoachRoutine.bloques.forEach((blk) => {
      const items = blk.ejercicios || [];
      ensureSpace(24 + items.length * 14);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(25, 25, 25);
      doc.text(
        `${blk.blockLabel} (${blk.series} series x ${blk.reps} · Descanso ${blk.descansoSeg}s)`,
        marginX + 6,
        y
      );
      y += 13;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(65, 65, 65);
      items.forEach((item, idx) => {
        doc.text(
          `- ${idx + 1}. ${item.machine?.nombre || item.ejercicio} (${item.machine?.zona || 'Piso'})`,
          marginX + 16,
          y
        );
        y += 13;
      });
      y += 4;
    });
    y += 8;
  }

  // Monthly Weekly Schedule Table / Sections
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(10, 10, 10);
  doc.text('Estructura Semanal del Mes (Equipos Activos en Piso)', marginX, y);
  y += 16;

  planData.days.forEach((day) => {
    const exList = day.exercises || [];
    ensureSpace(44 + exList.length * 16);

    // Day Header Strip
    doc.setFillColor(18, 18, 18);
    doc.roundedRect(marginX, y, contentWidth, 22, 4, 4, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(255, 255, 255);
    doc.text(pdfText(`${day.dayLabel.toUpperCase()} - ${day.focusLabel}`), marginX + 10, y + 14.5);
    y += 32;

    if (exList.length === 0) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(9);
      doc.setTextColor(110, 110, 110);
      doc.text('Sin maquinas activas registradas para este grupo.', marginX + 10, y);
      y += 18;
      return;
    }

    exList.forEach((ex, i) => {
      ensureSpace(18);
      const restText = ex.descansoSeg > 0 ? `Descanso ${ex.descansoSeg}s` : 'Continuo';
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(20, 20, 20);
      doc.text(pdfText(`${i + 1}. ${ex.machine?.nombre || ex.ejercicio}`), marginX + 8, y);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(75, 75, 75);
      doc.text(
        pdfText(
          `${ex.series} series x ${ex.reps}  ·  ${restText}  ·  ${ex.machine?.zona || 'Piso'}`
        ),
        pageWidth - marginX - 6,
        y,
        { align: 'right' }
      );

      doc.setDrawColor(235, 235, 235);
      doc.line(marginX + 6, y + 4, pageWidth - marginX - 6, y + 4);
      y += 16;
    });

    y += 8;
  });

  drawFooter();
  return doc;
}

export function createMonthlyRoutinePdfDoc(planData) {
  return createRoutinePdfDoc(planData, 'mensual');
}

export function downloadMonthlyRoutinePdf(planData) {
  const doc = createRoutinePdfDoc(planData, 'mensual');
  const slug = sanitizeFileSlug(planData?.memberNombre || 'socio');
  const fileName = `Rutina-Mensual-${slug}.pdf`;
  doc.save(fileName);
  return { doc, fileName };
}

export function downloadWeeklyRoutinePdf(planData) {
  const doc = createRoutinePdfDoc(planData, 'semanal');
  const slug = sanitizeFileSlug(planData?.memberNombre || 'socio');
  const fileName = `Rutina-Semanal-${slug}.pdf`;
  doc.save(fileName);
  return { doc, fileName };
}

export function buildMonthlyPdfWhatsAppLink({ member, gymConfig }) {
  const firstName = String(member?.nombre || 'Socio').trim().split(/\s+/)[0] || 'Socio';
  const gymName = resolveTenantBrandName(gymConfig?.nombreGym, gymConfig?.gym_name);
  const rawDigits = String(member?.telefono || '').replace(/\D/g, '');
  const phone = rawDigits.length === 10 ? `52${rawDigits}` : rawDigits;
  const message = `¡Hola ${firstName}! Aquí tienes tu rutina de ${gymName}. ¡A darle con todo!`;
  const waLink = phone
    ? `https://wa.me/${phone}?text=${encodeURIComponent(message)}`
    : `https://wa.me/?text=${encodeURIComponent(message)}`;

  return { waLink, message, phone };
}

export function formatRoutinePlainText(planData, scope = 'mensual') {
  if (!planData) return '';
  const isWeekly = scope === 'semanal';
  const lines = [];
  lines.push(`${isWeekly ? 'RUTINA SEMANAL' : 'RUTINA MENSUAL'} — ${planData.gymNombre}`);
  lines.push(`Socio: ${planData.memberNombre}`);
  lines.push(
    `Objetivo: ${planData.goal}${planData.methodology ? ` · Metodología: ${planData.methodology}` : ''} · ${planData.daysPerWeek} días/sem`
  );
  if (!isWeekly) {
    lines.push(`Vigencia: ${planData.vigenciaLabel}`);
  }
  lines.push(`Coach: ${planData.coachNombre}`);
  lines.push('');

  if (planData.manualCoachRoutine && Array.isArray(planData.manualCoachRoutine.bloques)) {
    lines.push(
      `RUTINA PERSONALIZADA: ${String(planData.manualCoachRoutine.titulo || 'Coach').toUpperCase()}`
    );
    planData.manualCoachRoutine.bloques.forEach((blk, idx) => {
      const names = (blk.ejercicios || [])
        .map((ex) => ex.machineNombre || ex.nombre || 'Ejercicio')
        .join(' + ');
      const rest = Number(blk.descansoSeg) > 0 ? ` · Desc. ${blk.descansoSeg}s` : '';
      const prefix =
        blk.tipo === 'superset'
          ? 'Superserie'
          : blk.tipo === 'circuito'
          ? 'Circuito'
          : `Bloque ${idx + 1}`;
      lines.push(`${idx + 1}. [${prefix}] ${names} — ${blk.series} series x ${blk.reps}${rest}`);
    });
  } else {
    (planData.days || []).forEach((day) => {
      lines.push(`${String(day.dayLabel || '').toUpperCase()} — ${day.focusLabel}`);
      if (!day.exercises || day.exercises.length === 0) {
        lines.push('  - Sin ejercicios asignados.');
      } else {
        day.exercises.forEach((ex, i) => {
          const rest = Number(ex.descansoSeg) > 0 ? ` (Desc. ${ex.descansoSeg}s)` : '';
          lines.push(
            `  ${i + 1}. ${ex.machine?.nombre || ex.ejercicio} — ${ex.series} series x ${ex.reps}${rest}`
          );
        });
      }
      lines.push('');
    });
  }

  return lines.join('\n').trim();
}

export function formatMonthlyRoutinePlainText(planData) {
  return formatRoutinePlainText(planData, 'mensual');
}

function buildTextWhatsAppResult(plainText, member) {
  const rawDigits = String(member?.telefono || '').replace(/\D/g, '');
  const phone = rawDigits.length === 10 ? `52${rawDigits}` : rawDigits;
  const waLink = phone
    ? `https://wa.me/${phone}?text=${encodeURIComponent(plainText)}`
    : `https://wa.me/?text=${encodeURIComponent(plainText)}`;
  return { plainText, waLink, phone };
}

export function buildWeeklyRoutineTextWhatsApp({ planData, member }) {
  return buildTextWhatsAppResult(formatRoutinePlainText(planData, 'semanal'), member);
}

export function buildMonthlyRoutineTextWhatsApp({ planData, member }) {
  return buildTextWhatsAppResult(formatRoutinePlainText(planData, 'mensual'), member);
}

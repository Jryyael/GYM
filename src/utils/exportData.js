import { toISODate } from './memberEnrich.js';
import { getExpensePaymentMethodLabel, getPnlExpenseCategoryLabel } from './pnlUtils.js';

function escapeCsvCell(value) {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvContent(headers = [], rows = []) {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  return `\uFEFF${lines.join('\r\n')}`;
}

export function buildMembersCsv(enrichedMembers = []) {
  const headers = [
    'ID',
    'Nombre',
    'Telefono',
    'ID Huella / Biometría',
    'Plan Habitual',
    'Monto Habitual MXN',
    'Estado',
    'Adeudo MXN',
    'Fecha Vencimiento',
    'Vigencia',
    'Antiguedad Meses',
    'Objetivo Actual',
    'Ultimo Pago',
  ];

  const rows = enrichedMembers.map((m) => [
    m.id,
    m.nombre,
    m.telefono || '',
    m.huellaId || '',
    m.tarifaHabitual || 'Mensualidad',
    Number(m.montoHabitualMXN) || 0,
    m.estadoEtiqueta || '',
    Number(m.adeudoMXN) || 0,
    m.fechaVencimiento || '',
    m.estadoVencimiento === 'vencido'
      ? `Vencido hace ${m.diasVencido} dia(s)`
      : m.diasRestantes === 0
      ? 'Vence hoy'
      : `Faltan ${m.diasRestantes} dia(s)`,
    m.mesesEnGym || 1,
    m.objetivo || '',
    m.ultimoPagoFecha || 'Sin pagos',
  ]);

  return buildCsvContent(headers, rows);
}

export function buildCashRegisterCsv({
  transactions = [],
  expenses = [],
  shiftHistory = [],
  cashSummary = {},
  members = [],
}) {
  const rows = [];

  rows.push(['RESUMEN TURNO ACTUAL', '', '', '', '', '']);
  rows.push([
    'Caja Neta MXN',
    Number(cashSummary.netTotal) || 0,
    'Membresias MXN',
    Number(cashSummary.membershipsMXN) || 0,
    'Mostrador MXN',
    Number(cashSummary.counterMXN) || 0,
  ]);
  rows.push(['Gastos MXN', Number(cashSummary.totalExpenses) || 0, '', '', '', '']);
  rows.push(['', '', '', '', '', '']);

  rows.push(['MOVIMIENTOS DEL TURNO', '', '', '', '', '']);
  rows.push(['ID', 'Fecha', 'Hora', 'Tipo', 'Concepto', 'Metodo / Monto MXN']);
  transactions.forEach((t) => {
    rows.push([
      t.id,
      t.fecha || toISODate(),
      t.hora || '',
      t.origen || 'Ingreso',
      t.concepto || '',
      `${t.metodo || ''} (${Number(t.montoMXN) || 0})`,
    ]);
  });
  expenses.forEach((e) => {
    rows.push([
      e.id,
      e.fecha || toISODate(),
      e.hora || '',
      'Gasto',
      e.concepto || '',
      `${e.metodo || ''} (-${Number(e.montoMXN) || 0})`,
    ]);
  });

  rows.push(['', '', '', '', '', '']);
  rows.push(['CORTES CERRADOS', '', '', '', '', '']);
  rows.push(['ID Corte', 'Fecha / Turno', 'Membresias MXN', 'Mostrador MXN', 'Gastos MXN', 'Neto MXN']);
  shiftHistory.forEach((c) => {
    rows.push([
      c.id,
      c.fecha || '',
      Number(c.membresiasMXN) || 0,
      Number(c.mostradorMXN) || 0,
      Number(c.gastosMXN) || 0,
      Number(c.netoMXN) || 0,
    ]);
  });

  if (Array.isArray(members) && members.length > 0) {
    rows.push(['', '', '', '', '', '']);
    rows.push(['SOCIOS Y BIOMETRIA', '', '', '', '', '']);
    rows.push(['ID', 'Nombre', 'Telefono', 'ID Huella / Biometría', 'Plan', 'Fecha Vencimiento']);
    members.forEach((m) => {
      rows.push([
        m.id,
        m.nombre || '',
        m.telefono || '',
        m.huellaId || '',
        m.tarifaHabitual || 'Mensualidad',
        m.fechaVencimiento || '',
      ]);
    });
  }

  return `\uFEFF${rows.map((r) => r.map(escapeCsvCell).join(',')).join('\r\n')}`;
}

export function triggerBrowserDownload(filename, content, mimeType = 'text/plain;charset=utf-8') {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  try {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  } catch {
    return false;
  }
}

export function exportMembersToCSV(enrichedMembers = []) {
  const csv = buildMembersCsv(enrichedMembers);
  const filename = `BlackHorse_Socios_${toISODate()}.csv`;
  return triggerBrowserDownload(filename, csv, 'text/csv;charset=utf-8;');
}

export function exportCashRegisterToCSV(payload) {
  const csv = buildCashRegisterCsv(payload);
  const filename = `BlackHorse_CorteCaja_${toISODate()}.csv`;
  return triggerBrowserDownload(filename, csv, 'text/csv;charset=utf-8;');
}

export function exportPnlToCSV({ periodLabel = '', periodKey = 'todos', pnl }) {
  if (!pnl) return false;
  const rows = [
    ['ESTADO DE RESULTADOS (P&L) · BLACK HORSE', periodLabel || periodKey, ''],
    ['Concepto / Rubro', 'Tipo / Categoría', 'Monto MXN'],
    ['Membresías y Planes', 'Ingreso (+)', Number(pnl.income?.membresias || 0).toFixed(2)],
    ['Visitas / Pases del Día', 'Ingreso (+)', Number(pnl.income?.visitas || 0).toFixed(2)],
    ['Inventario / Tienda', 'Ingreso (+)', Number(pnl.income?.inventario || 0).toFixed(2)],
    ['TOTAL INGRESOS (+)', 'Subtotal Ingresos', Number(pnl.income?.totalIncome || 0).toFixed(2)],
    ['', '', ''],
  ];

  const byCat = pnl.expenses?.byCategory || {};
  Object.entries(byCat).forEach(([cat, amt]) => {
    rows.push([
      getPnlExpenseCategoryLabel(cat),
      'Gasto Operativo (-)',
      (-Math.abs(Number(amt) || 0)).toFixed(2),
    ]);
  });
  rows.push([
    'TOTAL GASTOS OPERATIVOS (-)',
    'Subtotal Gastos',
    (-Math.abs(Number(pnl.expenses?.totalExpenses || 0))).toFixed(2),
  ]);
  rows.push(['', '', '']);
  rows.push([
    pnl.netProfit >= 0 ? 'UTILIDAD NETA (=)' : 'PÉRDIDA NETA (=)',
    `Margen Neto: ${Number(pnl.netMarginPct || 0).toFixed(1)}%`,
    Number(pnl.netProfit || 0).toFixed(2),
  ]);

  const items = Array.isArray(pnl.expenses?.items) ? pnl.expenses.items : [];
  if (items.length > 0) {
    rows.push(['', '', '']);
    rows.push(['DETALLE DE GASTOS OPERATIVOS DEL PERIODO', '', '']);
    rows.push(['Fecha', 'Categoría', 'Concepto', 'Método / Origen', 'Fijo Recurrente', 'Monto MXN']);
    items.forEach((exp) => {
      rows.push([
        exp.expense_date || '',
        getPnlExpenseCategoryLabel(exp.category),
        exp.concept || '',
        getExpensePaymentMethodLabel(exp.payment_method || exp.metodo),
        exp.is_recurring ? 'Sí' : 'No',
        Number(exp.amount || 0).toFixed(2),
      ]);
    });
  }

  const headers = ['Sección', 'Detalle', 'Importe'];
  const csv = buildCsvContent(headers, rows);
  const safeTag = String(periodKey || toISODate()).replace(/[^a-zA-Z0-9_-]/g, '');
  const filename = `BlackHorse_EstadoResultados_${safeTag}.csv`;
  return triggerBrowserDownload(filename, csv, 'text/csv;charset=utf-8;');
}

export function buildJsonBackupPayload(gymState) {
  return {
    app: 'BLACK HORSE',
    version: 1,
    exportedAt: new Date().toISOString(),
    data: gymState,
  };
}

export function downloadJsonBackup(gymState) {
  const payload = buildJsonBackupPayload(gymState);
  const filename = `BlackHorse_Respaldo_${toISODate()}.json`;
  return triggerBrowserDownload(
    filename,
    JSON.stringify(payload, null, 2),
    'application/json;charset=utf-8;'
  );
}

export function parseBackupFileText(rawText) {
  const parsed = JSON.parse(String(rawText || ''));
  const candidate = parsed?.data && typeof parsed.data === 'object' ? parsed.data : parsed;
  if (
    !candidate ||
    typeof candidate !== 'object' ||
    !Array.isArray(candidate.members) ||
    !Array.isArray(candidate.machines) ||
    !candidate.gymConfig
  ) {
    throw new Error('El archivo no corresponde a un respaldo válido de BLACK HORSE.');
  }
  return candidate;
}

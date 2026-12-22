import { toISODate } from './memberEnrich';
import { roundMoney } from './storage';
import { ensureValidUuid } from '../services/syncEngine';

export const PNL_EXPENSE_CATEGORY_ITEMS = [
  { id: 'limpieza_insumos', label: 'Limpieza e Insumos' },
  { id: 'servicios', label: 'Servicios (Luz/Agua/Internet)' },
  { id: 'inventario', label: 'Inventario' },
  { id: 'mantenimiento', label: 'Mantenimiento' },
  { id: 'nomina', label: 'Nómina' },
  { id: 'renta', label: 'Renta' },
  { id: 'otros', label: 'Otros' },
];

export const PNL_EXPENSE_CATEGORIES = PNL_EXPENSE_CATEGORY_ITEMS.map((c) => c.id);

export const PNL_PAYMENT_METHODS = [
  { id: 'efectivo_caja', label: 'Efectivo de Caja' },
  { id: 'transferencia', label: 'Transferencia' },
];

export function getPnlExpenseCategoryLabel(raw = '') {
  const cleanId = normalizePnlExpenseCategory(raw);
  return PNL_EXPENSE_CATEGORY_ITEMS.find((c) => c.id === cleanId)?.label || 'Otros';
}

export function normalizeExpensePaymentMethod(raw = '') {
  const lower = String(raw || '').trim().toLowerCase();
  if (lower.includes('transf')) return 'transferencia';
  return 'efectivo_caja';
}

export function getExpensePaymentMethodLabel(raw = '') {
  return normalizeExpensePaymentMethod(raw) === 'transferencia'
    ? 'Transferencia'
    : 'Efectivo de Caja';
}

const SHORT_MONTHS_ES = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
];

export function normalizePnlExpenseCategory(raw = '') {
  const clean = String(raw || '').trim();
  const exact = PNL_EXPENSE_CATEGORY_ITEMS.find(
    (c) => c.id === clean.toLowerCase() || c.label.toLowerCase() === clean.toLowerCase()
  );
  if (exact) return exact.id;
  const lower = clean.toLowerCase();
  if (/limpieza|jabon|jabón|cloro|insumo|garrafon|garrafón|papel/.test(lower)) {
    return 'limpieza_insumos';
  }
  if (/luz|agua|internet|servicio|cfe|telmex/.test(lower)) return 'servicios';
  if (/renta|alquiler|local/.test(lower)) return 'renta';
  if (/nomina|nómina|sueldo|salario|coach|personal/.test(lower)) return 'nomina';
  if (/inventario|producto|suplemento|proteina|proteína|surtido/.test(lower)) {
    return 'inventario';
  }
  if (/mantenimiento|reparacion|reparación|equipo/.test(lower)) return 'mantenimiento';
  return 'otros';
}

function classifyIncomeBucket(origen = '', concepto = '', plan = '') {
  const orig = String(origen || '').toLowerCase();
  const text = `${concepto || ''} ${plan || ''}`.toLowerCase();
  if (orig.includes('mostrador') || orig === 'pos' || orig.includes('tienda')) {
    return 'inventario';
  }
  if (/\bvisita\b|pase del d[ií]a|pase 1 d[ií]a|1 d[ií]a/.test(text)) {
    return 'visitas';
  }
  return 'membresias';
}

function resolveCutDateISO(cut) {
  if (cut?.fechaISO && /^\d{4}-\d{2}-\d{2}/.test(cut.fechaISO)) {
    return cut.fechaISO.slice(0, 10);
  }
  const match = String(cut?.fecha || '').match(/(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : '';
}

function matchesPeriod(dateStr = '', periodKey = 'todos', fallbackToday = '') {
  if (!periodKey || periodKey === 'todos') return true;
  const effective = String(dateStr || fallbackToday).slice(0, 10);
  return effective.startsWith(periodKey);
}

export function computeIncomeBreakdownForPeriod({
  transactions = [],
  shiftHistory = [],
  periodKey = 'todos',
  fallbackToday = toISODate(),
} = {}) {
  let membresias = 0;
  let visitas = 0;
  let inventario = 0;

  (Array.isArray(transactions) ? transactions : []).forEach((t) => {
    if (!t || t.anulada) return;
    if (!matchesPeriod(t.fecha || fallbackToday, periodKey, fallbackToday)) return;
    const amt = Number(t.montoMXN) || 0;
    if (amt <= 0) return;
    const bucket = classifyIncomeBucket(t.origen, t.concepto, t.plan);
    if (bucket === 'inventario') inventario += amt;
    else if (bucket === 'visitas') visitas += amt;
    else membresias += amt;
  });

  (Array.isArray(shiftHistory) ? shiftHistory : []).forEach((cut) => {
    if (!cut) return;
    const cutDate = resolveCutDateISO(cut);
    if (!matchesPeriod(cutDate, periodKey, '')) return;

    const detalles = Array.isArray(cut.detalles) ? cut.detalles : [];
    const detailIncomes = detalles.filter((d) => d && !d.anulada && d.tipo !== 'gasto');
    if (detailIncomes.length > 0) {
      detailIncomes.forEach((d) => {
        const amt = Number(d.montoMXN) || 0;
        if (amt <= 0) return;
        const bucket = classifyIncomeBucket(d.origen, d.concepto, d.plan);
        if (bucket === 'inventario') inventario += amt;
        else if (bucket === 'visitas') visitas += amt;
        else membresias += amt;
      });
    } else {
      membresias += Number(cut.membresiasMXN) || 0;
      inventario += Number(cut.mostradorMXN) || 0;
    }
  });

  const roundedMembresias = roundMoney(membresias);
  const roundedVisitas = roundMoney(visitas);
  const roundedInventario = roundMoney(inventario);
  const totalIncome = roundMoney(roundedMembresias + roundedVisitas + roundedInventario);
  return {
    membresias: roundedMembresias,
    visitas: roundedVisitas,
    inventario: roundedInventario,
    totalIncome,
  };
}

export function computeOperatingExpensesForPeriod({
  gymExpenses = [],
  periodKey = 'todos',
} = {}) {
  const byCategory = {};
  PNL_EXPENSE_CATEGORIES.forEach((cat) => {
    byCategory[cat] = 0;
  });

  const filtered = (Array.isArray(gymExpenses) ? gymExpenses : [])
    .filter((exp) => {
      if (!exp) return false;
      const d = String(exp.expense_date || exp.fecha || '').slice(0, 10);
      if (!periodKey || periodKey === 'todos') return true;
      return d.startsWith(periodKey);
    })
    .slice()
    .sort((a, b) => {
      const da = String(a.expense_date || a.fecha || '');
      const db = String(b.expense_date || b.fecha || '');
      return db.localeCompare(da);
    });

  let totalExpenses = 0;
  let cashDrawerExpenses = 0;
  let transferExpenses = 0;

  for (const exp of filtered) {
    const amt = Math.max(0, Number(exp.amount ?? exp.montoMXN) || 0);
    const cat = normalizePnlExpenseCategory(exp.category || exp.categoria);
    const pm = normalizeExpensePaymentMethod(exp.payment_method || exp.metodo);
    byCategory[cat] = roundMoney((byCategory[cat] || 0) + amt);
    totalExpenses = roundMoney(totalExpenses + amt);
    if (pm === 'transferencia') transferExpenses = roundMoney(transferExpenses + amt);
    else cashDrawerExpenses = roundMoney(cashDrawerExpenses + amt);
  }

  return {
    items: filtered,
    byCategory,
    totalExpenses,
    cashDrawerExpenses,
    transferExpenses,
  };
}

export function computePnlStatement({
  transactions = [],
  shiftHistory = [],
  gymExpenses = [],
  periodKey = 'todos',
  fallbackToday = toISODate(),
} = {}) {
  const income = computeIncomeBreakdownForPeriod({
    transactions,
    shiftHistory,
    periodKey,
    fallbackToday,
  });
  const expenses = computeOperatingExpensesForPeriod({
    gymExpenses,
    periodKey,
  });

  const netProfit = roundMoney(income.totalIncome - expenses.totalExpenses);
  const netMarginPct =
    income.totalIncome > 0
      ? roundMoney((netProfit / income.totalIncome) * 100)
      : expenses.totalExpenses > 0
      ? -100
      : 0;

  return {
    income,
    expenses,
    netProfit,
    netMarginPct,
  };
}

export function computePnlMonthlyComparativeSeries({
  transactions = [],
  shiftHistory = [],
  gymExpenses = [],
  anchorMonthKey = '',
  fallbackToday = toISODate(),
} = {}) {
  const resolvedAnchor =
    anchorMonthKey && /^\d{4}-\d{2}$/.test(anchorMonthKey)
      ? anchorMonthKey
      : fallbackToday.slice(0, 7);
  const [yrStr, moStr] = resolvedAnchor.split('-');
  const endYear = Number(yrStr) || new Date().getFullYear();
  const endMonthIdx = (Number(moStr) || new Date().getMonth() + 1) - 1;

  const series = [];
  for (let offset = 5; offset >= 0; offset -= 1) {
    const d = new Date(endYear, endMonthIdx - offset, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = `${SHORT_MONTHS_ES[d.getMonth()]} ${String(d.getFullYear()).slice(-2)}`;
    const pnl = computePnlStatement({
      transactions,
      shiftHistory,
      gymExpenses,
      periodKey: key,
      fallbackToday,
    });
    series.push({
      monthKey: key,
      label,
      isSelected: key === resolvedAnchor,
      income: pnl.income.totalIncome,
      expenses: pnl.expenses.totalExpenses,
      netProfit: pnl.netProfit,
    });
  }
  return series;
}

export function getPreviousMonthKey(monthKey = '') {
  const base = /^\d{4}-\d{2}$/.test(monthKey) ? monthKey : toISODate().slice(0, 7);
  const [yr, mo] = base.split('-').map(Number);
  const d = new Date(yr, mo - 2, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function buildClonedRecurringExpenses({
  gymExpenses = [],
  targetMonthKey = '',
  gymId = 'default',
} = {}) {
  const safeTarget = /^\d{4}-\d{2}$/.test(targetMonthKey)
    ? targetMonthKey
    : toISODate().slice(0, 7);
  const prevMonthKey = getPreviousMonthKey(safeTarget);
  const [tYr, tMo] = safeTarget.split('-').map(Number);
  const daysInTargetMonth = new Date(tYr, tMo, 0).getDate();

  const list = Array.isArray(gymExpenses) ? gymExpenses : [];
  const existingKeys = new Set(
    list
      .filter((e) => String(e?.expense_date || '').startsWith(safeTarget))
      .map(
        (e) =>
          `${normalizePnlExpenseCategory(e.category)}::${String(e.concept || '')
            .trim()
            .toLowerCase()}`
      )
  );

  const candidates = list.filter(
    (e) =>
      e &&
      Boolean(e.is_recurring) &&
      String(e.expense_date || '').startsWith(prevMonthKey)
  );

  const nowIso = new Date().toISOString();
  const cloned = [];
  for (const src of candidates) {
    const cat = normalizePnlExpenseCategory(src.category);
    const concept = String(src.concept || '').trim();
    const dedupeKey = `${cat}::${concept.toLowerCase()}`;
    if (!concept || existingKeys.has(dedupeKey)) continue;
    existingKeys.add(dedupeKey);

    const origDay = Math.max(
      1,
      Math.min(daysInTargetMonth, Number(String(src.expense_date || '').slice(8, 10)) || 1)
    );
    const clonedDate = `${safeTarget}-${String(origDay).padStart(2, '0')}`;

    cloned.push({
      id: ensureValidUuid(),
      gym_id: gymId,
      category: cat,
      concept,
      amount: Math.max(0, Number(src.amount) || 0),
      expense_date: clonedDate,
      payment_method: normalizeExpensePaymentMethod(src.payment_method || src.metodo),
      is_recurring: true,
      notes: String(src.notes || '').trim(),
      created_at: nowIso,
      updated_at: nowIso,
    });
  }

  return {
    prevMonthKey,
    targetMonthKey: safeTarget,
    cloned,
    totalRecurringInPrevMonth: candidates.length,
  };
}

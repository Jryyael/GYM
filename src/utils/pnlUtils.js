import { toISODate } from './memberEnrich';

export const PNL_EXPENSE_CATEGORIES = [
  'Servicios: Luz/Agua/Internet',
  'Renta',
  'Nómina',
  'Inventario/Insumos',
  'Mantenimiento',
  'Otros',
];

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
  const exact = PNL_EXPENSE_CATEGORIES.find((c) => c.toLowerCase() === clean.toLowerCase());
  if (exact) return exact;
  const lower = clean.toLowerCase();
  if (/luz|agua|internet|servicio|cfe|telmex/.test(lower)) return 'Servicios: Luz/Agua/Internet';
  if (/renta|alquiler|local/.test(lower)) return 'Renta';
  if (/nomina|nómina|sueldo|salario|coach|personal/.test(lower)) return 'Nómina';
  if (/inventario|insumo|producto|suplemento|proteina|proteína|agua embotellada/.test(lower)) {
    return 'Inventario/Insumos';
  }
  if (/mantenimiento|reparacion|reparación|limpieza|equipo/.test(lower)) return 'Mantenimiento';
  return 'Otros';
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

  // Turno abierto (transacciones activas)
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

  // Cortes cerrados históricos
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

  const totalIncome = membresias + visitas + inventario;
  return {
    membresias,
    visitas,
    inventario,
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
  for (const exp of filtered) {
    const amt = Math.max(0, Number(exp.amount ?? exp.montoMXN) || 0);
    const cat = normalizePnlExpenseCategory(exp.category || exp.categoria);
    byCategory[cat] = (byCategory[cat] || 0) + amt;
    totalExpenses += amt;
  }

  return {
    items: filtered,
    byCategory,
    totalExpenses,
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

  const netProfit = income.totalIncome - expenses.totalExpenses;
  const netMarginPct =
    income.totalIncome > 0
      ? (netProfit / income.totalIncome) * 100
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
      id: `GEXP-${Date.now()}-${Math.random().toString(16).slice(2, 7)}`,
      gym_id: gymId,
      category: cat,
      concept,
      amount: Math.max(0, Number(src.amount) || 0),
      expense_date: clonedDate,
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

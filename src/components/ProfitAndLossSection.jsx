import React, { useMemo, useState } from 'react';
import {
  Copy,
  Edit3,
  FileDown,
  Plus,
  Printer,
  Repeat,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { exportPnlToCSV } from '../utils/exportData';
import {
  PNL_EXPENSE_CATEGORIES,
  PNL_EXPENSE_CATEGORY_ITEMS,
  PNL_PAYMENT_METHODS,
  buildClonedRecurringExpenses,
  computePnlMonthlyComparativeSeries,
  computePnlStatement,
  getExpensePaymentMethodLabel,
  getPnlExpenseCategoryLabel,
  normalizeExpensePaymentMethod,
  normalizePnlExpenseCategory,
} from '../utils/pnlUtils';
import { toISODate } from '../utils/memberEnrich';
import { formatMXN } from '../utils/storage';

function escapeHtml(val = '') {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatAxisCompact(val) {
  const num = Math.abs(Number(val) || 0);
  const sign = Number(val) < 0 ? '-' : '';
  if (num >= 1000000) return `${sign}$${(num / 1000000).toFixed(1)}M`;
  if (num >= 1000) return `${sign}$${(num / 1000).toFixed(1)}k`;
  return `${sign}$${Math.round(num)}`;
}

export default function ProfitAndLossSection({
  gymId = 'default',
  transactions = [],
  shiftHistory = [],
  gymExpenses = [],
  selectedPeriodKey = 'todos',
  onChangePeriodKey,
  availableMonths = [],
  formatPeriodLabel,
  onSaveGymExpense,
  onCloneRecurringExpenses,
  onDeleteGymExpense,
}) {
  const todayISO = toISODate();
  const currentMonthKey = todayISO.slice(0, 7);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState(null);
  const [category, setCategory] = useState(PNL_EXPENSE_CATEGORIES[0]);
  const [concept, setConcept] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('efectivo_caja');
  const [expenseDate, setExpenseDate] = useState(todayISO);
  const [isRecurring, setIsRecurring] = useState(false);
  const [notes, setNotes] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isCloning, setIsCloning] = useState(false);
  const [hoveredMonthIdx, setHoveredMonthIdx] = useState(null);
  const [feedback, setFeedback] = useState(null);

  const effectiveAnchorMonth =
    selectedPeriodKey && /^\d{4}-\d{2}$/.test(selectedPeriodKey)
      ? selectedPeriodKey
      : currentMonthKey;

  const pnl = useMemo(
    () =>
      computePnlStatement({
        transactions,
        shiftHistory,
        gymExpenses,
        periodKey: selectedPeriodKey,
        fallbackToday: todayISO,
      }),
    [transactions, shiftHistory, gymExpenses, selectedPeriodKey, todayISO]
  );

  const comparativeSeries = useMemo(
    () =>
      computePnlMonthlyComparativeSeries({
        transactions,
        shiftHistory,
        gymExpenses,
        anchorMonthKey: effectiveAnchorMonth,
        fallbackToday: todayISO,
      }),
    [transactions, shiftHistory, gymExpenses, effectiveAnchorMonth, todayISO]
  );

  const periodLabel = formatPeriodLabel
    ? formatPeriodLabel(selectedPeriodKey)
    : selectedPeriodKey === 'todos'
    ? 'Histórico Completo'
    : selectedPeriodKey;

  const showNotice = (ok, text) => {
    setFeedback({ ok, text });
    setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 5000);
  };

  const openCreateModal = () => {
    setEditingExpense(null);
    setCategory(PNL_EXPENSE_CATEGORIES[0]);
    setConcept('');
    setAmount('');
    setPaymentMethod('efectivo_caja');
    const defaultDate =
      selectedPeriodKey && /^\d{4}-\d{2}$/.test(selectedPeriodKey) && !todayISO.startsWith(selectedPeriodKey)
        ? `${selectedPeriodKey}-01`
        : todayISO;
    setExpenseDate(defaultDate);
    setIsRecurring(false);
    setNotes('');
    setIsModalOpen(true);
  };

  const openEditModal = (exp) => {
    setEditingExpense(exp);
    setCategory(normalizePnlExpenseCategory(exp.category || exp.categoria));
    setConcept(String(exp.concept || exp.concepto || ''));
    setAmount(String(exp.amount ?? exp.montoMXN ?? ''));
    setPaymentMethod(normalizeExpensePaymentMethod(exp.payment_method || exp.metodo));
    setExpenseDate(String(exp.expense_date || exp.fecha || todayISO).slice(0, 10));
    setIsRecurring(Boolean(exp.is_recurring));
    setNotes(String(exp.notes || ''));
    setIsModalOpen(true);
  };

  const handleSubmitExpense = async (e) => {
    e.preventDefault();
    if (isSaving) return;
    const cleanConcept = concept.trim();
    const numericAmount = Number(amount);
    if (!cleanConcept) {
      showNotice(false, 'Escribe el concepto del gasto operativo.');
      return;
    }
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      showNotice(false, 'Ingresa un monto válido mayor a $0 MXN.');
      return;
    }

    setIsSaving(true);
    try {
      const res = await onSaveGymExpense?.({
        id: editingExpense?.id,
        gym_id: gymId,
        category,
        concept: cleanConcept,
        amount: numericAmount,
        payment_method: paymentMethod,
        expense_date: expenseDate || todayISO,
        is_recurring: Boolean(isRecurring),
        notes: notes.trim(),
        created_at: editingExpense?.created_at,
      });
      if (res?.ok === false) {
        showNotice(false, res.message || 'No se pudo guardar el gasto.');
      } else {
        setIsModalOpen(false);
        showNotice(
          true,
          editingExpense
            ? `✅ Gasto "${cleanConcept}" actualizado.`
            : `✅ Gasto "${cleanConcept}" registrado (-${formatMXN(numericAmount)} MXN).`
        );
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleCloneRecurring = async () => {
    if (isCloning) return;
    const targetMonth = effectiveAnchorMonth;
    const plan = buildClonedRecurringExpenses({
      gymExpenses,
      targetMonthKey: targetMonth,
      gymId,
    });
    if (plan.totalRecurringInPrevMonth === 0) {
      showNotice(
        false,
        `No hay gastos fijos recurrentes registrados en ${plan.prevMonthKey} para clonar.`
      );
      return;
    }
    if (plan.cloned.length === 0) {
      showNotice(
        true,
        `Todos los gastos fijos de ${plan.prevMonthKey} ya están copiados en ${plan.targetMonthKey}.`
      );
      return;
    }

    setIsCloning(true);
    try {
      const res = await onCloneRecurringExpenses?.(plan.cloned);
      if (res?.ok === false) {
        showNotice(false, res.message || 'No se pudieron clonar los gastos fijos.');
      } else {
        showNotice(
          true,
          `✅ Se clonaron ${plan.cloned.length} gasto(s) fijo(s) de ${plan.prevMonthKey} hacia ${plan.targetMonthKey}.`
        );
      }
    } finally {
      setIsCloning(false);
    }
  };

  const handlePrintPnl = () => {
    if (typeof window === 'undefined') return;
    const win = window.open('', '_blank', 'width=820,height=900');
    if (!win) {
      window.print();
      return;
    }

    const expenseRowsHtml = PNL_EXPENSE_CATEGORY_ITEMS.map(
      (cat) => `
      <tr>
        <td style="padding:8px 10px;border-bottom:1px solid #e5e7eb;">${escapeHtml(cat.label)}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e5e7eb;text-align:right;font-family:monospace;color:#b91c1c;">-${escapeHtml(
          formatMXN(pnl.expenses.byCategory[cat.id] || 0)
        )} MXN</td>
      </tr>`
    ).join('');

    const html = `<!doctype html>
<html lang="es">
<head><meta charset="utf-8" /><title>Estado de Resultados BLACK HORSE - ${escapeHtml(periodLabel)}</title></head>
<body style="font-family:Arial,sans-serif;padding:28px;color:#0f172a;max-width:760px;margin:0 auto;">
  <div style="border-bottom:3px solid #E10600;padding-bottom:12px;margin-bottom:20px;display:flex;justify-content:space-between;align-items:center;">
    <div>
      <div style="font-size:11px;font-weight:800;letter-spacing:2px;color:#E10600;">BLACK HORSE · WE MAKE PRO ATHLETES</div>
      <h1 style="margin:4px 0 0;font-size:22px;">Estado de Resultados (P&amp;L)</h1>
      <div style="font-size:13px;color:#475569;margin-top:2px;">Periodo: <strong>${escapeHtml(periodLabel)}</strong></div>
    </div>
    <div style="text-align:right;font-size:11px;color:#64748b;">Generado: ${escapeHtml(todayISO)}</div>
  </div>

  <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:20px;">
    <thead>
      <tr style="background:#09090B;color:#FFFFFF;">
        <th style="text-align:left;padding:10px;">Rubro Contable</th>
        <th style="text-align:right;padding:10px;">Importe ($ MXN)</th>
      </tr>
    </thead>
    <tbody>
      <tr style="background:#ecfdf5;font-weight:700;"><td colspan="2" style="padding:8px 10px;">(+) INGRESOS OPERATIVOS</td></tr>
      <tr><td style="padding:8px 10px;border-bottom:1px solid #e5e7eb;">Membresías y Planes</td><td style="padding:8px 10px;border-bottom:1px solid #e5e7eb;text-align:right;font-family:monospace;">${escapeHtml(formatMXN(pnl.income.membresias))} MXN</td></tr>
      <tr><td style="padding:8px 10px;border-bottom:1px solid #e5e7eb;">Visitas / Pases del Día</td><td style="padding:8px 10px;border-bottom:1px solid #e5e7eb;text-align:right;font-family:monospace;">${escapeHtml(formatMXN(pnl.income.visitas))} MXN</td></tr>
      <tr><td style="padding:8px 10px;border-bottom:1px solid #e5e7eb;">Inventario / Tienda</td><td style="padding:8px 10px;border-bottom:1px solid #e5e7eb;text-align:right;font-family:monospace;">${escapeHtml(formatMXN(pnl.income.inventario))} MXN</td></tr>
      <tr style="background:#f8fafc;font-weight:800;"><td style="padding:9px 10px;border-bottom:2px solid #cbd5e1;">TOTAL INGRESOS</td><td style="padding:9px 10px;border-bottom:2px solid #cbd5e1;text-align:right;font-family:monospace;color:#047857;">+${escapeHtml(formatMXN(pnl.income.totalIncome))} MXN</td></tr>

      <tr style="background:#fef2f2;font-weight:700;"><td colspan="2" style="padding:8px 10px;">(-) GASTOS OPERATIVOS</td></tr>
      ${expenseRowsHtml}
      <tr style="background:#f8fafc;font-weight:800;"><td style="padding:9px 10px;border-bottom:2px solid #cbd5e1;">TOTAL GASTOS OPERATIVOS</td><td style="padding:9px 10px;border-bottom:2px solid #cbd5e1;text-align:right;font-family:monospace;color:#b91c1c;">-${escapeHtml(formatMXN(pnl.expenses.totalExpenses))} MXN</td></tr>

      <tr style="background:#09090B;color:#FFFFFF;font-weight:900;font-size:15px;">
        <td style="padding:12px 10px;">(=) ${pnl.netProfit >= 0 ? 'UTILIDAD NETA DEL PERIODO' : 'PÉRDIDA NETA DEL PERIODO'} (Margen ${pnl.netMarginPct.toFixed(1)}%)</td>
        <td style="padding:12px 10px;text-align:right;font-family:monospace;color:${pnl.netProfit >= 0 ? '#FBBF24' : '#FDA4AF'};">${pnl.netProfit < 0 ? '-' : ''}${escapeHtml(formatMXN(Math.abs(pnl.netProfit)))} MXN</td>
      </tr>
    </tbody>
  </table>
  <script>window.onload = function() { window.print(); };</script>
</body>
</html>`;

    win.document.open();
    win.document.write(html);
    win.document.close();
  };

  // Escala gráfica comparativa mensual
  const maxChartAbs = useMemo(() => {
    let top = 1000;
    comparativeSeries.forEach((m) => {
      top = Math.max(top, m.income, m.expenses, Math.abs(m.netProfit));
    });
    return top;
  }, [comparativeSeries]);

  const isProfit = pnl.netProfit >= 0;

  return (
    <section className="rounded-2xl border border-[#27272A] bg-[#111114] p-5 space-y-5">
      {/* Encabezado del Módulo P&L + Controles Exclusivos Admin */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-[#27272A] pb-4">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[#E10600]/15 border border-[#E10600]/35 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-widest text-[#E10600]">
            <Wallet className="h-3 w-3 text-[#E10600]" /> CONTABILIDAD ADMIN · P&amp;L
          </div>
          <h2 className="text-lg sm:text-xl font-black text-white mt-1">
            Estado de Resultados
          </h2>
          <p className="text-xs text-zinc-400">
            Ingresos reales automáticos vs. gastos operativos y utilidad neta de{' '}
            <strong className="text-white">{periodLabel}</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Seleccionar mes para Estado de Resultados"
            value={selectedPeriodKey}
            onChange={(e) => onChangePeriodKey?.(e.target.value)}
            className="rounded-xl border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs font-bold text-white cursor-pointer focus:border-[#E10600] focus:outline-none"
          >
            <option value="todos">Todos los meses</option>
            {availableMonths.map((m) => (
              <option key={`pnl-mo-${m}`} value={m}>
                {formatPeriodLabel ? formatPeriodLabel(m) : m}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={isCloning}
            onClick={handleCloneRecurring}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs font-bold text-zinc-200 hover:border-zinc-500 cursor-pointer disabled:opacity-50"
          >
            <Copy className="h-3.5 w-3.5 text-amber-400" />
            {isCloning ? 'Clonando...' : 'Clonar gastos fijos del mes anterior'}
          </button>

          <button
            type="button"
            onClick={() => exportPnlToCSV({ periodLabel, periodKey: selectedPeriodKey, pnl })}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs font-bold text-zinc-200 hover:border-zinc-500 cursor-pointer"
          >
            <FileDown className="h-3.5 w-3.5 text-emerald-400" /> Exportar P&amp;L (CSV)
          </button>

          <button
            type="button"
            onClick={handlePrintPnl}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs font-bold text-zinc-200 hover:border-zinc-500 cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5 text-zinc-300" /> Imprimir
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#E10600] px-3.5 py-2 text-xs font-black text-white shadow-sm hover:brightness-110 transition cursor-pointer"
          >
            <Plus className="h-4 w-4" /> Registrar Gasto
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.ok ? 'status' : 'alert'}
          className={`rounded-xl border px-4 py-2.5 text-xs font-bold ${
            feedback.ok
              ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300'
              : 'border-red-500/40 bg-red-950/30 text-red-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* 3 Tarjetas Resumen Superiores */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-emerald-500/35 bg-[#09090B] p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-extrabold uppercase tracking-wider text-emerald-300">
            <span>Ingresos Totales (+)</span>
            <TrendingUp className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="font-mono text-2xl sm:text-3xl font-black text-emerald-400 leading-none">
            {formatMXN(pnl.income.totalIncome)}{' '}
            <span className="text-xs font-bold text-emerald-500">MXN</span>
          </div>
          <div className="text-[11px] font-semibold text-zinc-400">
            Membresías, visitas y ventas mostrador
          </div>
        </div>

        <div className="rounded-2xl border border-[#E10600]/40 bg-[#09090B] p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-extrabold uppercase tracking-wider text-red-300">
            <span>Gastos Operativos (-)</span>
            <TrendingDown className="h-4 w-4 text-[#E10600]" />
          </div>
          <div className="font-mono text-2xl sm:text-3xl font-black text-[#E10600] leading-none">
            -{formatMXN(pnl.expenses.totalExpenses)}{' '}
            <span className="text-xs font-bold text-red-400">MXN</span>
          </div>
          <div className="text-[11px] font-semibold text-zinc-400">
            {pnl.expenses.items.length} gasto(s) registrado(s) en el periodo
          </div>
        </div>

        <div
          className={`rounded-2xl border p-4 space-y-1.5 text-white ${
            isProfit
              ? 'border-amber-400/50 bg-[#09090B]'
              : 'border-rose-500/50 bg-[#180A0D]'
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-xs font-extrabold uppercase tracking-wider">
            <span className={isProfit ? 'text-amber-300' : 'text-rose-300'}>
              {isProfit ? 'Utilidad Neta (=)' : 'Pérdida Neta (=)'}
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-black ${
                isProfit
                  ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-300'
                  : 'bg-rose-500/25 border border-rose-400/50 text-rose-200'
              }`}
            >
              Margen {pnl.netMarginPct.toFixed(1)}%
            </span>
          </div>
          <div
            className={`font-mono text-2xl sm:text-3xl font-black leading-none ${
              isProfit ? 'text-amber-300' : 'text-rose-300'
            }`}
          >
            {pnl.netProfit < 0 ? '-' : ''}
            {formatMXN(Math.abs(pnl.netProfit))}{' '}
            <span className="text-xs font-bold text-zinc-300">MXN</span>
          </div>
          <div className="text-[11px] font-semibold text-zinc-400">
            Resultado real después de costos operativos
          </div>
        </div>
      </div>

      {/* Desglose Contable P&L + Gráfica Comparativa Mensual */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Desglose contable tipo P&L */}
        <div className="xl:col-span-6 rounded-2xl border border-[#27272A] bg-[#09090B] overflow-hidden flex flex-col justify-between">
          <div>
            <div className="border-b border-[#27272A] bg-[#111114] px-4 py-3 text-white flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-wider text-amber-400">
                Desglose Contable (P&amp;L)
              </span>
              <span className="text-[11px] font-mono text-zinc-400">{periodLabel}</span>
            </div>

            <div className="p-4 space-y-4 text-xs">
              {/* (+) Ingresos */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-black uppercase tracking-wider text-emerald-400">
                  (+) Ingresos por Rubro
                </div>
                <div className="rounded-xl border border-[#27272A] bg-[#111114] divide-y divide-[#27272A]">
                  {[
                    { label: 'Membresías y Planes', val: pnl.income.membresias },
                    { label: 'Visitas / Pases del Día', val: pnl.income.visitas },
                    { label: 'Inventario / Tienda', val: pnl.income.inventario },
                  ].map((row) => (
                    <div key={row.label} className="px-3.5 py-2 flex items-center justify-between">
                      <span className="font-semibold text-zinc-300">{row.label}</span>
                      <span className="font-mono font-bold text-white">
                        {formatMXN(row.val)} MXN
                      </span>
                    </div>
                  ))}
                  <div className="px-3.5 py-2 bg-emerald-500/10 flex items-center justify-between font-black text-emerald-300">
                    <span>Total Ingresos (+)</span>
                    <span className="font-mono">+{formatMXN(pnl.income.totalIncome)} MXN</span>
                  </div>
                </div>
              </div>

              {/* (-) Gastos */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-black uppercase tracking-wider text-[#E10600]">
                  (-) Gastos Operativos por Categoría
                </div>
                <div className="rounded-xl border border-[#27272A] bg-[#111114] divide-y divide-[#27272A]">
                  {PNL_EXPENSE_CATEGORY_ITEMS.map((cat) => (
                    <div key={cat.id} className="px-3.5 py-2 flex items-center justify-between">
                      <span className="font-semibold text-zinc-300">{cat.label}</span>
                      <span className="font-mono font-bold text-red-400">
                        -{formatMXN(pnl.expenses.byCategory[cat.id] || 0)} MXN
                      </span>
                    </div>
                  ))}
                  <div className="px-3.5 py-2 bg-[#E10600]/10 flex items-center justify-between font-black text-red-300">
                    <span>Total Gastos Operativos (-)</span>
                    <span className="font-mono">
                      -{formatMXN(pnl.expenses.totalExpenses)} MXN
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* (=) Resultado Final */}
          <div className="border-t border-[#27272A] bg-[#111114] px-4 py-3.5 text-white flex items-center justify-between gap-3">
            <div>
              <div className="text-[10px] font-black uppercase tracking-wider text-zinc-400">
                (=) Resultado Final del Periodo
              </div>
              <div className="text-xs font-bold text-zinc-200">
                Margen neto: {pnl.netMarginPct.toFixed(1)}%
              </div>
            </div>
            <div
              className={`font-mono text-lg sm:text-xl font-black ${
                isProfit ? 'text-amber-400' : 'text-rose-400'
              }`}
            >
              {pnl.netProfit < 0 ? '-' : '+'}
              {formatMXN(Math.abs(pnl.netProfit))} MXN
            </div>
          </div>
        </div>

        {/* Gráfica Comparativa Mensual (Ingresos vs Gastos vs Utilidad) estilo Black Horse */}
        <div className="xl:col-span-6 rounded-2xl border border-[#27272A] bg-[#09090B] p-5 text-white flex flex-col justify-between space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="text-[10px] font-black uppercase tracking-widest text-amber-400">
                COMPARATIVO 6 MESES · BLACK HORSE
              </div>
              <h3 className="text-sm sm:text-base font-black text-white">
                Ingresos vs. Gastos vs. Utilidad
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[10px] font-bold">
              <span className="inline-flex items-center gap-1 text-emerald-300">
                <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" /> Ingresos
              </span>
              <span className="inline-flex items-center gap-1 text-red-300">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#E10600]" /> Gastos
              </span>
              <span className="inline-flex items-center gap-1 text-amber-300">
                <span className="h-2.5 w-2.5 rounded-xs bg-amber-400" /> Utilidad
              </span>
            </div>
          </div>

          <div className="relative pt-2">
            <div className="grid grid-cols-6 gap-2 items-end h-56 border-b border-zinc-800 pb-2 px-1">
              {comparativeSeries.map((pt, idx) => {
                const incPct = Math.max(4, Math.round((pt.income / maxChartAbs) * 100));
                const expPct = Math.max(4, Math.round((pt.expenses / maxChartAbs) * 100));
                const netAbsPct = Math.max(
                  4,
                  Math.round((Math.abs(pt.netProfit) / maxChartAbs) * 100)
                );
                const isHovered = hoveredMonthIdx === idx;
                return (
                  <div
                    key={pt.monthKey}
                    onMouseEnter={() => setHoveredMonthIdx(idx)}
                    onMouseLeave={() => setHoveredMonthIdx(null)}
                    className={`relative h-full flex flex-col justify-end items-center rounded-xl p-1 transition ${
                      pt.isSelected ? 'bg-white/5 ring-1 ring-amber-400/50' : ''
                    }`}
                  >
                    {isHovered && (
                      <div className="absolute -top-2 left-1/2 -translate-x-1/2 -translate-y-full z-20 w-40 rounded-xl border border-amber-400/50 bg-[#111114] p-2 text-[10px] shadow-xl pointer-events-none space-y-0.5">
                        <div className="font-black text-amber-300 uppercase">{pt.label}</div>
                        <div className="flex justify-between text-emerald-300">
                          <span>Ingresos:</span>
                          <span className="font-mono font-bold">{formatMXN(pt.income)}</span>
                        </div>
                        <div className="flex justify-between text-red-300">
                          <span>Gastos:</span>
                          <span className="font-mono font-bold">-{formatMXN(pt.expenses)}</span>
                        </div>
                        <div className="flex justify-between text-amber-200 border-t border-zinc-800 pt-0.5">
                          <span>Utilidad:</span>
                          <span className="font-mono font-black">
                            {pt.netProfit < 0 ? '-' : ''}
                            {formatMXN(Math.abs(pt.netProfit))}
                          </span>
                        </div>
                      </div>
                    )}

                    <div className="w-full flex-1 flex items-end justify-center gap-1 px-0.5">
                      <div
                        title={`Ingresos: ${formatMXN(pt.income)}`}
                        style={{ height: `${pt.income > 0 ? incPct : 2}%` }}
                        className="w-2.5 sm:w-3 rounded-t-sm bg-emerald-500 transition-all"
                      />
                      <div
                        title={`Gastos: ${formatMXN(pt.expenses)}`}
                        style={{ height: `${pt.expenses > 0 ? expPct : 2}%` }}
                        className="w-2.5 sm:w-3 rounded-t-sm bg-[#E10600] transition-all"
                      />
                      <div
                        title={`Utilidad: ${formatMXN(pt.netProfit)}`}
                        style={{ height: `${pt.netProfit !== 0 ? netAbsPct : 2}%` }}
                        className={`w-2.5 sm:w-3 rounded-t-sm transition-all ${
                          pt.netProfit >= 0 ? 'bg-amber-400' : 'bg-rose-400/70'
                        }`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="grid grid-cols-6 gap-2 pt-2 text-center">
              {comparativeSeries.map((pt) => (
                <div key={`lbl-${pt.monthKey}`} className="min-w-0">
                  <div
                    className={`text-[10px] font-black truncate ${
                      pt.isSelected ? 'text-amber-300' : 'text-zinc-400'
                    }`}
                  >
                    {pt.label}
                  </div>
                  <div className="font-mono text-[9px] text-zinc-400 truncate">
                    {formatAxisCompact(pt.netProfit)}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-[#27272A] bg-[#111114] px-3.5 py-2.5 flex items-center justify-between text-[11px] text-zinc-300">
            <span>Pasa el cursor sobre cualquier mes para ver montos exactos</span>
            <span className="font-mono font-bold text-amber-400">Escala MXN</span>
          </div>
        </div>
      </div>

      {/* Lista Compacta de Gastos Operativos del Periodo */}
      <div className="rounded-2xl border border-[#27272A] bg-[#09090B] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-black text-white">
              Gastos Operativos Registrados ({pnl.expenses.items.length})
            </h3>
            <p className="text-[11px] text-zinc-400">
              Gastos operativos registrados para {periodLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1 rounded-lg border border-[#27272A] bg-[#111114] px-2.5 py-1.5 text-[11px] font-bold text-white hover:border-zinc-500 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5 text-[#E10600]" /> Nuevo gasto
          </button>
        </div>

        {pnl.expenses.items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#27272A] bg-[#111114] p-6 text-center text-xs text-zinc-400">
            No hay gastos operativos registrados para este periodo. Usa{' '}
            <strong className="text-white">+ Registrar Gasto</strong> o{' '}
            <strong className="text-white">Clonar gastos fijos del mes anterior</strong>.
          </div>
        ) : (
          <div className="divide-y divide-[#27272A] rounded-xl border border-[#27272A] bg-[#111114] overflow-hidden">
            {pnl.expenses.items.map((exp) => (
              <div
                key={exp.id}
                className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs hover:bg-[#18181D]"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-[#09090B] border border-[#27272A] px-2 py-0.5 text-[10px] font-bold text-zinc-200">
                      {getPnlExpenseCategoryLabel(exp.category)}
                    </span>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[10px] font-bold border ${
                        normalizeExpensePaymentMethod(exp.payment_method || exp.metodo) ===
                        'efectivo_caja'
                          ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                          : 'bg-sky-500/15 border-sky-500/35 text-sky-300'
                      }`}
                    >
                      {getExpensePaymentMethodLabel(exp.payment_method || exp.metodo)}
                    </span>
                    <span className="font-bold text-white truncate">{exp.concept}</span>
                    {exp.is_recurring && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                        <Repeat className="h-2.5 w-2.5" /> Fijo mensual
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-zinc-400 font-mono">
                    {exp.expense_date}
                    {exp.notes ? ` · ${exp.notes}` : ''}
                  </div>
                </div>

                <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                  <span className="font-mono text-sm font-black text-[#E10600]">
                    -{formatMXN(exp.amount)} MXN
                  </span>
                  <button
                    type="button"
                    onClick={() => openEditModal(exp)}
                    title="Editar gasto"
                    className="rounded-lg border border-[#27272A] bg-[#09090B] p-1.5 text-zinc-300 hover:border-zinc-500 hover:text-white cursor-pointer"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await onDeleteGymExpense?.(exp.id);
                      if (res?.ok !== false) {
                        showNotice(true, `Gasto "${exp.concept}" eliminado.`);
                      }
                    }}
                    title="Eliminar gasto"
                    className="rounded-lg border border-[#27272A] bg-[#09090B] p-1.5 text-zinc-400 hover:border-[#E10600] hover:text-[#E10600] cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal Rápido + Registrar / Editar Gasto Operativo */}
      {isModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={editingExpense ? 'Editar Gasto Operativo' : 'Registrar Gasto Operativo'}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4"
          onClick={() => {
            if (!isSaving) setIsModalOpen(false);
          }}
        >
          <form
            onSubmit={handleSubmitExpense}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-[#27272A] bg-[#111114] p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#27272A] pb-3">
              <div>
                <h3 className="text-base font-black text-white">
                  {editingExpense ? 'Editar Gasto Operativo' : 'Registrar Gasto Operativo'}
                </h3>
                <p className="text-[11px] text-zinc-400">
                  Se descuenta automáticamente en el Estado de Resultados
                </p>
              </div>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setIsModalOpen(false)}
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-[#1E1E24] hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-zinc-300">Categoría</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-xl border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs font-bold text-white focus:border-[#E10600] focus:outline-none"
                  >
                    {PNL_EXPENSE_CATEGORY_ITEMS.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-zinc-300">Método / Origen</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="w-full rounded-xl border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs font-bold text-white focus:border-[#E10600] focus:outline-none"
                  >
                    {PNL_PAYMENT_METHODS.map((pm) => (
                      <option key={pm.id} value={pm.id}>
                        {pm.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-zinc-300">Concepto</label>
                <input
                  type="text"
                  required
                  value={concept}
                  onChange={(e) => setConcept(e.target.value)}
                  placeholder="Ej. Pago de luz CFE"
                  className="w-full rounded-xl border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs font-semibold text-white placeholder-zinc-500 focus:border-[#E10600] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-zinc-300">Monto ($ MXN)</label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full rounded-xl border border-[#27272A] bg-[#09090B] px-3 py-2 text-sm font-mono font-bold text-white focus:border-[#E10600] focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-zinc-300">Fecha del gasto</label>
                  <input
                    type="date"
                    required
                    value={expenseDate}
                    onChange={(e) => setExpenseDate(e.target.value)}
                    className="w-full rounded-xl border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs font-mono text-white focus:border-[#E10600] focus:outline-none"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 rounded-xl border border-[#27272A] bg-[#09090B] px-3 py-2.5 text-xs font-bold text-zinc-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isRecurring}
                  onChange={(e) => setIsRecurring(e.target.checked)}
                  className="h-4 w-4 accent-[#E10600]"
                />
                <span>Gasto fijo recurrente (luz, renta, internet, nómina...)</span>
              </label>

              <div className="space-y-1">
                <label className="text-xs font-bold text-zinc-300">Notas (opcional)</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Folio de factura, transferencia, etc."
                  className="w-full rounded-xl border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs text-white placeholder-zinc-500 focus:border-[#E10600] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#27272A]">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setIsModalOpen(false)}
                className="rounded-xl border border-[#27272A] bg-[#09090B] px-4 py-2 text-xs font-bold text-zinc-300 hover:border-zinc-500 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="rounded-xl bg-[#E10600] px-4 py-2 text-xs font-black text-white hover:brightness-110 disabled:opacity-50 cursor-pointer"
              >
                {isSaving
                  ? 'Procesando...'
                  : editingExpense
                  ? 'Guardar Cambios'
                  : 'Guardar Gasto'}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}

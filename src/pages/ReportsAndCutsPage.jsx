import React, { useMemo, useState } from 'react';
import { Award, BarChart3, Clock, FileDown, TrendingUp, UserCheck, Users, X } from 'lucide-react';
import MembershipCalendar from '../components/MembershipCalendar';
import ProfitAndLossSection from '../components/ProfitAndLossSection';
import RevenueMembersChart from '../components/RevenueMembersChart';
import { computeCashSummary } from '../services/gymApi';
import { exportCashRegisterToCSV, exportMembersToCSV } from '../utils/exportData';
import { addDaysISO, enrichMember, toISODate } from '../utils/memberEnrich';
import { formatMXN } from '../utils/storage';

function formatLargeCutDate(fechaISO) {
  if (!fechaISO) return 'Sin fecha';
  try {
    return new Date(`${fechaISO}T12:00:00`).toLocaleDateString('es-MX', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return fechaISO;
  }
}

function formatMonthLabel(monthPrefix) {
  if (!monthPrefix || monthPrefix === 'todos') return 'Todos los meses';
  const [yr, mo] = String(monthPrefix).split('-');
  if (!yr || !mo) return monthPrefix;
  try {
    const label = new Date(Number(yr), Number(mo) - 1, 1).toLocaleDateString('es-MX', {
      month: 'long',
      year: 'numeric',
    });
    return label.charAt(0).toUpperCase() + label.slice(1);
  } catch {
    return monthPrefix;
  }
}

function formatDayBadge(fechaISO, today, yesterday, twoDaysAgo) {
  if (!fechaISO) return 'Previo';
  if (fechaISO === today) return 'Hoy';
  if (fechaISO === yesterday) return 'Ayer';
  if (fechaISO === twoDaysAgo) return 'Antier';
  try {
    return new Date(`${fechaISO}T12:00:00`).toLocaleDateString('es-MX', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return fechaISO;
  }
}

function resolveCutMethodMap(cut) {
  const raw = cut?.porMetodo || {};
  const efectivo = Number(raw.Efectivo ?? raw.efectivo);
  const transferencia = Number(raw.Transferencia ?? raw.transferencia);
  const tarjeta = Number(raw.Tarjeta ?? raw.tarjeta);
  if (
    Number.isFinite(efectivo) ||
    Number.isFinite(transferencia) ||
    Number.isFinite(tarjeta)
  ) {
    return {
      Efectivo: Number.isFinite(efectivo) ? efectivo : 0,
      Transferencia: Number.isFinite(transferencia) ? transferencia : 0,
      Tarjeta: Number.isFinite(tarjeta) ? tarjeta : 0,
    };
  }
  const gross = (Number(cut?.membresiasMXN) || 0) + (Number(cut?.mostradorMXN) || 0);
  return { Efectivo: gross, Transferencia: 0, Tarjeta: 0 };
}

export default function ReportsAndCutsPage({
  gymId = 'default',
  transactions = [],
  expenses = [],
  gymExpenses = [],
  shiftHistory = [],
  renewals = [],
  accessLogs = [],
  members = [],
  theme,
  isAdmin = true,
  isCashOpen = true,
  onQuickChargeMember,
  onCancelPosSale,
  onSaveGymExpense,
  onCloneRecurringExpenses,
  onDeleteGymExpense,
}) {
  const [periodFilter, setPeriodFilter] = useState('todos'); // 'todos' | 'este_mes' | 'mes_pasado'
  const [dateFilter, setDateFilter] = useState('');
  const [workerFilter, setWorkerFilter] = useState('Todos');
  const [expandedCorteId, setExpandedCorteId] = useState(null);

  const now = new Date();
  const today = toISODate(now);
  const yesterday = addDaysISO(today, -1);
  const twoDaysAgo = addDaysISO(today, -2);
  const currentMonthPrefix = today.slice(0, 7);
  const prevMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevMonthPrefix = `${prevMonthDate.getFullYear()}-${String(
    prevMonthDate.getMonth() + 1
  ).padStart(2, '0')}`;

  const currentDayOfMonth = now.getDate();
  const totalDaysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const remainingDaysInMonth = Math.max(0, totalDaysInMonth - currentDayOfMonth);

  const [comparisonMonth, setComparisonMonth] = useState(currentMonthPrefix);

  const cashSummary = useMemo(
    () => computeCashSummary(transactions, expenses),
    [transactions, expenses]
  );

  // Analytics 1: Ingresos por categoría (Membresías vs Mostrador)
  const categoryStats = useMemo(() => {
    let membTotal = cashSummary.membershipsMXN;
    let posTotal = cashSummary.counterMXN;
    (shiftHistory || []).forEach((c) => {
      membTotal += Number(c.membresiasMXN) || 0;
      posTotal += Number(c.mostradorMXN) || 0;
    });
    const combined = Math.max(1, membTotal + posTotal);
    return {
      membTotal,
      posTotal,
      membPct: Math.round((membTotal / combined) * 100),
      posPct: Math.round((posTotal / combined) * 100),
    };
  }, [cashSummary, shiftHistory]);

  // Analytics 2: Horas pico de asistencia por huella
  const peakHours = useMemo(() => {
    const buckets = new Map();
    (accessLogs || []).forEach((log) => {
      if (log.permitido === false) return;
      const match = String(log.hora || log.timestamp || '').match(/(\d{2}):/);
      if (!match) return;
      const hour = Number(match[1]);
      if (!Number.isFinite(hour) || hour < 0 || hour > 23) return;
      buckets.set(hour, (buckets.get(hour) || 0) + 1);
    });
    const sorted = [...buckets.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([hr, count]) => ({
        label: `${String(hr).padStart(2, '0')}:00`,
        count,
      }));
    const maxCount = sorted[0]?.count || 1;
    return { items: sorted, maxCount };
  }, [accessLogs]);

  // Analytics 3: Tasa de retención y vencidos
  const retentionStats = useMemo(() => {
    const enriched = (members || []).map((m) => enrichMember(m));
    const total = enriched.length;
    const active = enriched.filter((m) => m.estadoVencimiento !== 'vencido').length;
    const expired = total - active;
    const rate = total > 0 ? Math.round((active / total) * 100) : 100;
    return { total, active, expired, rate, enriched };
  }, [members]);

  // KPI 1: Ingresos del Mes actual
  const monthlyRevenueMXN = useMemo(() => {
    let total = 0;
    (transactions || []).forEach((t) => {
      if (!t.anulada && String(t.fecha || today).startsWith(currentMonthPrefix)) {
        total += Number(t.montoMXN) || 0;
      }
    });
    (expenses || []).forEach((e) => {
      if (String(e.fecha || today).startsWith(currentMonthPrefix)) {
        total -= Number(e.montoMXN) || 0;
      }
    });
    (shiftHistory || []).forEach((cut) => {
      const m = String(cut.fecha || '').match(/\d{4}-\d{2}-\d{2}/);
      if (m && m[0].startsWith(currentMonthPrefix)) {
        total += Number(cut.netoMXN) || 0;
      }
    });
    return Math.max(0, total);
  }, [transactions, expenses, shiftHistory, today, currentMonthPrefix]);

  // KPI 3: Producto más vendido
  const topProductStats = useMemo(() => {
    const qtyByName = new Map();
    const accumulateTx = (t) => {
      if (!t || t.anulada || t.origen !== 'Mostrador') return;
      if (Array.isArray(t.items) && t.items.length > 0) {
        t.items.forEach((it) => {
          const name = String(it.nombre || 'Producto').trim();
          const q = Number(it.cantidad ?? it.qty ?? 1) || 1;
          qtyByName.set(name, (qtyByName.get(name) || 0) + q);
        });
      }
    };
    (transactions || []).forEach(accumulateTx);
    (shiftHistory || []).forEach((cut) => {
      (cut.detalles || []).forEach(accumulateTx);
    });
    let bestName = 'Sin ventas aún';
    let bestQty = 0;
    qtyByName.forEach((qty, name) => {
      if (qty > bestQty) {
        bestQty = qty;
        bestName = name;
      }
    });
    return { name: bestName, qty: bestQty };
  }, [transactions, shiftHistory]);

  // KPI 4: Asistencias del Periodo
  const periodAttendancesCount = useMemo(() => {
    return (accessLogs || []).filter((log) => {
      if (log.permitido === false) return false;
      const dateStr = String(log.fecha || log.timestamp || today).slice(0, 10);
      if (periodFilter === 'este_mes') return dateStr.startsWith(currentMonthPrefix);
      if (periodFilter === 'mes_pasado') return dateStr.startsWith(prevMonthPrefix);
      return true;
    }).length;
  }, [accessLogs, periodFilter, currentMonthPrefix, prevMonthPrefix, today]);

  const availableComparisonMonths = useMemo(() => {
    const months = new Set([currentMonthPrefix, prevMonthPrefix]);
    (transactions || []).forEach((t) => {
      const m = String(t?.fecha || '').slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(m)) months.add(m);
    });
    (shiftHistory || []).forEach((cut) => {
      const iso = cut?.fechaISO || String(cut?.fecha || '').match(/\d{4}-\d{2}-\d{2}/)?.[0] || '';
      const m = iso.slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(m)) months.add(m);
    });
    (gymExpenses || []).forEach((exp) => {
      const m = String(exp?.expense_date || exp?.fecha || '').slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(m)) months.add(m);
    });
    return Array.from(months).sort((a, b) => b.localeCompare(a));
  }, [transactions, shiftHistory, gymExpenses, currentMonthPrefix, prevMonthPrefix]);

  // Comparativa por Turno y por Método de Pago filtrada por mes
  const comparisonStats = useMemo(() => {
    const byShift = { Matutino: 0, Vespertino: 0, Nocturno: 0 };
    const byMethod = { Efectivo: 0, Transferencia: 0, Tarjeta: 0 };
    const matchesMonth = (dateVal) => {
      if (comparisonMonth === 'todos') return true;
      return String(dateVal || today).startsWith(comparisonMonth);
    };

    (transactions || []).forEach((t) => {
      if (t.anulada || !matchesMonth(t.fecha || today)) return;
      const amt = Number(t.montoMXN) || 0;
      const sh = t.turno || 'Matutino';
      if (byShift[sh] !== undefined) byShift[sh] += amt;
      const mt = t.metodo || 'Efectivo';
      if (byMethod[mt] !== undefined) byMethod[mt] += amt;
    });
    (shiftHistory || []).forEach((cut) => {
      const cutDate =
        cut.fechaISO || String(cut.fecha || '').match(/\d{4}-\d{2}-\d{2}/)?.[0] || '';
      if (!matchesMonth(cutDate)) return;
      const sh =
        cut.turno ||
        (String(cut.fecha || '').includes('Vespertino')
          ? 'Vespertino'
          : String(cut.fecha || '').includes('Nocturno')
          ? 'Nocturno'
          : 'Matutino');
      const gross = (Number(cut.membresiasMXN) || 0) + (Number(cut.mostradorMXN) || 0);
      if (byShift[sh] !== undefined) byShift[sh] += gross;
      const mm = resolveCutMethodMap(cut);
      byMethod.Efectivo += mm.Efectivo;
      byMethod.Transferencia += mm.Transferencia;
      byMethod.Tarjeta += mm.Tarjeta;
    });
    const maxShift = Math.max(1, byShift.Matutino, byShift.Vespertino, byShift.Nocturno);
    const totalMethod = Math.max(1, byMethod.Efectivo + byMethod.Transferencia + byMethod.Tarjeta);
    return { byShift, byMethod, maxShift, totalMethod };
  }, [transactions, shiftHistory, comparisonMonth, today]);

  const workerOptions = useMemo(() => {
    const set = new Set(['Todos']);
    (shiftHistory || []).forEach((c) => {
      if (c.trabajadorNombre) set.add(c.trabajadorNombre);
    });
    return Array.from(set);
  }, [shiftHistory]);

  const dailyRows = useMemo(() => {
    const openRow = {
      id: 'OPEN-TODAY',
      isOpen: true,
      fechaISO: today,
      horaLabel: 'En curso',
      turno: 'Turno abierto',
      trabajadorNombre: 'Operador en turno',
      dayBadge: 'Hoy · Abierto',
      membresiasMXN: cashSummary.membershipsMXN,
      mostradorMXN: cashSummary.counterMXN,
      gastosMXN: cashSummary.totalExpenses,
      netoMXN: cashSummary.netTotal,
      porMetodo: cashSummary.byMethod,
      detalles: [
        ...(transactions || []).map((t) => ({
          id: t.id,
          hora: t.hora || '',
          origen: t.origen || 'Membresía',
          concepto: t.concepto,
          metodo: t.metodo || 'Efectivo',
          montoMXN: t.montoMXN,
          tipo: 'ingreso',
          anulada: Boolean(t.anulada),
          canVoid:
            t.origen === 'Mostrador' &&
            !t.anulada &&
            Array.isArray(t.items) &&
            t.items.length > 0,
        })),
        ...(expenses || []).map((e) => ({
          id: e.id,
          hora: e.hora || '',
          origen: 'Gasto',
          concepto: e.concepto,
          metodo: e.metodo || 'Efectivo',
          montoMXN: e.montoMXN,
          tipo: 'gasto',
        })),
      ],
    };

    const closedRows = (shiftHistory || [])
      .map((cut, idx) => {
        const fechaISO =
          cut.fechaISO || String(cut.fecha || '').match(/(\d{4}-\d{2}-\d{2})/)?.[1] || '';
        const horaCierre =
          cut.horaCierre ||
          String(cut.fecha || '').match(/(\d{2}:\d{2})/)?.[1] ||
          'Cierre';
        const safeId = cut.id ? String(cut.id) : `cut-${fechaISO || 'nd'}-${cut.turno || 'G'}-${idx}`;
        return {
          id: safeId,
          isOpen: false,
          fechaISO,
          horaLabel: `Cierre ${horaCierre}`,
          turno: cut.turno || 'General',
          trabajadorNombre: cut.trabajadorNombre || 'Admin / Recepción',
          dayBadge: formatDayBadge(fechaISO, today, yesterday, twoDaysAgo),
          membresiasMXN: Number(cut.membresiasMXN) || 0,
          mostradorMXN: Number(cut.mostradorMXN) || 0,
          gastosMXN: Number(cut.gastosMXN) || 0,
          netoMXN: Number(cut.netoMXN ?? cut.totalNetoMXN) || 0,
          porMetodo: resolveCutMethodMap(cut),
          notaAjuste: cut.notaAjuste || '',
          detalles: Array.isArray(cut.detalles) ? cut.detalles : [],
          movimientosCount: cut.movimientos ?? cut.cantidadMovimientos ?? 0,
        };
      })
      .sort((a, b) => (b.fechaISO || '').localeCompare(a.fechaISO || ''));

    return [openRow, ...closedRows]
      .sort(
        (a, b) =>
          (b.fechaISO || '').localeCompare(a.fechaISO || '') ||
          (a.isOpen === b.isOpen ? (b.horaLabel || '').localeCompare(a.horaLabel || '') : a.isOpen ? -1 : 1)
      )
      .filter((row) => {
        if (periodFilter === 'este_mes' && !(row.fechaISO || '').startsWith(currentMonthPrefix)) {
          return false;
        }
        if (periodFilter === 'mes_pasado' && !(row.fechaISO || '').startsWith(prevMonthPrefix)) {
          return false;
        }
        if (dateFilter && row.fechaISO !== dateFilter) return false;
        if (workerFilter !== 'Todos' && !row.isOpen && row.trabajadorNombre !== workerFilter) {
          return false;
        }
        return true;
      });
  }, [
    today,
    yesterday,
    twoDaysAgo,
    currentMonthPrefix,
    prevMonthPrefix,
    cashSummary,
    transactions,
    expenses,
    shiftHistory,
    periodFilter,
    dateFilter,
    workerFilter,
  ]);

  return (
    <div className="w-full max-w-full overflow-x-hidden space-y-5">
      {/* Header */}
      <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-2xs">
        <div>
          <h1 className="text-lg sm:text-xl font-black text-[#0F172A]">
            Gráficas Analíticas y Cortes de Caja
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Ingresos por mensualidades vs. tienda, horas pico de huella, retención e historial ordenado de cortes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
          <button
            type="button"
            onClick={() => exportMembersToCSV(retentionStats.enriched)}
            className="whitespace-nowrap inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-[#0F172A] hover:bg-slate-50 hover:border-slate-400 transition cursor-pointer"
          >
            <Users className="h-3.5 w-3.5" /> Exportar Socios + Biometría (CSV)
          </button>
          <button
            type="button"
            onClick={() =>
              exportCashRegisterToCSV({
                transactions,
                expenses,
                shiftHistory,
                cashSummary,
                members: retentionStats.enriched,
              })
            }
            style={{ backgroundColor: 'var(--brand-primary, #E10600)', color: '#FFFFFF' }}
            className="whitespace-nowrap inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold hover:brightness-110 transition cursor-pointer shadow-sm"
          >
            <FileDown className="h-3.5 w-3.5" /> Exportar a Excel (CSV)
          </button>
        </div>
      </div>

      {/* 4 Protagonist Top KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-2.5 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500">
            <span>Ingresos del mes</span>
            <TrendingUp className="h-4 w-4 text-emerald-600 shrink-0" />
          </div>
          <div className="font-mono text-2xl sm:text-3xl font-black text-[#0F172A] tracking-tight leading-none">
            {formatMXN(monthlyRevenueMXN)} <span className="text-xs font-bold text-slate-500">MXN</span>
          </div>
          <div className="inline-flex items-center rounded-md bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
            Día {currentDayOfMonth} de {totalDaysInMonth} · Faltan {remainingDaysInMonth} días
          </div>
        </div>

        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-2.5 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500">
            <span>Socios activos</span>
            <Users className="h-4 w-4 text-sky-600 shrink-0" />
          </div>
          <div className="flex items-baseline gap-2 leading-none">
            <span className="font-mono text-2xl sm:text-3xl font-black text-emerald-700">
              {retentionStats.active}
            </span>
            <span className="text-xs font-bold text-slate-500">
              de {retentionStats.total} ({retentionStats.rate}%)
            </span>
          </div>
          <div className="text-xs font-semibold text-slate-500">
            {retentionStats.expired} con membresía vencida
          </div>
        </div>

        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-2.5 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500">
            <span>Producto más vendido</span>
            <Award className="h-4 w-4 text-amber-500 shrink-0" />
          </div>
          <div
            className="text-xl sm:text-2xl font-black text-[#0F172A] truncate leading-tight"
            title={topProductStats.name}
          >
            {topProductStats.name}
          </div>
          <div className="text-xs font-semibold text-slate-500">
            {topProductStats.qty > 0 ? `${topProductStats.qty} unidades vendidas` : 'Sin ventas aún'}
          </div>
        </div>

        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-2.5 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500">
            <span>Asistencia registrada</span>
            <UserCheck className="h-4 w-4 text-violet-600 shrink-0" />
          </div>
          <div className="font-mono text-2xl sm:text-3xl font-black text-[#0F172A] tracking-tight leading-none">
            {periodAttendancesCount}
          </div>
          <div className="text-xs font-semibold text-slate-500">
            {periodFilter === 'este_mes'
              ? 'Entradas en este mes'
              : periodFilter === 'mes_pasado'
              ? 'Entradas del mes pasado'
              : 'Accesos autorizados en sistema'}
          </div>
        </div>
      </section>

      {/* Módulo Completo Estado de Resultados (P&L) - Solo Admin */}
      <ProfitAndLossSection
        gymId={gymId}
        transactions={transactions}
        shiftHistory={shiftHistory}
        gymExpenses={gymExpenses}
        selectedPeriodKey={comparisonMonth}
        onChangePeriodKey={setComparisonMonth}
        availableMonths={availableComparisonMonths}
        formatPeriodLabel={formatMonthLabel}
        onSaveGymExpense={onSaveGymExpense}
        onCloneRecurringExpenses={onCloneRecurringExpenses}
        onDeleteGymExpense={onDeleteGymExpense}
      />

      {/* Comparativo de Ingresos por Turno y Método de Pago */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-sm font-black uppercase tracking-wider text-[#0F172A]">
              Desglose por Turno y Método de Pago
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Consulta el comportamiento en pesos ($ MXN) según turno laboral y forma de cobro.
            </p>
          </div>
          <select
            aria-label="Seleccionar mes para comparativo"
            value={comparisonMonth}
            onChange={(e) => setComparisonMonth(e.target.value)}
            className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-xs font-bold text-[#0F172A] cursor-pointer"
          >
            <option value="todos" className="bg-white text-[#0F172A]">
              Todos los meses
            </option>
            {availableComparisonMonths.map((m) => (
              <option key={m} value={m} className="bg-white text-[#0F172A]">
                {formatMonthLabel(m)}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3">
            <div className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
              Ingresos por turno ($ MXN)
            </div>
            {['Matutino', 'Vespertino', 'Nocturno'].map((sh) => {
              const val = comparisonStats.byShift[sh] || 0;
              const pct = Math.round((val / comparisonStats.maxShift) * 100);
              return (
                <div key={sh} className="space-y-1.5">
                  <div className="flex justify-between text-xs font-semibold text-slate-700">
                    <span>Turno {sh}</span>
                    <span className="font-mono font-bold text-[#0F172A]">{formatMXN(val)} MXN</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${pct}%`, backgroundColor: 'var(--brand-primary, #E10600)' }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3">
            <div className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
              Ingresos por método de pago ($ MXN)
            </div>
            {[
              { key: 'Efectivo', barClass: 'bg-emerald-600' },
              { key: 'Transferencia', barClass: 'bg-sky-600' },
              { key: 'Tarjeta', barClass: 'bg-violet-600' },
            ].map(({ key, barClass }) => {
              const val = comparisonStats.byMethod[key] || 0;
              const pct = Math.round((val / comparisonStats.totalMethod) * 100);
              return (
                <div key={key} className="space-y-1.5">
                  <div className="flex justify-between text-xs font-semibold text-slate-700">
                    <span>{key}</span>
                    <span className="font-mono font-bold text-[#0F172A]">
                      {formatMXN(val)} MXN ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
                    <div className={`h-full ${barClass} rounded-full transition-all`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3 Analytical SaaS Cards */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Card 1: Ingresos por Categoría */}
        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3.5 shadow-2xs">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
              <BarChart3 className="h-4 w-4 text-[#E10600]" /> Ingresos por categoría
            </h2>
            <span className="font-mono text-[11px] font-bold text-slate-400">$ MXN</span>
          </div>
          <div className="space-y-3.5">
            <div>
              <div className="flex justify-between text-xs font-semibold mb-1.5">
                <span className="inline-flex items-center gap-1.5 text-[#0F172A]">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#E10600]" />
                  Ingresos por mensualidades
                </span>
                <span className="font-mono font-bold text-[#0F172A]">
                  {formatMXN(categoryStats.membTotal)} MXN · {categoryStats.membPct}%
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all"
                  style={{ width: `${categoryStats.membPct}%`, backgroundColor: 'var(--brand-primary, #E10600)' }}
                />
              </div>
            </div>
            <div>
              <div className="flex justify-between text-xs font-semibold mb-1.5">
                <span className="inline-flex items-center gap-1.5 text-[#0F172A]">
                  <span className="h-2.5 w-2.5 rounded-sm bg-sky-600" />
                  Productos de tienda / caja
                </span>
                <span className="font-mono font-bold text-[#0F172A]">
                  {formatMXN(categoryStats.posTotal)} MXN · {categoryStats.posPct}%
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full bg-sky-600 rounded-full transition-all"
                  style={{ width: `${categoryStats.posPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Card 2: Horas pico de asistencia por huella */}
        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3.5 shadow-2xs">
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
            <Clock className="h-4 w-4 text-sky-600" /> Horas pico (Huella)
          </h2>
          {peakHours.items.length === 0 ? (
            <p className="text-xs text-slate-400 py-3">Sin registros de entradas todavía.</p>
          ) : (
            <div className="space-y-2.5">
              {peakHours.items.map((item, idx) => (
                <div key={item.label} className="flex items-center gap-2.5 text-xs">
                  <span className="font-mono font-bold w-12 text-[#0F172A]">{item.label}</span>
                  <div className="flex-1 h-2.5 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${Math.round((item.count / peakHours.maxCount) * 100)}%`,
                        backgroundColor: idx === 0 ? 'var(--brand-primary, #E10600)' : '#64748B',
                      }}
                    />
                  </div>
                  <span className="font-mono text-[11px] font-bold text-slate-700 w-14 text-right">
                    {item.count} ent.
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Card 3: Retención / Vencidos */}
        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 flex flex-col justify-between space-y-3 shadow-2xs">
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
            <Users className="h-4 w-4 text-emerald-600" /> Tasa de retención
          </h2>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-mono text-3xl font-black text-[#0F172A] leading-none">
              {retentionStats.rate}%
            </span>
            <span className="text-xs font-semibold text-slate-600">
              <strong className="text-emerald-700">{retentionStats.active}</strong> al día ·{' '}
              <strong className="text-rose-600">{retentionStats.expired}</strong> vencidos
            </span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-rose-100 overflow-hidden">
            <div
              className="h-full bg-emerald-600 rounded-full transition-all"
              style={{ width: `${retentionStats.rate}%` }}
            />
          </div>
        </div>
      </section>

      {/* Monthly Bar Chart */}
      <RevenueMembersChart
        transactions={transactions}
        shiftHistory={shiftHistory}
        theme={theme}
      />

      {/* Filterable Cortes Grid */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-5 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base sm:text-lg font-black text-[#0F172A]">
              Historial Filtrable de Cortes de Caja
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Ordenado de la fecha más reciente a la más antigua. Filtra por fecha, operador o periodo.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5 text-xs font-mono text-[#0F172A]"
            />
            <select
              value={workerFilter}
              onChange={(e) => setWorkerFilter(e.target.value)}
              className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5 text-xs font-semibold text-[#0F172A] cursor-pointer"
            >
              {workerOptions.map((w) => (
                <option key={w} value={w} className="bg-white text-[#0F172A]">
                  {w === 'Todos' ? 'Todos los operadores' : w}
                </option>
              ))}
            </select>
            <div className="inline-flex rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-0.5">
              {[
                { id: 'todos', label: 'Todos' },
                { id: 'este_mes', label: 'Este mes' },
                { id: 'mes_pasado', label: 'Mes pasado' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setPeriodFilter(f.id)}
                  style={periodFilter === f.id ? { backgroundColor: 'var(--brand-primary, #E10600)', color: '#FFFFFF' } : undefined}
                  className={`whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                    periodFilter === f.id ? '' : 'text-slate-600 hover:text-[#0F172A]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Grid Uniforme de 3 Columnas con Altura Igualada, Ordenado del Más Reciente al Más Antiguo */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-stretch">
          {dailyRows.map((row) => {
            const isSelected = expandedCorteId === row.id;
            const detailCount = row.detalles.length || row.movimientosCount || 0;
            return (
              <div
                key={`cut-card-${row.id}`}
                className={`h-full flex flex-col justify-between rounded-2xl border p-4 sm:p-5 gap-4 transition ${
                  isSelected
                    ? 'border-[#E10600] bg-red-50/30 ring-1 ring-[#E10600]/30'
                    : row.isOpen
                    ? 'border-slate-300 bg-[#F8FAFC]'
                    : 'border-[#E2E8F0] bg-white'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-xl font-black tracking-tight text-[#0F172A] capitalize leading-tight">
                          {formatLargeCutDate(row.fechaISO)}
                        </h3>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase shrink-0 ${
                            row.isOpen
                              ? 'bg-[#E10600] text-white'
                              : 'bg-slate-100 text-slate-700 border border-slate-200'
                          }`}
                        >
                          {row.dayBadge}
                        </span>
                      </div>
                      <div className="text-xs font-semibold text-slate-500 mt-1.5 truncate">
                        {row.turno} · {row.horaLabel} · {row.trabajadorNombre}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Neto MXN
                      </div>
                      <span className="font-mono text-xl font-black text-[#0F172A]">
                        {formatMXN(row.netoMXN)}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs">
                    <div>
                      <div className="text-[10px] font-bold uppercase text-slate-500">Membresías</div>
                      <div className="font-mono font-extrabold text-[#0F172A] mt-0.5">{formatMXN(row.membresiasMXN)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold uppercase text-slate-500">Tienda / Caja</div>
                      <div className="font-mono font-extrabold text-sky-700 mt-0.5">{formatMXN(row.mostradorMXN)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold uppercase text-slate-500">Gastos</div>
                      <div className="font-mono font-extrabold text-[#E10600] mt-0.5">-{formatMXN(row.gastosMXN)}</div>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setExpandedCorteId((prev) => (prev === row.id ? null : row.id));
                  }}
                  style={isSelected ? { backgroundColor: 'var(--brand-primary, #E10600)', color: '#FFFFFF' } : undefined}
                  className={`mt-auto w-full rounded-xl border px-3 py-2 text-xs font-bold transition cursor-pointer ${
                    isSelected
                      ? 'border-transparent'
                      : 'border-[#E2E8F0] bg-white text-[#0F172A] hover:bg-slate-50 hover:border-slate-400'
                  }`}
                >
                  {isSelected ? 'Ocultar detalles' : `Ver detalles (${detailCount})`}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Modal Limpio de Detalles del Corte (evita saltos erráticos del grid y cierra el anterior) */}
      {(() => {
        const selectedCorte = dailyRows.find((r) => r.id === expandedCorteId);
        if (!selectedCorte) return null;
        const mm = selectedCorte.porMetodo || resolveCutMethodMap(selectedCorte);
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Detalles del corte ${formatLargeCutDate(selectedCorte.fechaISO)}`}
            onClick={() => setExpandedCorteId(null)}
            className="fixed inset-0 z-[9998] flex items-center justify-center bg-neutral-950/75 backdrop-blur-xs p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl rounded-2xl border border-neutral-200 bg-white text-neutral-950 shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
            >
              <div className="flex items-start justify-between gap-3 bg-[#09090B] px-5 py-4 text-white">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg sm:text-xl font-black capitalize">
                      {formatLargeCutDate(selectedCorte.fechaISO)}
                    </h3>
                    <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-white">
                      {selectedCorte.dayBadge}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    {selectedCorte.turno} · {selectedCorte.horaLabel} · {selectedCorte.trabajadorNombre}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setExpandedCorteId(null)}
                  className="rounded-lg bg-zinc-800 p-1.5 text-zinc-300 hover:bg-zinc-700 hover:text-white cursor-pointer"
                  aria-label="Cerrar detalles del corte"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="p-5 space-y-4 overflow-y-auto">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
                  <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-2.5">
                    <div className="text-[10px] font-bold uppercase text-neutral-500">Membresías</div>
                    <div className="font-mono text-sm font-extrabold text-neutral-950 mt-0.5">
                      {formatMXN(selectedCorte.membresiasMXN)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-2.5">
                    <div className="text-[10px] font-bold uppercase text-neutral-500">Mostrador</div>
                    <div className="font-mono text-sm font-extrabold text-neutral-950 mt-0.5">
                      {formatMXN(selectedCorte.mostradorMXN)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-red-200 bg-red-50 p-2.5">
                    <div className="text-[10px] font-bold uppercase text-red-700">Gastos</div>
                    <div className="font-mono text-sm font-extrabold text-red-700 mt-0.5">
                      -{formatMXN(selectedCorte.gastosMXN)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-neutral-950 bg-neutral-950 p-2.5 text-white">
                    <div className="text-[10px] font-bold uppercase text-zinc-400">Neto Total</div>
                    <div className="font-mono text-sm font-black text-white mt-0.5">
                      {formatMXN(selectedCorte.netoMXN)}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2 text-xs">
                  <span className="font-bold text-neutral-600">Desglose por método:</span>
                  <div className="flex flex-wrap items-center gap-3 font-mono font-bold text-neutral-900">
                    <span>Efec: {formatMXN(mm.Efectivo || 0)}</span>
                    <span>Transf: {formatMXN(mm.Transferencia || 0)}</span>
                    <span>Tarj: {formatMXN(mm.Tarjeta || 0)}</span>
                  </div>
                </div>

                <div className="space-y-2">
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-neutral-600">
                    Movimientos registrados ({selectedCorte.detalles.length})
                  </h4>
                  {selectedCorte.detalles.length === 0 ? (
                    <p className="rounded-xl border border-neutral-200 bg-neutral-50 py-6 text-center text-xs text-neutral-500">
                      Sin movimientos detallados para este corte.
                    </p>
                  ) : (
                    <div className="divide-y divide-neutral-200 rounded-xl border border-neutral-200 bg-white overflow-hidden">
                      {selectedCorte.detalles.map((d, dIdx) => (
                        <div
                          key={`modal-det-${d.id || dIdx}`}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div
                              className={
                                d.anulada
                                  ? 'line-through text-neutral-400'
                                  : 'font-semibold text-neutral-900 truncate'
                              }
                            >
                              {d.concepto}
                            </div>
                            <div className="text-[11px] text-neutral-500">
                              {d.hora} · {d.origen} · {d.metodo}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {selectedCorte.isOpen && d.canVoid && onCancelPosSale && (
                              <button
                                type="button"
                                onClick={() => onCancelPosSale(d.id)}
                                className="rounded border border-neutral-300 px-2 py-0.5 text-[10px] font-bold text-neutral-800 hover:border-neutral-950 cursor-pointer"
                              >
                                Anular
                              </button>
                            )}
                            <span
                              className={`font-mono font-bold ${
                                d.tipo === 'gasto' ? 'text-red-700' : 'text-neutral-950'
                              }`}
                            >
                              {d.tipo === 'gasto' ? '-' : '+'}
                              {formatMXN(d.montoMXN)}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="border-t border-neutral-200 bg-neutral-50 px-5 py-3 flex justify-end">
                <button
                  type="button"
                  onClick={() => setExpandedCorteId(null)}
                  className="rounded-xl bg-neutral-950 px-4 py-2 text-xs font-extrabold text-white hover:opacity-90 cursor-pointer"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Calendario Mensual de Renovaciones e Ingresos (Solo Admin en Reportes) */}
      <div className="w-full pt-2">
        <MembershipCalendar
          members={retentionStats.enriched}
          renewals={renewals}
          transactions={transactions}
          theme={theme}
          isAdmin={isAdmin}
          isCashOpen={isCashOpen}
          onQuickChargeMember={onQuickChargeMember}
        />
      </div>
    </div>
  );
}

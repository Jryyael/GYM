import React, { useMemo, useState } from 'react';
import { Award, BarChart3, Clock, FileDown, TrendingUp, UserCheck, Users, X } from 'lucide-react';
import MembershipCalendar from '../components/MembershipCalendar';
import DataMigrationWizard from '../components/DataMigrationWizard';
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
  gymConfig = {},
  theme,
  isAdmin = true,
  isCashOpen = true,
  onQuickChargeMember,
  onCancelPosSale,
  onSaveGymExpense,
  onCloneRecurringExpenses,
  onDeleteGymExpense,
  onImportMembersBulk,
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
      <div className="rounded-2xl border border-[#27272A] bg-[#111114] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-lg sm:text-xl font-black text-white">
            Gráficas Analíticas y Cortes de Caja
          </h1>
          <p className="text-xs sm:text-sm text-zinc-400 mt-0.5">
            Ingresos por mensualidades vs. tienda, horas pico de huella, retención e historial ordenado de cortes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
          <button
            type="button"
            onClick={() => exportMembersToCSV(retentionStats.enriched)}
            className="whitespace-nowrap inline-flex items-center gap-1.5 rounded-xl border border-[#27272A] bg-[#09090B] px-3.5 py-2 text-xs font-bold text-zinc-200 hover:border-zinc-500 transition cursor-pointer"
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
            className="whitespace-nowrap inline-flex items-center gap-1.5 rounded-xl bg-[#E10600] px-3.5 py-2 text-xs font-extrabold text-white hover:brightness-110 transition cursor-pointer shadow-sm"
          >
            <FileDown className="h-3.5 w-3.5" /> Exportar a Excel (CSV)
          </button>
        </div>
      </div>

      {/* 4 Protagonist Top KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-[#27272A] bg-[#111114] p-5 space-y-2.5">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-zinc-400">
            <span>Ingresos del mes</span>
            <TrendingUp className="h-4 w-4 text-emerald-400 shrink-0" />
          </div>
          <div className="font-mono text-2xl sm:text-3xl font-black text-white tracking-tight leading-none">
            {formatMXN(monthlyRevenueMXN)} <span className="text-xs font-bold text-zinc-400">MXN</span>
          </div>
          <div className="inline-flex items-center rounded-md bg-emerald-500/15 border border-emerald-500/35 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
            Día {currentDayOfMonth} de {totalDaysInMonth} · Faltan {remainingDaysInMonth} días
          </div>
        </div>

        <div className="rounded-2xl border border-[#27272A] bg-[#111114] p-5 space-y-2.5">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-zinc-400">
            <span>Socios activos</span>
            <Users className="h-4 w-4 text-sky-400 shrink-0" />
          </div>
          <div className="flex items-baseline gap-2 leading-none">
            <span className="font-mono text-2xl sm:text-3xl font-black text-emerald-400">
              {retentionStats.active}
            </span>
            <span className="text-xs font-bold text-zinc-400">
              de {retentionStats.total} ({retentionStats.rate}%)
            </span>
          </div>
          <div className="text-xs font-semibold text-zinc-400">
            {retentionStats.expired} con membresía vencida
          </div>
        </div>

        <div className="rounded-2xl border border-[#27272A] bg-[#111114] p-5 space-y-2.5">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-zinc-400">
            <span>Producto más vendido</span>
            <Award className="h-4 w-4 text-amber-400 shrink-0" />
          </div>
          <div
            className="text-xl sm:text-2xl font-black text-white truncate leading-tight"
            title={topProductStats.name}
          >
            {topProductStats.name}
          </div>
          <div className="text-xs font-semibold text-zinc-400">
            {topProductStats.qty > 0 ? `${topProductStats.qty} unidades vendidas` : 'Sin ventas aún'}
          </div>
        </div>

        <div className="rounded-2xl border border-[#27272A] bg-[#111114] p-5 space-y-2.5">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-zinc-400">
            <span>Asistencia registrada</span>
            <UserCheck className="h-4 w-4 text-violet-400 shrink-0" />
          </div>
          <div className="font-mono text-2xl sm:text-3xl font-black text-white tracking-tight leading-none">
            {periodAttendancesCount}
          </div>
          <div className="text-xs font-semibold text-zinc-400">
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
      <section className="rounded-2xl border border-[#27272A] bg-[#111114] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#27272A] pb-3">
          <div>
            <h2 className="text-sm font-black uppercase tracking-wider text-white">
              Desglose por Turno y Método de Pago
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Consulta el comportamiento en pesos ($ MXN) según turno laboral y forma de cobro.
            </p>
          </div>
          <select
            aria-label="Seleccionar mes para comparativo"
            value={comparisonMonth}
            onChange={(e) => setComparisonMonth(e.target.value)}
            className="rounded-xl border border-[#27272A] bg-[#09090B] px-3 py-1.5 text-xs font-bold text-white cursor-pointer focus:border-[#E10600] focus:outline-none"
          >
            <option value="todos">
              Todos los meses
            </option>
            {availableComparisonMonths.map((m) => (
              <option key={m} value={m}>
                {formatMonthLabel(m)}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="rounded-xl border border-[#27272A] bg-[#09090B] p-4 space-y-3">
            <div className="text-xs font-extrabold uppercase tracking-wider text-zinc-400">
              Ingresos por turno ($ MXN)
            </div>
            {['Matutino', 'Vespertino', 'Nocturno'].map((sh) => {
              const val = comparisonStats.byShift[sh] || 0;
              const pct = Math.round((val / comparisonStats.maxShift) * 100);
              return (
                <div key={sh} className="space-y-1.5">
                  <div className="flex justify-between text-xs font-semibold text-zinc-300">
                    <span>Turno {sh}</span>
                    <span className="font-mono font-bold text-white">{formatMXN(val)} MXN</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-zinc-800 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${pct}%`, backgroundColor: '#E10600' }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="rounded-xl border border-[#27272A] bg-[#09090B] p-4 space-y-3">
            <div className="text-xs font-extrabold uppercase tracking-wider text-zinc-400">
              Ingresos por método de pago ($ MXN)
            </div>
            {[
              { key: 'Efectivo', barClass: 'bg-emerald-500' },
              { key: 'Transferencia', barClass: 'bg-sky-500' },
              { key: 'Tarjeta', barClass: 'bg-violet-500' },
            ].map(({ key, barClass }) => {
              const val = comparisonStats.byMethod[key] || 0;
              const pct = Math.round((val / comparisonStats.totalMethod) * 100);
              return (
                <div key={key} className="space-y-1.5">
                  <div className="flex justify-between text-xs font-semibold text-zinc-300">
                    <span>{key}</span>
                    <span className="font-mono font-bold text-white">
                      {formatMXN(val)} MXN ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-zinc-800 overflow-hidden">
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
        <div className="rounded-2xl border border-[#27272A] bg-[#111114] p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
              <BarChart3 className="h-4 w-4 text-[#E10600]" /> Ingresos por categoría
            </h2>
            <span className="font-mono text-[11px] font-bold text-zinc-500">$ MXN</span>
          </div>
          <div className="space-y-3.5">
            <div>
              <div className="flex justify-between text-xs font-semibold mb-1.5">
                <span className="inline-flex items-center gap-1.5 text-white">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#E10600]" />
                  Ingresos por mensualidades
                </span>
                <span className="font-mono font-bold text-white">
                  {formatMXN(categoryStats.membTotal)} MXN · {categoryStats.membPct}%
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-zinc-800 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all"
                  style={{ width: `${categoryStats.membPct}%`, backgroundColor: '#E10600' }}
                />
              </div>
            </div>
            <div>
              <div className="flex justify-between text-xs font-semibold mb-1.5">
                <span className="inline-flex items-center gap-1.5 text-white">
                  <span className="h-2.5 w-2.5 rounded-sm bg-sky-500" />
                  Productos de tienda / caja
                </span>
                <span className="font-mono font-bold text-white">
                  {formatMXN(categoryStats.posTotal)} MXN · {categoryStats.posPct}%
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-zinc-800 overflow-hidden">
                <div
                  className="h-full bg-sky-500 rounded-full transition-all"
                  style={{ width: `${categoryStats.posPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Card 2: Horas pico de asistencia por huella */}
        <div className="rounded-2xl border border-[#27272A] bg-[#111114] p-5 space-y-3.5">
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
            <Clock className="h-4 w-4 text-sky-400" /> Horas pico (Huella)
          </h2>
          {peakHours.items.length === 0 ? (
            <p className="text-xs text-zinc-500 py-3">Sin registros de entradas todavía.</p>
          ) : (
            <div className="space-y-2.5">
              {peakHours.items.map((item, idx) => (
                <div key={item.label} className="flex items-center gap-2.5 text-xs">
                  <span className="font-mono font-bold w-12 text-white">{item.label}</span>
                  <div className="flex-1 h-2.5 rounded-full bg-zinc-800 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${Math.round((item.count / peakHours.maxCount) * 100)}%`,
                        backgroundColor: idx === 0 ? '#E10600' : '#52525B',
                      }}
                    />
                  </div>
                  <span className="font-mono text-[11px] font-bold text-zinc-300 w-14 text-right">
                    {item.count} ent.
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Card 3: Retención / Vencidos */}
        <div className="rounded-2xl border border-[#27272A] bg-[#111114] p-5 flex flex-col justify-between space-y-3">
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
            <Users className="h-4 w-4 text-emerald-400" /> Tasa de retención
          </h2>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-mono text-3xl font-black text-white leading-none">
              {retentionStats.rate}%
            </span>
            <span className="text-xs font-semibold text-zinc-400">
              <strong className="text-emerald-400">{retentionStats.active}</strong> al día ·{' '}
              <strong className="text-[#E10600]">{retentionStats.expired}</strong> vencidos
            </span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-red-950/50 overflow-hidden">
            <div
              className="h-full bg-emerald-500 rounded-full transition-all"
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
      <section className="rounded-2xl border border-[#27272A] bg-[#111114] p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#27272A] pb-4">
          <div>
            <h2 className="text-base sm:text-lg font-black text-white">
              Historial Filtrable de Cortes de Caja
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Ordenado de la fecha más reciente a la más antigua. Filtra por fecha, operador o periodo.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="rounded-xl border border-[#27272A] bg-[#09090B] px-2.5 py-1.5 text-xs font-mono text-white focus:border-[#E10600] focus:outline-none"
            />
            <select
              value={workerFilter}
              onChange={(e) => setWorkerFilter(e.target.value)}
              className="rounded-xl border border-[#27272A] bg-[#09090B] px-2.5 py-1.5 text-xs font-semibold text-white cursor-pointer focus:border-[#E10600] focus:outline-none"
            >
              {workerOptions.map((w) => (
                <option key={w} value={w}>
                  {w === 'Todos' ? 'Todos los operadores' : w}
                </option>
              ))}
            </select>
            <div className="inline-flex rounded-xl border border-[#27272A] bg-[#09090B] p-0.5">
              {[
                { id: 'todos', label: 'Todos' },
                { id: 'este_mes', label: 'Este mes' },
                { id: 'mes_pasado', label: 'Mes pasado' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setPeriodFilter(f.id)}
                  className={`whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                    periodFilter === f.id
                      ? 'bg-[#E10600] text-white'
                      : 'text-zinc-400 hover:text-white'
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
                    ? 'border-[#E10600] bg-[#E10600]/10 ring-1 ring-[#E10600]/40'
                    : row.isOpen
                    ? 'border-zinc-700 bg-[#09090B]'
                    : 'border-[#27272A] bg-[#09090B]'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-xl font-black tracking-tight text-white capitalize leading-tight">
                          {formatLargeCutDate(row.fechaISO)}
                        </h3>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase shrink-0 ${
                            row.isOpen
                              ? 'bg-[#E10600] text-white'
                              : 'bg-[#111114] text-zinc-300 border border-[#27272A]'
                          }`}
                        >
                          {row.dayBadge}
                        </span>
                      </div>
                      <div className="text-xs font-semibold text-zinc-400 mt-1.5 truncate">
                        {row.turno} · {row.horaLabel} · {row.trabajadorNombre}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                        Neto MXN
                      </div>
                      <span className="font-mono text-xl font-black text-white">
                        {formatMXN(row.netoMXN)}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center rounded-xl border border-[#27272A] bg-[#111114] p-3 text-xs">
                    <div>
                      <div className="text-[10px] font-bold uppercase text-zinc-400">Membresías</div>
                      <div className="font-mono font-extrabold text-white mt-0.5">{formatMXN(row.membresiasMXN)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold uppercase text-zinc-400">Tienda / Caja</div>
                      <div className="font-mono font-extrabold text-sky-400 mt-0.5">{formatMXN(row.mostradorMXN)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold uppercase text-zinc-400">Gastos</div>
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
                  className={`mt-auto w-full rounded-xl border px-3 py-2 text-xs font-bold transition cursor-pointer ${
                    isSelected
                      ? 'border-[#E10600] bg-[#E10600] text-white'
                      : 'border-[#27272A] bg-[#111114] text-white hover:border-zinc-500'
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
            className="fixed inset-0 z-[9998] flex items-center justify-center bg-black/80 backdrop-blur-xs p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl rounded-2xl border border-[#27272A] bg-[#111114] text-white shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
            >
              <div className="flex items-start justify-between gap-3 border-b border-[#27272A] bg-[#09090B] px-5 py-4 text-white">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg sm:text-xl font-black capitalize">
                      {formatLargeCutDate(selectedCorte.fechaISO)}
                    </h3>
                    <span className="rounded-full bg-[#1E1E24] border border-[#27272A] px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-zinc-200">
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
                  className="rounded-lg bg-[#18181D] p-1.5 text-zinc-300 hover:bg-[#27272A] hover:text-white cursor-pointer"
                  aria-label="Cerrar detalles del corte"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="p-5 space-y-4 overflow-y-auto">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
                  <div className="rounded-xl border border-[#27272A] bg-[#09090B] p-2.5">
                    <div className="text-[10px] font-bold uppercase text-zinc-400">Membresías</div>
                    <div className="font-mono text-sm font-extrabold text-white mt-0.5">
                      {formatMXN(selectedCorte.membresiasMXN)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-[#27272A] bg-[#09090B] p-2.5">
                    <div className="text-[10px] font-bold uppercase text-zinc-400">Mostrador</div>
                    <div className="font-mono text-sm font-extrabold text-white mt-0.5">
                      {formatMXN(selectedCorte.mostradorMXN)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-red-500/40 bg-red-950/30 p-2.5">
                    <div className="text-[10px] font-bold uppercase text-red-300">Gastos</div>
                    <div className="font-mono text-sm font-extrabold text-red-300 mt-0.5">
                      -{formatMXN(selectedCorte.gastosMXN)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-[#E10600]/50 bg-[#E10600]/15 p-2.5 text-white">
                    <div className="text-[10px] font-bold uppercase text-red-200">Neto Total</div>
                    <div className="font-mono text-sm font-black text-white mt-0.5">
                      {formatMXN(selectedCorte.netoMXN)}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#27272A] bg-[#09090B] px-3.5 py-2 text-xs">
                  <span className="font-bold text-zinc-400">Desglose por método:</span>
                  <div className="flex flex-wrap items-center gap-3 font-mono font-bold text-white">
                    <span>Efec: {formatMXN(mm.Efectivo || 0)}</span>
                    <span>Transf: {formatMXN(mm.Transferencia || 0)}</span>
                    <span>Tarj: {formatMXN(mm.Tarjeta || 0)}</span>
                  </div>
                </div>

                <div className="space-y-2">
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-zinc-400">
                    Movimientos registrados ({selectedCorte.detalles.length})
                  </h4>
                  {selectedCorte.detalles.length === 0 ? (
                    <p className="rounded-xl border border-[#27272A] bg-[#09090B] py-6 text-center text-xs text-zinc-400">
                      Sin movimientos detallados para este corte.
                    </p>
                  ) : (
                    <div className="divide-y divide-[#27272A] rounded-xl border border-[#27272A] bg-[#09090B] overflow-hidden">
                      {selectedCorte.detalles.map((d, dIdx) => (
                        <div
                          key={`modal-det-${d.id || dIdx}`}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div
                              className={
                                d.anulada
                                  ? 'line-through text-zinc-500'
                                  : 'font-semibold text-white truncate'
                              }
                            >
                              {d.concepto}
                            </div>
                            <div className="text-[11px] text-zinc-400">
                              {d.hora} · {d.origen} · {d.metodo}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {selectedCorte.isOpen && d.canVoid && onCancelPosSale && (
                              <button
                                type="button"
                                onClick={() => onCancelPosSale(d.id)}
                                className="rounded border border-[#27272A] bg-[#111114] px-2 py-0.5 text-[10px] font-bold text-zinc-200 hover:border-zinc-500 cursor-pointer"
                              >
                                Anular
                              </button>
                            )}
                            <span
                              className={`font-mono font-bold ${
                                d.tipo === 'gasto' ? 'text-[#E10600]' : 'text-white'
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

              <div className="border-t border-[#27272A] bg-[#09090B] px-5 py-3 flex justify-end">
                <button
                  type="button"
                  onClick={() => setExpandedCorteId(null)}
                  className="rounded-xl bg-[#E10600] px-4 py-2 text-xs font-extrabold text-white hover:brightness-110 cursor-pointer"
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

      {/* Importación / Exportación Masiva Excel (Consolidado en Reportes para Admin) */}
      {isAdmin && typeof onImportMembersBulk === 'function' && (
        <DataMigrationWizard
          gymConfig={gymConfig}
          existingMembers={members}
          theme={theme}
          canImport={isAdmin}
          onImportMembersBulk={onImportMembersBulk}
        />
      )}
    </div>
  );
}

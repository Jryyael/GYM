import React, { useMemo, useState } from 'react';
import { Award, BarChart3, Clock, FileDown, TrendingUp, UserCheck, Users } from 'lucide-react';
import RevenueMembersChart from '../components/RevenueMembersChart';
import { computeCashSummary } from '../services/gymApi';
import { exportCashRegisterToCSV, exportMembersToCSV } from '../utils/exportData';
import { addDaysISO, enrichMember, toISODate } from '../utils/memberEnrich';
import { formatMXN } from '../utils/storage';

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
  transactions = [],
  expenses = [],
  shiftHistory = [],
  accessLogs = [],
  members = [],
  theme,
  onCancelPosSale,
}) {
  const [periodFilter, setPeriodFilter] = useState('todos'); // 'todos' | 'este_mes' | 'mes_pasado'
  const [dateFilter, setDateFilter] = useState('');
  const [workerFilter, setWorkerFilter] = useState('Todos');
  const [expandedId, setExpandedId] = useState(null);

  const now = new Date();
  const today = toISODate(now);
  const yesterday = addDaysISO(today, -1);
  const twoDaysAgo = addDaysISO(today, -2);
  const currentMonthPrefix = today.slice(0, 7);
  const prevMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevMonthPrefix = `${prevMonthDate.getFullYear()}-${String(
    prevMonthDate.getMonth() + 1
  ).padStart(2, '0')}`;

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

  // Comparativa por Turno y por Método de Pago
  const comparisonStats = useMemo(() => {
    const byShift = { Matutino: 0, Vespertino: 0, Nocturno: 0 };
    const byMethod = { Efectivo: 0, Transferencia: 0, Tarjeta: 0 };
    (transactions || []).forEach((t) => {
      if (t.anulada) return;
      const amt = Number(t.montoMXN) || 0;
      const sh = t.turno || 'Matutino';
      if (byShift[sh] !== undefined) byShift[sh] += amt;
      const mt = t.metodo || 'Efectivo';
      if (byMethod[mt] !== undefined) byMethod[mt] += amt;
    });
    (shiftHistory || []).forEach((cut) => {
      const sh = cut.turno || (String(cut.fecha || '').includes('Vespertino') ? 'Vespertino' : String(cut.fecha || '').includes('Nocturno') ? 'Nocturno' : 'Matutino');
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
  }, [transactions, shiftHistory]);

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
      .map((cut) => {
        const fechaISO =
          cut.fechaISO || String(cut.fecha || '').match(/(\d{4}-\d{2}-\d{2})/)?.[1] || '';
        const horaCierre =
          cut.horaCierre ||
          String(cut.fecha || '').match(/(\d{2}:\d{2})/)?.[1] ||
          'Cierre';
        return {
          id: cut.id,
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

    return [openRow, ...closedRows].filter((row) => {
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
    <div className="w-full max-w-full overflow-x-hidden space-y-4">
      {/* Header */}
      <div className="rounded-2xl border border-neutral-200 bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-extrabold text-neutral-950">
            Gráficas Analíticas y Cortes de Caja
          </h1>
          <p className="text-xs text-neutral-500">
            Ingresos por categoría, horas pico de huella, tasa de retención e historial filtrable de cortes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          <button
            type="button"
            onClick={() => exportMembersToCSV(retentionStats.enriched)}
            className="whitespace-nowrap inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3.5 py-2 text-xs font-bold text-neutral-900 hover:border-neutral-950 transition cursor-pointer"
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
            className="whitespace-nowrap inline-flex items-center gap-1.5 rounded-xl border border-neutral-950 bg-neutral-950 px-3.5 py-2 text-xs font-bold text-white hover:opacity-90 transition cursor-pointer"
          >
            <FileDown className="h-3.5 w-3.5" /> Exportar a Excel (CSV)
          </button>
        </div>
      </div>

      {/* 4 Protagonist Top KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl border border-neutral-200 bg-white p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-neutral-500">
            <span>Ingresos del Mes</span>
            <TrendingUp className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="font-mono text-2xl sm:text-3xl font-black text-neutral-950">
            {formatMXN(monthlyRevenueMXN)}
          </div>
          <div className="text-[11px] text-neutral-500">Mes {currentMonthPrefix} neto</div>
        </div>

        <div className="rounded-2xl border border-neutral-200 bg-white p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-neutral-500">
            <span>Socios Activos vs Vencidos</span>
            <Users className="h-4 w-4 text-blue-600" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="font-mono text-2xl sm:text-3xl font-black text-emerald-700">
              {retentionStats.active}
            </span>
            <span className="text-neutral-400 font-bold">/</span>
            <span className="font-mono text-xl font-black text-red-600">
              {retentionStats.expired}
            </span>
          </div>
          <div className="text-[11px] text-neutral-500">
            {retentionStats.rate}% activos ({retentionStats.total} totales)
          </div>
        </div>

        <div className="rounded-2xl border border-neutral-200 bg-white p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-neutral-500">
            <span>Producto Más Vendido</span>
            <Award className="h-4 w-4 text-amber-500" />
          </div>
          <div className="text-lg sm:text-xl font-black text-neutral-950 truncate" title={topProductStats.name}>
            {topProductStats.name}
          </div>
          <div className="text-[11px] text-neutral-500">
            {topProductStats.qty > 0 ? `${topProductStats.qty} unidades vendidas` : 'Aún sin ventas registradas'}
          </div>
        </div>

        <div className="rounded-2xl border border-neutral-200 bg-white p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-neutral-500">
            <span>Asistencias del Periodo</span>
            <UserCheck className="h-4 w-4 text-violet-600" />
          </div>
          <div className="font-mono text-2xl sm:text-3xl font-black text-neutral-950">
            {periodAttendancesCount}
          </div>
          <div className="text-[11px] text-neutral-500">Entradas autorizadas por acceso</div>
        </div>
      </section>

      {/* Comparativa por Turno y Métodos de Pago */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-neutral-200 bg-white p-4 space-y-2.5">
          <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-500">
            Comparativa de Ingresos por Turno
          </h2>
          {['Matutino', 'Vespertino', 'Nocturno'].map((sh) => {
            const val = comparisonStats.byShift[sh] || 0;
            const pct = Math.round((val / comparisonStats.maxShift) * 100);
            return (
              <div key={sh} className="space-y-1">
                <div className="flex justify-between text-xs font-semibold">
                  <span>{sh}</span>
                  <span className="font-mono font-bold">{formatMXN(val)}</span>
                </div>
                <div className="h-2 w-full rounded-full bg-neutral-100 overflow-hidden">
                  <div className="h-full bg-neutral-950 rounded-full" style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </div>

        <div className="rounded-2xl border border-neutral-200 bg-white p-4 space-y-2.5">
          <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-500">
            Distribución por Método de Pago
          </h2>
          {[
            { key: 'Efectivo', barClass: 'bg-emerald-600' },
            { key: 'Transferencia', barClass: 'bg-blue-600' },
            { key: 'Tarjeta', barClass: 'bg-violet-600' },
          ].map(({ key, barClass }) => {
            const val = comparisonStats.byMethod[key] || 0;
            const pct = Math.round((val / comparisonStats.totalMethod) * 100);
            return (
              <div key={key} className="space-y-1">
                <div className="flex justify-between text-xs font-semibold">
                  <span>{key}</span>
                  <span className="font-mono font-bold">
                    {formatMXN(val)} ({pct}%)
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-neutral-100 overflow-hidden">
                  <div className={`h-full ${barClass} rounded-full`} style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3 Analytical SaaS Cards */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Card 1: Ingresos por Categoría */}
        <div className="rounded-2xl border border-neutral-200 bg-white p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-500 flex items-center gap-1.5">
              <BarChart3 className="h-3.5 w-3.5 text-neutral-950" /> Ingresos por categoría
            </h2>
          </div>
          <div className="space-y-2">
            <div>
              <div className="flex justify-between text-xs font-semibold mb-1">
                <span>Membresías</span>
                <span className="font-mono font-bold">
                  {formatMXN(categoryStats.membTotal)} ({categoryStats.membPct}%)
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-neutral-100 overflow-hidden">
                <div
                  className="h-full bg-neutral-950 rounded-full"
                  style={{ width: `${categoryStats.membPct}%` }}
                />
              </div>
            </div>
            <div>
              <div className="flex justify-between text-xs font-semibold mb-1">
                <span>Mostrador (POS)</span>
                <span className="font-mono font-bold">
                  {formatMXN(categoryStats.posTotal)} ({categoryStats.posPct}%)
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-neutral-100 overflow-hidden">
                <div
                  className="h-full bg-emerald-600 rounded-full"
                  style={{ width: `${categoryStats.posPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Card 2: Horas pico de asistencia por huella */}
        <div className="rounded-2xl border border-neutral-200 bg-white p-4 space-y-3">
          <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-500 flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 text-neutral-950" /> Horas pico (Huella)
          </h2>
          {peakHours.items.length === 0 ? (
            <p className="text-xs text-neutral-400 py-3">Sin registros de entradas todavía.</p>
          ) : (
            <div className="space-y-1.5">
              {peakHours.items.map((item) => (
                <div key={item.label} className="flex items-center gap-2 text-xs">
                  <span className="font-mono font-bold w-12 text-neutral-700">{item.label}</span>
                  <div className="flex-1 h-2 rounded-full bg-neutral-100 overflow-hidden">
                    <div
                      className="h-full bg-neutral-950 rounded-full"
                      style={{ width: `${Math.round((item.count / peakHours.maxCount) * 100)}%` }}
                    />
                  </div>
                  <span className="font-mono text-[11px] font-bold text-neutral-600 w-10 text-right">
                    {item.count} ent.
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Card 3: Retención / Vencidos */}
        <div className="rounded-2xl border border-neutral-200 bg-white p-4 flex flex-col justify-between space-y-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-500 flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5 text-neutral-950" /> Tasa de retención
          </h2>
          <div className="flex items-baseline justify-between">
            <span className="font-mono text-3xl font-extrabold text-neutral-950">
              {retentionStats.rate}%
            </span>
            <span className="text-xs text-neutral-500">
              {retentionStats.active} al día / {retentionStats.expired} vencidos
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-red-100 overflow-hidden">
            <div
              className="h-full bg-emerald-600 rounded-full"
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

      {/* Filterable Cortes Table */}
      <section className="rounded-2xl border border-neutral-200 bg-white p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-neutral-950">
              Historial Filtrable de Cortes de Caja
            </h2>
            <p className="text-xs text-neutral-500">
              Filtra por fecha exacta, trabajador o periodo para auditar cada cierre.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="rounded-xl border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-mono text-neutral-950"
            />
            <select
              value={workerFilter}
              onChange={(e) => setWorkerFilter(e.target.value)}
              className="rounded-xl border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-neutral-900"
            >
              {workerOptions.map((w) => (
                <option key={w} value={w}>
                  {w === 'Todos' ? 'Todos los operadores' : w}
                </option>
              ))}
            </select>
            <div className="inline-flex rounded-xl border border-neutral-200 bg-neutral-100 p-0.5">
              {[
                { id: 'todos', label: 'Todos' },
                { id: 'este_mes', label: 'Este mes' },
                { id: 'mes_pasado', label: 'Mes pasado' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setPeriodFilter(f.id)}
                  style={periodFilter === f.id ? theme?.buttonStyle : undefined}
                  className={`whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                    periodFilter === f.id ? '' : 'text-neutral-700'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Tarjetas Móviles Cortes y Movimientos */}
        <div className="md:hidden space-y-3">
          {dailyRows.map((row) => {
            const isExpanded = expandedId === row.id;
            const detailCount = row.detalles.length || row.movimientosCount || 0;
            return (
              <div
                key={`mob-cut-${row.id}`}
                className={`rounded-xl border border-neutral-200 p-4 space-y-2.5 ${
                  row.isOpen ? 'bg-neutral-50' : 'bg-white'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 font-bold text-xs text-neutral-950">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          row.isOpen ? 'bg-neutral-950 text-white' : 'bg-neutral-100 text-neutral-700'
                        }`}
                      >
                        {row.dayBadge}
                      </span>
                      <span className="font-mono">{row.fechaISO}</span>
                    </div>
                    <div className="text-[11px] text-neutral-500 mt-0.5">
                      {row.turno} · {row.trabajadorNombre}
                    </div>
                  </div>
                  <span className="font-mono text-base font-black text-neutral-950">
                    {formatMXN(row.netoMXN)}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center rounded-lg bg-neutral-100/70 p-2 text-[11px]">
                  <div>
                    <div className="text-neutral-500">Memb.</div>
                    <div className="font-mono font-bold text-neutral-900">{formatMXN(row.membresiasMXN)}</div>
                  </div>
                  <div>
                    <div className="text-neutral-500">Mostr.</div>
                    <div className="font-mono font-bold text-neutral-900">{formatMXN(row.mostradorMXN)}</div>
                  </div>
                  <div>
                    <div className="text-neutral-500">Gastos</div>
                    <div className="font-mono font-bold text-red-700">-{formatMXN(row.gastosMXN)}</div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setExpandedId(isExpanded ? null : row.id)}
                  className="w-full min-h-[44px] rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs font-bold text-neutral-800 hover:border-neutral-950 cursor-pointer"
                >
                  {isExpanded ? 'Ocultar detalles' : `Ver detalles (${detailCount})`}
                </button>

                {isExpanded && (
                  <div className="pt-2 border-t border-neutral-200 space-y-2">
                    {row.detalles.length === 0 ? (
                      <p className="text-xs text-neutral-500 text-center py-2">
                        Sin movimientos detallados para este corte.
                      </p>
                    ) : (
                      row.detalles.map((d) => (
                        <div
                          key={`mob-det-${d.id}`}
                          className="rounded-lg border border-neutral-200 bg-white p-2.5 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className={d.anulada ? 'line-through text-neutral-400' : 'font-semibold text-neutral-900 truncate'}>
                              {d.concepto}
                            </div>
                            <div className="text-[11px] text-neutral-500">
                              {d.hora} · {d.origen} · {d.metodo}
                            </div>
                          </div>
                          <span className="font-mono font-bold text-neutral-950 shrink-0">
                            {d.tipo === 'gasto' ? '-' : '+'}
                            {formatMXN(d.montoMXN)}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Tabla Escritorio Cortes y Movimientos */}
        <div className="hidden md:block w-full overflow-x-auto rounded-xl border border-neutral-200">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                <th className="py-2.5 px-3 whitespace-nowrap">Fecha / Turno</th>
                <th className="py-2.5 px-3">Operador</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Membresías</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Mostrador</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Gastos</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Neto</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Detalle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 bg-white">
              {dailyRows.map((row) => {
                const isExpanded = expandedId === row.id;
                const detailCount = row.detalles.length || row.movimientosCount || 0;
                return (
                  <React.Fragment key={row.id}>
                    <tr className={row.isOpen ? 'bg-neutral-50/70' : 'hover:bg-neutral-50'}>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-bold text-neutral-950 flex items-center gap-1.5">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              row.isOpen
                                ? 'bg-neutral-950 text-white'
                                : 'bg-neutral-100 text-neutral-700'
                            }`}
                          >
                            {row.dayBadge}
                          </span>
                          <span className="font-mono text-xs">{row.fechaISO}</span>
                        </div>
                        <div className="text-[11px] text-neutral-500">
                          {row.turno} · {row.horaLabel}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-xs font-semibold text-neutral-800">
                        {row.trabajadorNombre}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold whitespace-nowrap">
                        {formatMXN(row.membresiasMXN)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold whitespace-nowrap">
                        {formatMXN(row.mostradorMXN)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-neutral-600 whitespace-nowrap">
                        -{formatMXN(row.gastosMXN)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-extrabold text-neutral-950 whitespace-nowrap">
                        {formatMXN(row.netoMXN)}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setExpandedId(isExpanded ? null : row.id)}
                          className="whitespace-nowrap rounded-lg border border-neutral-300 bg-white px-2.5 py-1 text-xs font-semibold text-neutral-800 hover:border-neutral-950 cursor-pointer"
                        >
                          {isExpanded ? 'Ocultar' : `Ver (${detailCount})`}
                        </button>
                      </td>
                    </tr>
                    {isExpanded && (
                      <tr className="bg-neutral-50">
                        <td colSpan={7} className="p-3">
                          {row.detalles.length === 0 ? (
                            <p className="text-xs text-neutral-500 text-center py-2">
                              Sin movimientos detallados para este corte.
                            </p>
                          ) : (
                            <div className="divide-y divide-neutral-200 rounded-xl border border-neutral-200 bg-white overflow-hidden">
                              {row.detalles.map((d) => (
                                <div
                                  key={d.id}
                                  className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                                >
                                  <div className="min-w-0">
                                    <span
                                      className={`font-semibold ${
                                        d.anulada ? 'line-through text-neutral-400' : 'text-neutral-900'
                                      }`}
                                    >
                                      {d.concepto}
                                    </span>
                                    <span className="text-neutral-500 ml-2">
                                      {d.hora} · {d.origen} · {d.metodo}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-2 shrink-0">
                                    {row.isOpen && d.canVoid && onCancelPosSale && (
                                      <button
                                        type="button"
                                        onClick={() => onCancelPosSale(d.id)}
                                        className="rounded border border-neutral-300 px-2 py-0.5 text-[10px] font-bold text-neutral-800 hover:border-neutral-950 cursor-pointer"
                                      >
                                        Anular
                                      </button>
                                    )}
                                    <span className="font-mono font-bold text-neutral-950">
                                      {d.tipo === 'gasto' ? '-' : '+'}
                                      {formatMXN(d.montoMXN)}
                                    </span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

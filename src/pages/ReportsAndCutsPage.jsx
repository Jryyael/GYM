import React, { useEffect, useMemo, useState } from 'react';
import { Award, BarChart3, CalendarDays, Clock, FileDown, Laptop, MessageCircle, Printer, ShieldCheck, Smartphone, TrendingUp, UserCheck, Users, X } from 'lucide-react';
import MembershipCalendar from '../components/MembershipCalendar';
import ProfitAndLossSection from '../components/ProfitAndLossSection';
import RevenueMembersChart from '../components/RevenueMembersChart';
import { computeCashSummary } from '../services/gymApi';
import { fetchAuditLogFromCloud, fetchGymTransactionsFromCloud } from '../services/syncEngine';
import { printThermalTicket } from '../services/thermalPrinterService';
import { loadLocalAuditBackup } from '../utils/auditClient';
import { exportCashRegisterToCSV, exportMembersToCSV } from '../utils/exportData';
import { addDaysISO, enrichMember, getMexicoDateString, getMexicoDateTimeParts, toISODate } from '../utils/memberEnrich';
import { formatMXN } from '../utils/storage';
import {
  buildShiftCutWhatsappUrl,
  buildThermalCorteTicketPayload,
} from '../utils/whatsappUtils';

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
  auditTrail = [],
  renewals = [],
  accessLogs = [],
  members = [],
  gymConfig = {},
  theme,
  activeUser = null,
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
  const [activeReportTab, setActiveReportTab] = useState('resumen');
  const [attendanceQuery, setAttendanceQuery] = useState('');
  const [attendanceStatusFilter, setAttendanceStatusFilter] = useState('all'); // 'all' | 'allowed' | 'denied'
  const [attendanceDayFilter, setAttendanceDayFilter] = useState('todas'); // 'hoy' | 'semana' | 'todas'

  const mexicoTodayISO = useMemo(() => getMexicoDateString(), []);
  const membersById = useMemo(
    () => new Map((Array.isArray(members) ? members : []).map((m) => [String(m?.id || ''), m])),
    [members]
  );
  const [cloudTodayTransactions, setCloudTodayTransactions] = useState([]);
  const [cloudAuditEvents, setCloudAuditEvents] = useState([]);
  const [loadingAudit, setLoadingAudit] = useState(false);

  useEffect(() => {
    if (!isAdmin) return undefined;
    let active = true;
    const loadCloudData = () => {
      fetchGymTransactionsFromCloud(gymId).then((res) => {
        if (active && res?.ok && Array.isArray(res.transactions)) {
          setCloudTodayTransactions(res.transactions);
        }
      });
      setLoadingAudit(true);
      fetchAuditLogFromCloud(gymId)
        .then((res) => {
          if (active && res?.ok && Array.isArray(res.events)) {
            setCloudAuditEvents(res.events);
          }
        })
        .finally(() => {
          if (active) setLoadingAudit(false);
        });
    };
    loadCloudData();
    const timer = setInterval(loadCloudData, 25000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [gymId, isAdmin, transactions]);

  const dailyCutSummary = useMemo(() => {
    const byId = new Map();
    const todayRows = [];
    (cloudTodayTransactions || []).forEach((tx) => {
      if (!tx?.id || tx.is_cancelled === true) return;
      const dateStr = tx.created_at ? getMexicoDateString(tx.created_at) : mexicoTodayISO;
      if (dateStr !== mexicoTodayISO) return;
      byId.set(String(tx.id), {
        id: String(tx.id),
        type: String(tx.type || 'membership'),
        concept: tx.concept || 'Cobro',
        amount: Number(tx.amount) || 0,
        payment_method: tx.payment_method || 'Efectivo',
        collected_by_name: tx.collected_by_name || '',
        collected_by_role: tx.collected_by_role || '',
      });
    });

    const appendLocalTx = (t) => {
      if (!t?.id || t.anulada) return;
      const dateStr = t.fecha || (t.updated_at ? getMexicoDateString(t.updated_at) : mexicoTodayISO);
      if (dateStr !== mexicoTodayISO) return;
      const key = String(t.id);
      if (!byId.has(key)) {
        byId.set(key, {
          id: key,
          type: t.origen === 'Mostrador' ? 'pos' : 'membership',
          concept: t.concepto || 'Cobro',
          amount: Number(t.montoMXN) || 0,
          payment_method: t.metodo || 'Efectivo',
          collected_by_name: t.trabajadorNombre || activeUser?.nombre || '',
          collected_by_role: t.trabajadorRol || activeUser?.rol || '',
        });
      }
    };

    (transactions || []).forEach(appendLocalTx);
    (shiftHistory || []).forEach((cut) => {
      const cutDate = cut.fechaISO || String(cut.fecha || '').match(/(\d{4}-\d{2}-\d{2})/)?.[1] || '';
      if (cutDate !== mexicoTodayISO) return;
      if (Array.isArray(cut.detalles) && cut.detalles.length > 0) {
        cut.detalles.forEach((d) => {
          if (d?.tipo !== 'gasto') appendLocalTx(d);
        });
      }
    });

    byId.forEach((v) => todayRows.push(v));

    let cashTotal = 0;
    let transferTotal = 0;
    let cardTotal = 0;
    let membershipTotal = 0;
    let posTotal = 0;
    todayRows.forEach((r) => {
      const m = String(r.payment_method || '').toLowerCase();
      if (m.includes('transfer')) transferTotal += r.amount;
      else if (m.includes('tarj') || m.includes('card')) cardTotal += r.amount;
      else cashTotal += r.amount;
      if (r.type === 'pos') posTotal += r.amount;
      else membershipTotal += r.amount;
    });

    const cashExpensesToday = [...(expenses || []), ...(gymExpenses || [])]
      .filter((e) => {
        const d = e.fecha || e.expense_date || (e.created_at ? getMexicoDateString(e.created_at) : mexicoTodayISO);
        return (
          d === mexicoTodayISO &&
          (e.payment_method ? e.payment_method === 'efectivo_caja' : (e.metodo || 'Efectivo') === 'Efectivo')
        );
      })
      .reduce((s, e) => s + (Number(e.montoMXN ?? e.amount) || 0), 0);

    return {
      total: cashTotal + transferTotal + cardTotal,
      cashTotal,
      cashNetDrawer: Math.max(0, cashTotal - cashExpensesToday),
      cashExpensesToday,
      transferTotal,
      cardTotal,
      membershipTotal,
      posTotal,
      count: todayRows.length,
      recentCollectors: todayRows.slice(0, 5),
    };
  }, [cloudTodayTransactions, transactions, shiftHistory, expenses, gymExpenses, mexicoTodayISO, activeUser?.nombre, activeUser?.rol]);

  const mergedAuditEvents = useMemo(() => {
    const byKey = new Map();
    const localBackup = loadLocalAuditBackup(gymId);
    const pushItem = (ev) => {
      if (!ev) return;
      const key = String(ev.id || `${ev.created_at || ev.hora}-${ev.accion}-${ev.actor}`);
      if (!byKey.has(key)) {
        const evParts = ev.created_at ? getMexicoDateTimeParts(ev.created_at) : { fecha: '', hora: '' };
        byKey.set(key, {
          id: key,
          actor: ev.actor || 'Recepción',
          role: ev.role || 'Staff',
          accion: ev.accion || 'MOVIMIENTO',
          detalle: ev.detalle || '',
          device: ev.device || 'PC',
          ip: ev.ip || 'Offline / Local',
          hora: ev.hora || evParts.hora,
          fecha: ev.fecha || evParts.fecha,
          created_at: ev.created_at || '',
        });
      }
    };
    (cloudAuditEvents || []).forEach(pushItem);
    (auditTrail || []).forEach(pushItem);
    (localBackup || []).forEach(pushItem);
    return Array.from(byKey.values())
      .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
      .slice(0, 80);
  }, [cloudAuditEvents, auditTrail, gymId]);

  const today = mexicoTodayISO || toISODate();
  const yesterday = addDaysISO(today, -1);
  const twoDaysAgo = addDaysISO(today, -2);
  const currentMonthPrefix = today.slice(0, 7);
  const [mxYearNum, mxMonthNum, mxDayNum] = today.split('-').map((n) => Number(n) || 1);
  const prevYearNum = mxMonthNum === 1 ? mxYearNum - 1 : mxYearNum;
  const prevMonthNum = mxMonthNum === 1 ? 12 : mxMonthNum - 1;
  const prevMonthPrefix = `${prevYearNum}-${String(prevMonthNum).padStart(2, '0')}`;

  const currentDayOfMonth = mxDayNum;
  const totalDaysInMonth = new Date(Date.UTC(mxYearNum, mxMonthNum, 0)).getUTCDate();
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
      const dateStr = log.fecha
        ? String(log.fecha).slice(0, 10)
        : log.timestamp
        ? getMexicoDateTimeParts(log.timestamp).fecha
        : today;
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
          rawCut: cut,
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
    <div className="w-full max-w-full overflow-x-clip space-y-5 text-zinc-900">
      {/* Header */}
      <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-lg sm:text-xl font-black text-zinc-900">
            Gráficas Analíticas y Cortes de Caja
          </h1>
          <p className="text-xs sm:text-sm text-zinc-600 mt-0.5">
            Corte global del día, estado de resultados, historial de cortes y auditoría de movimientos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
          <button
            type="button"
            onClick={() => exportMembersToCSV(retentionStats.enriched)}
            className="whitespace-nowrap inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-xs font-bold text-zinc-900 hover:border-zinc-950 transition cursor-pointer"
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

      {/* Barra de 4 Sub-Pestañas */}
      <nav
        aria-label="Vistas de Reportes y Cortes"
        className="flex items-center gap-2 overflow-x-auto pb-1 [&::-webkit-scrollbar]:hidden"
      >
        {[
          { id: 'resumen', label: 'Resumen y Analítica', icon: BarChart3 },
          { id: 'pnl', label: 'Estado de Resultados (P&L)', icon: TrendingUp },
          { id: 'cortes', label: 'Cortes de Caja', icon: Printer },
          { id: 'asistencias', label: 'Asistencias', icon: UserCheck },
          { id: 'calendario', label: 'Calendario y Auditoría', icon: CalendarDays },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeReportTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveReportTab(tab.id)}
              className={`shrink-0 inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-bold transition cursor-pointer ${
                isActive
                  ? 'border-[#E10600] bg-[#E10600] text-white shadow-sm'
                  : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400 hover:text-zinc-900'
              }`}
            >
              <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-white' : 'text-zinc-500'}`} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* SUB-PESTAÑA 1: RESUMEN Y ANALÍTICA */}
      {activeReportTab === 'resumen' && (
        <>
          {/* Resumen Global del Día (Todos los Turnos de Hoy — Exclusivo Admin) */}
          {isAdmin && (
            <section className="w-full rounded-2xl border border-amber-500/40 bg-[#09090B] p-4 sm:p-5 shadow-sm space-y-3 text-white">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[10px] font-black uppercase tracking-wider text-amber-400">
                    Resumen Global del Día (Todos los turnos de hoy · {mexicoTodayISO})
                  </div>
                  <h2 className="text-sm sm:text-base font-black text-white">
                    Corte Global del Día · Efectivo vs. Transferencia
                  </h2>
                </div>
                <span className="rounded-full border border-amber-500/40 bg-[#141417] px-3 py-1 font-mono text-xs font-extrabold text-amber-300">
                  {dailyCutSummary.count} cobro{dailyCutSummary.count === 1 ? '' : 's'} hoy · Total {formatMXN(dailyCutSummary.total)}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-xl border border-emerald-500/35 bg-[#121215] p-3">
                  <div className="text-[10px] font-extrabold uppercase text-emerald-400">Efectivo Hoy</div>
                  <div className="font-mono text-lg sm:text-xl font-black text-white mt-0.5">
                    {formatMXN(dailyCutSummary.cashTotal)}
                  </div>
                  <div className="text-[10px] text-emerald-400 font-mono">
                    Neto caja: {formatMXN(dailyCutSummary.cashNetDrawer)}
                  </div>
                </div>
                <div className="rounded-xl border border-sky-500/35 bg-[#121215] p-3">
                  <div className="text-[10px] font-extrabold uppercase text-sky-400">Transferencia Hoy</div>
                  <div className="font-mono text-lg sm:text-xl font-black text-white mt-0.5">
                    {formatMXN(dailyCutSummary.transferTotal)}
                  </div>
                  <div className="text-[10px] text-zinc-400 font-mono">
                    Banco / SPEI directo
                  </div>
                </div>
                <div className="rounded-xl border border-zinc-800 bg-[#121215] p-3">
                  <div className="text-[10px] font-extrabold uppercase text-zinc-400">Membresías</div>
                  <div className="font-mono text-lg sm:text-xl font-black text-white mt-0.5">
                    {formatMXN(dailyCutSummary.membershipTotal)}
                  </div>
                  <div className="text-[10px] text-zinc-400 font-mono">
                    Tarjeta: {formatMXN(dailyCutSummary.cardTotal)}
                  </div>
                </div>
                <div className="rounded-xl border border-zinc-800 bg-[#121215] p-3">
                  <div className="text-[10px] font-extrabold uppercase text-zinc-400">POS / Tienda</div>
                  <div className="font-mono text-lg sm:text-xl font-black text-white mt-0.5">
                    {formatMXN(dailyCutSummary.posTotal)}
                  </div>
                  <div className="text-[10px] text-zinc-400 font-mono">
                    Gastos efec.: -{formatMXN(dailyCutSummary.cashExpensesToday)}
                  </div>
                </div>
              </div>

              {dailyCutSummary.recentCollectors.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-300">
                  <span className="font-bold text-amber-300">Últimos cobros de hoy:</span>
                  {dailyCutSummary.recentCollectors.map((r) => (
                    <span
                      key={`cut-rec-${r.id}`}
                      className="rounded-lg border border-zinc-800 bg-[#141417] px-2 py-0.5 font-mono text-zinc-200"
                    >
                      {r.concept.slice(0, 26)} ({formatMXN(r.amount)} · {r.payment_method}
                      {r.collected_by_name ? ` · ${r.collected_by_name}` : ''})
                    </span>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* 4 Protagonist Top KPI Cards */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm space-y-2">
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-zinc-600">
                <span>NETO DEL MES (CAJA)</span>
                <TrendingUp className="h-4 w-4 text-emerald-600 shrink-0" />
              </div>
              <div className="font-mono text-2xl sm:text-3xl font-black text-zinc-900 tracking-tight leading-none">
                {formatMXN(monthlyRevenueMXN)} <span className="text-xs font-bold text-zinc-500">MXN</span>
              </div>
              <div className="text-[11px] font-medium text-zinc-500">
                Ingresos menos gastos del mes
              </div>
              <div className="inline-flex items-center rounded-md bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                Día {currentDayOfMonth} de {totalDaysInMonth} · Faltan {remainingDaysInMonth} días
              </div>
            </div>

            <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm space-y-2.5">
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-zinc-600">
                <span>Socios activos</span>
                <Users className="h-4 w-4 text-sky-600 shrink-0" />
              </div>
              <div className="flex items-baseline gap-2 leading-none">
                <span className="font-mono text-2xl sm:text-3xl font-black text-emerald-700">
                  {retentionStats.active}
                </span>
                <span className="text-xs font-bold text-zinc-600">
                  de {retentionStats.total} ({retentionStats.rate}%)
                </span>
              </div>
              <div className="text-xs font-semibold text-zinc-600">
                {retentionStats.expired} con membresía vencida
              </div>
            </div>

            <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm space-y-2.5">
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-zinc-600">
                <span>Producto más vendido</span>
                <Award className="h-4 w-4 text-amber-600 shrink-0" />
              </div>
              <div
                className="text-xl sm:text-2xl font-black text-zinc-900 truncate leading-tight"
                title={topProductStats.name}
              >
                {topProductStats.name}
              </div>
              <div className="text-xs font-semibold text-zinc-600">
                {topProductStats.qty > 0 ? `${topProductStats.qty} unidades vendidas` : 'Sin ventas aún'}
              </div>
            </div>

            <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm space-y-2.5">
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-zinc-600">
                <span>Asistencia registrada</span>
                <UserCheck className="h-4 w-4 text-violet-600 shrink-0" />
              </div>
              <div className="font-mono text-2xl sm:text-3xl font-black text-zinc-900 tracking-tight leading-none">
                {periodAttendancesCount}
              </div>
              <div className="text-xs font-semibold text-zinc-600">
                {periodFilter === 'este_mes'
                  ? 'Entradas en este mes'
                  : periodFilter === 'mes_pasado'
                  ? 'Entradas del mes pasado'
                  : 'Accesos autorizados en sistema'}
              </div>
            </div>
          </section>

          {/* Monthly Bar Chart */}
          <RevenueMembersChart
            transactions={transactions}
            shiftHistory={shiftHistory}
            theme={theme}
          />

          {/* Comparativo de Ingresos por Turno y Método de Pago */}
          <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 pb-3">
              <div>
                <h2 className="text-sm font-black uppercase tracking-wider text-zinc-900">
                  Desglose por Turno y Método de Pago
                </h2>
                <p className="text-xs text-zinc-600 mt-0.5">
                  Consulta el comportamiento en pesos ($ MXN) según turno laboral y forma de cobro.
                </p>
              </div>
              <select
                aria-label="Seleccionar mes para comparativo"
                value={comparisonMonth}
                onChange={(e) => setComparisonMonth(e.target.value)}
                className="rounded-xl border border-zinc-300 bg-white px-3 py-1.5 text-xs font-bold text-zinc-900 cursor-pointer focus:border-[#E10600] focus:outline-none"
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
              <div className="rounded-xl border border-zinc-200 bg-slate-50 p-4 space-y-3">
                <div className="text-xs font-extrabold uppercase tracking-wider text-zinc-600">
                  Ingresos por turno ($ MXN)
                </div>
                {['Matutino', 'Vespertino', 'Nocturno'].map((sh) => {
                  const val = comparisonStats.byShift[sh] || 0;
                  const pct = Math.round((val / comparisonStats.maxShift) * 100);
                  return (
                    <div key={sh} className="space-y-1.5">
                      <div className="flex justify-between text-xs font-semibold text-zinc-700">
                        <span>Turno {sh}</span>
                        <span className="font-mono font-bold text-zinc-900">{formatMXN(val)} MXN</span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-zinc-200 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{ width: `${pct}%`, backgroundColor: '#E10600' }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="rounded-xl border border-zinc-200 bg-slate-50 p-4 space-y-3">
                <div className="text-xs font-extrabold uppercase tracking-wider text-zinc-600">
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
                      <div className="flex justify-between text-xs font-semibold text-zinc-700">
                        <span>{key}</span>
                        <span className="font-mono font-bold text-zinc-900">
                          {formatMXN(val)} MXN ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-zinc-200 overflow-hidden">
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
            <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-zinc-600 flex items-center gap-1.5">
                  <BarChart3 className="h-4 w-4 text-[#E10600]" /> Ingresos por categoría
                </h2>
                <span className="font-mono text-[11px] font-bold text-zinc-500">$ MXN</span>
              </div>
              <div className="space-y-3.5">
                <div>
                  <div className="flex justify-between text-xs font-semibold mb-1.5">
                    <span className="inline-flex items-center gap-1.5 text-zinc-900">
                      <span className="h-2.5 w-2.5 rounded-sm bg-[#E10600]" />
                      Ingresos por mensualidades
                    </span>
                    <span className="font-mono font-bold text-zinc-900">
                      {formatMXN(categoryStats.membTotal)} MXN · {categoryStats.membPct}%
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-zinc-200 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${categoryStats.membPct}%`, backgroundColor: '#E10600' }}
                    />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between text-xs font-semibold mb-1.5">
                    <span className="inline-flex items-center gap-1.5 text-zinc-900">
                      <span className="h-2.5 w-2.5 rounded-sm bg-sky-500" />
                      Productos de tienda / caja
                    </span>
                    <span className="font-mono font-bold text-zinc-900">
                      {formatMXN(categoryStats.posTotal)} MXN · {categoryStats.posPct}%
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-zinc-200 overflow-hidden">
                    <div
                      className="h-full bg-sky-500 rounded-full transition-all"
                      style={{ width: `${categoryStats.posPct}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Card 2: Horas pico de asistencia por huella */}
            <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm space-y-3.5">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-zinc-600 flex items-center gap-1.5">
                <Clock className="h-4 w-4 text-sky-600" /> Horas pico (Huella)
              </h2>
              {peakHours.items.length === 0 ? (
                <p className="text-xs text-zinc-500 py-3">Sin registros de entradas todavía.</p>
              ) : (
                <div className="space-y-2.5">
                  {peakHours.items.map((item, idx) => (
                    <div key={item.label} className="flex items-center gap-2.5 text-xs">
                      <span className="font-mono font-bold w-12 text-zinc-900">{item.label}</span>
                      <div className="flex-1 h-2.5 rounded-full bg-zinc-200 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${Math.round((item.count / peakHours.maxCount) * 100)}%`,
                            backgroundColor: idx === 0 ? '#E10600' : '#52525B',
                          }}
                        />
                      </div>
                      <span className="font-mono text-[11px] font-bold text-zinc-700 w-14 text-right">
                        {item.count} ent.
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Card 3: Retención / Vencidos */}
            <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm flex flex-col justify-between space-y-3">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-zinc-600 flex items-center gap-1.5">
                <Users className="h-4 w-4 text-emerald-600" /> Tasa de retención
              </h2>
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-mono text-3xl font-black text-zinc-900 leading-none">
                  {retentionStats.rate}%
                </span>
                <span className="text-xs font-semibold text-zinc-600">
                  <strong className="text-emerald-700">{retentionStats.active}</strong> al día ·{' '}
                  <strong className="text-[#E10600]">{retentionStats.expired}</strong> vencidos
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-red-100 overflow-hidden">
                <div
                  className="h-full bg-emerald-500 rounded-full transition-all"
                  style={{ width: `${retentionStats.rate}%` }}
                />
              </div>
            </div>
          </section>
        </>
      )}

      {/* SUB-PESTAÑA 2: ESTADO DE RESULTADOS (P&L) */}
      {activeReportTab === 'pnl' && (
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
      )}

      {/* SUB-PESTAÑA 3: CORTES DE CAJA */}
      {activeReportTab === 'cortes' && (
        <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 pb-4">
            <div>
              <h2 className="text-base sm:text-lg font-black text-zinc-900">
                Historial Filtrable de Cortes de Caja
              </h2>
              <p className="text-xs text-zinc-600 mt-0.5">
                Ordenado de la fecha más reciente a la más antigua. Filtra por fecha, operador o periodo.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className="rounded-xl border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-mono text-zinc-900 focus:border-[#E10600] focus:outline-none"
              />
              <select
                value={workerFilter}
                onChange={(e) => setWorkerFilter(e.target.value)}
                className="rounded-xl border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-900 cursor-pointer focus:border-[#E10600] focus:outline-none"
              >
                {workerOptions.map((w) => (
                  <option key={w} value={w}>
                    {w === 'Todos' ? 'Todos los operadores' : w}
                  </option>
                ))}
              </select>
              <div className="inline-flex rounded-xl border border-zinc-300 bg-slate-50 p-0.5">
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
                        : 'text-zinc-600 hover:text-zinc-900'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Grid Uniforme de 3 Columnas */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-stretch">
            {dailyRows.map((row) => {
              const isSelected = expandedCorteId === row.id;
              const detailCount = row.detalles.length || row.movimientosCount || 0;
              return (
                <div
                  key={`cut-card-${row.id}`}
                  className={`h-full flex flex-col justify-between rounded-2xl border p-4 sm:p-5 gap-4 transition ${
                    isSelected
                      ? 'border-[#E10600] bg-red-50/60 ring-1 ring-[#E10600]/40'
                      : row.isOpen
                      ? 'border-zinc-300 bg-slate-50'
                      : 'border-zinc-200 bg-slate-50'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-xl font-black tracking-tight text-zinc-900 capitalize leading-tight">
                            {formatLargeCutDate(row.fechaISO)}
                          </h3>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase shrink-0 ${
                              row.isOpen
                                ? 'bg-[#E10600] text-white'
                                : 'bg-white text-zinc-700 border border-zinc-300'
                            }`}
                          >
                            {row.dayBadge}
                          </span>
                        </div>
                        <div className="text-xs font-semibold text-zinc-600 mt-1.5 truncate">
                          {row.turno} · {row.horaLabel} · {row.trabajadorNombre}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                          Neto MXN
                        </div>
                        <span className="font-mono text-xl font-black text-zinc-900">
                          {formatMXN(row.netoMXN)}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-center rounded-xl border border-zinc-200 bg-white p-3 text-xs">
                      <div>
                        <div className="text-[10px] font-bold uppercase text-zinc-500">Membresías</div>
                        <div className="font-mono font-extrabold text-zinc-900 mt-0.5">{formatMXN(row.membresiasMXN)}</div>
                      </div>
                      <div>
                        <div className="text-[10px] font-bold uppercase text-zinc-500">Tienda / Caja</div>
                        <div className="font-mono font-extrabold text-sky-700 mt-0.5">{formatMXN(row.mostradorMXN)}</div>
                      </div>
                      <div>
                        <div className="text-[10px] font-bold uppercase text-zinc-500">Gastos</div>
                        <div className="font-mono font-extrabold text-[#E10600] mt-0.5">-{formatMXN(row.gastosMXN)}</div>
                      </div>
                    </div>
                  </div>

                  <div className="mt-auto space-y-2">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setExpandedCorteId((prev) => (prev === row.id ? null : row.id));
                      }}
                      className={`w-full rounded-xl border px-3 py-2 text-xs font-bold transition cursor-pointer ${
                        isSelected
                          ? 'border-[#E10600] bg-[#E10600] text-white'
                          : 'border-zinc-300 bg-white text-zinc-900 hover:border-zinc-950'
                      }`}
                    >
                      {isSelected ? 'Ocultar detalles' : `Ver detalles (${detailCount})`}
                    </button>
                    {!row.isOpen && (
                      <div className="grid grid-cols-2 gap-2">
                        <a
                          href={buildShiftCutWhatsappUrl(row.rawCut || row, gymConfig)}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-zinc-900 hover:border-emerald-600 transition"
                        >
                          <MessageCircle className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                          <span>Enviar por WhatsApp</span>
                        </a>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            printThermalTicket(
                              buildThermalCorteTicketPayload(row.rawCut || row, gymConfig),
                              gymConfig?.hardwareConfig?.printer
                            );
                          }}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-zinc-900 hover:border-zinc-950 cursor-pointer"
                        >
                          <Printer className="h-3.5 w-3.5 shrink-0 text-zinc-600" />
                          <span>Reimprimir</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* SUB-PESTAÑA 4: CALENDARIO Y AUDITORÍA */}
      {activeReportTab === 'calendario' && (
        <div className="space-y-5">
          {/* Calendario Mensual de Renovaciones e Ingresos (Solo Admin en Reportes) */}
          <div className="w-full">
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

          {/* Historial de Cambios y Dispositivos (Auditoría — Solo Admin) */}
          {isAdmin && (
            <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 pb-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-[#E10600] shrink-0" />
                  <div>
                    <h2 className="text-base font-black text-zinc-900">
                      Historial de Cambios y Dispositivos (Auditoría)
                    </h2>
                    <p className="text-xs text-zinc-600">
                      Registro de acciones en recepción/admin con operador, rol, dispositivo e IP de sesión.
                    </p>
                  </div>
                </div>
                <span className="rounded-full border border-zinc-200 bg-slate-50 px-3 py-1 font-mono text-xs font-bold text-zinc-700">
                  {loadingAudit ? 'Actualizando...' : `${mergedAuditEvents.length} evento(s)`}
                </span>
              </div>

              {mergedAuditEvents.length === 0 ? (
                <p className="text-xs text-zinc-500 py-6 text-center rounded-xl border border-zinc-200 bg-slate-50">
                  Aún no hay eventos de auditoría registrados en esta sesión o sucursal.
                </p>
              ) : (
                <>
                  <div className="md:hidden space-y-2.5 max-h-96 overflow-y-auto">
                    {mergedAuditEvents.map((ev) => {
                      const isMob = /Móvil|Android|iOS/i.test(String(ev.device || ''));
                      return (
                        <div
                          key={`aud-mob-${ev.id}`}
                          className="rounded-xl border border-zinc-200 bg-slate-50 p-3.5 space-y-1.5 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="rounded-md bg-zinc-950 px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                              {ev.accion}
                            </span>
                            <span className="font-mono text-[11px] text-zinc-600">
                              {ev.fecha ? `${ev.fecha} · ` : ''}{ev.hora}
                            </span>
                          </div>
                          <div className="font-semibold text-zinc-900">{ev.detalle || '—'}</div>
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-600 pt-1 border-t border-zinc-200">
                            <span>
                              <strong className="text-zinc-900">{ev.actor}</strong> ({ev.role})
                            </span>
                            <span className="inline-flex items-center gap-1 font-mono">
                              {isMob ? <Smartphone className="h-3 w-3" /> : <Laptop className="h-3 w-3" />}
                              {ev.device} · {ev.ip}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="hidden md:block w-full overflow-x-auto rounded-xl border border-zinc-200 max-h-96 overflow-y-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-zinc-200 bg-slate-100 text-[11px] font-bold uppercase text-zinc-600">
                          <th className="py-2 px-3">Fecha / Hora</th>
                          <th className="py-2 px-3">Operador</th>
                          <th className="py-2 px-3">Acción y Detalle</th>
                          <th className="py-2 px-3">Dispositivo</th>
                          <th className="py-2 px-3 text-right">IP Sesión</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-200 bg-white">
                        {mergedAuditEvents.map((ev) => {
                          const isMob = /Móvil|Android|iOS/i.test(String(ev.device || ''));
                          return (
                            <tr key={`aud-${ev.id}`} className="hover:bg-slate-50">
                              <td className="py-2 px-3 font-mono text-zinc-600 whitespace-nowrap">
                                {ev.fecha ? `${ev.fecha} · ` : ''}{ev.hora}
                              </td>
                              <td className="py-2 px-3 whitespace-nowrap">
                                <div className="font-bold text-zinc-900">{ev.actor}</div>
                                <div className="text-[10px] font-semibold uppercase text-zinc-500">{ev.role}</div>
                              </td>
                              <td className="py-2 px-3">
                                <span className="inline-block rounded bg-zinc-950 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white mr-1.5">
                                  {ev.accion}
                                </span>
                                <span className="text-zinc-800">{ev.detalle || '—'}</span>
                              </td>
                              <td className="py-2 px-3 text-zinc-700 whitespace-nowrap">
                                <span className="inline-flex items-center gap-1.5">
                                  {isMob ? (
                                    <Smartphone className="h-3.5 w-3.5 text-zinc-500 shrink-0" />
                                  ) : (
                                    <Laptop className="h-3.5 w-3.5 text-zinc-500 shrink-0" />
                                  )}
                                  <span>{ev.device}</span>
                                </span>
                              </td>
                              <td className="py-2 px-3 text-right font-mono text-zinc-600 whitespace-nowrap">
                                {ev.ip}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </section>
          )}
        </div>
      )}

      {/* SUB-PESTAÑA 4: ASISTENCIAS (HISTORIAL COMPLETO DE ENTRADAS Y SALIDAS) */}
      {activeReportTab === 'asistencias' && (() => {
        const weekCutoffISO = addDaysISO(mexicoTodayISO, -6);
        const queryClean = String(attendanceQuery || '').trim().toLowerCase();
        const normalizedLogs = (Array.isArray(accessLogs) ? accessLogs : [])
          .map((log, idx) => {
            const fechaISO =
              toISODate(log?.fechaISO || log?.created_at || log?.timestamp) ||
              (log?.fecha && /^\d{4}-\d{2}-\d{2}/.test(String(log.fecha))
                ? String(log.fecha).slice(0, 10)
                : '');
            const horaText =
              log?.hora ||
              (log?.created_at ? getMexicoDateTimeParts(log.created_at).hora : '') ||
              '—';
            const memberName =
              log?.memberName ||
              log?.nombre ||
              log?.member_name ||
              membersById.get(String(log?.memberId || log?.member_id || ''))?.nombre ||
              'Socio';
            const methodStr = String(log?.metodo || log?.method || 'Acceso').trim();
            const detailStr = String(log?.motivo || log?.reason || log?.detail || '').trim();
            const isAllowed = log?.allowed !== false && log?.permitido !== false;
            return {
              id: log?.id || `att-${idx}`,
              memberId: log?.memberId || log?.member_id || '',
              memberName,
              fechaISO,
              horaText,
              methodStr,
              detailStr,
              isAllowed,
            };
          })
          .sort((a, b) =>
            `${b.fechaISO || ''} ${b.horaText || ''}`.localeCompare(
              `${a.fechaISO || ''} ${a.horaText || ''}`
            )
          );

        const todayLogs = normalizedLogs.filter((l) => l.fechaISO === mexicoTodayISO);
        const todayAllowed = todayLogs.filter((l) => l.isAllowed).length;
        const todayDenied = todayLogs.filter((l) => !l.isAllowed).length;

        const filteredLogs = normalizedLogs.filter((l) => {
          if (attendanceDayFilter === 'hoy' && l.fechaISO !== mexicoTodayISO) return false;
          if (
            attendanceDayFilter === 'semana' &&
            l.fechaISO &&
            weekCutoffISO &&
            l.fechaISO < weekCutoffISO
          ) {
            return false;
          }
          if (attendanceStatusFilter === 'allowed' && !l.isAllowed) return false;
          if (attendanceStatusFilter === 'denied' && l.isAllowed) return false;
          if (queryClean) {
            const haystack = `${l.memberName} ${l.methodStr} ${l.detailStr}`.toLowerCase();
            if (!haystack.includes(queryClean)) return false;
          }
          return true;
        });

        return (
          <section className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-sm space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h2 className="text-base sm:text-lg font-black text-zinc-900 flex items-center gap-2">
                  <UserCheck className="h-4 w-4 text-[#E10600]" />
                  <span>Historial Completo de Asistencias</span>
                </h2>
                <p className="text-xs text-zinc-600 mt-0.5">
                  Entradas por huella, recepción manual y eventos de acceso registrados en el gimnasio.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-full border border-zinc-200 bg-slate-50 px-3 py-1 font-bold text-zinc-800">
                  Hoy: {todayLogs.length} eventos
                </span>
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 font-bold text-emerald-800">
                  {todayAllowed} permitidos
                </span>
                {todayDenied > 0 && (
                  <span className="rounded-full border border-red-200 bg-red-50 px-3 py-1 font-bold text-red-700">
                    {todayDenied} denegados
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
              <div className="md:col-span-5">
                <input
                  type="text"
                  value={attendanceQuery}
                  onChange={(e) => setAttendanceQuery(e.target.value)}
                  placeholder="Buscar socio, método o detalle..."
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-semibold text-zinc-900 placeholder-zinc-400 focus:border-[#E10600] focus:outline-none"
                />
              </div>

              <div className="md:col-span-4 flex flex-wrap gap-1">
                {[
                  { id: 'hoy', label: 'Hoy' },
                  { id: 'semana', label: 'Últimos 7 días' },
                  { id: 'todas', label: 'Historial completo' },
                ].map((opt) => (
                  <button
                    key={`att-day-${opt.id}`}
                    type="button"
                    onClick={() => setAttendanceDayFilter(opt.id)}
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold cursor-pointer ${
                      attendanceDayFilter === opt.id
                        ? 'border-zinc-950 bg-zinc-950 text-white'
                        : 'border-zinc-200 bg-slate-50 text-zinc-700 hover:border-zinc-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="md:col-span-3 flex flex-wrap gap-1 md:justify-end">
                {[
                  { id: 'all', label: 'Todos' },
                  { id: 'allowed', label: 'Permitidos' },
                  { id: 'denied', label: 'Denegados' },
                ].map((st) => (
                  <button
                    key={`att-st-${st.id}`}
                    type="button"
                    onClick={() => setAttendanceStatusFilter(st.id)}
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold cursor-pointer ${
                      attendanceStatusFilter === st.id
                        ? 'border-[#E10600] bg-[#E10600] text-white'
                        : 'border-zinc-200 bg-slate-50 text-zinc-700 hover:border-zinc-400'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredLogs.length === 0 ? (
              <div className="rounded-xl border border-dashed border-zinc-200 bg-slate-50 px-4 py-8 text-center text-xs text-zinc-500">
                No hay registros de asistencia que coincidan con el filtro actual.
              </div>
            ) : (
              <div className="space-y-1.5 max-h-[540px] overflow-y-auto pr-1">
                {filteredLogs.slice(0, 150).map((log) => (
                  <div
                    key={`rep-att-${log.id}`}
                    className="rounded-xl border border-zinc-200 bg-slate-50 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-black text-zinc-900">{log.memberName}</span>
                        <span className="font-mono text-[11px] text-zinc-500">
                          {log.fechaISO ? `${log.fechaISO} · ` : ''}
                          {log.horaText}
                        </span>
                      </div>
                      <div className="text-[11px] text-zinc-600 mt-0.5">
                        {log.methodStr}
                        {log.detailStr ? ` · ${log.detailStr}` : ''}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${
                          log.isAllowed
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                            : 'border-red-300 bg-red-50 text-red-700'
                        }`}
                      >
                        {log.isAllowed ? 'Permitido' : 'Denegado'}
                      </span>
                      {!log.isAllowed && log.memberId && onQuickChargeMember && (
                        <button
                          type="button"
                          onClick={() => {
                            const mObj = membersById.get(String(log.memberId));
                            if (mObj) onQuickChargeMember(mObj);
                          }}
                          className="rounded-lg bg-zinc-950 px-2.5 py-1 text-[10px] font-black text-white hover:bg-zinc-800 cursor-pointer"
                        >
                          Cobrar
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        );
      })()}

      {/* Modal Limpio de Detalles del Corte */}
      {(() => {
        const selectedCorte = dailyRows.find((r) => r.id === expandedCorteId);
        if (!selectedCorte) return null;
        const selectedDetalles = Array.isArray(selectedCorte?.detalles) ? selectedCorte.detalles : [];
        const mm = selectedCorte.porMetodo || resolveCutMethodMap(selectedCorte);
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Detalles del corte ${formatLargeCutDate(selectedCorte.fechaISO)}`}
            onClick={() => setExpandedCorteId(null)}
            className="fixed inset-0 z-[9998] flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl rounded-2xl border border-zinc-200 bg-white text-zinc-900 shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
            >
              <div className="flex items-start justify-between gap-3 border-b border-zinc-200 bg-zinc-950 px-5 py-4 text-white">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg sm:text-xl font-black capitalize">
                      {formatLargeCutDate(selectedCorte.fechaISO)}
                    </h3>
                    <span className="rounded-full bg-zinc-800 border border-zinc-700 px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-zinc-200">
                      {selectedCorte.dayBadge}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-300 mt-0.5">
                    {selectedCorte.turno} · {selectedCorte.horaLabel} · {selectedCorte.trabajadorNombre}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setExpandedCorteId(null)}
                  className="rounded-lg bg-zinc-800 p-1.5 text-zinc-200 hover:bg-zinc-700 hover:text-white cursor-pointer"
                  aria-label="Cerrar detalles del corte"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="p-5 space-y-4 overflow-y-auto">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
                  <div className="rounded-xl border border-zinc-200 bg-slate-50 p-2.5">
                    <div className="text-[10px] font-bold uppercase text-zinc-600">Membresías</div>
                    <div className="font-mono text-sm font-extrabold text-zinc-900 mt-0.5">
                      {formatMXN(selectedCorte.membresiasMXN)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-zinc-200 bg-slate-50 p-2.5">
                    <div className="text-[10px] font-bold uppercase text-zinc-600">Mostrador</div>
                    <div className="font-mono text-sm font-extrabold text-zinc-900 mt-0.5">
                      {formatMXN(selectedCorte.mostradorMXN)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-red-200 bg-red-50 p-2.5">
                    <div className="text-[10px] font-bold uppercase text-red-700">Gastos</div>
                    <div className="font-mono text-sm font-extrabold text-red-700 mt-0.5">
                      -{formatMXN(selectedCorte.gastosMXN)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-zinc-950 bg-zinc-950 p-2.5 text-white">
                    <div className="text-[10px] font-bold uppercase text-zinc-300">Neto Total</div>
                    <div className="font-mono text-sm font-black text-white mt-0.5">
                      {formatMXN(selectedCorte.netoMXN)}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-slate-50 px-3.5 py-2 text-xs">
                  <span className="font-bold text-zinc-600">Desglose por método:</span>
                  <div className="flex flex-wrap items-center gap-3 font-mono font-bold text-zinc-900">
                    <span>Efec: {formatMXN(mm.Efectivo || 0)}</span>
                    <span>Transf: {formatMXN(mm.Transferencia || 0)}</span>
                    <span>Tarj: {formatMXN(mm.Tarjeta || 0)}</span>
                  </div>
                </div>

                <div className="space-y-2">
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-zinc-600">
                    Movimientos registrados ({selectedDetalles.length})
                  </h4>
                  {selectedDetalles.length === 0 ? (
                    <p className="rounded-xl border border-zinc-200 bg-slate-50 py-6 text-center text-xs text-zinc-500">
                      Sin movimientos detallados para este corte.
                    </p>
                  ) : (
                    <div className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 bg-white overflow-hidden">
                      {selectedDetalles.map((d, dIdx) => (
                        <div
                          key={`modal-det-${d.id || dIdx}`}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div
                              className={
                                d.anulada
                                  ? 'line-through text-zinc-500'
                                  : 'font-semibold text-zinc-900 truncate'
                              }
                            >
                              {d.concepto}
                            </div>
                            <div className="text-[11px] text-zinc-600">
                              {d.hora} · {d.origen} · {d.metodo}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {selectedCorte.isOpen && d.canVoid && onCancelPosSale && (
                              <button
                                type="button"
                                onClick={() => onCancelPosSale(d.id)}
                                className="rounded border border-zinc-300 bg-white px-2 py-0.5 text-[10px] font-bold text-zinc-800 hover:border-zinc-950 cursor-pointer"
                              >
                                Anular
                              </button>
                            )}
                            <span
                              className={`font-mono font-bold ${
                                d.tipo === 'gasto' ? 'text-[#E10600]' : 'text-zinc-900'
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

              <div className="border-t border-zinc-200 bg-slate-50 px-5 py-3 flex flex-wrap items-center justify-between gap-2">
                {!selectedCorte.isOpen ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={buildShiftCutWhatsappUrl(selectedCorte.rawCut || selectedCorte, gymConfig)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-extrabold text-zinc-900 hover:border-emerald-600 transition"
                    >
                      <MessageCircle className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      <span>Enviar por WhatsApp</span>
                    </a>
                    <button
                      type="button"
                      onClick={() =>
                        printThermalTicket(
                          buildThermalCorteTicketPayload(
                            selectedCorte.rawCut || selectedCorte,
                            gymConfig
                          ),
                          gymConfig?.hardwareConfig?.printer
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-extrabold text-zinc-900 hover:border-zinc-950 cursor-pointer"
                    >
                      <Printer className="h-3.5 w-3.5 shrink-0" />
                      <span>Reimprimir</span>
                    </button>
                  </div>
                ) : (
                  <div />
                )}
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
    </div>
  );
}

import React, { useMemo, useState } from 'react';
import { formatMXN } from '../utils/storage';

const SHORT_MONTHS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const FULL_MONTHS = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

const METRICS = [
  { id: 'totales', label: 'Ingresos totales' },
  { id: 'membresias', label: 'Membresías' },
  { id: 'mostrador', label: 'Mostrador' },
];

function formatCompactMoney(val) {
  const num = Number(val) || 0;
  if (num >= 1000000) return `$${(num / 1000000).toFixed(1)}M`;
  if (num >= 1000) return `$${(num / 1000).toFixed(1)}k`;
  return `$${Math.round(num)}`;
}

function getCutMonthKey(cut) {
  if (cut?.fechaISO && /^\d{4}-\d{2}/.test(cut.fechaISO)) {
    return cut.fechaISO.slice(0, 7);
  }
  const match = String(cut?.fecha || '').match(/(\d{4}-\d{2})/);
  return match ? match[1] : null;
}

export function computeMonthlyRevenueSeries(
  transactions = [],
  shiftHistory = [],
  targetYear = new Date().getFullYear(),
  targetMonthIdx = new Date().getMonth()
) {
  const now = new Date();
  const realCurrentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const targetMonthKey = `${targetYear}-${String(targetMonthIdx + 1).padStart(2, '0')}`;

  const monthMap = new Map();
  const ensureMonth = (key, label, isTarget) => {
    if (!monthMap.has(key)) {
      monthMap.set(key, {
        key,
        label,
        isCurrent: key === realCurrentMonthKey,
        isTarget,
        membresias: 0,
        mostrador: 0,
        totales: 0,
        cortesCount: 0,
      });
    }
    return monthMap.get(key);
  };

  const months = [];
  for (let offset = 5; offset >= 0; offset -= 1) {
    const d = new Date(targetYear, targetMonthIdx - offset, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = `${SHORT_MONTHS[d.getMonth()]} ${String(d.getFullYear()).slice(-2)}`;
    months.push(ensureMonth(key, label, key === targetMonthKey));
  }

  (shiftHistory || []).forEach((cut) => {
    const key = getCutMonthKey(cut);
    if (!key || !monthMap.has(key)) return;
    const entry = monthMap.get(key);
    const mem = Number(cut.membresiasMXN) || 0;
    const pos = Number(cut.mostradorMXN) || 0;
    entry.membresias += mem;
    entry.mostrador += pos;
    entry.totales += mem + pos;
    entry.cortesCount += 1;
  });

  (transactions || []).forEach((t) => {
    if (t.anulada) return;
    const txKey = String(t.fecha || realCurrentMonthKey).slice(0, 7);
    const entry = monthMap.get(txKey) || monthMap.get(realCurrentMonthKey);
    if (!entry || !monthMap.has(txKey)) return;
    const amt = Number(t.montoMXN) || 0;
    if (t.origen === 'Mostrador') {
      entry.mostrador += amt;
    } else {
      entry.membresias += amt;
    }
    entry.totales += amt;
  });

  const prevMonth = months[months.length - 2] || {
    label: 'Mes anterior',
    totales: 0,
    membresias: 0,
    mostrador: 0,
  };
  const currMonth = months[months.length - 1] || {
    label: 'Mes consultado',
    totales: 0,
    membresias: 0,
    mostrador: 0,
  };
  const diffTotales = (currMonth.totales || 0) - (prevMonth.totales || 0);
  const diffPct =
    prevMonth.totales > 0
      ? Math.round((diffTotales / prevMonth.totales) * 100)
      : currMonth.totales > 0
      ? 100
      : 0;

  return {
    series: months,
    prevMonth,
    currMonth,
    diffTotales,
    diffPct,
  };
}

export default function RevenueMembersChart({
  transactions = [],
  shiftHistory = [],
  theme,
  compact = false,
}) {
  const now = new Date();
  const [metric, setMetric] = useState('totales');
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [selectedMonthIdx, setSelectedMonthIdx] = useState(now.getMonth());
  const [selectedKey, setSelectedKey] = useState(null);
  const [hoveredKey, setHoveredKey] = useState(null);

  const availableYears = useMemo(() => {
    const yrs = new Set([now.getFullYear(), now.getFullYear() - 1]);
    (transactions || []).forEach((t) => {
      const y = Number(String(t?.fecha || '').slice(0, 4));
      if (y >= 2020 && y <= 2100) yrs.add(y);
    });
    (shiftHistory || []).forEach((cut) => {
      const k = getCutMonthKey(cut);
      const y = Number(String(k || '').slice(0, 4));
      if (y >= 2020 && y <= 2100) yrs.add(y);
    });
    return Array.from(yrs).sort((a, b) => b - a);
  }, [transactions, shiftHistory]);

  const { series, prevMonth, currMonth } = useMemo(
    () =>
      computeMonthlyRevenueSeries(
        transactions,
        shiftHistory,
        Number(selectedYear),
        Number(selectedMonthIdx)
      ),
    [transactions, shiftHistory, selectedYear, selectedMonthIdx]
  );

  const activePoint =
    series.find((s) => s.key === hoveredKey) ||
    series.find((s) => s.key === selectedKey) ||
    currMonth;

  const prevVal = prevMonth[metric] || 0;
  const currVal = currMonth[metric] || 0;
  const diffVal = currVal - prevVal;
  const diffPct = prevVal > 0 ? Math.round((diffVal / prevVal) * 100) : currVal > 0 ? 100 : 0;

  const maxVal = Math.max(1000, ...series.map((s) => s[metric] || 0));
  const brandAccent = theme?.accentColor || 'var(--brand-accent, #E10600)';

  const chartWidth = 680;
  const chartHeight = 235;
  const padLeft = 58;
  const padRight = 22;
  const padTop = 32;
  const padBottom = 36;
  const plotW = chartWidth - padLeft - padRight;
  const plotH = chartHeight - padTop - padBottom;
  const stepX = plotW / series.length;

  return (
    <section className="rounded-2xl border border-neutral-200 bg-white p-5 sm:p-6 space-y-4 min-w-0">
      {/* Header + Month/Year Selector + Metric Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-extrabold text-neutral-950">
            Comparativo de Ingresos ({prevMonth.label} vs. {currMonth.label})
          </h2>
          <p className="text-xs sm:text-sm text-neutral-500">
            Selecciona mes y año para consultar cortes cerrados y turno en curso.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-200 bg-neutral-50 px-2.5 py-1">
            <label className="text-[11px] font-bold text-neutral-500">Mes:</label>
            <select
              aria-label="Seleccionar mes de comparativo"
              value={selectedMonthIdx}
              onChange={(e) => {
                setSelectedMonthIdx(Number(e.target.value));
                setSelectedKey(null);
              }}
              className="bg-transparent text-xs font-extrabold text-neutral-950 focus:outline-none cursor-pointer"
            >
              {FULL_MONTHS.map((mName, idx) => (
                <option key={mName} value={idx}>
                  {mName}
                </option>
              ))}
            </select>
            <span className="text-neutral-300">|</span>
            <select
              aria-label="Seleccionar año de comparativo"
              value={selectedYear}
              onChange={(e) => {
                setSelectedYear(Number(e.target.value));
                setSelectedKey(null);
              }}
              className="bg-transparent font-mono text-xs font-extrabold text-neutral-950 focus:outline-none cursor-pointer"
            >
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
          </div>

          <div className="inline-flex flex-wrap gap-1 rounded-xl border border-neutral-200 bg-neutral-100 p-1 max-w-full">
            {METRICS.map((m) => {
              const active = metric === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMetric(m.id)}
                  style={active ? theme?.buttonStyle : undefined}
                  className={`whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                    active ? '' : 'text-neutral-700 hover:text-neutral-950'
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Prominent Mes Anterior vs Mes Consultado KPI Cards */}
      {!compact && (
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4">
          <div className="text-xs font-bold uppercase tracking-wide text-neutral-500">
            Mes anterior ({prevMonth.label})
          </div>
          <div className="font-mono text-2xl font-black text-neutral-900 mt-1">
            {formatMXN(prevVal)}
          </div>
          <div className="text-xs text-neutral-500 mt-0.5">
            Memb. {formatMXN(prevMonth.membresias)} · Mostr. {formatMXN(prevMonth.mostrador)}
          </div>
        </div>

        <div className="rounded-xl border border-neutral-950 bg-[#09090B] text-white p-4">
          <div className="text-xs font-bold uppercase tracking-wide text-zinc-400">
            {currMonth.isCurrent ? 'Lo que va de este mes' : 'Mes consultado'} ({currMonth.label})
          </div>
          <div className="font-mono text-2xl font-black mt-1 text-white">
            {formatMXN(currVal)}
          </div>
          <div className="text-xs text-zinc-300 mt-0.5">
            Memb. {formatMXN(currMonth.membresias)} · Mostr. {formatMXN(currMonth.mostrador)}
          </div>
        </div>

        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <div className="text-xs font-bold uppercase tracking-wide text-neutral-500">
            Diferencia vs. {prevMonth.label}
          </div>
          <div
            className={`font-mono text-2xl font-black mt-1 ${
              diffVal >= 0 ? 'text-emerald-700' : 'text-neutral-950'
            }`}
          >
            {diffVal >= 0 ? `+${formatMXN(diffVal)}` : formatMXN(diffVal)}
          </div>
          <div className="text-xs text-neutral-600 mt-0.5">
            {diffVal >= 0
              ? `+${diffPct}% arriba de ${prevMonth.label}`
              : `${diffPct}% respecto al cierre de ${prevMonth.label}`}
          </div>
        </div>
      </div>
      )}

      {/* Clean Legend + Hover Tooltip Summary */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-600">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: brandAccent }} />
            Mes consultado ({currMonth.label})
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <span className="h-2.5 w-2.5 rounded-sm bg-neutral-900" />
            Mes anterior ({prevMonth.label})
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <span className="h-2.5 w-2.5 rounded-sm bg-neutral-300" />
            Histórico
          </span>
        </div>
        {activePoint && (
          <span className="font-mono font-bold text-neutral-900">
            {activePoint.label}: {formatMXN(activePoint[metric] || 0)}
          </span>
        )}
      </div>

      {/* Crisp SVG Bar Chart with Readable Non-Crowded Labels */}
      <div className="w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          className="w-full h-auto max-h-60 select-none"
          role="img"
          aria-label="Gráfica de barras mensual de ingresos"
        >
          {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
            const y = padTop + plotH - plotH * ratio;
            const labelVal = Math.round((maxVal * ratio) / 100) * 100;
            return (
              <g key={ratio}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={chartWidth - padRight}
                  y2={y}
                  stroke="#E5E5E5"
                  strokeDasharray={ratio === 0 ? undefined : '3 3'}
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="11"
                  fill="#737373"
                  fontFamily="ui-monospace, monospace"
                >
                  {formatCompactMoney(labelVal)}
                </text>
              </g>
            );
          })}

          {series.map((pt, i) => {
            const val = pt[metric] || 0;
            const barW = Math.min(48, stepX * 0.52);
            const cx = padLeft + stepX * i + stepX / 2;
            const barH = Math.max(4, (val / maxVal) * plotH);
            const x = cx - barW / 2;
            const y = padTop + plotH - barH;
            const isTarget = i === series.length - 1;
            const isPrev = i === series.length - 2;
            const isActive = hoveredKey === pt.key || selectedKey === pt.key;

            const fill = isTarget
              ? brandAccent
              : isPrev
              ? '#09090B'
              : isActive
              ? '#525252'
              : '#D4D4D8';

            return (
              <g
                key={pt.key}
                onMouseEnter={() => setHoveredKey(pt.key)}
                onMouseLeave={() => setHoveredKey(null)}
                onClick={() => setSelectedKey(pt.key)}
                className="cursor-pointer"
              >
                <title>
                  {`${pt.label}: Total ${formatMXN(pt.totales)} · Membresías ${formatMXN(pt.membresias)} · Mostrador ${formatMXN(pt.mostrador)}`}
                </title>
                <rect x={x} y={y} width={barW} height={barH} rx="6" fill={fill} />
                {(val > 0 || isTarget || isPrev || isActive) && (
                  <text
                    x={cx}
                    y={y - 7}
                    textAnchor="middle"
                    fontSize="11"
                    fontWeight="700"
                    fill={isTarget || isActive ? '#09090B' : '#525252'}
                    fontFamily="ui-monospace, monospace"
                  >
                    {formatCompactMoney(val)}
                  </text>
                )}
                <text
                  x={cx}
                  y={chartHeight - 10}
                  textAnchor="middle"
                  fontSize="12"
                  fontWeight={isTarget || isPrev || isActive ? '800' : '500'}
                  fill={isTarget || isPrev || isActive ? '#09090B' : '#525252'}
                >
                  {pt.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Selected Month Detail Strip */}
      {activePoint && (
        <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
          <span className="font-bold text-neutral-950">
            Mes seleccionado: {activePoint.label} {activePoint.isCurrent ? '(En curso)' : ''}
          </span>
          <div className="flex flex-wrap items-center gap-4 font-mono text-neutral-800">
            <span>Total: <strong>{formatMXN(activePoint.totales)}</strong></span>
            <span>Membresías: <strong>{formatMXN(activePoint.membresias)}</strong></span>
            <span>Mostrador: <strong>{formatMXN(activePoint.mostrador)}</strong></span>
          </div>
        </div>
      )}
    </section>
  );
}

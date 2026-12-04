import React, { useMemo, useState } from 'react';
import { formatMXN } from '../utils/storage';

const SHORT_MONTHS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

const METRICS = [
  { id: 'totales', label: 'Ingresos totales' },
  { id: 'membresias', label: 'Membresías' },
  { id: 'mostrador', label: 'Mostrador' },
];

function getCutMonthKey(cut) {
  if (cut?.fechaISO && /^\d{4}-\d{2}/.test(cut.fechaISO)) {
    return cut.fechaISO.slice(0, 7);
  }
  const match = String(cut?.fecha || '').match(/(\d{4}-\d{2})/);
  return match ? match[1] : null;
}

export function computeMonthlyRevenueSeries(transactions = [], shiftHistory = []) {
  const now = new Date();
  const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

  const monthMap = new Map();
  const ensureMonth = (key, label, isCurrent) => {
    if (!monthMap.has(key)) {
      monthMap.set(key, {
        key,
        label,
        isCurrent,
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
    const d = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = `${SHORT_MONTHS[d.getMonth()]} ${String(d.getFullYear()).slice(-2)}`;
    months.push(ensureMonth(key, label, key === currentMonthKey));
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

  const currentEntry = monthMap.get(currentMonthKey);
  if (currentEntry) {
    (transactions || []).forEach((t) => {
      if (t.anulada) return;
      const amt = Number(t.montoMXN) || 0;
      if (t.origen === 'Mostrador') {
        currentEntry.mostrador += amt;
      } else {
        currentEntry.membresias += amt;
      }
      currentEntry.totales += amt;
    });
  }

  const prevMonth = months[months.length - 2] || { label: 'Mes pasado', totales: 0, membresias: 0, mostrador: 0 };
  const currMonth = months[months.length - 1] || { label: 'Este mes', totales: 0, membresias: 0, mostrador: 0 };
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
  const [metric, setMetric] = useState('totales');
  const [selectedKey, setSelectedKey] = useState(null);

  const { series, prevMonth, currMonth } = useMemo(
    () => computeMonthlyRevenueSeries(transactions, shiftHistory),
    [transactions, shiftHistory]
  );
  const selectedPoint = series.find((s) => s.key === selectedKey) || currMonth;

  const prevVal = prevMonth[metric] || 0;
  const currVal = currMonth[metric] || 0;
  const diffVal = currVal - prevVal;
  const diffPct = prevVal > 0 ? Math.round((diffVal / prevVal) * 100) : currVal > 0 ? 100 : 0;

  const maxVal = Math.max(1000, ...series.map((s) => s[metric] || 0));

  const chartWidth = 680;
  const chartHeight = 230;
  const padLeft = 56;
  const padRight = 20;
  const padTop = 30;
  const padBottom = 34;
  const plotW = chartWidth - padLeft - padRight;
  const plotH = chartHeight - padTop - padBottom;
  const stepX = plotW / series.length;

  return (
    <section className="rounded-2xl border border-neutral-200 bg-white p-5 sm:p-6 space-y-4 min-w-0">
      {/* Header + Metric Switcher */}
      <div className="flex flex-col gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-extrabold text-neutral-950">
            Comparativo de Ingresos ({prevMonth.label} vs. {currMonth.label})
          </h2>
          <p className="text-xs sm:text-sm text-neutral-600">
            Cortes cerrados + turno abierto en curso.
          </p>
        </div>

        <div className="inline-flex flex-wrap gap-1 rounded-xl border border-neutral-200 bg-neutral-100 p-1 self-start max-w-full">
          {METRICS.map((m) => {
            const active = metric === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setMetric(m.id)}
                style={active ? theme?.buttonStyle : undefined}
                className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs sm:text-sm font-semibold transition cursor-pointer ${
                  active ? '' : 'text-neutral-700 hover:text-neutral-950'
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Prominent Mes Pasado vs Este Mes & Tendencia KPI Cards (shown in full-width mode) */}
      {!compact && (
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4">
          <div className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
            Mes pasado ({prevMonth.label})
          </div>
          <div className="font-mono text-2xl font-extrabold text-neutral-900 mt-1">
            {formatMXN(prevVal)}
          </div>
          <div className="text-xs text-neutral-500 mt-0.5">
            Memb. {formatMXN(prevMonth.membresias)} · Mostr. {formatMXN(prevMonth.mostrador)}
          </div>
        </div>

        <div className="rounded-xl border border-neutral-950 bg-neutral-950 text-white p-4">
          <div className="text-xs font-semibold uppercase tracking-wide text-neutral-300">
            Lo que va de este mes ({currMonth.label})
          </div>
          <div className="font-mono text-2xl font-extrabold mt-1">
            {formatMXN(currVal)}
          </div>
          <div className="text-xs text-neutral-300 mt-0.5">
            Memb. {formatMXN(currMonth.membresias)} · Mostr. {formatMXN(currMonth.mostrador)}
          </div>
        </div>

        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <div className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
            Diferencia vs. mes pasado
          </div>
          <div className="font-mono text-2xl font-extrabold text-neutral-950 mt-1">
            {diffVal >= 0 ? `+${formatMXN(diffVal)}` : formatMXN(diffVal)}
          </div>
          <div className="text-xs text-neutral-600 mt-0.5">
            {diffVal >= 0
              ? `+${diffPct}% arriba del mes anterior`
              : `${diffPct}% respecto al cierre del mes pasado (mes en curso)`}
          </div>
        </div>
      </div>
      )}

      {/* Monochrome SVG Bar Chart */}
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
                  ${labelVal >= 1000 ? `${(labelVal / 1000).toFixed(1)}k` : labelVal}
                </text>
              </g>
            );
          })}

          {series.map((pt, i) => {
            const val = pt[metric] || 0;
            const barW = Math.min(54, stepX * 0.56);
            const cx = padLeft + stepX * i + stepX / 2;
            const barH = Math.max(4, (val / maxVal) * plotH);
            const x = cx - barW / 2;
            const y = padTop + plotH - barH;
            const isCurr = pt.isCurrent;
            const isPrev = i === series.length - 2;
            const isSelected = selectedPoint?.key === pt.key;

            const fill = isCurr
              ? '#0A0A0A'
              : isPrev
              ? '#525252'
              : isSelected
              ? '#262626'
              : '#D4D4D4';

            return (
              <g
                key={pt.key}
                onClick={() => setSelectedKey(pt.key)}
                className="cursor-pointer"
              >
                <rect x={x} y={y} width={barW} height={barH} rx="6" fill={fill} />
                <text
                  x={cx}
                  y={y - 7}
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight="700"
                  fill="#0A0A0A"
                  fontFamily="ui-monospace, monospace"
                >
                  {formatMXN(val)}
                </text>
                <text
                  x={cx}
                  y={chartHeight - 10}
                  textAnchor="middle"
                  fontSize="12"
                  fontWeight={isCurr || isPrev ? '700' : '500'}
                  fill={isCurr || isPrev ? '#0A0A0A' : '#525252'}
                >
                  {pt.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Selected Month Detail Strip */}
      {selectedPoint && (
        <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
          <span className="font-bold text-neutral-950">
            Mes seleccionado: {selectedPoint.label} {selectedPoint.isCurrent ? '(En curso)' : ''}
          </span>
          <div className="flex flex-wrap items-center gap-4 font-mono text-neutral-800">
            <span>Total: {formatMXN(selectedPoint.totales)}</span>
            <span>Membresías: {formatMXN(selectedPoint.membresias)}</span>
            <span>Mostrador: {formatMXN(selectedPoint.mostrador)}</span>
          </div>
        </div>
      )}
    </section>
  );
}

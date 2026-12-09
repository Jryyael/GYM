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
  { id: 'membresias', label: 'Mensualidades' },
  { id: 'mostrador', label: 'Tienda / Caja' },
];

function formatCompactMoney(val) {
  const num = Number(val) || 0;
  if (num >= 1000000) return `$${(num / 1000000).toFixed(1)}M`;
  if (num >= 1000) return `$${(num / 1000).toFixed(1)}k`;
  return `$${Math.round(num)}`;
}

function formatAxisMXN(val) {
  const num = Number(val) || 0;
  if (num === 0) return '$0 MXN';
  return `${formatCompactMoney(num)} MXN`;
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

  const maxVal = Math.max(
    1000,
    ...series.map((s) =>
      metric === 'totales' ? Math.max(s.membresias || 0, s.mostrador || 0, 0) : s[metric] || 0
    )
  );
  const brandPrimary = theme?.primaryColor || 'var(--brand-primary, #E10600)';
  const posColor = '#38BDF8';

  const hoveredIndex = series.findIndex((s) => s.key === hoveredKey);
  const hoveredPoint = hoveredIndex >= 0 ? series[hoveredIndex] : null;

  const chartWidth = 720;
  const chartHeight = 250;
  const padLeft = 88;
  const padRight = 24;
  const padTop = 34;
  const padBottom = 38;
  const plotW = chartWidth - padLeft - padRight;
  const plotH = chartHeight - padTop - padBottom;
  const stepX = plotW / series.length;

  return (
    <section className="rounded-2xl border border-zinc-800 bg-[#121215] p-5 sm:p-6 space-y-5 min-w-0 text-white shadow-lg">
      {/* Header + Month/Year Selector + Metric Switcher */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-black text-white">
            Comparativo Mensual de Ingresos ({prevMonth.label} vs. {currMonth.label})
          </h2>
          <p className="text-xs sm:text-sm text-zinc-400">
            Cifras en pesos mexicanos ($ MXN). Desglosa ingresos por mensualidades vs. productos de tienda/caja.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-[#18181B] px-3 py-1.5">
            <label className="text-[11px] font-bold text-zinc-400">Mes:</label>
            <select
              aria-label="Seleccionar mes de comparativo"
              value={selectedMonthIdx}
              onChange={(e) => {
                setSelectedMonthIdx(Number(e.target.value));
                setSelectedKey(null);
              }}
              className="bg-[#18181B] text-xs font-extrabold text-white focus:outline-none cursor-pointer"
            >
              {FULL_MONTHS.map((mName, idx) => (
                <option key={mName} value={idx} className="bg-[#18181B] text-white">
                  {mName}
                </option>
              ))}
            </select>
            <span className="text-zinc-600">|</span>
            <select
              aria-label="Seleccionar año de comparativo"
              value={selectedYear}
              onChange={(e) => {
                setSelectedYear(Number(e.target.value));
                setSelectedKey(null);
              }}
              className="bg-[#18181B] font-mono text-xs font-extrabold text-white focus:outline-none cursor-pointer"
            >
              {availableYears.map((yr) => (
                <option key={yr} value={yr} className="bg-[#18181B] text-white">
                  {yr}
                </option>
              ))}
            </select>
          </div>

          <div className="inline-flex flex-wrap gap-1 rounded-xl border border-zinc-800 bg-[#18181B] p-1 max-w-full">
            {METRICS.map((m) => {
              const active = metric === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMetric(m.id)}
                  style={active ? { backgroundColor: brandPrimary, color: '#FFFFFF' } : undefined}
                  className={`whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                    active ? 'shadow-sm' : 'text-zinc-300 hover:text-white hover:bg-zinc-800'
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
        <div className="rounded-xl border border-zinc-800 bg-[#18181B] p-4">
          <div className="text-xs font-bold uppercase tracking-wide text-zinc-400">
            Mes anterior ({prevMonth.label})
          </div>
          <div className="font-mono text-2xl font-black text-white mt-1">
            {formatMXN(prevVal)} <span className="text-xs font-bold text-zinc-400">MXN</span>
          </div>
          <div className="text-xs text-zinc-400 mt-1">
            Mensualidades: <strong className="text-zinc-200">{formatMXN(prevMonth.membresias)}</strong> · Tienda/Caja:{' '}
            <strong className="text-sky-300">{formatMXN(prevMonth.mostrador)}</strong>
          </div>
        </div>

        <div className="rounded-xl border border-[#E10600]/60 bg-gradient-to-br from-[#231012] via-[#18181B] to-[#121215] text-white p-4">
          <div className="text-xs font-bold uppercase tracking-wide text-rose-300">
            {currMonth.isCurrent ? 'Lo que va de este mes' : 'Mes consultado'} ({currMonth.label})
          </div>
          <div className="font-mono text-2xl font-black mt-1 text-white">
            {formatMXN(currVal)} <span className="text-xs font-bold text-zinc-400">MXN</span>
          </div>
          <div className="text-xs text-zinc-300 mt-1">
            Mensualidades: <strong className="text-white">{formatMXN(currMonth.membresias)}</strong> · Tienda/Caja:{' '}
            <strong className="text-sky-300">{formatMXN(currMonth.mostrador)}</strong>
          </div>
        </div>

        <div className="rounded-xl border border-zinc-800 bg-[#18181B] p-4">
          <div className="text-xs font-bold uppercase tracking-wide text-zinc-400">
            Diferencia vs. {prevMonth.label}
          </div>
          <div
            className={`font-mono text-2xl font-black mt-1 ${
              diffVal >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {diffVal >= 0 ? `+${formatMXN(diffVal)}` : formatMXN(diffVal)}{' '}
            <span className="text-xs font-bold text-zinc-400">MXN</span>
          </div>
          <div className="text-xs text-zinc-300 mt-1">
            {diffVal >= 0
              ? `+${diffPct}% arriba de ${prevMonth.label}`
              : `${diffPct}% respecto al cierre de ${prevMonth.label}`}
          </div>
        </div>
      </div>
      )}

      {/* Clear Visible Legend + Hover Status */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800/90 bg-[#18181B] px-3.5 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-2 font-bold text-zinc-200">
            <span className="h-3 w-3 rounded-sm shrink-0" style={{ backgroundColor: brandPrimary }} />
            Ingresos por mensualidades
          </span>
          <span className="inline-flex items-center gap-2 font-bold text-zinc-200">
            <span className="h-3 w-3 rounded-sm shrink-0" style={{ backgroundColor: posColor }} />
            Productos de tienda / caja
          </span>
          <span className="inline-flex items-center gap-2 font-semibold text-zinc-400">
            <span className="h-3 w-3 rounded-sm border border-amber-400/70 bg-amber-400/20 shrink-0" />
            Mes consultado ({currMonth.label})
          </span>
        </div>
        {activePoint && (
          <span className="font-mono text-xs font-bold text-white">
            {activePoint.label}: {formatMXN(activePoint[metric] || 0)} MXN
          </span>
        )}
      </div>

      {/* Crisp Dark SVG Bar Chart + Floating Hover Tooltip */}
      <div className="relative w-full rounded-xl border border-zinc-800 bg-[#0D0D10] p-3">
        {hoveredPoint && hoveredIndex >= 0 && (
          <div
            style={{
              left: `${Math.min(82, Math.max(18, ((padLeft + stepX * hoveredIndex + stepX / 2) / chartWidth) * 100))}%`,
            }}
            className="pointer-events-none absolute top-2 z-20 -translate-x-1/2 rounded-xl border border-zinc-700 bg-[#18181B]/95 px-3 py-2 text-xs shadow-2xl backdrop-blur-sm min-w-[205px]"
          >
            <div className="font-black text-white border-b border-zinc-800 pb-1 mb-1 flex items-center justify-between gap-2">
              <span>{hoveredPoint.label}</span>
              <span className="font-mono text-amber-300">{formatMXN(hoveredPoint.totales)} MXN</span>
            </div>
            <div className="space-y-0.5 text-[11px]">
              <div className="flex items-center justify-between gap-3 text-zinc-200">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: brandPrimary }} />
                  Mensualidades:
                </span>
                <strong className="font-mono">{formatMXN(hoveredPoint.membresias)} MXN</strong>
              </div>
              <div className="flex items-center justify-between gap-3 text-zinc-200">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: posColor }} />
                  Tienda / Caja:
                </span>
                <strong className="font-mono text-sky-300">{formatMXN(hoveredPoint.mostrador)} MXN</strong>
              </div>
            </div>
          </div>
        )}

        <svg
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          className="w-full h-auto max-h-64 select-none overflow-visible"
          role="img"
          aria-label="Gráfica de barras mensual de ingresos en MXN"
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
                  stroke={ratio === 0 ? '#3F3F46' : '#27272A'}
                  strokeDasharray={ratio === 0 ? undefined : '4 4'}
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 10}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="11"
                  fill="#A1A1AA"
                  fontFamily="ui-monospace, monospace"
                >
                  {formatAxisMXN(labelVal)}
                </text>
              </g>
            );
          })}

          {series.map((pt, i) => {
            const cx = padLeft + stepX * i + stepX / 2;
            const isTarget = i === series.length - 1;
            const isPrev = i === series.length - 2;
            const isActive = hoveredKey === pt.key || selectedKey === pt.key;

            if (metric === 'totales') {
              const groupW = Math.min(54, stepX * 0.64);
              const singleW = Math.max(12, Math.floor((groupW - 4) / 2));
              const membVal = pt.membresias || 0;
              const posVal = pt.mostrador || 0;
              const membH = membVal > 0 ? Math.max(5, (membVal / maxVal) * plotH) : 3;
              const posH = posVal > 0 ? Math.max(5, (posVal / maxVal) * plotH) : 3;
              const x1 = cx - singleW - 2;
              const x2 = cx + 2;
              const y1 = padTop + plotH - membH;
              const y2 = padTop + plotH - posH;
              const topY = Math.min(y1, y2);

              return (
                <g
                  key={pt.key}
                  onMouseEnter={() => setHoveredKey(pt.key)}
                  onMouseLeave={() => setHoveredKey(null)}
                  onClick={() => setSelectedKey(pt.key)}
                  className="cursor-pointer"
                >
                  {isTarget && (
                    <rect
                      x={cx - groupW / 2 - 5}
                      y={padTop - 8}
                      width={groupW + 10}
                      height={plotH + 14}
                      rx="8"
                      fill="rgba(225, 6, 0, 0.08)"
                      stroke="rgba(251, 191, 36, 0.45)"
                      strokeDasharray="3 3"
                      strokeWidth="1"
                    />
                  )}
                  <rect
                    x={x1}
                    y={y1}
                    width={singleW}
                    height={membH}
                    rx="4"
                    fill={brandPrimary}
                    opacity={isTarget || isActive || isPrev ? 1 : 0.72}
                  />
                  <rect
                    x={x2}
                    y={y2}
                    width={singleW}
                    height={posH}
                    rx="4"
                    fill={posColor}
                    opacity={isTarget || isActive || isPrev ? 1 : 0.72}
                  />
                  {(pt.totales > 0 || isTarget || isPrev || isActive) && (
                    <text
                      x={cx}
                      y={topY - 8}
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight="800"
                      fill={isTarget || isActive ? '#FFFFFF' : '#D4D4D8'}
                      fontFamily="ui-monospace, monospace"
                    >
                      {formatCompactMoney(pt.totales)}
                    </text>
                  )}
                  <text
                    x={cx}
                    y={chartHeight - 10}
                    textAnchor="middle"
                    fontSize="12"
                    fontWeight={isTarget || isPrev || isActive ? '800' : '600'}
                    fill={isTarget ? '#FBBF24' : isPrev || isActive ? '#FFFFFF' : '#A1A1AA'}
                  >
                    {pt.label}
                  </text>
                </g>
              );
            }

            const val = pt[metric] || 0;
            const barW = Math.min(44, stepX * 0.48);
            const barH = val > 0 ? Math.max(5, (val / maxVal) * plotH) : 3;
            const x = cx - barW / 2;
            const y = padTop + plotH - barH;
            const baseFill = metric === 'mostrador' ? posColor : brandPrimary;

            return (
              <g
                key={pt.key}
                onMouseEnter={() => setHoveredKey(pt.key)}
                onMouseLeave={() => setHoveredKey(null)}
                onClick={() => setSelectedKey(pt.key)}
                className="cursor-pointer"
              >
                {isTarget && (
                  <rect
                    x={x - 5}
                    y={padTop - 8}
                    width={barW + 10}
                    height={plotH + 14}
                    rx="8"
                    fill="rgba(225, 6, 0, 0.08)"
                    stroke="rgba(251, 191, 36, 0.45)"
                    strokeDasharray="3 3"
                    strokeWidth="1"
                  />
                )}
                <rect
                  x={x}
                  y={y}
                  width={barW}
                  height={barH}
                  rx="6"
                  fill={baseFill}
                  opacity={isTarget || isActive || isPrev ? 1 : 0.65}
                />
                {(val > 0 || isTarget || isPrev || isActive) && (
                  <text
                    x={cx}
                    y={y - 8}
                    textAnchor="middle"
                    fontSize="11"
                    fontWeight="800"
                    fill={isTarget || isActive ? '#FFFFFF' : '#D4D4D8'}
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
                  fontWeight={isTarget || isPrev || isActive ? '800' : '600'}
                  fill={isTarget ? '#FBBF24' : isPrev || isActive ? '#FFFFFF' : '#A1A1AA'}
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
        <div className="rounded-xl border border-zinc-800 bg-[#18181B] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
          <span className="font-extrabold text-white">
            Mes seleccionado: {activePoint.label} {activePoint.isCurrent ? '(En curso)' : ''}
          </span>
          <div className="flex flex-wrap items-center gap-4 font-mono text-zinc-300">
            <span>
              Total: <strong className="text-white">{formatMXN(activePoint.totales)} MXN</strong>
            </span>
            <span>
              Mensualidades: <strong className="text-rose-400">{formatMXN(activePoint.membresias)} MXN</strong>
            </span>
            <span>
              Tienda / Caja: <strong className="text-sky-300">{formatMXN(activePoint.mostrador)} MXN</strong>
            </span>
          </div>
        </div>
      )}
    </section>
  );
}

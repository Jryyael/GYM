import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Flag,
  Gift,
  Heart,
  PartyPopper,
  Sparkles,
  Sun,
} from 'lucide-react';
import { toISODate } from '../utils/memberEnrich';
import { formatMXN } from '../utils/storage';

const WEEKDAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const MONTH_NAMES = [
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

const SPECIAL_DATES_BY_MMDD = {
  '01-01': { label: 'Año Nuevo', icon: PartyPopper, pillClass: 'bg-violet-100 text-violet-900 border-violet-300' },
  '02-05': { label: 'Día Constitución', icon: Flag, pillClass: 'bg-emerald-100 text-emerald-900 border-emerald-300' },
  '02-14': { label: 'San Valentín', icon: Heart, pillClass: 'bg-rose-100 text-rose-900 border-rose-300' },
  '03-21': { label: 'Primavera / Juárez', icon: Sun, pillClass: 'bg-amber-100 text-amber-900 border-amber-300' },
  '05-01': { label: 'Día del Trabajo', icon: Sparkles, pillClass: 'bg-sky-100 text-sky-900 border-sky-300' },
  '05-10': { label: 'Día de las Madres', icon: Heart, pillClass: 'bg-pink-100 text-pink-900 border-pink-300' },
  '09-16': { label: 'Independencia', icon: Flag, pillClass: 'bg-emerald-100 text-emerald-900 border-emerald-300' },
  '11-02': { label: 'Día de Muertos', icon: Sparkles, pillClass: 'bg-purple-100 text-purple-900 border-purple-300' },
  '11-20': { label: 'Revolución', icon: Flag, pillClass: 'bg-amber-100 text-amber-900 border-amber-300' },
  '12-12': { label: 'Fecha Especial', icon: Sparkles, pillClass: 'bg-amber-100 text-amber-900 border-amber-300' },
  '12-24': { label: 'Nochebuena', icon: Gift, pillClass: 'bg-red-100 text-red-900 border-red-300' },
  '12-25': { label: 'Navidad', icon: Gift, pillClass: 'bg-red-100 text-red-900 border-red-300' },
  '12-31': { label: 'Fin de Año', icon: PartyPopper, pillClass: 'bg-indigo-100 text-indigo-900 border-indigo-300' },
};

/** Devuelve metadatos visuales de días festivos o fechas especiales por mes-día (MM-DD). */
export function getSpecialCalendarDay(dateISO = '') {
  const mmdd = String(dateISO || '').slice(5, 10);
  return SPECIAL_DATES_BY_MMDD[mmdd] || null;
}

export default function MembershipCalendar({
  members = [],
  renewals = [],
  transactions = [],
  theme,
  isAdmin = true,
  isCashOpen = true,
  onQuickChargeMember,
}) {
  const todayStr = toISODate();
  const [cursorDate, setCursorDate] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [viewMode, setViewMode] = useState('mes'); // 'dia' | 'semana' | 'mes'

  const year = cursorDate.getFullYear();
  const monthIndex = cursorDate.getMonth();
  const monthPrefix = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;

  const cells = useMemo(() => {
    const firstDayOfMonth = new Date(year, monthIndex, 1);
    const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
    const startOffset = (firstDayOfMonth.getDay() + 6) % 7;

    const list = [];
    for (let i = 0; i < startOffset; i += 1) {
      list.push(null);
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
      const dateStr = `${monthPrefix}-${String(day).padStart(2, '0')}`;
      list.push({ day, dateStr });
    }
    return list;
  }, [year, monthIndex, monthPrefix]);

  const dailyMap = useMemo(() => {
    const map = new Map();
    const ensure = (d) => {
      if (!map.has(d)) {
        map.set(d, { expirations: [], renewals: [], posTotal: 0, totalMXN: 0 });
      }
      return map.get(d);
    };

    (members || []).forEach((m) => {
      if (m.fechaVencimiento) {
        ensure(m.fechaVencimiento).expirations.push(m);
      }
    });

    (renewals || []).forEach((r) => {
      if (r.fecha) {
        const entry = ensure(r.fecha);
        entry.renewals.push(r);
        entry.totalMXN += Number(r.montoMXN) || 0;
      }
    });

    (transactions || []).forEach((t) => {
      if (t.fecha && t.origen === 'Mostrador' && !t.anulada) {
        const entry = ensure(t.fecha);
        entry.posTotal += Number(t.montoMXN) || 0;
        entry.totalMXN += Number(t.montoMXN) || 0;
      }
    });

    return map;
  }, [members, renewals, transactions]);

  const selectedDetail = dailyMap.get(selectedDate) || {
    expirations: [],
    renewals: [],
    posTotal: 0,
    totalMXN: 0,
  };
  const selectedSpecial = getSpecialCalendarDay(selectedDate);

  const weekCells = useMemo(() => {
    const [yy, mm, dd] = selectedDate.split('-').map(Number);
    const anchor = yy && mm && dd ? new Date(yy, mm - 1, dd) : new Date();
    const mondayOffset = (anchor.getDay() + 6) % 7;
    const monday = new Date(anchor);
    monday.setDate(anchor.getDate() - mondayOffset);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      const iso = toISODate(d);
      return { day: d.getDate(), dateStr: iso, weekdayLabel: WEEKDAYS[i] };
    });
  }, [selectedDate]);

  return (
    <section className="w-full rounded-2xl border border-zinc-200 bg-white text-zinc-900 p-4 sm:p-6 shadow-sm space-y-4">
      {/* Header & Legend */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 pb-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <CalendarDays className="h-5 w-5 text-[#E10600] shrink-0" />
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-zinc-900 leading-tight">
              Calendario
            </h2>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-600 mt-0.5">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-emerald-500" /> Cobros del día
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-amber-500" /> Por vencer
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-[#E10600]" /> Vencidos
              </span>
              <span className="inline-flex items-center gap-1">
                <Sparkles className="h-3 w-3 text-violet-600" /> Festivos / Especiales
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-zinc-200 bg-slate-50 p-0.5">
            {[
              { id: 'dia', label: 'Día' },
              { id: 'semana', label: 'Semana' },
              { id: 'mes', label: 'Mes' },
            ].map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => setViewMode(v.id)}
                className={`rounded-lg px-3 py-1 text-xs font-bold transition cursor-pointer ${
                  viewMode === v.id
                    ? 'bg-[#E10600] text-white'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                {v.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCursorDate(new Date(year, monthIndex - 1, 1))}
              className="rounded-lg border border-zinc-200 bg-white p-1.5 text-zinc-700 hover:border-zinc-400 cursor-pointer"
              title="Mes anterior"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                const now = new Date();
                setCursorDate(new Date(now.getFullYear(), now.getMonth(), 1));
                setSelectedDate(todayStr);
              }}
              className="whitespace-nowrap rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-bold text-zinc-900 hover:border-zinc-400 cursor-pointer"
            >
              {MONTH_NAMES[monthIndex]} {year}
            </button>
            <button
              type="button"
              onClick={() => setCursorDate(new Date(year, monthIndex + 1, 1))}
              className="rounded-lg border border-zinc-200 bg-white p-1.5 text-zinc-700 hover:border-zinc-400 cursor-pointer"
              title="Mes siguiente"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Full-Width Calendar Grid (Mes / Semana) */}
      {viewMode !== 'dia' ? (
        <div className="w-full space-y-3">
          <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
            {WEEKDAYS.map((wd) => (
              <div
                key={wd}
                className="text-center text-xs font-bold uppercase tracking-wider text-zinc-600 py-1.5 bg-slate-50 rounded-lg border border-zinc-200"
              >
                {wd}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
            {(viewMode === 'semana' ? weekCells : cells).map((cell, idx) => {
              if (!cell) {
                return (
                  <div
                    key={`empty-${idx}`}
                    className="min-h-[82px] sm:min-h-[104px] rounded-xl bg-slate-50/70 border border-zinc-200/70"
                  />
                );
              }

              const info = dailyMap.get(cell.dateStr);
              const expList = info?.expirations || [];
              const renCount = info?.renewals.length || 0;
              const dayTotal = info?.totalMXN || 0;
              const isToday = cell.dateStr === todayStr;
              const isSelected = cell.dateStr === selectedDate;
              const useSolidSelected = isSelected && !isToday;
              const hasOverdue = expList.length > 0 && cell.dateStr < todayStr;
              const hasUpcoming = expList.length > 0 && cell.dateStr >= todayStr;
              const special = getSpecialCalendarDay(cell.dateStr);
              const SpecialIcon = special?.icon;

              return (
                <button
                  key={cell.dateStr}
                  type="button"
                  onClick={() => setSelectedDate(cell.dateStr)}
                  className={`min-h-[82px] sm:min-h-[104px] rounded-xl border p-2 flex flex-col justify-between text-left transition cursor-pointer overflow-hidden ${
                    isToday
                      ? 'border-transparent bg-red-50/40 text-zinc-900 ring-2 ring-[var(--brand-primary)]'
                      : isSelected
                      ? 'border-[#E10600] bg-[#E10600] text-white shadow-sm'
                      : 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-400 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-1 w-full">
                    <span
                      className={
                        isToday
                          ? 'inline-flex h-6 w-6 items-center justify-center rounded-full bg-[var(--brand-primary)] text-white font-mono text-xs font-black leading-none shrink-0'
                          : 'font-mono text-xs sm:text-sm font-black leading-none'
                      }
                    >
                      {cell.day}
                    </span>
                    {SpecialIcon && (
                      <span
                        title={special.label}
                        className={`inline-flex items-center gap-0.5 rounded-full border px-1.5 py-0.5 text-[9px] font-bold leading-none ${
                          useSolidSelected
                            ? 'bg-white/20 text-white border-white/30'
                            : special.pillClass
                        }`}
                      >
                        <SpecialIcon className="h-2.5 w-2.5 shrink-0" />
                        <span className="hidden md:inline truncate max-w-[68px]">
                          {special.label}
                        </span>
                      </span>
                    )}
                  </div>

                  <div className="space-y-1 w-full mt-1">
                    {expList.length > 0 && (
                      <div
                        className={`truncate rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                          useSolidSelected
                            ? 'bg-white/20 text-white'
                            : hasOverdue
                            ? 'bg-red-50 text-red-700 border border-red-200'
                            : hasUpcoming
                            ? 'bg-amber-50 text-amber-800 border border-amber-200'
                            : ''
                        }`}
                      >
                        {expList.length} {hasOverdue ? 'venc.' : 'x vencer'}
                      </div>
                    )}

                    {(renCount > 0 || (isAdmin && dayTotal > 0)) && (
                      <div
                        className={`truncate rounded-md px-1.5 py-0.5 text-[10px] font-mono font-bold ${
                          useSolidSelected
                            ? 'bg-white/20 text-white'
                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        }`}
                      >
                        {isAdmin && dayTotal > 0 ? `+${formatMXN(dayTotal)}` : `${renCount} cobro(s)`}
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </section>
  );
}

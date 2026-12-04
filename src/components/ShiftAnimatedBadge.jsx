import React from 'react';
import { Clock, Moon, Sparkles, Sun, Sunrise } from 'lucide-react';
import { normalizeShiftLabel } from '../utils/shiftUtils';

/**
 * Insignia visual animada para los turnos automáticos Matutino (Sol), Vespertino (Luna) y Fin de Semana (Atardecer).
 */
export default function ShiftAnimatedBadge({
  shift,
  previousOpenShift = null,
  labelPrefix = 'Turno activo',
  compact = false,
}) {
  const normalized = normalizeShiftLabel(shift) || 'Matutino';

  const variant =
    normalized === 'Vespertino'
      ? {
          container:
            'border-indigo-300/90 bg-gradient-to-r from-indigo-50 via-violet-50 to-slate-100 text-indigo-950',
          iconWrap:
            'bg-gradient-to-br from-indigo-900 to-violet-800 text-amber-200 shadow-xs ring-2 ring-indigo-300/60',
          accentText: 'text-indigo-700',
          sublabel: 'Lun-Vie · 14:00 hrs en adelante',
        }
      : normalized === 'Fin de Semana'
      ? {
          container:
            'border-orange-300/90 bg-gradient-to-r from-orange-50 via-amber-50 to-purple-50 text-purple-950',
          iconWrap:
            'bg-gradient-to-b from-orange-500 via-rose-500 to-purple-700 text-amber-100 shadow-xs ring-2 ring-orange-300/60',
          accentText: 'text-orange-800',
          sublabel: 'Sábado y Domingo · Todo el día',
        }
      : {
          container:
            'border-amber-300/90 bg-gradient-to-r from-amber-50 via-yellow-50 to-orange-50 text-amber-950',
          iconWrap:
            'bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-xs ring-2 ring-amber-300/70',
          accentText: 'text-amber-800',
          sublabel: 'Lun-Vie · Antes de las 14:00 hrs',
        };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div
        className={`inline-flex items-center gap-2.5 rounded-xl border ${
          compact ? 'px-2.5 py-1.5' : 'px-3 py-2'
        } ${variant.container}`}
      >
        <div
          className={`relative flex items-center justify-center rounded-lg ${
            compact ? 'h-7 w-7' : 'h-8 w-8'
          } ${variant.iconWrap} shrink-0 overflow-hidden`}
        >
          {normalized === 'Matutino' && (
            <>
              <span className="absolute inset-0 rounded-lg bg-amber-300/35 animate-pulse" />
              <Sun className={`${compact ? 'h-4 w-4' : 'h-4.5 w-4.5'} relative animate-shift-sun`} />
            </>
          )}

          {normalized === 'Vespertino' && (
            <>
              <Sparkles className="h-2.5 w-2.5 absolute top-0.5 right-0.5 text-yellow-200 animate-shift-twinkle" />
              <Moon className={`${compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} relative animate-shift-float`} />
            </>
          )}

          {normalized === 'Fin de Semana' && (
            <>
              <Sunrise className={`${compact ? 'h-4 w-4' : 'h-4.5 w-4.5'} relative animate-shift-sunset`} />
            </>
          )}
        </div>

        <div className="min-w-0 leading-tight">
          <div className={`text-[10px] font-extrabold uppercase tracking-wider ${variant.accentText}`}>
            {labelPrefix}
          </div>
          <div className="text-xs sm:text-sm font-black tracking-tight truncate">{normalized}</div>
          {!compact && (
            <div className="text-[10px] font-medium opacity-75">{variant.sublabel}</div>
          )}
        </div>
      </div>

      {previousOpenShift && previousOpenShift !== normalized && (
        <span className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-950">
          <Clock className="h-3 w-3 shrink-0" />
          Turno activo: {previousOpenShift}
        </span>
      )}
    </div>
  );
}

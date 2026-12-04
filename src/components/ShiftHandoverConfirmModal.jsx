import React from 'react';
import { Scissors, X } from 'lucide-react';
import { formatMXN } from '../utils/storage';
import ShiftAnimatedBadge from './ShiftAnimatedBadge';

/**
 * Modal limpio y centrado de confirmación al cerrar turno.
 */
export default function ShiftHandoverConfirmModal({
  isOpen,
  turnoActual = 'Matutino',
  operadorNombre = 'Operador',
  operadorRol = 'Admin',
  totalRecaudadoMXN = 0,
  fondoInicialMXN = 0,
  efectivoEsperadoMXN = null,
  digitalTotalMXN = 0,
  efectivoContadoMXN = null,
  intent = 'switch',
  onCloseAndCut,
  onKeepOpenAndSwitch,
  onCancel,
}) {
  if (!isOpen) return null;

  const expectedCash =
    efectivoEsperadoMXN !== null && efectivoEsperadoMXN !== undefined
      ? efectivoEsperadoMXN
      : Number(fondoInicialMXN || 0) + Number(totalRecaudadoMXN || 0);

  return (
    <div
      onClick={onCancel}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="handover-confirm-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white shadow-2xl overflow-hidden"
      >
        <div className="relative flex flex-col items-center justify-center text-center px-6 pt-6 pb-4 border-b border-neutral-100 space-y-2">
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cerrar confirmación"
            className="absolute right-4 top-4 rounded-lg bg-zinc-800 p-1.5 text-neutral-200 hover:bg-zinc-700 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>

          <ShiftAnimatedBadge shift={turnoActual} labelPrefix="Turno" compact />
          <h2
            id="handover-confirm-title"
            className="text-lg font-extrabold text-neutral-950 leading-snug"
          >
            ¿Quieres cerrar el turno {turnoActual}?
          </h2>
          <p className="text-xs font-semibold text-neutral-500">
            {operadorNombre} · {operadorRol}
          </p>
        </div>

        <div className="p-6 flex flex-col items-center text-center space-y-5">
          <div className="grid grid-cols-2 gap-2.5 w-full">
            <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3 flex flex-col items-center justify-center text-center">
              <span className="text-[11px] font-bold uppercase text-neutral-500">
                Fondo inicial de cambio
              </span>
              <span className="font-mono text-base font-extrabold text-neutral-950 mt-0.5">
                {formatMXN(fondoInicialMXN)}
              </span>
            </div>

            <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3 flex flex-col items-center justify-center text-center">
              <span className="text-[11px] font-bold uppercase text-neutral-500">
                Efectivo esperado en cajón
              </span>
              <span className="font-mono text-base font-extrabold text-emerald-700 mt-0.5">
                {formatMXN(expectedCash)}
              </span>
            </div>

            <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 flex flex-col items-center justify-center text-center">
              <span className="text-[11px] font-bold uppercase text-indigo-800">
                Total digital
              </span>
              <span className="font-mono text-base font-extrabold text-indigo-950 mt-0.5">
                {formatMXN(digitalTotalMXN)}
              </span>
            </div>

            <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3 flex flex-col items-center justify-center text-center">
              <span className="text-[11px] font-bold uppercase text-neutral-500">
                Efectivo contado
              </span>
              <span className="font-mono text-base font-extrabold text-neutral-950 mt-0.5">
                {efectivoContadoMXN !== null && efectivoContadoMXN !== undefined
                  ? formatMXN(efectivoContadoMXN)
                  : 'Pendiente'}
              </span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row justify-center gap-2.5 w-full">
            <button
              type="button"
              onClick={onCloseAndCut}
              className="flex-1 whitespace-nowrap inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-xs sm:text-sm font-extrabold text-white hover:bg-emerald-700 transition cursor-pointer"
            >
              <Scissors className="h-4 w-4 shrink-0" />
              Confirmar Cierre de Turno
            </button>

            <button
              type="button"
              onClick={onCancel}
              className="whitespace-nowrap rounded-xl bg-zinc-800 px-5 py-3 text-xs sm:text-sm font-bold text-white hover:bg-zinc-700 transition cursor-pointer"
            >
              Cancelar
            </button>
          </div>

          {onKeepOpenAndSwitch && (
            <button
              type="button"
              onClick={onKeepOpenAndSwitch}
              className="text-xs font-semibold text-neutral-500 hover:text-neutral-950 underline cursor-pointer"
            >
              {intent === 'logout'
                ? 'Cerrar sesión dejando el turno abierto'
                : 'Solo cambiar de operador'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

import React, { useState } from 'react';
import { MinusCircle, X } from 'lucide-react';
import { PAYMENT_METHODS } from '../data/mockData';

export default function ExpenseModal({ onClose, onConfirmExpense }) {
  const [concepto, setConcepto] = useState('');
  const [montoMXN, setMontoMXN] = useState(100);
  const [metodo, setMetodo] = useState('Efectivo');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    const clean = concepto.trim();
    if (!clean) {
      setError('Describe el gasto o retiro de caja.');
      return;
    }

    setIsSubmitting(true);
    setError('');

    setTimeout(() => {
      onConfirmExpense({
        concepto: clean,
        montoMXN: Math.max(1, Number(montoMXN) || 0),
        metodo,
      });
      setIsSubmitting(false);
    }, 200);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px] p-4">
      <div className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white shadow-xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-neutral-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <MinusCircle className="h-4 w-4 text-neutral-900" />
            <h3 className="text-sm font-bold text-neutral-950">Registrar Gasto / Retiro</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-900 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div className="rounded-lg border border-neutral-300 bg-neutral-100 px-3 py-2 text-xs text-neutral-900">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
              Concepto del gasto o retiro
            </label>
            <input
              type="text"
              value={concepto}
              onChange={(e) => setConcepto(e.target.value)}
              placeholder="Ej. Compra de papel y desinfectante"
              className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2.5 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                Sale de
              </label>
              <select
                value={metodo}
                onChange={(e) => setMetodo(e.target.value)}
                className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2.5 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none"
              >
                {PAYMENT_METHODS.map((pm) => (
                  <option key={pm} value={pm}>
                    {pm}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                Monto (MXN)
              </label>
              <input
                type="number"
                min={1}
                value={montoMXN}
                onChange={(e) => setMontoMXN(e.target.value)}
                className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2.5 text-sm font-mono font-semibold text-neutral-950 focus:border-neutral-950 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-200">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-neutral-300 px-4 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-100 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-xl bg-neutral-950 px-4 py-2 text-xs font-semibold text-white hover:bg-neutral-800 disabled:opacity-50 cursor-pointer"
            >
              {isSubmitting ? 'Guardando...' : 'Registrar salida'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

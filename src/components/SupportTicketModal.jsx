import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, LifeBuoy, Send, X } from 'lucide-react';
import { createSupportTicketInCloud } from '../services/syncEngine';

export default function SupportTicketModal({
  isOpen,
  gymId = 'default',
  gymName = 'J$O Gimnasio',
  currentRoute = '/admin',
  onTicketCreated,
  onQueueOfflineTicket,
  onClose,
}) {
  const [category, setCategory] = useState('falla');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSending) return;
    setErrorMsg('');
    setSuccessMsg('');
    setIsSending(true);
    try {
      const res = await createSupportTicketInCloud({
        gymId,
        gymName,
        route: currentRoute,
        category,
        title,
        message,
      });
      if (res.ticket) {
        onTicketCreated?.(res.ticket);
      }
      if (res.ok) {
        setSuccessMsg(res.message || '✅ Reporte enviado a soporte J$O');
        setTitle('');
        setMessage('');
      } else {
        onQueueOfflineTicket?.(res.ticket || {
          gymId,
          gymName,
          route: currentRoute,
          category,
          title,
          message,
        });
        setSuccessMsg('Reporte guardado localmente y en cola para enviarse a soporte J$O.');
        setTitle('');
        setMessage('');
      }
    } catch (err) {
      setErrorMsg(err?.message || 'No se pudo enviar el reporte.');
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-neutral-950/75 backdrop-blur-sm p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Reportar falla o Sugerencia a Soporte J$O"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl border border-neutral-200 bg-white text-neutral-950 shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between gap-3 bg-neutral-950 px-5 py-4 text-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <LifeBuoy className="h-5 w-5 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                Soporte Directo Admin Supremo
              </div>
              <h3 className="text-base font-extrabold truncate">
                Reportar falla / Sugerencia
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar soporte"
            className="rounded-lg bg-zinc-800 p-1.5 text-neutral-200 hover:bg-zinc-700 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-600">
            <span>
              Gimnasio: <strong className="text-neutral-950">{gymName}</strong>
            </span>
            <span className="font-mono">
              ID: {gymId} · Ruta: {currentRoute}
            </span>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-red-300 bg-red-50 px-3 py-2 font-semibold text-red-800 flex items-center gap-2"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div
              role="status"
              className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 font-bold text-emerald-900 flex items-center gap-2"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            {[
              { id: 'falla', label: 'Reportar falla' },
              { id: 'sugerencia', label: 'Sugerencia / Mejora' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setCategory(opt.id)}
                className={`rounded-xl border py-2 text-xs font-bold cursor-pointer ${
                  category === opt.id
                    ? 'border-neutral-950 bg-neutral-950 text-white'
                    : 'border-neutral-300 bg-white text-neutral-700'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div>
            <label className="block font-bold text-neutral-700 mb-1">Asunto *</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej. El torniquete no abre en recepción / Nueva función..."
              className="w-full rounded-xl border border-neutral-300 px-3 py-2 text-sm text-neutral-950"
            />
          </div>

          <div>
            <label className="block font-bold text-neutral-700 mb-1">Descripción detallada *</label>
            <textarea
              required
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Cuéntanos qué ocurrió o qué mejora necesitas en tu gimnasio..."
              className="w-full rounded-xl border border-neutral-300 px-3 py-2 text-sm text-neutral-950"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-neutral-300 px-4 py-2 text-xs font-bold text-neutral-700 hover:bg-neutral-50 cursor-pointer"
            >
              Cerrar
            </button>
            <button
              type="submit"
              disabled={isSending}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              {isSending ? 'Enviando...' : 'Enviar a Soporte J$O'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

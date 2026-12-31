import React, { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import {
  DEFAULT_MOTIVATIONAL_QUOTES,
  normalizeMotivationalQuotes,
} from '../utils/portalRecommendations';

/**
 * Administración de Frases de Motivación mostradas en el Portal de Socios (/mi-gym).
 * Reutilizado desde la pestaña Portal -> Frases.
 */
export default function PortalQuotesSection({
  gymConfig = {},
  isAdmin = true,
  onSaveGymConfig,
}) {
  const buildQuotesList = (cfg) =>
    normalizeMotivationalQuotes(
      Array.isArray(cfg?.frasesMotivacionales) && cfg.frasesMotivacionales.length > 0
        ? cfg.frasesMotivacionales
        : DEFAULT_MOTIVATIONAL_QUOTES
    ).map((item) => ({
      ...item,
      autor:
        String(item.autor || '').trim().toUpperCase() === 'J$O'
          ? cfg?.nombreGym || 'BLACK HORSE'
          : item.autor,
    }));

  const [frasesMotivacionales, setFrasesMotivacionales] = useState(() =>
    buildQuotesList(gymConfig)
  );
  const [newQuoteText, setNewQuoteText] = useState('');
  const [newQuoteAuthor, setNewQuoteAuthor] = useState('');
  const [editingQuoteId, setEditingQuoteId] = useState(null);
  const [editingQuoteDraft, setEditingQuoteDraft] = useState('');
  const [recPerderGrasa, setRecPerderGrasa] = useState(
    gymConfig?.recomendacionesObjetivo?.perder_grasa || ''
  );
  const [recGanarMusculo, setRecGanarMusculo] = useState(
    gymConfig?.recomendacionesObjetivo?.ganar_musculo || ''
  );
  const [savingQuotes, setSavingQuotes] = useState(false);
  const [savingNotes, setSavingNotes] = useState(false);
  const [quotesFeedback, setQuotesFeedback] = useState(null);

  useEffect(() => {
    setFrasesMotivacionales(buildQuotesList(gymConfig));
  }, [gymConfig?.frasesMotivacionales, gymConfig?.nombreGym]);

  useEffect(() => {
    setRecPerderGrasa(gymConfig?.recomendacionesObjetivo?.perder_grasa || '');
    setRecGanarMusculo(gymConfig?.recomendacionesObjetivo?.ganar_musculo || '');
  }, [
    gymConfig?.recomendacionesObjetivo?.perder_grasa,
    gymConfig?.recomendacionesObjetivo?.ganar_musculo,
  ]);

  const persistQuotes = async (next, successMsg = 'Frases guardadas en Supabase ✓') => {
    if (savingQuotes) return false;
    const prevSnapshot = frasesMotivacionales;
    setSavingQuotes(true);
    setQuotesFeedback(null);
    setFrasesMotivacionales(next);
    try {
      const saveRes = await onSaveGymConfig?.(
        { frasesMotivacionales: next },
        { stayOnSettings: true }
      );
      if (saveRes && (saveRes.cloudOk === false || saveRes.ok === false)) {
        setQuotesFeedback({
          ok: false,
          text:
            saveRes.message ||
            'No se pudieron sincronizar las frases con Supabase. Verifica tu conexión.',
        });
        return false;
      }
      setQuotesFeedback({ ok: true, text: successMsg });
      return true;
    } catch (err) {
      setFrasesMotivacionales(prevSnapshot);
      setQuotesFeedback({
        ok: false,
        text: err?.message || 'Error guardando frases en la nube.',
      });
      return false;
    } finally {
      setSavingQuotes(false);
    }
  };

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white shadow-sm p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-extrabold text-zinc-900 flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#E10600]" />
            Frases de Motivación
          </h2>
          <p className="text-xs text-zinc-600">
            Frases propias del gimnasio mostradas en el Portal de Socios. Solo editable por Admin.
          </p>
        </div>
        <span className="rounded-full border border-zinc-200 bg-slate-50 px-3 py-1 text-xs font-bold text-zinc-700">
          {frasesMotivacionales.filter((q) => q.activa !== false).length} activas
        </span>
      </div>

      {quotesFeedback && (
        <div
          role={quotesFeedback.ok ? 'status' : 'alert'}
          className={`rounded-xl border px-3 py-2 text-xs font-bold ${
            quotesFeedback.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
              : 'border-red-200 bg-red-50 text-[#E10600]'
          }`}
        >
          {quotesFeedback.text}
        </div>
      )}

      <div className="space-y-2">
        {frasesMotivacionales.map((q) => {
          const isEditing = editingQuoteId === q.id;
          return (
            <div
              key={q.id}
              className={`rounded-xl border p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                q.activa !== false
                  ? 'border-zinc-200 bg-slate-50'
                  : 'border-zinc-200 bg-slate-100 opacity-65'
              }`}
            >
              <div className="flex-1 min-w-0">
                {isEditing && isAdmin ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={editingQuoteDraft}
                      onChange={(e) => setEditingQuoteDraft(e.target.value)}
                      className="flex-1 min-w-[200px] rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-900 focus:border-[#E10600] focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={savingQuotes}
                      onClick={async () => {
                        if (!editingQuoteDraft.trim()) return;
                        const next = frasesMotivacionales.map((item) =>
                          item.id === q.id
                            ? { ...item, texto: editingQuoteDraft.trim() }
                            : item
                        );
                        const ok = await persistQuotes(next, 'Frase actualizada en Supabase ✓');
                        if (ok) setEditingQuoteId(null);
                      }}
                      className="rounded-lg bg-[#E10600] px-3 py-1.5 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
                    >
                      {savingQuotes ? 'Guardando...' : 'Guardar'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingQuoteId(null)}
                      className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-700 cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="text-xs sm:text-sm font-semibold text-zinc-900">
                      &ldquo;{q.texto}&rdquo;
                    </div>
                    {q.autor && (
                      <div className="text-[11px] text-zinc-500">— {q.autor}</div>
                    )}
                  </>
                )}
              </div>

              {isAdmin && !isEditing && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={savingQuotes}
                    onClick={async () => {
                      const next = frasesMotivacionales.map((item) =>
                        item.id === q.id ? { ...item, activa: item.activa === false } : item
                      );
                      await persistQuotes(next, 'Estado de frase actualizado ✓');
                    }}
                    className={`whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-bold cursor-pointer disabled:opacity-50 ${
                      q.activa !== false
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        : 'border-zinc-200 bg-white text-zinc-600'
                    }`}
                  >
                    {q.activa !== false ? 'Activa ✓' : 'Pausada'}
                  </button>
                  <button
                    type="button"
                    disabled={savingQuotes}
                    onClick={() => {
                      setEditingQuoteId(q.id);
                      setEditingQuoteDraft(q.texto);
                    }}
                    className="whitespace-nowrap rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs font-semibold text-zinc-800 hover:border-zinc-400 cursor-pointer disabled:opacity-50"
                  >
                    Editar
                  </button>
                  <button
                    type="button"
                    disabled={savingQuotes}
                    onClick={async () => {
                      const next = frasesMotivacionales.filter((item) => item.id !== q.id);
                      await persistQuotes(next, 'Frase eliminada de Supabase ✓');
                    }}
                    className="whitespace-nowrap rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs font-semibold text-zinc-600 hover:border-[#E10600] hover:text-[#E10600] cursor-pointer disabled:opacity-50"
                  >
                    Eliminar
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {isAdmin && (
        <div className="pt-3 border-t border-zinc-200 grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
          <div className="sm:col-span-7">
            <label className="block text-xs font-semibold text-zinc-700 mb-1">
              Nueva frase motivacional
            </label>
            <input
              type="text"
              value={newQuoteText}
              onChange={(e) => setNewQuoteText(e.target.value)}
              placeholder="Ej. Hoy es un gran día para superar tu marca..."
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs sm:text-sm text-zinc-900 placeholder-zinc-400 focus:border-[#E10600] focus:outline-none"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="block text-xs font-semibold text-zinc-700 mb-1">
              Autor / Firma
            </label>
            <input
              type="text"
              value={newQuoteAuthor}
              onChange={(e) => setNewQuoteAuthor(e.target.value)}
              placeholder="Ej. Coach"
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs sm:text-sm text-zinc-900 placeholder-zinc-400 focus:border-[#E10600] focus:outline-none"
            />
          </div>
          <div className="sm:col-span-2">
            <button
              type="button"
              disabled={savingQuotes}
              onClick={async () => {
                if (!newQuoteText.trim()) return;
                const created = {
                  id: `Q-${Date.now().toString().slice(-5)}`,
                  texto: newQuoteText.trim().slice(0, 220),
                  autor: newQuoteAuthor.trim().slice(0, 60) || gymConfig?.nombreGym || 'BLACK HORSE',
                  activa: true,
                };
                const ok = await persistQuotes([created, ...frasesMotivacionales], 'Frase agregada en Supabase ✓');
                if (ok) {
                  setNewQuoteText('');
                  setNewQuoteAuthor('');
                }
              }}
              className="w-full whitespace-nowrap rounded-xl bg-[#E10600] px-3 py-2 text-xs font-bold text-white hover:brightness-110 cursor-pointer disabled:opacity-50"
            >
              {savingQuotes ? 'Guardando...' : 'Agregar frase'}
            </button>
          </div>
        </div>
      )}

      {isAdmin && (
        <div className="pt-4 border-t border-zinc-200 space-y-3">
          <div>
            <h3 className="text-sm font-extrabold text-zinc-900">Notas por Objetivo (Portal)</h3>
            <p className="text-xs text-zinc-600">
              Mensajes fijos del Coach/Admin mostrados según la meta elegida por el socio.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">
                Perder grasa
              </label>
              <input
                type="text"
                value={recPerderGrasa}
                onChange={(e) => setRecPerderGrasa(e.target.value)}
                placeholder="Ej. Pide evaluación corporal quincenal en recepción."
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 placeholder-zinc-400 focus:border-[#E10600] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">
                Ganar músculo
              </label>
              <input
                type="text"
                value={recGanarMusculo}
                onChange={(e) => setRecGanarMusculo(e.target.value)}
                placeholder="Ej. Registra tus pesos máximos cada viernes en el portal."
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 placeholder-zinc-400 focus:border-[#E10600] focus:outline-none"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              disabled={savingNotes}
              onClick={async () => {
                setSavingNotes(true);
                setQuotesFeedback(null);
                try {
                  const saveRes = await onSaveGymConfig?.(
                    {
                      recomendacionesObjetivo: {
                        ...(gymConfig?.recomendacionesObjetivo || {}),
                        perder_grasa: recPerderGrasa.trim(),
                        ganar_musculo: recGanarMusculo.trim(),
                      },
                    },
                    { stayOnSettings: true }
                  );
                  if (saveRes && (saveRes.cloudOk === false || saveRes.ok === false)) {
                    setQuotesFeedback({
                      ok: false,
                      text:
                        saveRes.message ||
                        'No se pudieron sincronizar las notas por objetivo con Supabase.',
                    });
                  } else {
                    setQuotesFeedback({
                      ok: true,
                      text: 'Notas de objetivo guardadas en Supabase ✓',
                    });
                  }
                } catch (err) {
                  setQuotesFeedback({
                    ok: false,
                    text: err?.message || 'Error guardando notas por objetivo.',
                  });
                } finally {
                  setSavingNotes(false);
                }
              }}
              className="rounded-xl bg-zinc-950 px-4 py-2 text-xs font-bold text-white hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
            >
              {savingNotes ? 'Guardando...' : 'Guardar notas de objetivo'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

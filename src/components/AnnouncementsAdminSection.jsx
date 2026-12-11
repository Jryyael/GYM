import React, { useEffect, useState } from 'react';
import { Calendar, Check, Lock, Megaphone, Plus, Power, Trash2 } from 'lucide-react';
import {
  deleteAnnouncementInCloud,
  fetchAnnouncementsFromCloud,
  isSupabaseConfigured,
  resolveCloudGymFilterId,
  upsertAnnouncementToCloud,
} from '../services/syncEngine';
import { getMexicoDateString } from '../utils/memberEnrich';

const DAY_STATUS_OPTIONS = [
  {
    value: 'normal',
    label: 'Aviso general o evento (normal)',
    badge: 'Aviso general',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  },
  {
    value: 'special_hours',
    label: 'Horario especial (special_hours)',
    badge: 'Horario especial',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  {
    value: 'closed',
    label: 'Gimnasio Cerrado / Día Inhábil (closed · protege racha)',
    badge: 'Cerrado · Racha protegida',
    badgeClass: 'border-red-200 bg-red-50 text-red-800',
  },
];

export default function AnnouncementsAdminSection({
  gymId = 'default',
  initialAnnouncements = [],
  theme,
  isAdmin = true,
  onAnnouncementsChange,
}) {
  const effectiveGymId = resolveCloudGymFilterId(gymId || 'default');
  const [announcements, setAnnouncements] = useState(() =>
    Array.isArray(initialAnnouncements) ? initialAnnouncements : []
  );
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [eventDate, setEventDate] = useState(() => getMexicoDateString());
  const [dayStatus, setDayStatus] = useState('normal');

  useEffect(() => {
    let active = true;
    if (!isSupabaseConfigured()) return undefined;
    setLoading(true);
    fetchAnnouncementsFromCloud(effectiveGymId, { activeOnly: false })
      .then((res) => {
        if (!active) return;
        if (res?.ok && Array.isArray(res.announcements)) {
          setAnnouncements(res.announcements);
          onAnnouncementsChange?.(res.announcements);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [effectiveGymId]);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!isAdmin || saving) return;
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setFeedback({ ok: false, text: 'Escribe un título para el aviso o día especial.' });
      return;
    }
    setSaving(true);
    setFeedback(null);

    const draft = {
      id:
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `ANN-${Date.now()}`,
      title: cleanTitle,
      description: description.trim(),
      event_date: eventDate || getMexicoDateString(),
      active: true,
      gym_id: effectiveGymId,
      day_status: dayStatus,
    };

    try {
      const res = await upsertAnnouncementToCloud(draft);
      if (!res?.ok) {
        setFeedback({
          ok: false,
          text: `Error al guardar en Supabase: ${res?.message || 'verifica conexión y esquema.'}`,
        });
        return;
      }
      const saved = res.announcement || draft;
      setAnnouncements((prev) => {
        const next = [saved, ...(prev || []).filter((a) => a.id !== saved.id)].sort((a, b) =>
          String(b.event_date || '').localeCompare(String(a.event_date || ''))
        );
        onAnnouncementsChange?.(next);
        return next;
      });
      setTitle('');
      setDescription('');
      setEventDate(getMexicoDateString());
      setDayStatus('normal');
      setFeedback({
        ok: true,
        text:
          dayStatus === 'closed'
            ? 'Día cerrado guardado. La racha de todos los socios queda protegida automáticamente.'
            : 'Aviso publicado en la nube para /mi-gym ✓',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (item) => {
    if (!isAdmin || !item?.id) return;
    setFeedback(null);
    const updated = { ...item, active: !item.active };
    const res = await upsertAnnouncementToCloud(updated);
    if (!res?.ok) {
      setFeedback({ ok: false, text: res?.message || 'No se pudo cambiar el estado del aviso.' });
      return;
    }
    const finalRow = res.announcement || updated;
    setAnnouncements((prev) => {
      const next = (prev || []).map((a) => (a.id === finalRow.id ? finalRow : a));
      onAnnouncementsChange?.(next);
      return next;
    });
  };

  const handleDelete = async (item) => {
    if (!isAdmin || !item?.id) return;
    setFeedback(null);
    const res = await deleteAnnouncementInCloud(item.id);
    if (!res?.ok) {
      setFeedback({ ok: false, text: res?.message || 'No se pudo eliminar el aviso.' });
      return;
    }
    setAnnouncements((prev) => {
      const next = (prev || []).filter((a) => a.id !== item.id);
      onAnnouncementsChange?.(next);
      return next;
    });
    setFeedback({ ok: true, text: 'Aviso eliminado de Supabase.' });
  };

  return (
    <section className="rounded-2xl border border-neutral-200 bg-white p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-extrabold text-neutral-950 flex items-center gap-2">
            <Megaphone className="h-4 w-4 text-[#E10600]" />
            Avisos y Días Especiales (public.announcements)
          </h2>
          <p className="text-xs text-neutral-600 mt-0.5">
            Publica avisos en tiempo real para /mi-gym o marca días cerrados para congelar y proteger la racha de los socios (zona America/Mexico_City).
          </p>
        </div>
        <span className="rounded-full border border-neutral-200 bg-neutral-50 px-2.5 py-1 text-[11px] font-mono font-bold text-neutral-700">
          {announcements.filter((a) => a.active !== false).length} activos
        </span>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
            feedback.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {isAdmin && (
        <form
          onSubmit={handleCreate}
          className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 grid grid-cols-1 sm:grid-cols-12 gap-3"
        >
          <div className="sm:col-span-5">
            <label className="block text-xs font-bold text-neutral-700 mb-1">Título</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej. Cerrado por Día Festivo / Horario Navideño"
              className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none"
            />
          </div>

          <div className="sm:col-span-3">
            <label className="block text-xs font-bold text-neutral-700 mb-1">
              Fecha (YYYY-MM-DD)
            </label>
            <input
              type="date"
              value={eventDate}
              onChange={(e) => setEventDate(e.target.value)}
              className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm font-mono text-neutral-950 focus:border-neutral-950 focus:outline-none"
            />
          </div>

          <div className="sm:col-span-4">
            <label className="block text-xs font-bold text-neutral-700 mb-1">
              Estado del día (day_status)
            </label>
            <select
              value={dayStatus}
              onChange={(e) => setDayStatus(e.target.value)}
              className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm font-semibold text-neutral-950 focus:border-neutral-950 focus:outline-none"
            >
              {DAY_STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-9">
            <label className="block text-xs font-bold text-neutral-700 mb-1">
              Descripción
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Detalles para los socios (ej. Abrimos de 8:00 AM a 2:00 PM o tu racha queda protegida)."
              className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none"
            />
          </div>

          <div className="sm:col-span-3 flex items-end">
            <button
              type="submit"
              disabled={saving}
              style={theme?.buttonStyle}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-sm font-bold hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              <Plus className="h-4 w-4 shrink-0" />
              {saving ? 'Publicando...' : 'Publicar aviso'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="text-xs text-neutral-500 py-2">Cargando avisos desde Supabase...</div>
      ) : announcements.length === 0 ? (
        <div className="rounded-xl border border-dashed border-neutral-300 bg-neutral-50 p-4 text-xs text-neutral-600 text-center">
          No hay avisos registrados en <code>public.announcements</code>.
        </div>
      ) : (
        <div className="space-y-2">
          {announcements.map((item) => {
            const opt =
              DAY_STATUS_OPTIONS.find((o) => o.value === item.day_status) || DAY_STATUS_OPTIONS[0];
            return (
              <div
                key={item.id}
                className={`rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  item.active !== false
                    ? 'border-neutral-200 bg-white'
                    : 'border-neutral-200 bg-neutral-100/75 opacity-75'
                }`}
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${opt.badgeClass}`}
                    >
                      {item.day_status === 'closed' && <Lock className="h-3 w-3" />}
                      {opt.badge}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full border border-neutral-200 bg-neutral-50 px-2 py-0.5 font-mono text-[10px] font-bold text-neutral-700">
                      <Calendar className="h-3 w-3" />
                      {item.event_date || 'Sin fecha'}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        item.active !== false
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-neutral-200 text-neutral-600'
                      }`}
                    >
                      {item.active !== false ? 'Activo' : 'Pausado'}
                    </span>
                  </div>
                  <div className="text-sm font-bold text-neutral-950">{item.title}</div>
                  {item.description && (
                    <p className="text-xs text-neutral-600">{item.description}</p>
                  )}
                </div>

                {isAdmin && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleActive(item)}
                      className="inline-flex items-center gap-1 rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-neutral-800 hover:border-neutral-950 cursor-pointer"
                    >
                      {item.active !== false ? (
                        <>
                          <Power className="h-3.5 w-3.5 text-amber-600" /> Pausar
                        </>
                      ) : (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" /> Activar
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(item)}
                      aria-label={`Eliminar aviso ${item.title}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Eliminar
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

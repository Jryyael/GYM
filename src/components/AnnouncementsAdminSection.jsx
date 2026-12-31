import React, { useEffect, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  Image as ImageIcon,
  Lock,
  Megaphone,
  Pencil,
  Plus,
  Power,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  deleteAnnouncementInCloud,
  ensureValidUuid,
  fetchAnnouncementsFromCloud,
  isSupabaseConfigured,
  resolveCloudGymFilterId,
  uploadAnnouncementImagesToStorage,
  upsertAnnouncementToCloud,
} from '../services/syncEngine';
import { getMexicoDateString } from '../utils/memberEnrich';

const DAY_STATUS_OPTIONS = [
  {
    value: 'normal',
    label: 'Aviso general o evento',
    badge: 'Aviso general',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  },
  {
    value: 'special_hours',
    label: 'Horario especial',
    badge: 'Horario especial',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  {
    value: 'closed',
    label: 'Gimnasio Cerrado / Día Inhábil (protege racha)',
    badge: 'Cerrado · Racha protegida',
    badgeClass: 'border-red-200 bg-red-50 text-[#E10600]',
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
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const [editingId, setEditingId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [eventDate, setEventDate] = useState(() => getMexicoDateString());
  const [dayStatus, setDayStatus] = useState('normal');
  const [protectStreak, setProtectStreak] = useState(false);
  const [images, setImages] = useState([]);
  const fileInputRef = useRef(null);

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

  const resetForm = () => {
    setEditingId('');
    setTitle('');
    setDescription('');
    setEventDate(getMexicoDateString());
    setDayStatus('normal');
    setProtectStreak(false);
    setImages([]);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleFilesSelected = async (e) => {
    const fileList = Array.from(e.target?.files || []);
    if (fileList.length === 0) return;
    setUploadingPhotos(true);
    setFeedback(null);
    try {
      const uploadRes = await uploadAnnouncementImagesToStorage(fileList, effectiveGymId);
      if (uploadRes.urls && uploadRes.urls.length > 0) {
        setImages((prev) => [...prev, ...uploadRes.urls]);
      }
      if (!uploadRes.ok) {
        setFeedback({
          ok: false,
          text:
            uploadRes.errorMessage ||
            'No se pudieron subir las fotos a la nube. Verifica tu conexión e inténtalo de nuevo.',
        });
      } else {
        setFeedback({
          ok: true,
          text: `${uploadRes.urls.length} foto(s) subida(s) correctamente ✓`,
        });
      }
    } finally {
      setUploadingPhotos(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleStartEdit = (item) => {
    if (!item) return;
    const itemStatus = item.day_status || 'normal';
    setEditingId(item.id);
    setTitle(item.title || '');
    setDescription(item.description || '');
    setEventDate(item.event_date || getMexicoDateString());
    setDayStatus(itemStatus);
    setProtectStreak(
      typeof item.protect_streak === 'boolean' ? item.protect_streak : itemStatus === 'closed'
    );
    setImages(Array.isArray(item.images) ? item.images : []);
    setFeedback(null);
  };

  const handleDayStatusChange = (nextStatus) => {
    setDayStatus(nextStatus);
    setProtectStreak(nextStatus === 'closed' || nextStatus === 'special_hours');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!isAdmin || saving || uploadingPhotos) return;
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setFeedback({ ok: false, text: 'Escribe un título para el aviso o día especial.' });
      return;
    }
    setSaving(true);
    setFeedback(null);

    const existingItem = editingId ? announcements.find((a) => a.id === editingId) : null;
    const draft = {
      id: ensureValidUuid(editingId),
      title: cleanTitle,
      description: description.trim(),
      event_date: eventDate || getMexicoDateString(),
      active: existingItem ? existingItem.active !== false : true,
      gym_id: effectiveGymId,
      day_status: dayStatus,
      protect_streak: Boolean(protectStreak),
      images: Array.isArray(images) ? images.filter(Boolean) : [],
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
      const wasEditing = Boolean(editingId);
      const savedProtected = Boolean(protectStreak);
      resetForm();
      setFeedback({
        ok: true,
        text: wasEditing
          ? 'Aviso actualizado en la nube ✓'
          : dayStatus === 'closed' || savedProtected
          ? 'Guardado ✓ La racha de los socios queda protegida este día.'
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
    if (editingId === item.id) resetForm();
    setAnnouncements((prev) => {
      const next = (prev || []).filter((a) => a.id !== item.id);
      onAnnouncementsChange?.(next);
      return next;
    });
    setFeedback({ ok: true, text: 'Aviso eliminado de Supabase.' });
  };

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white text-zinc-900 p-5 sm:p-6 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-extrabold text-zinc-900 flex items-center gap-2">
            <Megaphone className="h-4 w-4 text-[#E10600]" />
            Avisos y Días Especiales
          </h2>
          <p className="text-xs text-zinc-600 mt-0.5">
            Publica avisos con galería de fotos o marca días cerrados para congelar y proteger la racha de los socios en el horario local.
          </p>
        </div>
        <span className="rounded-full border border-zinc-200 bg-slate-50 px-2.5 py-1 text-[11px] font-mono font-bold text-zinc-800">
          {announcements.filter((a) => a.active !== false).length} activos
        </span>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
            feedback.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {isAdmin && (
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-zinc-200 bg-slate-50 p-4 grid grid-cols-1 sm:grid-cols-12 gap-3"
        >
          {editingId && (
            <div className="sm:col-span-12 flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800">
              <span>Editando aviso existente</span>
              <button
                type="button"
                onClick={resetForm}
                className="inline-flex items-center gap-1 text-zinc-700 hover:text-zinc-900 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" /> Cancelar edición
              </button>
            </div>
          )}

          <div className="sm:col-span-5">
            <label className="block text-xs font-bold text-zinc-700 mb-1">Título</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej. Cerrado por Día Festivo / Torneo Black Horse"
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder-zinc-400 focus:border-[#E10600] focus:outline-none"
            />
          </div>

          <div className="min-w-0 sm:col-span-3">
            <label className="block text-xs font-bold text-zinc-700 mb-1">
              Fecha
            </label>
            <input
              type="date"
              value={eventDate}
              onChange={(e) => setEventDate(e.target.value)}
              className="w-full max-w-full min-w-0 box-border block appearance-none rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm font-mono text-zinc-900 focus:border-[#E10600] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-4">
            <label className="block text-xs font-bold text-zinc-700 mb-1">
              Tipo de día
            </label>
            <select
              value={dayStatus}
              onChange={(e) => handleDayStatusChange(e.target.value)}
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm font-semibold text-zinc-900 focus:border-[#E10600] focus:outline-none"
            >
              {DAY_STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-12 rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-bold text-zinc-900 flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                <span>Proteger rachas este día</span>
              </div>
              <p className="text-[11px] text-zinc-600 leading-snug mt-0.5">
                Si el gym cierra antes, quienes no alcancen a venir no pierden su racha; quienes sí vengan suman +1 normal.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={protectStreak}
              onClick={() => setProtectStreak((v) => !v)}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer shrink-0 ${
                protectStreak ? 'bg-emerald-600' : 'bg-zinc-300'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                  protectStreak ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <div className="sm:col-span-12">
            <label className="block text-xs font-bold text-zinc-700 mb-1">
              Descripción completa
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Detalles completos para mostrar en el modal del portal móvil..."
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder-zinc-400 focus:border-[#E10600] focus:outline-none"
            />
          </div>

          {/* Galería de fotos */}
          <div className="sm:col-span-9 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/*"
                onChange={handleFilesSelected}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingPhotos}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-bold text-zinc-800 hover:border-zinc-500 disabled:opacity-50 cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5 text-[#E10600]" />
                {uploadingPhotos ? 'Subiendo fotos...' : 'Subir 1 o múltiples fotos'}
              </button>
              <span className="text-[11px] text-zinc-600">
                Galería adjunta ({images.length} foto(s))
              </span>
            </div>

            {images.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {images.map((url, idx) => (
                  <div
                    key={`${url}-${idx}`}
                    className="relative h-14 w-14 rounded-lg border border-zinc-200 bg-white overflow-hidden"
                  >
                    <img
                      src={url}
                      alt={`Foto aviso ${idx + 1}`}
                      className="h-full w-full object-cover"
                    />
                    <button
                      type="button"
                      aria-label={`Quitar foto ${idx + 1}`}
                      onClick={() =>
                        setImages((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="absolute top-0.5 right-0.5 rounded-full bg-black/80 p-0.5 text-white hover:bg-[#E10600] cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="sm:col-span-3 flex items-end">
            <button
              type="submit"
              disabled={saving || uploadingPhotos}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#E10600] px-4 py-2 text-sm font-bold text-white hover:brightness-110 disabled:opacity-50 cursor-pointer shadow-sm"
            >
              <Plus className="h-4 w-4 shrink-0" />
              {saving
                ? 'Guardando...'
                : editingId
                ? 'Guardar cambios'
                : 'Publicar aviso'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="text-xs text-zinc-600 py-2">Cargando avisos...</div>
      ) : announcements.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-300 bg-slate-50 p-4 text-xs text-zinc-600 text-center">
          No hay avisos publicados aún.
        </div>
      ) : (
        <div className="space-y-2">
          {announcements.map((item) => {
            const opt =
              DAY_STATUS_OPTIONS.find((o) => o.value === item.day_status) || DAY_STATUS_OPTIONS[0];
            const itemImages = Array.isArray(item.images) ? item.images : [];
            return (
              <div
                key={item.id}
                className={`rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  item.active !== false
                    ? 'border-zinc-200 bg-slate-50/70'
                    : 'border-zinc-200 bg-slate-100 opacity-70'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  {itemImages[0] && (
                    <div className="relative h-14 w-14 rounded-lg border border-zinc-200 overflow-hidden shrink-0">
                      <img
                        src={itemImages[0]}
                        alt={item.title}
                        className="h-full w-full object-cover"
                      />
                      {itemImages.length > 1 && (
                        <span className="absolute bottom-0.5 right-0.5 rounded bg-black/85 px-1 py-0.2 font-mono text-[9px] font-bold text-white">
                          +{itemImages.length - 1}
                        </span>
                      )}
                    </div>
                  )}

                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${opt.badgeClass}`}
                      >
                        {item.day_status === 'closed' && <Lock className="h-3 w-3" />}
                        {opt.badge}
                      </span>
                      {(item.protect_streak || item.day_status === 'closed') &&
                        item.day_status !== 'closed' && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                            ✓ Racha protegida
                          </span>
                        )}
                      <span className="inline-flex items-center gap-1 rounded-full border border-zinc-200 bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-zinc-700">
                        <Calendar className="h-3 w-3" />
                        {item.event_date || 'Sin fecha'}
                      </span>
                      {itemImages.length > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-zinc-200 bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-zinc-700">
                          <ImageIcon className="h-3 w-3" />
                          {itemImages.length}
                        </span>
                      )}
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          item.active !== false
                            ? 'bg-emerald-50 border border-emerald-200 text-emerald-700'
                            : 'bg-zinc-200 text-zinc-600'
                        }`}
                      >
                        {item.active !== false ? 'Activo' : 'Pausado'}
                      </span>
                    </div>
                    <div className="text-sm font-bold text-zinc-900">{item.title}</div>
                    {item.description && (
                      <p className="text-xs text-zinc-600 line-clamp-2">{item.description}</p>
                    )}
                  </div>
                </div>

                {isAdmin && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleStartEdit(item)}
                      className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-800 hover:border-zinc-400 cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" /> Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleActive(item)}
                      className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-800 hover:border-zinc-400 cursor-pointer"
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

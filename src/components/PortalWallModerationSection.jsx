import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import {
  deleteCommunityCommentInCloud,
  deleteCommunityPostAsSuperAdminInCloud,
  fetchAllCommunityForModerationInCloud,
  isSupabaseConfigured,
  resolveCloudGymFilterId,
} from '../services/syncEngine';

/**
 * Moderación del Muro del gimnasio (revela identidad real de publicaciones anónimas).
 * Reutilizado desde la pestaña Portal -> Muro.
 */
export default function PortalWallModerationSection({ gymId = 'default', isAdmin = true }) {
  const portalGymFilterId = resolveCloudGymFilterId(gymId || 'default');
  const [wallModPosts, setWallModPosts] = useState([]);
  const [wallModComments, setWallModComments] = useState([]);
  const [wallModLoading, setWallModLoading] = useState(false);
  const [wallModError, setWallModError] = useState('');
  const [wallModFilter, setWallModFilter] = useState('all'); // 'all' | 'anonymous'
  const [wallModConfirmKey, setWallModConfirmKey] = useState('');
  const [wallModBusyKey, setWallModBusyKey] = useState('');

  const loadWallModeration = useCallback(async () => {
    if (!isSupabaseConfigured()) return;
    setWallModLoading(true);
    setWallModError('');
    try {
      const res = await fetchAllCommunityForModerationInCloud({
        gymId: portalGymFilterId,
        limit: 40,
      });
      if (!res?.ok) {
        setWallModError(res?.message || 'No se pudo cargar la moderación del muro.');
        return;
      }
      setWallModPosts(Array.isArray(res.posts) ? res.posts : []);
      setWallModComments(Array.isArray(res.comments) ? res.comments : []);
    } finally {
      setWallModLoading(false);
    }
  }, [portalGymFilterId]);

  useEffect(() => {
    loadWallModeration();
  }, [loadWallModeration]);

  const handleDeleteWallModItem = async (kind, item) => {
    if (!isAdmin || !item?.id) return;
    const itemKey = `${kind}:${item.id}`;
    setWallModBusyKey(itemKey);
    setWallModError('');
    try {
      const res =
        kind === 'comment'
          ? await deleteCommunityCommentInCloud(item.id)
          : await deleteCommunityPostAsSuperAdminInCloud(item.id);
      if (!res?.ok) {
        setWallModError(res?.message || 'No se pudo eliminar la publicación.');
        return;
      }
      if (kind === 'comment') {
        setWallModComments((prev) => prev.filter((c) => c.id !== item.id));
      } else {
        setWallModPosts((prev) => prev.filter((p) => p.id !== item.id));
      }
      setWallModConfirmKey('');
    } finally {
      setWallModBusyKey('');
    }
  };

  const combined = [
    ...wallModPosts.map((p) => ({ ...p, _modKind: 'post' })),
    ...wallModComments.map((c) => ({ ...c, _modKind: 'comment' })),
  ]
    .filter((it) => wallModFilter !== 'anonymous' || it.is_anonymous)
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
    .slice(0, 40);

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white text-zinc-900 p-5 sm:p-6 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-extrabold text-zinc-900 flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#E10600]" />
            Moderación del Muro
          </h2>
          <p className="text-xs text-zinc-600 mt-0.5">
            Revisa publicaciones y comentarios recientes de tu gimnasio, incluyendo la identidad real de publicaciones anónimas.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setWallModFilter('all')}
            className={`rounded-full border px-2.5 py-1 text-xs font-bold cursor-pointer ${
              wallModFilter === 'all'
                ? 'border-zinc-900 bg-zinc-900 text-white'
                : 'border-zinc-200 bg-slate-50 text-zinc-700'
            }`}
          >
            Todos ({wallModPosts.length + wallModComments.length})
          </button>
          <button
            type="button"
            onClick={() => setWallModFilter('anonymous')}
            className={`rounded-full border px-2.5 py-1 text-xs font-bold cursor-pointer ${
              wallModFilter === 'anonymous'
                ? 'border-amber-600 bg-amber-500 text-white'
                : 'border-amber-200 bg-amber-50 text-amber-800'
            }`}
          >
            Solo Anónimos
          </button>
          <button
            type="button"
            disabled={wallModLoading}
            onClick={loadWallModeration}
            className="inline-flex items-center gap-1 rounded-full border border-zinc-200 bg-white px-2.5 py-1 text-xs font-semibold text-zinc-800 hover:border-zinc-400 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`h-3 w-3 ${wallModLoading ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </button>
        </div>
      </div>

      {wallModError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
          {wallModError}
        </div>
      )}

      {combined.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-200 bg-slate-50/70 p-4 text-center text-xs text-zinc-600">
          {wallModLoading
            ? 'Cargando actividad del Muro...'
            : 'No hay publicaciones o comentarios para mostrar en esta sucursal.'}
        </div>
      ) : (
        <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
          {combined.map((item) => {
            const isComment = item._modKind === 'comment';
            const itemKey = `${item._modKind}:${item.id}`;
            const isConfirming = wallModConfirmKey === itemKey;
            const isBusy = wallModBusyKey === itemKey;
            return (
              <div
                key={`admin-mod-${itemKey}`}
                className="rounded-xl border border-zinc-200 bg-slate-50/80 p-3 flex flex-col sm:flex-row sm:items-start justify-between gap-2.5"
              >
                <div className="min-w-0 space-y-1 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${
                        isComment
                          ? 'border-sky-200 bg-sky-50 text-sky-700'
                          : 'border-zinc-200 bg-white text-zinc-700'
                      }`}
                    >
                      {isComment ? 'Comentario' : 'Publicación'}
                    </span>
                    {item.is_anonymous ? (
                      <span className="rounded-full border border-amber-300 bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                        Anónimo · Real: {item.real_author_name}
                      </span>
                    ) : (
                      <span className="text-xs font-bold text-zinc-900">
                        {item.real_author_name}
                      </span>
                    )}
                  </div>
                  {item.content && (
                    <p className="text-xs text-zinc-700 whitespace-pre-wrap break-words">
                      {item.content}
                    </p>
                  )}
                  {item.photo_url && (
                    <img
                      src={item.photo_url}
                      alt="Adjunto en Muro"
                      className="max-h-28 rounded-lg border border-zinc-200 object-cover"
                    />
                  )}
                </div>

                {isAdmin && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    {!isConfirming ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setWallModConfirmKey(itemKey)}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Eliminar</span>
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setWallModConfirmKey('')}
                          className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-700 cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDeleteWallModItem(item._modKind, item)}
                          className="rounded-lg bg-[#E10600] px-2.5 py-1.5 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
                        >
                          {isBusy ? 'Borrando...' : 'Confirmar'}
                        </button>
                      </>
                    )}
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

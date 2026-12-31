import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Dumbbell, Gift, Mail, Megaphone, Sparkles, X } from 'lucide-react';
import { getMexicoDateString } from '../utils/memberEnrich';

function formatInboxDate(iso = '') {
  const s = String(iso || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
  if (s === getMexicoDateString()) return 'Hoy';
  const [y, m, d] = s.split('-');
  return `${d}/${m}/${y.slice(2)}`;
}

/**
 * Bandeja / Buzón de Regalos oficiales de 'Yael' dentro de `/mi-gym`.
 */
export default function MemberInboxModal({
  isOpen = false,
  items = [],
  claimingGiftId = '',
  onClose,
  onClaimItem,
}) {
  const [localClaimingId, setLocalClaimingId] = useState('');
  const [feedbackMsg, setFeedbackMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const safeItems = Array.isArray(items) ? items : [];
  const pendingItems = safeItems.filter((it) => it && !it.claimed_at);
  const claimedItems = safeItems.filter((it) => it && it.claimed_at);
  const activeClaimingId = String(claimingGiftId || localClaimingId || '').trim();

  const handleClaim = async (item) => {
    if (!item?.id || activeClaimingId || !onClaimItem) return;
    setLocalClaimingId(String(item.id));
    setErrorMsg('');
    setFeedbackMsg('');
    try {
      const res = await onClaimItem(item);
      if (res?.ok === false) {
        setErrorMsg(res?.message || 'No se pudo reclamar este regalo.');
        return;
      }
      setFeedbackMsg(
        res?.message ||
          (item.kind === 'reward_skin'
            ? 'Skin exclusiva desbloqueada y activada ✓'
            : item.kind === 'routine_gift'
            ? 'Rutina agregada y activada en tu perfil ✓'
            : 'Mensaje marcado como leído ✓')
      );
    } finally {
      setLocalClaimingId('');
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="bh-member-inbox-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          role="dialog"
          aria-modal="true"
          aria-label="Buzón de regalos"
          onClick={onClose}
          className="fixed inset-0 z-[92] flex items-end sm:items-center justify-center bg-black/85 backdrop-blur-md p-3 sm:p-4"
        >
          <motion.div
            key="bh-member-inbox-sheet"
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 18, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 360, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-white/12 bg-[#0A0B0F] text-white shadow-[0_28px_70px_rgba(0,0,0,0.9)] flex flex-col max-h-[86dvh] overflow-hidden"
          >
            {/* Header fijo */}
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/[0.08] shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="h-9 w-9 rounded-2xl border border-amber-400/35 bg-amber-500/12 flex items-center justify-center text-amber-300 shrink-0">
                  <Gift className="h-4.5 w-4.5" />
                </span>
                <div className="min-w-0">
                  <h2 className="text-sm font-black tracking-tight text-white truncate">
                    Buzón de Regalos
                  </h2>
                  <p className="text-[11px] text-zinc-400 truncate">
                    Envíos oficiales de <strong className="text-zinc-200">Yael</strong>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar buzón"
                className="h-8 w-8 rounded-full border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-zinc-300 cursor-pointer shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Cuerpo scrollable */}
            <div className="p-4 sm:p-5 overflow-y-auto overscroll-contain space-y-4 flex-1">
              {feedbackMsg && (
                <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/12 px-3.5 py-2.5 text-xs font-bold text-emerald-200">
                  {feedbackMsg}
                </div>
              )}
              {errorMsg && (
                <div className="rounded-2xl border border-red-500/40 bg-red-950/50 px-3.5 py-2.5 text-xs font-bold text-red-200">
                  {errorMsg}
                </div>
              )}

              {safeItems.length === 0 ? (
                <div className="py-10 px-4 text-center space-y-2.5">
                  <div className="mx-auto h-12 w-12 rounded-2xl border border-white/10 bg-white/[0.04] flex items-center justify-center text-zinc-500">
                    <Mail className="h-5 w-5" />
                  </div>
                  <div className="text-sm font-bold text-zinc-200">Tu buzón está limpio</div>
                  <p className="text-xs text-zinc-400 max-w-xs mx-auto leading-relaxed">
                    Cuando Yael te envíe skins exclusivas, rutinas especiales o avisos VIP aparecerán aquí.
                  </p>
                </div>
              ) : (
                <>
                  {pendingItems.length > 0 && (
                    <div className="space-y-2.5">
                      <div className="text-[10px] font-black uppercase tracking-[0.18em] text-amber-300 px-0.5">
                        Pendientes ({pendingItems.length})
                      </div>
                      {pendingItems.map((item) => {
                        const isBusy = activeClaimingId === String(item.id);
                        const KindIcon =
                          item.kind === 'reward_skin'
                            ? Sparkles
                            : item.kind === 'routine_gift'
                            ? Dumbbell
                            : Megaphone;
                        const claimCtaLabel =
                          item.kind === 'reward_skin'
                            ? 'Reclamar skin'
                            : item.kind === 'routine_gift'
                            ? 'Reclamar rutina'
                            : 'Marcar como leído';
                        return (
                          <div
                            key={item.id}
                            className="rounded-2xl border border-amber-400/40 bg-gradient-to-br from-[#1C160C] via-[#111117] to-[#0A0A0E] p-4 space-y-3 shadow-[0_12px_28px_rgba(0,0,0,0.65)]"
                          >
                            <div className="flex items-start justify-between gap-2.5">
                              <div className="flex items-start gap-2.5 min-w-0">
                                <span className="h-8 w-8 rounded-xl border border-amber-400/35 bg-amber-500/15 flex items-center justify-center text-amber-300 shrink-0 mt-0.5">
                                  <KindIcon className="h-4 w-4" />
                                </span>
                                <div className="min-w-0 space-y-0.5">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="rounded-full bg-amber-400/20 border border-amber-400/35 px-2 py-0.2 text-[9px] font-black uppercase tracking-wider text-amber-200">
                                      De Yael
                                    </span>
                                    {item.created_at && (
                                      <span className="text-[10px] font-mono text-zinc-400">
                                        {formatInboxDate(item.created_at)}
                                      </span>
                                    )}
                                  </div>
                                  <h3 className="text-sm font-black text-white leading-snug">
                                    {item.title}
                                  </h3>
                                </div>
                              </div>
                            </div>

                            {item.message && (
                              <p className="text-xs text-zinc-300 leading-relaxed whitespace-pre-line">
                                {item.message}
                              </p>
                            )}

                            <button
                              type="button"
                              disabled={Boolean(activeClaimingId)}
                              onClick={() => handleClaim(item)}
                              className="w-full rounded-xl bg-gradient-to-r from-amber-500 via-amber-400 to-yellow-400 hover:brightness-105 disabled:opacity-55 py-2.5 px-4 text-xs font-black text-zinc-950 shadow-lg cursor-pointer transition"
                            >
                              {isBusy ? 'Procesando...' : claimCtaLabel}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {claimedItems.length > 0 && (
                    <div className="space-y-2 pt-1">
                      <div className="text-[10px] font-black uppercase tracking-[0.18em] text-zinc-500 px-0.5">
                        Reclamados ({claimedItems.length})
                      </div>
                      {claimedItems.map((item) => (
                        <div
                          key={item.id}
                          className="rounded-2xl border border-white/[0.07] bg-white/[0.025] px-3.5 py-3 flex items-start justify-between gap-3 opacity-80"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-1.5 text-[10px] font-bold text-zinc-400">
                              <span>De Yael</span>
                              {item.created_at && <span>· {formatInboxDate(item.created_at)}</span>}
                            </div>
                            <div className="text-xs font-bold text-zinc-200 truncate">
                              {item.title}
                            </div>
                            {item.message && (
                              <div className="text-[11px] text-zinc-400 line-clamp-2">
                                {item.message}
                              </div>
                            )}
                          </div>
                          <span className="shrink-0 inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                            <Check className="h-3 w-3" /> Reclamado
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

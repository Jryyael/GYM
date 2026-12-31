import React from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { Check, Lock, X } from 'lucide-react';
import RankEmblemSVG from './RankEmblemSVG';
import { EXERCISE_RANK_TIERS } from '../utils/exerciseRanks';

function resolveTierAccentHex(tierId = '') {
  const tKey = String(tierId || '').toLowerCase();
  if (tKey.startsWith('diamond')) return '#C084FC';
  if (tKey.startsWith('platinum')) return '#38BDF8';
  if (tKey.startsWith('gold')) return '#FACC15';
  if (tKey.startsWith('silver')) return '#CBD5E1';
  if (tKey.startsWith('bronze')) return '#F97316';
  return '#71717A';
}

/**
 * Escalera vertical de rangos de fuerza competitiva con emblemas metálicos y safe-area iOS.
 */
export default function RankLadderModal({
  isOpen = false,
  onClose,
  globalTier = EXERCISE_RANK_TIERS[0],
  globalAvg1RM = 0,
}) {
  if (!isOpen) return null;

  const safeAvg1RM = Number(globalAvg1RM || 0);
  let currentGlobalIdx = EXERCISE_RANK_TIERS.findIndex((t) => t.id === globalTier?.id);
  if (currentGlobalIdx < 0) currentGlobalIdx = 0;

  const nextTier =
    currentGlobalIdx < EXERCISE_RANK_TIERS.length - 1
      ? EXERCISE_RANK_TIERS[currentGlobalIdx + 1]
      : null;
  const currentMin = Number(EXERCISE_RANK_TIERS[currentGlobalIdx]?.min1RM || 0);
  const nextMin = Number(nextTier?.min1RM || 0);
  const progressPct = !nextTier
    ? 100
    : safeAvg1RM <= 0
    ? 0
    : Math.min(99, Math.max(6, Math.round(((safeAvg1RM - currentMin) / Math.max(1, nextMin - currentMin)) * 100)));

  const ladderNode = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Escalera de Rangos"
      onClick={onClose}
      style={{
        paddingTop: 'max(env(safe-area-inset-top, 0px), 0.75rem)',
        paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 0.75rem)',
      }}
      className="fixed inset-0 z-[115] flex items-end sm:items-center justify-center bg-black/85 backdrop-blur-md px-2.5 sm:px-4 animate-bh-pop"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md max-h-[88dvh] flex flex-col rounded-3xl border border-white/15 bg-[#0B0C10] text-white shadow-2xl overflow-hidden"
      >
        <div className="shrink-0 flex items-center justify-between gap-3 px-5 py-4 border-b border-white/10 bg-[#0B0C10]">
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-zinc-400">
              ESCALERA COMPLETA DE FUERZA
            </div>
            <h2 className="text-lg font-black text-white leading-tight truncate bh-tabular">
              Todos los Rangos · {safeAvg1RM} kg 1RM
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar escalera de rangos"
            className="h-9 w-9 rounded-full border border-white/15 bg-white/[0.06] hover:bg-white/[0.14] flex items-center justify-center text-zinc-200 bh-press cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div
          className="flex-1 overflow-y-auto px-4 py-4 space-y-2.5"
          style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 1.5rem)' }}
        >
          <div className="relative space-y-2.5 pl-6">
            {/* Línea vertical de progreso conectando toda la escalera */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-[10px] top-6 bottom-6 w-[2px] rounded-full bg-white/[0.08]"
            />

            {EXERCISE_RANK_TIERS.map((tier, idx) => {
              const isCurrent = idx === currentGlobalIdx;
              const isUnlocked = idx < currentGlobalIdx;
              const missingKg = Math.max(0.5, Number((tier.min1RM - safeAvg1RM).toFixed(1)));
              const tierAccentHex = resolveTierAccentHex(tier.id);

              return (
                <motion.div
                  key={tier.id}
                  initial={{ opacity: 0, x: -12 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{
                    type: 'spring',
                    stiffness: 340,
                    damping: 26,
                    delay: idx * 0.045,
                  }}
                  className="relative"
                >
                  {/* Nodo indicador sobre la línea vertical */}
                  <span
                    aria-hidden="true"
                    style={
                      isCurrent
                        ? {
                            backgroundColor: tierAccentHex,
                            boxShadow: `0 0 12px ${tierAccentHex}`,
                            borderColor: '#FFFFFF',
                          }
                        : isUnlocked
                        ? {
                            backgroundColor: '#10B981',
                            borderColor: '#34D399',
                          }
                        : {
                            backgroundColor: '#18181B',
                            borderColor: 'rgba(255,255,255,0.2)',
                          }
                    }
                    className={`absolute -left-[19px] top-1/2 -translate-y-1/2 h-3 w-3 rounded-full border-2 ${
                      isCurrent ? 'scale-125' : ''
                    }`}
                  />

                  <div
                    style={
                      isCurrent
                        ? {
                            borderColor: `${tierAccentHex}99`,
                            boxShadow: `0 12px 32px -6px ${tierAccentHex}66`,
                          }
                        : undefined
                    }
                    className={`relative overflow-hidden rounded-2xl border p-3.5 transition ${
                      isCurrent
                        ? 'bg-gradient-to-br from-white/[0.11] via-[#14151E] to-[#0B0C10]'
                        : isUnlocked
                        ? 'border-emerald-500/20 bg-emerald-500/[0.04]'
                        : 'border-white/[0.07] bg-white/[0.02] opacity-75'
                    }`}
                  >
                    {isCurrent && (
                      <motion.div
                        aria-hidden="true"
                        animate={{ opacity: [0.18, 0.42, 0.18] }}
                        transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
                        style={{ backgroundColor: tierAccentHex }}
                        className="pointer-events-none absolute -top-10 -right-8 h-28 w-28 rounded-full blur-2xl"
                      />
                    )}
                    {isCurrent && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-y-0 left-0 w-24 bg-gradient-to-r from-transparent via-white/18 to-transparent bh-shimmer-sweep"
                      />
                    )}

                    <div className="relative flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <RankEmblemSVG tierId={tier.id} size="md" animated={isCurrent} />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-black text-white truncate">
                              {tier.name}
                            </span>
                            {isCurrent && (
                              <span
                                style={{
                                  borderColor: `${tierAccentHex}77`,
                                  backgroundColor: `${tierAccentHex}24`,
                                  color: '#FFFFFF',
                                }}
                                className="rounded-full border px-2 py-0.5 text-[10px] font-black uppercase tracking-wider"
                              >
                                Nivel actual
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-zinc-400 bh-tabular mt-0.5">
                            {tier.min1RM > 0 ? `Desde ${tier.min1RM} kg 1RM` : 'Punto de partida'}
                          </div>
                        </div>
                      </div>

                      <div className="shrink-0">
                        {isUnlocked ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/12 px-2.5 py-1 text-[10px] font-bold text-emerald-300">
                            <Check className="h-3 w-3" />
                            <span>Logrado</span>
                          </span>
                        ) : !isCurrent ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[10px] font-bold text-zinc-400 bh-tabular">
                            <Lock className="h-3 w-3" />
                            <span>+{missingKg} kg</span>
                          </span>
                        ) : null}
                      </div>
                    </div>

                    {isCurrent && (
                      <div className="relative mt-3 pt-2.5 border-t border-white/[0.08] space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] font-bold bh-tabular">
                          <span className="text-zinc-300">
                            {nextTier ? `Siguiente: ${nextTier.name}` : 'Máximo rango alcanzado'}
                          </span>
                          <span style={{ color: tierAccentHex }}>
                            {nextTier
                              ? `+${Math.max(0.5, Number((nextTier.min1RM - safeAvg1RM).toFixed(1)))} kg`
                              : `${safeAvg1RM} kg`}
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-white/[0.08] overflow-hidden">
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: `${progressPct}%` }}
                            transition={{ type: 'spring', stiffness: 220, damping: 24, delay: idx * 0.045 }}
                            className={`h-full rounded-full ${tier.colorClasses.bar}`}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </motion.div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(ladderNode, document.body) : ladderNode;
}

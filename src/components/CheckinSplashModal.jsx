import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRightLeft, Check, Copy, ExternalLink, Flame, X } from 'lucide-react';
import { getMachineAlternatives } from '../utils/routineEngine';
import SafeImage from './SafeImage';

export default function CheckinSplashModal({
  display,
  gymConfig,
  theme,
  onClose,
}) {
  const [swaps, setSwaps] = useState({});
  const [openAltUid, setOpenAltUid] = useState(null);
  const [copied, setCopied] = useState(false);

  // Close on ANY key press
  useEffect(() => {
    const handleKeyDown = () => {
      onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const { member = {}, routine = {}, whatsapp = {} } = display || {};
  const simMap = new Map((routine?.simulatedMachines || []).map((m) => [m.id, m]));

  const exercises = (routine?.exercises || []).map((ex) => {
    const swappedId = swaps[ex.uid];
    if (swappedId && simMap.has(swappedId)) {
      return { ...ex, machine: simMap.get(swappedId) };
    }
    return ex;
  });

  const handleCopyWhatsApp = async (e) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(whatsapp.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback ignored silently
    }
  };

  const statusText = String(
    member?.estadoEtiqueta || member?.estado || member?.status || ''
  ).toLowerCase();
  const isAlertStatus = Boolean(
    member?.bloqueado ||
      member?.accesoPermitido === false ||
      /vencid|expir|bloque|restring|mora|adeudo/.test(statusText)
  );
  const streakCount = Math.max(0, Number(member?.rachaActual ?? member?.streak ?? 0) || 0);
  const isFeaturedStreak = !isAlertStatus && streakCount >= 5;

  const haloColorCls = isAlertStatus
    ? 'border-red-500/75 bg-red-500/20'
    : isFeaturedStreak
    ? 'border-amber-400/80 bg-amber-400/20'
    : 'border-emerald-400/80 bg-emerald-400/20';

  const avatarRingCls = isAlertStatus
    ? 'border-2 border-red-400 shadow-[0_0_22px_rgba(239,68,68,0.45)]'
    : isFeaturedStreak
    ? 'border-2 border-amber-300 shadow-[0_0_24px_rgba(251,191,36,0.45)]'
    : 'border-2 border-emerald-400 shadow-[0_0_22px_rgba(16,185,129,0.4)]';

  return (
    <AnimatePresence mode="wait">
      {display && (
        <motion.div
          key={member?.id || 'checkin-splash-backdrop'}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[2px] p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ type: 'spring', stiffness: 460, damping: 32, duration: 0.28 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-2xl border border-neutral-200 bg-white shadow-2xl overflow-hidden"
          >
            {/* Top Member Welcome Header */}
            <div className="flex items-center justify-between border-b border-neutral-200 px-6 py-4 bg-neutral-950 text-white">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="relative shrink-0">
                  <motion.span
                    aria-hidden="true"
                    initial={{ scale: 0.8, opacity: 0.85 }}
                    animate={{ scale: 1.55, opacity: 0 }}
                    transition={{ duration: 0.34, ease: 'easeOut' }}
                    className={`pointer-events-none absolute inset-0 rounded-xl border-2 ${haloColorCls}`}
                  />
                  <SafeImage
                    src={member.fotoUrl}
                    fallbackLabel={member.nombre}
                    className={`relative z-10 h-14 w-14 rounded-xl bg-white/10 text-white ${avatarRingCls}`}
                  />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] uppercase tracking-wider text-neutral-400">
                      Acceso Concedido · Puerta abierta 5s
                    </span>
                    {streakCount > 0 && (
                      <motion.span
                        initial={{ scale: 0.72, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        transition={{ type: 'spring', stiffness: 520, damping: 22, delay: 0.06 }}
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-black ${
                          isFeaturedStreak
                            ? 'border-amber-400/60 bg-amber-400/20 text-amber-200'
                            : 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
                        }`}
                      >
                        <Flame className="h-3 w-3 shrink-0" />
                        <span>{streakCount}d racha</span>
                      </motion.span>
                    )}
                  </div>
                  <h2 className="text-lg font-bold tracking-tight truncate">
                    ¡Bienvenido, {member.nombre}!
                  </h2>
                  <div className="text-xs text-neutral-300 truncate">
                    {member.estadoEtiqueta} · Vence {member.fechaVencimiento} · Objetivo:{' '}
                    {member.objetivo}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-2 text-neutral-400 hover:bg-white/10 hover:text-white cursor-pointer shrink-0"
                title="Cerrar (o presiona cualquier tecla)"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

        {/* Anti-Saturation Routine */}
        <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-neutral-950">
                Rutina Sugerida Anti-Saturación ({routine?.summary?.totalDurationMin || 45} min)
              </h3>
              <p className="text-sm text-neutral-500">
                Estimación sujeta a ocupación real en piso. Si una estación está llena, cámbiala:
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            {exercises.map((ex) => {
              const alts = getMachineAlternatives(ex.machine, routine.simulatedMachines, 2);
              const isOpen = openAltUid === ex.uid;
              return (
                <div
                  key={ex.uid}
                  className="rounded-xl border border-neutral-200 bg-neutral-50 p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm">
                      <span className="font-mono font-bold text-neutral-950 mr-2">
                        #{ex.ordenFinal}
                      </span>
                      <span className="font-bold text-neutral-950">{ex.machine.nombre}</span>
                      <span className="text-neutral-600 ml-2">
                        {ex.series}×{ex.reps} · {ex.machine.ocupacionActual}% uso est.
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => setOpenAltUid(isOpen ? null : ex.uid)}
                      className="inline-flex items-center gap-1 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-800 hover:border-neutral-950 cursor-pointer shrink-0"
                    >
                      <ArrowRightLeft className="h-3.5 w-3.5" /> Máquina ocupada
                    </button>
                  </div>

                  {isOpen && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                      {alts.map((alt) => (
                        <button
                          key={alt.id}
                          type="button"
                          onClick={() => {
                            setSwaps((prev) => ({ ...prev, [ex.uid]: alt.id }));
                            setOpenAltUid(null);
                          }}
                          className="text-left rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs hover:border-neutral-950 cursor-pointer"
                        >
                          <div className="font-bold text-neutral-950">{alt.nombre}</div>
                          <div className="text-[11px] text-neutral-500">
                            {alt.ocupacionActual}% uso est. · {alt.matchReason}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* WhatsApp Friendly Message */}
          <div className="rounded-xl border border-neutral-200 bg-white p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-neutral-950">
                Mensaje cordial para WhatsApp ({gymConfig.modoEnvioWhatsapp === 'auto_api' ? 'Modo Auto API' : 'Link directo'})
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleCopyWhatsApp}
                  className="inline-flex items-center gap-1 rounded-lg border border-neutral-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-neutral-800 hover:border-neutral-950 cursor-pointer"
                >
                  {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {copied ? 'Copiado' : 'Copiar'}
                </button>
                <a
                  href={whatsapp.waLink}
                  target="_blank"
                  rel="noreferrer"
                  style={theme.buttonStyle}
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold hover:opacity-90"
                >
                  <ExternalLink className="h-3 w-3" /> Abrir WhatsApp
                </a>
              </div>
            </div>
            <pre className="whitespace-pre-wrap text-sm text-neutral-700 font-sans bg-neutral-50 rounded-lg p-3 border border-neutral-100 max-h-32 overflow-y-auto">
              {whatsapp.text}
            </pre>
          </div>
        </div>

        {/* Footer Hint */}
        <div className="border-t border-neutral-200 bg-neutral-50 px-6 py-3.5 flex items-center justify-between">
          <span className="text-xs text-neutral-500">
            Presiona cualquier tecla o haz clic fuera para volver a recepción.
          </span>
          <button
            type="button"
            onClick={onClose}
            style={theme.buttonStyle}
            className="rounded-xl px-4 py-1.5 text-xs font-semibold hover:opacity-90 cursor-pointer"
          >
            Listo
          </button>
        </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

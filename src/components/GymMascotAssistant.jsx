import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Gift, Scale, Sparkles, TrendingUp, X } from 'lucide-react';
import ObsidianHorseMascotSVG, {
  BLACK_HORSE_MASCOT_PRESET,
} from './ObsidianHorseMascotSVG';

function getMexicoTodayIso() {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Mexico_City',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date(Date.now() - 6 * 3600000).toISOString().slice(0, 10);
  }
}

function isEditableFocusElement(el) {
  if (!el || typeof el !== 'object') return false;
  const tag = String(el.tagName || '').toUpperCase();
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = String(el.type || 'text').toLowerCase();
    return !['button', 'submit', 'reset', 'checkbox', 'radio', 'file', 'range'].includes(type);
  }
  return Boolean(el.isContentEditable);
}

/**
 * Orbe asistente flotante para `/mi-gym`.
 * Respeta aislamiento multi-gym, horario local de México, teclado móvil, modales y prefers-reduced-motion.
 */
function GymMascotAssistant({
  mascotEnabled = false,
  mascotName = 'Asistente',
  mascotAvatarUrl = '',
  visible = true,
  activeTab = 'inicio',
  gymId = 'default',
  memberId = '',
  pendingInboxItems = [],
  daysSinceLastWeight = null,
  isNearTop10 = false,
  isFloatingWorkoutBarVisible = false,
  isRestBarVisible = false,
  isProTimerMiniVisible = false,
  onOpenInbox,
  onOpenWeightLog,
  onOpenProgress,
}) {
  const prefersReducedMotion = useReducedMotion();
  const rootRef = useRef(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [isScrollRetracted, setIsScrollRetracted] = useState(false);
  const [isInputFocused, setIsInputFocused] = useState(() =>
    typeof document !== 'undefined' ? isEditableFocusElement(document.activeElement) : false
  );
  const [dismissVersion, setDismissVersion] = useState(0);

  const cleanGymId = String(gymId || 'default').trim() || 'default';
  const cleanMemberId = String(memberId || 'guest').trim() || 'guest';
  const cleanName = String(mascotName || '').trim() || 'Asistente';
  const cleanAvatarUrl = String(mascotAvatarUrl || '').trim();
  const mexicoDate = getMexicoTodayIso();
  const dismissKey = `mascot_dismissed:${cleanGymId}:${cleanMemberId}:${mexicoDate}`;

  useEffect(() => {
    setImgFailed(false);
  }, [cleanAvatarUrl]);

  // Ocultar automáticamente cuando hay teclado móvil abierto / foco en input/textarea
  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const syncFocus = () => {
      setIsInputFocused(isEditableFocusElement(document.activeElement));
    };
    const handleFocusIn = (e) => {
      if (isEditableFocusElement(e?.target) || isEditableFocusElement(document.activeElement)) {
        setIsInputFocused(true);
      }
    };
    const handleFocusOut = () => {
      if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
        window.requestAnimationFrame(syncFocus);
      } else {
        setTimeout(syncFocus, 20);
      }
    };
    syncFocus();
    document.addEventListener('focusin', handleFocusIn);
    document.addEventListener('focusout', handleFocusOut);
    return () => {
      document.removeEventListener('focusin', handleFocusIn);
      document.removeEventListener('focusout', handleFocusOut);
    };
  }, []);

  // Cerrar mini-menú si el componente pasa a oculto o cambia contexto
  useEffect(() => {
    if (!visible || isInputFocused || mascotEnabled !== true) {
      setMenuOpen(false);
    }
  }, [visible, isInputFocused, mascotEnabled]);

  // Mostrar orbe al cambiar de pestaña y auto-retraer suavemente al bajar scroll (sin re-render por pixel)
  useEffect(() => {
    setIsScrollRetracted(false);
  }, [activeTab]);

  useEffect(() => {
    if (typeof window === 'undefined' || !visible || mascotEnabled !== true || isInputFocused) {
      return undefined;
    }
    let lastY = window.scrollY || window.pageYOffset || 0;
    let rafId = 0;

    const handleScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        const currY = window.scrollY || window.pageYOffset || 0;
        const delta = currY - lastY;
        if (currY <= 36) {
          setIsScrollRetracted((prev) => (prev ? false : prev));
        } else if (delta > 10 && currY > 48) {
          setMenuOpen(false);
          setIsScrollRetracted((prev) => (!prev ? true : prev));
        } else if (delta < -8) {
          setIsScrollRetracted((prev) => (prev ? false : prev));
        }
        lastY = currY;
      });
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [visible, mascotEnabled, isInputFocused]);

  // Cerrar popover al tocar fuera o presionar Escape
  useEffect(() => {
    if (!menuOpen || typeof document === 'undefined') return undefined;
    const handleOutside = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    const handleKey = (e) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('pointerdown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [menuOpen]);

  const safePendingGifts = useMemo(
    () => (Array.isArray(pendingInboxItems) ? pendingInboxItems.filter((it) => it && !it.claimed_at) : []),
    [pendingInboxItems]
  );
  const pendingCount = safePendingGifts.length;
  const latestPendingGiftId = pendingCount > 0 ? String(safePendingGifts[0]?.id || 'pending') : '';

  const dismissedToken = useMemo(() => {
    if (typeof window === 'undefined') return '';
    try {
      return String(window.localStorage.getItem(dismissKey) || '');
    } catch {
      return '';
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dismissKey, dismissVersion]);

  const activeTip = useMemo(() => {
    // Prioridad 1: regalos pendientes en memberInbox (salta silencio diario si llegó regalo nuevo)
    if (pendingCount > 0) {
      const giftToken = `gift:${latestPendingGiftId}`;
      if (dismissedToken !== giftToken) {
        return {
          kind: 'gift',
          dismissValue: giftToken,
          text: '¡Yael te mandó un regalo! Ábrelo en tu buzón',
          onTap: onOpenInbox,
        };
      }
      return null;
    }

    // Máximo 1 micro-mensaje por día
    if (dismissedToken) return null;

    // Prioridad 2: 7+ días sin registrar peso corporal (fecha México)
    if (daysSinceLastWeight !== undefined && (daysSinceLastWeight === null || Number(daysSinceLastWeight) >= 7)) {
      return {
        kind: 'weight',
        dismissValue: 'daily',
        text: '¿Ya registraste tu peso? Actualízalo en 10 seg',
        onTap: onOpenWeightLog,
      };
    }

    // Prioridad 3: fuera del Top 10 por pocos entrenos
    if (isNearTop10) {
      return {
        kind: 'top10',
        dismissValue: 'daily',
        text: 'Estás a pocos entrenos de entrar al Top 10',
        onTap: onOpenProgress,
      };
    }

    return null;
  }, [
    pendingCount,
    latestPendingGiftId,
    dismissedToken,
    daysSinceLastWeight,
    isNearTop10,
    onOpenInbox,
    onOpenWeightLog,
    onOpenProgress,
  ]);

  const handleDismissTip = (e) => {
    e?.stopPropagation?.();
    if (!activeTip?.dismissValue) return;
    try {
      window.localStorage.setItem(dismissKey, activeTip.dismissValue);
    } catch {
      // ignore storage failure
    }
    setDismissVersion((v) => v + 1);
  };

  if (mascotEnabled !== true || visible !== true || isInputFocused) {
    return null;
  }

  let bottomOffsetRem = 5.65;
  if (isFloatingWorkoutBarVisible) bottomOffsetRem += 4.35;
  if (isRestBarVisible) bottomOffsetRem += 3.9;
  if (isProTimerMiniVisible) bottomOffsetRem += 3.6;

  const isRetracted = Boolean(isScrollRetracted && !menuOpen);

  return (
    <div
      ref={rootRef}
      style={{ bottom: `calc(env(safe-area-inset-bottom, 0px) + ${bottomOffsetRem}rem)` }}
      className={`fixed right-3.5 sm:right-4 z-[45] flex flex-col items-end gap-2 pointer-events-none select-none transition-[transform,opacity] duration-200 ease-out will-change-transform ${
        isRetracted ? 'translate-x-[120%] opacity-0' : 'translate-x-0 opacity-100'
      }`}
    >
      {/* Popover compacto de acciones rápidas */}
      <AnimatePresence>
        {menuOpen && (
          <motion.div
            key="bh-mascot-popover"
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.92 }}
            animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.94 }}
            transition={{ type: 'spring', stiffness: 420, damping: 28 }}
            className="pointer-events-auto w-60 max-w-[calc(100vw-2rem)] rounded-2xl border border-white/15 bg-[#0A0B10]/95 backdrop-blur-2xl p-2 shadow-[0_18px_48px_rgba(0,0,0,0.88)] text-white"
          >
            <div className="flex items-center justify-between px-2 py-1.5 border-b border-white/[0.08] mb-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <Sparkles className="h-3.5 w-3.5 text-[var(--bh-accent-bright,#EF4444)] shrink-0" />
                <span className="text-[11px] font-black tracking-tight text-white truncate">
                  {cleanName}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                aria-label="Cerrar menú asistente"
                className="h-6 w-6 rounded-full hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="space-y-1">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenInbox?.();
                }}
                className="w-full flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-bold text-zinc-100 hover:bg-white/[0.08] active:scale-[0.98] transition cursor-pointer"
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <Gift className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                  <span className="truncate">Abrir buzón</span>
                </span>
                {pendingCount > 0 && (
                  <span className="rounded-full bg-amber-400 text-zinc-950 px-1.5 py-0.5 text-[10px] font-black leading-none shrink-0">
                    {pendingCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenWeightLog?.();
                }}
                className="w-full flex items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-bold text-zinc-100 hover:bg-white/[0.08] active:scale-[0.98] transition cursor-pointer"
              >
                <Scale className="h-3.5 w-3.5 text-sky-300 shrink-0" />
                <span className="truncate">Registrar peso hoy</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenProgress?.();
                }}
                className="w-full flex items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-bold text-zinc-100 hover:bg-white/[0.08] active:scale-[0.98] transition cursor-pointer"
              >
                <TrendingUp className="h-3.5 w-3.5 text-emerald-300 shrink-0" />
                <span className="truncate">Ver mi progreso</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Globo inteligente (máx 1/día o regalo nuevo) */}
      <AnimatePresence>
        {!menuOpen && activeTip && (
          <motion.div
            key={`bh-mascot-tip-${activeTip.kind}-${activeTip.dismissValue}`}
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.94 }}
            animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.95 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            className={`relative max-w-[228px] rounded-2xl border px-3 py-2 pr-7 shadow-[0_12px_28px_rgba(0,0,0,0.8)] ${
              isRetracted ? 'pointer-events-none' : 'pointer-events-auto'
            } ${
              activeTip.kind === 'gift'
                ? 'border-amber-400/45 bg-[#16120A]/95 text-amber-50'
                : 'border-white/15 bg-[#0D0E12]/95 text-zinc-100'
            }`}
          >
            <button
              type="button"
              onClick={() => {
                if (typeof activeTip.onTap === 'function') {
                  activeTip.onTap();
                } else {
                  setMenuOpen(true);
                }
              }}
              className="text-left text-[11px] font-bold leading-snug cursor-pointer block"
            >
              {activeTip.text}
            </button>
            <button
              type="button"
              onClick={handleDismissTip}
              aria-label="Silenciar aviso por hoy"
              className="absolute top-1.5 right-1.5 h-5 w-5 rounded-full hover:bg-white/12 flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="h-3 w-3" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Orbe flotante principal compacto */}
      <motion.button
        type="button"
        onClick={() => setMenuOpen((prev) => !prev)}
        aria-label={`Abrir asistente ${cleanName}`}
        aria-expanded={menuOpen}
        initial={prefersReducedMotion ? undefined : { scale: 0.72, opacity: 0, y: 12 }}
        animate={prefersReducedMotion ? { opacity: 1 } : { scale: 1, opacity: 1, y: 0 }}
        whileTap={prefersReducedMotion ? undefined : { scale: 0.91 }}
        transition={{ type: 'spring', stiffness: 380, damping: 24 }}
        className={`${
          isRetracted ? 'pointer-events-none' : 'pointer-events-auto'
        } relative h-11 w-11 sm:h-12 sm:w-12 rounded-full border bg-[#0D0E12]/95 shadow-[0_10px_24px_rgba(0,0,0,0.82)] flex items-center justify-center text-white overflow-visible cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bh-accent-bright,#EF4444)] ${
          pendingCount > 0 ? 'border-amber-400/65' : 'border-white/20'
        }`}
      >
        {pendingCount > 0 && !prefersReducedMotion && (
          <motion.span
            aria-hidden="true"
            animate={{ scale: [1, 1.32, 1], opacity: [0.55, 0.08, 0.55] }}
            transition={{ duration: 2.1, repeat: Infinity, ease: 'easeInOut' }}
            className="pointer-events-none absolute -inset-1 rounded-full border border-amber-400/75 will-change-transform"
          />
        )}
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute -inset-0.5 rounded-full opacity-60 border ${
            pendingCount > 0
              ? 'border-amber-400/70'
              : 'border-[rgba(var(--bh-accent-rgb,220,38,38),0.5)]'
          }`}
        />
        <span className="relative h-9 w-9 sm:h-10 sm:w-10 rounded-full overflow-hidden flex items-center justify-center bg-zinc-950/95">
          {cleanAvatarUrl &&
          cleanAvatarUrl !== BLACK_HORSE_MASCOT_PRESET &&
          !imgFailed ? (
            <img
              src={cleanAvatarUrl}
              alt={cleanName}
              loading="lazy"
              decoding="async"
              onError={() => setImgFailed(true)}
              className="h-full w-full object-cover"
            />
          ) : (
            <ObsidianHorseMascotSVG
              className="h-7 w-7 sm:h-8 sm:w-8"
              animated={false}
              withHalo={false}
            />
          )}
        </span>

        {pendingCount > 0 && (
          <span
            aria-label={`${pendingCount} regalo pendiente`}
            className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-amber-400 text-zinc-950 text-[10px] font-black flex items-center justify-center shadow-md border border-[#050507]"
          >
            {pendingCount}
          </span>
        )}
      </motion.button>
    </div>
  );
}

export default React.memo(GymMascotAssistant);

import React, { useRef } from 'react';
import { motion, useScroll, useTransform } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import SafeImage from './SafeImage';
import communityArenaWebp from '../assets/portal/community-arena.webp';
import {
  buildDefaultProteinTubImage,
  formatCountdownParts,
  resolveSeasonPrizeImage,
} from '../utils/streakRoulette';

function getShortAthleteName(fullName = '') {
  const clean = String(fullName || 'Socio').trim();
  if (!clean) return 'Socio';
  return clean.split(/\s+/)[0] || clean;
}

function IntegratedGoldCrown() {
  return (
    <div className="relative overflow-hidden rounded-full px-1 bh-crown-float">
      <svg
        viewBox="0 0 36 22"
        aria-hidden="true"
        className="h-5 w-8 drop-shadow-[0_2px_10px_rgba(245,196,81,0.75)]"
      >
        <defs>
          <linearGradient id="bh-crown-grad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FEF08A" />
            <stop offset="50%" stopColor="#F5C451" />
            <stop offset="100%" stopColor="#D97706" />
          </linearGradient>
        </defs>
        <path
          d="M3 18.5L5.5 7.5L12.5 13L18 3.5L23.5 13L30.5 7.5L33 18.5H3Z"
          fill="url(#bh-crown-grad)"
          stroke="#FEF9C3"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <rect x="4" y="18.2" width="28" height="2.4" rx="1.2" fill="#FDE047" />
        <circle cx="18" cy="2.6" r="1.7" fill="#FEF9C3" />
        <circle cx="5.4" cy="6.6" r="1.3" fill="#FEF08A" />
        <circle cx="30.6" cy="6.6" r="1.3" fill="#FEF08A" />
      </svg>
      <span
        aria-hidden="true"
        className="bh-crown-shimmer pointer-events-none absolute inset-y-0 w-4 bg-gradient-to-r from-transparent via-white/80 to-transparent"
      />
    </div>
  );
}

/**
 * Escaparate compacto del Sorteo del Mes en Comunidad (oculto si no hay sorteo configurado).
 */
export function RaffleShowcaseBanner({
  targetRoulette = null,
  gymName = '',
  participantsCount = 0,
  isQualified = false,
  onOpenRaffle,
}) {
  if (!targetRoulette || (!targetRoulette.id && !targetRoulette.prize_name)) {
    return null;
  }

  const prizeTitle = String(targetRoulette?.prize_name || 'Premio de Temporada').trim();
  const rawImg = String(targetRoulette?.prize_image_url || '').trim();
  const prizeImage = rawImg
    ? resolveSeasonPrizeImage(rawImg)
    : buildDefaultProteinTubImage(gymName || 'BLACK HORSE');
  const countdown = formatCountdownParts(targetRoulette?.scheduled_at);
  const daysLeft = Math.max(0, Number(countdown?.days || 0));
  const safeCount = Math.min(10, Math.max(0, Number(participantsCount) || 0));

  let statusSubtitle = '';
  if (isQualified && daysLeft > 0) {
    statusSubtitle = `Faltan ${daysLeft}d · Estás en Top 10 (${safeCount}/10)`;
  } else if (isQualified) {
    statusSubtitle = `Estás en Top 10 · ${safeCount} clasificados`;
  } else if (daysLeft > 0) {
    statusSubtitle = `Faltan ${daysLeft}d · ${safeCount} en Top 10`;
  } else {
    statusSubtitle = `${safeCount} en Top 10`;
  }

  return (
    <div
      role="region"
      aria-label="Escaparate del Sorteo del Mes"
      className="bh-specular-top relative overflow-hidden rounded-[24px] border border-amber-400/25 bg-gradient-to-r from-[#161209] via-[#0D0E12] to-[#0D0E12] p-3.5 shadow-[0_14px_34px_rgba(0,0,0,0.5)]"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-6 top-1/2 -translate-y-1/2 h-28 w-28 rounded-full bg-amber-400/20 blur-2xl bh-pulse-glow-soft"
      />
      <div className="relative flex items-center gap-3">
        {/* Imagen flotante del premio */}
        <div className="relative h-16 w-16 shrink-0 flex items-center justify-center">
          <div
            aria-hidden="true"
            className="absolute inset-1 rounded-2xl bg-amber-400/20 blur-md"
          />
          <div className="bh-float-slow relative h-14 w-14 rounded-2xl border border-amber-400/45 bg-black/90 p-0.5 shadow-[0_8px_20px_rgba(245,158,11,0.28)] overflow-hidden">
            <img
              src={prizeImage}
              alt={prizeTitle}
              className="h-full w-full rounded-[13px] object-cover"
            />
          </div>
        </div>

        {/* Info central */}
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="text-[10px] font-black uppercase tracking-[0.18em] text-amber-300/90">
            SORTEO DEL MES
          </div>
          <div className="text-sm sm:text-[15px] font-black text-white truncate leading-tight">
            {prizeTitle}
          </div>
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-300 bh-tabular truncate">
            {isQualified && (
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shrink-0" />
            )}
            <span className="truncate">{statusSubtitle}</span>
          </div>
        </div>

        {/* Botón CTA */}
        <motion.button
          type="button"
          whileTap={{ scale: 0.98 }}
          onClick={onOpenRaffle}
          className="shrink-0 inline-flex items-center gap-1 rounded-xl border border-amber-400/45 bg-gradient-to-b from-amber-300 to-amber-500 px-3 py-2 text-[11px] font-black text-zinc-950 shadow-[0_6px_18px_rgba(245,158,11,0.28)] hover:brightness-105 cursor-pointer"
        >
          <span>Ver sorteo</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </motion.button>
      </div>
    </div>
  );
}

function LeaguePodiumStage({ activeTop3 }) {
  const stageRef = useRef(null);
  const { scrollYProgress } = useScroll({
    target: stageRef,
    offset: ['start end', 'end start'],
  });
  const arenaBgY = useTransform(scrollYProgress, [0, 1], [-10, 10]);
  const athletesY = useTransform(scrollYProgress, [0, 1], [8, -8]);

  const slots = [
    {
      entry: activeTop3[1] || null,
      rank: 2,
      code: '2',
      leftPct: '24.8%',
      athleteBottomPct: '34.5%',
      badgeTopPct: '76.5%',
      avatarBoxCls: 'h-[50px] w-[50px] sm:h-[62px] sm:w-[62px]',
      ringColor: '#E2E8F0',
      ringGlow: '0 0 20px rgba(226, 232, 240, 0.36)',
      numeralCls: 'text-2xl sm:text-3xl',
      numeralGradient: 'linear-gradient(180deg, #FFFFFF 0%, #CBD5E1 48%, #64748B 100%)',
      numeralShadow: '0 2px 10px rgba(226, 232, 240, 0.38), 0 3px 6px rgba(0, 0, 0, 0.92)',
      streakTextCls: 'text-slate-100',
      orderDelay: '60ms',
    },
    {
      entry: activeTop3[0] || null,
      rank: 1,
      code: '1',
      leftPct: '50%',
      athleteBottomPct: '38.5%',
      badgeTopPct: '74.5%',
      avatarBoxCls: 'h-[62px] w-[62px] sm:h-[76px] sm:w-[76px]',
      ringColor: '#F5C451',
      ringGlow: '0 0 28px rgba(245, 196, 81, 0.55)',
      numeralCls: 'text-3xl sm:text-4xl',
      numeralGradient: 'linear-gradient(180deg, #FEF9C3 0%, #FACC15 48%, #B45309 100%)',
      numeralShadow: '0 2px 14px rgba(250, 204, 21, 0.52), 0 4px 8px rgba(0, 0, 0, 0.95)',
      streakTextCls: 'text-amber-300',
      orderDelay: '0ms',
    },
    {
      entry: activeTop3[2] || null,
      rank: 3,
      code: '3',
      leftPct: '75.2%',
      athleteBottomPct: '31.5%',
      badgeTopPct: '78%',
      avatarBoxCls: 'h-[50px] w-[50px] sm:h-[62px] sm:w-[62px]',
      ringColor: '#CD7F32',
      ringGlow: '0 0 20px rgba(205, 127, 50, 0.36)',
      numeralCls: 'text-2xl sm:text-3xl',
      numeralGradient: 'linear-gradient(180deg, #FED7AA 0%, #F97316 50%, #7C2D12 100%)',
      numeralShadow: '0 2px 10px rgba(249, 115, 22, 0.38), 0 3px 6px rgba(0, 0, 0, 0.92)',
      streakTextCls: 'text-amber-400/95',
      orderDelay: '110ms',
    },
  ];

  return (
    <div ref={stageRef} className="relative">
      {/* Resplandor difuso bajo el marco para derramar luz dorada y de skin hacia Clasificados Top 10 */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-14 inset-x-0 h-32 z-0"
        style={{
          background:
            'radial-gradient(ellipse 82% 76% at 50% 14%, rgba(245, 180, 36, 0.32) 0%, rgba(var(--bh-accent-rgb, 220, 38, 38), 0.18) 46%, transparent 80%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-6 left-1/2 -translate-x-1/2 h-16 w-3/4 rounded-full blur-2xl opacity-35 z-0"
        style={{
          background:
            'linear-gradient(90deg, rgba(var(--bh-accent-rgb, 220, 38, 38), 0.35), rgba(245, 180, 36, 0.5), rgba(var(--bh-accent-rgb, 220, 38, 38), 0.35))',
        }}
      />
      <section
        aria-label="Podio Top 3 de Temporada"
        className="bh-glass-panel bh-specular-top relative z-10 overflow-hidden rounded-[28px] border border-white/10 shadow-[0_18px_45px_rgba(0,0,0,0.65)]"
      >
      <div className="relative w-full aspect-[4/3] overflow-hidden">
        {/* Render real 4:3 de Arena 3D con paralaje sutil ligado al scroll */}
        <motion.div
          aria-hidden="true"
          style={{ y: arenaBgY }}
          className="pointer-events-none absolute -inset-y-3 inset-x-0"
        >
          <img
            src={communityArenaWebp}
            alt=""
            aria-hidden="true"
            decoding="async"
            className="h-full w-full object-cover pointer-events-none select-none"
          />
        </motion.div>

        {/* Degradado suave en bordes laterales y base hacia el fondo oscuro del portal */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 92% 90% at 50% 48%, transparent 56%, rgba(10,11,15,0.75) 100%), linear-gradient(180deg, rgba(10,11,15,0.3) 0%, transparent 18%, transparent 78%, rgba(10,11,15,0.92) 100%)',
          }}
        />

        {/* 3 reflectores translúcidos animados desde la estructura superior */}
        <div
          aria-hidden="true"
          style={{ clipPath: 'polygon(36% 0%, 64% 0%, 94% 100%, 6% 100%)' }}
          className="bh-spotlight-beam pointer-events-none absolute -top-3 left-[24%] -translate-x-1/2 h-[66%] w-36 bg-gradient-to-b from-white/15 via-white/5 to-transparent blur-md"
        />
        <div
          aria-hidden="true"
          style={{
            clipPath: 'polygon(34% 0%, 66% 0%, 96% 100%, 4% 100%)',
            animationDelay: '-2.2s',
          }}
          className="bh-spotlight-beam pointer-events-none absolute -top-3 left-1/2 -translate-x-1/2 h-[72%] w-44 bg-gradient-to-b from-amber-300/24 via-amber-400/8 to-transparent blur-md"
        />
        <div
          aria-hidden="true"
          style={{
            clipPath: 'polygon(36% 0%, 64% 0%, 94% 100%, 6% 100%)',
            animationDelay: '-4.4s',
          }}
          className="bh-spotlight-beam pointer-events-none absolute -top-3 left-[76%] -translate-x-1/2 h-[66%] w-36 bg-gradient-to-b from-amber-200/18 via-amber-400/5 to-transparent blur-md"
        />

        {/* Partículas/serpentinas doradas sutiles en carril central detrás/alrededor de #1 */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-[32%] top-0 h-[62%] overflow-hidden">
          {[
            { left: '12%', delay: '0s', duration: '4.4s', w: 'w-1', h: 'h-2.5' },
            { left: '28%', delay: '1.1s', duration: '5.1s', w: 'w-1.5', h: 'h-1.5' },
            { left: '46%', delay: '0.4s', duration: '4.8s', w: 'w-1', h: 'h-2' },
            { left: '66%', delay: '1.8s', duration: '4.3s', w: 'w-1.5', h: 'h-1.5' },
            { left: '84%', delay: '2.5s', duration: '5.2s', w: 'w-1', h: 'h-2.5' },
            { left: '54%', delay: '3.1s', duration: '4.6s', w: 'w-1', h: 'h-1.5' },
          ].map((gp, idx) => (
            <span
              key={`podium-gold-pt-${idx}`}
              style={{
                left: gp.left,
                top: '-10px',
                animationDelay: gp.delay,
                animationDuration: gp.duration,
              }}
              className={`bh-gold-particle absolute ${gp.w} ${gp.h} rounded-full bg-amber-300/80 shadow-[0_0_6px_rgba(251,191,36,0.75)]`}
            />
          ))}
        </div>

        {/* Capa de atletas + badges con paralaje diferencial respecto al fondo */}
        <motion.div style={{ y: athletesY }} className="absolute inset-0">
          {slots.map((slot) => {
            const item = slot.entry;
            if (!item) {
              return (
                <React.Fragment key={`league-podium-empty-${slot.rank}`}>
                  <div
                    style={{ left: slot.leftPct, bottom: slot.athleteBottomPct }}
                    className="absolute -translate-x-1/2 z-20 flex flex-col items-center text-center w-[30%]"
                  >
                    <div className="mb-1.5 h-10 w-10 sm:h-12 sm:w-12 rounded-full border border-dashed border-white/20 bg-black/60 backdrop-blur-sm flex items-center justify-center text-[10px] font-bold text-zinc-400">
                      #{slot.rank}
                    </div>
                    <span className="rounded-full bg-black/65 border border-white/10 px-2 py-0.5 text-[9px] font-semibold text-zinc-400">
                      Disponible
                    </span>
                  </div>
                  <span
                    aria-hidden="true"
                    style={{
                      left: slot.leftPct,
                      top: slot.badgeTopPct,
                      backgroundImage: slot.numeralGradient,
                      WebkitBackgroundClip: 'text',
                      WebkitTextFillColor: 'transparent',
                      filter: `drop-shadow(${slot.numeralShadow})`,
                    }}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 z-20 font-black tracking-tight leading-none select-none pointer-events-none bh-tabular opacity-45 ${slot.numeralCls}`}
                  >
                    {slot.code}
                  </span>
                </React.Fragment>
              );
            }

            const shortName = getShortAthleteName(item.nombre);
            const isSelf = Boolean(item.isCurrentMember);

            return (
              <React.Fragment key={item.memberId || `podium-${slot.rank}`}>
                <div
                  style={{
                    left: slot.leftPct,
                    bottom: slot.athleteBottomPct,
                    animationDelay: slot.orderDelay,
                  }}
                  className="absolute -translate-x-1/2 z-20 flex flex-col items-center text-center w-[31%] animate-bh-podium"
                >
                  <div className="relative mb-1.5">
                    {slot.rank === 1 && (
                      <div className="absolute -top-4 left-1/2 -translate-x-1/2 z-30 pointer-events-none">
                        <IntegratedGoldCrown />
                      </div>
                    )}

                    <div
                      style={{
                        borderColor: slot.ringColor,
                        boxShadow: slot.ringGlow,
                      }}
                      className={`${slot.avatarBoxCls} rounded-full border-[2.5px] p-[2px] bg-[#0A0B0F] overflow-hidden flex items-center justify-center`}
                    >
                      {item.fotoUrl ? (
                        <SafeImage
                          src={item.fotoUrl}
                          fallbackLabel={item.nombre}
                          className="h-full w-full rounded-full object-cover"
                        />
                      ) : (
                        <div className="h-full w-full rounded-full bg-zinc-900 flex items-center justify-center font-black text-xs sm:text-sm text-white">
                          {shortName.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="max-w-full rounded-xl bg-black/70 border border-white/10 backdrop-blur-sm px-2 py-0.5 shadow-lg">
                    <div
                      className={`text-[11px] sm:text-xs font-extrabold truncate leading-tight ${
                        isSelf ? 'text-amber-300' : 'text-white'
                      }`}
                    >
                      {shortName}
                      {isSelf ? ' (Tú)' : ''}
                    </div>
                    <div className={`text-[10px] sm:text-[11px] font-black bh-tabular leading-tight ${slot.streakTextCls}`}>
                      🔥 {item.streakDays}d
                    </div>
                  </div>
                </div>

                {/* Numeral metálico 1 / 2 / 3 grabado limpio al frente de cada pedestal */}
                <span
                  aria-hidden="true"
                  style={{
                    left: slot.leftPct,
                    top: slot.badgeTopPct,
                    backgroundImage: slot.numeralGradient,
                    WebkitBackgroundClip: 'text',
                    WebkitTextFillColor: 'transparent',
                    filter: `drop-shadow(${slot.numeralShadow})`,
                  }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 z-20 font-black tracking-tight leading-none select-none pointer-events-none bh-tabular ${slot.numeralCls}`}
                >
                  {slot.code}
                </span>
              </React.Fragment>
            );
          })}
        </motion.div>
      </div>
      </section>
    </div>
  );
}

/**
 * Podio #1 #2 #3 sobre arena 3D real (`community-arena.webp`, relación 4:3) con reflectores animados,
 * partículas doradas cayendo sobre #1, corona levitante y paralaje 3D ligado al scroll.
 */
export function LeaguePodiumShowcase({ top3Entries = [] }) {
  const activeTop3 = (Array.isArray(top3Entries) ? top3Entries : []).filter(
    (item) => Number(item?.streakDays || 0) > 0
  );

  if (activeTop3.length === 0) return null;

  return <LeaguePodiumStage activeTop3={activeTop3} />;
}

export default LeaguePodiumShowcase;

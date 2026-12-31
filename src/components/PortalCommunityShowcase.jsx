import React, { useRef, useState } from 'react';
import { motion, useScroll, useTransform } from 'framer-motion';
import { ArrowRight, Check, Clock, Flame, Share2, Users } from 'lucide-react';
import SafeImage from './SafeImage';
import communityArenaWebp from '../assets/portal/community-arena.webp';
import {
  buildDefaultProteinTubImage,
  formatCountdownParts,
  resolveSeasonPrizeImage,
} from '../utils/streakRoulette';

export const RANKING_PROTEIN_RENDER_SRC = '/assets/ranking/premio-proteina-iso.png';
export const RANKING_CROWN_RENDER_SRC = '/assets/ranking/corona-olimpo.png';

export function resolveGymAccentMeta(rawColor = '#DC2626') {
  const raw = String(rawColor || '').trim();
  const clean = raw.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    return { hex: '#DC2626', rgb: '220, 38, 38' };
  }
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return {
    hex: `#${full.toUpperCase()}`,
    rgb: `${r}, ${g}, ${b}`,
  };
}

function getShortAthleteName(fullName = '') {
  const clean = String(fullName || 'Socio').trim();
  if (!clean) return 'Socio';
  return clean.split(/\s+/)[0] || clean;
}

const RISING_GOLD_EMBERS = [
  { left: '8%', bottom: '8%', size: 'h-1.5 w-1.5', delay: '0s', duration: '4.6s', dx: '8px' },
  { left: '16%', bottom: '12%', size: 'h-1 w-1', delay: '1.3s', duration: '5.3s', dx: '-6px' },
  { left: '22%', bottom: '6%', size: 'h-2 w-2', delay: '2.1s', duration: '4.9s', dx: '10px' },
  { left: '29%', bottom: '14%', size: 'h-1 w-1', delay: '0.6s', duration: '5.6s', dx: '-8px' },
  { left: '35%', bottom: '5%', size: 'h-1.5 w-1.5', delay: '1.8s', duration: '4.4s', dx: '6px' },
  { left: '41%', bottom: '10%', size: 'h-1 w-1', delay: '2.9s', duration: '5.1s', dx: '-10px' },
  { left: '46%', bottom: '4%', size: 'h-2 w-2', delay: '0.3s', duration: '4.8s', dx: '7px' },
  { left: '51%', bottom: '11%', size: 'h-1.5 w-1.5', delay: '1.5s', duration: '5.4s', dx: '-5px' },
  { left: '55%', bottom: '7%', size: 'h-1 w-1', delay: '3.2s', duration: '4.7s', dx: '9px' },
  { left: '61%', bottom: '13%', size: 'h-2 w-2', delay: '0.9s', duration: '5.5s', dx: '-9px' },
  { left: '67%', bottom: '6%', size: 'h-1.5 w-1.5', delay: '2.4s', duration: '4.5s', dx: '6px' },
  { left: '72%', bottom: '10%', size: 'h-1 w-1', delay: '1.1s', duration: '5.2s', dx: '-7px' },
  { left: '78%', bottom: '5%', size: 'h-1.5 w-1.5', delay: '3.0s', duration: '4.9s', dx: '8px' },
  { left: '84%', bottom: '12%', size: 'h-1 w-1', delay: '0.4s', duration: '5.0s', dx: '-6px' },
  { left: '89%', bottom: '7%', size: 'h-1.5 w-1.5', delay: '2.0s', duration: '4.6s', dx: '5px' },
  { left: '93%', bottom: '9%', size: 'h-1 w-1', delay: '3.6s', duration: '5.3s', dx: '-8px' },
];

const FRONT_GOLD_PARTICLES = [
  { left: '18%', bottom: '18%', delay: '0s', duration: '3.9s', dx: '7px' },
  { left: '34%', bottom: '10%', delay: '1.1s', duration: '4.4s', dx: '-6px' },
  { left: '52%', bottom: '14%', delay: '2.1s', duration: '4.1s', dx: '5px' },
  { left: '68%', bottom: '22%', delay: '0.7s', duration: '4.6s', dx: '-7px' },
  { left: '80%', bottom: '12%', delay: '1.6s', duration: '3.8s', dx: '6px' },
];

function IntegratedGoldCrown() {
  const [pngFailed, setPngFailed] = useState(false);

  if (!pngFailed) {
    return (
      <div className="relative pointer-events-none select-none bh-crown-float">
        <img
          src={RANKING_CROWN_RENDER_SRC}
          alt=""
          aria-hidden="true"
          onError={() => setPngFailed(true)}
          className="h-6 w-9 sm:h-7 sm:w-11 object-contain drop-shadow-[0_4px_12px_rgba(245,196,81,0.85)]"
        />
      </div>
    );
  }

  return (
    <div className="relative overflow-hidden rounded-full px-1 bh-crown-float">
      <svg
        viewBox="0 0 36 22"
        aria-hidden="true"
        className="h-5 w-8 drop-shadow-[0_2px_12px_rgba(245,196,81,0.85)]"
      >
        <defs>
          <linearGradient id="bh-crown-grad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FEF08A" />
            <stop offset="50%" stopColor="#F5C451" />
            <stop offset="100%" stopColor="#B45309" />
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
        className="bh-crown-shimmer pointer-events-none absolute inset-y-0 w-4 bg-gradient-to-r from-transparent via-white/85 to-transparent"
      />
    </div>
  );
}

/**
 * Tarjeta de Sorteo del Mes en 4 planos con Breakout 3D (cero cajas, Border Beam y sombra sincronizada).
 */
export function RaffleShowcaseBanner({
  targetRoulette = null,
  gymName = '',
  gymAccentHex = '#DC2626',
  gymAccentRgb = '220, 38, 38',
  participantsCount = 0,
  isQualified = false,
  myRank = 0,
  myStreakDays = 0,
  myDiasMes = 0,
  tenthEntry = null,
  onOpenRaffle,
}) {
  const [prizeRenderFailed, setPrizeRenderFailed] = useState(false);

  if (!targetRoulette || (!targetRoulette.id && !targetRoulette.prize_name)) {
    return null;
  }

  const prizeTitle = String(targetRoulette?.prize_name || 'Proteína ISO').trim();
  const rawImg = String(targetRoulette?.prize_image_url || '').trim();
  const fallbackImg = rawImg
    ? resolveSeasonPrizeImage(rawImg)
    : buildDefaultProteinTubImage(gymName || 'BLACK HORSE');
  const preferTransparentIsoRender =
    !prizeRenderFailed &&
    (!rawImg || /^data:image\/svg/i.test(rawImg) || /prote|iso|suplement/i.test(prizeTitle));
  const prizeImageSrc = preferTransparentIsoRender ? RANKING_PROTEIN_RENDER_SRC : fallbackImg;

  const countdown = formatCountdownParts(targetRoulette?.scheduled_at);
  const daysLeft = Math.max(0, Number(countdown?.days || 0));
  const hoursLeft = Math.max(0, Number(countdown?.hours || 0));
  const minsLeft = Math.max(0, Number(countdown?.minutes || 0));
  const safeCount = Math.min(10, Math.max(0, Number(participantsCount) || 0));

  const countdownChip =
    countdown?.totalMs > 0
      ? daysLeft > 0
        ? `${daysLeft}d ${hoursLeft}h`
        : `${hoursLeft}h ${minsLeft}m`
      : 'En curso';

  let statusChipText = '';
  if (isQualified && myRank > 0) {
    statusChipText = `✓ Participando · Puesto #${myRank}`;
  } else if (tenthEntry && safeCount >= 10) {
    const gapStreak = Math.max(0, Number(tenthEntry?.streak || 0) - Number(myStreakDays || 0));
    if (gapStreak > 0) {
      const needed = gapStreak + 1;
      statusChipText = `A ${needed} ${needed === 1 ? 'día' : 'días'} de entrar al Top 10`;
    } else {
      const gapEntrenos = Math.max(
        1,
        Number(tenthEntry?.diasMes || 0) - Number(myDiasMes || 0) + 1
      );
      statusChipText = `A ${gapEntrenos} ${entrenosLabel(gapEntrenos)} de entrar al Top 10`;
    }
  } else {
    statusChipText = 'A 1 entreno de entrar al Top 10';
  }

  function entrenosLabel(n) {
    return n === 1 ? 'entreno' : 'entrenos';
  }

  return (
    <div
      role="region"
      aria-label="Sorteo VIP Top 10"
      className="relative pt-7 sm:pt-8 overflow-visible"
    >
      {/* PLANO 1 (Fondo): Neblina radial oro + acento del gimnasio activo */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-x-4 -inset-y-2 z-0 rounded-[32px] blur-2xl opacity-75"
        style={{
          background: `radial-gradient(ellipse 68% 64% at 18% 45%, rgba(245, 196, 81, 0.25) 0%, rgba(${gymAccentRgb}, 0.22) 48%, transparent 78%)`,
        }}
      />

      {/* PLANO 2: Tarjeta Cristal Obsidiana + Border Beam recortado al borde redondeado */}
      <div className="relative z-10 overflow-visible rounded-[24px] shadow-[0_22px_50px_rgba(0,0,0,0.72)]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden rounded-[24px] p-[1.5px] bg-white/[0.08]"
        >
          <div
            className="bh-border-beam absolute left-1/2 top-1/2 -ml-[120%] -mt-[120%] w-[240%] aspect-square"
            style={{
              background: `conic-gradient(from 0deg, transparent 0deg 245deg, rgba(245, 196, 81, 0.95) 284deg, rgba(${gymAccentRgb}, 0.95) 322deg, rgba(254, 240, 138, 0.9) 348deg, transparent 360deg)`,
            }}
          />
          <div className="h-full w-full rounded-[22.5px] bg-[#08090D]/95 backdrop-blur-xl" />
        </div>

        <div className="relative z-10 px-3.5 pt-3.5 pb-3.5 sm:px-4 sm:pt-4 sm:pb-4 space-y-3 overflow-visible">
          {/* Parte superior: Breakout 3D izquierda + Meta / Título / CTA derecha */}
          <div className="flex items-center gap-3 sm:gap-4 overflow-visible">
            {/* Columna Izquierda: Aro holográfico 3D (Plano 2) + Premio Breakout (Plano 3) + Partículas (Plano 4) */}
            <div className="relative w-20 sm:w-24 shrink-0 flex flex-col items-center justify-end self-stretch overflow-visible">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 h-24 w-24 rounded-full blur-xl opacity-85"
                style={{
                  background: `radial-gradient(circle, rgba(245, 196, 81, 0.36) 0%, rgba(${gymAccentRgb}, 0.16) 55%, transparent 78%)`,
                }}
              />

              <div
                aria-hidden="true"
                className="bh-holo-ring-spin pointer-events-none absolute left-1/2 bottom-1 -translate-x-1/2 h-20 w-20 rounded-full border border-dashed"
                style={{
                  borderColor: 'rgba(245, 196, 81, 0.55)',
                  boxShadow: `0 0 14px rgba(${gymAccentRgb}, 0.35), inset 0 0 10px rgba(245, 196, 81, 0.25)`,
                }}
              />

              <img
                src={prizeImageSrc}
                alt={prizeTitle}
                onError={() => setPrizeRenderFailed(true)}
                className={`bh-hero-breakout relative z-20 -mt-11 sm:-mt-12 h-24 w-24 sm:h-28 sm:w-28 object-contain pointer-events-none select-none ${
                  preferTransparentIsoRender ? '' : 'rounded-xl'
                }`}
                style={{
                  filter:
                    'brightness(0.93) contrast(1.06) saturate(0.96) drop-shadow(0 16px 22px rgba(0, 0, 0, 0.92))',
                }}
              />

              <div
                aria-hidden="true"
                className="bh-shadow-sync pointer-events-none relative z-10 -mt-1 h-2.5 w-14 rounded-full bg-black/90 blur-[3px]"
              />

              <div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-x-2 -top-11 bottom-0 z-30 overflow-hidden"
              >
                {FRONT_GOLD_PARTICLES.map((fp, idx) => (
                  <span
                    key={`raffle-fg-pt-${idx}`}
                    style={{
                      left: fp.left,
                      bottom: fp.bottom,
                      animationDelay: fp.delay,
                      animationDuration: fp.duration,
                      '--bh-ember-dx': fp.dx,
                    }}
                    className="bh-fg-ember absolute h-1.5 w-1.5 rounded-full bg-amber-300/85 blur-[0.6px] shadow-[0_0_8px_rgba(251,191,36,0.9)]"
                  />
                ))}
              </div>
            </div>

            {/* Info derecha con espacio amplio para título y atletas */}
            <div className="min-w-0 flex-1 space-y-1.5 z-20">
              <div className="flex items-center justify-between gap-2 min-w-0">
                <span className="inline-flex items-center rounded-full border border-amber-400/35 bg-amber-500/12 px-2 py-0.5 text-[9px] font-black uppercase tracking-[0.16em] text-amber-300 shrink-0">
                  SORTEO VIP
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-bold text-zinc-300 bh-tabular shrink-0">
                  <Clock className="h-2.5 w-2.5 shrink-0" style={{ color: gymAccentHex }} />
                  <span>{countdownChip}</span>
                </span>
              </div>

              <div className="text-sm sm:text-base font-black text-white leading-snug line-clamp-2 break-words">
                {prizeTitle}
              </div>

              <div className="flex items-center justify-between gap-2 pt-0.5">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-zinc-400 bh-tabular min-w-0">
                  <Users className="h-3 w-3 text-amber-400/80 shrink-0" />
                  <span className="truncate">
                    {safeCount} {safeCount === 1 ? 'atleta' : 'atletas'} compitiendo
                  </span>
                </span>

                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  onClick={onOpenRaffle}
                  className="relative overflow-hidden shrink-0 inline-flex items-center gap-1 rounded-xl border border-amber-400/50 bg-gradient-to-b from-[#1A1B23] to-[#0B0C11] px-3 py-1.5 text-[11px] font-black text-amber-200 shadow-[0_6px_16px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(254,240,138,0.22)] hover:border-amber-300/80 cursor-pointer"
                >
                  <span
                    aria-hidden="true"
                    className="bh-metal-sheen pointer-events-none absolute inset-y-0 w-7 bg-gradient-to-r from-transparent via-amber-200/30 to-transparent"
                  />
                  <span className="relative z-10 whitespace-nowrap">Ver premio</span>
                  <ArrowRight className="relative z-10 h-3 w-3 text-amber-300 shrink-0" />
                </motion.button>
              </div>
            </div>
          </div>

          {/* Fila dedicada de ancho completo para estado sin truncar jamás */}
          <div className="pt-2 border-t border-white/[0.07]">
            <div
              className={`w-full inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11px] font-bold bh-tabular leading-snug text-center ${
                isQualified
                  ? 'border-emerald-400/40 bg-emerald-500/12 text-emerald-200'
                  : 'border-amber-400/30 bg-amber-500/10 text-amber-200'
              }`}
            >
              {isQualified ? (
                <Check className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
              ) : (
                <Flame className="h-3.5 w-3.5 text-amber-400 shrink-0" />
              )}
              <span>{statusChipText}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function LeaguePodiumStage({
  activeTop3,
  gymName = 'BLACK HORSE',
  monthLabel = '',
  gymAccentHex = '#DC2626',
  gymAccentRgb = '220, 38, 38',
  onShareRank,
  shareBusy = false,
}) {
  const stageRef = useRef(null);
  const { scrollYProgress } = useScroll({
    target: stageRef,
    offset: ['start end', 'end start'],
  });
  const arenaBgY = useTransform(scrollYProgress, [0, 1], [-10, 10]);
  const athletesY = useTransform(scrollYProgress, [0, 1], [6, -6]);

  const slots = [
    {
      entry: activeTop3[1] || null,
      rank: 2,
      code: '2',
      leftPct: '24.8%',
      athleteBottomPct: '33.5%',
      badgeTopPct: '77%',
      avatarBoxCls: 'h-[52px] w-[52px] sm:h-[64px] sm:w-[64px]',
      ringColor: '#E2E8F0',
      ringGlow: '0 0 22px rgba(226, 232, 240, 0.34)',
      numeralCls: 'text-2xl sm:text-3xl',
      numeralGradient: 'linear-gradient(180deg, #FFFFFF 0%, #CBD5E1 48%, #64748B 100%)',
      numeralShadow: '0 2px 10px rgba(226, 232, 240, 0.38), 0 3px 6px rgba(0, 0, 0, 0.92)',
      streakTextCls: 'text-slate-100',
      springDelay: 0.22,
    },
    {
      entry: activeTop3[0] || null,
      rank: 1,
      code: '1',
      leftPct: '50%',
      athleteBottomPct: '36.5%',
      badgeTopPct: '74.5%',
      avatarBoxCls: 'h-[58px] w-[58px] sm:h-[72px] sm:w-[72px]',
      ringColor: '#F5C451',
      ringGlow: '0 0 30px rgba(245, 196, 81, 0.56)',
      numeralCls: 'text-3xl sm:text-4xl',
      numeralGradient: 'linear-gradient(180deg, #FEF9C3 0%, #FACC15 48%, #B45309 100%)',
      numeralShadow: '0 2px 14px rgba(250, 204, 21, 0.52), 0 4px 8px rgba(0, 0, 0, 0.95)',
      streakTextCls: 'text-amber-300',
      springDelay: 0.38,
    },
    {
      entry: activeTop3[2] || null,
      rank: 3,
      code: '3',
      leftPct: '75.2%',
      athleteBottomPct: '30.5%',
      badgeTopPct: '78.5%',
      avatarBoxCls: 'h-[52px] w-[52px] sm:h-[64px] sm:w-[64px]',
      ringColor: '#CD7F32',
      ringGlow: '0 0 22px rgba(205, 127, 50, 0.34)',
      numeralCls: 'text-2xl sm:text-3xl',
      numeralGradient: 'linear-gradient(180deg, #FED7AA 0%, #F97316 50%, #7C2D12 100%)',
      numeralShadow: '0 2px 10px rgba(249, 115, 22, 0.38), 0 3px 6px rgba(0, 0, 0, 0.92)',
      streakTextCls: 'text-amber-300/95',
      springDelay: 0.08,
    },
  ];

  const sealText = monthLabel
    ? `${String(gymName || 'BLACK HORSE').toUpperCase()} · ${String(monthLabel).toUpperCase()}`
    : String(gymName || 'BLACK HORSE').toUpperCase();

  return (
    <div ref={stageRef} className="relative">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-12 inset-x-0 h-28 z-0"
        style={{
          background: `radial-gradient(ellipse 80% 72% at 50% 14%, rgba(245, 180, 36, 0.28) 0%, rgba(${gymAccentRgb}, 0.22) 48%, transparent 80%)`,
        }}
      />

      <section
        aria-label="Arena del Olimpo Top 3"
        className="bh-specular-top relative z-10 overflow-hidden rounded-[28px] border border-white/10 bg-[#050507] shadow-[0_22px_52px_rgba(0,0,0,0.75)]"
      >
        <div className="relative w-full aspect-[4/3] overflow-hidden bg-[#050507]">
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
              className="h-full w-full object-cover pointer-events-none select-none opacity-85"
            />
          </motion.div>

          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background: `radial-gradient(circle at 12% 38%, rgba(${gymAccentRgb}, 0.28) 0%, transparent 46%), radial-gradient(circle at 88% 38%, rgba(${gymAccentRgb}, 0.28) 0%, transparent 46%), radial-gradient(ellipse 92% 90% at 50% 48%, transparent 52%, rgba(5, 5, 7, 0.82) 100%), linear-gradient(180deg, rgba(5, 5, 7, 0.48) 0%, transparent 20%, transparent 76%, rgba(5, 5, 7, 0.94) 100%)`,
            }}
          />

          <div
            aria-hidden="true"
            style={{
              clipPath: 'polygon(30% 0%, 70% 0%, 96% 100%, 4% 100%)',
              background: `linear-gradient(180deg, rgba(245, 196, 81, 0.22) 0%, rgba(${gymAccentRgb}, 0.14) 48%, transparent 100%)`,
            }}
            className="bh-god-ray-left pointer-events-none absolute -top-4 left-[30%] -translate-x-1/2 h-[82%] w-44 blur-md"
          />
          <div
            aria-hidden="true"
            style={{
              clipPath: 'polygon(30% 0%, 70% 0%, 96% 100%, 4% 100%)',
              background: `linear-gradient(180deg, rgba(245, 196, 81, 0.22) 0%, rgba(${gymAccentRgb}, 0.14) 48%, transparent 100%)`,
            }}
            className="bh-god-ray-right pointer-events-none absolute -top-4 left-[70%] -translate-x-1/2 h-[82%] w-44 blur-md"
          />

          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
            {RISING_GOLD_EMBERS.map((gp, idx) => (
              <span
                key={`olimpo-ember-${idx}`}
                style={{
                  left: gp.left,
                  bottom: gp.bottom,
                  animationDelay: gp.delay,
                  animationDuration: gp.duration,
                  '--bh-ember-dx': gp.dx,
                }}
                className={`bh-ember-rise absolute ${gp.size} rounded-full bg-amber-300 shadow-[0_0_8px_rgba(251,191,36,0.85)]`}
              />
            ))}
          </div>

          <div
            style={{ borderColor: `rgba(${gymAccentRgb}, 0.35)` }}
            className="pointer-events-none absolute top-3 left-3 z-30 inline-flex items-center gap-1.5 rounded-full border bg-[#050507]/80 backdrop-blur-md px-2.5 py-1 shadow-lg"
          >
            <span
              className="h-1.5 w-1.5 rounded-full shrink-0"
              style={{ backgroundColor: gymAccentHex }}
            />
            <span className="text-[9px] font-black uppercase tracking-[0.16em] text-zinc-200">
              {sealText}
            </span>
          </div>

          {typeof onShareRank === 'function' && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.95 }}
              disabled={shareBusy}
              onClick={onShareRank}
              aria-label="Compartir mi puesto en el ranking"
              className="absolute top-3 right-3 z-30 inline-flex items-center gap-1 rounded-full border border-white/15 bg-[#050507]/75 hover:bg-[#050507]/90 backdrop-blur-md px-2.5 py-1 text-[10px] font-bold text-zinc-100 shadow-lg cursor-pointer transition disabled:opacity-60"
            >
              <Share2 className="h-3 w-3 shrink-0" style={{ color: gymAccentHex }} />
              <span>{shareBusy ? 'Creando...' : 'Compartir'}</span>
            </motion.button>
          )}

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
              const sessionsCount = Number(item.diasMes || 0);

              return (
                <React.Fragment key={item.memberId || `podium-${slot.rank}`}>
                  <motion.div
                    initial={{ opacity: 0, y: 26, scale: 0.92 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{
                      type: 'spring',
                      stiffness: 250,
                      damping: 21,
                      delay: slot.springDelay,
                    }}
                    style={{
                      left: slot.leftPct,
                      bottom: slot.athleteBottomPct,
                    }}
                    className="absolute -translate-x-1/2 z-20 flex flex-col items-center text-center w-[31%]"
                  >
                    <div className="relative mb-1.5 flex items-center justify-center">
                      {slot.rank === 1 && (
                        <>
                          <div
                            aria-hidden="true"
                            className="bh-pulse-glow-soft pointer-events-none absolute -inset-3 rounded-full"
                            style={{
                              background:
                                'radial-gradient(circle, rgba(245, 196, 81, 0.55) 0%, rgba(245, 158, 11, 0.14) 55%, transparent 75%)',
                            }}
                          />
                          <motion.div
                            aria-hidden="true"
                            initial={{ scale: 0.75, opacity: 0 }}
                            animate={{ scale: [0.85, 1.32, 1.45], opacity: [0, 0.9, 0] }}
                            transition={{ delay: 0.54, duration: 0.85, ease: 'easeOut' }}
                            className="pointer-events-none absolute -inset-4 rounded-full border-2 border-amber-300/80 shadow-[0_0_24px_rgba(250,204,21,0.85)]"
                          />
                          <div className="absolute -top-9 sm:-top-10 left-1/2 -translate-x-1/2 z-30 pointer-events-none">
                            <IntegratedGoldCrown />
                          </div>
                        </>
                      )}

                      {slot.rank === 1 ? (
                        <div className="relative p-[2.5px] rounded-full shadow-[0_0_30px_rgba(245,196,81,0.55)]">
                          <div
                            aria-hidden="true"
                            className="bh-spin-slow pointer-events-none absolute inset-0 rounded-full"
                            style={{
                              background:
                                'conic-gradient(from 0deg, #FEF9C3, #F5C451, #92400E, #FEF08A, #F5C451)',
                            }}
                          />
                          <div
                            className={`relative ${slot.avatarBoxCls} rounded-full p-[2px] bg-[#060609] overflow-hidden flex items-center justify-center`}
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
                      ) : (
                        <div
                          style={{
                            borderColor: slot.ringColor,
                            boxShadow: slot.ringGlow,
                          }}
                          className={`relative ${slot.avatarBoxCls} rounded-full border-[2.5px] p-[2px] bg-[#060609] overflow-hidden flex items-center justify-center`}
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
                          <span
                            aria-hidden="true"
                            className="bh-metal-sheen pointer-events-none absolute inset-y-0 w-6 bg-gradient-to-r from-transparent via-white/55 to-transparent"
                            style={{ animationDelay: slot.rank === 2 ? '0.6s' : '2.1s' }}
                          />
                        </div>
                      )}
                    </div>

                    <div className="relative max-w-full rounded-xl bg-[#07080C]/85 border border-white/12 backdrop-blur-md px-2 py-1 shadow-xl overflow-hidden">
                      {slot.rank > 1 && (
                        <span
                          aria-hidden="true"
                          className="bh-metal-sheen pointer-events-none absolute inset-y-0 w-6 bg-gradient-to-r from-transparent via-white/20 to-transparent"
                          style={{ animationDelay: slot.rank === 2 ? '0.8s' : '2.3s' }}
                        />
                      )}
                      <div
                        className={`relative z-10 text-[11px] sm:text-xs font-extrabold truncate leading-tight ${
                          isSelf ? 'text-amber-300' : 'text-white'
                        }`}
                      >
                        {shortName}
                        {isSelf ? ' (Tú)' : ''}
                      </div>
                      <div
                        className={`relative z-10 inline-flex items-center justify-center gap-0.5 text-[10px] font-black bh-tabular leading-tight ${slot.streakTextCls}`}
                      >
                        <Flame className="h-2.5 w-2.5 shrink-0 fill-current" />
                        <span>{item.streakDays}d</span>
                        <span className="text-zinc-400 font-semibold whitespace-nowrap">
                          · {sessionsCount} ses.
                        </span>
                      </div>
                    </div>
                  </motion.div>

                  <div
                    style={{ left: slot.leftPct, top: slot.badgeTopPct }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 z-20 flex flex-col items-center pointer-events-none select-none"
                  >
                    <span
                      aria-hidden="true"
                      style={{
                        backgroundImage: slot.numeralGradient,
                        WebkitBackgroundClip: 'text',
                        WebkitTextFillColor: 'transparent',
                        filter: `drop-shadow(${slot.numeralShadow})`,
                      }}
                      className={`font-black tracking-tight leading-none bh-tabular ${slot.numeralCls}`}
                    >
                      {slot.code}
                    </span>
                    {slot.rank === 1 && (
                      <span className="mt-0.5 rounded-full bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 px-2 py-[1px] text-[8px] font-black uppercase tracking-[0.18em] text-zinc-950 shadow-[0_2px_10px_rgba(245,196,81,0.5)]">
                        LÍDER
                      </span>
                    )}
                  </div>
                </React.Fragment>
              );
            })}
          </motion.div>
        </div>
      </section>
    </div>
  );
}

export function LeaguePodiumShowcase({
  top3Entries = [],
  gymName = 'BLACK HORSE',
  monthLabel = '',
  gymAccentHex = '#DC2626',
  gymAccentRgb = '220, 38, 38',
  onShareRank,
  shareBusy = false,
}) {
  const activeTop3 = (Array.isArray(top3Entries) ? top3Entries : []).filter(
    (item) => Number(item?.streakDays || 0) > 0
  );

  if (activeTop3.length === 0) return null;

  return (
    <LeaguePodiumStage
      activeTop3={activeTop3}
      gymName={gymName}
      monthLabel={monthLabel}
      gymAccentHex={gymAccentHex}
      gymAccentRgb={gymAccentRgb}
      onShareRank={onShareRank}
      shareBusy={shareBusy}
    />
  );
}

export default LeaguePodiumShowcase;

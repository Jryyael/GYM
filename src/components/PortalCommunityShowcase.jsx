import React, { useState } from 'react';
import { motion } from 'framer-motion';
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
function RaffleShowcaseBannerBase({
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
      {/* PLANO 1 (Fondo): Resplandor radial estático ligero (sin filter: blur) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-x-3 -inset-y-1 z-0 rounded-[32px] opacity-65"
        style={{
          background: `radial-gradient(ellipse 68% 64% at 18% 45%, rgba(245, 196, 81, 0.20) 0%, rgba(${gymAccentRgb}, 0.16) 48%, transparent 78%)`,
        }}
      />

      {/* PLANO 2: Tarjeta Cristal Obsidiana (sin backdrop-blur ni loops en scroll) */}
      <div className="relative z-10 overflow-visible rounded-[24px] shadow-[0_16px_38px_rgba(0,0,0,0.68)]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden rounded-[24px] p-[1px] bg-gradient-to-br from-amber-300/35 via-white/10 to-white/[0.06]"
        >
          <div className="h-full w-full rounded-[23px] bg-[#0D0E12]" />
        </div>

        <div className="relative z-10 px-3.5 pt-3.5 pb-3.5 sm:px-4 sm:pt-4 sm:pb-4 space-y-3 overflow-visible">
          {/* Parte superior: Breakout 3D izquierda + Meta / Título / CTA derecha */}
          <div className="flex items-center gap-3 sm:gap-4 overflow-visible">
            {/* Columna Izquierda: Aro estático + Premio Breakout */}
            <div className="relative w-20 sm:w-24 shrink-0 flex flex-col items-center justify-end self-stretch overflow-visible">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 h-24 w-24 rounded-full opacity-75"
                style={{
                  background: `radial-gradient(circle, rgba(245, 196, 81, 0.30) 0%, rgba(${gymAccentRgb}, 0.14) 55%, transparent 78%)`,
                }}
              />

              <div
                aria-hidden="true"
                className="pointer-events-none absolute left-1/2 bottom-1 -translate-x-1/2 h-20 w-20 rounded-full border border-dashed opacity-70"
                style={{
                  borderColor: 'rgba(245, 196, 81, 0.5)',
                  transform: 'perspective(420px) rotateX(68deg)',
                }}
              />

              <img
                src={prizeImageSrc}
                alt={prizeTitle}
                onError={() => setPrizeRenderFailed(true)}
                className={`relative z-20 -mt-11 sm:-mt-12 h-24 w-24 sm:h-28 sm:w-28 object-contain pointer-events-none select-none ${
                  preferTransparentIsoRender ? '' : 'rounded-xl'
                }`}
              />

              <div
                aria-hidden="true"
                className="pointer-events-none relative z-10 -mt-1 h-2 w-14 rounded-full bg-black/80 opacity-65"
              />
            </div>

            {/* Info derecha con espacio amplio para título y participantes */}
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
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-zinc-300 bh-tabular shrink-0">
                  <Users className="h-3 w-3 text-amber-400/85 shrink-0" />
                  <span>{safeCount} en sorteo</span>
                </span>

                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  onClick={onOpenRaffle}
                  className="relative overflow-hidden shrink-0 inline-flex items-center gap-1 rounded-xl border border-amber-400/50 bg-gradient-to-b from-[#1A1B23] to-[#0B0C11] px-3 py-1.5 text-[11px] font-black text-amber-200 shadow-[0_6px_16px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(254,240,138,0.22)] hover:border-amber-300/80 cursor-pointer"
                >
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

export const RaffleShowcaseBanner = React.memo(RaffleShowcaseBannerBase);

function LeaguePodiumStage({
  activeTop3,
  gymName = 'BLACK HORSE',
  monthLabel = '',
  gymAccentHex = '#DC2626',
  gymAccentRgb = '220, 38, 38',
  onShareRank,
  shareBusy = false,
}) {
  const slots = [
    {
      entry: activeTop3[1] || null,
      rank: 2,
      code: '2',
      stepHeightCls: 'pt-5 sm:pt-6',
      avatarBoxCls: 'h-[52px] w-[52px] sm:h-[60px] sm:w-[60px]',
      ringColor: '#E2E8F0',
      ringGlow: '0 0 18px rgba(226, 232, 240, 0.28)',
      numeralCls: 'text-2xl sm:text-3xl',
      numeralGradient: 'linear-gradient(180deg, #FFFFFF 0%, #CBD5E1 52%, #64748B 100%)',
      streakTextCls: 'text-slate-100',
      springDelay: 0.12,
    },
    {
      entry: activeTop3[0] || null,
      rank: 1,
      code: '1',
      stepHeightCls: 'pb-3 sm:pb-4',
      avatarBoxCls: 'h-[60px] w-[60px] sm:h-[68px] sm:w-[68px]',
      ringColor: '#F5C451',
      ringGlow: '0 0 24px rgba(245, 196, 81, 0.45)',
      numeralCls: 'text-3xl sm:text-4xl',
      numeralGradient: 'linear-gradient(180deg, #FEF9C3 0%, #FACC15 50%, #B45309 100%)',
      streakTextCls: 'text-amber-300',
      springDelay: 0.18,
    },
    {
      entry: activeTop3[2] || null,
      rank: 3,
      code: '3',
      stepHeightCls: 'pt-7 sm:pt-8',
      avatarBoxCls: 'h-[50px] w-[50px] sm:h-[58px] sm:w-[58px]',
      ringColor: '#CD7F32',
      ringGlow: '0 0 18px rgba(205, 127, 50, 0.28)',
      numeralCls: 'text-2xl sm:text-3xl',
      numeralGradient: 'linear-gradient(180deg, #FED7AA 0%, #F97316 52%, #7C2D12 100%)',
      streakTextCls: 'text-amber-300/95',
      springDelay: 0.06,
    },
  ];

  const sealText = monthLabel
    ? `${String(gymName || 'BLACK HORSE').toUpperCase()} · ${String(monthLabel).toUpperCase()}`
    : String(gymName || 'BLACK HORSE').toUpperCase();

  return (
    <div className="relative">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-8 inset-x-4 h-20 z-0"
        style={{
          background: `radial-gradient(ellipse 80% 72% at 50% 14%, rgba(245, 180, 36, 0.20) 0%, rgba(${gymAccentRgb}, 0.16) 48%, transparent 80%)`,
        }}
      />

      <section
        aria-label="Arena del Olimpo Top 3"
        className="bh-specular-top relative z-10 overflow-hidden rounded-[28px] border border-white/10 bg-[#050507] shadow-[0_18px_42px_rgba(0,0,0,0.72)]"
      >
        {/* Fondo de Arena + viñeta estática limpia sin filtros pesados */}
        <img
          src={communityArenaWebp}
          alt=""
          aria-hidden="true"
          decoding="async"
          className="pointer-events-none select-none absolute inset-0 h-full w-full object-cover opacity-75"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background: `radial-gradient(circle at 50% 42%, rgba(245, 196, 81, 0.12) 0%, transparent 56%), radial-gradient(circle at 12% 38%, rgba(${gymAccentRgb}, 0.22) 0%, transparent 46%), radial-gradient(circle at 88% 38%, rgba(${gymAccentRgb}, 0.22) 0%, transparent 46%), linear-gradient(180deg, rgba(5, 5, 7, 0.65) 0%, rgba(5, 5, 7, 0.2) 26%, rgba(5, 5, 7, 0.55) 70%, rgba(5, 5, 7, 0.96) 100%)`,
          }}
        />

        {/* Barra superior independiente */}
        <div className="relative z-30 flex items-center justify-between gap-2 px-3.5 pt-3.5 sm:px-4 sm:pt-4">
          <div
            style={{ borderColor: `rgba(${gymAccentRgb}, 0.35)` }}
            className="pointer-events-none inline-flex items-center gap-1.5 rounded-full border bg-[#0D0E12]/95 px-2.5 py-1 shadow-md min-w-0"
          >
            <span
              className="h-1.5 w-1.5 rounded-full shrink-0"
              style={{ backgroundColor: gymAccentHex }}
            />
            <span className="text-[9px] font-black uppercase tracking-[0.16em] text-zinc-200 truncate">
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
              className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-[#0D0E12]/95 hover:bg-[#171820] px-2.5 py-1 text-[10px] font-bold text-zinc-100 shadow-md cursor-pointer transition disabled:opacity-60 shrink-0"
            >
              <Share2 className="h-3 w-3 shrink-0" style={{ color: gymAccentHex }} />
              <span>{shareBusy ? 'Creando...' : 'Compartir'}</span>
            </motion.button>
          )}
        </div>

        {/* Espacio amplio (pt-14 sm:pt-16) para que la corona del #1 respire sin tocar la barra superior */}
        <div className="relative z-20 min-h-[275px] sm:min-h-[310px] pt-14 sm:pt-16 pb-5 px-2.5 sm:px-4 grid grid-cols-3 items-end gap-2 sm:gap-3">
          {slots.map((slot) => {
            const item = slot.entry;
            if (!item) {
              return (
                <div
                  key={`league-podium-empty-${slot.rank}`}
                  className={`flex flex-col items-center text-center min-w-0 ${slot.stepHeightCls}`}
                >
                  <div className="mb-2 h-11 w-11 sm:h-12 sm:w-12 rounded-full border border-dashed border-white/20 bg-[#0D0E12]/90 flex items-center justify-center text-[10px] font-bold text-zinc-400">
                    #{slot.rank}
                  </div>
                  <span className="rounded-full bg-[#0D0E12]/90 border border-white/10 px-2 py-0.5 text-[9px] font-semibold text-zinc-400">
                    Disponible
                  </span>
                  <span
                    aria-hidden="true"
                    style={{
                      backgroundImage: slot.numeralGradient,
                      WebkitBackgroundClip: 'text',
                      WebkitTextFillColor: 'transparent',
                    }}
                    className={`mt-2.5 font-black tracking-tight leading-none select-none pointer-events-none bh-tabular opacity-45 ${slot.numeralCls}`}
                  >
                    {slot.code}
                  </span>
                </div>
              );
            }

            const shortName = getShortAthleteName(item.nombre);
            const isSelf = Boolean(item.isCurrentMember);

            return (
              <motion.div
                key={item.memberId || `podium-${slot.rank}`}
                initial={{ opacity: 0, y: 18, scale: 0.94 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{
                  type: 'spring',
                  stiffness: 280,
                  damping: 24,
                  delay: slot.springDelay,
                }}
                className={`flex flex-col items-center text-center min-w-0 overflow-visible ${slot.stepHeightCls}`}
              >
                {/* 1. Avatar + Corona dorada del #1 (overflow-visible + z-index superior) */}
                <div className="relative overflow-visible flex items-center justify-center">
                  {slot.rank === 1 && (
                    <div className="absolute -top-9 sm:-top-10 left-1/2 -translate-x-1/2 z-30 pointer-events-none">
                      <IntegratedGoldCrown />
                    </div>
                  )}

                  {slot.rank === 1 ? (
                    <div
                      className="relative p-[2.5px] rounded-full"
                      style={{
                        background:
                          'linear-gradient(135deg, #FEF9C3 0%, #F5C451 50%, #B45309 100%)',
                        boxShadow: slot.ringGlow,
                      }}
                    >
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
                    </div>
                  )}
                </div>

                {/* 2. Nombre + 1 sola métrica principal (sin saturación ni traslape) */}
                <div className="mt-2.5 w-full rounded-xl bg-[#0D0E12]/95 border border-white/12 px-2 py-1.5 shadow-lg">
                  <div
                    className={`text-[11px] sm:text-xs font-extrabold truncate leading-tight ${
                      isSelf ? 'text-amber-300' : 'text-white'
                    }`}
                  >
                    {shortName}
                    {isSelf ? ' (Tú)' : ''}
                  </div>
                  <div
                    className={`mt-0.5 inline-flex items-center justify-center gap-1 text-[10px] font-black bh-tabular leading-tight ${slot.streakTextCls}`}
                  >
                    <Flame className="h-2.5 w-2.5 shrink-0 fill-current" />
                    <span>{item.streakDays}d</span>
                  </div>
                </div>

                {/* 3. Escalón / Numeral claramente separado debajo */}
                <div className="mt-2 flex flex-col items-center pointer-events-none select-none">
                  <span
                    aria-hidden="true"
                    style={{
                      backgroundImage: slot.numeralGradient,
                      WebkitBackgroundClip: 'text',
                      WebkitTextFillColor: 'transparent',
                    }}
                    className={`font-black tracking-tight leading-none bh-tabular ${slot.numeralCls}`}
                  >
                    {slot.code}
                  </span>
                  {slot.rank === 1 && (
                    <span className="mt-1 rounded-full bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 px-2 py-[1px] text-[8px] font-black uppercase tracking-[0.18em] text-zinc-950 shadow-sm">
                      LÍDER
                    </span>
                  )}
                </div>
              </motion.div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function LeaguePodiumShowcaseBase({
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

export const LeaguePodiumShowcase = React.memo(LeaguePodiumShowcaseBase);

export default LeaguePodiumShowcase;

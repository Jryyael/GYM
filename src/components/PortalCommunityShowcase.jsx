import React from 'react';
import { ArrowRight } from 'lucide-react';
import SafeImage from './SafeImage';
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
      className="relative overflow-hidden rounded-[24px] border border-amber-400/25 bg-gradient-to-r from-[#161209] via-[#0D0E12] to-[#0D0E12] p-3.5 shadow-[0_14px_34px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(254,243,199,0.12)]"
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
        <button
          type="button"
          onClick={onOpenRaffle}
          className="shrink-0 inline-flex items-center gap-1 rounded-xl border border-amber-400/45 bg-gradient-to-b from-amber-300 to-amber-500 px-3 py-2 text-[11px] font-black text-zinc-950 shadow-[0_6px_18px_rgba(245,158,11,0.28)] hover:brightness-105 bh-press cursor-pointer"
        >
          <span>Ver sorteo</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

/**
 * Podio #1 #2 #3 estilo liga deportiva oscura con aros metálicos y pedestales de cristal.
 */
export function LeaguePodiumShowcase({ top3Entries = [] }) {
  const activeTop3 = (Array.isArray(top3Entries) ? top3Entries : []).filter(
    (item) => Number(item?.streakDays || 0) > 0
  );

  if (activeTop3.length === 0) return null;

  const slots = [
    {
      entry: activeTop3[1] || null,
      rank: 2,
      avatarBoxCls: 'h-[60px] w-[60px]',
      ringColor: '#CBD5E1',
      ringGlow: '0 0 18px rgba(203, 213, 225, 0.25)',
      badgeBg: '#E2E8F0',
      badgeText: '#09090B',
      streakTextCls: 'text-slate-200',
      pedestalHeightCls: 'h-14',
      pedestalStyle: {
        borderTopColor: 'rgba(203, 213, 225, 0.72)',
        background:
          'linear-gradient(180deg, rgba(203, 213, 225, 0.14) 0%, rgba(13, 14, 18, 0.92) 72%, rgba(9, 9, 12, 1) 100%)',
      },
      orderDelay: '60ms',
    },
    {
      entry: activeTop3[0] || null,
      rank: 1,
      avatarBoxCls: 'h-[76px] w-[76px]',
      ringColor: '#F5C451',
      ringGlow: '0 0 28px rgba(245, 196, 81, 0.42)',
      badgeBg: '#F5C451',
      badgeText: '#09090B',
      streakTextCls: 'text-amber-300',
      pedestalHeightCls: 'h-20',
      pedestalStyle: {
        borderTopColor: 'rgba(245, 196, 81, 0.9)',
        background:
          'linear-gradient(180deg, rgba(245, 196, 81, 0.18) 0%, rgba(16, 14, 10, 0.94) 72%, rgba(9, 9, 12, 1) 100%)',
      },
      orderDelay: '0ms',
    },
    {
      entry: activeTop3[2] || null,
      rank: 3,
      avatarBoxCls: 'h-[60px] w-[60px]',
      ringColor: '#CD7F32',
      ringGlow: '0 0 18px rgba(205, 127, 50, 0.25)',
      badgeBg: '#CD7F32',
      badgeText: '#FFFFFF',
      streakTextCls: 'text-amber-400/90',
      pedestalHeightCls: 'h-11',
      pedestalStyle: {
        borderTopColor: 'rgba(205, 127, 50, 0.72)',
        background:
          'linear-gradient(180deg, rgba(205, 127, 50, 0.14) 0%, rgba(13, 14, 18, 0.92) 72%, rgba(9, 9, 12, 1) 100%)',
      },
      orderDelay: '110ms',
    },
  ];

  return (
    <section
      aria-label="Podio Top 3 de Temporada"
      className="relative overflow-hidden rounded-[28px] border border-white/10 bg-[#0A0B0F] px-3 pt-6 pb-0 shadow-[0_18px_45px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.08)]"
    >
      {/* Reflectores cálidos de estadio en la parte superior */}
      <div
        aria-hidden="true"
        style={{ clipPath: 'polygon(38% 0%, 62% 0%, 92% 100%, 8% 100%)' }}
        className="bh-spotlight-beam pointer-events-none absolute -top-4 left-1/4 -translate-x-1/2 h-48 w-44 bg-gradient-to-b from-amber-300/20 via-amber-400/6 to-transparent blur-md"
      />
      <div
        aria-hidden="true"
        style={{
          clipPath: 'polygon(38% 0%, 62% 0%, 92% 100%, 8% 100%)',
          animationDelay: '-3.5s',
        }}
        className="bh-spotlight-beam pointer-events-none absolute -top-4 left-3/4 -translate-x-1/2 h-48 w-44 bg-gradient-to-b from-amber-200/18 via-amber-400/5 to-transparent blur-md"
      />

      {/* Líneas de profundidad tenues y halo radial dorado detrás del #1 */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-10 left-1/2 -translate-x-1/2 h-44 w-56 rounded-full bg-amber-400/14 blur-3xl bh-pulse-glow-soft"
      />

      {/* Partículas / serpentinas doradas cayendo suavemente sobre el #1 */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-[28%] top-0 h-44 overflow-hidden">
        {[
          { left: '14%', delay: '0s', duration: '4.4s', w: 'w-1', h: 'h-2.5' },
          { left: '30%', delay: '1.1s', duration: '5.1s', w: 'w-1.5', h: 'h-1.5' },
          { left: '48%', delay: '0.4s', duration: '4.8s', w: 'w-1', h: 'h-2' },
          { left: '66%', delay: '1.8s', duration: '4.3s', w: 'w-1.5', h: 'h-1.5' },
          { left: '82%', delay: '2.5s', duration: '5.2s', w: 'w-1', h: 'h-2.5' },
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

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-[radial-gradient(ellipse_at_bottom,rgba(255,255,255,0.03),transparent_70%)]"
      />

      <div className="relative grid grid-cols-3 gap-2 sm:gap-3 items-end">
        {slots.map((slot) => {
          const item = slot.entry;
          if (!item) {
            return (
              <div
                key={`league-podium-empty-${slot.rank}`}
                className="flex flex-col items-center justify-end min-w-0"
              >
                <div className="mb-2 h-11 w-11 rounded-full border border-dashed border-white/12 bg-white/[0.02] flex items-center justify-center text-[10px] font-bold text-zinc-600">
                  #{slot.rank}
                </div>
                <div className="text-[10px] font-semibold text-zinc-600 mb-2">Disponible</div>
                <div
                  className={`w-full rounded-t-2xl border-t border-x border-white/[0.06] bg-white/[0.02] flex items-center justify-center ${slot.pedestalHeightCls}`}
                >
                  <span className="text-xl font-black text-white/[0.06] select-none bh-tabular">
                    {slot.rank}
                  </span>
                </div>
              </div>
            );
          }

          const shortName = getShortAthleteName(item.nombre);
          const isSelf = Boolean(item.isCurrentMember);

          return (
            <div
              key={item.memberId || `podium-${slot.rank}`}
              style={{ animationDelay: slot.orderDelay }}
              className="flex flex-col items-center text-center min-w-0 animate-bh-podium"
            >
              {/* Avatar con aro metálico e insignia integrada */}
              <div className={`relative ${slot.rank === 1 ? 'mt-3 mb-2.5' : 'mb-2'}`}>
                {slot.rank === 1 && (
                  <div className="absolute -top-4 left-1/2 -translate-x-1/2 z-20 pointer-events-none">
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
                    <div className="h-full w-full rounded-full bg-zinc-900 flex items-center justify-center font-black text-sm text-white">
                      {shortName.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                </div>

                <span
                  style={{
                    backgroundColor: slot.badgeBg,
                    color: slot.badgeText,
                  }}
                  className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 rounded-full border border-[#0A0B0F] px-2 py-0.5 text-[10px] font-black leading-none shadow-md bh-tabular"
                >
                  {slot.rank}
                </span>
              </div>

              <div
                className={`text-xs sm:text-sm font-extrabold truncate max-w-full px-1 leading-tight ${
                  isSelf ? 'text-amber-300' : 'text-white'
                }`}
              >
                {shortName}
                {isSelf ? ' (Tú)' : ''}
              </div>

              <div className={`mt-0.5 mb-2 text-[11px] font-black bh-tabular ${slot.streakTextCls}`}>
                🔥 {item.streakDays}d
              </div>

              {/* Pedestal compacto tipo cristal oscuro */}
              <div
                style={slot.pedestalStyle}
                className={`w-full rounded-t-2xl border-t-2 border-x border-white/[0.07] flex items-center justify-center ${slot.pedestalHeightCls}`}
              >
                <span className="font-mono text-2xl sm:text-3xl font-black tracking-tighter text-white/[0.14] select-none bh-tabular">
                  {slot.rank}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default LeaguePodiumShowcase;

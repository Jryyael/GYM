import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Crown,
  Flame,
  Gift,
  Image as ImageIcon,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import {
  computeSeasonTop100Ranking,
  formatRouletteScheduleDate,
  formatSeasonPassTitle,
  normalizeSeasonLabel,
  pickActiveNextAndLastRoulettes,
  resolveSeasonPrizeImage,
} from '../utils/streakRoulette';
import ImagePickerField from './ImagePickerField';
import StreakRouletteWidget from './StreakRouletteWidget';

const PRESET_PRIZES = [
  'Bote de Proteína',
  'Creatina Monohidratada',
  'Pre-Entreno',
  'Playera BLACK HORSE',
  'Shaker + Regalo',
  'Semana Gratis',
];

const SEASON_DURATION_OPTIONS = [
  { id: 'quarterly', label: '3 Meses (90 días)' },
  { id: 'monthly', label: '1 Mes' },
  { id: 'biweekly', label: '15 Días' },
  { id: 'custom', label: 'Fecha exacta' },
];

const SEASON_PRESETS = ['T01', 'T02', 'T03', 'T04'];

function formatDateLocalInput(d) {
  const pad = (v) => String(v).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(
    d.getMinutes()
  )}`;
}

function toDatetimeLocalValue(iso, defaultOffsetDays = 90) {
  const ms = Date.parse(iso || '') || Date.now() + defaultOffsetDays * 24 * 3600 * 1000;
  return formatDateLocalInput(new Date(ms));
}

function computeScheduleDateForDuration(freq, isNext = false, anchorDateTime = '') {
  const now = new Date();
  const anchorMs = isNext ? Date.parse(anchorDateTime || '') : NaN;
  const baseMs = Number.isFinite(anchorMs) ? anchorMs : now.getTime();
  let daysToAdd = 90;
  if (freq === 'quarterly') daysToAdd = 90;
  else if (freq === 'monthly') daysToAdd = 30;
  else if (freq === 'biweekly') daysToAdd = 15;
  else {
    return anchorDateTime || formatDateLocalInput(new Date(now.getTime() + 90 * 24 * 3600 * 1000));
  }
  const target = new Date(baseMs + daysToAdd * 24 * 3600 * 1000);
  target.setHours(20, 0, 0, 0);
  return formatDateLocalInput(target);
}

function nextSeasonCodeFrom(currentLabel = 'T01') {
  const norm = normalizeSeasonLabel(currentLabel, 1);
  const match = norm.match(/(\d+)/);
  const num = match ? Number(match[1]) + 1 : 2;
  return `T${String(num).padStart(2, '0')}`;
}

function PrizePhotoField({ label, value, onChange, prizeName }) {
  const safeVal = String(value || '').trim();
  const isHttpUrl = /^https?:\/\//i.test(safeVal);
  const effectivePreview = resolveSeasonPrizeImage(safeVal);

  return (
    <div className="space-y-2 rounded-xl border border-[#27272A] bg-[#09090B] p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-200">
          <ImageIcon className="h-3.5 w-3.5 text-[#E10600]" />
          {label}
        </span>
        {safeVal && (
          <button
            type="button"
            onClick={() => onChange('')}
            className="text-[11px] font-bold text-[#E10600] hover:brightness-110 cursor-pointer"
          >
            Usar proteína por defecto
          </button>
        )}
      </div>

      <div className="flex items-center gap-3">
        <img
          src={effectivePreview}
          alt={prizeName || 'Premio'}
          className="h-14 w-14 rounded-xl border border-amber-500/50 bg-black object-cover shrink-0"
        />
        <div className="flex-1 min-w-0">
          <ImagePickerField
            label="Subir foto desde PC"
            value={safeVal}
            onChange={(url) => onChange(url)}
            fallbackLabel={prizeName || 'Premio'}
            maxSize={480}
          />
        </div>
      </div>

      <input
        type="url"
        value={isHttpUrl ? safeVal : ''}
        onChange={(e) => onChange(e.target.value)}
        placeholder="O pega una URL directa de imagen (https://...)"
        className="w-full rounded-lg border border-[#27272A] bg-[#111114] px-2.5 py-1.5 text-[11px] text-white placeholder-zinc-500 focus:border-[#E10600] focus:outline-none"
      />
    </div>
  );
}

function SeasonDurationPicker({ value, onSelect }) {
  return (
    <div className="space-y-1.5">
      <label className="text-xs font-bold text-zinc-300">Duración de la temporada</label>
      <div className="flex flex-wrap gap-1.5">
        {SEASON_DURATION_OPTIONS.map((opt) => {
          const active = value === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onSelect(opt.id)}
              className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition cursor-pointer ${
                active
                  ? 'border-[#E10600] bg-[#E10600] text-white'
                  : 'border-[#27272A] bg-[#09090B] text-zinc-300 hover:border-zinc-500'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function StreakRouletteAdminPage({
  gymId = 'default',
  members = [],
  accessLogs = [],
  diasApertura,
  streakRoulettes = [],
  onSaveRoulette,
  onSpinNow,
  onFinalizeSpin,
  onMarkDelivered,
  onDeleteRoulette,
  onRefreshRoulettes,
  onResetSeasonStreaks,
}) {
  const selection = useMemo(
    () => pickActiveNextAndLastRoulettes(streakRoulettes),
    [streakRoulettes]
  );
  const { activeRoulette, nextRoulette, lastFinishedRoulette, finishedHistory } = selection;

  // Temporada Actual ('activa')
  const [curSeasonLabel, setCurSeasonLabel] = useState('T01');
  const [curPrize, setCurPrize] = useState('Bote de Proteína');
  const [curDesc, setCurDesc] = useState('Sorteo Top 100 · #1 del ranking gana Mes Gratis');
  const [curPrizeImage, setCurPrizeImage] = useState('');
  const [curDuration, setCurDuration] = useState('quarterly');
  const [curDateTime, setCurDateTime] = useState(() => toDatetimeLocalValue('', 90));
  const [isSavingCurrent, setIsSavingCurrent] = useState(false);

  // Siguiente Temporada en Cola ('programada')
  const [nextSeasonLabel, setNextSeasonLabel] = useState('T02');
  const [nextPrize, setNextPrize] = useState('Creatina Monohidratada');
  const [nextDesc, setNextDesc] = useState('');
  const [nextPrizeImage, setNextPrizeImage] = useState('');
  const [nextDuration, setNextDuration] = useState('quarterly');
  const [nextDateTime, setNextDateTime] = useState(() => toDatetimeLocalValue('', 180));
  const [isSavingNext, setIsSavingNext] = useState(false);

  const [isSpinningRequest, setIsSpinningRequest] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [isResettingStreaks, setIsResettingStreaks] = useState(false);
  const [resetErrorMsg, setResetErrorMsg] = useState('');

  useEffect(() => {
    if (activeRoulette) {
      setCurSeasonLabel(normalizeSeasonLabel(activeRoulette.season_label, 1));
      setCurPrize(activeRoulette.prize_name || 'Bote de Proteína');
      setCurDesc(activeRoulette.prize_description || '');
      setCurPrizeImage(activeRoulette.prize_image_url || '');
      setCurDuration(activeRoulette.schedule_frequency || 'quarterly');
      setCurDateTime(toDatetimeLocalValue(activeRoulette.scheduled_at, 90));
    }
  }, [
    activeRoulette?.id,
    activeRoulette?.season_label,
    activeRoulette?.prize_name,
    activeRoulette?.prize_description,
    activeRoulette?.prize_image_url,
    activeRoulette?.schedule_frequency,
    activeRoulette?.scheduled_at,
  ]);

  useEffect(() => {
    if (nextRoulette) {
      setNextSeasonLabel(normalizeSeasonLabel(nextRoulette.season_label, 2));
      setNextPrize(nextRoulette.prize_name || 'Creatina Monohidratada');
      setNextDesc(nextRoulette.prize_description || '');
      setNextPrizeImage(nextRoulette.prize_image_url || '');
      setNextDuration(nextRoulette.schedule_frequency || 'quarterly');
      setNextDateTime(toDatetimeLocalValue(nextRoulette.scheduled_at, 180));
    } else if (activeRoulette?.season_label) {
      setNextSeasonLabel(nextSeasonCodeFrom(activeRoulette.season_label));
    }
  }, [
    nextRoulette?.id,
    nextRoulette?.season_label,
    nextRoulette?.prize_name,
    nextRoulette?.prize_description,
    nextRoulette?.prize_image_url,
    nextRoulette?.schedule_frequency,
    nextRoulette?.scheduled_at,
    activeRoulette?.season_label,
  ]);

  const seasonRanking = useMemo(
    () =>
      computeSeasonTop100Ranking({
        members,
        accessLogs,
        diasApertura,
      }),
    [members, accessLogs, diasApertura]
  );

  const top100Participants = seasonRanking.top100Participants;
  const rank1Leader = seasonRanking.rank1Winner;

  const showStatus = (ok, text) => {
    setFeedback({ ok, text });
    setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 5500);
  };

  const handleSaveCurrent = async (e) => {
    e.preventDefault();
    if (isSavingCurrent) return;
    if (!curPrize.trim()) {
      showStatus(false, 'Escribe el nombre del premio actual.');
      return;
    }
    const cleanSeason = normalizeSeasonLabel(curSeasonLabel, 1);
    setIsSavingCurrent(true);
    try {
      const scheduledIso = new Date(curDateTime).toISOString();
      const res = await onSaveRoulette?.({
        id: activeRoulette?.status === 'girando' ? undefined : activeRoulette?.id,
        gym_id: gymId,
        title: formatSeasonPassTitle(cleanSeason),
        season_label: cleanSeason,
        prize_name: curPrize.trim(),
        prize_description: curDesc.trim(),
        prize_image_url: curPrizeImage.trim(),
        schedule_frequency: curDuration,
        min_streak_days: 1,
        scheduled_at: scheduledIso,
        status: 'activa',
      });
      if (res?.ok === false) {
        showStatus(false, res.message || 'No se pudo guardar la temporada actual.');
      } else {
        showStatus(true, `✅ ${formatSeasonPassTitle(cleanSeason)} publicado en vivo en /mi-gym.`);
      }
    } finally {
      setIsSavingCurrent(false);
    }
  };

  const handleSaveNext = async (e) => {
    e.preventDefault();
    if (isSavingNext) return;
    if (!nextPrize.trim()) {
      showStatus(false, 'Escribe el nombre del próximo premio.');
      return;
    }
    const cleanSeason = normalizeSeasonLabel(nextSeasonLabel, 2);
    setIsSavingNext(true);
    try {
      const scheduledIso = new Date(nextDateTime).toISOString();
      const res = await onSaveRoulette?.({
        id: nextRoulette?.id,
        gym_id: gymId,
        title: formatSeasonPassTitle(cleanSeason),
        season_label: cleanSeason,
        prize_name: nextPrize.trim(),
        prize_description: nextDesc.trim(),
        prize_image_url: nextPrizeImage.trim(),
        schedule_frequency: nextDuration,
        min_streak_days: 1,
        scheduled_at: scheduledIso,
        status: 'programada',
      });
      if (res?.ok === false) {
        showStatus(false, res.message || 'No se pudo guardar la siguiente temporada.');
      } else {
        showStatus(true, `✅ Siguiente temporada (${cleanSeason}) guardada en cola.`);
      }
    } finally {
      setIsSavingNext(false);
    }
  };

  const handleCloseSeasonAndPickWinners = async () => {
    if (isSpinningRequest) return;
    const targetRoul = activeRoulette;
    if (!targetRoul?.id) {
      showStatus(false, 'Primero guarda y publica la temporada actual antes de cerrarla.');
      return;
    }
    if (targetRoul.status === 'girando') {
      showStatus(false, 'El sorteo de esta temporada ya está corriendo en vivo.');
      return;
    }
    if (top100Participants.length === 0) {
      showStatus(false, 'No hay socios en el ranking Top 100 todavía.');
      return;
    }
    const rank1Full = rank1Leader
      ? members.find((m) => String(m.id) === String(rank1Leader.id)) || null
      : null;

    setIsSpinningRequest(true);
    try {
      const res = await onSpinNow?.(targetRoul, top100Participants, rank1Full);
      if (res?.ok) {
        showStatus(
          true,
          res.message ||
            '👑 Temporada cerrada: #1 recibió Mes Gratis + Corona Dorada y se inició la ruleta Top 100.'
        );
      } else {
        showStatus(false, res?.message || 'No se pudo cerrar la temporada.');
      }
    } finally {
      setIsSpinningRequest(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Exclusivo Admin PC: Pase de Temporada */}
      <div className="rounded-2xl border border-amber-500/35 bg-[#111114] p-5 text-white flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-widest text-amber-400">
            <Crown className="h-4 w-4" />
            SALÓN DE LA FAMA · CONTROL EXCLUSIVO ADMIN PC
          </div>
          <h2 className="text-xl sm:text-2xl font-black tracking-tight text-white">
            Pase de Temporada y Regla Top 100
          </h2>
          <p className="text-xs text-zinc-400">
            El puesto <strong className="text-amber-300">#1</strong> gana <strong className="text-white">Mes Gratis + Corona Dorada permanente</strong>, y los puestos <strong className="text-emerald-300">#1 al #100</strong> participan en el sorteo del premio.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={isRefreshing}
            onClick={async () => {
              setIsRefreshing(true);
              try {
                await onRefreshRoulettes?.();
              } finally {
                setIsRefreshing(false);
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#27272A] bg-[#09090B] px-3.5 py-2.5 text-xs font-bold text-zinc-200 hover:border-zinc-500 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            Refrescar
          </button>

          <button
            type="button"
            disabled={isResettingStreaks}
            onClick={() => {
              setResetConfirmText('');
              setResetErrorMsg('');
              setResetModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3.5 py-2.5 text-xs font-extrabold text-amber-300 hover:bg-amber-500/25 cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reiniciar Rachas de Temporada
          </button>

          <button
            type="button"
            disabled={
              isSpinningRequest ||
              !activeRoulette ||
              activeRoulette.status === 'girando' ||
              top100Participants.length === 0
            }
            onClick={handleCloseSeasonAndPickWinners}
            className="inline-flex items-center gap-2 rounded-xl bg-[#E10600] px-5 py-2.5 text-xs sm:text-sm font-black text-white shadow-sm hover:brightness-110 disabled:opacity-50 transition cursor-pointer"
          >
            <Play className="h-4 w-4 fill-current" />
            {activeRoulette?.status === 'girando'
              ? 'Cerrando Temporada en Vivo...'
              : isSpinningRequest
              ? 'Cerrando Temporada...'
              : 'Cerrar Temporada y Elegir Ganadores'}
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.ok ? 'status' : 'alert'}
          className={`rounded-xl border px-4 py-3 text-xs font-bold ${
            feedback.ok
              ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300'
              : 'border-red-500/40 bg-red-950/30 text-red-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Vista Previa de la Tarjeta Móvil (/mi-gym) + Ranking Top 100 Elegible */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-6 space-y-3">
          <div className="rounded-2xl border border-[#27272A] bg-[#111114] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-black uppercase tracking-wider text-zinc-200">
                Vista previa en celular (/mi-gym · Solo lectura)
              </div>
              <span className="text-[11px] font-semibold text-zinc-400">
                Toca la tarjeta para probar el modal
              </span>
            </div>
            <StreakRouletteWidget
              activeRoulette={activeRoulette}
              nextRoulette={nextRoulette}
              lastFinishedRoulette={lastFinishedRoulette}
              eligibleParticipants={top100Participants}
              onAutoTriggerSpin={onSpinNow}
              onSpinAnimationComplete={onFinalizeSpin}
            />
          </div>

          {rank1Leader && (
            <div className="rounded-2xl border border-amber-500/40 bg-[#111114] p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="h-10 w-10 rounded-xl bg-amber-400 text-zinc-950 flex items-center justify-center shrink-0">
                  <Crown className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <div className="text-[10px] font-black uppercase tracking-wider text-amber-400">
                    Líder actual #1 · Ganador de Mes Gratis + Corona
                  </div>
                  <div className="text-sm font-black text-white truncate">
                    {rank1Leader.nombre}
                  </div>
                </div>
              </div>
              <span className="rounded-full bg-[#09090B] border border-amber-500/40 px-3 py-1 font-mono text-xs font-black text-amber-400 shrink-0">
                🔥 {rank1Leader.streak}d
              </span>
            </div>
          )}
        </div>

        {/* Lista en vivo Top 100 */}
        <div className="xl:col-span-6 rounded-2xl border border-[#27272A] bg-[#111114] p-5 space-y-3">
          <div className="flex items-center justify-between gap-2 border-b border-[#27272A] pb-3">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-[#E10600]" />
              <div>
                <h3 className="text-sm font-black text-white">
                  Ranking Top 100 elegible ({top100Participants.length} / 100)
                </h3>
                <p className="text-[11px] text-zinc-400">
                  Puestos #1 al #100 participan en el sorteo del producto
                </p>
              </div>
            </div>
            <span className="rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-300 px-2.5 py-0.5 text-[11px] font-black">
              Top 100 en vivo
            </span>
          </div>

          {top100Participants.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#27272A] bg-[#09090B] p-6 text-center text-xs text-zinc-400">
              Aún no hay socios en el ranking.
            </div>
          ) : (
            <div className="max-h-72 overflow-y-auto divide-y divide-[#27272A]">
              {top100Participants.map((p, idx) => (
                <div key={p.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`h-6 w-7 rounded-lg font-mono text-[10px] font-black flex items-center justify-center shrink-0 ${
                        idx === 0
                          ? 'bg-amber-400 text-zinc-950'
                          : idx < 3
                          ? 'bg-zinc-800 text-amber-300'
                          : 'bg-[#09090B] border border-[#27272A] text-white'
                      }`}
                    >
                      #{p.rank || idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="font-bold text-white truncate flex items-center gap-1.5">
                        <span>{p.nombre}</span>
                        {idx === 0 && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 px-1.5 py-0.2 text-[9px] font-black text-amber-300">
                            <Crown className="h-2.5 w-2.5 text-amber-400" /> MES GRATIS
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-zinc-400">
                        {p.folio || p.id} · {p.plan}
                      </div>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 px-2.5 py-0.5 font-mono text-[11px] font-black text-emerald-300 shrink-0">
                    <Flame className="h-3 w-3 text-orange-400" />
                    {p.streak}d
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Formularios: Temporada Actual y Siguiente Temporada en Cola */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Form 1: Temporada Actual */}
        <form
          onSubmit={handleSaveCurrent}
          className="rounded-2xl border border-[#27272A] bg-[#111114] p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[#27272A] pb-3">
            <div className="flex items-center gap-2">
              <span className="h-8 w-8 rounded-xl bg-[#E10600]/15 border border-[#E10600]/35 flex items-center justify-center">
                <Gift className="h-4 w-4 text-[#E10600]" />
              </span>
              <div>
                <h3 className="text-sm font-black text-white">Temporada Actual en Juego</h3>
                <p className="text-[11px] text-zinc-400">
                  Configura etiqueta, premio, foto y duración visible en /mi-gym
                </p>
              </div>
            </div>
            {activeRoulette?.id && (
              <span className="rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 px-2.5 py-0.5 text-[10px] font-black uppercase">
                {normalizeSeasonLabel(activeRoulette.season_label, 1)} Activa
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-zinc-300">Etiqueta temporada</label>
              <input
                type="text"
                required
                maxLength={8}
                value={curSeasonLabel}
                onChange={(e) => setCurSeasonLabel(e.target.value.toUpperCase())}
                placeholder="T01"
                className="w-full rounded-xl border border-[#27272A] bg-[#09090B] px-3 py-2 text-sm font-mono font-black text-white uppercase focus:border-[#E10600] focus:outline-none"
              />
              <div className="flex flex-wrap gap-1 pt-0.5">
                {SEASON_PRESETS.map((tag) => (
                  <button
                    key={`cur-tag-${tag}`}
                    type="button"
                    onClick={() => setCurSeasonLabel(tag)}
                    className="rounded border border-[#27272A] bg-[#09090B] px-1.5 py-0.5 text-[10px] font-mono font-bold text-zinc-300 hover:border-[#E10600] cursor-pointer"
                  >
                    {tag}
                  </button>
                ))}
              </div>
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              <label className="text-xs font-bold text-zinc-300">Premio de temporada (Top 100)</label>
              <input
                type="text"
                required
                value={curPrize}
                onChange={(e) => setCurPrize(e.target.value)}
                placeholder="Ej. Bote de Proteína"
                className="w-full rounded-xl border border-[#27272A] bg-[#09090B] px-3 py-2 text-sm font-semibold text-white placeholder-zinc-500 focus:border-[#E10600] focus:outline-none"
              />
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {PRESET_PRIZES.map((preset) => (
                  <button
                    key={`cur-${preset}`}
                    type="button"
                    onClick={() => setCurPrize(preset)}
                    className="rounded-lg border border-[#27272A] bg-[#09090B] px-2 py-0.5 text-[10px] font-bold text-zinc-300 hover:border-[#E10600] hover:text-[#E10600] cursor-pointer"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-zinc-300">
              Nota / detalle del premio (opcional)
            </label>
            <input
              type="text"
              value={curDesc}
              onChange={(e) => setCurDesc(e.target.value)}
              placeholder="Ej. Bote de Proteína 5 lb · #1 Mes Gratis + Sorteo Top 100"
              className="w-full rounded-xl border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs text-white placeholder-zinc-500 focus:border-[#E10600] focus:outline-none"
            />
          </div>

          <PrizePhotoField
            label="Foto del premio actual"
            value={curPrizeImage}
            onChange={setCurPrizeImage}
            prizeName={curPrize}
          />

          <SeasonDurationPicker
            value={curDuration}
            onSelect={(freq) => {
              setCurDuration(freq);
              if (freq !== 'custom') {
                setCurDateTime(computeScheduleDateForDuration(freq, false, curDateTime));
              }
            }}
          />

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-zinc-300">Fecha y hora exacta de cierre</label>
            <input
              type="datetime-local"
              required
              value={curDateTime}
              onChange={(e) => {
                setCurDuration('custom');
                setCurDateTime(e.target.value);
              }}
              className="w-full rounded-xl border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs font-mono text-white focus:border-[#E10600] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={isSavingCurrent}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#E10600] px-4 py-2.5 text-xs font-black text-white hover:brightness-110 disabled:opacity-50 cursor-pointer shadow-sm"
          >
            <Save className="h-4 w-4" />
            {isSavingCurrent ? 'Guardando...' : 'Guardar Pase de Temporada Actual'}
          </button>
        </form>

        {/* Form 2: Siguiente Temporada en Cola */}
        <form
          onSubmit={handleSaveNext}
          className="rounded-2xl border border-[#27272A] bg-[#111114] p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[#27272A] pb-3">
            <div className="flex items-center gap-2">
              <span className="h-8 w-8 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center">
                <Sparkles className="h-4 w-4 text-amber-400" />
              </span>
              <div>
                <h3 className="text-sm font-black text-white">Siguiente Temporada en Cola</h3>
                <p className="text-[11px] text-zinc-400">
                  Se activa automáticamente al cerrar la temporada actual
                </p>
              </div>
            </div>
            {nextRoulette?.id && (
              <button
                type="button"
                onClick={() => onDeleteRoulette?.(nextRoulette.id)}
                title="Quitar siguiente temporada"
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-red-950/40 hover:text-[#E10600] cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-zinc-300">Etiqueta</label>
              <input
                type="text"
                required
                maxLength={8}
                value={nextSeasonLabel}
                onChange={(e) => setNextSeasonLabel(e.target.value.toUpperCase())}
                placeholder="T02"
                className="w-full rounded-xl border border-[#27272A] bg-[#09090B] px-3 py-2 text-sm font-mono font-black text-white uppercase focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              <label className="text-xs font-bold text-zinc-300">Próximo premio en camino</label>
              <input
                type="text"
                required
                value={nextPrize}
                onChange={(e) => setNextPrize(e.target.value)}
                placeholder="Ej. Creatina Monohidratada"
                className="w-full rounded-xl border border-[#27272A] bg-[#09090B] px-3 py-2 text-sm font-semibold text-white placeholder-zinc-500 focus:border-amber-500 focus:outline-none"
              />
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {PRESET_PRIZES.map((preset) => (
                  <button
                    key={`nxt-${preset}`}
                    type="button"
                    onClick={() => setNextPrize(preset)}
                    className="rounded-lg border border-[#27272A] bg-[#09090B] px-2 py-0.5 text-[10px] font-bold text-zinc-300 hover:border-amber-500 hover:text-amber-300 cursor-pointer"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-zinc-300">
              Nota / detalle opcional
            </label>
            <input
              type="text"
              value={nextDesc}
              onChange={(e) => setNextDesc(e.target.value)}
              placeholder="Ej. Mantente en el Top 100 para entrar al sorteo"
              className="w-full rounded-xl border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs text-white placeholder-zinc-500 focus:border-amber-500 focus:outline-none"
            />
          </div>

          <PrizePhotoField
            label="Foto del siguiente premio (opcional)"
            value={nextPrizeImage}
            onChange={setNextPrizeImage}
            prizeName={nextPrize}
          />

          <SeasonDurationPicker
            value={nextDuration}
            onSelect={(freq) => {
              setNextDuration(freq);
              if (freq !== 'custom') {
                setNextDateTime(computeScheduleDateForDuration(freq, true, curDateTime));
              }
            }}
          />

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-zinc-300">Fecha y hora del siguiente cierre</label>
            <input
              type="datetime-local"
              required
              value={nextDateTime}
              onChange={(e) => {
                setNextDuration('custom');
                setNextDateTime(e.target.value);
              }}
              className="w-full rounded-xl border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs font-mono text-white focus:border-amber-500 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={isSavingNext}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[#27272A] bg-[#09090B] px-4 py-2.5 text-xs font-black text-white hover:border-zinc-500 disabled:opacity-50 cursor-pointer"
          >
            <Calendar className="h-4 w-4 text-amber-400" />
            {isSavingNext ? 'Guardando...' : 'Guardar Siguiente Temporada en Cola'}
          </button>
        </form>
      </div>

      {/* Historial de Campeones y Entrega de Premios */}
      <div className="rounded-2xl border border-[#27272A] bg-[#111114] p-5 space-y-3">
        <div className="flex items-center justify-between gap-2 border-b border-[#27272A] pb-3">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-amber-400" />
            <h3 className="text-sm font-black text-white">
              Historial de Temporadas Cerradas y Entrega de Premios
            </h3>
          </div>
          <span className="text-xs font-mono font-bold text-zinc-400">
            {finishedHistory.length} temporada(s)
          </span>
        </div>

        {finishedHistory.length === 0 ? (
          <p className="text-xs text-zinc-400 py-2">
            Todavía no hay temporadas cerradas. Al cerrar una temporada aparecerá aquí el campeón #1 y el ganador del sorteo Top 100.
          </p>
        ) : (
          <div className="divide-y divide-[#27272A]">
            {finishedHistory.map((item) => (
              <div
                key={item.id}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={resolveSeasonPrizeImage(item.prize_image_url)}
                    alt={item.prize_name || 'Premio'}
                    className="h-11 w-11 rounded-xl border border-[#27272A] bg-black object-cover shrink-0"
                  />
                  <div className="space-y-0.5 min-w-0">
                    <div className="font-black text-sm text-white flex items-center gap-2 flex-wrap">
                      <span className="rounded bg-[#09090B] border border-[#27272A] px-1.5 py-0.5 font-mono text-[10px] text-amber-400">
                        {normalizeSeasonLabel(item.season_label, 1)}
                      </span>
                      <span>{item.winner_name}</span>
                      {item.winner_folio && (
                        <span className="rounded bg-[#09090B] border border-[#27272A] px-2 py-0.5 font-mono text-[10px] font-bold text-zinc-300">
                          {item.winner_folio}
                        </span>
                      )}
                    </div>
                    <div className="text-zinc-400">
                      Premio Top 100: <strong className="text-[#E10600]">{item.prize_name}</strong>
                      {item.rank1_winner_name ? (
                        <>
                          {' '}
                          · <span className="text-amber-300 font-bold">👑 #1 Mes Gratis: {item.rank1_winner_name}</span>
                        </>
                      ) : null}{' '}
                      · {formatRouletteScheduleDate(item.spin_started_at || item.scheduled_at)}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onMarkDelivered?.({
                      rouletteId: item.id,
                      delivered: !item.prize_delivered,
                    })
                  }
                  className={`shrink-0 inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-black border transition cursor-pointer ${
                    item.prize_delivered
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                      : 'border-amber-500/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                  }`}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {item.prize_delivered ? 'Premio Entregado ✓' : 'Marcar Premio Entregado'}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal Confirmación Explícita: Reiniciar Rachas de Temporada */}
      {resetModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4"
          onClick={() => {
            if (!isResettingStreaks) setResetModalOpen(false);
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[#27272A] bg-[#111114] p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2 text-[#E10600]">
                <AlertTriangle className="h-5 w-5 shrink-0" />
                <h3 className="text-base font-black text-white">
                  Reiniciar Rachas de Temporada
                </h3>
              </div>
              <button
                type="button"
                disabled={isResettingStreaks}
                onClick={() => setResetModalOpen(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-[#1E1E24] hover:text-white cursor-pointer disabled:opacity-50"
                aria-label="Cerrar confirmación"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl border border-amber-500/40 bg-amber-500/15 p-3.5 text-xs text-amber-200 space-y-1.5">
              <p className="font-extrabold">
                ⚠️ Antes de reiniciar, recuerda sortear y cerrar primero la temporada activa.
              </p>
              <p className="text-amber-300/90">
                Esta acción reiniciará únicamente las rachas actuales a 0 para todos los socios del gimnasio, conservando intactos sus récords históricos, fechas de último acceso y el historial de asistencias.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-zinc-300">
                Para confirmar, escribe <span className="font-mono font-black text-[#E10600]">REINICIAR</span>:
              </label>
              <input
                type="text"
                autoFocus
                disabled={isResettingStreaks}
                value={resetConfirmText}
                onChange={(e) => {
                  setResetErrorMsg('');
                  setResetConfirmText(e.target.value);
                }}
                placeholder="REINICIAR"
                className="w-full rounded-xl border border-[#27272A] bg-[#09090B] px-3 py-2 font-mono text-sm font-black uppercase text-white focus:border-[#E10600] focus:outline-none"
              />
            </div>

            {resetErrorMsg && (
              <div className="rounded-xl border border-red-500/40 bg-red-950/30 px-3 py-2 text-xs font-bold text-red-200">
                {resetErrorMsg}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={isResettingStreaks}
                onClick={() => setResetModalOpen(false)}
                className="rounded-xl border border-[#27272A] bg-[#09090B] px-4 py-2 text-xs font-bold text-zinc-300 hover:border-zinc-500 cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={
                  isResettingStreaks || resetConfirmText.trim().toUpperCase() !== 'REINICIAR'
                }
                onClick={async () => {
                  if (resetConfirmText.trim().toUpperCase() !== 'REINICIAR') return;
                  setIsResettingStreaks(true);
                  setResetErrorMsg('');
                  try {
                    const res = await onResetSeasonStreaks?.();
                    if (!res?.ok) {
                      setResetErrorMsg(
                        res?.message || 'Error al reiniciar rachas en la nube.'
                      );
                      return;
                    }
                    setResetModalOpen(false);
                    setResetConfirmText('');
                    showStatus(true, res.message || 'Rachas reiniciadas a 0 ✓');
                  } catch (err) {
                    setResetErrorMsg(
                      err instanceof Error ? err.message : 'Error inesperado al reiniciar.'
                    );
                  } finally {
                    setIsResettingStreaks(false);
                  }
                }}
                className="rounded-xl bg-[#E10600] px-4 py-2 text-xs font-black text-white hover:brightness-110 disabled:opacity-45 cursor-pointer"
              >
                {isResettingStreaks ? 'Reiniciando...' : 'Confirmar reinicio a 0'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

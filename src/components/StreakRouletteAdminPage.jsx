import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Crown,
  Flame,
  Gift,
  Image as ImageIcon,
  Play,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  Trophy,
  Users,
} from 'lucide-react';
import {
  computeEligibleRouletteParticipants,
  formatRouletteScheduleDate,
  pickActiveNextAndLastRoulettes,
} from '../utils/streakRoulette';
import ImagePickerField from './ImagePickerField';
import StreakRouletteWidget from './StreakRouletteWidget';

const PRESET_PRIZES = [
  'Bote de Proteína',
  'Creatina Monohidratada',
  'Semana Gratis',
  'Pre-Entreno',
  'Playera BLACK HORSE',
  'Shaker + Regalo',
];

const FREQUENCY_OPTIONS = [
  { id: 'monthly_end', label: 'Cada mes (fin de mes)' },
  { id: 'biweekly', label: 'Cada 15 días' },
  { id: 'custom', label: 'Personalizado' },
];

function formatDateLocalInput(d) {
  const pad = (v) => String(v).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(
    d.getMinutes()
  )}`;
}

function toDatetimeLocalValue(iso, defaultOffsetHours = 24) {
  const ms = Date.parse(iso || '') || Date.now() + defaultOffsetHours * 3600 * 1000;
  return formatDateLocalInput(new Date(ms));
}

function computeScheduleDateForFrequency(freq, isNext = false, anchorDateTime = '') {
  const now = new Date();
  if (freq === 'monthly_end') {
    let target = new Date(now.getFullYear(), now.getMonth() + 1, 0, 20, 0, 0, 0);
    if (isNext) {
      const anchorMs = Date.parse(anchorDateTime || '');
      const base = Number.isFinite(anchorMs) ? new Date(anchorMs) : target;
      target = new Date(base.getFullYear(), base.getMonth() + 2, 0, 20, 0, 0, 0);
    } else if (target.getTime() <= now.getTime()) {
      target = new Date(now.getFullYear(), now.getMonth() + 2, 0, 20, 0, 0, 0);
    }
    return formatDateLocalInput(target);
  }
  if (freq === 'biweekly') {
    const anchorMs = isNext ? Date.parse(anchorDateTime || '') : NaN;
    const baseMs = Number.isFinite(anchorMs) ? anchorMs : now.getTime();
    const target = new Date(baseMs + 15 * 24 * 3600 * 1000);
    target.setHours(20, 0, 0, 0);
    return formatDateLocalInput(target);
  }
  return anchorDateTime || formatDateLocalInput(new Date(now.getTime() + 24 * 3600 * 1000));
}

function PrizePhotoField({ label, value, onChange, prizeName }) {
  const safeVal = String(value || '').trim();
  const isHttpUrl = /^https?:\/\//i.test(safeVal);
  return (
    <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700">
          <ImageIcon className="h-3.5 w-3.5 text-[#E10600]" />
          {label}
        </span>
        {safeVal && (
          <button
            type="button"
            onClick={() => onChange('')}
            className="text-[11px] font-bold text-red-600 hover:text-red-700 cursor-pointer"
          >
            Quitar foto
          </button>
        )}
      </div>

      <ImagePickerField
        label="Subir foto desde PC"
        value={safeVal}
        onChange={(url) => onChange(url)}
        fallbackLabel={prizeName || 'Premio'}
        maxSize={480}
      />

      <input
        type="url"
        value={isHttpUrl ? safeVal : ''}
        onChange={(e) => onChange(e.target.value)}
        placeholder="O pega una URL directa de imagen (https://...)"
        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] text-slate-900 focus:border-[#E10600] focus:outline-none"
      />
    </div>
  );
}

function ScheduleFrequencyPicker({ value, onSelect }) {
  return (
    <div className="space-y-1.5">
      <label className="text-xs font-bold text-slate-700">Frecuencia del sorteo</label>
      <div className="flex flex-wrap gap-1.5">
        {FREQUENCY_OPTIONS.map((opt) => {
          const active = value === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onSelect(opt.id)}
              className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition cursor-pointer ${
                active
                  ? 'border-[#E10600] bg-[#E10600] text-white shadow-xs'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-400'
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
}) {
  const selection = useMemo(
    () => pickActiveNextAndLastRoulettes(streakRoulettes),
    [streakRoulettes]
  );
  const { activeRoulette, nextRoulette, lastFinishedRoulette, finishedHistory } = selection;

  // Formulario Ruleta Actual ('activa')
  const [curPrize, setCurPrize] = useState('Bote de Proteína');
  const [curDesc, setCurDesc] = useState('');
  const [curPrizeImage, setCurPrizeImage] = useState('');
  const [curFrequency, setCurFrequency] = useState('custom');
  const [curMinDays, setCurMinDays] = useState(3);
  const [curDateTime, setCurDateTime] = useState(() => toDatetimeLocalValue('', 24));
  const [isSavingCurrent, setIsSavingCurrent] = useState(false);

  // Formulario Siguiente Ruleta en Cola ('programada')
  const [nextPrize, setNextPrize] = useState('Creatina Monohidratada');
  const [nextDesc, setNextDesc] = useState('');
  const [nextPrizeImage, setNextPrizeImage] = useState('');
  const [nextFrequency, setNextFrequency] = useState('custom');
  const [nextMinDays, setNextMinDays] = useState(5);
  const [nextDateTime, setNextDateTime] = useState(() => toDatetimeLocalValue('', 168));
  const [isSavingNext, setIsSavingNext] = useState(false);

  const [isSpinningRequest, setIsSpinningRequest] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    if (activeRoulette) {
      setCurPrize(activeRoulette.prize_name || 'Bote de Proteína');
      setCurDesc(activeRoulette.prize_description || '');
      setCurPrizeImage(activeRoulette.prize_image_url || '');
      setCurFrequency(activeRoulette.schedule_frequency || 'custom');
      setCurMinDays(Math.max(1, Number(activeRoulette.min_streak_days) || 3));
      setCurDateTime(toDatetimeLocalValue(activeRoulette.scheduled_at, 24));
    }
  }, [
    activeRoulette?.id,
    activeRoulette?.prize_name,
    activeRoulette?.prize_description,
    activeRoulette?.prize_image_url,
    activeRoulette?.schedule_frequency,
    activeRoulette?.min_streak_days,
    activeRoulette?.scheduled_at,
  ]);

  useEffect(() => {
    if (nextRoulette) {
      setNextPrize(nextRoulette.prize_name || 'Creatina Monohidratada');
      setNextDesc(nextRoulette.prize_description || '');
      setNextPrizeImage(nextRoulette.prize_image_url || '');
      setNextFrequency(nextRoulette.schedule_frequency || 'custom');
      setNextMinDays(Math.max(1, Number(nextRoulette.min_streak_days) || 5));
      setNextDateTime(toDatetimeLocalValue(nextRoulette.scheduled_at, 168));
    }
  }, [
    nextRoulette?.id,
    nextRoulette?.prize_name,
    nextRoulette?.prize_description,
    nextRoulette?.prize_image_url,
    nextRoulette?.schedule_frequency,
    nextRoulette?.min_streak_days,
    nextRoulette?.scheduled_at,
  ]);

  const activeThreshold = activeRoulette
    ? Math.max(1, Number(activeRoulette.min_streak_days) || 3)
    : Math.max(1, Number(curMinDays) || 3);

  const eligibleParticipants = useMemo(
    () =>
      computeEligibleRouletteParticipants({
        members,
        accessLogs,
        diasApertura,
        minStreakDays: activeThreshold,
      }),
    [members, accessLogs, diasApertura, activeThreshold]
  );

  const showStatus = (ok, text) => {
    setFeedback({ ok, text });
    setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  const handleSaveCurrent = async (e) => {
    e.preventDefault();
    if (isSavingCurrent) return;
    if (!curPrize.trim()) {
      showStatus(false, 'Escribe el nombre del premio actual.');
      return;
    }
    setIsSavingCurrent(true);
    try {
      const scheduledIso = new Date(curDateTime).toISOString();
      const res = await onSaveRoulette?.({
        id: activeRoulette?.status === 'girando' ? undefined : activeRoulette?.id,
        gym_id: gymId,
        title: 'Ruleta de Racha Black Horse',
        prize_name: curPrize.trim(),
        prize_description: curDesc.trim(),
        prize_image_url: curPrizeImage.trim(),
        schedule_frequency: curFrequency,
        min_streak_days: Math.max(1, Math.round(Number(curMinDays) || 3)),
        scheduled_at: scheduledIso,
        status: 'activa',
      });
      if (res?.ok === false) {
        showStatus(false, res.message || 'No se pudo guardar la ruleta actual.');
      } else {
        showStatus(true, '✅ Ruleta actual programada y publicada en vivo en /mi-gym.');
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
    setIsSavingNext(true);
    try {
      const scheduledIso = new Date(nextDateTime).toISOString();
      const res = await onSaveRoulette?.({
        id: nextRoulette?.id,
        gym_id: gymId,
        title: 'Siguiente Ruleta de Racha Black Horse',
        prize_name: nextPrize.trim(),
        prize_description: nextDesc.trim(),
        prize_image_url: nextPrizeImage.trim(),
        schedule_frequency: nextFrequency,
        min_streak_days: Math.max(1, Math.round(Number(nextMinDays) || 5)),
        scheduled_at: scheduledIso,
        status: 'programada',
      });
      if (res?.ok === false) {
        showStatus(false, res.message || 'No se pudo guardar la siguiente ruleta.');
      } else {
        showStatus(true, '✅ Siguiente premio guardado en cola (visible en vista previa de /mi-gym).');
      }
    } finally {
      setIsSavingNext(false);
    }
  };

  const handleSpinNow = async () => {
    if (isSpinningRequest) return;
    const targetRoul = activeRoulette;
    if (!targetRoul?.id) {
      showStatus(false, 'Primero guarda y programa la ruleta actual antes de girar.');
      return;
    }
    if (targetRoul.status === 'girando') {
      showStatus(false, 'Esta ruleta ya está girando en vivo.');
      return;
    }
    if (eligibleParticipants.length === 0) {
      showStatus(
        false,
        `Ningún socio cumple con ${activeThreshold}+ días de racha activa todavía.`
      );
      return;
    }
    setIsSpinningRequest(true);
    try {
      const res = await onSpinNow?.(targetRoul, eligibleParticipants);
      if (res?.ok) {
        showStatus(true, '🔥 ¡Ruleta girando en vivo en todos los celulares conectados!');
      } else {
        showStatus(false, res?.message || 'No se pudo iniciar el giro en vivo.');
      }
    } finally {
      setIsSpinningRequest(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Oscuro BLACK HORSE + Botón Girar en Vivo Ahora */}
      <div className="rounded-2xl border border-zinc-800 bg-[#09090B] p-5 text-white shadow-lg flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-widest text-amber-400">
            <Crown className="h-4 w-4" />
            GAMIFICACIÓN BLACK HORSE · SUPABASE REALTIME
          </div>
          <h2 className="text-xl sm:text-2xl font-black tracking-tight text-white">
            Ruleta de Racha en Vivo
          </h2>
          <p className="text-xs text-zinc-400">
            Premia la constancia de tus socios con huella. Programa el sorteo actual y deja listo el siguiente premio en cola.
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
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3.5 py-2.5 text-xs font-bold text-zinc-200 hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            Refrescar
          </button>

          <button
            type="button"
            disabled={
              isSpinningRequest ||
              !activeRoulette ||
              activeRoulette.status === 'girando' ||
              eligibleParticipants.length === 0
            }
            onClick={handleSpinNow}
            className="inline-flex items-center gap-2 rounded-xl bg-[#E10600] px-5 py-2.5 text-xs sm:text-sm font-black text-white shadow-lg hover:bg-red-700 disabled:opacity-50 transition cursor-pointer"
          >
            <Play className="h-4 w-4 fill-current" />
            {activeRoulette?.status === 'girando'
              ? 'Girando en Vivo...'
              : isSpinningRequest
              ? 'Lanzando giro...'
              : 'Girar / Elegir ganador ahora'}
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.ok ? 'status' : 'alert'}
          className={`rounded-xl border px-4 py-3 text-xs font-bold ${
            feedback.ok
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
              : 'border-red-300 bg-red-50 text-red-900'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Vista Previa Exacta de lo que ven los Socios + Lista de Elegibles */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-7">
          <StreakRouletteWidget
            activeRoulette={activeRoulette}
            nextRoulette={nextRoulette}
            lastFinishedRoulette={lastFinishedRoulette}
            eligibleParticipants={eligibleParticipants}
            onAutoTriggerSpin={onSpinNow}
            onSpinAnimationComplete={onFinalizeSpin}
          />
        </div>

        {/* Lista en vivo de Socios Elegibles */}
        <div className="xl:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-[#E10600]" />
              <div>
                <h3 className="text-sm font-black text-slate-900">
                  Socios elegibles ({eligibleParticipants.length})
                </h3>
                <p className="text-[11px] text-slate-500">
                  Racha activa con huella ≥ {activeThreshold} días
                </p>
              </div>
            </div>
            <span className="rounded-full bg-amber-100 text-amber-900 px-2.5 py-0.5 text-[11px] font-black">
              En vivo
            </span>
          </div>

          {eligibleParticipants.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
              Ningún socio alcanza todavía {activeThreshold} días de racha activa. Puedes bajar los días mínimos para incluir más participantes.
            </div>
          ) : (
            <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
              {eligibleParticipants.map((p, idx) => (
                <div key={p.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="h-6 w-6 rounded-lg bg-zinc-950 text-white font-mono text-[10px] font-black flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 truncate">{p.nombre}</div>
                      <div className="text-[11px] font-mono text-slate-500">
                        {p.folio || p.id} · {p.plan}
                      </div>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 font-mono text-[11px] font-black text-emerald-800 shrink-0">
                    <Flame className="h-3 w-3 text-orange-500" />
                    {p.streak}d
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Formularios: Ruleta Actual y Siguiente Ruleta en Cola */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Form 1: Ruleta Actual */}
        <form
          onSubmit={handleSaveCurrent}
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <span className="h-8 w-8 rounded-xl bg-[#E10600]/10 border border-[#E10600]/30 flex items-center justify-center">
                <Gift className="h-4 w-4 text-[#E10600]" />
              </span>
              <div>
                <h3 className="text-sm font-black text-slate-900">Ruleta Actual en Juego</h3>
                <p className="text-[11px] text-slate-500">
                  Aparece con cuenta regresiva activa en /mi-gym
                </p>
              </div>
            </div>
            {activeRoulette?.id && (
              <span className="rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-0.5 text-[10px] font-black uppercase">
                Activa
              </span>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700">Premio actual</label>
            <input
              type="text"
              required
              value={curPrize}
              onChange={(e) => setCurPrize(e.target.value)}
              placeholder="Ej. Bote de Proteína"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-900 focus:border-[#E10600] focus:outline-none"
            />
            <div className="flex flex-wrap gap-1.5 pt-1">
              {PRESET_PRIZES.map((preset) => (
                <button
                  key={`cur-${preset}`}
                  type="button"
                  onClick={() => setCurPrize(preset)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold text-slate-700 hover:border-[#E10600] hover:text-[#E10600] cursor-pointer"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700">
              Nota / detalle del premio (opcional)
            </label>
            <input
              type="text"
              value={curDesc}
              onChange={(e) => setCurDesc(e.target.value)}
              placeholder="Ej. Sabor chocolate 2 lb · Recoge en recepción"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-[#E10600] focus:outline-none"
            />
          </div>

          <PrizePhotoField
            label="Foto real del premio actual (opcional)"
            value={curPrizeImage}
            onChange={setCurPrizeImage}
            prizeName={curPrize}
          />

          <ScheduleFrequencyPicker
            value={curFrequency}
            onSelect={(freq) => {
              setCurFrequency(freq);
              if (freq !== 'custom') {
                setCurDateTime(computeScheduleDateForFrequency(freq, false, curDateTime));
              }
            }}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700">Días mínimos de racha</label>
              <input
                type="number"
                min={1}
                max={365}
                required
                value={curMinDays}
                onChange={(e) => setCurMinDays(Number(e.target.value) || 1)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono font-bold text-slate-900 focus:border-[#E10600] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700">Fecha y hora exacta del giro</label>
              <input
                type="datetime-local"
                required
                value={curDateTime}
                onChange={(e) => {
                  setCurFrequency('custom');
                  setCurDateTime(e.target.value);
                }}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono text-slate-900 focus:border-[#E10600] focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isSavingCurrent}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#09090B] px-4 py-2.5 text-xs font-black text-white hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
          >
            <Save className="h-4 w-4 text-[#E10600]" />
            {isSavingCurrent ? 'Guardando...' : 'Guardar Ruleta Actual'}
          </button>
        </form>

        {/* Form 2: Siguiente Ruleta en Cola */}
        <form
          onSubmit={handleSaveNext}
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <span className="h-8 w-8 rounded-xl bg-amber-100 border border-amber-300 flex items-center justify-center">
                <Sparkles className="h-4 w-4 text-amber-700" />
              </span>
              <div>
                <h3 className="text-sm font-black text-slate-900">Siguiente Ruleta en Cola</h3>
                <p className="text-[11px] text-slate-500">
                  Se muestra bloqueada en /mi-gym y se activa al terminar la actual
                </p>
              </div>
            </div>
            {nextRoulette?.id && (
              <button
                type="button"
                onClick={() => onDeleteRoulette?.(nextRoulette.id)}
                title="Quitar siguiente ruleta"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700">Próximo premio en camino</label>
            <input
              type="text"
              required
              value={nextPrize}
              onChange={(e) => setNextPrize(e.target.value)}
              placeholder="Ej. Creatina Monohidratada"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-900 focus:border-amber-500 focus:outline-none"
            />
            <div className="flex flex-wrap gap-1.5 pt-1">
              {PRESET_PRIZES.map((preset) => (
                <button
                  key={`nxt-${preset}`}
                  type="button"
                  onClick={() => setNextPrize(preset)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold text-slate-700 hover:border-amber-500 hover:text-amber-700 cursor-pointer"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700">
              Nota / detalle opcional
            </label>
            <input
              type="text"
              value={nextDesc}
              onChange={(e) => setNextDesc(e.target.value)}
              placeholder="Ej. Mantén tu racha para desbloquearla"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-amber-500 focus:outline-none"
            />
          </div>

          <PrizePhotoField
            label="Foto del siguiente premio en cola (opcional)"
            value={nextPrizeImage}
            onChange={setNextPrizeImage}
            prizeName={nextPrize}
          />

          <ScheduleFrequencyPicker
            value={nextFrequency}
            onSelect={(freq) => {
              setNextFrequency(freq);
              if (freq !== 'custom') {
                setNextDateTime(computeScheduleDateForFrequency(freq, true, curDateTime));
              }
            }}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700">Días mínimos de racha</label>
              <input
                type="number"
                min={1}
                max={365}
                required
                value={nextMinDays}
                onChange={(e) => setNextMinDays(Number(e.target.value) || 1)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono font-bold text-slate-900 focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700">Fecha y hora del siguiente giro</label>
              <input
                type="datetime-local"
                required
                value={nextDateTime}
                onChange={(e) => {
                  setNextFrequency('custom');
                  setNextDateTime(e.target.value);
                }}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono text-slate-900 focus:border-amber-500 focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isSavingNext}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-900 bg-white px-4 py-2.5 text-xs font-black text-slate-900 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
          >
            <Calendar className="h-4 w-4 text-amber-600" />
            {isSavingNext ? 'Guardando...' : 'Guardar Siguiente Ruleta en Cola'}
          </button>
        </form>
      </div>

      {/* Historial de Ganadores y Control de Entrega de Premios */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-amber-600" />
            <h3 className="text-sm font-black text-slate-900">
              Historial de Ganadores y Entrega de Premios
            </h3>
          </div>
          <span className="text-xs font-mono font-bold text-slate-500">
            {finishedHistory.length} sorteo(s)
          </span>
        </div>

        {finishedHistory.length === 0 ? (
          <p className="text-xs text-slate-500 py-2">
            Todavía no hay sorteos finalizados. Cuando gires la ruleta aparecerá aquí el ganador para controlar la entrega en recepción.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {finishedHistory.map((item) => (
              <div
                key={item.id}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {item.prize_image_url && (
                    <img
                      src={item.prize_image_url}
                      alt={item.prize_name || 'Premio'}
                      className="h-11 w-11 rounded-xl border border-slate-200 object-cover shrink-0"
                    />
                  )}
                  <div className="space-y-0.5 min-w-0">
                    <div className="font-black text-sm text-slate-900 flex items-center gap-2 flex-wrap">
                      <span>{item.winner_name}</span>
                      {item.winner_folio && (
                        <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-600">
                          {item.winner_folio}
                        </span>
                      )}
                    </div>
                    <div className="text-slate-600">
                      Premio: <strong className="text-[#E10600]">{item.prize_name}</strong> ·{' '}
                      {formatRouletteScheduleDate(item.spin_started_at || item.scheduled_at)}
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
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                      : 'border-amber-400 bg-amber-50 text-amber-900 hover:bg-amber-100'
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
    </div>
  );
}

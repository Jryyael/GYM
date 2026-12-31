import React, { useMemo, useState } from 'react';
import {
  Dumbbell,
  Gift,
  Lock,
  Megaphone,
  MessageCircle,
  Sparkles,
  X,
} from 'lucide-react';
import {
  applyWaImportActionsToDays,
  buildRoutineDaysFromParsedText,
  getWaDaysValidationStats,
  parseRoutineText,
} from '../utils/routineTextParser';
import {
  ensureValidUuid,
  sendMemberInboxGiftInCloud,
  upsertGymExerciseInCloud,
} from '../services/syncEngine';
import {
  normalizeRoutineGoalKey,
  normalizeRoutineTargetGender,
} from '../utils/workoutEngine';
import SuperAdminWaPreview from './SuperAdminWaPreview';

function buildWhatsAppGiftUrl(rawPhone, memberName, giftTitle) {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (digits.length < 10) return '';
  const e164 = digits.length === 10 ? `52${digits}` : digits;
  const first = String(memberName || 'campeón').trim().split(/\s+/)[0] || 'campeón';
  const msg = `Hola ${first}, te envié un regalo especial ("${
    giftTitle || 'Sorpresa VIP'
  }") a tu Buzón en /mi-gym 🎁 Entra con tu teléfono y NIP para reclamarlo. — Yael`;
  return `https://wa.me/${e164}?text=${encodeURIComponent(msg)}`;
}

/**
 * Modal de Super Admin para enviar regalos/rutinas/anuncios al buzón del socio.
 * Remitente fijado por UI y garantizado por trigger en Supabase como 'Yael'.
 */
export default function SuperAdminGiftModal({
  targetMember = null,
  gymName = 'Black Horse',
  availableSkins = [],
  routinesCatalog = [],
  exercisesCatalog = [],
  muscleOptions = [],
  equipmentOptions = [],
  onQuickCreatedExercise,
  onClose,
  onSent,
}) {
  const [kind, setKind] = useState('reward_skin'); // 'reward_skin' | 'routine_gift' | 'announcement'
  const [selectedSkinId, setSelectedSkinId] = useState(
    availableSkins[0]?.id || 'gold_champion'
  );
  const [routineSource, setRoutineSource] = useState('existing'); // 'existing' | 'whatsapp'
  const [selectedRoutineId, setSelectedRoutineId] = useState('');
  const [waRawText, setWaRawText] = useState('');
  const [waActions, setWaActions] = useState({});
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [sentSuccess, setSentSuccess] = useState(false);

  const memberName = String(targetMember?.name || targetMember?.nombre || 'Socio').trim();
  const memberId = String(targetMember?.id || '').trim();
  const memberGymId = String(targetMember?.gym_id || 'default').trim() || 'default';
  const memberPhone = String(targetMember?.phone || targetMember?.telefono || '').trim();

  const assignableRoutines = useMemo(() => {
    const list = Array.isArray(routinesCatalog) ? routinesCatalog : [];
    return list.filter((r) => {
      const days = Array.isArray(r?.days)
        ? r.days
        : Array.isArray(r?.days_config)
        ? r.days_config
        : [];
      return days.length > 0;
    });
  }, [routinesCatalog]);

  const activeRoutineChoice = useMemo(
    () =>
      assignableRoutines.find((r) => String(r.id) === String(selectedRoutineId)) ||
      assignableRoutines[0] ||
      null,
    [assignableRoutines, selectedRoutineId]
  );

  const waParsed = useMemo(() => {
    const raw = String(waRawText || '').trim();
    if (!raw || kind !== 'routine_gift' || routineSource !== 'whatsapp') return null;
    return parseRoutineText(raw, exercisesCatalog);
  }, [waRawText, exercisesCatalog, kind, routineSource]);

  const waDays = useMemo(() => {
    if (!waParsed) return [];
    const baseDays = buildRoutineDaysFromParsedText(waParsed);
    return applyWaImportActionsToDays(baseDays, waActions);
  }, [waParsed, waActions]);

  const waStats = useMemo(() => getWaDaysValidationStats(waDays), [waDays]);

  const selectedSkinMeta = useMemo(
    () => availableSkins.find((s) => s.id === selectedSkinId) || availableSkins[0] || null,
    [availableSkins, selectedSkinId]
  );

  const resolvedTitle = useMemo(() => {
    const custom = String(title || '').trim();
    if (custom) return custom;
    if (kind === 'reward_skin') {
      return `Skin exclusiva: ${selectedSkinMeta?.label || 'Campeón Dorado'}`;
    }
    if (kind === 'routine_gift') {
      if (routineSource === 'whatsapp') {
        return `Rutina personalizada (${waDays.length || 1} días)`;
      }
      return String(activeRoutineChoice?.title || 'Rutina de regalo').trim();
    }
    return 'Mensaje especial de Yael';
  }, [title, kind, selectedSkinMeta, routineSource, waDays.length, activeRoutineChoice]);

  const waUrl = buildWhatsAppGiftUrl(memberPhone, memberName, resolvedTitle);

  if (!targetMember) return null;

  const handleQuickCreateCatalogExercise = async (slotKey, draft) => {
    const cleanName = String(draft?.name || '').trim();
    if (!cleanName) return { ok: false, message: 'Escribe un nombre válido.' };
    const payload = {
      id: ensureValidUuid(),
      gym_id: 'global',
      name: cleanName,
      muscle_group: String(draft?.muscle_group || muscleOptions[0] || 'Pecho').trim(),
      equipment_type: String(draft?.equipment_type || equipmentOptions[0] || 'Máquina').trim(),
      aliases: [],
      is_active: true,
    };
    const res = await upsertGymExerciseInCloud(payload);
    if (!res?.ok || !res.exercise) {
      return { ok: false, message: res?.message || 'Error al crear ejercicio global.' };
    }
    onQuickCreatedExercise?.(res.exercise);
    setWaActions((prev) => ({
      ...prev,
      [slotKey]: { type: 'pick', exercise: res.exercise },
    }));
    return { ok: true, exercise: res.exercise };
  };

  const handleSendGift = async (e) => {
    e.preventDefault();
    if (isSending) return;
    setErrorMsg('');

    let giftPayload = {};
    if (kind === 'reward_skin') {
      if (!selectedSkinId) {
        setErrorMsg('Selecciona la skin exclusiva a regalar.');
        return;
      }
      giftPayload = {
        skin_id: selectedSkinId,
        skin_label: selectedSkinMeta?.label || selectedSkinId,
        equip_on_claim: true,
      };
    } else if (kind === 'routine_gift') {
      if (routineSource === 'whatsapp') {
        if (waDays.length === 0) {
          setErrorMsg('Pega una rutina válida de WhatsApp con al menos 1 día y 1 ejercicio.');
          return;
        }
        if (waStats.unresolved > 0) {
          setErrorMsg(
            `Resuelve ${waStats.unresolved} ejercicio(s) sin validar antes de enviar la rutina.`
          );
          return;
        }
        const cleanDays = waDays.slice(0, 7).map((d, idx) => ({
          ...d,
          dayIndex: idx + 1,
          label: d.label || `Día ${idx + 1}`,
          focus: d.focus || d.label || `Día ${idx + 1}`,
          exercises: (d.exercises || []).map((ex) => {
            const realExId = String(ex.exercise_id || ex.id || '').trim();
            return {
              ...ex,
              ...(realExId && !realExId.startsWith('CUSTOM-WA-')
                ? { id: realExId, exercise_id: realExId }
                : {}),
            };
          }),
        }));
        giftPayload = {
          routine_title: resolvedTitle,
          days: cleanDays,
          days_per_week: cleanDays.length,
          goal: normalizeRoutineGoalKey(targetMember?.objetivo || 'general'),
          target_gender: normalizeRoutineTargetGender(targetMember?.gender || 'unisex'),
        };
      } else {
        if (!activeRoutineChoice) {
          setErrorMsg('Selecciona una plantilla o rutina existente.');
          return;
        }
        const rawDays = Array.isArray(activeRoutineChoice.days)
          ? activeRoutineChoice.days
          : Array.isArray(activeRoutineChoice.days_config)
          ? activeRoutineChoice.days_config
          : [];
        if (rawDays.length === 0) {
          setErrorMsg('La rutina elegida no tiene días configurados.');
          return;
        }
        giftPayload = {
          source_routine_id: activeRoutineChoice.id,
          routine_title: resolvedTitle,
          days: rawDays.slice(0, 7),
          days_per_week: rawDays.slice(0, 7).length,
          goal: normalizeRoutineGoalKey(activeRoutineChoice.goal || 'general'),
          target_gender: normalizeRoutineTargetGender(activeRoutineChoice.target_gender || 'unisex'),
        };
      }
    } else {
      if (!String(title || '').trim() && !String(message || '').trim()) {
        setErrorMsg('Escribe un título o mensaje para el anuncio.');
        return;
      }
      giftPayload = {
        badge: 'VIP · Yael',
      };
    }

    setIsSending(true);
    try {
      const res = await sendMemberInboxGiftInCloud({
        gymId: memberGymId,
        memberId,
        kind,
        title: resolvedTitle,
        message:
          String(message || '').trim() ||
          (kind === 'reward_skin'
            ? `Disfruta tu skin exclusiva ${selectedSkinMeta?.label || ''} en /mi-gym.`
            : kind === 'routine_gift'
            ? 'Te armé esta rutina especial para tus objetivos. ¡A darle con todo!'
            : ''),
        payload: giftPayload,
      });
      if (!res?.ok) {
        setErrorMsg(res?.message || 'No se pudo enviar al buzón.');
        return;
      }
      setSentSuccess(true);
      onSent?.(`✓ Regalo "${resolvedTitle}" enviado por Yael al buzón de ${memberName}.`);
    } finally {
      setIsSending(false);
    }
  };

  const blockedByWaValidator =
    kind === 'routine_gift' && routineSource === 'whatsapp' && waStats.unresolved > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
      onClick={() => {
        if (!isSending) onClose?.();
      }}
    >
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSendGift}
        className="w-full max-w-xl rounded-3xl border border-white/[0.12] bg-[#111115] text-white shadow-2xl flex flex-col max-h-[90dvh] overflow-hidden"
      >
        {/* Header fijo */}
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4 shrink-0">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.18em] text-amber-300">
              <Gift className="h-3.5 w-3.5 shrink-0" />
              <span>Enviar regalo · {gymName}</span>
            </div>
            <h3 className="text-sm sm:text-base font-black text-white truncate mt-0.5">
              Para: {memberName}
            </h3>
          </div>
          <button
            type="button"
            disabled={isSending}
            onClick={onClose}
            aria-label="Cerrar modal de regalo"
            className="h-8 w-8 rounded-full border border-white/15 bg-zinc-900 flex items-center justify-center text-zinc-300 cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Cuerpo scrollable */}
        <div className="p-5 overflow-y-auto overscroll-contain space-y-4 flex-1 text-xs">
          {/* Aviso de remitente blindado + WhatsApp rápido */}
          <div className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Lock className="h-4 w-4 text-amber-300 shrink-0" />
              <div className="min-w-0">
                <div className="font-black text-amber-200">
                  Remitente fijado: <span className="text-white">Yael</span>
                </div>
                <div className="text-[10px] text-amber-100/80">
                  Blindado por trigger en base de datos al insertar/actualizar.
                </div>
              </div>
            </div>

            {waUrl && (
              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/15 hover:bg-emerald-500/25 px-3 py-1.5 text-[11px] font-bold text-emerald-200 shrink-0 transition"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                <span>WhatsApp ({memberPhone})</span>
              </a>
            )}
          </div>

          {sentSuccess ? (
            <div className="rounded-2xl border border-emerald-500/40 bg-emerald-950/35 p-4 space-y-3 text-center">
              <div className="text-sm font-black text-emerald-200">
                🎁 Regalo enviado al buzón de {memberName}
              </div>
              <p className="text-xs text-zinc-300">
                Aparecerá automáticamente en su portal `/mi-gym` bajo el remitente oficial{' '}
                <strong className="text-white">Yael</strong>.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {waUrl && (
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-xs font-black text-white transition"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>Avisar por WhatsApp</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setSentSuccess(false);
                    setTitle('');
                    setMessage('');
                    setWaRawText('');
                    setWaActions({});
                  }}
                  className="rounded-xl border border-white/15 bg-zinc-900 px-3.5 py-2 text-xs font-bold text-zinc-200 cursor-pointer"
                >
                  Enviar otro
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Selector de tipo de envío */}
              <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-white/[0.08] bg-zinc-950 p-1">
                {[
                  { id: 'reward_skin', label: 'Skin VIP', icon: Sparkles },
                  { id: 'routine_gift', label: 'Rutina', icon: Dumbbell },
                  { id: 'announcement', label: 'Anuncio', icon: Megaphone },
                ].map((opt) => {
                  const Icon = opt.icon;
                  const active = kind === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setKind(opt.id);
                        setErrorMsg('');
                      }}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 px-2 text-[11px] font-black transition cursor-pointer ${
                        active
                          ? 'bg-[#DC2626] text-white shadow'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>

              {kind === 'reward_skin' && (
                <div className="space-y-2">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    Elige la skin exclusiva a desbloquear
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {availableSkins.map((sk) => {
                      const active = selectedSkinId === sk.id;
                      return (
                        <button
                          key={sk.id}
                          type="button"
                          onClick={() => setSelectedSkinId(sk.id)}
                          className={`rounded-2xl border p-3 text-left flex items-center gap-3 transition cursor-pointer ${
                            active
                              ? sk.borderActiveClass || 'border-amber-400 bg-amber-500/10 text-white'
                              : 'border-white/[0.08] bg-zinc-950 text-zinc-300 hover:border-white/25'
                          }`}
                        >
                          <span
                            className={`h-9 w-9 rounded-xl shrink-0 border border-white/20 ${sk.swatchClass}`}
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-black text-white truncate">
                              {sk.label}
                            </div>
                            <div className="text-[10px] text-zinc-400 truncate">
                              {sk.subtitle}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {kind === 'routine_gift' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-white/[0.08] bg-zinc-950 p-1">
                    <button
                      type="button"
                      onClick={() => setRoutineSource('existing')}
                      className={`rounded-lg py-1.5 text-[11px] font-bold cursor-pointer ${
                        routineSource === 'existing'
                          ? 'bg-white text-zinc-950'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      Rutina existente
                    </button>
                    <button
                      type="button"
                      onClick={() => setRoutineSource('whatsapp')}
                      className={`rounded-lg py-1.5 text-[11px] font-bold cursor-pointer ${
                        routineSource === 'whatsapp'
                          ? 'bg-white text-zinc-950'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      Pegar WhatsApp (Semáforo)
                    </button>
                  </div>

                  {routineSource === 'existing' ? (
                    <div className="space-y-1.5">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                        Plantilla / Rutina de la nube
                      </label>
                      <select
                        value={activeRoutineChoice?.id || ''}
                        onChange={(e) => setSelectedRoutineId(e.target.value)}
                        style={{ colorScheme: 'dark' }}
                        className="w-full rounded-xl border border-white/12 bg-zinc-950 px-3 py-2 text-xs font-semibold text-white"
                      >
                        {assignableRoutines.map((r) => {
                          const daysCount = Array.isArray(r.days)
                            ? r.days.length
                            : Array.isArray(r.days_config)
                            ? r.days_config.length
                            : 0;
                          return (
                            <option key={r.id} value={r.id}>
                              {r.is_general ? '[Plantilla]' : `[${r.member_name || 'Socio'}]`}{' '}
                              {r.title || 'Rutina'} ({daysCount}d)
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <textarea
                        rows={6}
                        value={waRawText}
                        onChange={(e) => {
                          setWaRawText(e.target.value);
                          setWaActions({});
                        }}
                        placeholder={'Pega la rutina de WhatsApp:\nDía 1: Pecho y Tríceps\nPress banca con barra 4x10...'}
                        className="w-full rounded-2xl border border-white/12 bg-zinc-950 p-3 font-mono text-xs text-white placeholder:text-zinc-600"
                      />
                      {waDays.length > 0 && (
                        <SuperAdminWaPreview
                          days={waDays}
                          stats={waStats}
                          catalog={exercisesCatalog}
                          muscleOptions={muscleOptions}
                          equipmentOptions={equipmentOptions}
                          maxHeightClass="max-h-56"
                          onPickExercise={(slotKey, exercise) =>
                            setWaActions((prev) => ({
                              ...prev,
                              [slotKey]: { type: 'pick', exercise },
                            }))
                          }
                          onConvertToNote={(slotKey, noteText) =>
                            setWaActions((prev) => ({
                              ...prev,
                              [slotKey]: { type: 'note', noteText },
                            }))
                          }
                          onDiscardLine={(slotKey) =>
                            setWaActions((prev) => ({
                              ...prev,
                              [slotKey]: { type: 'discard' },
                            }))
                          }
                          onQuickCreateExercise={handleQuickCreateCatalogExercise}
                        />
                      )}
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                  Título en buzón (opcional)
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={resolvedTitle}
                  className="w-full rounded-xl border border-white/12 bg-zinc-950 px-3 py-2 text-xs text-white placeholder:text-zinc-500"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                  Mensaje personalizado de Yael
                </label>
                <textarea
                  rows={2}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Ej. Por tu constancia este mes te desbloqueamos este premio exclusivo."
                  className="w-full rounded-xl border border-white/12 bg-zinc-950 px-3 py-2 text-xs text-white placeholder:text-zinc-500"
                />
              </div>

              {errorMsg && (
                <div className="rounded-xl border border-red-500/40 bg-red-950/50 px-3 py-2 text-xs font-semibold text-red-200">
                  {errorMsg}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer fijo */}
        <div className="border-t border-white/[0.08] bg-[#0E0E12]/95 px-5 py-3.5 pb-[max(0.9rem,env(safe-area-inset-bottom))] flex justify-end gap-2 shrink-0">
          <button
            type="button"
            disabled={isSending}
            onClick={onClose}
            className="rounded-xl border border-white/10 bg-zinc-900 px-4 py-2 text-xs font-bold text-zinc-300 cursor-pointer"
          >
            {sentSuccess ? 'Cerrar' : 'Cancelar'}
          </button>
          {!sentSuccess && (
            <button
              type="submit"
              disabled={isSending || blockedByWaValidator}
              className="rounded-xl bg-[#DC2626] hover:bg-red-700 disabled:bg-zinc-800 disabled:text-zinc-400 disabled:cursor-not-allowed px-4 py-2 text-xs font-black text-white cursor-pointer"
            >
              {isSending
                ? 'Enviando...'
                : blockedByWaValidator
                ? `Resuelve ${waStats.unresolved} ejercicio(s) sin validar`
                : 'Enviar como Yael'}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

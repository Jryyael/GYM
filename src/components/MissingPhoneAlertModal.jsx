import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, MessageSquare, Phone, ShieldCheck, X } from 'lucide-react';
import { normalizePhone } from '../utils/storage';

function playAttentionChime() {
  try {
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [660, 880].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.08, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.2);
    });
    setTimeout(() => {
      ctx.close?.().catch?.(() => {});
    }, 600);
  } catch {
    // Audio playback optional; visual modal remains active
  }
}

export default function MissingPhoneAlertModal({
  member,
  isSaving = false,
  onSavePhone,
  onClose,
}) {
  const [phoneInput, setPhoneInput] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const inputRef = useRef(null);

  useEffect(() => {
    setPhoneInput('');
    setErrorMsg('');
    playAttentionChime();
    const timer = setTimeout(() => {
      inputRef.current?.focus();
    }, 40);
    return () => clearTimeout(timer);
  }, [member?.id]);

  if (!member) return null;

  const digitsOnly = String(phoneInput || '').replace(/\D/g, '').slice(-10);
  const memberKey = member.claveSocio || member.id;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (digitsOnly.length < 10) {
      setErrorMsg('Escribe los 10 dígitos del número de WhatsApp del socio.');
      inputRef.current?.focus();
      return;
    }
    const cleanPhone = normalizePhone(digitsOnly);
    setErrorMsg('');
    const res = await onSavePhone?.({
      member,
      phone: cleanPhone,
      pin: '1234',
    });
    if (res?.ok === false) {
      setErrorMsg(res.message || 'No se pudo guardar el WhatsApp.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="missing-phone-alert-title"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-neutral-950/75 backdrop-blur-xs p-4"
    >
      <div className="w-full max-w-md rounded-2xl border-2 border-amber-400 bg-white shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        <div className="flex items-start justify-between gap-3 bg-amber-500 px-5 py-4 text-neutral-950">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-neutral-950/15 flex items-center justify-center shrink-0">
              <AlertTriangle className="h-5 w-5 text-neutral-950" />
            </div>
            <div>
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-neutral-900">
                Asistencia registrada · Acción recomendada
              </div>
              <h2
                id="missing-phone-alert-title"
                className="text-base font-extrabold leading-tight"
              >
                ⚠️ Socio sin número de WhatsApp registrado
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar alerta de teléfono"
            className="rounded-lg bg-neutral-950/10 p-1.5 text-neutral-950 hover:bg-neutral-950/20 cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3.5 space-y-1">
            <div className="text-xs font-semibold text-neutral-500">Socio en recepción</div>
            <div className="text-lg font-extrabold text-neutral-950 leading-snug">
              {member.nombre || member.name || 'Socio'}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-600 pt-0.5">
              <span className="rounded-md bg-neutral-900 px-2 py-0.5 font-mono font-bold text-white">
                Clave: {memberKey}
              </span>
              {member.tarifaHabitual && (
                <span className="rounded-md border border-neutral-300 bg-white px-2 py-0.5 font-semibold text-neutral-800">
                  {member.tarifaHabitual}
                </span>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="checkin-missing-phone-input"
              className="flex items-center justify-between text-xs font-bold text-neutral-800"
            >
              <span className="inline-flex items-center gap-1.5">
                <MessageSquare className="h-3.5 w-3.5 text-emerald-600" />
                Número de WhatsApp (10 dígitos)
              </span>
              <span
                className={`font-mono ${
                  digitsOnly.length === 10 ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {digitsOnly.length}/10 dígitos
              </span>
            </label>
            <div className="relative">
              <Phone className="h-4 w-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="checkin-missing-phone-input"
                ref={inputRef}
                type="tel"
                inputMode="numeric"
                autoFocus
                maxLength={16}
                value={phoneInput}
                onChange={(e) => {
                  const cleaned = e.target.value.replace(/[^\d\s+-]/g, '');
                  setPhoneInput(cleaned);
                  if (errorMsg) setErrorMsg('');
                }}
                placeholder="Ej. 9711160394"
                className="w-full rounded-xl border-2 border-neutral-300 bg-white pl-10 pr-4 py-3 font-mono text-base font-bold text-neutral-950 placeholder-neutral-400 focus:border-neutral-950 focus:outline-none"
              />
            </div>
            <p className="text-[11px] text-neutral-500 flex items-center gap-1">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
              Se activará de inmediato su acceso a <span className="font-mono font-semibold">/mi-gym</span> con PIN <strong>1234</strong>.
            </p>
            {errorMsg && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                {errorMsg}
              </div>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            <button
              type="submit"
              disabled={isSaving || digitsOnly.length < 10}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-neutral-950 px-4 py-3 text-sm font-extrabold text-white hover:bg-neutral-800 disabled:opacity-50 cursor-pointer"
            >
              <Check className="h-4 w-4 shrink-0" />
              {isSaving ? 'Guardando...' : 'Guardar WhatsApp y asignar PIN (1234)'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-neutral-300 bg-white px-4 py-3 text-xs font-bold text-neutral-700 hover:border-neutral-950 cursor-pointer"
            >
              Omitir
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

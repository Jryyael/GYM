import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Check, Fingerprint, Search, UserCheck, UserPlus, X } from 'lucide-react';
import { normalizeText } from '../utils/memberEnrich';
import { captureBridgeFingerprint } from '../services/hardwareBridge';
import fingerprintService from '../services/fingerprintService';
import SafeImage from './SafeImage';

function isValidEnrolledTemplate(tpl) {
  const clean = String(tpl || '').trim();
  // FeatureSet de 1 lectura mide ~424 chars; un DPFP.Template real (4 toques) supera 800 chars.
  return clean.length >= 800 && !clean.startsWith('FP-');
}

function dispatchEnrollmentPause(active) {
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('jso:enrollment-active', { detail: { active } }));
    }
  } catch {
    // ignore
  }
}

export default function UnknownFingerprintEnrollModal({
  isOpen,
  pendingScan,
  members = [],
  onLinkFingerprint,
  onRegisterNewMember,
  onClose,
}) {
  const [search, setSearch] = useState('');
  const [selectedMemberId, setSelectedMemberId] = useState('');
  const [capturedTemplate, setCapturedTemplate] = useState(() =>
    isValidEnrolledTemplate(pendingScan?.template) ? pendingScan.template : ''
  );
  const [capturedId, setCapturedId] = useState(
    () => pendingScan?.huellaId || `FP-${Date.now().toString().slice(-6)}`
  );
  const [enrollStep, setEnrollStep] = useState(0);
  const [enrollPrompt, setEnrollPrompt] = useState('');
  const [isCapturingReader, setIsCapturingReader] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const captureAbortRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      const validInit = isValidEnrolledTemplate(pendingScan?.template)
        ? pendingScan.template
        : '';
      setCapturedTemplate(validInit);
      setCapturedId(pendingScan?.huellaId || `FP-${Date.now().toString().slice(-6)}`);
      setEnrollStep(validInit ? 4 : 0);
      setEnrollPrompt(
        validInit
          ? 'Plantilla DPFP válida (4/4 toques) lista para vincular.'
          : 'Presiona "Capturar Huella (4 toques)" y coloca el dedo 4 veces en el lector U.are.U 4500.'
      );
      setSelectedMemberId('');
      setSearch('');
      setErrorMsg('');
    } else if (captureAbortRef.current) {
      captureAbortRef.current.abort();
      captureAbortRef.current = null;
    }
  }, [isOpen, pendingScan]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const unsub = fingerprintService.subscribeEvents({
      onScan: (evt) => {
        if (!evt || evt.mode !== 'enroll') return;
        const hasFn = evt.featuresNeeded !== undefined && evt.featuresNeeded !== null;
        const rawNeeded = hasFn ? Math.max(0, Math.min(4, Number(evt.featuresNeeded))) : null;
        const resolvedStep =
          rawNeeded !== null
            ? 4 - rawNeeded
            : Math.min(4, Math.max(0, Number(evt.step ?? evt.progress) || 0));

        if (evt.type === 'retry') {
          setEnrollStep(resolvedStep);
          setEnrollPrompt(
            evt.message || 'Toma movida, vuelve a apoyar el mismo dedo sin deslizarlo'
          );
          return;
        }
        setEnrollStep(resolvedStep);
        if (evt.message) {
          setEnrollPrompt(evt.message);
        } else if (resolvedStep > 0) {
          setEnrollPrompt(
            resolvedStep >= 4
              ? 'Plantilla DPFP de 4 toques generada correctamente ✓'
              : `Lectura ${resolvedStep} de 4 capturada ✓ Coloca el dedo nuevamente...`
          );
        }
      },
    });
    return () => unsub();
  }, [isOpen]);

  const filteredMembers = useMemo(() => {
    const q = normalizeText(search);
    const list = Array.isArray(members) ? members : [];
    if (!q) return list.slice(0, 12);
    const tokens = q.split(/\s+/).filter(Boolean);
    return list
      .filter((m) => {
        const hay = normalizeText(
          `${m.nombre || m.name || ''} ${m.telefono || m.phone || ''} ${m.id || ''}`
        );
        return tokens.every((t) => hay.includes(t));
      })
      .slice(0, 12);
  }, [members, search]);

  const selectedMember = useMemo(
    () => (members || []).find((m) => m.id === selectedMemberId) || null,
    [members, selectedMemberId]
  );

  const selectedHasPrimaryFp = Boolean(
    selectedMember &&
      String(selectedMember.huellaTemplate || selectedMember.fingerprint_template || '').trim()
  );

  if (!isOpen) return null;

  const runFourTouchCapture = async () => {
    if (isCapturingReader) return { ok: false, error: 'Captura en progreso.' };
    if (captureAbortRef.current) captureAbortRef.current.abort();
    const controller = new AbortController();
    captureAbortRef.current = controller;

    setIsCapturingReader(true);
    setErrorMsg('');
    setEnrollStep(0);
    setEnrollPrompt('Coloca el dedo en el lector U.are.U 4500 (1 de 4)...');
    dispatchEnrollmentPause(true);

    try {
      const targetCaptureMemberId = selectedMemberId
        ? selectedHasPrimaryFp
          ? `${selectedMemberId}__alt`
          : selectedMemberId
        : '';
      const cap = await captureBridgeFingerprint({
        memberId: targetCaptureMemberId,
        signal: controller.signal,
      });
      if (cap?.aborted) {
        return { ok: false, aborted: true };
      }
      const nextTpl = String(cap?.templateBase64 || cap?.template || '').trim();
      if (cap?.ok && isValidEnrolledTemplate(nextTpl)) {
        const nextId = cap.huellaId || `FP-${Date.now().toString().slice(-6)}`;
        setCapturedTemplate(nextTpl);
        setCapturedId(nextId);
        setEnrollStep(4);
        setEnrollPrompt('Plantilla DPFP de 4 toques generada correctamente ✓');
        return { ok: true, template: nextTpl, huellaId: nextId };
      }
      const msg =
        cap?.error ||
        cap?.message ||
        'No se completaron los 4 toques en el lector U.are.U 4500.';
      setErrorMsg(msg);
      return { ok: false, error: msg };
    } finally {
      captureAbortRef.current = null;
      dispatchEnrollmentPause(false);
      setIsCapturingReader(false);
    }
  };

  const handleConfirmLink = async () => {
    if (!selectedMember) {
      setErrorMsg('Selecciona un socio de la lista para vincular esta huella.');
      return;
    }

    let finalTemplate = String(capturedTemplate || '').trim();
    let finalHuellaId = selectedMember.id;

    if (!isValidEnrolledTemplate(finalTemplate)) {
      const capRes = await runFourTouchCapture();
      if (!capRes?.ok || !capRes.template) {
        if (!capRes?.aborted) {
          setErrorMsg(
            capRes?.error ||
              'Captura los 4 toques del dedo en U.are.U 4500 para generar un DPFP.Template válido.'
          );
        }
        return;
      }
      finalTemplate = capRes.template;
      finalHuellaId = selectedMember.id;
    }

    setIsSaving(true);
    setErrorMsg('');
    try {
      const targetSlot = selectedHasPrimaryFp ? 'alt' : 'primary';
      const targetLabel = selectedHasPrimaryFp ? 'Alternativa' : 'Principal';
      const res = await onLinkFingerprint?.({
        member: selectedMember,
        fingerprintTemplate: finalTemplate,
        fingerprintId: finalHuellaId,
        slot: targetSlot,
        fingerLabel: targetLabel,
      });
      if (res && res.ok === false) {
        setErrorMsg(res.message || 'No se pudo guardar la huella en Supabase.');
        return;
      }
      onClose?.();
    } catch (err) {
      setErrorMsg(err?.message || 'Error al vincular huella.');
    } finally {
      setIsSaving(false);
    }
  };

  const hasValidTemplate = isValidEnrolledTemplate(capturedTemplate);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-neutral-950/80 backdrop-blur-sm p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Huella nueva detectada · Vincular a socio"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl border border-neutral-200 bg-white text-neutral-950 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="flex items-center justify-between gap-3 bg-[#09090B] px-5 py-4 text-white border-b border-zinc-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-[#E10600]/20 border border-[#E10600]/50 flex items-center justify-center shrink-0">
              <Fingerprint className="h-5 w-5 text-[#E10600]" />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-black uppercase tracking-wider text-amber-300">
                Huella no registrada · Sin coincidencia en el padrón
              </div>
              <h3 className="text-sm sm:text-base font-black text-white truncate">
                ¿A quién quieres asociar esta huella?
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar vinculación de huella"
            className="rounded-lg bg-zinc-800 p-1.5 text-neutral-200 hover:bg-zinc-700 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto text-xs">
          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-red-300 bg-red-50 px-3 py-2 font-semibold text-red-800 flex items-center gap-2"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div
            className={`rounded-xl border p-3.5 space-y-2.5 ${
              hasValidTemplate
                ? 'border-emerald-300 bg-emerald-50/70'
                : 'border-amber-300 bg-amber-50/70'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-bold text-neutral-950">
                  {hasValidTemplate
                    ? `Plantilla DPFP lista ✓ (${capturedTemplate.length} chars Base64)`
                    : 'Requiere enrolamiento de 4 toques (DPFP.Template)'}
                </div>
                <div className="text-[11px] text-neutral-700 mt-0.5">{enrollPrompt}</div>
              </div>
              <button
                type="button"
                disabled={isCapturingReader}
                onClick={runFourTouchCapture}
                className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-950 bg-white px-3 py-1.5 text-[11px] font-extrabold text-neutral-950 hover:bg-neutral-950 hover:text-white disabled:opacity-50 transition cursor-pointer"
              >
                <Fingerprint className={`h-3.5 w-3.5 ${isCapturingReader ? 'animate-pulse' : ''}`} />
                {isCapturingReader
                  ? `Leyendo (${enrollStep}/4)...`
                  : hasValidTemplate
                  ? 'Re-capturar 4 toques'
                  : 'Capturar Huella (4 toques)'}
              </button>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className={`h-2 rounded-full transition-colors ${
                    enrollStep >= n
                      ? 'bg-emerald-600'
                      : isCapturingReader && enrollStep + 1 === n
                      ? 'bg-amber-500 animate-pulse'
                      : 'bg-neutral-300'
                  }`}
                />
              ))}
            </div>
          </div>

          <div className="relative">
            <Search className="h-4 w-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar socio por nombre, WhatsApp o clave..."
              className="w-full rounded-xl border border-neutral-300 pl-9 pr-3 py-2.5 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none"
            />
          </div>

          <div className="max-h-60 overflow-y-auto divide-y divide-neutral-200 rounded-xl border border-neutral-200">
            {filteredMembers.length === 0 ? (
              <div className="p-5 text-center text-neutral-500">
                No se encontraron socios con «{search}».
              </div>
            ) : (
              filteredMembers.map((m) => {
                const isSelected = selectedMemberId === m.id;
                const hasExistingFp = Boolean(
                  m.huellaTemplate ||
                    m.fingerprint_template ||
                    m.huellaTemplateAlt ||
                    m.fingerprint_template_alt ||
                    (Array.isArray(m.memberFingerprints) && m.memberFingerprints.length > 0) ||
                    m.huellaId ||
                    m.fingerprint_id
                );
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedMemberId(m.id)}
                    className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-3 transition cursor-pointer ${
                      isSelected
                        ? 'bg-neutral-950 text-white'
                        : 'bg-white hover:bg-neutral-50 text-neutral-950'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <SafeImage
                        src={m.fotoUrl}
                        fallbackLabel={m.nombre || m.name}
                        className="h-9 w-9 rounded-lg shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-bold truncate">{m.nombre || m.name}</div>
                        <div
                          className={`text-[11px] font-mono ${
                            isSelected ? 'text-neutral-300' : 'text-neutral-500'
                          }`}
                        >
                          {m.id} · Tel: {m.telefono || m.phone || 'Sin WhatsApp'}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold border ${
                          isSelected
                            ? 'border-white/30 bg-white/10 text-white'
                            : hasExistingFp
                            ? 'border-amber-200 bg-amber-50 text-amber-800'
                            : 'border-neutral-200 bg-neutral-100 text-neutral-700'
                        }`}
                      >
                        {hasExistingFp ? 'Ya tiene huella' : 'Sin huella'}
                      </span>
                      {isSelected && <Check className="h-4 w-4 text-emerald-400" />}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {selectedMember && selectedHasPrimaryFp && (
            <div className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-[11px] font-semibold text-sky-900">
              {selectedMember.nombre || selectedMember.name} ya tiene una huella principal. Esta nueva huella se guardará como{' '}
              <span className="font-mono font-bold">fingerprint_template_alt</span> y en{' '}
              <span className="font-mono font-bold">member_fingerprints</span> sin borrar su dedo actual.
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-neutral-200">
            {onRegisterNewMember ? (
              <button
                type="button"
                disabled={isSaving || isCapturingReader}
                onClick={() =>
                  onRegisterNewMember({
                    huellaTemplate: hasValidTemplate ? capturedTemplate : '',
                    huellaId: capturedId,
                    sample: pendingScan?.sample || '',
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#09090B] px-3.5 py-2 text-xs font-extrabold text-white hover:bg-zinc-800 disabled:opacity-45 cursor-pointer"
              >
                <UserPlus className="h-4 w-4 text-[#E10600]" />
                Registrar socio nuevo
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-neutral-300 bg-white px-4 py-2 text-xs font-bold text-neutral-800 hover:bg-neutral-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={!selectedMember || isSaving || isCapturingReader}
                onClick={handleConfirmLink}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-45 cursor-pointer"
              >
                <UserCheck className="h-4 w-4" />
                {isSaving
                  ? 'Guardando en Supabase...'
                  : isCapturingReader
                  ? `Enrolando (${enrollStep}/4)...`
                  : selectedMember
                  ? hasValidTemplate
                    ? `Asociar a ${selectedMember.nombre || selectedMember.name}`
                    : `Capturar (4 toques) y Vincular a ${selectedMember.nombre || selectedMember.name}`
                  : 'Selecciona un socio'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

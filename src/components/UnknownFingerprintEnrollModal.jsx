import React, { useMemo, useState } from 'react';
import { AlertCircle, Check, Fingerprint, Search, UserCheck, X } from 'lucide-react';
import { normalizeText } from '../utils/memberEnrich';
import { captureBridgeFingerprint } from '../services/hardwareBridge';
import SafeImage from './SafeImage';

export default function UnknownFingerprintEnrollModal({
  isOpen,
  pendingScan,
  members = [],
  onLinkFingerprint,
  onClose,
}) {
  const [search, setSearch] = useState('');
  const [selectedMemberId, setSelectedMemberId] = useState('');
  const [capturedTemplate, setCapturedTemplate] = useState(
    () => pendingScan?.template || pendingScan?.sample || ''
  );
  const [capturedId, setCapturedId] = useState(
    () => pendingScan?.huellaId || `FP-${Date.now().toString().slice(-6)}`
  );
  const [isCapturingReader, setIsCapturingReader] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  React.useEffect(() => {
    if (isOpen) {
      setCapturedTemplate(pendingScan?.template || pendingScan?.sample || '');
      setCapturedId(pendingScan?.huellaId || `FP-${Date.now().toString().slice(-6)}`);
      setSelectedMemberId('');
      setSearch('');
      setErrorMsg('');
    }
  }, [isOpen, pendingScan]);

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

  if (!isOpen) return null;

  const handleCaptureFromReader = async () => {
    if (isCapturingReader) return;
    setIsCapturingReader(true);
    setErrorMsg('');
    try {
      const cap = await captureBridgeFingerprint({ memberId: selectedMemberId || '' });
      if (cap?.ok && cap.template) {
        setCapturedTemplate(cap.template);
        setCapturedId(cap.huellaId || `FP-${Date.now().toString().slice(-6)}`);
      } else {
        setErrorMsg(
          cap?.error || cap?.message || 'Coloca el dedo 4 veces en el lector U.are.U 4500 e intenta nuevamente.'
        );
      }
    } finally {
      setIsCapturingReader(false);
    }
  };

  const handleConfirmLink = async () => {
    if (!selectedMember) {
      setErrorMsg('Selecciona un socio de la lista para vincular esta huella.');
      return;
    }
    const finalTemplate = String(
      capturedTemplate || `FP-BOUND-${selectedMember.id}-${Date.now().toString(36)}`
    ).trim();
    const finalHuellaId = String(capturedId || `FP-${selectedMember.id}`).trim();

    setIsSaving(true);
    setErrorMsg('');
    try {
      const res = await onLinkFingerprint?.({
        member: selectedMember,
        fingerprintTemplate: finalTemplate,
        fingerprintId: finalHuellaId,
      });
      if (res && res.ok === false) {
        setErrorMsg(res.message || 'No se pudo guardar la huella en la nube.');
        return;
      }
      onClose?.();
    } catch (err) {
      setErrorMsg(err?.message || 'Error al vincular huella.');
    } finally {
      setIsSaving(false);
    }
  };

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
        <div className="flex items-center justify-between gap-3 bg-neutral-950 px-5 py-4 text-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center shrink-0">
              <Fingerprint className="h-5 w-5 text-amber-300" />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                Torniquete bloqueado · Sin coincidencia previa
              </div>
              <h3 className="text-sm sm:text-base font-extrabold truncate">
                Huella nueva detectada · ¿A qué socio deseas vincularla?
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

          <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-bold text-neutral-900">
                ID Biométrico capturado: <span className="font-mono">{capturedId}</span>
              </div>
              <div className="text-[11px] text-neutral-600">
                {capturedTemplate
                  ? `Plantilla lista (${capturedTemplate.length} caracteres Base64)`
                  : 'Captura directa o vinculación inmediata al seleccionar socio.'}
              </div>
            </div>
            <button
              type="button"
              disabled={isCapturingReader}
              onClick={handleCaptureFromReader}
              className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3 py-1.5 text-[11px] font-bold text-neutral-900 hover:border-neutral-950 disabled:opacity-50 cursor-pointer"
            >
              <Fingerprint className={`h-3.5 w-3.5 ${isCapturingReader ? 'animate-pulse' : ''}`} />
              {isCapturingReader ? 'Leyendo 4 toques...' : 'Re-capturar en Lector'}
            </button>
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
                const hasExistingFp = Boolean(m.huellaTemplate || m.fingerprint_template || m.huellaId || m.fingerprint_id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedMemberId(m.id)}
                    className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-3 transition cursor-pointer ${
                      isSelected ? 'bg-neutral-950 text-white' : 'bg-white hover:bg-neutral-50 text-neutral-950'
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
                        <div className={`text-[11px] font-mono ${isSelected ? 'text-neutral-300' : 'text-neutral-500'}`}>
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

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-neutral-300 px-4 py-2 text-xs font-bold text-neutral-700 hover:bg-neutral-50 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={!selectedMember || isSaving}
              onClick={handleConfirmLink}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-45 cursor-pointer"
            >
              <UserCheck className="h-4 w-4" />
              {isSaving
                ? 'Guardando en Supabase...'
                : selectedMember
                ? `Vincular a ${selectedMember.nombre || selectedMember.name}`
                : 'Selecciona un socio'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  Camera,
  CheckCircle2,
  CreditCard,
  Image as ImageIcon,
  Loader2,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import BlackHorseLogo from './BlackHorseLogo';
import {
  fetchGymBrandingFromCloud,
  fetchMembershipPlansFromCloud,
  resolveCanonicalGymId,
  submitMemberPreregistrationToCloud,
} from '../services/syncEngine';
import { normalizeMembershipPlans } from '../utils/memberEnrich';
import { resolveTenantBrandName } from '../utils/brandUtils';
import { formatMXN, normalizarTelefono } from '../utils/storage';

const filterPublicPlans = (list = []) =>
  (Array.isArray(list) ? list : []).filter(
    (p) => p && p.id !== 'acceso_socios' && Number(p.price) > 1
  );

const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

function compressMobilePhotoFile(file, maxDim = 320, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer la imagen seleccionada.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('El archivo no es una imagen válida.'));
      img.onload = () => {
        const w = img.width || maxDim;
        const h = img.height || maxDim;
        const scale = Math.min(1, maxDim / Math.max(w, h));
        const targetW = Math.max(1, Math.round(w * scale));
        const targetH = Math.max(1, Math.round(h * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('No se pudo procesar la imagen.'));
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export default function MemberPreregistrationPage({ gymState, tenantSlug = '', theme }) {
  const effectiveGymId = useMemo(() => {
    const raw =
      gymState?.gymConfig?.gym_id ||
      (tenantSlug && tenantSlug !== 'default' ? tenantSlug : 'default');
    return resolveCanonicalGymId(raw);
  }, [gymState?.gymConfig?.gym_id, tenantSlug]);

  const [cloudBranding, setCloudBranding] = useState(null);

  const effectiveGymName = useMemo(
    () =>
      resolveTenantBrandName(
        cloudBranding?.gym_name,
        gymState?.gymConfig?.nombreGym,
        'BLACK HORSE'
      ),
    [cloudBranding?.gym_name, gymState?.gymConfig?.nombreGym]
  );
  const effectiveGymSlogan =
    cloudBranding?.tagline || gymState?.gymConfig?.eslogan || 'WE MAKE PRO ATHLETES';
  const effectiveLogoUrl =
    cloudBranding?.logo_mobile_url ||
    gymState?.gymConfig?.logoMobileUrl ||
    cloudBranding?.logo_url ||
    gymState?.gymConfig?.logoUrl ||
    '';

  const [plans, setPlans] = useState(() => {
    const initial = filterPublicPlans(
      normalizeMembershipPlans(
        gymState?.gymConfig?.membershipPlans,
        gymState?.gymConfig?.preciosPlanes
      )
    );
    return initial.length > 0
      ? initial
      : filterPublicPlans(normalizeMembershipPlans());
  });
  const [nombre, setNombre] = useState('');
  const [telefono, setTelefono] = useState('');
  const [sexo, setSexo] = useState('hombre');
  const [birthDate, setBirthDate] = useState('');
  const [fotoUrl, setFotoUrl] = useState('');
  const [photoError, setPhotoError] = useState('');
  const [isCompressingPhoto, setIsCompressingPhoto] = useState(false);
  const cameraInputRef = useRef(null);
  const galleryInputRef = useRef(null);
  const [selectedPlanName, setSelectedPlanName] = useState(() => plans[0]?.name || 'Mensualidad');
  const [registrationType, setRegistrationType] = useState('new'); // 'new' | 'migrated'
  const [claimedExpiryDate, setClaimedExpiryDate] = useState('');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submittedRecord, setSubmittedRecord] = useState(null);

  useEffect(() => {
    let active = true;

    const loadBranding = async () => {
      try {
        let bRes = await fetchGymBrandingFromCloud(effectiveGymId);
        if ((!bRes?.ok || bRes?.fromCache) && effectiveGymId !== 'default') {
          const fallbackBrand = await fetchGymBrandingFromCloud('default');
          if (fallbackBrand?.ok && fallbackBrand?.branding) {
            bRes = fallbackBrand;
          }
        }
        if (active && bRes?.branding) {
          setCloudBranding(bRes.branding);
        }
      } catch {
        // mantener fallback seguro
      }
    };

    const loadPlans = async () => {
      try {
        const res = await fetchMembershipPlansFromCloud(effectiveGymId);
        let publicPlans =
          res?.ok && Array.isArray(res.plans) ? filterPublicPlans(res.plans) : [];
        if ((!res?.ok || publicPlans.length === 0) && effectiveGymId !== 'default') {
          const fallbackRes = await fetchMembershipPlansFromCloud('default');
          if (fallbackRes?.ok && Array.isArray(fallbackRes.plans)) {
            publicPlans = filterPublicPlans(fallbackRes.plans);
          }
        }
        if (!active || publicPlans.length === 0) return;
        setPlans(publicPlans);
        setSelectedPlanName((prev) =>
          publicPlans.some((p) => p.name === prev) ? prev : publicPlans[0]?.name || 'Mensualidad'
        );
      } catch {
        // mantener fallback seguro
      }
    };

    loadBranding();
    loadPlans();

    return () => {
      active = false;
    };
  }, [effectiveGymId]);

  const handlePhotoFileSelected = async (evt) => {
    const file = evt?.target?.files?.[0];
    if (evt?.target) evt.target.value = '';
    if (!file) return;
    setPhotoError('');
    if (file.size > MAX_PHOTO_BYTES) {
      setPhotoError('La foto supera 10 MB. Elige una imagen más ligera.');
      return;
    }
    setIsCompressingPhoto(true);
    try {
      const dataUrl = await compressMobilePhotoFile(file, 320, 0.82);
      setFotoUrl(dataUrl);
    } catch (err) {
      setPhotoError(err?.message || 'No se pudo procesar la foto.');
    } finally {
      setIsCompressingPhoto(false);
    }
  };

  const nameInitials = useMemo(() => {
    const parts = String(nombre || '')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (parts.length === 0) return 'SO';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
  }, [nombre]);

  const selectedPlanObj = useMemo(
    () => plans.find((p) => p.name === selectedPlanName) || plans[0] || null,
    [plans, selectedPlanName]
  );

  const portalHref =
    tenantSlug && tenantSlug !== 'default' ? `/gym/${tenantSlug}/mi-gym` : '/mi-gym';

  const navigateToPortal = (e) => {
    e.preventDefault();
    if (typeof window !== 'undefined' && window.history?.pushState) {
      window.history.pushState({}, '', portalHref);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorMsg('');

    const cleanName = nombre.replace(/\s+/g, ' ').trim();
    const cleanPhone = normalizarTelefono(telefono);
    if (cleanName.length < 2) {
      setErrorMsg('Escribe tu nombre completo.');
      return;
    }
    if (cleanPhone.length < 10) {
      setErrorMsg('Ingresa un número de WhatsApp válido de 10 dígitos.');
      return;
    }
    if (
      registrationType === 'migrated' &&
      claimedExpiryDate &&
      !/^\d{4}-\d{2}-\d{2}$/.test(claimedExpiryDate.trim())
    ) {
      setErrorMsg('Selecciona una fecha válida de vencimiento aproximado.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await submitMemberPreregistrationToCloud({
        gym_id: effectiveGymId,
        name: cleanName,
        phone: cleanPhone,
        gender: sexo,
        birth_date: birthDate || null,
        photo_url: fotoUrl || '',
        plan_id: selectedPlanObj?.id || null,
        plan_name: selectedPlanObj?.name || selectedPlanName || 'Mensualidad',
        registration_type: registrationType,
        claimed_expiry_date: registrationType === 'migrated' ? claimedExpiryDate || null : null,
        notes: notes.trim(),
      });
      if (!res?.ok) {
        setErrorMsg(res?.message || 'No se pudo enviar tu pre-registro. Intenta nuevamente.');
        return;
      }
      setSubmittedRecord(res.preregistration || { nombre: cleanName, modalidad: selectedPlanName });
    } catch (err) {
      setErrorMsg(err?.message || 'Ocurrió un error al enviar tu pre-registro.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetForm = () => {
    setSubmittedRecord(null);
    setNombre('');
    setTelefono('');
    setBirthDate('');
    setFotoUrl('');
    setClaimedExpiryDate('');
    setNotes('');
    setErrorMsg('');
  };

  if (submittedRecord) {
    return (
      <div
        style={theme?.cssVars}
        className="min-h-screen bg-[#0A0A0B] text-zinc-100 flex flex-col justify-between p-4 sm:p-6 pt-[max(env(safe-area-inset-top),1.25rem)]"
      >
        <div className="w-full max-w-md mx-auto my-auto space-y-5">
          <div className="rounded-3xl border border-emerald-500/40 bg-[#141417] p-6 sm:p-7 text-center space-y-4 shadow-2xl">
            <div className="mx-auto h-14 w-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center">
              <CheckCircle2 className="h-8 w-8 text-emerald-400" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-2xl font-black text-white">¡Pre-registro recibido!</h1>
              <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                Gracias <strong className="text-white">{submittedRecord.nombre}</strong>. Pasa a{' '}
                <strong className="text-white">recepción</strong> en {effectiveGymName} para
                confirmar tu modalidad ({submittedRecord.modalidad || selectedPlanName}), activar tu
                acceso y registrar tu huella digital.
              </p>
            </div>
            <div className="flex flex-col gap-2 pt-2">
              <a
                href={portalHref}
                onClick={navigateToPortal}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#DC2626] text-white py-3 text-sm font-black hover:bg-red-700 transition"
              >
                <span>Ir a mi portal (/mi-gym)</span>
                <ArrowRight className="h-4 w-4" />
              </a>
              <button
                type="button"
                onClick={resetForm}
                className="w-full rounded-xl border border-zinc-700 bg-zinc-900 py-2.5 text-xs font-bold text-zinc-300 hover:text-white cursor-pointer"
              >
                Registrar a otra persona
              </button>
            </div>
          </div>
        </div>
        <footer className="text-center text-xs font-mono text-zinc-500 pt-4">
          {effectiveGymName} · {effectiveGymSlogan}
        </footer>
      </div>
    );
  }

  return (
    <div
      style={theme?.cssVars}
      className="min-h-screen bg-[#0A0A0B] text-zinc-100 flex flex-col justify-between p-4 sm:p-6 pt-[max(env(safe-area-inset-top),1.25rem)]"
    >
      <div className="w-full max-w-lg mx-auto my-auto space-y-5 py-2">
        <div className="flex items-center justify-between gap-2">
          <BlackHorseLogo
            variant="horizontal"
            brandName={effectiveGymName}
            slogan={effectiveGymSlogan}
            logoUrl={effectiveLogoUrl}
            primaryColor={theme?.brandPrimary || '#DC2626'}
            accentColor={theme?.brandAccent || '#FFFFFF'}
            lightText
            size="md"
          />
          <a
            href={portalHref}
            onClick={navigateToPortal}
            className="whitespace-nowrap rounded-full border border-zinc-700 bg-zinc-900 px-3 py-1 text-[11px] font-bold text-zinc-200 hover:border-zinc-500"
          >
            Ya soy socio
          </a>
        </div>

        <form
          onSubmit={handleSubmit}
          className="rounded-3xl border border-zinc-800 bg-[#141417] p-5 sm:p-6 space-y-4 shadow-2xl"
        >
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-zinc-800 bg-zinc-900/90 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#DC2626]">
              <UserPlus className="h-3.5 w-3.5" /> Pre-registro de Socios
            </div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white">
              Regístrate antes de llegar a recepción
            </h1>
            <p className="text-xs text-zinc-400">
              Ahorra tiempo en mostrador: captura tus datos y al llegar solo activamos tu huella.
            </p>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-red-500/70 bg-red-950/60 px-3.5 py-2.5 text-xs font-semibold text-red-200"
            >
              {errorMsg}
            </div>
          )}

          {/* Tipo de ingreso */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setRegistrationType('new')}
              className={`rounded-2xl border p-3 text-left transition cursor-pointer ${
                registrationType === 'new'
                  ? 'border-[#DC2626] bg-[#DC2626]/15 text-white'
                  : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-600'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-black">
                <CreditCard className="h-3.5 w-3.5 text-[#DC2626]" />
                <span>Soy nuevo</span>
              </div>
              <p className="text-[11px] text-zinc-400 mt-0.5">Voy a pagar en recepción</p>
            </button>

            <button
              type="button"
              onClick={() => setRegistrationType('migrated')}
              className={`rounded-2xl border p-3 text-left transition cursor-pointer ${
                registrationType === 'migrated'
                  ? 'border-amber-500 bg-amber-500/15 text-white'
                  : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-600'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-black">
                <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                <span>Ya soy socio</span>
              </div>
              <p className="text-[11px] text-zinc-400 mt-0.5">Tengo mensualidad pagada</p>
            </button>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-zinc-300 mb-1">
                Nombre completo *
              </label>
              <input
                type="text"
                required
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                placeholder="Ej. Carlos Mendoza Pérez"
                className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-base text-white placeholder-zinc-500 focus:border-[#DC2626] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="min-w-0">
                <label className="block text-xs font-semibold text-zinc-300 mb-1">
                  Teléfono (WhatsApp 10 dígitos) *
                </label>
                <input
                  type="tel"
                  required
                  value={telefono}
                  onChange={(e) => setTelefono(e.target.value)}
                  placeholder="971 123 4567"
                  className="w-full min-w-0 max-w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-base font-mono text-white placeholder-zinc-500 focus:border-[#DC2626] focus:outline-none"
                />
              </div>

              <div className="min-w-0">
                <label className="block text-xs font-semibold text-zinc-300 mb-1">Género</label>
                <select
                  value={sexo}
                  onChange={(e) => setSexo(e.target.value)}
                  className="w-full min-w-0 max-w-full appearance-none rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-base text-white focus:border-[#DC2626] focus:outline-none"
                >
                  <option value="hombre">Hombre</option>
                  <option value="mujer">Mujer</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="min-w-0">
                <label className="block text-xs font-semibold text-zinc-300 mb-1">
                  Modalidad deseada
                </label>
                <select
                  value={selectedPlanName}
                  onChange={(e) => setSelectedPlanName(e.target.value)}
                  className="w-full min-w-0 max-w-full appearance-none rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-base text-white focus:border-[#DC2626] focus:outline-none"
                >
                  {plans.map((plan) => (
                    <option key={plan.id || plan.name} value={plan.name}>
                      {plan.name} · {formatMXN(plan.price)} ({plan.duration_days}d)
                    </option>
                  ))}
                </select>
              </div>

              <div className="min-w-0">
                <label className="block text-xs font-semibold text-zinc-300 mb-1">
                  Fecha de nacimiento (opcional)
                </label>
                <input
                  type="date"
                  value={birthDate}
                  onChange={(e) => setBirthDate(e.target.value)}
                  className="w-full min-w-0 max-w-full appearance-none rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-base text-white focus:border-[#DC2626] focus:outline-none"
                />
              </div>
            </div>

            {registrationType === 'migrated' && (
              <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3.5 space-y-2.5">
                <div className="min-w-0">
                  <label className="flex items-center gap-1.5 text-xs font-bold text-amber-200 mb-1">
                    <Calendar className="h-3.5 w-3.5" />
                    Fecha aproximada de vencimiento
                  </label>
                  <input
                    type="date"
                    value={claimedExpiryDate}
                    onChange={(e) => setClaimedExpiryDate(e.target.value)}
                    className="w-full min-w-0 max-w-full appearance-none rounded-xl border border-amber-500/40 bg-zinc-950 px-3 py-2 text-base text-white focus:border-amber-400 focus:outline-none"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-semibold text-amber-100 mb-1">
                    Nota opcional (ej. comprobante o sucursal)
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Ej. Pagué el día 10 con coach..."
                    className="w-full min-w-0 max-w-full rounded-xl border border-amber-500/30 bg-zinc-950 px-3 py-2 text-base text-white placeholder-zinc-500 focus:border-amber-400 focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-300">
                  Foto de perfil (opcional)
                </span>
                {fotoUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setFotoUrl('');
                      setPhotoError('');
                    }}
                    className="text-[11px] font-semibold text-zinc-400 hover:text-white transition cursor-pointer"
                  >
                    Quitar
                  </button>
                )}
              </div>

              <div className="flex items-center gap-3">
                <div className="h-14 w-14 rounded-full border border-zinc-700 bg-zinc-950 overflow-hidden flex items-center justify-center shrink-0">
                  {fotoUrl ? (
                    <img
                      src={fotoUrl}
                      alt="Vista previa de perfil"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span className="text-sm font-black tracking-wider text-zinc-400">
                      {nameInitials}
                    </span>
                  )}
                </div>

                <div className="flex-1 min-w-0 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={isCompressingPhoto}
                    onClick={() => cameraInputRef.current?.click()}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-xs font-bold text-zinc-100 hover:border-zinc-500 hover:bg-zinc-900 disabled:opacity-50 transition cursor-pointer"
                  >
                    <Camera className="h-3.5 w-3.5 text-zinc-300 shrink-0" />
                    <span>Tomar foto</span>
                  </button>

                  <button
                    type="button"
                    disabled={isCompressingPhoto}
                    onClick={() => galleryInputRef.current?.click()}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-xs font-bold text-zinc-100 hover:border-zinc-500 hover:bg-zinc-900 disabled:opacity-50 transition cursor-pointer"
                  >
                    <ImageIcon className="h-3.5 w-3.5 text-zinc-300 shrink-0" />
                    <span>Galería</span>
                  </button>
                </div>
              </div>

              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="user"
                onChange={handlePhotoFileSelected}
                className="hidden"
              />
              <input
                ref={galleryInputRef}
                type="file"
                accept="image/*"
                onChange={handlePhotoFileSelected}
                className="hidden"
              />

              {isCompressingPhoto && (
                <p className="text-[11px] text-zinc-400">Optimizando foto...</p>
              )}
              {photoError && (
                <p role="alert" className="text-[11px] font-semibold text-red-400">
                  {photoError}
                </p>
              )}
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#DC2626] text-white py-3.5 text-sm font-black hover:bg-red-700 disabled:opacity-50 transition cursor-pointer shadow-lg shadow-[#DC2626]/20"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Enviando pre-registro...</span>
              </>
            ) : (
              <>
                <UserPlus className="h-4 w-4" />
                <span>Enviar pre-registro</span>
              </>
            )}
          </button>
        </form>
      </div>
      <footer className="text-center text-xs font-mono text-zinc-500 pt-4">
        {effectiveGymName} · {effectiveGymSlogan}
      </footer>
    </div>
  );
}

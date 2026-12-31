import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, Copy, ExternalLink, KeyRound, Loader2, RefreshCw, UserPlus, X } from 'lucide-react';
import { MEMBERSHIP_RATES, PAYMENT_METHODS } from '../data/mockData';
import {
  buildPortalAccessWhatsApp,
  formatMXN,
  generateRandomPortalPin,
  normalizarTelefono,
  resolveMemberPortalPin,
} from '../utils/storage';
import {
  PLAN_DISCIPLINE_OPTIONS,
  computeMembershipExpiryISO,
  getMexicoDateString,
  getPlanDisciplineBadgeMeta,
  normalizeMembershipPlans,
  normalizePlanDiscipline,
} from '../utils/memberEnrich';
import ImagePickerField from './ImagePickerField';
import FingerprintCaptureBox from './FingerprintCaptureBox';
import { deleteNativeMemberFingerprint } from '../services/hardwareBridge';
import {
  normalizeCloudExperienceLevel,
  normalizeCloudGoalFields,
} from '../services/syncEngine';
import {
  filterGeneralTemplatesByGender,
  routineGoalToMemberGoal,
} from '../utils/workoutEngine';

function normalizeNameForDuplicateCheck(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function createDraftMemberUuid() {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // fallback
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function normalizeMemberFormGoal(raw) {
  const val = String(raw || '').trim();
  if (!val) return 'Ganar masa / Hipertrofia';
  const low = val
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  if (low === 'ganar masa muscular' || low === 'hipertrofia' || low === 'hypertrophy' || (low.includes('masa') && low.includes('hipertrof'))) {
    return 'Ganar masa / Hipertrofia';
  }
  if (low === 'fat_loss' || low.includes('grasa')) return 'Pérdida de grasa';
  if (low === 'strength' || low === 'max_strength' || low.includes('fuerza')) return 'Fuerza';
  if (low === 'endurance' || low === 'endurance_cardio' || low.includes('resist') || low.includes('acondicion')) {
    return 'Resistencia / Acondicionamiento';
  }
  if (low === 'recomposition' || low.includes('recomp')) return 'Recomposición';
  return val;
}

export default function MemberFormModal({
  member,
  initialFingerprint = null,
  planPrices,
  gymConfig,
  usbReader,
  existingMembers = [],
  generalTemplates = [],
  theme,
  isAdmin = true,
  onClose,
  onSaveMember,
  onProbeUsb,
}) {
  const isEditing = Boolean(member);
  const prices = planPrices || MEMBERSHIP_RATES;
  const availablePlans = useMemo(
    () => normalizeMembershipPlans(gymConfig?.membershipPlans, prices),
    [gymConfig?.membershipPlans, prices]
  );
  const [draftMemberId] = useState(() => createDraftMemberUuid());
  const effectiveMemberId = member?.id || draftMemberId;

  const [nombre, setNombre] = useState(member?.nombre || '');
  const [telefono, setTelefono] = useState(member?.telefono || '');
  const [pinPortal, setPinPortal] = useState(() =>
    member ? resolveMemberPortalPin(member) : generateRandomPortalPin()
  );
  const [fotoUrl, setFotoUrl] = useState(member?.fotoUrl || '');
  const [huellaId, setHuellaId] = useState(
    member?.huellaId ||
      member?.fingerprint_id ||
      (initialFingerprint?.huellaTemplate ? effectiveMemberId : '')
  );
  const [huellaTemplate, setHuellaTemplate] = useState(
    member?.huellaTemplate ||
      member?.fingerprint_template ||
      initialFingerprint?.huellaTemplate ||
      ''
  );
  const [huellaFpHash, setHuellaFpHash] = useState(member?.huellaFpHash || '');
  const [huellaFormat, setHuellaFormat] = useState(member?.huellaFormat || '');
  const [huellaPuertoUsb, setHuellaPuertoUsb] = useState(
    member?.huellaPuertoUsb || usbReader?.puerto || 'DigitalPersona U.are.U 4500'
  );
  const [sexo, setSexo] = useState(member?.sexo === 'mujer' ? 'mujer' : 'hombre');
  const [birthDate, setBirthDate] = useState(() => {
    const raw = String(member?.birth_date || member?.fechaNacimiento || '').trim();
    return /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : '';
  });
  const [objetivo, setObjetivo] = useState(() => normalizeMemberFormGoal(member?.objetivo));
  const [assignedTemplateId, setAssignedTemplateId] = useState(() =>
    String(member?.routine?.assignedTemplateId || '').trim()
  );
  const filteredGeneralTemplates = useMemo(
    () => filterGeneralTemplatesByGender(generalTemplates, sexo),
    [generalTemplates, sexo]
  );

  useEffect(() => {
    if (!assignedTemplateId) return;
    const stillCompatible = filteredGeneralTemplates.some(
      (t) => String(t?.id || '') === String(assignedTemplateId)
    );
    if (!stillCompatible) {
      setAssignedTemplateId('');
    }
  }, [filteredGeneralTemplates, assignedTemplateId]);
  const [nivel, setNivel] = useState(
    () => normalizeCloudExperienceLevel(member?.experience_level, member?.nivel) || 'intermediate'
  );
  const [injuryZone, setInjuryZone] = useState(() => String(member?.injury_zone || 'none'));
  const [injurySeverity, setInjurySeverity] = useState(() => {
    const raw = String(member?.injury_severity || 'none').trim().toLowerCase();
    if (raw === 'recovery' || raw === 'moderate') return 'moderate';
    if (raw === 'acute' || raw === 'severe') return 'severe';
    if (raw === 'mild') return 'mild';
    return 'none';
  });
  const [estaturaCm, setEstaturaCm] = useState(
    member?.estaturaCm ? String(member.estaturaCm) : ''
  );
  const todayMX = getMexicoDateString();
  const [fechaInicioGym, setFechaInicioGym] = useState(() => {
    const raw = String(member?.fechaInicioGym || member?.start_date || '').trim();
    return /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : getMexicoDateString();
  });
  const [fechaVencimiento, setFechaVencimiento] = useState(() => {
    const raw = String(member?.expiry_date || member?.fechaVencimiento || '').trim();
    return /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : '';
  });
  const [status, setStatus] = useState(() => {
    const raw = String(member?.status || member?.estado || 'active').trim().toLowerCase();
    return raw === 'inactive' || raw === 'inactivo' ? 'inactive' : 'active';
  });

  const [cobrarAhora, setCobrarAhora] = useState(true);
  const [planDisciplineFilter, setPlanDisciplineFilter] = useState('all');
  const [feeType, setFeeType] = useState(availablePlans[0]?.name || 'Mensualidad General');
  const [amount, setAmount] = useState(availablePlans[0]?.price ?? prices.Mensualidad ?? 0);
  const [method, setMethod] = useState('Efectivo');

  const selectedPlanObj =
    availablePlans.find((p) => p.name === feeType) || availablePlans[0] || null;
  const resolvedStartISO = /^\d{4}-\d{2}-\d{2}$/.test(String(fechaInicioGym || '').trim())
    ? String(fechaInicioGym).trim().slice(0, 10)
    : todayMX;
  const calculatedNewExpiry = computeMembershipExpiryISO(
    resolvedStartISO,
    feeType,
    selectedPlanObj?.duration_days || 30,
    availablePlans
  );

  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitLockRef = useRef(false);
  const [savedMemberAccess, setSavedMemberAccess] = useState(null);
  const [copiedAccess, setCopiedAccess] = useState(false);
  const [confirmHomonym, setConfirmHomonym] = useState(false);

  const phoneDigits = normalizarTelefono(telefono);
  const canUseLast4FromPhone = phoneDigits.length >= 4;

  const duplicateMatchInfo = useMemo(() => {
    const activeGymId = gymConfig?.gym_id || member?.gym_id || 'gym-centro-01';
    const activePool = (existingMembers || []).filter(
      (m) => m && !m.deleted_at && m.id !== member?.id && (m.gym_id || activeGymId) === activeGymId
    );
    const cleanPhone = normalizarTelefono(telefono);
    const phoneDuplicate =
      cleanPhone.length >= 10
        ? activePool.find((m) => normalizarTelefono(m.telefono || m.phone) === cleanPhone) || null
        : null;

    let nameDuplicates = [];
    if (!isEditing) {
      const normInput = normalizeNameForDuplicateCheck(nombre);
      const inputTokens = normInput.split(' ').filter((w) => w.length >= 3);
      if (normInput.length >= 4) {
        nameDuplicates = activePool
          .filter((m) => {
            const candNorm = normalizeNameForDuplicateCheck(m.nombre || m.name);
            if (!candNorm) return false;
            if (candNorm === normInput) return true;
            if (
              Math.min(candNorm.length, normInput.length) >= 6 &&
              (candNorm.includes(normInput) || normInput.includes(candNorm))
            ) {
              return true;
            }
            const candTokens = candNorm.split(' ').filter((w) => w.length >= 3);
            if (inputTokens.length >= 2 && candTokens.length >= 2) {
              const candSet = new Set(candTokens);
              const sharedCount = inputTokens.filter((w) => candSet.has(w)).length;
              const shortestCount = Math.min(inputTokens.length, candTokens.length);
              if (sharedCount >= 2 && sharedCount / shortestCount >= 0.75) {
                return true;
              }
            }
            return false;
          })
          .slice(0, 3);
      }
    }

    return {
      phoneDuplicate,
      nameDuplicates,
      sig: nameDuplicates.map((d) => String(d.id || d.nombre || '')).join('|'),
    };
  }, [existingMembers, gymConfig?.gym_id, member?.gym_id, member?.id, telefono, nombre, isEditing]);

  useEffect(() => {
    setConfirmHomonym(false);
  }, [nombre, duplicateMatchInfo.sig]);

  const savedWhatsApp = useMemo(() => {
    if (!savedMemberAccess) return null;
    return buildPortalAccessWhatsApp({
      member: savedMemberAccess,
      pin: savedMemberAccess.pinPortal,
      gymConfig,
    });
  }, [savedMemberAccess, gymConfig]);

  const handleCopyAccessText = async () => {
    if (!savedWhatsApp?.plainText) return;
    try {
      await navigator.clipboard.writeText(savedWhatsApp.plainText);
      setCopiedAccess(true);
      setTimeout(() => setCopiedAccess(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    const cleanName = nombre.trim();
    if (!cleanName) {
      setError('Ingresa el nombre del socio.');
      return;
    }

    const rawPhone = telefono.trim();
    const cleanPhone = normalizarTelefono(rawPhone);
    if (rawPhone && cleanPhone.length < 10) {
      setError('El número de teléfono debe tener al menos 10 dígitos válidos (ej. 971 123 4567).');
      return;
    }

    if (cleanPhone) {
      const gymId = gymConfig?.gym_id || member?.gym_id || 'gym-centro-01';
      const dupPhone = (existingMembers || []).find(
        (m) =>
          !m?.deleted_at &&
          m.id !== member?.id &&
          (m.gym_id || gymId) === gymId &&
          normalizarTelefono(m.telefono || m.phone) === cleanPhone
      );
      if (dupPhone) {
        setError(`El teléfono ${cleanPhone} ya pertenece a ${dupPhone.nombre} (${dupPhone.id}) en este gimnasio.`);
        return;
      }
    }

    if (!isEditing && duplicateMatchInfo.nameDuplicates.length > 0 && !confirmHomonym) {
      setError(
        `Ya existe un socio con nombre similar (${duplicateMatchInfo.nameDuplicates[0].nombre}). Marca la casilla de homónimo si confirmas que es otra persona.`
      );
      return;
    }

    const cleanPin = pinPortal.replace(/\D/g, '').trim();
    if (!/^\d{4}$/.test(cleanPin)) {
      setError('El PIN del portal debe tener exactamente 4 dígitos numéricos.');
      return;
    }

    const cleanHuellaTemplate = String(huellaTemplate || '').trim();
    if (cleanHuellaTemplate && cleanHuellaTemplate.length <= 20) {
      setError('La plantilla de huella es inválida o está incompleta. Vuelve a capturarla (3 toques).');
      return;
    }

    const cleanStartDate = String(fechaInicioGym || todayMX).trim().slice(0, 10);
    if (!isEditing && !/^\d{4}-\d{2}-\d{2}$/.test(cleanStartDate)) {
      setError('La fecha de inicio en el gym debe tener formato YYYY-MM-DD.');
      return;
    }

    const cleanExpiryDate = String(fechaVencimiento || '').trim().slice(0, 10);
    if (isEditing && cleanExpiryDate && !/^\d{4}-\d{2}-\d{2}$/.test(cleanExpiryDate)) {
      setError('La fecha de vencimiento debe tener formato YYYY-MM-DD.');
      return;
    }

    const numericChargeAmt = Number(amount);
    if (!isEditing && cobrarAhora && (!Number.isFinite(numericChargeAmt) || numericChargeAmt < 1)) {
      setError('El monto de la membresía debe ser mayor o igual a $1 MXN.');
      return;
    }

    if (submitLockRef.current || isSubmitting) return;
    submitLockRef.current = true;
    setIsSubmitting(true);
    setError('');

    try {
      const resolvedHuellaId =
        huellaId.trim() && huellaId.trim().toUpperCase() !== 'ACTIVA'
          ? huellaId.trim()
          : huellaTemplate
          ? effectiveMemberId
          : '';
      const result = await onSaveMember({
        id: effectiveMemberId,
        isNewMember: !isEditing,
        nombre: cleanName,
        telefono: cleanPhone || '',
        pinPortal: cleanPin,
        pin: cleanPin,
        fotoUrl,
        huellaId: resolvedHuellaId,
        huellaTemplate,
        huellaFpHash,
        huellaFormat,
        huellaPuertoUsb,
        sexo,
        gender: sexo === 'mujer' ? 'mujer' : 'hombre',
        birth_date: birthDate ? birthDate.slice(0, 10) : null,
        fechaNacimiento: birthDate ? birthDate.slice(0, 10) : null,
        objetivo,
        assignedTemplateId: assignedTemplateId || null,
        ...normalizeCloudGoalFields(undefined, undefined, objetivo),
        nivel:
          nivel === 'beginner'
            ? 'Principiante'
            : nivel === 'advanced'
            ? 'Avanzado'
            : 'Intermedio',
        experience_level: normalizeCloudExperienceLevel(nivel) || 'intermediate',
        injury_zone: injuryZone || 'none',
        injury_severity: injuryZone === 'none' ? 'none' : injurySeverity || 'mild',
        estaturaCm:
          estaturaCm.trim() !== ''
            ? Math.min(250, Math.max(100, Math.round(Number(estaturaCm))))
            : null,
        ...(isEditing
          ? {
              fechaInicioGym: cleanStartDate,
              fechaVencimiento: cleanExpiryDate,
              expiry_date: cleanExpiryDate,
              status,
            }
          : {
              cobrarAhora,
              feeType,
              durationDays:
                availablePlans.find((p) => p.name === feeType)?.duration_days || 30,
              fechaInicioGym: cleanStartDate,
              startDate: cleanStartDate,
              fechaVencimiento: calculatedNewExpiry,
              expiry_date: calculatedNewExpiry,
              amount,
              method,
            }),
      });
      if (result === false || result?.ok === false) {
        setError(
          result?.message ||
            'No se pudo guardar: verifica que el teléfono, huella o conexión con Supabase sean válidos.'
        );
        return;
      }
      if (!isEditing && cobrarAhora) {
        onClose?.();
        return;
      }
      setSavedMemberAccess({
        nombre: cleanName,
        telefono: cleanPhone || '',
        pinPortal: cleanPin,
      });
    } catch (err) {
      setError(err?.message || 'Error al guardar el socio.');
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-[2px] p-4">
      <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-2xl border border-neutral-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-neutral-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-neutral-900" />
            <h3 className="text-sm font-bold text-neutral-950">
              {isEditing ? `Editar socio — ${member.nombre}` : 'Nuevo Socio'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-900 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {savedMemberAccess && savedWhatsApp ? (
          <div className="p-5 space-y-4">
            <div className="rounded-xl border border-neutral-950 bg-neutral-50 p-4 space-y-2.5">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-neutral-950 px-2.5 py-0.5 text-[11px] font-bold text-white">
                <Check className="h-3 w-3" /> Socio guardado en el sistema
              </div>
              <div className="text-base font-extrabold text-neutral-950">
                {savedMemberAccess.nombre}
              </div>
              <div className="grid grid-cols-2 gap-2.5 pt-1 text-xs">
                <div className="rounded-lg border border-neutral-200 bg-white px-3 py-2">
                  <span className="text-neutral-500 block">Teléfono / WhatsApp</span>
                  <span className="font-mono font-bold text-neutral-950">
                    {savedMemberAccess.telefono || 'Sin número'}
                  </span>
                </div>
                <div className="rounded-lg border border-neutral-200 bg-white px-3 py-2">
                  <span className="text-neutral-500 block">PIN Portal (4 dígitos)</span>
                  <span className="font-mono text-base font-extrabold tracking-widest text-neutral-950">
                    {savedWhatsApp.pin}
                  </span>
                </div>
              </div>
              <div className="text-[11px] text-neutral-600 break-all">
                Enlace del portal: <span className="font-mono font-semibold">{savedWhatsApp.portalUrl}</span>
              </div>
            </div>

            <div className="space-y-2">
              <a
                href={savedWhatsApp.waLink}
                target="_blank"
                rel="noreferrer"
                style={theme?.buttonStyle}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl py-3 px-4 text-sm font-bold hover:opacity-90"
              >
                <ExternalLink className="h-4 w-4" /> Enviar acceso por WhatsApp
              </a>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleCopyAccessText}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-neutral-300 bg-white py-2.5 px-3 text-xs font-semibold text-neutral-800 hover:border-neutral-950 cursor-pointer"
                >
                  {copiedAccess ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedAccess ? 'Copiado ✓' : 'Copiar mensaje'}
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-neutral-950 bg-white py-2.5 px-3 text-xs font-bold text-neutral-950 hover:bg-neutral-950 hover:text-white transition cursor-pointer"
                >
                  Listo / Cerrar
                </button>
              </div>
            </div>
          </div>
        ) : (
        <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
          {error && (
            <div className="rounded-lg border border-red-500 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              {error}
            </div>
          )}

          <ImagePickerField
            label="Foto del socio (opcional)"
            value={fotoUrl}
            onChange={setFotoUrl}
            fallbackLabel={nombre || 'SC'}
            enableCamera
          />

          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
              Nombre completo
            </label>
            <input
              type="text"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="Ej. Andrea López"
              className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                Estatura (cm · opcional)
              </label>
              <input
                type="number"
                min={100}
                max={250}
                value={estaturaCm}
                onChange={(e) => setEstaturaCm(e.target.value)}
                placeholder="Ej. 172"
                className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm font-mono text-neutral-950 focus:border-neutral-950 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                Nivel
              </label>
              <select
                value={nivel}
                onChange={(e) => setNivel(e.target.value)}
                className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none"
              >
                <option value="beginner">Principiante</option>
                <option value="intermediate">Intermedio</option>
                <option value="advanced">Avanzado</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                Rutina asignada
              </label>
              <select
                value={assignedTemplateId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setAssignedTemplateId(nextId);
                  if (nextId) {
                    const picked = filteredGeneralTemplates.find(
                      (t) => String(t?.id || '') === String(nextId)
                    );
                    if (picked) {
                      setObjetivo(routineGoalToMemberGoal(picked.goal));
                    }
                  }
                }}
                className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none"
              >
                <option value="">Automática por sexo</option>
                {filteredGeneralTemplates.map((tpl) => {
                  const tplDays = Array.isArray(tpl.days)
                    ? tpl.days
                    : Array.isArray(tpl.days_config)
                    ? tpl.days_config
                    : [];
                  const cleanTitle = String(tpl.title || tpl.methodology || 'Plantilla')
                    .replace(/\s*\(\d+\s*d[ií]as?\)\s*$/i, '')
                    .trim();
                  return (
                    <option key={tpl.id} value={tpl.id}>
                      {cleanTitle} ({tplDays.length}d)
                    </option>
                  );
                })}
              </select>
              {assignedTemplateId && (
                <p className="mt-1 text-[11px] font-medium text-neutral-500">
                  Objetivo heredado: {objetivo}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                WhatsApp / Teléfono
              </label>
              <input
                type="text"
                value={telefono}
                onChange={(e) => setTelefono(e.target.value)}
                placeholder="971 123 4567"
                className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                Sexo
              </label>
              <select
                value={sexo}
                onChange={(e) => setSexo(e.target.value)}
                className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none"
              >
                <option value="hombre">Hombre</option>
                <option value="mujer">Mujer</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                Fecha de nacimiento
              </label>
              <input
                type="date"
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                className="w-full rounded-xl border border-neutral-300 bg-white px-2.5 py-2 text-sm font-mono text-neutral-950 focus:border-neutral-950 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                Lesión / Zona a cuidar
              </label>
              <select
                value={injuryZone}
                onChange={(e) => {
                  const nextZone = e.target.value;
                  setInjuryZone(nextZone);
                  if (nextZone === 'none') {
                    setInjurySeverity('none');
                  } else if (injurySeverity === 'none') {
                    setInjurySeverity('mild');
                  }
                }}
                className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none"
              >
                <option value="none">Ninguna</option>
                <option value="knee">Rodilla</option>
                <option value="lower_back">Espalda baja</option>
                <option value="shoulder">Hombro</option>
                <option value="wrist">Muñeca</option>
                <option value="ankle">Tobillo</option>
                <option value="neck">Cuello</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                Severidad de lesión
              </label>
              <select
                value={injuryZone === 'none' ? 'none' : injurySeverity}
                disabled={injuryZone === 'none'}
                onChange={(e) => setInjurySeverity(e.target.value)}
                className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none disabled:bg-neutral-100 disabled:text-neutral-500"
              >
                <option value="none">Ninguna</option>
                <option value="mild">Leve</option>
                <option value="moderate">Moderada</option>
                <option value="severe">Severa</option>
              </select>
            </div>
          </div>

          {duplicateMatchInfo.phoneDuplicate && (
            <div className="rounded-xl border border-red-400 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 space-y-1">
              <div className="font-extrabold flex items-center gap-1.5 text-red-900">
                <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
                <span>Teléfono duplicado detectado</span>
              </div>
              <p className="font-semibold">
                Este teléfono ya está registrado con{' '}
                <strong>{duplicateMatchInfo.phoneDuplicate.nombre}</strong> (
                <span className="font-mono">{duplicateMatchInfo.phoneDuplicate.id}</span>). Edita su
                ficha existente en lugar de duplicarlo.
              </p>
            </div>
          )}

          {!isEditing && duplicateMatchInfo.nameDuplicates.length > 0 && (
            <div className="rounded-xl border border-amber-400 bg-amber-50 px-3.5 py-3 text-xs text-amber-950 space-y-2">
              <div className="font-extrabold flex items-center gap-1.5 text-amber-900">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                <span>Posible socio duplicado por nombre</span>
              </div>
              <ul className="space-y-1 text-[11px] text-amber-900">
                {duplicateMatchInfo.nameDuplicates.map((dup) => (
                  <li
                    key={`dup-name-${dup.id}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-white/80 px-2.5 py-1.5"
                  >
                    <span className="font-bold">
                      {dup.nombre} <span className="font-mono text-amber-700">({dup.id})</span>
                    </span>
                    <span className="font-mono text-amber-800">
                      {dup.telefono || 'Sin tel.'} · Vence:{' '}
                      {String(dup.fechaVencimiento || dup.expiry_date || '—').slice(0, 10)}
                    </span>
                  </li>
                ))}
              </ul>
              <label className="flex items-start gap-2 pt-1 cursor-pointer select-none font-bold text-amber-950">
                <input
                  type="checkbox"
                  checked={confirmHomonym}
                  onChange={(e) => setConfirmHomonym(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#E10600] shrink-0"
                />
                <span>Confirmo que es una persona distinta (homónimo, no duplicado)</span>
              </label>
            </div>
          )}

          {/* PIN de 4 dígitos para el Portal /mi-gym */}
          <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="inline-flex items-center gap-1.5 text-xs font-bold text-neutral-900">
                <KeyRound className="h-3.5 w-3.5" /> PIN del Portal (/mi-gym · 4 dígitos)
              </label>
              <span className="text-[11px] text-neutral-500">Editable antes de guardar</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                value={pinPortal}
                onChange={(e) => setPinPortal(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="0000"
                className="w-28 rounded-xl border border-neutral-300 bg-white px-3 py-2 text-base font-mono font-extrabold tracking-widest text-center text-neutral-950 focus:border-neutral-950 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setPinPortal(generateRandomPortalPin(pinPortal))}
                className="inline-flex items-center gap-1 rounded-xl border border-neutral-300 bg-white px-2.5 py-2 text-xs font-semibold text-neutral-800 hover:border-neutral-950 cursor-pointer"
              >
                <RefreshCw className="h-3 w-3" /> Aleatorio
              </button>
              <button
                type="button"
                disabled={!canUseLast4FromPhone}
                onClick={() => {
                  if (canUseLast4FromPhone) setPinPortal(phoneDigits.slice(-4));
                }}
                className="rounded-xl border border-neutral-300 bg-white px-2.5 py-2 text-xs font-semibold text-neutral-800 hover:border-neutral-950 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                Últimos 4 del tel.
              </button>
            </div>
          </div>

          {/* Huella Digital (Opcional) con barra de progreso real 0% -> 25% -> 50% -> 75% -> 100% */}
          <FingerprintCaptureBox
            compact
            memberId={effectiveMemberId}
            value={huellaId}
            usbReader={usbReader}
            existingMembers={(existingMembers || []).filter((m) => m.id !== effectiveMemberId)}
            theme={theme}
            onProbeUsb={onProbeUsb}
            onChange={(nextId, port, meta) => {
              setHuellaId(nextId || '');
              setHuellaTemplate(meta?.huellaTemplate || '');
              setHuellaFpHash(meta?.huellaFpHash || '');
              setHuellaFormat(meta?.huellaFormat || '');
              if (port) setHuellaPuertoUsb(port);
            }}
          />

          {isEditing ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                  ID Huella (DigitalPersona)
                </label>
                <input
                  type="text"
                  readOnly
                  value={huellaId}
                  placeholder="Sin huella capturada"
                  className="w-full rounded-xl border border-neutral-300 bg-neutral-100 px-3 py-2 text-sm font-mono text-neutral-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                  Fecha vencimiento
                </label>
                <input
                  type="date"
                  value={fechaVencimiento}
                  onChange={(e) => setFechaVencimiento(e.target.value)}
                  className="w-full min-w-[155px] rounded-xl border border-neutral-300 bg-white px-2.5 py-2 text-sm font-mono text-neutral-950 focus:border-neutral-950 focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                  Estatus
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none"
                >
                  <option value="active">Activo</option>
                  <option value="inactive">Inactivo / Suspendido</option>
                </select>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3.5 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                    Fecha de inicio en el gym
                  </label>
                  <input
                    type="date"
                    value={fechaInicioGym}
                    onChange={(e) => setFechaInicioGym(e.target.value)}
                    className="w-full rounded-xl border border-neutral-300 bg-white px-2.5 py-2 text-xs font-mono text-neutral-950 focus:border-neutral-950 focus:outline-none"
                  />
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-900">
                  Inicia: <span className="font-mono">{resolvedStartISO}</span> · Vence:{' '}
                  <span className="font-mono">{calculatedNewExpiry}</span>
                </div>
              </div>

              {(() => {
                const uniqueDisciplines = Array.from(
                  new Set(
                    availablePlans.map((pl) =>
                      normalizePlanDiscipline(pl.discipline, `${pl.id || ''} ${pl.name || ''}`)
                    )
                  )
                );
                const visiblePlans =
                  planDisciplineFilter === 'all'
                    ? availablePlans
                    : availablePlans.filter(
                        (pl) =>
                          normalizePlanDiscipline(
                            pl.discipline,
                            `${pl.id || ''} ${pl.name || ''}`
                          ) === planDisciplineFilter
                      );
                return (
                  <div className="space-y-2">
                    {uniqueDisciplines.length > 1 && (
                      <div className="flex flex-wrap items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setPlanDisciplineFilter('all')}
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold cursor-pointer ${
                            planDisciplineFilter === 'all'
                              ? 'border-neutral-900 bg-neutral-900 text-white'
                              : 'border-neutral-200 bg-white text-neutral-600'
                          }`}
                        >
                          Todas
                        </button>
                        {PLAN_DISCIPLINE_OPTIONS.filter((opt) =>
                          uniqueDisciplines.includes(opt.value)
                        ).map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => setPlanDisciplineFilter(opt.value)}
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-bold cursor-pointer ${
                              planDisciplineFilter === opt.value
                                ? 'border-neutral-900 bg-neutral-900 text-white'
                                : 'border-neutral-200 bg-white text-neutral-600'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {visiblePlans.map((plan) => {
                        const discMeta = getPlanDisciplineBadgeMeta(
                          plan.discipline,
                          `${plan.id || ''} ${plan.name || ''}`
                        );
                        return (
                          <button
                            key={plan.id || plan.name}
                            type="button"
                            onClick={() => {
                              setFeeType(plan.name);
                              setAmount(plan.price);
                            }}
                            style={feeType === plan.name ? theme?.buttonStyle : undefined}
                            className={`rounded-lg border px-2.5 py-2 text-left text-xs font-semibold cursor-pointer flex items-center justify-between gap-2 ${
                              feeType === plan.name
                                ? 'border-transparent'
                                : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-400'
                            }`}
                          >
                            <span className="min-w-0 flex items-center gap-1.5">
                              <span className="truncate">{plan.name}</span>
                              <span
                                className={`shrink-0 rounded px-1 py-0.2 text-[9px] font-bold ${
                                  feeType === plan.name
                                    ? 'bg-white/20 text-white'
                                    : discMeta.lightBadgeCls
                                }`}
                              >
                                {discMeta.label}
                              </span>
                              <span className="opacity-75 font-mono text-[11px] shrink-0">
                                ({plan.duration_days}d)
                              </span>
                            </span>
                            <span className="font-mono font-bold shrink-0">
                              {formatMXN(plan.price)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              <label className="flex items-center justify-between text-xs font-semibold text-neutral-900 cursor-pointer pt-1 border-t border-neutral-200">
                <span>Cobrar membresía inicial ahora</span>
                <input
                  type="checkbox"
                  checked={cobrarAhora}
                  onChange={(e) => setCobrarAhora(e.target.checked)}
                  className="h-4 w-4 accent-neutral-950 cursor-pointer"
                />
              </label>

              {cobrarAhora && (
                <div className="grid grid-cols-2 gap-2.5">
                  <select
                    value={method}
                    onChange={(e) => setMethod(e.target.value)}
                    className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-950 focus:outline-none"
                  >
                    {PAYMENT_METHODS.map((pm) => (
                      <option key={pm} value={pm}>
                        {pm}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    disabled={!isAdmin}
                    value={
                      isAdmin
                        ? amount
                        : availablePlans.find((p) => p.name === feeType)?.price ??
                          prices[feeType] ??
                          amount
                    }
                    onChange={(e) => isAdmin && setAmount(e.target.value)}
                    className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-mono font-bold text-neutral-950 disabled:bg-neutral-100 disabled:text-neutral-600 focus:outline-none"
                  />
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-200">
            <button
              type="button"
              onClick={() => {
                if (!isEditing && (huellaTemplate || huellaId)) {
                  deleteNativeMemberFingerprint(effectiveMemberId);
                }
                onClose?.();
              }}
              className="rounded-xl border border-neutral-300 px-4 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-100 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              style={theme?.buttonStyle}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50 hover:opacity-90 cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                  <span>Procesando...</span>
                </>
              ) : isEditing ? (
                'Guardar cambios'
              ) : cobrarAhora ? (
                `Enviar a Cobro en Caja (${formatMXN(amount)})`
              ) : (
                'Registrar sin cobro'
              )}
            </button>
          </div>
        </form>
        )}
      </div>
    </div>
  );
}

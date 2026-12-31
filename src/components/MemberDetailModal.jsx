import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  CreditCard,
  Dumbbell,
  ExternalLink,
  Eye,
  EyeOff,
  Fingerprint,
  History,
  KeyRound,
  Pencil,
  RefreshCw,
  X,
} from 'lucide-react';
import { MEMBERSHIP_RATES } from '../data/mockData';
import {
  buildPortalAccessWhatsApp,
  formatMXN,
  generateRandomPortalPin,
  normalizarTelefono,
  resolveMemberPortalPin,
} from '../utils/storage';
import {
  buildMonthlyRoutinePdfData,
  buildMonthlyRoutineTextWhatsApp,
} from '../utils/routinePdf';
import {
  getPlanDisciplineLabel,
  normalizeMembershipPlans,
} from '../utils/memberEnrich';
import { analyzeWorkoutProgressAndStaleSessions } from '../utils/attendanceUtils';
import { normalizeCloudGoalFields } from '../services/syncEngine';
import {
  filterGeneralTemplatesByGender,
  routineGoalToMemberGoal,
} from '../utils/workoutEngine';
import FingerprintCaptureBox from './FingerprintCaptureBox';
import SafeImage from './SafeImage';

const GOALS = [
  'Ganar masa / Hipertrofia',
  'Pérdida de grasa',
  'Fuerza',
  'Resistencia / Acondicionamiento',
];

function normalizeMemberDetailGoal(raw) {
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
  return val;
}

const PLANS = ['Mensualidad', 'Semana', 'Visita'];

export default function MemberDetailModal({
  member,
  renewals,
  accessLogs = [],
  machines = [],
  generalTemplates = [],
  timeSlot = 'pico',
  gymConfig,
  existingMembers = [],
  theme,
  isAdmin = true,
  onClose,
  onSavePlanOrGoal,
  onRegisterFingerprint,
  onProbeUsb,
  onEditFullProfile,
  onQuickCharge,
  onDeleteMember,
  autoOpenFingerprint = false,
}) {
  const [objetivo, setObjetivo] = useState(() => normalizeMemberDetailGoal(member?.objetivo));
  const [sexo, setSexo] = useState(member?.sexo === 'mujer' ? 'mujer' : 'hombre');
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
  const [tarifaHabitual, setTarifaHabitual] = useState(
    member?.tarifaHabitual || 'Mensualidad'
  );
  const [notasRecomendacion, setNotasRecomendacion] = useState(
    member?.notasRecomendacion || ''
  );
  const [isSaving, setIsSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showFingerprintCapture, setShowFingerprintCapture] = useState(Boolean(autoOpenFingerprint));
  const [showMonthlyRoutineText, setShowMonthlyRoutineText] = useState(false);
  const [copiedRoutineText, setCopiedRoutineText] = useState(false);

  const currentPersistedPin = useMemo(
    () => (member ? resolveMemberPortalPin(member) : '1234'),
    [member]
  );
  const currentNormalizedPhone = useMemo(
    () => normalizarTelefono(member?.telefono || '') || member?.telefono || '',
    [member?.telefono]
  );
  const [phoneDraft, setPhoneDraft] = useState(currentNormalizedPhone);
  const [pinDraft, setPinDraft] = useState(currentPersistedPin);
  const [showPinValue, setShowPinValue] = useState(false);
  const [pinError, setPinError] = useState('');
  const [pinSavedOk, setPinSavedOk] = useState(false);
  const [copiedPortalAccess, setCopiedPortalAccess] = useState(false);

  useEffect(() => {
    setPinDraft(currentPersistedPin);
    setPhoneDraft(currentNormalizedPhone);
    setNotasRecomendacion(member?.notasRecomendacion || '');
    setPinError('');
  }, [currentPersistedPin, currentNormalizedPhone, member?.id, member?.notasRecomendacion]);

  const portalAccessWhatsApp = useMemo(() => {
    if (!member) return { waLink: 'https://wa.me/', plainText: '', pin: '1234' };
    const cleanDraft = /^\d{4}$/.test(pinDraft.trim()) ? pinDraft.trim() : currentPersistedPin;
    const cleanPhone = normalizarTelefono(phoneDraft) || currentNormalizedPhone;
    return buildPortalAccessWhatsApp({
      member: { ...member, telefono: cleanPhone },
      pin: cleanDraft,
      gymConfig,
    });
  }, [member, pinDraft, phoneDraft, currentPersistedPin, currentNormalizedPhone, gymConfig]);

  const handleSavePortalAccess = () => {
    const cleanPin = pinDraft.replace(/\D/g, '').trim();
    if (!/^\d{4}$/.test(cleanPin)) {
      setPinError('El PIN debe tener exactamente 4 dígitos numéricos.');
      return;
    }

    const rawPhone = phoneDraft.trim();
    const cleanPhone = normalizarTelefono(rawPhone);
    if (rawPhone && cleanPhone.length < 10) {
      setPinError('Ingresa un número de teléfono válido a 10 dígitos (ej. 971 123 4567).');
      return;
    }

    if (cleanPhone) {
      const gymId = gymConfig?.gym_id || member?.gym_id || 'gym-centro-01';
      const dup = (existingMembers || []).find(
        (m) =>
          m.id !== member.id &&
          (m.gym_id || gymId) === gymId &&
          normalizarTelefono(m.telefono) === cleanPhone
      );
      if (dup) {
        setPinError(`El teléfono ${cleanPhone} ya pertenece a ${dup.nombre} en este gimnasio.`);
        return;
      }
    }

    setPinError('');
    const ok = onSavePlanOrGoal?.({
      id: member.id,
      nombre: member.nombre,
      telefono: cleanPhone || '',
      pinPortal: cleanPin,
      pin: cleanPin,
    });
    if (ok === false) {
      setPinError('No se pudo guardar: el teléfono o los datos ya están registrados en otro socio.');
      return;
    }
    setPinSavedOk(true);
    setTimeout(() => setPinSavedOk(false), 2000);
  };

  const memberMonthlyText = useMemo(() => {
    if (!member) return { plainText: '', waLink: 'https://wa.me/' };
    const planData = buildMonthlyRoutinePdfData({
      machines,
      member,
      gymConfig,
      goal: objetivo || member.objetivo || 'Hipertrofia',
      level: member.nivel || 'Intermedio',
      daysPerWeek: Number(member.diasPorSemana) || 5,
      timeSlot,
      coachNombre: member.coachAsignado || gymConfig?.coachPrincipal || 'Osvaldo Sánchez',
    });
    return buildMonthlyRoutineTextWhatsApp({ planData, member });
  }, [member, machines, gymConfig, objetivo, timeSlot]);

  const handleCopyMemberRoutineText = async () => {
    try {
      await navigator.clipboard.writeText(memberMonthlyText.plainText);
      setCopiedRoutineText(true);
      setTimeout(() => setCopiedRoutineText(false), 1800);
    } catch {
      // Clipboard blocked silently
    }
  };

  const memberRenewals = useMemo(() => {
    return (renewals || []).filter((r) => r.memberId === member?.id);
  }, [renewals, member?.id]);

  const totalPaidMXN = useMemo(() => {
    return memberRenewals.reduce((sum, r) => sum + (Number(r.montoMXN) || 0), 0);
  }, [memberRenewals]);

  const workoutProgressInfo = useMemo(
    () => analyzeWorkoutProgressAndStaleSessions({ member, accessLogs }),
    [member, accessLogs]
  );

  if (!member) return null;

  const prices = gymConfig?.preciosPlanes || MEMBERSHIP_RATES;
  const rutinasAgrupadas = member.rutinasAgrupadas || [];
  const baselineGoal = normalizeMemberDetailGoal(member.objetivo);
  const baselineTemplateId = String(member?.routine?.assignedTemplateId || '').trim();
  const hasChanges =
    objetivo !== baselineGoal ||
    assignedTemplateId !== baselineTemplateId ||
    tarifaHabitual !== member.tarifaHabitual ||
    sexo !== (member.sexo === 'mujer' ? 'mujer' : 'hombre') ||
    notasRecomendacion.trim() !== String(member.notasRecomendacion || '').trim();

  const handleSave = () => {
    if (isSaving || !hasChanges) return;
    setIsSaving(true);
    setTimeout(() => {
      onSavePlanOrGoal({
        id: member.id,
        nombre: member.nombre,
        sexo,
        objetivo,
        assignedTemplateId: assignedTemplateId || null,
        ...normalizeCloudGoalFields(undefined, undefined, objetivo),
        tarifaHabitual,
        notasRecomendacion: notasRecomendacion.trim(),
      });
      setIsSaving(false);
    }, 160);
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-[2px] p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-2xl border border-neutral-200 bg-white shadow-xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-neutral-200 px-6 py-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <SafeImage
              src={member.fotoUrl}
              fallbackLabel={member.nombre}
              className="h-14 w-14 rounded-xl"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-lg font-bold text-neutral-950 truncate">{member.nombre}</h3>
                <span
                  className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                    member.huellaId
                      ? 'bg-neutral-950 text-white'
                      : 'border border-neutral-300 bg-neutral-100 text-neutral-600'
                  }`}
                >
                  {member.huellaId ? 'Huella ✓' : 'Sin huella'}
                </span>
              </div>
              <p className="text-sm text-neutral-600">
                {member.id} · {member.huellaId ? `Huella ${member.huellaId}` : 'Sin huella'} ·{' '}
                {member.telefono || 'Sin teléfono'}
                {member.estaturaCm ? ` · ${member.estaturaCm} cm` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-900 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          {/* Expiry & Total Months Tenure Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3.5">
              <div className="text-xs font-medium text-neutral-500">Vigencia</div>
              <div className="text-base font-bold text-neutral-950 mt-0.5">
                {member.estadoVencimiento === 'vencido'
                  ? `Venció hace ${member.diasVencido}d`
                  : member.diasRestantes === 0
                  ? 'Vence hoy'
                  : `Faltan ${member.diasRestantes} días`}
              </div>
              <div className="font-mono text-xs text-neutral-500 mt-0.5">
                {member.fechaVencimiento}
              </div>
            </div>

            <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3.5">
              <div className="text-xs font-medium text-neutral-500">Antigüedad total</div>
              <div className="text-base font-bold text-neutral-950 mt-0.5">
                Lleva {member.mesesEnGym} {member.mesesEnGym === 1 ? 'mes' : 'meses'}
              </div>
              <div className="text-xs text-neutral-500 mt-0.5">en el gym</div>
            </div>

            <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3.5">
              <div className="text-xs font-medium text-neutral-500">Adeudo</div>
              <div className="font-mono text-lg font-bold text-neutral-950 mt-0.5">
                {member.adeudoMXN > 0 ? formatMXN(member.adeudoMXN) : '$0'}
              </div>
              <div className="text-xs text-neutral-500 mt-0.5">
                {member.adeudoMXN > 0
                  ? 'Renovación pendiente'
                  : isAdmin
                  ? `Pagado hist. ${formatMXN(totalPaidMXN)}`
                  : 'Al día'}
              </div>
            </div>
          </div>

          {/* Indicador para Coach / Admin de días asistiendo sin registrar progreso */}
          {(workoutProgressInfo.daysWithoutProgress >= 1 ||
            workoutProgressInfo.incompleteHistoryDates.length > 0) && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
              <div className="flex items-center gap-2 font-bold">
                <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                <span>
                  {workoutProgressInfo.daysWithoutProgress >= 1
                    ? `${workoutProgressInfo.daysWithoutProgress} ${
                        workoutProgressInfo.daysWithoutProgress === 1 ? 'día' : 'días'
                      } sin registrar progreso`
                    : 'Sesión previa marcada como Incompleta'}
                </span>
              </div>
              <div className="text-[11px] font-semibold text-amber-800">
                Último avance:{' '}
                <strong className="font-mono">
                  {workoutProgressInfo.lastWorkoutCompletedISO || 'Sin registros'}
                </strong>
                {workoutProgressInfo.incompleteHistoryDates.length > 0 &&
                  ` · Incompletas: ${workoutProgressInfo.incompleteHistoryDates.length}`}
              </div>
            </div>
          )}

          {/* Fingerprint Status & 3-Step Capture */}
          <div className="rounded-xl border border-neutral-200 bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-neutral-950">
                <Fingerprint className="h-4 w-4" />
                <span>
                  Estado de Huella:{' '}
                  {member.huellaId ? `Huella ✓ (${member.huellaId})` : 'Sin huella'}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setShowFingerprintCapture((prev) => !prev)}
                className="rounded-xl border border-neutral-950 bg-white px-3 py-1.5 text-xs font-bold text-neutral-950 hover:bg-neutral-950 hover:text-white transition cursor-pointer"
              >
                {showFingerprintCapture
                  ? 'Cerrar lector'
                  : member.huellaId
                  ? 'Actualizar huella'
                  : 'Registrar huella'}
              </button>
            </div>

            {showFingerprintCapture && (
              <FingerprintCaptureBox
                compact
                memberId={member.id}
                value={member.huellaId || ''}
                usbReader={gymConfig?.usbReader}
                existingMembers={(existingMembers || []).filter((m) => m.id !== member.id)}
                theme={theme}
                onProbeUsb={onProbeUsb}
                onChange={(nextId, port, meta) => {
                  if (nextId) {
                    onRegisterFingerprint?.({
                      memberId: member.id,
                      huellaId: nextId,
                      puertoUsb: port,
                      huellaTemplate: meta?.huellaTemplate || '',
                      huellaFpHash: meta?.huellaFpHash || '',
                      huellaFormat: meta?.huellaFormat || '',
                      savedToDb: Boolean(meta?.savedToDb),
                    });
                  }
                }}
              />
            )}
          </div>

          {/* Grouped Routine History (without repeating consecutive months) */}
          <div className="rounded-xl border border-neutral-200 bg-white p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-bold text-neutral-950 flex items-center gap-2">
                <Dumbbell className="h-4 w-4" /> Historial de Rutinas (Agrupado)
              </div>
              <button
                type="button"
                onClick={() => setShowMonthlyRoutineText((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-950 bg-white px-3 py-1.5 text-xs font-bold text-neutral-950 hover:bg-neutral-950 hover:text-white transition cursor-pointer"
              >
                <Copy className="h-3.5 w-3.5" />
                {showMonthlyRoutineText ? 'Ocultar rutina en texto' : 'Copiar / Enviar rutina en texto'}
              </button>
            </div>
            <div className="space-y-2">
              {rutinasAgrupadas.map((r, idx) => (
                <div
                  key={`${r.mesInicio}-${r.mesFin}-${idx}`}
                  className="rounded-lg border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-sm font-medium text-neutral-900"
                >
                  {r.texto}
                </div>
              ))}
            </div>

            {showMonthlyRoutineText && (
              <div className="pt-2 border-t border-neutral-200 space-y-2.5">
                <pre className="whitespace-pre-wrap text-xs text-neutral-800 font-sans bg-neutral-50 rounded-xl p-3 border border-neutral-200 max-h-52 overflow-y-auto">
                  {memberMonthlyText.plainText}
                </pre>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleCopyMemberRoutineText}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-neutral-950 bg-white py-2 px-3 text-xs font-bold text-neutral-950 hover:bg-neutral-950 hover:text-white transition cursor-pointer"
                  >
                    {copiedRoutineText ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedRoutineText ? 'Copiado ✓' : 'Copiar al portapapeles'}
                  </button>
                  <a
                    href={memberMonthlyText.waLink}
                    target="_blank"
                    rel="noreferrer"
                    style={theme.buttonStyle}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl py-2 px-3 text-xs font-bold hover:opacity-90"
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> Enviar por WhatsApp
                  </a>
                </div>
              </div>
            )}
          </div>

          {/* Quick Update Plan & Goal */}
          <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 space-y-3">
            <div className="text-sm font-bold text-neutral-950">
              Cambiar Plan o Rutina / Objetivo
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-neutral-600 mb-1.5">
                  Sexo / Enfoque
                </label>
                <select
                  value={sexo}
                  onChange={(e) => setSexo(e.target.value)}
                  className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2.5 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none"
                >
                  <option value="hombre">Hombre</option>
                  <option value="mujer">Mujer</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-600 mb-1.5">
                  Plan habitual
                </label>
                <select
                  value={tarifaHabitual}
                  onChange={(e) => setTarifaHabitual(e.target.value)}
                  className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2.5 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none"
                >
                  {normalizeMembershipPlans(gymConfig?.membershipPlans, prices).map((pl) => (
                    <option key={pl.id || pl.name} value={pl.name}>
                      {pl.name} · {getPlanDisciplineLabel(pl.discipline, pl.name)} · {pl.duration_days}d ({formatMXN(pl.price)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-600 mb-1.5">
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
                  className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2.5 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none"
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
                  <p className="mt-1 text-[11px] text-neutral-500">
                    Objetivo heredado: {objetivo}
                  </p>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-600 mb-1">
                Nota o recomendación extra para el Portal de Socios (opcional)
              </label>
              <textarea
                rows={2}
                value={notasRecomendacion}
                onChange={(e) => setNotasRecomendacion(e.target.value)}
                maxLength={300}
                placeholder="Ej. Toma 3g de creatina al día y prioriza 9,000 pasos diarios..."
                className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs text-neutral-950 focus:border-neutral-950 focus:outline-none"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={!hasChanges || isSaving}
                onClick={handleSave}
                style={hasChanges && !isSaving ? theme.buttonStyle : undefined}
                className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold disabled:bg-neutral-200 disabled:text-neutral-400 hover:opacity-90 cursor-pointer"
              >
                <Check className="h-4 w-4" />
                {isSaving ? 'Guardando...' : 'Guardar plan / objetivo'}
              </button>
            </div>
          </div>

          {/* Portal Access PIN Management (Admin only) */}
          {isAdmin && (
            <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-bold text-neutral-950 flex items-center gap-2">
                  <KeyRound className="h-4 w-4" /> Acceso al Portal (PIN)
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-neutral-500">PIN actual:</span>
                  <span className="font-mono text-sm font-extrabold tracking-widest rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-neutral-950">
                    {showPinValue ? currentPersistedPin : '••••'}
                  </span>
                  <button
                    type="button"
                    aria-label={showPinValue ? 'Ocultar PIN' : 'Mostrar PIN'}
                    onClick={() => setShowPinValue((prev) => !prev)}
                    className="rounded-lg border border-neutral-300 bg-white p-1.5 text-neutral-700 hover:border-neutral-950 hover:text-neutral-950 cursor-pointer"
                  >
                    {showPinValue ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {pinError && (
                <div className="rounded-lg border border-red-500 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                  {pinError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                    Teléfono / WhatsApp (10 dígitos)
                  </label>
                  <input
                    type="tel"
                    value={phoneDraft}
                    onChange={(e) => {
                      setPinError('');
                      setPhoneDraft(e.target.value);
                    }}
                    placeholder="971 123 4567"
                    className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm font-mono font-semibold text-neutral-950 focus:border-neutral-950 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                    PIN de 4 dígitos
                  </label>
                  <input
                    type={showPinValue ? 'text' : 'password'}
                    inputMode="numeric"
                    maxLength={4}
                    value={pinDraft}
                    onChange={(e) => {
                      setPinError('');
                      setPinDraft(e.target.value.replace(/\D/g, '').slice(0, 4));
                    }}
                    placeholder="••••"
                    className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-base font-mono font-extrabold tracking-widest text-center text-neutral-950 focus:border-neutral-950 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const nextPin = generateRandomPortalPin(pinDraft);
                    setPinDraft(nextPin);
                    setShowPinValue(true);
                    setPinError('');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs font-semibold text-neutral-800 hover:border-neutral-950 cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Generar PIN nuevo
                </button>

                <button
                  type="button"
                  disabled={
                    !/^\d{4}$/.test(pinDraft.trim()) ||
                    (pinDraft.trim() === currentPersistedPin &&
                      normalizarTelefono(phoneDraft) === normalizarTelefono(currentNormalizedPhone))
                  }
                  onClick={handleSavePortalAccess}
                  style={
                    /^\d{4}$/.test(pinDraft.trim()) &&
                    (pinDraft.trim() !== currentPersistedPin ||
                      normalizarTelefono(phoneDraft) !== normalizarTelefono(currentNormalizedPhone))
                      ? theme.buttonStyle
                      : undefined
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold disabled:bg-neutral-200 disabled:text-neutral-400 hover:opacity-90 cursor-pointer"
                >
                  <Check className="h-3.5 w-3.5" />
                  {pinSavedOk ? 'Teléfono y PIN guardados ✓' : 'Guardar PIN / Teléfono'}
                </button>

                <a
                  href={portalAccessWhatsApp.waLink}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-950 bg-white px-3 py-2 text-xs font-bold text-neutral-950 hover:bg-neutral-950 hover:text-white transition"
                >
                  <ExternalLink className="h-3.5 w-3.5" /> Enviar acceso por WhatsApp
                </a>

                <button
                  type="button"
                  onClick={async () => {
                    const txt = portalAccessWhatsApp.message || portalAccessWhatsApp.plainText || '';
                    if (!txt) return;
                    try {
                      await navigator.clipboard.writeText(txt);
                      setCopiedPortalAccess(true);
                      setTimeout(() => setCopiedPortalAccess(false), 2000);
                    } catch {
                      // ignore clipboard restrictions
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs font-bold text-neutral-800 hover:border-neutral-950 transition cursor-pointer"
                >
                  {copiedPortalAccess ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedPortalAccess ? 'Acceso copiado ✓' : 'Copiar acceso (sin abrir WhatsApp)'}
                </button>
              </div>
            </div>
          )}

          {/* Payment History (Admin only - hidden for Trabajador) */}
          {isAdmin && (
            <div className="space-y-2">
              <div className="text-sm font-bold text-neutral-950 flex items-center gap-2">
                <History className="h-4 w-4" /> Historial de Pagos y Renovaciones
              </div>

              {memberRenewals.length === 0 ? (
                <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 text-center text-sm text-neutral-500">
                  Sin renovaciones registradas aún ({member.nuncaRenovo ? 'Nunca renovó' : 'Histórico previo'}).
                </div>
              ) : (
                <div className="divide-y divide-neutral-200 border border-neutral-200 rounded-xl overflow-hidden max-h-48 overflow-y-auto">
                  {memberRenewals.map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between px-4 py-3 bg-white text-sm"
                    >
                      <div>
                        <div className="font-semibold text-neutral-950">{r.tipo}</div>
                        <div className="text-xs text-neutral-500">
                          {r.fecha} · {r.hora} · {r.metodo}
                        </div>
                      </div>
                      <span className="font-mono font-bold text-neutral-950">
                        {formatMXN(r.montoMXN)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Quick Actions */}
        <div className="border-t border-neutral-200 bg-neutral-50 px-6 py-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onEditFullProfile(member)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-4 py-2.5 text-sm font-semibold text-neutral-800 hover:border-neutral-950 cursor-pointer"
            >
              <Pencil className="h-4 w-4" /> Editar foto / datos
            </button>

            {isAdmin && onDeleteMember && (
              !confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-neutral-600 hover:border-neutral-950 hover:text-neutral-950 cursor-pointer"
                >
                  Borrar socio
                </button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onDeleteMember(member.id)}
                    className="rounded-xl bg-neutral-950 px-3.5 py-2.5 text-xs font-bold text-white cursor-pointer"
                  >
                    Confirmar baja
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="rounded-xl border border-neutral-300 bg-white px-3 py-2.5 text-xs font-semibold text-neutral-700 cursor-pointer"
                  >
                    No
                  </button>
                </div>
              )
            )}
          </div>

          <button
            type="button"
            onClick={() => onQuickCharge(member)}
            style={theme.buttonStyle}
            className="inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-sm font-semibold hover:opacity-90 cursor-pointer"
          >
            <CreditCard className="h-4 w-4" /> Cobrar ahora
          </button>
        </div>
      </div>
    </div>
  );
}

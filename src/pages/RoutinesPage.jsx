import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CalendarDays,
  Check,
  Copy,
  Dumbbell,
  ExternalLink,
  FileDown,
  Flame,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Target,
  UserCheck,
  X,
} from 'lucide-react';
import { analyzeWorkoutProgressAndStaleSessions } from '../utils/attendanceUtils';
import {
  EXERCISE_EQUIPMENT_TYPES,
  EXERCISE_GROUPS,
  EXERCISE_GROUP_CALISTHENICS,
  EXERCISE_GROUP_FREE_WEIGHTS,
  EXERCISE_GROUP_MACHINES,
  EXERCISE_MUSCLE_GROUPS,
  ROUTINE_METHODOLOGIES,
  buildGroupedExerciseCatalog,
  buildMethodologyRoutineDays,
  isExerciseEquipmentRecord,
} from '../utils/exerciseCatalog';
import CoachWarmupBanner from '../components/CoachWarmupBanner';
import { normalizeText } from '../utils/memberEnrich';
import {
  buildMonthlyPdfWhatsAppLink,
  buildMonthlyRoutinePdfData,
  buildMonthlyRoutineTextWhatsApp,
  buildWeeklyRoutineTextWhatsApp,
  downloadMonthlyRoutinePdf,
  downloadWeeklyRoutinePdf,
} from '../utils/routinePdf';
import GuidedRoutineBuilder from '../components/GuidedRoutineBuilder';
import MachineFormModal from '../components/MachineFormModal';

const GOALS = ['Hipertrofia', 'Pérdida de grasa', 'Fuerza', 'Acondicionamiento'];
const DAYS_PER_WEEK_OPTIONS = [4, 5, 6];

export default function RoutinesPage({
  machines = [],
  gymExercises = [],
  members = [],
  coaches = [],
  memberRoutines = [],
  accessLogs = [],
  frequencyRequests = [],
  gymConfig,
  theme,
  canEditCoach = true,
  activeUser,
  onSaveMachine,
  onSaveMemberRoutine,
  onResolveFrequencyRequest,
}) {
  const [selectedMemberId, setSelectedMemberId] = useState(members[0]?.id || 'general');
  const [memberSearch, setMemberSearch] = useState('');
  const [viewMode, setViewMode] = useState('auto'); // 'auto' | 'coach_manual' | 'requests' | 'catalog'

  const [selectedMethodologyId, setSelectedMethodologyId] = useState('weider');
  const [goalDraft, setGoalDraft] = useState('Hipertrofia');
  const [daysPerWeekDraft, setDaysPerWeekDraft] = useState(5);
  const [selectedDayIdx, setSelectedDayIdx] = useState(0);
  const [catalogGroupFilter, setCatalogGroupFilter] = useState('Todos');
  const [catalogMuscleFilter, setCatalogMuscleFilter] = useState('Todos');
  const [catalogEquipmentFilter, setCatalogEquipmentFilter] = useState('Todos');

  const [pdfScopeMode, setPdfScopeMode] = useState('weekly');
  const [waPreviewMode, setWaPreviewMode] = useState('weekly');
  const [copiedWa, setCopiedWa] = useState(false);
  const [pdfNotice, setPdfNotice] = useState('');
  const [saveNotice, setSaveNotice] = useState('');
  const [isSavingRoutine, setIsSavingRoutine] = useState(false);
  const [lastSavedRoutine, setLastSavedRoutine] = useState(null);
  const [selectedGeneralTemplateId, setSelectedGeneralTemplateId] = useState('');

  const [editingMachine, setEditingMachine] = useState(null);
  const [showMachineModal, setShowMachineModal] = useState(false);

  const exerciseCatalog = useMemo(
    () => buildGroupedExerciseCatalog(machines, gymExercises),
    [machines, gymExercises]
  );

  const selectedMember = useMemo(
    () => (members || []).find((m) => m.id === selectedMemberId) || null,
    [members, selectedMemberId]
  );

  const memberName = selectedMember ? selectedMember.nombre : 'Rutina General del Gimnasio';

  const generalCloudTemplates = useMemo(
    () =>
      (Array.isArray(memberRoutines) ? memberRoutines : []).filter(
        (r) => r?.is_general && Array.isArray(r.days) && r.days.length > 0
      ),
    [memberRoutines]
  );

  const savedCloudRoutineForMember = useMemo(() => {
    const cleanId = String(selectedMemberId || '');
    if (selectedMember && cleanId && cleanId !== 'general') {
      const personal = (memberRoutines || []).find(
        (r) => !r?.is_general && String(r?.member_id || '') === cleanId
      );
      if (personal) return personal;
    }
    return (memberRoutines || []).find((r) => Boolean(r?.is_general)) || null;
  }, [memberRoutines, selectedMember, selectedMemberId]);

  const [overrideDays, setOverrideDays] = useState(null);

  useEffect(() => {
    if (savedCloudRoutineForMember) {
      const meth =
        ROUTINE_METHODOLOGIES.find(
          (m) =>
            normalizeText(m.name) === normalizeText(savedCloudRoutineForMember.methodology || '') ||
            m.id === savedCloudRoutineForMember.methodology
        ) || ROUTINE_METHODOLOGIES[0];
      setSelectedMethodologyId(meth.id);
      setGoalDraft(savedCloudRoutineForMember.goal || meth.goal || 'Hipertrofia');
      setDaysPerWeekDraft(
        Number(savedCloudRoutineForMember.days_per_week || savedCloudRoutineForMember.days?.length || meth.daysPerWeek) || 5
      );
      setOverrideDays(null);
      setSelectedDayIdx(0);
    }
  }, [selectedMemberId, savedCloudRoutineForMember?.id]);

  const activeMethodology = useMemo(
    () =>
      ROUTINE_METHODOLOGIES.find((m) => m.id === selectedMethodologyId) ||
      ROUTINE_METHODOLOGIES[0],
    [selectedMethodologyId]
  );

  const activeDays = useMemo(() => {
    if (Array.isArray(overrideDays) && overrideDays.length > 0) {
      return overrideDays;
    }
    if (
      savedCloudRoutineForMember &&
      Array.isArray(savedCloudRoutineForMember.days) &&
      savedCloudRoutineForMember.days.length > 0 &&
      normalizeText(savedCloudRoutineForMember.methodology || '') ===
        normalizeText(activeMethodology.name)
    ) {
      return savedCloudRoutineForMember.days.slice(0, daysPerWeekDraft);
    }
    return buildMethodologyRoutineDays({
      methodologyId: activeMethodology.id,
      daysCount: daysPerWeekDraft,
      catalog: exerciseCatalog,
    });
  }, [
    overrideDays,
    savedCloudRoutineForMember,
    activeMethodology,
    daysPerWeekDraft,
    exerciseCatalog,
  ]);

  const currentDayPlan = activeDays[selectedDayIdx] || activeDays[0] || {
    label: 'Día 1',
    focus: 'Entrenamiento general',
    exercises: [],
  };

  const pendingFrequencyRequests = useMemo(
    () =>
      (Array.isArray(frequencyRequests) ? frequencyRequests : []).filter((r) => {
        const st = String(r?.status || r?.estado || 'pendiente').toLowerCase();
        return st === 'pendiente' || st === 'pending';
      }),
    [frequencyRequests]
  );

  const selectedMemberProgress = useMemo(
    () =>
      analyzeWorkoutProgressAndStaleSessions({
        member: selectedMember,
        accessLogs,
      }),
    [selectedMember, accessLogs]
  );

  const filteredMembers = useMemo(() => {
    const q = normalizeText(memberSearch);
    if (!q) return [];
    return (members || [])
      .filter(
        (m) =>
          normalizeText(m.nombre).includes(q) || normalizeText(m.id || '').includes(q)
      )
      .slice(0, 8);
  }, [members, memberSearch]);

  const resolvedCoachNombre =
    savedCloudRoutineForMember?.assigned_by_name ||
    selectedMember?.coachAsignado ||
    gymConfig?.coachPrincipal ||
    (activeUser?.rol === 'Coach' ? activeUser.nombre : 'Osvaldo Sánchez');

  const routinePlanData = useMemo(
    () =>
      buildMonthlyRoutinePdfData({
        machines,
        member: selectedMember || { nombre: memberName, sexo: 'hombre' },
        gymConfig,
        goal: goalDraft,
        methodology: activeMethodology.name,
        level: selectedMember?.nivel || 'Intermedio',
        daysPerWeek: activeDays.length || daysPerWeekDraft,
        coachNombre: resolvedCoachNombre,
        customDays: activeDays,
      }),
    [
      machines,
      selectedMember,
      memberName,
      gymConfig,
      goalDraft,
      activeMethodology.name,
      activeDays,
      daysPerWeekDraft,
      resolvedCoachNombre,
    ]
  );

  const weeklyTextBundle = useMemo(
    () =>
      buildWeeklyRoutineTextWhatsApp({
        planData: routinePlanData,
        member: selectedMember || { nombre: memberName, telefono: '' },
      }),
    [routinePlanData, selectedMember, memberName]
  );

  const monthlyTextBundle = useMemo(
    () =>
      buildMonthlyRoutineTextWhatsApp({
        planData: routinePlanData,
        member: selectedMember || { nombre: memberName, telefono: '' },
      }),
    [routinePlanData, selectedMember, memberName]
  );

  const activeWaText =
    waPreviewMode === 'monthly' ? monthlyTextBundle.plainText : weeklyTextBundle.plainText;
  const activeWaLink =
    waPreviewMode === 'monthly' ? monthlyTextBundle.waLink : weeklyTextBundle.waLink;

  const handleSelectMethodologyTemplate = (tpl) => {
    setSelectedGeneralTemplateId('');
    setSelectedMethodologyId(tpl.id);
    setGoalDraft(tpl.goal);
    setDaysPerWeekDraft(tpl.daysPerWeek);
    setOverrideDays(
      buildMethodologyRoutineDays({
        methodologyId: tpl.id,
        daysCount: tpl.daysPerWeek,
        catalog: exerciseCatalog,
      })
    );
    setSelectedDayIdx(0);
    setSaveNotice('');
  };

  const handleSelectGeneralCloudTemplate = (tpl) => {
    if (!tpl || !Array.isArray(tpl.days) || tpl.days.length === 0) return;
    const normalizedDays = tpl.days.map((d, dIdx) => ({
      ...d,
      dayIndex: Number(d?.dayIndex ?? dIdx + 1) || dIdx + 1,
      label: d?.label || d?.day || `Día ${dIdx + 1}`,
      focus: d?.focus || '',
      exercises: Array.isArray(d?.exercises)
        ? d.exercises.map((ex, eIdx) => ({
            ...ex,
            uid: ex?.uid || `TPL-${dIdx + 1}-${eIdx + 1}-${Date.now().toString(36)}`,
          }))
        : [],
    }));
    setSelectedGeneralTemplateId(String(tpl.id || tpl.title || ''));
    const matchedMeth = ROUTINE_METHODOLOGIES.find(
      (m) =>
        normalizeText(m.name) === normalizeText(tpl.methodology || '') ||
        m.id === tpl.methodology
    );
    if (matchedMeth) {
      setSelectedMethodologyId(matchedMeth.id);
    }
    setGoalDraft(tpl.goal || 'Hipertrofia');
    setDaysPerWeekDraft(normalizedDays.length);
    setOverrideDays(normalizedDays);
    setSelectedDayIdx(0);
    setSaveNotice('');
  };

  const handleChangeDaysCount = (nextDays) => {
    setSelectedGeneralTemplateId('');
    setDaysPerWeekDraft(nextDays);
    setOverrideDays(
      buildMethodologyRoutineDays({
        methodologyId: selectedMethodologyId,
        daysCount: nextDays,
        catalog: exerciseCatalog,
      })
    );
    setSelectedDayIdx(0);
  };

  const handleSaveMethodologyToMemberRoutines = async () => {
    if (!onSaveMemberRoutine || isSavingRoutine) return;
    setIsSavingRoutine(true);
    setSaveNotice('');
    try {
      const isGen = !selectedMember;
      const matchingSavedRoutine = [lastSavedRoutine, savedCloudRoutineForMember].find((r) => {
        if (!r) return false;
        if (isGen) return Boolean(r.is_general);
        return !r.is_general && String(r.member_id || '') === String(selectedMember.id || '');
      });
      const daysConfig = activeDays.map((d, idx) => ({
        dayIndex: idx + 1,
        label: d?.label || `Día ${idx + 1}`,
        focus: d?.focus || '',
        exercises: (d?.exercises || []).map((ex, eIdx) => {
          const restSeconds =
            Number(ex?.rest_seconds ?? ex?.descansoSeg ?? parseInt(String(ex?.rest || '90'), 10)) || 90;
          return {
            ...ex,
            uid: ex?.uid || `EX-${idx + 1}-${eIdx + 1}`,
            rest_seconds: restSeconds,
            rest: `${restSeconds}s`,
          };
        }),
      }));
      const flatExercises = daysConfig.flatMap((d) =>
        (d.exercises || []).map((ex) => ({
          ...ex,
          dayIndex: d.dayIndex,
          dayLabel: d.label,
          dayFocus: d.focus,
        }))
      );
      const assigneeName = activeUser?.nombre || resolvedCoachNombre || 'Admin';
      const res = await onSaveMemberRoutine({
        id: matchingSavedRoutine?.id || '',
        gym_id: gymConfig?.gym_id || 'default',
        is_general: isGen,
        member_id: isGen ? null : selectedMember.id,
        member_name: isGen ? 'General' : String(selectedMember.nombre || selectedMember.name || 'Socio'),
        assigned_by_name: assigneeName,
        coach_name: assigneeName,
        assigned_by_role: activeUser?.rol === 'Coach' ? 'Coach' : 'Admin',
        goal: goalDraft,
        methodology: activeMethodology.name,
        days_per_week: daysConfig.length,
        title: `${activeMethodology.name} (${daysConfig.length} días)`,
        days_config: daysConfig,
        exercises: flatExercises,
      });
      if (res?.ok && res?.routine) {
        setLastSavedRoutine(res.routine);
        setSelectedGeneralTemplateId('');
        setOverrideDays(null);
        const savedMeth = ROUTINE_METHODOLOGIES.find(
          (m) =>
            normalizeText(m.name) === normalizeText(res.routine.methodology || '') ||
            m.id === res.routine.methodology
        );
        if (savedMeth) {
          setSelectedMethodologyId(savedMeth.id);
        }
        if (res.routine.goal) {
          setGoalDraft(res.routine.goal);
        }
        const savedDaysLen = Number(res.routine.days_per_week || res.routine.days?.length);
        if (savedDaysLen > 0) {
          setDaysPerWeekDraft(savedDaysLen);
          setSelectedDayIdx((prevIdx) => Math.min(prevIdx, Math.max(0, savedDaysLen - 1)));
        }
      }
      setSaveNotice(
        res?.message ||
          (res?.ok === false
            ? 'Error guardando rutina en la nube.'
            : `Rutina "${activeMethodology.name}" guardada correctamente.`)
      );
    } catch (err) {
      setSaveNotice(err?.message || 'Error guardando rutina en Supabase.');
    } finally {
      setIsSavingRoutine(false);
    }
  };

  const handleDownloadPdf = () => {
    const isMonthly = pdfScopeMode === 'monthly';
    const { fileName } = isMonthly
      ? downloadMonthlyRoutinePdf(routinePlanData)
      : downloadWeeklyRoutinePdf(routinePlanData);
    setPdfNotice(`PDF ${isMonthly ? 'mensual' : 'semanal'} generado: ${fileName}`);
    return { pdfData: routinePlanData, fileName };
  };

  const handleSendPdfWhatsApp = () => {
    const { fileName } = handleDownloadPdf();
    const { waLink } = buildMonthlyPdfWhatsAppLink({
      member: selectedMember || { nombre: memberName, telefono: '' },
      gymConfig,
    });
    if (typeof window !== 'undefined' && window.open) {
      window.open(waLink, '_blank', 'noopener,noreferrer');
    }
    setPdfNotice(`PDF (${fileName}) descargado. Adjúntalo en WhatsApp.`);
  };

  const handleCopyWhatsAppMessage = async () => {
    try {
      await navigator.clipboard.writeText(activeWaText);
      setCopiedWa(true);
      setTimeout(() => setCopiedWa(false), 1800);
    } catch {
      // Clipboard blocked silently
    }
  };

  const machineActiveMap = useMemo(() => {
    const map = new Map();
    (machines || []).forEach((m) => map.set(String(m.id), m));
    return map;
  }, [machines]);

  const filteredCatalogList = useMemo(() => {
    const baseList =
      catalogGroupFilter === 'Todos'
        ? exerciseCatalog.all
        : exerciseCatalog.byGroup[catalogGroupFilter] || [];
    return baseList.filter((item) => {
      if (catalogMuscleFilter !== 'Todos' && item.muscle_group !== catalogMuscleFilter) {
        return false;
      }
      if (catalogEquipmentFilter !== 'Todos' && item.equipment_type !== catalogEquipmentFilter) {
        return false;
      }
      return true;
    });
  }, [exerciseCatalog, catalogGroupFilter, catalogMuscleFilter, catalogEquipmentFilter]);

  return (
    <div className="w-full max-w-full overflow-x-hidden space-y-5">
      <CoachWarmupBanner />

      {/* Encabezado Compacto y Limpio */}
      <div className="rounded-2xl border border-zinc-200 bg-white text-zinc-900 shadow-sm p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <div>
            <h1 className="text-lg sm:text-xl font-black text-zinc-900">
              Rutinas y Metodologías
            </h1>
            <p className="text-xs text-zinc-600">
              Planes claros con plantillas reales y exportación directa.
            </p>
          </div>

          <div className="relative min-w-[220px] sm:w-64">
            <Search className="h-3.5 w-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={memberSearch}
              onChange={(e) => setMemberSearch(e.target.value)}
              placeholder={`Socio: ${memberName}`}
              className="w-full rounded-xl border border-zinc-300 bg-white pl-8 pr-3 py-1.5 text-xs font-semibold text-zinc-900 placeholder-zinc-400 focus:border-[#E10600] focus:outline-none"
            />
            {memberSearch.trim() !== '' && (
              <div className="absolute left-0 right-0 top-full mt-1 z-30 rounded-xl border border-zinc-200 bg-white divide-y divide-zinc-200 max-h-56 overflow-y-auto shadow-xl">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedMemberId('general');
                    setMemberSearch('');
                  }}
                  className="w-full text-left px-3 py-2 text-xs font-bold text-[#E10600] hover:bg-slate-50 cursor-pointer"
                >
                  Rutina General del Gimnasio
                </button>
                {filteredMembers.length === 0 ? (
                  <div className="px-3 py-2.5 text-xs text-zinc-500">
                    Sin socios para &ldquo;{memberSearch}&rdquo;
                  </div>
                ) : (
                  filteredMembers.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setSelectedMemberId(m.id);
                        setMemberSearch('');
                      }}
                      className="w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 hover:bg-slate-50 cursor-pointer"
                    >
                      <span className="font-semibold text-zinc-900 truncate">{m.nombre}</span>
                      <span className="text-[10px] font-mono text-zinc-500 shrink-0">
                        {m.objetivo || 'Hipertrofia'}
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('auto')}
            className={`whitespace-nowrap rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
              viewMode === 'auto'
                ? 'border-[#E10600] bg-[#E10600] text-white shadow-sm'
                : 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-400 hover:bg-slate-50'
            }`}
          >
            Ver Rutina
          </button>

          {canEditCoach && (
            <button
              type="button"
              onClick={() => setViewMode('coach_manual')}
              className={`whitespace-nowrap rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                viewMode === 'coach_manual'
                  ? 'border-[#E10600] bg-[#E10600] text-white shadow-sm'
                  : 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-400 hover:bg-slate-50'
              }`}
            >
              Constructor Coach + Voz
            </button>
          )}

          <button
            type="button"
            onClick={() => setViewMode(viewMode === 'requests' ? 'auto' : 'requests')}
            className={`whitespace-nowrap inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
              viewMode === 'requests'
                ? 'border-[#E10600] bg-[#E10600] text-white shadow-sm'
                : 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-400 hover:bg-slate-50'
            }`}
          >
            <BellRing className="h-3.5 w-3.5" />
            <span>Solicitudes al Coach</span>
            {pendingFrequencyRequests.length > 0 ? (
              <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#E10600] px-1 font-mono text-[10px] font-extrabold text-white">
                {pendingFrequencyRequests.length}
              </span>
            ) : (
              <span>(0)</span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setViewMode(viewMode === 'catalog' ? 'auto' : 'catalog')}
            className={`whitespace-nowrap rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
              viewMode === 'catalog'
                ? 'border-[#E10600] bg-[#E10600] text-white shadow-sm'
                : 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-400 hover:bg-slate-50'
            }`}
          >
            Catálogo Ejercicios ({exerciseCatalog.all.length})
          </button>
        </div>
      </div>

      {/* Solicitudes abiertas al Coach */}
      {(pendingFrequencyRequests.length > 0 || viewMode === 'requests') && (
        <section className="rounded-2xl border border-amber-200 bg-white p-4 shadow-sm space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs sm:text-sm font-extrabold text-zinc-900 flex items-center gap-1.5">
              <BellRing className="h-4 w-4 text-amber-600" />
              Solicitudes de Rutina al Coach ({pendingFrequencyRequests.length})
            </h2>
            <span className="text-[11px] font-semibold text-amber-700">Portal de Socios /mi-gym</span>
          </div>
          {pendingFrequencyRequests.length === 0 ? (
            <p className="text-xs text-zinc-600 py-1">
              No hay solicitudes pendientes al coach por atender.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {pendingFrequencyRequests.map((req) => {
                const matchedMember = (members || []).find((mb) => mb.id === (req.memberId || req.member_id));
                const phoneDigits = String(
                  req.memberPhone || req.member_phone || matchedMember?.telefono || ''
                ).replace(/\D/g, '');
                const waPhone = phoneDigits.length === 10 ? `52${phoneDigits}` : phoneDigits;
                const reqTypeText =
                  req.request_type || req.requestType || `${req.muscle || 'Rutina'} · Personalizada`;
                const memberDisplayName = req.memberNombre || req.member_name || matchedMember?.nombre || 'Socio';
                const noteText = req.notes || req.nota || '';
                const waMsg = `Hola ${memberDisplayName}, recibimos tu solicitud (${reqTypeText}) en ${
                  gymConfig?.nombreGym || 'BLACK HORSE'
                }. Ya la estamos preparando.`;
                const waHref = `https://wa.me/${waPhone || '5219711160394'}?text=${encodeURIComponent(waMsg)}`;
                return (
                  <div
                    key={req.id}
                    className="rounded-xl border border-amber-200 bg-amber-50/50 p-3 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => {
                          if (matchedMember) setSelectedMemberId(matchedMember.id);
                          setViewMode('coach_manual');
                        }}
                        className="text-xs font-extrabold text-zinc-900 hover:text-[#E10600] text-left cursor-pointer truncate"
                      >
                        {memberDisplayName}
                      </button>
                      <div className="text-[11px] text-zinc-600">
                        <span className="font-mono font-bold text-zinc-900">{reqTypeText}</span>{' '}
                        {noteText ? `· "${noteText}"` : ''}
                      </div>
                    </div>
                    {canEditCoach && (
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <a
                          href={waHref}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 px-2.5 py-1.5 text-[11px] font-bold hover:bg-emerald-100"
                        >
                          <ExternalLink className="h-3 w-3" /> WhatsApp
                        </a>
                        <button
                          type="button"
                          onClick={() => onResolveFrequencyRequest?.(req.id, 'atendida')}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#E10600] text-white px-2.5 py-1.5 text-[11px] font-bold hover:brightness-110 cursor-pointer"
                        >
                          <Check className="h-3 w-3" /> Atendida
                        </button>
                        <button
                          type="button"
                          onClick={() => onResolveFrequencyRequest?.(req.id, 'rechazar')}
                          className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white text-zinc-700 px-2.5 py-1.5 text-[11px] font-bold hover:border-[#E10600] hover:text-[#E10600] cursor-pointer"
                        >
                          <X className="h-3 w-3" /> Rechazar
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {viewMode === 'coach_manual' && canEditCoach ? (
        <GuidedRoutineBuilder
          mode="admin"
          members={members}
          machines={machines}
          gymExercises={gymExercises}
          coaches={coaches}
          activeUser={activeUser}
          memberRoutines={memberRoutines}
          frequencyRequests={frequencyRequests}
          initialMemberId={selectedMember?.id || ''}
          gymId={gymConfig?.gym_id || 'default'}
          theme={theme}
          onSaveMemberRoutine={async (payload, options) => {
            const res = await onSaveMemberRoutine?.(payload, options);
            if (res !== false && res?.ok !== false && payload.member_id) {
              setSelectedMemberId(payload.member_id);
            }
            return res;
          }}
        />
      ) : viewMode === 'auto' ? (
        <div className="space-y-5">
          {/* 5 Plantillas Base Seleccionables en 1 Clic */}
          <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#E10600]" />
                <h2 className="text-sm font-black uppercase tracking-wider text-zinc-900">
                  Plantillas Base en 1 Clic (Metodologías Reales)
                </h2>
              </div>
              <span className="text-xs text-zinc-600">
                Elige una metodología para armar la semana al instante
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
              {ROUTINE_METHODOLOGIES.map((tpl) => {
                const isSelected = !selectedGeneralTemplateId && activeMethodology.id === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => handleSelectMethodologyTemplate(tpl)}
                    className={`text-left rounded-2xl border p-3.5 transition cursor-pointer flex flex-col justify-between gap-2 ${
                      isSelected
                        ? 'border-[#E10600] bg-red-50/60 ring-1 ring-[#E10600]/40'
                        : 'border-zinc-200 bg-slate-50/70 hover:border-zinc-400 hover:bg-white'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-xs font-black text-zinc-900 leading-tight">
                          {tpl.name}
                        </span>
                        {isSelected && (
                          <span className="h-2 w-2 rounded-full bg-[#E10600] shrink-0" />
                        )}
                      </div>
                      <p className="text-[11px] text-zinc-600 mt-1.5 leading-snug">
                        {tpl.description}
                      </p>
                    </div>
                    <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wide pt-1 border-t border-zinc-200">
                      <span className="text-[#E10600]">{tpl.goal}</span>
                      <span className="font-mono text-zinc-600">{tpl.daysPerWeek} días</span>
                    </div>
                  </button>
                );
              })}
            </div>

            {generalCloudTemplates.length > 0 && (
              <div className="pt-3 border-t border-zinc-200 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-zinc-700">
                    Plantillas Guardadas del Gimnasio ({generalCloudTemplates.length})
                  </span>
                  <span className="text-[11px] text-zinc-500">
                    Rutinas generales en Supabase listas para cargar en 1 clic
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                  {generalCloudTemplates.map((tpl, idx) => {
                    const tplKey = String(tpl.id || `${tpl.title || 'tpl'}-${idx}`);
                    const isCloudSelected =
                      Boolean(selectedGeneralTemplateId) && selectedGeneralTemplateId === tplKey;
                    const coachBadge = String(
                      tpl.assigned_by_name || tpl.coach_name || 'Coach'
                    ).trim();
                    return (
                      <button
                        key={tplKey}
                        type="button"
                        onClick={() => handleSelectGeneralCloudTemplate(tpl)}
                        className={`text-left rounded-2xl border p-3.5 transition cursor-pointer flex flex-col justify-between gap-2 ${
                          isCloudSelected
                            ? 'border-[#E10600] bg-red-50/60 ring-1 ring-[#E10600]/40'
                            : 'border-zinc-200 bg-slate-50/70 hover:border-zinc-400 hover:bg-white'
                        }`}
                      >
                        <div>
                          <div className="flex items-start justify-between gap-1.5">
                            <span className="text-xs font-black text-zinc-900 leading-tight">
                              {tpl.title || tpl.methodology || 'Plantilla General'}
                            </span>
                            {isCloudSelected && (
                              <span className="h-2 w-2 rounded-full bg-[#E10600] shrink-0 mt-1" />
                            )}
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center rounded-full border border-zinc-200 bg-white px-2 py-0.5 text-[10px] font-bold text-zinc-700">
                              Coach: {coachBadge}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wide pt-1 border-t border-zinc-200">
                          <span className="text-[#E10600]">{tpl.goal || 'Hipertrofia'}</span>
                          <span className="font-mono text-zinc-600">{tpl.days.length} días</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* Tarjeta Principal Limpia: Socio, Objetivo, Metodología, Días por semana + Exportar PDF / WhatsApp */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            <section className="lg:col-span-7 rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm space-y-4 flex flex-col justify-between">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-50 border border-zinc-200 px-2.5 py-0.5 text-[11px] font-bold text-zinc-700">
                    <UserCheck className="h-3 w-3 text-[#E10600]" />
                    {savedCloudRoutineForMember ? 'Guardada en la nube' : 'Vista previa de rutina'}
                  </span>
                  <h2 className="text-xl font-black text-zinc-900 mt-1.5">
                    {memberName}
                  </h2>
                  {selectedMember && selectedMemberProgress.daysWithoutProgress >= 1 && (
                    <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-800">
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                      <span>
                        {selectedMemberProgress.daysWithoutProgress}{' '}
                        {selectedMemberProgress.daysWithoutProgress === 1 ? 'día' : 'días'} sin registrar progreso
                      </span>
                    </div>
                  )}
                </div>

                {canEditCoach && (
                  <button
                    type="button"
                    disabled={isSavingRoutine}
                    onClick={handleSaveMethodologyToMemberRoutines}
                    className="whitespace-nowrap inline-flex items-center gap-1.5 rounded-xl bg-[#E10600] px-4 py-2 text-xs font-extrabold text-white hover:brightness-110 disabled:opacity-50 transition cursor-pointer shadow-sm"
                  >
                    <Check className="h-3.5 w-3.5" />
                    {isSavingRoutine ? 'Guardando...' : 'Guardar en Rutina del Socio'}
                  </button>
                )}
              </div>

              {/* 4 Campos Claros */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl border border-zinc-200 bg-slate-50 p-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 flex items-center gap-1">
                    <Target className="h-3 w-3 text-[#E10600]" /> Objetivo
                  </div>
                  <select
                    aria-label="Objetivo de la rutina"
                    value={goalDraft}
                    onChange={(e) => setGoalDraft(e.target.value)}
                    className="mt-1 w-full bg-slate-50 text-sm font-black text-zinc-900 focus:outline-none cursor-pointer"
                  >
                    {GOALS.map((g) => (
                      <option key={g} value={g}>{g}</option>
                    ))}
                  </select>
                </div>

                <div className="rounded-xl border border-zinc-200 bg-slate-50 p-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 flex items-center gap-1">
                    <Dumbbell className="h-3 w-3 text-[#E10600]" /> Metodología
                  </div>
                  <div className="mt-1 text-sm font-black text-zinc-900 truncate">
                    {activeMethodology.name}
                  </div>
                  <div className="text-[11px] text-zinc-600 truncate">{activeMethodology.description}</div>
                </div>

                <div className="rounded-xl border border-zinc-200 bg-slate-50 p-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 flex items-center gap-1">
                    <CalendarDays className="h-3 w-3 text-[#E10600]" /> Días por semana
                  </div>
                  <div className="mt-1.5 flex items-center gap-1.5">
                    {DAYS_PER_WEEK_OPTIONS.map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => handleChangeDaysCount(d)}
                        className={`rounded-lg border px-2.5 py-1 font-mono text-xs font-extrabold transition cursor-pointer ${
                          daysPerWeekDraft === d
                            ? 'border-[#E10600] bg-[#E10600] text-white'
                            : 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-400'
                        }`}
                      >
                        {d} días
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-zinc-200 bg-slate-50 p-3 flex flex-col justify-center">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                    Coach responsable
                  </div>
                  <div className="mt-1 text-sm font-black text-zinc-900 truncate">
                    {resolvedCoachNombre}
                  </div>
                </div>
              </div>

              {saveNotice && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700">
                  {saveNotice}
                </div>
              )}
            </section>

            {/* Exportar PDF y Copiar Mensaje Listo para WhatsApp */}
            <section className="lg:col-span-5 rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm space-y-3.5 flex flex-col justify-between">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-black text-zinc-900">
                    Exportar PDF y WhatsApp
                  </h2>
                  <p className="text-xs text-zinc-600">
                    Envía o imprime el resumen completo al instante.
                  </p>
                </div>
                <div className="inline-flex rounded-lg border border-zinc-200 bg-slate-50 p-0.5 text-xs font-bold">
                  {[
                    { id: 'weekly', label: 'Semana' },
                    { id: 'monthly', label: 'Mes' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setPdfScopeMode(opt.id);
                        setWaPreviewMode(opt.id);
                      }}
                      className={`rounded-md px-2.5 py-1 cursor-pointer transition ${
                        pdfScopeMode === opt.id
                          ? 'bg-[#E10600] text-white'
                          : 'text-zinc-600 hover:text-zinc-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <pre className="whitespace-pre-wrap text-xs text-zinc-800 font-sans bg-slate-50 rounded-xl p-3 border border-zinc-200 h-28 overflow-y-auto">
                {activeWaText}
              </pre>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#E10600] py-2.5 px-3 text-xs sm:text-sm font-extrabold text-white hover:brightness-110 transition cursor-pointer"
                >
                  <FileDown className="h-4 w-4 shrink-0" /> Exportar PDF
                </button>
                <button
                  type="button"
                  onClick={handleCopyWhatsAppMessage}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-zinc-200 bg-white py-2.5 px-3 text-xs sm:text-sm font-extrabold text-zinc-900 hover:border-zinc-400 hover:bg-slate-50 transition cursor-pointer"
                >
                  {copiedWa ? <Check className="h-4 w-4 shrink-0" /> : <Copy className="h-4 w-4 shrink-0" />}
                  {copiedWa ? '¡Copiado!' : 'Copiar para WhatsApp'}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <a
                  href={activeWaLink}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 py-2 px-3 text-xs font-bold text-emerald-700 hover:bg-emerald-100 transition"
                >
                  <ExternalLink className="h-3.5 w-3.5" /> Abrir WhatsApp
                </a>
                <button
                  type="button"
                  onClick={handleSendPdfWhatsApp}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-white py-2 px-3 text-xs font-bold text-zinc-800 hover:border-zinc-400 hover:bg-slate-50 transition cursor-pointer"
                >
                  <FileDown className="h-3.5 w-3.5" /> PDF + WhatsApp
                </button>
              </div>

              {pdfNotice && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700">
                  {pdfNotice}
                </div>
              )}
            </section>
          </div>

          {/* Resumen de Ejercicios por Día */}
          <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 pb-3">
              <div>
                <h2 className="text-base font-black text-zinc-900">
                  Resumen de Ejercicios · {currentDayPlan.label}
                </h2>
                <p className="text-xs text-zinc-600">
                  Enfoque: <strong className="text-zinc-900">{currentDayPlan.focus || 'Entrenamiento completo'}</strong> ·{' '}
                  {(currentDayPlan.exercises || []).length} ejercicios
                </p>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {activeDays.map((d, idx) => (
                  <button
                    key={`${d.label}-${idx}`}
                    type="button"
                    onClick={() => setSelectedDayIdx(idx)}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                      idx === selectedDayIdx
                        ? 'border-[#E10600] bg-[#E10600] text-white'
                        : 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-400 hover:bg-slate-50'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>

            {(!currentDayPlan.exercises || currentDayPlan.exercises.length === 0) ? (
              <div className="rounded-xl border border-dashed border-zinc-300 bg-slate-50 p-8 text-center text-sm text-zinc-600">
                No hay ejercicios configurados en este día. Usa una plantilla o edita en Constructor Coach.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {currentDayPlan.exercises.map((ex, idx) => {
                  const linkedMachine = ex.machineId ? machineActiveMap.get(String(ex.machineId)) : null;
                  const inMaintenance = linkedMachine && (linkedMachine.is_active === false || linkedMachine.estado === 'mantenimiento');
                  return (
                    <div
                      key={ex.uid || idx}
                      className="rounded-2xl border border-zinc-200 bg-slate-50 p-4 flex items-start justify-between gap-3"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-50 border border-red-200 font-mono text-sm font-black text-[#E10600]">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="text-sm font-black text-zinc-900 truncate">
                            {ex.name}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1">
                            <span className="rounded-md bg-white border border-zinc-200 px-2 py-0.5 text-[10px] font-bold text-zinc-700">
                              {ex.category || EXERCISE_GROUP_CALISTHENICS}
                            </span>
                            <span className="rounded-md bg-red-50 border border-red-200 px-2 py-0.5 font-mono text-[11px] font-extrabold text-[#E10600]">
                              {ex.series} × {ex.reps}
                            </span>
                            <span className="rounded-md bg-white border border-zinc-200 px-2 py-0.5 font-mono text-[10px] font-bold text-zinc-600">
                              Desc: {ex.rest || '60s'}
                            </span>
                            {inMaintenance && (
                              <span className="rounded-md bg-amber-100 border border-amber-300 px-2 py-0.5 text-[10px] font-extrabold text-amber-800">
                                Equipo en mantenimiento
                              </span>
                            )}
                          </div>
                          {ex.notes && (
                            <p className="text-xs text-zinc-600 mt-1.5">{ex.notes}</p>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      ) : (
        /* Catálogo Filtrado de Ejercicios + Máquinas Reales */
        <section className="rounded-2xl border border-zinc-200 bg-white p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-black text-zinc-900 flex items-center gap-2">
                <Dumbbell className="h-5 w-5 text-[#E10600]" />
                Catálogo de Ejercicios Reales (Sin racks, soportes, tapetes ni espejos)
              </h2>
              <p className="text-xs text-zinc-600 mt-0.5">
                Agrupado en Máquinas ({exerciseCatalog.byGroup[EXERCISE_GROUP_MACHINES].length}), Peso libre ({exerciseCatalog.byGroup[EXERCISE_GROUP_FREE_WEIGHTS].length}) y Calistenia / Sin equipo ({exerciseCatalog.byGroup[EXERCISE_GROUP_CALISTHENICS].length}).
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingMachine(null);
                setShowMachineModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#E10600] px-4 py-2 text-xs font-extrabold text-white hover:brightness-110 cursor-pointer shadow-sm"
            >
              <Plus className="h-4 w-4" /> Agregar equipo
            </button>
          </div>

          <div className="space-y-2.5">
            <div className="flex flex-wrap gap-1.5">
              {['Todos', ...EXERCISE_GROUPS].map((grp) => (
                <button
                  key={grp}
                  type="button"
                  onClick={() => setCatalogGroupFilter(grp)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                    catalogGroupFilter === grp
                      ? 'border-[#E10600] bg-[#E10600] text-white'
                      : 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-400 hover:bg-slate-50'
                  }`}
                >
                  {grp === EXERCISE_GROUP_CALISTHENICS && <Flame className="h-3.5 w-3.5" />}
                  {grp}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {['Todos', ...EXERCISE_MUSCLE_GROUPS].map((mg) => (
                <button
                  key={`cat-mg-${mg}`}
                  type="button"
                  onClick={() => setCatalogMuscleFilter(mg)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                    catalogMuscleFilter === mg
                      ? 'border-[#E10600] bg-[#E10600] text-white'
                      : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400 hover:bg-slate-50'
                  }`}
                >
                  {mg}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold text-zinc-600 mr-1">Equipo:</span>
              {['Todos', ...EXERCISE_EQUIPMENT_TYPES].map((eq) => (
                <button
                  key={`cat-eq-${eq}`}
                  type="button"
                  onClick={() => setCatalogEquipmentFilter(eq)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                    catalogEquipmentFilter === eq
                      ? 'border-amber-500 bg-amber-500 text-zinc-950'
                      : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400 hover:bg-slate-50'
                  }`}
                >
                  {eq}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {filteredCatalogList.map((item) => {
              const rawMachine = item.machineId
                ? (machines || []).find((m) => String(m.id) === String(item.machineId))
                : null;
              return (
                <div
                  key={item.key}
                  className="rounded-xl border border-zinc-200 bg-slate-50 p-4 flex items-start justify-between gap-2"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="text-sm font-black text-zinc-900 truncate">{item.name}</div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-extrabold text-[#E10600]">
                        {item.muscle_group || item.category}
                      </span>
                      <span className="rounded-full border border-zinc-200 bg-white px-2 py-0.5 text-[10px] font-bold text-zinc-700">
                        {item.machine_name || item.equipment_type || item.category}
                      </span>
                    </div>
                    {item.notes && (
                      <div className="text-xs text-zinc-600 line-clamp-2">{item.notes}</div>
                    )}
                  </div>
                  {rawMachine && isExerciseEquipmentRecord(rawMachine) && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingMachine(rawMachine);
                        setShowMachineModal(true);
                      }}
                      className="rounded-lg p-1.5 text-zinc-500 hover:bg-white hover:text-zinc-900 cursor-pointer shrink-0"
                      title="Editar en inventario"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {showMachineModal && (
        <MachineFormModal
          machine={editingMachine}
          machines={machines}
          theme={theme}
          onClose={() => {
            setShowMachineModal(false);
            setEditingMachine(null);
          }}
          onSave={(saved) => {
            onSaveMachine?.(saved);
            setShowMachineModal(false);
            setEditingMachine(null);
          }}
        />
      )}
    </div>
  );
}

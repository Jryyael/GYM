import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRightLeft,
  BellRing,
  Check,
  Clock,
  Copy,
  Dumbbell,
  ExternalLink,
  FileDown,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { DEFAULT_WEEKLY_SPLITS } from '../data/mockData';
import {
  analyzeWorkoutProgressAndStaleSessions,
  buildMemberWeeklySummary,
  normalizeOpeningDays,
} from '../utils/attendanceUtils';
import { normalizeText } from '../utils/memberEnrich';
import {
  DAY_COMBO_PRESETS,
  DAY_MUSCLE_OPTIONS,
  WEEKDAY_LABELS,
  WEEKDAY_ORDER,
  applyTimeSlotSimulation,
  formatGroupsLabel,
  generateSmartRoutine,
  getMachineAlternatives,
  getWeekdayKey,
  resolveDayPlan,
  resolveManualCoachRoutine,
} from '../utils/routineEngine';
import {
  buildMonthlyPdfWhatsAppLink,
  buildMonthlyRoutinePdfData,
  buildMonthlyRoutineTextWhatsApp,
  buildWeeklyRoutineTextWhatsApp,
  downloadMonthlyRoutinePdf,
  downloadWeeklyRoutinePdf,
} from '../utils/routinePdf';
import { resolveLiveTrafficState } from '../utils/trafficMonitor';
import GuidedRoutineBuilder from '../components/GuidedRoutineBuilder';
import MachineFormModal from '../components/MachineFormModal';

const GOALS = ['Hipertrofia', 'Pérdida de peso', 'Fuerza'];
const LEVELS = ['Principiante', 'Intermedio', 'Avanzado'];
const DAYS_PER_WEEK_OPTIONS = [3, 4, 5, 6];

function mapMemberGoalToUi(raw = '') {
  if (!raw) return 'Hipertrofia';
  const low = normalizeText(raw);
  if (low.includes('grasa') || low.includes('peso')) return 'Pérdida de peso';
  if (low.includes('fuerza')) return 'Fuerza';
  return 'Hipertrofia';
}

function mapUiGoalToMemberField(uiGoal) {
  if (uiGoal === 'Pérdida de peso') return 'Pérdida de grasa';
  return uiGoal;
}

function getTrafficBadgeStyle(slotId) {
  if (slotId === 'pico') {
    return 'border-red-300 bg-red-50 text-red-800';
  }
  if (slotId === 'media') {
    return 'border-amber-300 bg-amber-50 text-amber-900';
  }
  return 'border-emerald-300 bg-emerald-50 text-emerald-900';
}

export default function RoutinesPage({
  machines = [],
  members = [],
  coaches = [],
  memberRoutines = [],
  accessLogs = [],
  frequencyRequests = [],
  gymConfig,
  theme,
  timeSlot,
  liveOccupancy,
  canEditCoach = true,
  activeUser,
  onChangeTimeSlot,
  onSaveMachine,
  onDeleteMachine,
  onUpdateMachineOccupancy,
  onSaveMember,
  onSaveGymRoutineTemplate,
  onSaveManualCoachRoutine,
  onSaveMemberRoutine,
  onResolveFrequencyRequest,
}) {
  const todayDayKey = getWeekdayKey();
  const initialGoal = mapMemberGoalToUi(members[0]?.objetivo);
  const initialLevel = members[0]?.nivel || 'Intermedio';
  const initialDays = Number(members[0]?.diasPorSemana) || 5;

  const [selectedMemberId, setSelectedMemberId] = useState(members[0]?.id || 'custom');
  const [memberSearch, setMemberSearch] = useState('');
  const [rotationIndex, setRotationIndex] = useState(0);

  const [confirmedGoal, setConfirmedGoal] = useState(initialGoal);
  const [confirmedLevel, setConfirmedLevel] = useState(initialLevel);
  const [confirmedDaysPerWeek, setConfirmedDaysPerWeek] = useState(initialDays);

  const [draftGoal, setDraftGoal] = useState(initialGoal);
  const [draftLevel, setDraftLevel] = useState(initialLevel);
  const [draftDaysPerWeek, setDraftDaysPerWeek] = useState(initialDays);

  const [selectedDayKey, setSelectedDayKey] = useState(todayDayKey);
  const [customGroupsDraft, setCustomGroupsDraft] = useState(null);
  const [showDayEditor, setShowDayEditor] = useState(false);

  const [manualSwaps, setManualSwaps] = useState({});
  const [openAltUid, setOpenAltUid] = useState(null);
  const [viewMode, setViewMode] = useState('auto'); // 'auto' | 'coach_manual' | 'catalog'
  const [preferAutoSplit, setPreferAutoSplit] = useState(false);
  const [editingMachine, setEditingMachine] = useState(null);
  const [showMachineModal, setShowMachineModal] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isConfirmingChanges, setIsConfirmingChanges] = useState(false);
  const [isSavingSplit, setIsSavingSplit] = useState(false);

  const [pdfScopeMode, setPdfScopeMode] = useState('weekly'); // 'weekly' | 'monthly'
  const [waPreviewMode, setWaPreviewMode] = useState('weekly'); // 'weekly' | 'monthly'
  const [copiedWa, setCopiedWa] = useState(false);
  const [pdfNotice, setPdfNotice] = useState('');
  const [clockNow, setClockNow] = useState(() => new Date());

  // Tick real-time clock every 60s so traffic state & timeline shift automatically
  useEffect(() => {
    const timer = setInterval(() => {
      setClockNow(new Date());
    }, 60000);
    return () => clearInterval(timer);
  }, []);

  const derivedLiveFloorCount = useMemo(() => {
    if (typeof liveOccupancy === 'number' && !Number.isNaN(liveOccupancy)) {
      return Math.max(0, liveOccupancy);
    }
    return (members || []).filter((m) => m.enPiso).length;
  }, [liveOccupancy, members]);

  const liveTraffic = useMemo(
    () =>
      resolveLiveTrafficState({
        accessLogs,
        liveOccupancy: derivedLiveFloorCount,
        maxCapacity: gymConfig?.capacidadMaxima || 120,
        now: clockNow,
      }),
    [accessLogs, derivedLiveFloorCount, gymConfig?.capacidadMaxima, clockNow]
  );

  const effectiveTimeSlot = liveTraffic.slotId || timeSlot || 'media';

  useEffect(() => {
    if (effectiveTimeSlot && timeSlot !== effectiveTimeSlot) {
      onChangeTimeSlot?.(effectiveTimeSlot);
    }
  }, [effectiveTimeSlot, timeSlot, onChangeTimeSlot]);

  const selectedMember = members.find((m) => m.id === selectedMemberId) || members[0] || null;
  const memberName = selectedMember ? selectedMember.nombre : 'Socio General';
  const sexo = selectedMember?.sexo === 'mujer' ? 'mujer' : 'hombre';

  const pendingFrequencyRequests = useMemo(
    () =>
      (Array.isArray(frequencyRequests) ? frequencyRequests : []).filter(
        (r) => String(r?.status || r?.estado || 'pendiente').toLowerCase() === 'pendiente'
      ),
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

  const selectedMemberWeeklySummary = useMemo(() => {
    if (!selectedMember) return null;
    return buildMemberWeeklySummary({
      member: selectedMember,
      accessLogs,
      diasApertura: normalizeOpeningDays(gymConfig?.diasApertura),
    });
  }, [selectedMember, accessLogs, gymConfig?.diasApertura]);

  const weeklyProgressPct = useMemo(() => {
    const targetDays = Math.max(1, Number(confirmedDaysPerWeek) || 5);
    const trainedDays = Number(selectedMemberWeeklySummary?.diasEntrenadosSemana || 0);
    if (trainedDays > 0) {
      return Math.min(100, Math.round((trainedDays / targetDays) * 100));
    }
    const doneExercises = Number(selectedMemberWeeklySummary?.ejerciciosHechosSemana || 0);
    return Math.min(100, Math.round((doneExercises / (targetDays * 4)) * 100));
  }, [confirmedDaysPerWeek, selectedMemberWeeklySummary]);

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

  const hasPendingConfigChanges =
    draftGoal !== confirmedGoal ||
    draftLevel !== confirmedLevel ||
    Number(draftDaysPerWeek) !== Number(confirmedDaysPerWeek);

  const resolvedDayPlan = useMemo(
    () =>
      resolveDayPlan({
        sexo,
        dayKey: selectedDayKey,
        plantillasRutina: gymConfig?.plantillasRutina,
        memberSchedule: selectedMember?.rutinaSemanal,
        customGroups: customGroupsDraft,
        rotationIndex,
      }),
    [
      sexo,
      selectedDayKey,
      gymConfig?.plantillasRutina,
      selectedMember?.rutinaSemanal,
      customGroupsDraft,
      rotationIndex,
    ]
  );

  const fallbackCoachNombre =
    selectedMember?.coachAsignado ||
    gymConfig?.coachPrincipal ||
    (activeUser?.rol === 'Coach' ? activeUser.nombre : 'Coach Principal');

  const routine = useMemo(() => {
    const manualResolved =
      !preferAutoSplit && selectedMember?.rutinaManual
        ? resolveManualCoachRoutine({
            manualRoutine: selectedMember.rutinaManual,
            machines,
            timeSlot: effectiveTimeSlot,
            memberName,
            fallbackCoachNombre,
          })
        : null;

    if (manualResolved) {
      return manualResolved;
    }

    const base = generateSmartRoutine({
      machines,
      timeSlot: effectiveTimeSlot,
      goal: confirmedGoal,
      level: confirmedLevel,
      daysPerWeek: confirmedDaysPerWeek,
      memberName,
      sexo,
      dayKey: selectedDayKey,
      plantillasRutina: gymConfig?.plantillasRutina,
      memberSchedule: selectedMember?.rutinaSemanal,
      customGroups: customGroupsDraft,
      rotationIndex,
      coachNombre: fallbackCoachNombre,
    });

    const simMap = new Map(base.simulatedMachines.map((m) => [m.id, m]));
    const updatedExercises = base.exercises.map((ex) => {
      const swapId = manualSwaps[ex.uid];
      if (swapId && simMap.has(swapId)) {
        const swapped = simMap.get(swapId);
        return {
          ...ex,
          machine: swapped,
          wasManualSwap: true,
        };
      }
      return ex;
    });

    return { ...base, exercises: updatedExercises };
  }, [
    machines,
    effectiveTimeSlot,
    confirmedGoal,
    confirmedLevel,
    confirmedDaysPerWeek,
    memberName,
    sexo,
    selectedDayKey,
    gymConfig?.plantillasRutina,
    selectedMember?.rutinaSemanal,
    selectedMember?.rutinaManual,
    preferAutoSplit,
    fallbackCoachNombre,
    customGroupsDraft,
    rotationIndex,
    manualSwaps,
  ]);

  const weeklyDaysOverview = useMemo(
    () =>
      WEEKDAY_ORDER.slice(0, 6).map((dk) => {
        const plan = resolveDayPlan({
          sexo,
          dayKey: dk,
          plantillasRutina: gymConfig?.plantillasRutina,
          memberSchedule: selectedMember?.rutinaSemanal,
          rotationIndex,
        });
        return {
          dayKey: dk,
          dayLabel: WEEKDAY_LABELS[dk],
          focusLabel: plan.label,
        };
      }),
    [sexo, gymConfig?.plantillasRutina, selectedMember?.rutinaSemanal, rotationIndex]
  );

  const routinePlanData = useMemo(
    () =>
      buildMonthlyRoutinePdfData({
        machines,
        member: selectedMember || { nombre: memberName, sexo },
        gymConfig,
        goal: confirmedGoal,
        level: confirmedLevel,
        daysPerWeek: confirmedDaysPerWeek,
        timeSlot: effectiveTimeSlot,
        rotationIndex,
        coachNombre: routine.coachNombre || fallbackCoachNombre,
      }),
    [
      machines,
      selectedMember,
      memberName,
      sexo,
      gymConfig,
      confirmedGoal,
      confirmedLevel,
      confirmedDaysPerWeek,
      effectiveTimeSlot,
      rotationIndex,
      routine.coachNombre,
      fallbackCoachNombre,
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

  const simulatedCatalog = useMemo(
    () => applyTimeSlotSimulation(machines, effectiveTimeSlot),
    [machines, effectiveTimeSlot]
  );

  const handleSelectMember = (memberObj) => {
    const id = memberObj?.id || 'custom';
    setSelectedMemberId(id);
    setMemberSearch('');
    const nextGoal = mapMemberGoalToUi(memberObj?.objetivo);
    const nextLevel = memberObj?.nivel || 'Intermedio';
    const nextDays = Number(memberObj?.diasPorSemana) || 5;
    setConfirmedGoal(nextGoal);
    setDraftGoal(nextGoal);
    setConfirmedLevel(nextLevel);
    setDraftLevel(nextLevel);
    setConfirmedDaysPerWeek(nextDays);
    setDraftDaysPerWeek(nextDays);
    setRotationIndex(0);
    setCustomGroupsDraft(null);
    setManualSwaps({});
    setOpenAltUid(null);
    setPdfNotice('');
  };

  const handleConfirmMemberChanges = () => {
    if (isConfirmingChanges) return;
    setIsConfirmingChanges(true);
    setConfirmedGoal(draftGoal);
    setConfirmedLevel(draftLevel);
    setConfirmedDaysPerWeek(draftDaysPerWeek);
    setManualSwaps({});
    setOpenAltUid(null);

    setTimeout(() => {
      if (selectedMember && onSaveMember) {
        onSaveMember({
          id: selectedMember.id,
          nombre: selectedMember.nombre,
          sexo,
          objetivo: mapUiGoalToMemberField(draftGoal),
          nivel: draftLevel,
          diasPorSemana: draftDaysPerWeek,
        });
      }
      setIsConfirmingChanges(false);
    }, 160);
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

  const handleRegenerate = () => {
    if (isGenerating) return;
    setIsGenerating(true);
    setCustomGroupsDraft(null);
    setManualSwaps({});
    setOpenAltUid(null);
    setRotationIndex((prev) => (prev + 1) % 3);
    setTimeout(() => setIsGenerating(false), 180);
  };

  const handleToggleMuscleGroup = (group) => {
    const current = resolvedDayPlan.grupos || [];
    const exists = current.includes(group);
    if (exists && current.length <= 1) return;
    const next = exists ? current.filter((g) => g !== group) : [...current, group];
    setCustomGroupsDraft(next);
    setManualSwaps({});
    setOpenAltUid(null);
  };

  const handleSaveForMember = () => {
    if (isSavingSplit || !selectedMember || !onSaveMember) return;
    setIsSavingSplit(true);
    const nextLabel = formatGroupsLabel(resolvedDayPlan.grupos);
    setTimeout(() => {
      onSaveMember({
        id: selectedMember.id,
        nombre: selectedMember.nombre,
        sexo,
        rutinaSemanal: {
          ...(selectedMember.rutinaSemanal || {}),
          [selectedDayKey]: {
            label: nextLabel,
            grupos: resolvedDayPlan.grupos,
          },
        },
      });
      setCustomGroupsDraft(null);
      setIsSavingSplit(false);
    }, 160);
  };

  const handleSaveForGymTemplate = () => {
    if (isSavingSplit || !onSaveGymRoutineTemplate) return;
    setIsSavingSplit(true);
    const nextLabel = formatGroupsLabel(resolvedDayPlan.grupos);
    setTimeout(() => {
      onSaveGymRoutineTemplate({
        sexo,
        dayKey: selectedDayKey,
        grupos: resolvedDayPlan.grupos,
        label: nextLabel,
      });
      setCustomGroupsDraft(null);
      setIsSavingSplit(false);
    }, 160);
  };

  const handleResetDayToDefault = () => {
    setCustomGroupsDraft(null);
    setManualSwaps({});
    if (selectedMember?.rutinaSemanal?.[selectedDayKey] && onSaveMember) {
      const nextSchedule = { ...selectedMember.rutinaSemanal };
      delete nextSchedule[selectedDayKey];
      onSaveMember({
        id: selectedMember.id,
        nombre: selectedMember.nombre,
        sexo,
        rutinaSemanal: Object.keys(nextSchedule).length > 0 ? nextSchedule : null,
      });
    } else if (onSaveGymRoutineTemplate) {
      const base = DEFAULT_WEEKLY_SPLITS[sexo]?.[selectedDayKey];
      if (base) {
        onSaveGymRoutineTemplate({
          sexo,
          dayKey: selectedDayKey,
          grupos: base.grupos,
          label: base.label,
        });
      }
    }
  };

  return (
    <div className="w-full max-w-full overflow-x-hidden space-y-4">
      {/* Compact Top Header Bar (Zero Manual Valle/Media/Pico Buttons) */}
      <div className="rounded-2xl border border-neutral-200 bg-white px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <h1 className="text-lg font-extrabold text-neutral-950">Rutinas</h1>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${getTrafficBadgeStyle(
              effectiveTimeSlot
            )}`}
          >
            <Clock className="h-3 w-3" />
            {liveTraffic.statusLabel} · {liveTraffic.clockLabel}
          </span>

          {/* Quick Socio Search Inline */}
          <div className="relative min-w-[210px] sm:w-64">
            <Search className="h-3.5 w-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={memberSearch}
              onChange={(e) => setMemberSearch(e.target.value)}
              placeholder={`Socio: ${memberName}`}
              className="w-full rounded-xl border border-neutral-300 bg-neutral-50 pl-8 pr-3 py-1.5 text-xs font-semibold text-neutral-950 placeholder-neutral-500 focus:bg-white focus:border-neutral-950 focus:outline-none"
            />
            {memberSearch.trim() !== '' && (
              <div className="absolute left-0 right-0 top-full mt-1 z-30 rounded-xl border border-neutral-200 bg-white divide-y divide-neutral-100 max-h-56 overflow-y-auto shadow-lg">
                {filteredMembers.length === 0 ? (
                  <div className="px-3 py-2.5 text-xs text-neutral-500">
                    Sin coincidencias para &ldquo;{memberSearch}&rdquo;
                  </div>
                ) : (
                  filteredMembers.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => handleSelectMember(m)}
                      className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 hover:bg-neutral-50 cursor-pointer ${
                        m.id === selectedMember?.id ? 'bg-neutral-100 font-bold' : ''
                      }`}
                    >
                      <span className="text-neutral-950 truncate">{m.nombre}</span>
                      <span className="text-[10px] font-mono text-neutral-500 shrink-0">
                        {m.sexo === 'mujer' ? 'Mujer' : 'Hombre'} · {m.objetivo || 'Hipertrofia'}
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
            style={viewMode === 'auto' ? theme?.buttonStyle : undefined}
            className={`whitespace-nowrap rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
              viewMode === 'auto'
                ? 'border-transparent'
                : 'border-neutral-300 bg-white text-neutral-900 hover:border-neutral-950'
            }`}
          >
            Ver Rutina
          </button>

          {canEditCoach && (
            <button
              type="button"
              onClick={() => setViewMode('coach_manual')}
              style={viewMode === 'coach_manual' ? theme?.buttonStyle : undefined}
              className={`whitespace-nowrap rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                viewMode === 'coach_manual'
                  ? 'border-transparent'
                  : 'border-neutral-300 bg-white text-neutral-900 hover:border-neutral-950'
              }`}
            >
              Asignar Rutinas
            </button>
          )}

          <button
            type="button"
            onClick={() => setViewMode(viewMode === 'requests' ? 'auto' : 'requests')}
            style={viewMode === 'requests' ? theme?.buttonStyle : undefined}
            className={`whitespace-nowrap inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
              viewMode === 'requests'
                ? 'border-transparent'
                : 'border-neutral-300 bg-white text-neutral-900 hover:border-neutral-950'
            }`}
          >
            <BellRing className="h-3.5 w-3.5" />
            <span>Solicitudes al Coach</span>
            {pendingFrequencyRequests.length > 0 ? (
              <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 font-mono text-[10px] font-extrabold text-white">
                {pendingFrequencyRequests.length}
              </span>
            ) : (
              <span>(0)</span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setViewMode(viewMode === 'catalog' ? 'auto' : 'catalog')}
            style={viewMode === 'catalog' ? theme?.buttonStyle : undefined}
            className={`whitespace-nowrap rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
              viewMode === 'catalog'
                ? 'border-transparent'
                : 'border-neutral-300 bg-white text-neutral-900 hover:border-neutral-950'
            }`}
          >
            Máquinas ({machines.length})
          </button>
        </div>
      </div>

      {/* Pending F2/F3/F4 Frequency Requests (Only rendered when pending or when tab active) */}
      {(pendingFrequencyRequests.length > 0 || viewMode === 'requests') && (
        <section className="rounded-2xl border border-amber-300 bg-amber-50 p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs sm:text-sm font-extrabold text-neutral-950 flex items-center gap-1.5">
              <BellRing className="h-4 w-4 text-amber-700" />
              Solicitudes de Frecuencia Muscular ({pendingFrequencyRequests.length})
              {pendingFrequencyRequests.length > 0 && (
                <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-600 px-1.5 font-mono text-[11px] font-extrabold text-white">
                  {pendingFrequencyRequests.length}
                </span>
              )}
            </h2>
            <span className="text-[11px] font-semibold text-amber-900">Bandeja del Coach · Portal de Socios</span>
          </div>
          {pendingFrequencyRequests.length === 0 ? (
            <p className="text-xs text-neutral-600 py-2">
              No hay solicitudes pendientes al coach por atender.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {pendingFrequencyRequests.map((req) => {
                const matchedMember = (members || []).find((mb) => mb.id === req.memberId);
                const phoneDigits = String(
                  req.memberPhone || req.member_phone || matchedMember?.telefono || ''
                ).replace(/\D/g, '');
                const waPhone = phoneDigits.length === 10 ? `52${phoneDigits}` : phoneDigits;
                const reqTypeText =
                  req.request_type ||
                  req.requestType ||
                  `${req.muscle || 'Rutina'} · F${req.frequency || 2}`;
                const memberDisplayName = req.memberNombre || req.member_name || matchedMember?.nombre || 'Socio';
                const noteText = req.notes || req.nota || '';
                const waMsg = `Hola ${memberDisplayName}, recibimos tu solicitud (${reqTypeText}) en ${
                  gymConfig?.nombreGym || 'BLACK HORSE'
                }. Ya la estamos atendiendo.`;
                const waHref = waPhone
                  ? `https://wa.me/${waPhone}?text=${encodeURIComponent(waMsg)}`
                  : `https://wa.me/?text=${encodeURIComponent(waMsg)}`;
                return (
                  <div
                    key={req.id}
                    className="rounded-xl border border-amber-200 bg-white p-3 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedMemberId(req.memberId);
                          if (viewMode === 'requests') setViewMode('auto');
                        }}
                        className="text-xs font-extrabold text-neutral-950 hover:underline text-left cursor-pointer truncate"
                      >
                        {memberDisplayName}
                      </button>
                      <div className="text-[11px] text-neutral-600">
                        <span className="font-mono font-bold text-neutral-950">{reqTypeText}</span>{' '}
                        {noteText ? `· "${noteText}"` : ''}
                      </div>
                    </div>
                    {canEditCoach && (
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <a
                          href={waHref}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-700 bg-emerald-50 text-emerald-900 px-2.5 py-1.5 text-[11px] font-bold hover:bg-emerald-100"
                        >
                          <ExternalLink className="h-3 w-3" /> WhatsApp
                        </a>
                        {req.schedulePatch && (
                          <button
                            type="button"
                            onClick={() => onResolveFrequencyRequest?.(req.id, 'aprobar')}
                            className="inline-flex items-center gap-1 rounded-lg bg-neutral-950 text-white px-2.5 py-1.5 text-[11px] font-bold hover:opacity-90 cursor-pointer"
                          >
                            <Check className="h-3 w-3" /> Aprobar y aplicar
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onResolveFrequencyRequest?.(req.id, 'atendida')}
                          className="inline-flex items-center gap-1 rounded-lg border border-neutral-900 bg-white text-neutral-950 px-2.5 py-1.5 text-[11px] font-bold hover:bg-neutral-950 hover:text-white cursor-pointer"
                        >
                          <Check className="h-3 w-3" /> Atendida
                        </button>
                        <button
                          type="button"
                          onClick={() => onResolveFrequencyRequest?.(req.id, 'rechazar')}
                          className="inline-flex items-center gap-1 rounded-lg border border-neutral-300 bg-white text-neutral-800 px-2.5 py-1.5 text-[11px] font-bold hover:border-red-600 hover:text-red-700 cursor-pointer"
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
          coaches={coaches}
          activeUser={activeUser}
          memberRoutines={memberRoutines}
          frequencyRequests={frequencyRequests}
          initialMemberId={selectedMemberId && selectedMemberId !== 'custom' ? selectedMemberId : ''}
          gymId={gymConfig?.gym_id || 'default'}
          theme={theme}
          onSaveMemberRoutine={async (payload, options) => {
            const res = await onSaveMemberRoutine?.(payload, options);
            if (res !== false && res?.ok !== false && payload.member_id) {
              setSelectedMemberId(payload.member_id);
              setPreferAutoSplit(false);
            }
            return res;
          }}
        />
      ) : viewMode === 'auto' ? (
        <div className="space-y-4">
          {/* FILA SUPERIOR — 2 COLUMNAS LIMPIAS Y PROPORCIONALES */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
            {/* COLUMNA IZQUIERDA: Resumen Semanal del Socio (Compacto, Centrado y Poco Texto) */}
            <section className="rounded-2xl border border-neutral-200 bg-white p-5 sm:p-6 flex flex-col justify-between gap-4 text-center h-full">
              <div className="space-y-1.5">
                <div className="flex items-center justify-center gap-2">
                  <span className="rounded-full bg-neutral-100 border border-neutral-200 px-2.5 py-0.5 text-[11px] font-bold text-neutral-700">
                    {sexo === 'mujer' ? 'Mujer' : 'Hombre'}
                  </span>
                  {selectedMemberWeeklySummary?.pesoActualKg !== null &&
                    selectedMemberWeeklySummary?.pesoActualKg !== undefined && (
                      <span className="rounded-full bg-neutral-100 border border-neutral-200 px-2.5 py-0.5 text-[11px] font-mono font-bold text-neutral-700">
                        {selectedMemberWeeklySummary.pesoActualKg} kg
                      </span>
                    )}
                </div>
                <h2 className="text-lg sm:text-xl font-extrabold text-neutral-950 truncate">
                  Resumen Semanal de {memberName}
                </h2>
                {selectedMemberProgress.daysWithoutProgress >= 1 && (
                  <div className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-bold text-amber-900">
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                    <span>
                      {selectedMemberProgress.daysWithoutProgress}{' '}
                      {selectedMemberProgress.daysWithoutProgress === 1 ? 'día' : 'días'} sin registrar progreso
                    </span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 my-auto">
                <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3 flex flex-col items-center justify-center">
                  <div className="font-mono text-2xl sm:text-3xl font-black text-neutral-950">
                    {selectedMemberWeeklySummary?.diasEntrenadosSemana ?? 0}
                    <span className="text-sm font-bold text-neutral-400">
                      /{confirmedDaysPerWeek}
                    </span>
                  </div>
                  <div className="text-[11px] font-bold uppercase tracking-wide text-neutral-500 mt-1">
                    Días entrenados
                  </div>
                </div>

                <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3 flex flex-col items-center justify-center">
                  <div className="text-base sm:text-lg font-black text-neutral-950 leading-tight line-clamp-2">
                    {resolvedDayPlan.label}
                  </div>
                  <div className="text-[11px] font-bold uppercase tracking-wide text-neutral-500 mt-1">
                    Grupo hoy
                  </div>
                </div>

                <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3 flex flex-col items-center justify-center">
                  <div className="font-mono text-2xl sm:text-3xl font-black text-emerald-700">
                    {weeklyProgressPct}%
                  </div>
                  <div className="text-[11px] font-bold uppercase tracking-wide text-neutral-500 mt-1">
                    Progreso semanal
                  </div>
                </div>

                <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3 flex flex-col items-center justify-center">
                  <div className="text-sm sm:text-base font-black text-neutral-950 leading-tight">
                    {confirmedLevel}
                  </div>
                  <div className="text-[11px] font-semibold text-neutral-600 mt-0.5 truncate max-w-full">
                    {confirmedGoal}
                  </div>
                  <div className="text-[10px] font-bold uppercase tracking-wide text-neutral-400 mt-0.5">
                    Nivel / Objetivo
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-center gap-4 text-xs text-neutral-500 pt-1 border-t border-neutral-100">
                <span>
                  Hechos:{' '}
                  <strong className="font-mono text-neutral-950">
                    {selectedMemberWeeklySummary?.ejerciciosHechosSemana ?? 0}
                  </strong>
                </span>
                <span>•</span>
                <span>
                  Faltas:{' '}
                  <strong className="font-mono text-neutral-950">
                    {selectedMemberWeeklySummary?.faltasSemana ?? 0}
                  </strong>
                </span>
                <span>•</span>
                <span>
                  Coach:{' '}
                  <strong className="text-neutral-950">
                    {routine.coachNombre || fallbackCoachNombre}
                  </strong>
                </span>
              </div>
            </section>

            {/* COLUMNA DERECHA: Monitor Dinámico de Afluencia por Horario (6am - 10pm) y Frecuencia */}
            <section className="rounded-2xl border border-neutral-200 bg-white p-5 sm:p-6 flex flex-col justify-between gap-4 h-full">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Activity className="h-4 w-4 text-neutral-950 shrink-0" />
                  <h2 className="text-base sm:text-lg font-extrabold text-neutral-950">
                    Afluencia y Frecuencia
                  </h2>
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold ${getTrafficBadgeStyle(
                      effectiveTimeSlot
                    )}`}
                  >
                    {liveTraffic.statusLabel}
                  </span>
                  <span className="font-mono text-xs font-bold text-neutral-700">
                    {liveTraffic.liveOccupancy}/{liveTraffic.maxCapacity} en piso (
                    {liveTraffic.occupancyPct}%)
                  </span>
                </div>
              </div>

              {/* Mini Línea de Tiempo Visual por Bloques Horarios (6am - 10pm) */}
              <div className="space-y-2 my-auto">
                <div className="flex items-center justify-between text-[11px] font-semibold text-neutral-500">
                  <span>Franjas 6am - 10pm</span>
                  <span>
                    Hora actual:{' '}
                    <strong className="font-mono text-neutral-950">{liveTraffic.clockLabel}</strong>{' '}
                    · Más saturada:{' '}
                    <strong className="font-mono text-red-700">
                      {liveTraffic.peakWindowLabel}
                    </strong>
                  </span>
                </div>

                <div className="grid grid-cols-9 gap-1.5 items-end h-24 rounded-xl border border-neutral-100 bg-neutral-50 px-2.5 pt-3 pb-2">
                  {liveTraffic.blocks.map((blk) => {
                    const barHeight = `${Math.max(16, Math.round(blk.pct))}%`;
                    const barColor = blk.isCurrent
                      ? 'bg-neutral-950'
                      : blk.isPeak
                      ? 'bg-red-500'
                      : blk.pct >= 55
                      ? 'bg-amber-400'
                      : 'bg-emerald-500';
                    return (
                      <div
                        key={blk.hour}
                        className="flex flex-col items-center justify-end h-full gap-1"
                        title={`${blk.fullLabel}: ${blk.pct}% ocupación est. (${blk.count} check-ins)`}
                      >
                        <div className="w-full flex-1 flex items-end justify-center">
                          <div
                            style={{ height: barHeight }}
                            className={`w-full max-w-[20px] rounded-t-md transition-all ${barColor} ${
                              blk.isCurrent ? 'ring-2 ring-offset-1 ring-neutral-950' : ''
                            }`}
                          />
                        </div>
                        <span
                          className={`text-[10px] font-mono leading-none ${
                            blk.isCurrent
                              ? 'font-black text-neutral-950'
                              : blk.isPeak
                              ? 'font-extrabold text-red-700'
                              : 'text-neutral-500'
                          }`}
                        >
                          {blk.shortLabel}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Frecuencia de Asistencia del Socio */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-neutral-100 text-xs">
                <span className="font-bold text-neutral-700">
                  Frecuencia socio:{' '}
                  <strong className="font-mono text-neutral-950">
                    {selectedMemberWeeklySummary?.diasEntrenadosSemana ?? 0} días/sem
                  </strong>
                </span>

                <div className="flex flex-wrap items-center gap-1">
                  {selectedMemberWeeklySummary?.frecuenciaMuscular?.length > 0 ? (
                    selectedMemberWeeklySummary.frecuenciaMuscular.slice(0, 3).map((f) => (
                      <span
                        key={f.grupo}
                        className="rounded-full bg-neutral-950 text-white px-2.5 py-0.5 text-[10px] font-mono font-bold"
                      >
                        {f.etiqueta}
                      </span>
                    ))
                  ) : (
                    <span className="text-[11px] text-neutral-400">
                      {liveTraffic.statusLabel} activo
                    </span>
                  )}
                </div>
              </div>
            </section>
          </div>

          {/* FILA INFERIOR DE ANCHO COMPLETO: RUTINA PDF (SEMANA/MES) + WHATSAPP (SEMANA/MES) */}
          <div className="w-full grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
            {/* IZQUIERDA — Rutina en PDF con selector Semana | Mes */}
            <section className="rounded-2xl border border-neutral-200 bg-white p-5 flex flex-col justify-between gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-extrabold text-neutral-950">Rutina en PDF</h2>
                  <p className="text-xs text-neutral-500">
                    {confirmedDaysPerWeek} días/sem · {confirmedGoal} ({confirmedLevel})
                  </p>
                </div>
                <span className="rounded-lg bg-neutral-100 px-2.5 py-1 text-[11px] font-mono font-bold text-neutral-800">
                  {liveTraffic.statusLabel}
                </span>
              </div>

              {/* Selector limpio de 2 botones: Semana | Mes */}
              <div className="grid grid-cols-2 gap-2 rounded-xl border border-neutral-200 bg-neutral-100 p-1">
                {[
                  { id: 'weekly', label: 'Semana' },
                  { id: 'monthly', label: 'Mes' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPdfScopeMode(opt.id)}
                    style={pdfScopeMode === opt.id ? theme?.buttonStyle : undefined}
                    className={`rounded-lg py-2.5 text-sm font-extrabold transition cursor-pointer ${
                      pdfScopeMode === opt.id
                        ? 'shadow-xs'
                        : 'text-neutral-700 hover:text-neutral-950'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  style={theme?.buttonStyle}
                  className="inline-flex items-center justify-center gap-2 rounded-xl py-3 px-4 text-sm font-extrabold hover:opacity-90 transition cursor-pointer"
                >
                  <FileDown className="h-4 w-4 shrink-0" /> Descargar PDF
                </button>
                <button
                  type="button"
                  onClick={handleSendPdfWhatsApp}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-neutral-300 bg-white py-3 px-4 text-sm font-bold text-neutral-900 hover:border-neutral-950 transition cursor-pointer"
                >
                  <ExternalLink className="h-4 w-4 shrink-0" /> Enviar PDF por WhatsApp
                </button>
              </div>

              {pdfNotice && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900">
                  {pdfNotice}
                </div>
              )}
            </section>

            {/* DERECHA — Mensaje Listo para WhatsApp con selector Semana | Mes */}
            <section className="rounded-2xl border border-neutral-200 bg-white p-5 flex flex-col justify-between gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-extrabold text-neutral-950">
                  Mensaje Listo para WhatsApp
                </h2>
                <div className="inline-flex rounded-lg border border-neutral-200 bg-neutral-100 p-0.5 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => setWaPreviewMode('weekly')}
                    className={`rounded-md px-3 py-1 cursor-pointer transition ${
                      waPreviewMode === 'weekly'
                        ? 'bg-white text-neutral-950 shadow-2xs'
                        : 'text-neutral-600'
                    }`}
                  >
                    Semana
                  </button>
                  <button
                    type="button"
                    onClick={() => setWaPreviewMode('monthly')}
                    className={`rounded-md px-3 py-1 cursor-pointer transition ${
                      waPreviewMode === 'monthly'
                        ? 'bg-white text-neutral-950 shadow-2xs'
                        : 'text-neutral-600'
                    }`}
                  >
                    Mes
                  </button>
                </div>
              </div>

              <pre className="whitespace-pre-wrap text-xs sm:text-sm text-neutral-700 font-sans bg-neutral-50 rounded-xl p-3.5 border border-neutral-200 h-36 overflow-y-auto">
                {activeWaText}
              </pre>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleCopyWhatsAppMessage}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-neutral-950 bg-white py-3 px-4 text-sm font-extrabold text-neutral-950 hover:bg-neutral-950 hover:text-white transition cursor-pointer"
                >
                  {copiedWa ? (
                    <Check className="h-4 w-4 shrink-0" />
                  ) : (
                    <Copy className="h-4 w-4 shrink-0" />
                  )}
                  {copiedWa ? '¡Copiado!' : 'Copiar Mensaje'}
                </button>
                <a
                  href={activeWaLink}
                  target="_blank"
                  rel="noreferrer"
                  style={theme?.buttonStyle}
                  className="inline-flex items-center justify-center gap-2 rounded-xl py-3 px-4 text-sm font-extrabold hover:opacity-90 transition"
                >
                  <ExternalLink className="h-4 w-4" /> Enviar por WhatsApp
                </a>
              </div>
            </section>
          </div>

          {/* Barra Compacta de Configuración y Día */}
          <section className="rounded-2xl border border-neutral-200 bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-2.5">
              <div className="flex flex-wrap items-end gap-2.5">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-neutral-500 mb-1">
                    Objetivo
                  </label>
                  <select
                    value={draftGoal}
                    onChange={(e) => setDraftGoal(e.target.value)}
                    className="rounded-xl border border-neutral-300 bg-white px-3 py-1.5 text-xs font-bold text-neutral-950"
                  >
                    {GOALS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase text-neutral-500 mb-1">
                    Nivel
                  </label>
                  <select
                    value={draftLevel}
                    onChange={(e) => setDraftLevel(e.target.value)}
                    className="rounded-xl border border-neutral-300 bg-white px-3 py-1.5 text-xs font-bold text-neutral-950"
                  >
                    {LEVELS.map((lv) => (
                      <option key={lv} value={lv}>
                        {lv}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase text-neutral-500 mb-1">
                    Frecuencia
                  </label>
                  <select
                    value={draftDaysPerWeek}
                    onChange={(e) => setDraftDaysPerWeek(Number(e.target.value))}
                    className="rounded-xl border border-neutral-300 bg-white px-3 py-1.5 text-xs font-bold text-neutral-950"
                  >
                    {DAYS_PER_WEEK_OPTIONS.map((d) => (
                      <option key={d} value={d}>
                        {d} días/sem
                      </option>
                    ))}
                  </select>
                </div>

                {hasPendingConfigChanges && (
                  <button
                    type="button"
                    disabled={isConfirmingChanges}
                    onClick={handleConfirmMemberChanges}
                    style={theme?.buttonStyle}
                    className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold hover:opacity-90 cursor-pointer"
                  >
                    <Check className="h-3.5 w-3.5" />
                    {isConfirmingChanges ? 'Guardando...' : 'Confirmar cambios'}
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowDayEditor((prev) => !prev)}
                  className="rounded-xl border border-neutral-300 bg-white px-3 py-1.5 text-xs font-bold text-neutral-900 hover:border-neutral-950 cursor-pointer"
                >
                  {showDayEditor ? 'Ocultar grupos' : 'Editar grupos del día'}
                </button>
                <button
                  type="button"
                  disabled={isGenerating}
                  onClick={handleRegenerate}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-950 bg-neutral-950 text-white px-3.5 py-1.5 text-xs font-bold hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isGenerating ? 'animate-spin' : ''}`} />
                  Recalcular
                </button>
              </div>
            </div>

            {showDayEditor && (
              <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-neutral-700">
                    Grupos para {WEEKDAY_LABELS[selectedDayKey]}
                  </span>
                  <select
                    value=""
                    onChange={(e) => {
                      const found = DAY_COMBO_PRESETS.find((p) => p.label === e.target.value);
                      if (found) {
                        setCustomGroupsDraft(found.grupos);
                        setManualSwaps({});
                      }
                    }}
                    className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1 text-xs text-neutral-900"
                  >
                    <option value="">Combo rápido...</option>
                    {DAY_COMBO_PRESETS.map((p) => (
                      <option key={p.label} value={p.label}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {DAY_MUSCLE_OPTIONS.map((grp) => {
                    const active = resolvedDayPlan.grupos.includes(grp);
                    return (
                      <button
                        key={grp}
                        type="button"
                        onClick={() => handleToggleMuscleGroup(grp)}
                        style={active ? theme?.buttonStyle : undefined}
                        className={`rounded-lg border px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                          active
                            ? 'border-transparent'
                            : 'border-neutral-300 bg-white text-neutral-700 hover:border-neutral-950'
                        }`}
                      >
                        {grp}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap gap-2">
                  {selectedMember && (
                    <button
                      type="button"
                      disabled={isSavingSplit}
                      onClick={handleSaveForMember}
                      style={theme?.buttonStyle}
                      className="rounded-lg px-3 py-1.5 text-xs font-bold hover:opacity-90 disabled:opacity-50 cursor-pointer"
                    >
                      Guardar para {selectedMember.nombre.split(' ')[0]}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isSavingSplit}
                    onClick={handleSaveForGymTemplate}
                    className="rounded-lg border border-neutral-950 bg-white px-3 py-1.5 text-xs font-bold text-neutral-950 hover:bg-neutral-950 hover:text-white disabled:opacity-50 cursor-pointer"
                  >
                    Guardar en plantilla ({sexo})
                  </button>
                  <button
                    type="button"
                    onClick={handleResetDayToDefault}
                    className="rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-600 hover:text-neutral-950 cursor-pointer"
                  >
                    Restaurar base
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Detalle de Ejercicios del Día */}
          <section className="space-y-3">
            <div className="rounded-xl border border-neutral-200 bg-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-neutral-600">
              <div className="truncate">
                <span className="font-bold text-neutral-950">
                  {routine.esManualCoach
                    ? `Rutina del Coach: ${routine.titulo}`
                    : `${WEEKDAY_LABELS[selectedDayKey]}: ${resolvedDayPlan.label}`}
                </span>{' '}
                · {liveTraffic.statusLabel}
                {rotationIndex > 0 ? ` · Rotación ${rotationIndex + 1}/3` : ''}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {selectedMember?.rutinaManual && (
                  <button
                    type="button"
                    onClick={() => setPreferAutoSplit((prev) => !prev)}
                    className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1 text-xs font-bold text-neutral-900 hover:border-neutral-950 cursor-pointer"
                  >
                    {preferAutoSplit ? 'Ver rutina Coach' : 'Ver split automático'}
                  </button>
                )}
                <span className="font-mono font-bold text-neutral-900">
                  {routine.summary.totalDurationMin} min
                  {!routine.esManualCoach &&
                    ` (~${routine.summary.estimatedWaitSavedMin} min ahorrados)`}
                </span>
              </div>
            </div>

            {routine.exercises.length === 0 ? (
              <div className="rounded-2xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-500">
                Sin máquinas activas disponibles para {resolvedDayPlan.label}.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {routine.exercises.map((ex) => {
                  const alternatives = getMachineAlternatives(
                    ex.machine,
                    routine.simulatedMachines,
                    2,
                    resolvedDayPlan.grupos
                  );
                  const isOpen = openAltUid === ex.uid;

                  return (
                    <div
                      key={ex.uid}
                      className="rounded-2xl border border-neutral-200 bg-white p-5 space-y-3 shadow-2xs"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-neutral-950 bg-neutral-950 font-mono text-base font-extrabold text-white">
                            {ex.ordenFinal}
                          </span>
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {ex.bloqueLabel && (
                                <span className="inline-block rounded-md bg-neutral-950 px-2 py-0.5 text-[10px] font-bold text-white">
                                  {ex.bloqueLabel}
                                </span>
                              )}
                              {(ex.enMantenimiento ||
                                ex.machine?.is_active === false ||
                                (ex.machine?.estado && ex.machine.estado !== 'activa')) && (
                                <span className="inline-block rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-extrabold text-amber-900">
                                  Equipo en mantenimiento
                                </span>
                              )}
                            </div>
                            <h3 className="text-base font-extrabold text-neutral-950 leading-snug">
                              {ex.machine.nombre}
                            </h3>
                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-semibold text-neutral-600">
                              <span>
                                {ex.series} × {ex.reps}
                              </span>
                              {ex.descansoSeg > 0 && <span>· {ex.descansoSeg}s</span>}
                              <span className="font-mono font-bold rounded-md border border-neutral-200 bg-neutral-50 px-2 py-0.5 text-neutral-800">
                                {ex.machine.ocupacionActual}% uso est.
                              </span>
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => setOpenAltUid(isOpen ? null : ex.uid)}
                          style={isOpen ? theme?.buttonStyle : undefined}
                          className={`shrink-0 inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition cursor-pointer ${
                            isOpen
                              ? 'border-transparent'
                              : 'border-neutral-300 bg-white text-neutral-900 hover:border-neutral-950'
                          }`}
                        >
                          <ArrowRightLeft className="h-3.5 w-3.5" />
                          Máquina ocupada
                        </button>
                      </div>

                      {isOpen && (
                        <div className="pt-2.5 border-t border-neutral-100 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {alternatives.length === 0 ? (
                            <div className="text-xs text-neutral-500 col-span-2">
                              Sin otros aparatos activos disponibles para {resolvedDayPlan.label}.
                            </div>
                          ) : (
                            alternatives.map((alt) => (
                              <button
                                key={alt.id}
                                type="button"
                                onClick={() => {
                                  setManualSwaps((prev) => ({ ...prev, [ex.uid]: alt.id }));
                                  setOpenAltUid(null);
                                }}
                                className="text-left rounded-xl border border-neutral-200 bg-neutral-50 p-3 hover:border-neutral-950 transition cursor-pointer"
                              >
                                <div className="flex items-center justify-between text-xs font-bold text-neutral-950">
                                  <span className="truncate">{alt.nombre}</span>
                                  <span className="font-mono ml-2">{alt.ocupacionActual}%</span>
                                </div>
                                <div className="flex items-center justify-between text-[11px] text-neutral-500 mt-1">
                                  <span>{alt.matchReason}</span>
                                  <span className="inline-flex items-center gap-0.5 font-semibold text-neutral-950">
                                    <Check className="h-3 w-3" /> Elegir
                                  </span>
                                </div>
                              </button>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      ) : (
        /* Machines Inventory */
        <div className="rounded-2xl border border-neutral-200 bg-white p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-neutral-950 flex items-center gap-2">
              <Dumbbell className="h-5 w-5" /> Inventario de Máquinas del Gimnasio
            </h2>
            <button
              type="button"
              onClick={() => {
                setEditingMachine(null);
                setShowMachineModal(true);
              }}
              style={theme?.buttonStyle}
              className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold hover:opacity-90 cursor-pointer"
            >
              <Plus className="h-4 w-4" /> Agregar máquina
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {simulatedCatalog.map((m) => {
              const isAvailable = m.is_active !== false && m.estado !== 'mantenimiento' && m.estado !== 'baja';
              const totalUnits = Number(m.quantity ?? m.unidadesTotales ?? m.unidadesDisponibles ?? 1);
              return (
              <div
                key={m.id}
                className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-base font-bold text-neutral-950">
                      {m.name || m.nombre}
                    </div>
                    <div className="text-xs text-neutral-500">
                      {m.category || m.grupoMuscular} · Cantidad: {totalUnits} ·{' '}
                      {isAvailable ? 'Disponible' : 'En mantenimiento'}
                    </div>
                    {(m.notes || m.notas) && (
                      <div className="text-[11px] text-neutral-500 mt-1 line-clamp-2">
                        {m.notes || m.notas}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        const raw = machines.find((x) => x.id === m.id);
                        setEditingMachine(raw || m);
                        setShowMachineModal(true);
                      }}
                      className="rounded-lg p-1.5 text-neutral-500 hover:bg-white hover:text-neutral-950 cursor-pointer"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      title={isAvailable ? 'Cambiar a En mantenimiento' : 'Marcar como Disponible'}
                      onClick={() => {
                        const raw = machines.find((x) => x.id === m.id) || m;
                        const nextActive = !isAvailable;
                        onSaveMachine?.({
                          ...raw,
                          is_active: nextActive,
                          estado: nextActive ? 'activa' : 'mantenimiento',
                          unidadesDisponibles: nextActive ? Math.max(1, totalUnits) : 0,
                        });
                      }}
                      className={`rounded-lg px-2 py-1 text-[11px] font-semibold cursor-pointer border ${
                        isAvailable
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                          : 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                      }`}
                    >
                      {isAvailable ? 'Disponible' : 'En mantenimiento'}
                    </button>
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-xs text-neutral-600 mb-1">
                    <span>Ocupación estimada</span>
                    <span className="font-mono font-bold text-neutral-950">
                      {m.ocupacionActual}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={m.ocupacionBase}
                    onChange={(e) => onUpdateMachineOccupancy(m.id, Number(e.target.value))}
                    className="w-full accent-neutral-950 cursor-pointer"
                  />
                </div>
              </div>
              );
            })}
          </div>
        </div>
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
            onSaveMachine(saved);
            setShowMachineModal(false);
            setEditingMachine(null);
          }}
        />
      )}
    </div>
  );
}

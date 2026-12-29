import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  BellRing,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Copy,
  Dumbbell,
  ExternalLink,
  FileDown,
  Flame,
  LayoutTemplate,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { analyzeWorkoutProgressAndStaleSessions } from '../utils/attendanceUtils';
import {
  normalizeSupersetGroups,
  resolveSupersetSequenceMeta,
  toggleLinkNextSuperset,
} from '../utils/routineAnalyzer';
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
import { parseRoutineText } from '../utils/routineTextParser';

const GOALS = ['Hipertrofia', 'Pérdida de grasa', 'Fuerza', 'Resistencia', 'Acondicionamiento'];
const TEMPLATE_DAY_FILTERS = ['all', 3, 4, 5, 6];

const INJURY_ZONE_LABELS = {
  shoulder: 'Hombro',
  knee: 'Rodilla',
  lower_back: 'Espalda baja',
  wrist_elbow: 'Muñeca / Codo',
};

function getMemberInitials(name = '') {
  const parts = String(name || 'SG').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'SG';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
}

function parseRestSeconds(ex) {
  const direct = Number(ex?.rest_seconds ?? ex?.descansoSeg);
  if (Number.isFinite(direct) && direct >= 0) return Math.round(direct);
  const parsed = parseInt(String(ex?.rest || ex?.descanso || '90'), 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 90;
}

function cloneRoutineDays(days = []) {
  return (Array.isArray(days) ? days : []).map((d, dIdx) => ({
    ...d,
    dayIndex: Number(d?.dayIndex ?? dIdx + 1) || dIdx + 1,
    label: d?.label || d?.dayLabel || d?.day || `Día ${dIdx + 1}`,
    focus: d?.focus || d?.focusLabel || '',
    exercises: (Array.isArray(d?.exercises) ? d.exercises : []).map((ex, eIdx) => ({
      ...ex,
      uid: ex?.uid || `EX-${dIdx + 1}-${eIdx + 1}-${Date.now().toString(36)}`,
      tempo: String(ex?.tempo || '').trim(),
      dropset: Boolean(ex?.dropset || ex?.drop_set),
    })),
  }));
}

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
  onSaveMember,
  onSaveMemberRoutine,
  onResolveFrequencyRequest,
}) {
  const [selectedMemberId, setSelectedMemberId] = useState(members[0]?.id || 'general');
  const [memberSearch, setMemberSearch] = useState('');
  const [showMemberPicker, setShowMemberPicker] = useState(false);
  const [viewMode, setViewMode] = useState('auto'); // 'auto' | 'coach_manual' | 'requests' | 'catalog'

  const [selectedMethodologyId, setSelectedMethodologyId] = useState('weider');
  const [customMethodologyName, setCustomMethodologyName] = useState('');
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
  const [saveNoticeIsError, setSaveNoticeIsError] = useState(false);
  const [routineToast, setRoutineToast] = useState('');
  const [isSavingRoutine, setIsSavingRoutine] = useState(false);
  const [lastSavedRoutine, setLastSavedRoutine] = useState(null);
  const [selectedGeneralTemplateId, setSelectedGeneralTemplateId] = useState('');
  const [overrideDays, setOverrideDays] = useState(null);

  // Importador directo de rutina pegada de WhatsApp
  const [waImportModalOpen, setWaImportModalOpen] = useState(false);
  const [waImportText, setWaImportText] = useState('');
  const [waImportPreview, setWaImportPreview] = useState(null);
  const [waImportError, setWaImportError] = useState('');

  // Colapsables y Drawers limpios
  const [showWarmupBanner, setShowWarmupBanner] = useState(false);
  const [templatesDrawerOpen, setTemplatesDrawerOpen] = useState(false);
  const [templatesDrawerTab, setTemplatesDrawerTab] = useState('base'); // 'base' | 'saved'
  const [templatesDayFilter, setTemplatesDayFilter] = useState('all');

  // Edición inline de ejercicios, notas y picker rápido
  const [editingCell, setEditingCell] = useState(null); // { uid, field: 'series' | 'reps' | 'rest' }
  const [editingValue, setEditingValue] = useState('');
  const [editingNoteUid, setEditingNoteUid] = useState(null);
  const [editingNoteValue, setEditingNoteValue] = useState('');
  const [quickPickerMode, setQuickPickerMode] = useState(null); // null | { type: 'add' } | { type: 'swap', uid }
  const [quickPickerSearch, setQuickPickerSearch] = useState('');
  const [quickPickerMuscle, setQuickPickerMuscle] = useState('Todos');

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

  const memberName = selectedMember
    ? selectedMember.nombre || selectedMember.name || 'Socio'
    : 'Rutina General del Gimnasio';

  const generalCloudTemplates = useMemo(
    () =>
      (Array.isArray(memberRoutines) ? memberRoutines : []).filter(
        (r) => r?.is_general && Array.isArray(r.days) && r.days.length > 0
      ),
    [memberRoutines]
  );

  const savedCloudRoutineForMember = useMemo(() => {
    const cleanId = String(selectedMemberId || '');
    const mergedList = [
      ...(lastSavedRoutine ? [lastSavedRoutine] : []),
      ...(Array.isArray(memberRoutines) ? memberRoutines : []),
    ];
    if (selectedMember && cleanId && cleanId !== 'general') {
      const personalMatches = mergedList.filter(
        (r) => !r?.is_general && String(r?.member_id || '') === cleanId
      );
      if (personalMatches.length > 0) {
        return personalMatches.sort(
          (a, b) => new Date(b?.updated_at || 0).getTime() - new Date(a?.updated_at || 0).getTime()
        )[0];
      }
    }
    const generalMatches = mergedList.filter((r) => Boolean(r?.is_general));
    if (generalMatches.length > 0) {
      return generalMatches.sort(
        (a, b) => new Date(b?.updated_at || 0).getTime() - new Date(a?.updated_at || 0).getTime()
      )[0];
    }
    return null;
  }, [memberRoutines, lastSavedRoutine, selectedMember, selectedMemberId]);

  useEffect(() => {
    if (savedCloudRoutineForMember) {
      const savedMethRaw = String(savedCloudRoutineForMember.methodology || '').trim();
      const matchedMeth = ROUTINE_METHODOLOGIES.find(
        (m) => normalizeText(m.name) === normalizeText(savedMethRaw) || m.id === savedMethRaw
      );
      if (matchedMeth) {
        setSelectedMethodologyId(matchedMeth.id);
        setCustomMethodologyName('');
      } else {
        setSelectedMethodologyId(ROUTINE_METHODOLOGIES[0].id);
        setCustomMethodologyName(savedMethRaw || savedCloudRoutineForMember.title || 'Personalizada');
      }
      setGoalDraft(
        savedCloudRoutineForMember.goal ||
          selectedMember?.objetivo ||
          matchedMeth?.goal ||
          'Hipertrofia'
      );
      setDaysPerWeekDraft(
        Number(
          savedCloudRoutineForMember.days_per_week ||
            savedCloudRoutineForMember.days?.length ||
            matchedMeth?.daysPerWeek
        ) || 5
      );
      setOverrideDays(null);
      setSelectedGeneralTemplateId('');
      setSelectedDayIdx(0);
      setEditingCell(null);
      setEditingNoteUid(null);
      setSaveNotice('');
      setSaveNoticeIsError(false);
    } else {
      setCustomMethodologyName('');
      setGoalDraft(selectedMember?.objetivo || 'Hipertrofia');
    }
  }, [selectedMemberId, savedCloudRoutineForMember?.id, savedCloudRoutineForMember?.updated_at]);

  useEffect(() => {
    if (!routineToast) return undefined;
    const t = setTimeout(() => setRoutineToast(''), 3200);
    return () => clearTimeout(t);
  }, [routineToast]);

  const activeMethodology = useMemo(
    () =>
      ROUTINE_METHODOLOGIES.find((m) => m.id === selectedMethodologyId) || ROUTINE_METHODOLOGIES[0],
    [selectedMethodologyId]
  );

  const resolvedMethodologyName = customMethodologyName || activeMethodology.name;

  const activeDays = useMemo(() => {
    if (Array.isArray(overrideDays) && overrideDays.length > 0) {
      return overrideDays;
    }
    if (
      savedCloudRoutineForMember &&
      Array.isArray(savedCloudRoutineForMember.days) &&
      savedCloudRoutineForMember.days.length > 0
    ) {
      const savedMeth = normalizeText(savedCloudRoutineForMember.methodology || '');
      const currentMeth = normalizeText(resolvedMethodologyName || '');
      if (
        Boolean(customMethodologyName) ||
        !savedMeth ||
        savedMeth === currentMeth
      ) {
        return savedCloudRoutineForMember.days.slice(0, daysPerWeekDraft);
      }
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
    customMethodologyName,
    resolvedMethodologyName,
    daysPerWeekDraft,
    exerciseCatalog,
  ]);

  const hasUnsavedChanges = useMemo(() => {
    if (Array.isArray(overrideDays) && overrideDays.length > 0) return true;
    if (Boolean(selectedGeneralTemplateId)) return true;
    const baselineGoal = String(
      savedCloudRoutineForMember?.goal || selectedMember?.objetivo || 'Hipertrofia'
    );
    if (String(goalDraft) !== baselineGoal) return true;
    if (savedCloudRoutineForMember) {
      const savedMeth = normalizeText(savedCloudRoutineForMember.methodology || '');
      const currentMeth = normalizeText(resolvedMethodologyName || '');
      if (savedMeth && currentMeth && savedMeth !== currentMeth) return true;
    } else if (
      Boolean(customMethodologyName) ||
      selectedMethodologyId !== ROUTINE_METHODOLOGIES[0].id
    ) {
      return true;
    }
    return false;
  }, [
    overrideDays,
    selectedGeneralTemplateId,
    savedCloudRoutineForMember,
    selectedMember?.objetivo,
    goalDraft,
    resolvedMethodologyName,
    customMethodologyName,
    selectedMethodologyId,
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
    const list = members || [];
    if (!q) return list.slice(0, 12);
    return list
      .filter(
        (m) =>
          normalizeText(m.nombre || m.name || '').includes(q) ||
          normalizeText(m.id || '').includes(q) ||
          normalizeText(m.telefono || '').includes(q)
      )
      .slice(0, 12);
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
        methodology: resolvedMethodologyName,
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
      resolvedMethodologyName,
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

  const filteredBaseTemplates = useMemo(() => {
    if (templatesDayFilter === 'all') return ROUTINE_METHODOLOGIES;
    return ROUTINE_METHODOLOGIES.filter((t) => Number(t.daysPerWeek) === Number(templatesDayFilter));
  }, [templatesDayFilter]);

  const filteredSavedTemplates = useMemo(() => {
    if (templatesDayFilter === 'all') return generalCloudTemplates;
    return generalCloudTemplates.filter(
      (t) => Number(t.days?.length || t.days_per_week || 0) === Number(templatesDayFilter)
    );
  }, [generalCloudTemplates, templatesDayFilter]);

  const quickPickerItems = useMemo(() => {
    const q = normalizeText(quickPickerSearch);
    return (exerciseCatalog.all || []).filter((item) => {
      if (quickPickerMuscle !== 'Todos' && item.muscle_group !== quickPickerMuscle) return false;
      if (!q) return true;
      return normalizeText(
        `${item.name} ${item.muscle_group || ''} ${item.machine_name || ''} ${item.equipment_type || ''}`
      ).includes(q);
    });
  }, [exerciseCatalog.all, quickPickerSearch, quickPickerMuscle]);

  const handleSafeSelectMember = (nextId, targetViewMode = null) => {
    const targetStr = String(nextId || 'general');
    if (targetStr !== String(selectedMemberId)) {
      if (
        hasUnsavedChanges &&
        typeof window !== 'undefined' &&
        !window.confirm(
          'Tienes cambios sin guardar en esta rutina. ¿Deseas descartar los cambios y cambiar de socio?'
        )
      ) {
        return;
      }
      setOverrideDays(null);
      setSelectedGeneralTemplateId('');
      setEditingCell(null);
      setEditingNoteUid(null);
      setSelectedDayIdx(0);
      setSaveNotice('');
      setSelectedMemberId(targetStr);
    }
    setMemberSearch('');
    setShowMemberPicker(false);
    if (targetViewMode) {
      setViewMode(targetViewMode);
    }
  };

  const updateDraftDays = (updater) => {
    setOverrideDays((prev) => {
      const base = Array.isArray(prev) && prev.length > 0 ? cloneRoutineDays(prev) : cloneRoutineDays(activeDays);
      return updater(base);
    });
    setSaveNotice('');
  };

  const handleSelectMethodologyTemplate = (tpl) => {
    setSelectedGeneralTemplateId('');
    setSelectedMethodologyId(tpl.id);
    setCustomMethodologyName('');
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
    setEditingCell(null);
    setEditingNoteUid(null);
    setSaveNotice('');
    setSaveNoticeIsError(false);
    setTemplatesDrawerOpen(false);
    setViewMode('auto');
  };

  const handleSelectGeneralCloudTemplate = (tpl) => {
    if (!tpl || !Array.isArray(tpl.days) || tpl.days.length === 0) return;
    const normalizedDays = cloneRoutineDays(tpl.days);
    setSelectedGeneralTemplateId(String(tpl.id || tpl.title || ''));
    const tplMethRaw = String(tpl.methodology || '').trim();
    const matchedMeth = ROUTINE_METHODOLOGIES.find(
      (m) => normalizeText(m.name) === normalizeText(tplMethRaw) || m.id === tplMethRaw
    );
    if (matchedMeth) {
      setSelectedMethodologyId(matchedMeth.id);
      setCustomMethodologyName('');
    } else {
      setCustomMethodologyName(tplMethRaw || tpl.title || 'Plantilla Personalizada');
    }
    setGoalDraft(tpl.goal || 'Hipertrofia');
    setDaysPerWeekDraft(normalizedDays.length);
    setOverrideDays(normalizedDays);
    setSelectedDayIdx(0);
    setEditingCell(null);
    setEditingNoteUid(null);
    setSaveNotice('');
    setSaveNoticeIsError(false);
    setTemplatesDrawerOpen(false);
    setViewMode('auto');
  };

  const handleDiscardDraft = () => {
    setOverrideDays(null);
    setSelectedGeneralTemplateId('');
    setEditingCell(null);
    setEditingNoteUid(null);
    setSaveNotice('');
    setSaveNoticeIsError(false);
    setSelectedDayIdx(0);
    if (savedCloudRoutineForMember) {
      const savedMethRaw = String(savedCloudRoutineForMember.methodology || '').trim();
      const meth = ROUTINE_METHODOLOGIES.find(
        (m) => normalizeText(m.name) === normalizeText(savedMethRaw) || m.id === savedMethRaw
      );
      if (meth) {
        setSelectedMethodologyId(meth.id);
        setCustomMethodologyName('');
      } else {
        setSelectedMethodologyId(ROUTINE_METHODOLOGIES[0].id);
        setCustomMethodologyName(savedMethRaw || savedCloudRoutineForMember.title || 'Personalizada');
      }
      setGoalDraft(
        savedCloudRoutineForMember.goal || selectedMember?.objetivo || meth?.goal || 'Hipertrofia'
      );
      setDaysPerWeekDraft(
        Number(
          savedCloudRoutineForMember.days_per_week ||
            savedCloudRoutineForMember.days?.length ||
            meth?.daysPerWeek
        ) || 5
      );
    } else {
      setCustomMethodologyName('');
      setGoalDraft(selectedMember?.objetivo || 'Hipertrofia');
    }
  };

  const handleAddDraftDay = () => {
    let nextLen = activeDays.length + 1;
    updateDraftDays((days) => {
      const next = [
        ...days,
        {
          dayIndex: days.length + 1,
          label: `Día ${days.length + 1}`,
          focus: 'Entrenamiento complementario',
          exercises: [],
        },
      ];
      nextLen = next.length;
      return next;
    });
    setDaysPerWeekDraft(nextLen);
    setSelectedDayIdx(nextLen - 1);
  };

  const handleRemoveDraftDay = (idxToRemove) => {
    if (activeDays.length <= 1) return;
    let nextLen = activeDays.length - 1;
    updateDraftDays((days) => {
      const filtered = days
        .filter((_, idx) => idx !== idxToRemove)
        .map((d, idx) => ({ ...d, dayIndex: idx + 1, label: `Día ${idx + 1}` }));
      nextLen = filtered.length;
      return filtered;
    });
    setDaysPerWeekDraft(nextLen);
    setSelectedDayIdx((curr) => Math.max(0, Math.min(curr, nextLen - 1)));
  };

  const handleStartEditCell = (ex, field) => {
    setEditingCell({ uid: ex.uid, field });
    if (field === 'series') {
      setEditingValue(String(ex.series ?? '4'));
    } else if (field === 'reps') {
      setEditingValue(String(ex.reps || '12'));
    } else if (field === 'rest') {
      setEditingValue(String(parseRestSeconds(ex)));
    } else if (field === 'tempo') {
      setEditingValue(String(ex.tempo || ''));
    }
  };

  const handleCommitEditCell = () => {
    if (!editingCell) return;
    const { uid, field } = editingCell;
    const raw = String(editingValue || '').trim();

    updateDraftDays((days) =>
      days.map((d, dIdx) => {
        if (dIdx !== selectedDayIdx) return d;
        return {
          ...d,
          exercises: (d.exercises || []).map((ex) => {
            if (ex.uid !== uid) return ex;
            if (field === 'series') {
              const num = Math.max(1, Math.min(12, Math.round(Number(raw) || Number(ex.series) || 4)));
              return { ...ex, series: num, sets: String(num) };
            }
            if (field === 'reps') {
              // Preserva texto libre (incluyendo formatos biserie/triserie "12 / 12" o "10 VS 12")
              const nextReps = raw || String(ex.reps || '12');
              return { ...ex, reps: nextReps };
            }
            if (field === 'rest') {
              const secs = Math.max(
                0,
                Math.min(300, Math.round(Number(raw.replace(/[^\d]/g, '')) || parseRestSeconds(ex)))
              );
              return { ...ex, rest_seconds: secs, descansoSeg: secs, rest: `${secs}s` };
            }
            if (field === 'tempo') {
              return { ...ex, tempo: raw.slice(0, 32) };
            }
            return ex;
          }),
        };
      })
    );
    setEditingCell(null);
    setEditingValue('');
  };

  const handleToggleExerciseDropset = (uid) => {
    updateDraftDays((days) =>
      days.map((d, dIdx) =>
        dIdx !== selectedDayIdx
          ? d
          : {
              ...d,
              exercises: (d.exercises || []).map((ex) =>
                ex.uid === uid ? { ...ex, dropset: !Boolean(ex.dropset || ex.drop_set) } : ex
              ),
            }
      )
    );
  };

  const handleMoveExerciseOrder = (exIdx, direction) => {
    updateDraftDays((days) =>
      days.map((d, dIdx) => {
        if (dIdx !== selectedDayIdx) return d;
        const list = [...(d.exercises || [])];
        const targetIdx = exIdx + direction;
        if (targetIdx < 0 || targetIdx >= list.length) return d;
        [list[exIdx], list[targetIdx]] = [list[targetIdx], list[exIdx]];
        return { ...d, exercises: normalizeSupersetGroups(list) };
      })
    );
  };

  const handleToggleSupersetWithNext = (exIdx) => {
    updateDraftDays((days) =>
      days.map((d, dIdx) =>
        dIdx !== selectedDayIdx
          ? d
          : { ...d, exercises: toggleLinkNextSuperset(d.exercises || [], exIdx) }
      )
    );
  };

  const handleSaveExerciseNote = (uid) => {
    const cleanNote = String(editingNoteValue || '').trim();
    updateDraftDays((days) =>
      days.map((d, dIdx) =>
        dIdx !== selectedDayIdx
          ? d
          : {
              ...d,
              exercises: (d.exercises || []).map((ex) =>
                ex.uid === uid ? { ...ex, notes: cleanNote, notas: cleanNote } : ex
              ),
            }
      )
    );
    setEditingNoteUid(null);
    setEditingNoteValue('');
  };

  const handleRemoveExerciseFromDay = (uid) => {
    updateDraftDays((days) =>
      days.map((d, dIdx) =>
        dIdx !== selectedDayIdx
          ? d
          : {
              ...d,
              exercises: normalizeSupersetGroups((d.exercises || []).filter((ex) => ex.uid !== uid)),
            }
      )
    );
  };

  const handlePickCatalogExercise = (item) => {
    if (!item || !quickPickerMode) return;
    const equip = String(item.equipment_type || item.category || 'Máquina').trim();
    const muscle = String(item.muscle_group || item.category || 'General').trim();

    if (quickPickerMode.type === 'add') {
      const restSecs = parseInt(String(item.defaultRest || '90'), 10) || 90;
      const nextEx = {
        uid: `EX-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        id: String(item.id || item.machineId || ''),
        sourceType: item.sourceType || (/peso corporal/i.test(equip) ? 'calistenia' : 'machine'),
        machineId: item.machineId || null,
        category: muscle,
        muscle_group: muscle,
        grupoMuscular: muscle,
        equipment_type: equip,
        machine_name: String(item.machine_name || '').trim(),
        name: item.name,
        ejercicio: item.name,
        series: Number(item.defaultSeries) || 4,
        sets: String(item.defaultSeries || '4'),
        reps: String(item.defaultReps || (/cardio/i.test(item.name) ? '15 min' : '10-12')),
        rest_seconds: restSecs,
        descansoSeg: restSecs,
        rest: `${restSecs}s`,
        notes: String(item.notes || '').trim(),
        notas: String(item.notes || '').trim(),
      };
      updateDraftDays((days) =>
        days.map((d, dIdx) =>
          dIdx !== selectedDayIdx ? d : { ...d, exercises: [...(d.exercises || []), nextEx] }
        )
      );
    } else if (quickPickerMode.type === 'swap') {
      updateDraftDays((days) =>
        days.map((d, dIdx) =>
          dIdx !== selectedDayIdx
            ? d
            : {
                ...d,
                exercises: normalizeSupersetGroups(
                  (d.exercises || []).map((ex) => {
                    if (ex.uid !== quickPickerMode.uid) return ex;
                    return {
                      ...ex,
                      id: String(item.id || item.machineId || ex.id || ''),
                      machineId: item.machineId || null,
                      category: muscle,
                      muscle_group: muscle,
                      grupoMuscular: muscle,
                      equipment_type: equip,
                      machine_name: String(item.machine_name || '').trim(),
                      name: item.name,
                      ejercicio: item.name,
                      exercise_name: item.name,
                      methodBadge: '',
                      supersetGroup: null,
                    };
                  })
                ),
              }
        )
      );
    }
    setQuickPickerMode(null);
    setQuickPickerSearch('');
  };

  const handleAnalyzeWaImport = () => {
    const raw = String(waImportText || '').trim();
    if (!raw) {
      setWaImportError('Pega primero el texto de la rutina de WhatsApp.');
      setWaImportPreview(null);
      return;
    }
    const parsed = parseRoutineText(raw, exerciseCatalog.all || []);
    const blocks = Array.isArray(parsed?.blocks) ? parsed.blocks.filter((b) => b?.items?.length > 0) : [];
    if (blocks.length === 0) {
      setWaImportError('No se detectaron ejercicios válidos en el texto pegado.');
      setWaImportPreview(null);
      return;
    }
    setWaImportError('');
    setWaImportPreview(parsed);
  };

  const handleConfirmWaImport = () => {
    const parsed =
      waImportPreview ||
      (String(waImportText || '').trim()
        ? parseRoutineText(waImportText, exerciseCatalog.all || [])
        : null);
    const blocks = Array.isArray(parsed?.blocks) ? parsed.blocks.filter((b) => b?.items?.length > 0) : [];
    if (blocks.length === 0) {
      setWaImportError('No se detectaron ejercicios válidos para cargar.');
      return;
    }
    const globalNotes = Array.isArray(parsed?.notes) ? parsed.notes.filter(Boolean).join(' · ') : '';
    const nextDays = blocks.slice(0, 7).map((blk, dIdx) => ({
      dayIndex: dIdx + 1,
      label: `Día ${dIdx + 1}`,
      focus: String(blk.title || '').trim() || `Día ${dIdx + 1}`,
      exercises: (blk.items || []).map((item, eIdx) => {
        const matchedEx = item?.matchedExercise || null;
        const resolvedName = String(
          matchedEx?.name || item?.matchedName || item?.rawName || 'Ejercicio'
        ).trim();
        const resolvedMuscle = String(
          matchedEx?.muscle_group || matchedEx?.category || 'General'
        ).trim();
        const resolvedEquip = String(
          matchedEx?.equipment_type || matchedEx?.machine_name || 'Libre'
        ).trim();
        const restSecs = Math.max(15, Math.min(300, Number(item?.restSeconds) || 75));
        const cleanSeries = Math.max(1, Math.min(12, Number(item?.series) || 4));
        const noteText = String(item?.techNote || globalNotes || '').trim();
        return {
          uid: `EX-WA-${Date.now().toString(36)}-${dIdx + 1}-${eIdx + 1}`,
          id: String(matchedEx?.id || item?.matchedId || `CUSTOM-WA-${dIdx + 1}-${eIdx + 1}`),
          sourceType: matchedEx ? matchedEx.sourceType || 'machine' : 'custom',
          machineId: matchedEx?.machineId || null,
          category: resolvedMuscle,
          muscle_group: resolvedMuscle,
          grupoMuscular: resolvedMuscle,
          equipment_type: resolvedEquip,
          machine_name: String(matchedEx?.machine_name || '').trim(),
          name: resolvedName,
          ejercicio: resolvedName,
          series: cleanSeries,
          sets: String(cleanSeries),
          reps: String(item?.reps || '10-12'),
          rest_seconds: restSecs,
          descansoSeg: restSecs,
          rest: `${restSecs}s`,
          notes: noteText,
          notas: noteText,
          supersetGroup: item?.supersetGroup || null,
          supersetId: item?.supersetId || null,
          methodBadge: item?.supersetGroup ? `Biserie ${item.supersetGroup}` : '',
        };
      }),
    }));
    setCustomMethodologyName('Rutina WhatsApp');
    setSelectedGeneralTemplateId('');
    setOverrideDays(nextDays);
    setDaysPerWeekDraft(nextDays.length);
    setSelectedDayIdx(0);
    setEditingCell(null);
    setEditingNoteUid(null);
    setSaveNotice('');
    setSaveNoticeIsError(false);
    setWaImportModalOpen(false);
    setWaImportPreview(null);
    setViewMode('auto');
  };

  const handleSaveMethodologyToMemberRoutines = async () => {
    if (!onSaveMemberRoutine || isSavingRoutine) return;
    setIsSavingRoutine(true);
    setSaveNotice('');
    setSaveNoticeIsError(false);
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
        exercises: normalizeSupersetGroups(d?.exercises || []).map((ex, eIdx) => {
          const restSeconds = parseRestSeconds(ex);
          return {
            ...ex,
            uid: ex?.uid || `EX-${idx + 1}-${eIdx + 1}`,
            rest_seconds: restSeconds,
            rest: `${restSeconds}s`,
            tempo: String(ex?.tempo || '').trim(),
            dropset: Boolean(ex?.dropset || ex?.drop_set),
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
      const methToSave = resolvedMethodologyName;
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
        methodology: methToSave,
        days_per_week: daysConfig.length,
        title: `${methToSave} (${daysConfig.length} días)`,
        days_config: daysConfig,
        exercises: flatExercises,
      });
      if (res?.ok && res?.routine) {
        setLastSavedRoutine(res.routine);
        setSelectedGeneralTemplateId('');
        setOverrideDays(null);
        setSaveNoticeIsError(false);
        const savedMethRaw = String(res.routine.methodology || '').trim();
        const savedMeth = ROUTINE_METHODOLOGIES.find(
          (m) => normalizeText(m.name) === normalizeText(savedMethRaw) || m.id === savedMethRaw
        );
        if (savedMeth) {
          setSelectedMethodologyId(savedMeth.id);
          setCustomMethodologyName('');
        } else if (savedMethRaw) {
          setCustomMethodologyName(savedMethRaw);
        }
        if (res.routine.goal) {
          setGoalDraft(res.routine.goal);
        }
        const savedDaysLen = Number(res.routine.days_per_week || res.routine.days?.length);
        if (savedDaysLen > 0) {
          setDaysPerWeekDraft(savedDaysLen);
          setSelectedDayIdx((prevIdx) => Math.min(prevIdx, Math.max(0, savedDaysLen - 1)));
        }
        if (selectedMember?.id && onSaveMember) {
          await onSaveMember({
            id: selectedMember.id,
            objetivo: res.routine.goal || goalDraft,
          });
        }
        setRoutineToast('Rutina actualizada en tiempo real');
        setSaveNotice(res?.message || `Rutina "${methToSave}" guardada correctamente.`);
      } else {
        setSaveNoticeIsError(true);
        setSaveNotice(res?.message || 'Error guardando rutina en la nube.');
      }
    } catch (err) {
      setSaveNoticeIsError(true);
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

  const memberInjuryLabel =
    selectedMember?.injury_zone && selectedMember.injury_zone !== 'none'
      ? INJURY_ZONE_LABELS[selectedMember.injury_zone] || selectedMember.injury_zone
      : '';

  return (
    <div className="w-full max-w-full overflow-x-hidden space-y-4 pb-8">
      {/* Header compacto (1 fila) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-xl sm:text-2xl font-black tracking-tight text-zinc-900">Rutinas</h1>
          {isSavingRoutine ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-extrabold text-blue-700">
              <span className="h-1.5 w-1.5 rounded-full bg-blue-600 animate-pulse" />
              Enviando...
            </span>
          ) : hasUnsavedChanges ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-800">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
              Borrador
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-700">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              En vivo
            </span>
          )}

          <button
            type="button"
            onClick={() => setShowWarmupBanner((v) => !v)}
            className="inline-flex items-center gap-1 rounded-full border border-zinc-200 bg-white px-2.5 py-0.5 text-[11px] font-bold text-zinc-600 hover:border-zinc-400 hover:text-zinc-900 transition cursor-pointer"
          >
            <Flame className="h-3 w-3 text-[#E10600]" />
            <span>Aviso de calentamiento</span>
            <ChevronDown className={`h-3 w-3 transition ${showWarmupBanner ? 'rotate-180' : ''}`} />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setViewMode(viewMode === 'requests' ? 'auto' : 'requests')}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition cursor-pointer ${
              viewMode === 'requests'
                ? 'border-[#E10600] bg-[#E10600] text-white shadow-xs'
                : 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-400'
            }`}
          >
            {pendingFrequencyRequests.length > 0 && (
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-500 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-[#E10600]" />
              </span>
            )}
            <BellRing className="h-3.5 w-3.5" />
            <span>Solicitudes ({pendingFrequencyRequests.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setViewMode(viewMode === 'catalog' ? 'auto' : 'catalog')}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition cursor-pointer ${
              viewMode === 'catalog'
                ? 'border-[#E10600] bg-[#E10600] text-white shadow-xs'
                : 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-400'
            }`}
          >
            <Dumbbell className="h-3.5 w-3.5" />
            <span>Ejercicios</span>
          </button>

          {canEditCoach && (
            <button
              type="button"
              onClick={() => {
                setWaImportError('');
                setWaImportModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-extrabold text-emerald-800 hover:bg-emerald-100 transition cursor-pointer shadow-xs"
            >
              <ClipboardPaste className="h-3.5 w-3.5" />
              <span>Pegar rutina (WhatsApp)</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setTemplatesDrawerOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-950 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-[#E10600] transition cursor-pointer shadow-xs"
          >
            <LayoutTemplate className="h-3.5 w-3.5" />
            <span>Plantillas</span>
          </button>
        </div>
      </div>

      {/* Aviso de calentamiento colapsado por defecto */}
      {showWarmupBanner && <CoachWarmupBanner />}

      {/* Barra del Socio Activo (tarjeta blanca limpia) */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3.5 min-w-0">
            {(() => {
              const memberPhoto =
                selectedMember?.photo_url || selectedMember?.fotoUrl || selectedMember?.foto || '';
              return memberPhoto ? (
                <img
                  src={memberPhoto}
                  alt={memberName}
                  className="h-14 w-14 sm:h-16 sm:w-16 rounded-2xl object-cover border border-zinc-200 shadow-xs shrink-0"
                />
              ) : (
                <div className="h-14 w-14 sm:h-16 sm:w-16 rounded-2xl bg-zinc-900 text-white font-black text-sm flex items-center justify-center border border-zinc-200 shrink-0">
                  {getMemberInitials(memberName)}
                </div>
              );
            })()}

            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-black text-zinc-950 truncate">
                  {memberName}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowMemberPicker((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-zinc-700 hover:border-zinc-400 hover:text-zinc-950 cursor-pointer"
                >
                  <Search className="h-3 w-3" />
                  <span>Cambiar</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  aria-label="Objetivo de la rutina"
                  value={goalDraft}
                  onChange={(e) => setGoalDraft(e.target.value)}
                  className="rounded-full border border-zinc-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-bold text-zinc-800 focus:border-[#E10600] focus:outline-none cursor-pointer"
                >
                  {GOALS.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>

                {selectedMember && (
                  <span className="rounded-full border border-zinc-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-bold text-zinc-700">
                    Nivel:{' '}
                    {selectedMember.experience_level === 'beginner'
                      ? 'Principiante'
                      : selectedMember.experience_level === 'advanced'
                      ? 'Avanzado'
                      : selectedMember.nivel || 'Intermedio'}
                  </span>
                )}

                <span className="rounded-full border border-zinc-200 bg-white px-2.5 py-0.5 text-[11px] font-bold text-zinc-600">
                  {resolvedMethodologyName} · {activeDays.length}{' '}
                  {activeDays.length === 1 ? 'día' : 'días'}
                </span>

                {memberInjuryLabel && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-orange-200 bg-orange-50 px-2.5 py-0.5 text-[11px] font-extrabold text-orange-800">
                    <AlertTriangle className="h-3 w-3 text-orange-600" />
                    Lesión: {memberInjuryLabel}
                  </span>
                )}

                {selectedMember && selectedMemberProgress.daysWithoutProgress >= 1 && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                    {selectedMemberProgress.daysWithoutProgress}{' '}
                    {selectedMemberProgress.daysWithoutProgress === 1 ? 'día' : 'días'} sin progreso
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('auto')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition cursor-pointer ${
                viewMode === 'auto'
                  ? 'bg-zinc-950 text-white shadow-xs'
                  : 'border border-zinc-200 bg-white text-zinc-800 hover:border-zinc-400'
              }`}
            >
              <Dumbbell className="h-3.5 w-3.5" />
              <span>Rutina</span>
            </button>

            {canEditCoach && (
              <button
                type="button"
                onClick={() => setViewMode('coach_manual')}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition cursor-pointer ${
                  viewMode === 'coach_manual'
                    ? 'bg-indigo-700 text-white shadow-xs ring-2 ring-indigo-300'
                    : 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-xs'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Crear con IA</span>
              </button>
            )}

            <div className="inline-flex items-center rounded-xl border border-zinc-200 bg-white overflow-hidden">
              <button
                type="button"
                onClick={handleDownloadPdf}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-extrabold text-zinc-800 hover:bg-slate-50 transition cursor-pointer"
              >
                <FileDown className="h-3.5 w-3.5" />
                <span>PDF</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = pdfScopeMode === 'weekly' ? 'monthly' : 'weekly';
                  setPdfScopeMode(next);
                  setWaPreviewMode(next);
                }}
                title="Alternar PDF/WhatsApp Semanal o Mensual"
                className="border-l border-zinc-200 bg-slate-50 px-2 py-2 text-[10px] font-black uppercase text-zinc-600 hover:text-zinc-950 cursor-pointer"
              >
                {pdfScopeMode === 'weekly' ? 'Sem' : 'Mes'}
              </button>
            </div>

            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={handleSendPdfWhatsApp}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-extrabold text-emerald-800 hover:bg-emerald-100 transition cursor-pointer"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>WhatsApp</span>
              </button>
              <button
                type="button"
                onClick={handleCopyWhatsAppMessage}
                title="Copiar texto de rutina para WhatsApp"
                className="inline-flex items-center gap-1 rounded-xl border border-zinc-200 bg-white px-2.5 py-2 text-[11px] font-bold text-zinc-600 hover:border-zinc-400 hover:text-zinc-950 transition cursor-pointer"
              >
                {copiedWa ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                <span className="hidden sm:inline">{copiedWa ? 'Copiado' : 'Copiar'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Buscador rápido desplegable al picar "Cambiar" */}
        {showMemberPicker && (
          <div className="pt-2 border-t border-zinc-200 space-y-2">
            <div className="relative max-w-md">
              <Search className="h-3.5 w-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                autoFocus
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder="Buscar socio por nombre, ID o teléfono..."
                className="w-full rounded-xl border border-zinc-300 bg-white pl-8 pr-8 py-2 text-xs font-semibold text-zinc-900 placeholder-zinc-400 focus:border-[#E10600] focus:outline-none"
              />
              {memberSearch && (
                <button
                  type="button"
                  onClick={() => setMemberSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
              <button
                type="button"
                onClick={() => handleSafeSelectMember('general')}
                className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  !selectedMember
                    ? 'border-[#E10600] bg-[#E10600] text-white'
                    : 'border-zinc-200 bg-slate-50 text-[#E10600] hover:border-[#E10600]'
                }`}
              >
                Rutina General del Gimnasio
              </button>
              {filteredMembers.map((m) => {
                const isSel = selectedMember?.id === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleSafeSelectMember(m.id)}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                      isSel
                        ? 'border-zinc-950 bg-zinc-950 text-white'
                        : 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-400 hover:bg-slate-50'
                    }`}
                  >
                    {m.nombre || m.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {(pdfNotice || (saveNotice && !routineToast)) && (
          <div
            className={`rounded-xl border px-3 py-2 text-xs font-bold flex items-center justify-between gap-2 ${
              !pdfNotice && saveNoticeIsError
                ? 'border-red-200 bg-red-50 text-red-700'
                : 'border-emerald-200 bg-emerald-50 text-emerald-800'
            }`}
          >
            <span>{pdfNotice || saveNotice}</span>
            <button
              type="button"
              onClick={() => {
                setPdfNotice('');
                setSaveNotice('');
                setSaveNoticeIsError(false);
              }}
              className={
                !pdfNotice && saveNoticeIsError
                  ? 'text-red-600 hover:text-red-900 cursor-pointer'
                  : 'text-emerald-700 hover:text-emerald-950 cursor-pointer'
              }
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </section>

      {/* Solicitudes abiertas al Coach */}
      {(viewMode === 'requests' || (viewMode !== 'auto' && viewMode !== 'coach_manual' && viewMode !== 'catalog')) && (
        <section className="rounded-2xl border border-amber-200 bg-white p-4 sm:p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-extrabold text-zinc-900 flex items-center gap-1.5">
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
                const matchedMember = (members || []).find(
                  (mb) => mb.id === (req.memberId || req.member_id)
                );
                const phoneDigits = String(
                  req.memberPhone || req.member_phone || matchedMember?.telefono || ''
                ).replace(/\D/g, '');
                const waPhone = phoneDigits.length === 10 ? `52${phoneDigits}` : phoneDigits;
                const reqTypeText =
                  req.request_type || req.requestType || `${req.muscle || 'Rutina'} · Personalizada`;
                const memberDisplayName =
                  req.memberNombre || req.member_name || matchedMember?.nombre || 'Socio';
                const noteText = req.notes || req.nota || '';
                const waMsg = `Hola ${memberDisplayName}, recibimos tu solicitud (${reqTypeText}) en ${
                  gymConfig?.nombreGym || 'BLACK HORSE'
                }. Ya la estamos preparando.`;
                const waHref = `https://wa.me/${waPhone || '5219711160394'}?text=${encodeURIComponent(
                  waMsg
                )}`;
                return (
                  <div
                    key={req.id}
                    className="rounded-xl border border-amber-200 bg-amber-50/50 p-3 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => {
                          if (matchedMember) {
                            handleSafeSelectMember(matchedMember.id, 'coach_manual');
                          } else {
                            setViewMode('coach_manual');
                          }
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
              setRoutineToast('Rutina actualizada en tiempo real');
            }
            return res;
          }}
        />
      ) : viewMode === 'auto' ? (
        <div className="space-y-4">
          {/* Pestañas de Días */}
          <div className="flex flex-wrap items-center gap-2">
            {activeDays.map((d, idx) => {
              const isDayActive = idx === selectedDayIdx;
              const shortFocus = String(d?.focus || '').trim();
              return (
                <div
                  key={`${d.label}-${idx}`}
                  className={`inline-flex items-center rounded-full border transition ${
                    isDayActive
                      ? 'border-[#E10600] bg-[#E10600] text-white shadow-sm'
                      : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400 hover:text-zinc-950'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDayIdx(idx);
                      setEditingCell(null);
                      setEditingNoteUid(null);
                    }}
                    className={`py-2 text-xs sm:text-sm font-extrabold cursor-pointer ${
                      canEditCoach && activeDays.length > 1 && isDayActive
                        ? 'pl-4 pr-2'
                        : 'px-4'
                    }`}
                  >
                    {d.label}
                    {isDayActive && shortFocus ? ` · ${shortFocus}` : ''}
                  </button>
                  {canEditCoach && activeDays.length > 1 && isDayActive && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (
                          typeof window === 'undefined' ||
                          window.confirm(`¿Eliminar ${d.label} de la rutina?`)
                        ) {
                          handleRemoveDraftDay(idx);
                        }
                      }}
                      title={`Quitar ${d.label}`}
                      aria-label={`Quitar ${d.label}`}
                      className="mr-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-white/20 text-white hover:bg-white/35 transition cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              );
            })}

            {canEditCoach && activeDays.length < 7 && (
              <button
                type="button"
                onClick={handleAddDraftDay}
                className="inline-flex items-center gap-1 rounded-full border border-dashed border-zinc-300 bg-white px-3.5 py-2 text-xs font-extrabold text-zinc-700 hover:border-[#E10600] hover:text-[#E10600] transition cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Día</span>
              </button>
            )}
          </div>

          {/* Lista limpia de ejercicios del día activo */}
          <div className="space-y-3">
            {!currentDayPlan.exercises || currentDayPlan.exercises.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-zinc-300 bg-white p-8 text-center text-sm text-zinc-600">
                No hay ejercicios en {currentDayPlan.label}. Agrega ejercicios abajo o carga una plantilla.
              </div>
            ) : (
              (() => {
                const dayExList = currentDayPlan.exercises || [];
                const daySsMeta = resolveSupersetSequenceMeta(dayExList);
                const units = [];
                dayExList.forEach((ex, idx) => {
                  const ss = daySsMeta[idx] || null;
                  const prevU = units[units.length - 1];
                  if (ss && prevU && prevU.supersetGroup && prevU.supersetGroup === ss.group) {
                    prevU.items.push({ ex, idx, ss });
                  } else {
                    units.push({
                      supersetGroup: ss ? ss.group : null,
                      supersetLabel: ss ? ss.label : null,
                      items: [{ ex, idx, ss }],
                    });
                  }
                });

                const renderAutoExerciseCard = (ex, idx, ss) => {
                  const exName = ex.name || ex.ejercicio || ex.exercise_name || `Ejercicio ${idx + 1}`;
                  const isVs =
                    /\s+VS\s+/i.test(exName) ||
                    /BISERIE|TRISERIE/i.test(String(ex.methodBadge || ex.supersetGroup || ''));
                  const restSecs = parseRestSeconds(ex);
                  const linkedMachine = ex.machineId ? machineActiveMap.get(String(ex.machineId)) : null;
                  const inMaintenance =
                    linkedMachine &&
                    (linkedMachine.is_active === false || linkedMachine.estado === 'mantenimiento');
                  const noteText = String(ex.notes ?? ex.notas ?? '').trim();
                  const tempoText = String(ex.tempo || '').trim();
                  const isDropset = Boolean(ex.dropset || ex.drop_set);

                  const isEditingSeries = editingCell?.uid === ex.uid && editingCell?.field === 'series';
                  const isEditingReps = editingCell?.uid === ex.uid && editingCell?.field === 'reps';
                  const isEditingRest = editingCell?.uid === ex.uid && editingCell?.field === 'rest';
                  const isEditingTempo = editingCell?.uid === ex.uid && editingCell?.field === 'tempo';
                  const isEditingNote = editingNoteUid === ex.uid;

                  const nextEx = dayExList[idx + 1];
                  const isLinkedWithNext = Boolean(
                    ex?.supersetGroup &&
                      nextEx?.supersetGroup &&
                      String(ex.supersetGroup) === String(nextEx.supersetGroup)
                  );
                  const badgeText = ss
                    ? `${ss.label} ${ss.group}${ss.position}`
                    : ex.methodBadge || ex.supersetGroup || 'SUPERSERIE VS';

                  return (
                    <div key={ex.uid || `${exName}-${idx}`} className="space-y-2">
                      <div className="rounded-2xl border border-zinc-200 bg-white p-3.5 sm:p-4 shadow-2xs space-y-2.5">
                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0">
                            <span
                              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border font-mono text-xs font-black ${
                                ss
                                  ? 'bg-red-50 border-red-200 text-[#E10600]'
                                  : 'bg-slate-100 border-zinc-200 text-zinc-800'
                              }`}
                            >
                              {ss ? `${ss.group}${ss.position}` : idx + 1}
                            </span>
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-sm sm:text-base font-black text-zinc-950 break-words">
                                  {exName}
                                </span>
                                {(isVs || ss) && (
                                  <span className="rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[10px] font-black uppercase text-[#E10600]">
                                    ⚡ {badgeText}
                                  </span>
                                )}
                                {isDropset && (
                                  <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-black uppercase text-amber-800">
                                    ⚡ DROPSET
                                  </span>
                                )}
                                {tempoText && !isEditingTempo && (
                                  <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-mono text-[10px] font-bold text-indigo-800">
                                    Tempo {tempoText}
                                  </span>
                                )}
                                {inMaintenance && (
                                  <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-extrabold text-amber-800">
                                    En mantenimiento
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] font-semibold text-zinc-500">
                                {ex.muscle_group || ex.category || EXERCISE_GROUP_CALISTHENICS}
                                {ex.equipment_type ? ` · ${ex.equipment_type}` : ''}
                                {ex.machine_name &&
                                String(ex.machine_name).trim().toLowerCase() !==
                                  String(exName).trim().toLowerCase()
                                  ? ` · ${ex.machine_name}`
                                  : ''}
                              </div>
                              {noteText && !isEditingNote && (
                                <p className="text-xs text-zinc-600 italic">&ldquo;{noteText}&rdquo;</p>
                              )}
                            </div>
                          </div>

                          {/* Pills editables en línea + tempo/dropset + reordenar/acciones */}
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {isEditingSeries ? (
                              <input
                                type="number"
                                min={1}
                                max={12}
                                autoFocus
                                value={editingValue}
                                onChange={(e) => setEditingValue(e.target.value)}
                                onBlur={handleCommitEditCell}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') handleCommitEditCell();
                                  if (e.key === 'Escape') setEditingCell(null);
                                }}
                                className="w-24 rounded-xl border-2 border-[#E10600] bg-white px-2.5 py-1.5 text-center font-mono text-xs font-black text-zinc-950 focus:outline-none"
                              />
                            ) : (
                              <button
                                type="button"
                                disabled={!canEditCoach}
                                onClick={() => canEditCoach && handleStartEditCell(ex, 'series')}
                                className="rounded-xl border border-zinc-200 bg-slate-50 px-3 py-1.5 font-mono text-xs sm:text-sm font-black text-zinc-900 hover:border-zinc-400 hover:bg-white transition cursor-pointer disabled:cursor-default"
                                title="Clic para editar series"
                              >
                                {ex.series ?? 4} series
                              </button>
                            )}

                            {isEditingReps ? (
                              <input
                                type="text"
                                autoFocus
                                value={editingValue}
                                onChange={(e) => setEditingValue(e.target.value)}
                                onBlur={handleCommitEditCell}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') handleCommitEditCell();
                                  if (e.key === 'Escape') setEditingCell(null);
                                }}
                                className="w-28 rounded-xl border-2 border-[#E10600] bg-white px-2.5 py-1.5 text-center font-mono text-xs font-black text-zinc-950 focus:outline-none"
                              />
                            ) : (
                              <button
                                type="button"
                                disabled={!canEditCoach}
                                onClick={() => canEditCoach && handleStartEditCell(ex, 'reps')}
                                className="rounded-xl border border-red-200 bg-red-50/70 px-3 py-1.5 font-mono text-xs sm:text-sm font-black text-[#E10600] hover:border-[#E10600] hover:bg-red-50 transition cursor-pointer disabled:cursor-default"
                                title="Clic para editar repeticiones"
                              >
                                {ex.reps || '12'} reps
                              </button>
                            )}

                            {isEditingRest ? (
                              <input
                                type="number"
                                min={0}
                                max={300}
                                step={5}
                                autoFocus
                                value={editingValue}
                                onChange={(e) => setEditingValue(e.target.value)}
                                onBlur={handleCommitEditCell}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') handleCommitEditCell();
                                  if (e.key === 'Escape') setEditingCell(null);
                                }}
                                className="w-24 rounded-xl border-2 border-[#E10600] bg-white px-2.5 py-1.5 text-center font-mono text-xs font-black text-zinc-950 focus:outline-none"
                              />
                            ) : (
                              <button
                                type="button"
                                disabled={!canEditCoach}
                                onClick={() => canEditCoach && handleStartEditCell(ex, 'rest')}
                                className="rounded-xl border border-zinc-200 bg-slate-50 px-3 py-1.5 font-mono text-xs sm:text-sm font-black text-zinc-700 hover:border-zinc-400 hover:bg-white transition cursor-pointer disabled:cursor-default"
                                title="Clic para editar descanso en segundos"
                              >
                                {restSecs}s
                              </button>
                            )}

                            {isEditingTempo ? (
                              <input
                                type="text"
                                maxLength={32}
                                autoFocus
                                placeholder="3-1-1-0"
                                value={editingValue}
                                onChange={(e) => setEditingValue(e.target.value)}
                                onBlur={handleCommitEditCell}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') handleCommitEditCell();
                                  if (e.key === 'Escape') setEditingCell(null);
                                }}
                                className="w-24 rounded-xl border-2 border-indigo-600 bg-white px-2.5 py-1.5 text-center font-mono text-xs font-black text-zinc-950 focus:outline-none"
                              />
                            ) : (
                              <button
                                type="button"
                                disabled={!canEditCoach}
                                onClick={() => canEditCoach && handleStartEditCell(ex, 'tempo')}
                                className={`rounded-xl border px-2.5 py-1.5 font-mono text-xs font-bold transition cursor-pointer disabled:cursor-default ${
                                  tempoText
                                    ? 'border-indigo-200 bg-indigo-50 text-indigo-800 hover:border-indigo-400'
                                    : 'border-zinc-200 bg-slate-50 text-zinc-500 hover:border-zinc-400 hover:text-zinc-900'
                                }`}
                                title="Clic para definir tempo (ej. 3-1-1-0)"
                              >
                                {tempoText ? `Tempo ${tempoText}` : '+ Tempo'}
                              </button>
                            )}

                            {canEditCoach && (
                              <button
                                type="button"
                                onClick={() => handleToggleExerciseDropset(ex.uid)}
                                className={`rounded-xl border px-2.5 py-1.5 text-[11px] font-black uppercase transition cursor-pointer ${
                                  isDropset
                                    ? 'border-amber-400 bg-amber-100 text-amber-900'
                                    : 'border-zinc-200 bg-slate-50 text-zinc-500 hover:border-zinc-400 hover:text-zinc-900'
                                }`}
                                title="Activar o desactivar Dropset"
                              >
                                ⚡ Dropset
                              </button>
                            )}

                            {canEditCoach && (
                              <div className="flex items-center gap-0.5 pl-1 border-l border-zinc-200">
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => handleMoveExerciseOrder(idx, -1)}
                                  title="Subir ejercicio"
                                  aria-label="Subir ejercicio"
                                  className="rounded-lg p-1.5 text-zinc-500 hover:bg-slate-100 hover:text-zinc-900 disabled:opacity-30 cursor-pointer"
                                >
                                  <ChevronUp className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx >= dayExList.length - 1}
                                  onClick={() => handleMoveExerciseOrder(idx, 1)}
                                  title="Bajar ejercicio"
                                  aria-label="Bajar ejercicio"
                                  className="rounded-lg p-1.5 text-zinc-500 hover:bg-slate-100 hover:text-zinc-900 disabled:opacity-30 cursor-pointer"
                                >
                                  <ChevronDown className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isEditingNote) {
                                      setEditingNoteUid(null);
                                    } else {
                                      setEditingNoteUid(ex.uid);
                                      setEditingNoteValue(noteText);
                                    }
                                  }}
                                  title="Editar nota del ejercicio"
                                  className="rounded-lg p-1.5 text-zinc-400 hover:bg-slate-100 hover:text-zinc-900 cursor-pointer"
                                >
                                  <MessageSquare className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setQuickPickerSearch('');
                                    setQuickPickerMuscle('Todos');
                                    setQuickPickerMode({ type: 'swap', uid: ex.uid });
                                  }}
                                  title="Cambiar ejercicio"
                                  className="rounded-lg p-1.5 text-zinc-400 hover:bg-slate-100 hover:text-zinc-900 cursor-pointer"
                                >
                                  <ArrowLeftRight className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveExerciseFromDay(ex.uid)}
                                  title="Quitar ejercicio"
                                  className="rounded-lg p-1.5 text-zinc-400 hover:bg-red-50 hover:text-[#E10600] cursor-pointer"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </div>
                            )}
                          </div>
                        </div>

                        {isEditingNote && (
                          <div className="flex items-center gap-2 pt-1 border-t border-zinc-100">
                            <input
                              type="text"
                              autoFocus
                              value={editingNoteValue}
                              onChange={(e) => setEditingNoteValue(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleSaveExerciseNote(ex.uid);
                                if (e.key === 'Escape') setEditingNoteUid(null);
                              }}
                              placeholder="Indicación técnica o progresión..."
                              className="flex-1 rounded-xl border border-zinc-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-zinc-900 focus:bg-white focus:border-[#E10600] focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveExerciseNote(ex.uid)}
                              className="rounded-xl bg-zinc-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-[#E10600] cursor-pointer"
                            >
                              Listo
                            </button>
                          </div>
                        )}
                      </div>

                      {canEditCoach && idx < dayExList.length - 1 && (
                        <div className="flex justify-center">
                          <button
                            type="button"
                            onClick={() => handleToggleSupersetWithNext(idx)}
                            className={`rounded-full border px-3 py-1 text-[11px] font-bold transition cursor-pointer ${
                              isLinkedWithNext
                                ? 'border-[#E10600] bg-red-50 text-[#E10600]'
                                : 'border-zinc-200 bg-white text-zinc-500 hover:border-zinc-400 hover:text-zinc-900'
                            }`}
                          >
                            {isLinkedWithNext
                              ? `Separar ${ss?.label === 'TRISERIE' ? 'triserie' : 'biserie'} ${ss?.group}`
                              : '🔗 Biserie / Triserie con el siguiente'}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                };

                return (
                  <div className="space-y-3">
                    {units.map((u, uIdx) =>
                      u.items.length >= 2 && u.supersetGroup ? (
                        <div
                          key={`auto-ss-${u.supersetGroup}-${uIdx}`}
                          className="rounded-3xl border border-red-200 border-l-4 border-l-[#E10600] bg-red-50/35 p-3 space-y-2.5"
                        >
                          <div className="text-[11px] font-black uppercase tracking-wider text-[#E10600] px-1">
                            ⚡ {u.supersetLabel || 'BISERIE'} {u.supersetGroup} ·{' '}
                            {u.items.map((_, pI) => (pI === 0 ? 'A' : pI === 1 ? 'B' : 'C')).join(' + ')}
                          </div>
                          {u.items.map(({ ex, idx, ss }) => renderAutoExerciseCard(ex, idx, ss))}
                        </div>
                      ) : (
                        u.items.map(({ ex, idx, ss }) => renderAutoExerciseCard(ex, idx, ss))
                      )
                    )}
                  </div>
                );
              })()
            )}

            {canEditCoach && (
              <button
                type="button"
                onClick={() => {
                  setQuickPickerSearch('');
                  setQuickPickerMuscle('Todos');
                  setQuickPickerMode({ type: 'add' });
                }}
                className="w-full rounded-2xl border-2 border-dashed border-zinc-300 bg-white py-3.5 px-4 text-xs sm:text-sm font-extrabold text-zinc-700 hover:border-[#E10600] hover:text-[#E10600] hover:bg-red-50/30 transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>+ Agregar ejercicio a {currentDayPlan.label}</span>
              </button>
            )}
          </div>

          {/* Barra Sticky de Cambios sin Guardar */}
          {canEditCoach && hasUnsavedChanges && (
            <div className="sticky bottom-4 z-30 rounded-2xl bg-zinc-950 text-white px-4 py-3 shadow-2xl border border-white/10 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs sm:text-sm font-bold">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400 shrink-0" />
                <span>Cambios sin enviar</span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isSavingRoutine}
                  onClick={handleDiscardDraft}
                  className="rounded-xl bg-zinc-800 px-3.5 py-2 text-xs font-bold text-zinc-200 hover:bg-zinc-700 disabled:opacity-50 transition cursor-pointer"
                >
                  Descartar
                </button>
                <button
                  type="button"
                  disabled={isSavingRoutine}
                  onClick={handleSaveMethodologyToMemberRoutines}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#E10600] px-4 py-2 text-xs sm:text-sm font-extrabold text-white hover:brightness-110 disabled:opacity-50 transition cursor-pointer shadow-sm"
                >
                  <Check className="h-4 w-4" />
                  <span>{isSavingRoutine ? 'Enviando...' : 'Guardar y enviar al socio'}</span>
                </button>
              </div>
            </div>
          )}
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

      {/* Drawer lateral derecho de Plantillas (Base + Guardadas) */}
      {templatesDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-xs"
          onClick={() => setTemplatesDrawerOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white h-full shadow-2xl border-l border-zinc-200 flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 sm:p-5 border-b border-zinc-200 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-black text-zinc-950 flex items-center gap-2">
                  <LayoutTemplate className="h-4 w-4 text-[#E10600]" />
                  Plantillas de Entrenamiento
                </h2>
                <p className="text-xs text-zinc-500">
                  Aplica una plantilla al borrador de {memberName}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTemplatesDrawerOpen(false)}
                className="rounded-xl p-2 text-zinc-500 hover:bg-slate-100 hover:text-zinc-950 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="px-4 sm:px-5 pt-3 pb-2 border-b border-zinc-200 space-y-2.5">
              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setTemplatesDrawerTab('base')}
                  className={`rounded-lg py-1.5 text-xs font-extrabold transition cursor-pointer ${
                    templatesDrawerTab === 'base'
                      ? 'bg-white text-zinc-950 shadow-2xs'
                      : 'text-zinc-600 hover:text-zinc-950'
                  }`}
                >
                  Base ({ROUTINE_METHODOLOGIES.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTemplatesDrawerTab('saved')}
                  className={`rounded-lg py-1.5 text-xs font-extrabold transition cursor-pointer ${
                    templatesDrawerTab === 'saved'
                      ? 'bg-white text-zinc-950 shadow-2xs'
                      : 'text-zinc-600 hover:text-zinc-950'
                  }`}
                >
                  Guardadas ({generalCloudTemplates.length})
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {TEMPLATE_DAY_FILTERS.map((df) => (
                  <button
                    key={String(df)}
                    type="button"
                    onClick={() => setTemplatesDayFilter(df)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                      templatesDayFilter === df
                        ? 'border-zinc-950 bg-zinc-950 text-white'
                        : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400'
                    }`}
                  >
                    {df === 'all' ? 'Todas' : `${df} días`}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
              {templatesDrawerTab === 'base' ? (
                filteredBaseTemplates.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-zinc-300 p-6 text-center text-xs text-zinc-500">
                    No hay plantillas base para {templatesDayFilter} días.
                  </div>
                ) : (
                  filteredBaseTemplates.map((tpl) => {
                    const isSelected = !selectedGeneralTemplateId && activeMethodology.id === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => handleSelectMethodologyTemplate(tpl)}
                        className={`w-full text-left rounded-2xl border p-3.5 transition cursor-pointer space-y-2 ${
                          isSelected
                            ? 'border-[#E10600] bg-red-50/50 ring-1 ring-[#E10600]/40'
                            : 'border-zinc-200 bg-slate-50/70 hover:border-zinc-400 hover:bg-white'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-black text-zinc-950">{tpl.name}</span>
                          <span className="rounded-full bg-white border border-zinc-200 px-2 py-0.5 font-mono text-[10px] font-extrabold text-zinc-700">
                            {tpl.daysPerWeek} días
                          </span>
                        </div>
                        <p className="text-xs text-zinc-600">{tpl.description}</p>
                        <div className="text-[11px] font-bold text-[#E10600]">{tpl.goal}</div>
                      </button>
                    );
                  })
                )
              ) : filteredSavedTemplates.length === 0 ? (
                <div className="rounded-xl border border-dashed border-zinc-300 p-6 text-center text-xs text-zinc-500">
                  No hay plantillas guardadas con ese filtro.
                </div>
              ) : (
                filteredSavedTemplates.map((tpl, idx) => {
                  const tplKey = String(tpl.id || `${tpl.title || 'tpl'}-${idx}`);
                  const isCloudSelected =
                    Boolean(selectedGeneralTemplateId) && selectedGeneralTemplateId === tplKey;
                  const coachBadge = String(tpl.assigned_by_name || tpl.coach_name || 'Coach').trim();
                  return (
                    <button
                      key={tplKey}
                      type="button"
                      onClick={() => handleSelectGeneralCloudTemplate(tpl)}
                      className={`w-full text-left rounded-2xl border p-3.5 transition cursor-pointer space-y-2 ${
                        isCloudSelected
                          ? 'border-[#E10600] bg-red-50/50 ring-1 ring-[#E10600]/40'
                          : 'border-zinc-200 bg-slate-50/70 hover:border-zinc-400 hover:bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-black text-zinc-950">
                          {tpl.title || tpl.methodology || 'Plantilla General'}
                        </span>
                        <span className="rounded-full bg-white border border-zinc-200 px-2 py-0.5 font-mono text-[10px] font-extrabold text-zinc-700">
                          {tpl.days?.length || 0} días
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold text-zinc-600">Coach: {coachBadge}</span>
                        <span className="font-bold text-[#E10600]">{tpl.goal || 'Hipertrofia'}</span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal rápido para Agregar o Cambiar ejercicio desde gymExercises */}
      {quickPickerMode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
          onClick={() => setQuickPickerMode(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-white border border-zinc-200 shadow-2xl overflow-hidden flex flex-col max-h-[82vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-zinc-200 flex items-center justify-between gap-2">
              <h3 className="text-sm font-black text-zinc-950">
                {quickPickerMode.type === 'swap'
                  ? `Cambiar ejercicio en ${currentDayPlan.label}`
                  : `Agregar ejercicio a ${currentDayPlan.label}`}
              </h3>
              <button
                type="button"
                onClick={() => setQuickPickerMode(null)}
                className="rounded-lg p-1.5 text-zinc-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-3.5 border-b border-zinc-200 space-y-2.5">
              <div className="relative">
                <Search className="h-4 w-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  autoFocus
                  value={quickPickerSearch}
                  onChange={(e) => setQuickPickerSearch(e.target.value)}
                  placeholder="Buscar ejercicio o máquina..."
                  className="w-full rounded-xl border border-zinc-300 bg-white pl-9 pr-3 py-2 text-xs font-semibold text-zinc-900 focus:border-[#E10600] focus:outline-none"
                />
              </div>
              <div className="flex flex-wrap gap-1">
                {['Todos', ...EXERCISE_MUSCLE_GROUPS].map((mg) => (
                  <button
                    key={mg}
                    type="button"
                    onClick={() => setQuickPickerMuscle(mg)}
                    className={`rounded-lg border px-2 py-0.5 text-[11px] font-bold cursor-pointer ${
                      quickPickerMuscle === mg
                        ? 'border-[#E10600] bg-[#E10600] text-white'
                        : 'border-zinc-200 bg-slate-50 text-zinc-700 hover:border-zinc-400'
                    }`}
                  >
                    {mg}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3.5 space-y-1.5">
              {quickPickerItems.length === 0 ? (
                <div className="py-8 text-center text-xs text-zinc-500">
                  No se encontraron ejercicios con ese filtro.
                </div>
              ) : (
                quickPickerItems.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => handlePickCatalogExercise(item)}
                    className="w-full text-left rounded-xl border border-zinc-200 bg-slate-50 hover:border-[#E10600] hover:bg-white p-2.5 flex items-center justify-between gap-2 transition cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-black text-zinc-950 truncate">{item.name}</div>
                      <div className="text-[11px] text-zinc-600 truncate">
                        {item.muscle_group || item.category}
                        {item.machine_name || item.equipment_type
                          ? ` · ${item.machine_name || item.equipment_type}`
                          : ''}
                      </div>
                    </div>
                    <Plus className="h-4 w-4 text-[#E10600] shrink-0" />
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {waImportModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs"
          onClick={() => setWaImportModalOpen(false)}
        >
          <div
            className="w-full max-w-xl rounded-2xl bg-white border border-zinc-200 shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-zinc-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-black text-zinc-950 flex items-center gap-2">
                  <ClipboardPaste className="h-4 w-4 text-emerald-600" />
                  <span>Pegar rutina desde WhatsApp</span>
                </h3>
                <p className="text-xs text-zinc-500">
                  Pega el texto enviado por WhatsApp para cargarlo al borrador de {memberName}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWaImportModalOpen(false)}
                className="rounded-xl p-1.5 text-zinc-500 hover:bg-slate-100 hover:text-zinc-950 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 overflow-y-auto">
              <textarea
                rows={7}
                value={waImportText}
                onChange={(e) => {
                  setWaImportText(e.target.value);
                  if (waImportError) setWaImportError('');
                  setWaImportPreview(null);
                }}
                placeholder={'Ejemplo:\nDía 1 - Pecho y Tríceps\nPress banca plano 4x10 (90s)\nBiserie:\nPress inclinado mancuerna + Aperturas 3x12'}
                className="w-full rounded-xl border border-zinc-300 bg-slate-50 px-3.5 py-2.5 text-xs text-zinc-900 focus:border-[#E10600] focus:bg-white focus:outline-none font-mono"
              />

              {waImportError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700">
                  {waImportError}
                </div>
              )}

              {waImportPreview?.blocks?.length > 0 && (
                <div className="rounded-xl border border-zinc-200 bg-slate-50 p-3 space-y-2 max-h-52 overflow-y-auto">
                  <div className="text-xs font-extrabold text-zinc-800">
                    Vista previa: {waImportPreview.blocks.length} día(s) ·{' '}
                    {waImportPreview.allItems?.length || 0} ejercicio(s)
                  </div>
                  {waImportPreview.blocks.map((blk) => (
                    <div key={blk.id} className="space-y-1">
                      <div className="text-[11px] font-black text-[#E10600] uppercase">
                        {blk.title}
                      </div>
                      {(blk.items || []).map((it) => (
                        <div
                          key={it.lineId}
                          className="text-[11px] text-zinc-700 flex items-center justify-between gap-2 bg-white rounded-lg border border-zinc-200 px-2.5 py-1"
                        >
                          <span className="truncate font-semibold">
                            {it.supersetGroup ? `[${it.supersetGroup}] ` : ''}
                            {it.matchedExercise?.name || it.matchedName || it.rawName}
                            {!it.matchedExercise ? ' (personalizado)' : ''}
                          </span>
                          <span className="font-mono text-[10px] text-zinc-500 shrink-0">
                            {it.series}x{it.reps}
                            {it.restSeconds ? ` · ${it.restSeconds}s` : ''}
                          </span>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-zinc-200 bg-slate-50 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleAnalyzeWaImport}
                className="rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-xs font-extrabold text-zinc-800 hover:border-zinc-500 cursor-pointer"
              >
                Analizar texto
              </button>
              <button
                type="button"
                onClick={handleConfirmWaImport}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#E10600] px-4 py-2 text-xs font-extrabold text-white hover:brightness-110 cursor-pointer shadow-xs"
              >
                <Check className="h-3.5 w-3.5" />
                <span>Cargar al borrador</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {routineToast && (
        <div
          role="status"
          className="fixed bottom-4 left-4 z-50 rounded-xl border border-emerald-200 bg-emerald-50/95 px-4 py-2.5 text-xs font-extrabold text-emerald-900 shadow-lg flex items-center gap-2"
        >
          <Check className="h-4 w-4 text-emerald-600" />
          <span>{routineToast}</span>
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
            onSaveMachine?.(saved);
            setShowMachineModal(false);
            setEditingMachine(null);
          }}
        />
      )}
    </div>
  );
}

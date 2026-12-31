import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  Link2,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  Share2,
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
  buildGroupedExerciseCatalog,
  hydrateRoutineDaysWithCatalog,
  isExerciseEquipmentRecord,
  normalizeExerciseAliases,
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
import { deleteMemberRoutineInCloud } from '../services/syncEngine';
import {
  buildRoutineDaysFromParsedText,
  parseRoutineText,
} from '../utils/routineTextParser';
import {
  ROUTINE_GOAL_OPTIONS,
  ROUTINE_TARGET_GENDER_OPTIONS,
  getRoutineGoalLabel,
  getRoutineTargetGenderLabel,
  normalizeRoutineGoalKey,
  normalizeRoutineTargetGender,
  resolveMemberFallbackRoutine,
} from '../utils/workoutEngine';

const TEMPLATE_DAY_FILTERS = ['all', 3, 4, 5, 6];

const INJURY_ZONE_LABELS = {
  shoulder: 'Hombro',
  knee: 'Rodilla',
  lower_back: 'Espalda baja',
  wrist_elbow: 'Muñeca / Codo',
};

function normalizeScopedGymId(rawGymId = 'default') {
  const clean = String(rawGymId || '').trim().toLowerCase();
  if (!clean || clean === 'default' || clean === 'black-horse') return 'default';
  return clean;
}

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
  onSaveGymExercise = null,
  onSaveMember,
  onSaveMemberRoutine,
  onDeleteMemberRoutine,
  onResolveFrequencyRequest,
  initialMemberId = null,
  onInitialMemberConsumed = null,
}) {
  const [selectedMemberId, setSelectedMemberId] = useState(members[0]?.id || 'general');
  const [memberSearch, setMemberSearch] = useState('');
  const [showMemberPicker, setShowMemberPicker] = useState(false);
  const [viewMode, setViewMode] = useState('auto'); // 'auto' | 'coach_manual' | 'requests' | 'catalog'

  const [customMethodologyName, setCustomMethodologyName] = useState('');
  const [goalDraft, setGoalDraft] = useState('general');
  const [targetGenderDraft, setTargetGenderDraft] = useState('unisex');
  const [daysPerWeekDraft, setDaysPerWeekDraft] = useState(5);
  const [selectedDayIdx, setSelectedDayIdx] = useState(0);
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
  const [selectedRoutineId, setSelectedRoutineId] = useState('');
  const [cloudUpdateNotice, setCloudUpdateNotice] = useState(false);
  const [highlightedEmptyDayIdx, setHighlightedEmptyDayIdx] = useState(null);
  const [overrideDays, setOverrideDays] = useState(null);
  const lastSyncedSelectionKeyRef = useRef('');

  // Importador directo de rutina pegada de WhatsApp
  const [selectedCoachIdDraft, setSelectedCoachIdDraft] = useState('');
  const [legacyCoachNameDraft, setLegacyCoachNameDraft] = useState('');
  const [waImportModalOpen, setWaImportModalOpen] = useState(false);
  const [waImportText, setWaImportText] = useState('');
  const [waImportPreview, setWaImportPreview] = useState(null);
  const [waImportError, setWaImportError] = useState('');

  // Colapsables y Drawers limpios
  const [showWarmupBanner, setShowWarmupBanner] = useState(false);
  const [shareMenuOpen, setShareMenuOpen] = useState(false);
  const shareMenuRef = useRef(null);
  const [templatesStripOverride, setTemplatesStripOverride] = useState(null);
  const [stripAudienceFilter, setStripAudienceFilter] = useState('all'); // 'all' | 'hombre' | 'mujer' | 'general'
  const [stripCoachFilter, setStripCoachFilter] = useState('all'); // 'all' | 'official' | <coach.id>
  const [templatesDrawerOpen, setTemplatesDrawerOpen] = useState(false);
  const [templatesDrawerTab, setTemplatesDrawerTab] = useState('saved'); // 'base' | 'saved'
  const [templatesDayFilter, setTemplatesDayFilter] = useState('all');
  const [newTemplateTitleDraft, setNewTemplateTitleDraft] = useState('');
  const [isSavingTemplate, setIsSavingTemplate] = useState(false);
  const [confirmDeleteTemplateId, setConfirmDeleteTemplateId] = useState('');
  const [deletingTemplateId, setDeletingTemplateId] = useState('');
  const [templateDrawerNotice, setTemplateDrawerNotice] = useState('');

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
  const [branchExerciseDraft, setBranchExerciseDraft] = useState(null);
  const [isSavingBranchExercise, setIsSavingBranchExercise] = useState(false);
  const [branchExerciseError, setBranchExerciseError] = useState('');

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

  const normalizedActiveGymId = useMemo(
    () => normalizeScopedGymId(gymConfig?.gym_id || 'default'),
    [gymConfig?.gym_id]
  );

  const memberMaxRoutines = Math.max(1, Math.min(4, Number(selectedMember?.max_routines) || 1));

  const generalCloudTemplates = useMemo(
    () =>
      (Array.isArray(memberRoutines) ? memberRoutines : []).filter((r) => {
        if (!r?.is_general || !Array.isArray(r.days) || r.days.length === 0) return false;
        const rGym = normalizeScopedGymId(r.gym_id);
        return rGym === normalizedActiveGymId || rGym === 'default';
      }),
    [memberRoutines, normalizedActiveGymId]
  );

  const memberPersonalRoutines = useMemo(() => {
    const cleanId = String(selectedMemberId || '');
    if (!selectedMember || !cleanId || cleanId === 'general') return [];
    const byId = new Map();
    [
      ...(Array.isArray(memberRoutines) ? memberRoutines : []),
      ...(lastSavedRoutine ? [lastSavedRoutine] : []),
    ].forEach((r) => {
      if (!r || r.is_general) return;
      if (String(r.member_id || '') !== cleanId) return;
      if (normalizeScopedGymId(r.gym_id) !== normalizedActiveGymId) return;
      const key = String(r.id || `tmp-${r.title || ''}`);
      const prev = byId.get(key);
      if (
        !prev ||
        new Date(r?.updated_at || 0).getTime() >= new Date(prev?.updated_at || 0).getTime()
      ) {
        byId.set(key, r);
      }
    });
    return Array.from(byId.values()).sort(
      (a, b) => new Date(b?.updated_at || 0).getTime() - new Date(a?.updated_at || 0).getTime()
    );
  }, [memberRoutines, lastSavedRoutine, selectedMember, selectedMemberId, normalizedActiveGymId]);

  const savedCloudRoutineForMember = useMemo(() => {
    if (selectedMember && selectedRoutineId === '__new__' && canEditCoach) {
      return null;
    }
    if (memberPersonalRoutines.length > 0) {
      if (selectedRoutineId) {
        const picked = memberPersonalRoutines.find(
          (r) => String(r.id || '') === String(selectedRoutineId)
        );
        if (picked) return picked;
      }
      return memberPersonalRoutines[0];
    }
    if (selectedMember) {
      return resolveMemberFallbackRoutine({
        member: selectedMember,
        routines: generalCloudTemplates,
      });
    }
    if (generalCloudTemplates.length > 0) {
      return [...generalCloudTemplates].sort(
        (a, b) => new Date(b?.updated_at || 0).getTime() - new Date(a?.updated_at || 0).getTime()
      )[0];
    }
    return null;
  }, [
    selectedMember,
    selectedRoutineId,
    canEditCoach,
    memberPersonalRoutines,
    generalCloudTemplates,
  ]);

  useEffect(() => {
    if (!routineToast) return undefined;
    const t = setTimeout(() => setRoutineToast(''), 3200);
    return () => clearTimeout(t);
  }, [routineToast]);

  useEffect(() => {
    if (!initialMemberId) return;
    setSelectedMemberId(String(initialMemberId));
    setSelectedRoutineId('');
    setOverrideDays(null);
    setSelectedGeneralTemplateId('');
    setCloudUpdateNotice(false);
    setHighlightedEmptyDayIdx(null);
    setEditingCell(null);
    setEditingNoteUid(null);
    setSelectedDayIdx(0);
    setSaveNotice('');
    setSaveNoticeIsError(false);
    setViewMode('auto');
    setTemplatesStripOverride(null);
    setShareMenuOpen(false);
    onInitialMemberConsumed?.();
  }, [initialMemberId, onInitialMemberConsumed]);

  useEffect(() => {
    if (!shareMenuOpen) return undefined;
    const onDocClick = (e) => {
      if (shareMenuRef.current && !shareMenuRef.current.contains(e.target)) {
        setShareMenuOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setShareMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [shareMenuOpen]);

  const hasAssignedPersonalRoutine = Boolean(
    selectedMember && memberPersonalRoutines.length > 0 && selectedRoutineId !== '__new__'
  );
  const isTemplatesStripOpen =
    templatesStripOverride !== null
      ? templatesStripOverride
      : Boolean(selectedMember && !hasAssignedPersonalRoutine);

  const activeGymCoaches = useMemo(
    () =>
      (Array.isArray(coaches) ? coaches : []).filter(
        (c) => c && (c.active !== undefined ? Boolean(c.active) : c.is_active !== false)
      ),
    [coaches]
  );

  const isCoachSession = String(activeUser?.rol || '').trim().toLowerCase() === 'coach';

  const matchesStripCoachFilter = useCallback(
    (tpl) => {
      if (stripCoachFilter === 'all') return true;
      const rCoachId = String(tpl?.coach_id || '').trim();
      const rCoachName = String(tpl?.coach_name || tpl?.assigned_by_name || '').trim().toLowerCase();
      if (stripCoachFilter === 'official') {
        return !rCoachId && (!rCoachName || /^(oficial del gimnasio|admin|super admin|sin coach)$/.test(rCoachName));
      }
      if (rCoachId && rCoachId === stripCoachFilter) return true;
      const targetCoach = activeGymCoaches.find((c) => String(c.id) === stripCoachFilter);
      return Boolean(
        targetCoach && rCoachName && rCoachName === String(targetCoach.name || '').trim().toLowerCase()
      );
    },
    [stripCoachFilter, activeGymCoaches]
  );

  const stripTemplatesList = useMemo(() => {
    const list = Array.isArray(generalCloudTemplates) ? generalCloudTemplates : [];
    return list.filter((tpl) => {
      if (!matchesStripCoachFilter(tpl)) return false;
      if (stripAudienceFilter === 'all') return true;
      const explicitGender = normalizeRoutineTargetGender(
        tpl?.target_gender ?? tpl?.targetGender ?? tpl?.gender ?? tpl?.sexo
      );
      const meta = normalizeText(
        `${tpl?.title || ''} ${tpl?.methodology || ''} ${tpl?.goal || ''}`
      );
      const hasMujerHint = /\b(mujer|mujeres|female|femenino|femenina|dama|damas)\b/.test(meta);
      const hasHombreHint = /\b(hombre|hombres|male|masculino|masculina|caballero|caballeros)\b/.test(meta);

      if (stripAudienceFilter === 'mujer') {
        return explicitGender === 'mujer' || (explicitGender === 'unisex' && hasMujerHint && !hasHombreHint);
      }
      if (stripAudienceFilter === 'hombre') {
        return explicitGender === 'hombre' || (explicitGender === 'unisex' && hasHombreHint && !hasMujerHint);
      }
      if (stripAudienceFilter === 'general') {
        return explicitGender === 'unisex';
      }
      return true;
    });
  }, [generalCloudTemplates, stripAudienceFilter, matchesStripCoachFilter]);

  const resolvedMethodologyName = String(
    customMethodologyName ||
      savedCloudRoutineForMember?.methodology ||
      savedCloudRoutineForMember?.title ||
      'Rutina personalizada'
  ).trim();

  const activeDays = useMemo(() => {
    const baseDays =
      Array.isArray(overrideDays) && overrideDays.length > 0
        ? overrideDays
        : savedCloudRoutineForMember &&
          Array.isArray(savedCloudRoutineForMember.days) &&
          savedCloudRoutineForMember.days.length > 0
        ? savedCloudRoutineForMember.days
        : [
            {
              dayIndex: 1,
              label: 'Día 1',
              focus: 'Entrenamiento general',
              exercises: [],
            },
          ];
    return hydrateRoutineDaysWithCatalog(baseDays, gymExercises);
  }, [overrideDays, savedCloudRoutineForMember, gymExercises]);

  const nonEmptyDaysCount = useMemo(
    () =>
      (Array.isArray(activeDays) ? activeDays : []).filter(
        (d) => Array.isArray(d?.exercises) && d.exercises.length > 0
      ).length,
    [activeDays]
  );

  useEffect(() => {
    setPdfNotice('');
  }, [viewMode]);

  useEffect(() => {
    if (!pdfNotice) return undefined;
    const timer = setTimeout(() => {
      setPdfNotice('');
    }, 5000);
    return () => clearTimeout(timer);
  }, [pdfNotice]);

  const resolveCoachSelectionFromRoutine = (routineObj) => {
    const rCoachId = String(routineObj?.coach_id || '').trim();
    if (rCoachId) {
      const hitById = activeGymCoaches.find((c) => String(c.id || '').trim() === rCoachId);
      if (hitById) return { choice: String(hitById.id), legacyName: '' };
    }
    const rawName = String(
      routineObj?.coach_name || routineObj?.assigned_by_name || ''
    ).trim();
    if (rawName) {
      const hitByName = activeGymCoaches.find(
        (c) => String(c.name || '').trim().toLowerCase() === rawName.toLowerCase()
      );
      if (hitByName) return { choice: String(hitByName.id), legacyName: '' };
      if (!/^(oficial del gimnasio|admin|super admin|coach)$/i.test(rawName)) {
        return { choice: '__legacy__', legacyName: rawName };
      }
    }
    return { choice: '', legacyName: '' };
  };

  const resolveDraftCoachMeta = () => {
    if (selectedCoachIdDraft === '__legacy__' && legacyCoachNameDraft) {
      return {
        coach_id: null,
        coach_name: legacyCoachNameDraft,
        assigned_by_name: legacyCoachNameDraft,
        assigned_by_role: 'Coach',
      };
    }
    if (selectedCoachIdDraft) {
      const hit = activeGymCoaches.find((c) => String(c.id) === String(selectedCoachIdDraft));
      if (hit) {
        return {
          coach_id: String(hit.id),
          coach_name: String(hit.name || 'Coach').trim(),
          assigned_by_name: String(hit.name || 'Coach').trim(),
          assigned_by_role:
            String(hit.role_type || '').toLowerCase() === 'admin' ? 'Admin' : 'Coach',
        };
      }
    }
    return {
      coach_id: null,
      coach_name: 'Oficial del Gimnasio',
      assigned_by_name: 'Oficial del Gimnasio',
      assigned_by_role: 'Admin',
    };
  };

  const hasUnsavedChanges = useMemo(() => {
    if (Array.isArray(overrideDays) && overrideDays.length > 0) return true;
    if (Boolean(selectedGeneralTemplateId)) return true;
    if (selectedMember && selectedRoutineId === '__new__' && canEditCoach) return true;
    const baselineGoal = normalizeRoutineGoalKey(
      savedCloudRoutineForMember?.goal || selectedMember?.objetivo || 'general'
    );
    if (normalizeRoutineGoalKey(goalDraft) !== baselineGoal) return true;
    const baselineTargetGender = normalizeRoutineTargetGender(
      savedCloudRoutineForMember?.target_gender
    );
    if (!selectedMember && normalizeRoutineTargetGender(targetGenderDraft) !== baselineTargetGender) {
      return true;
    }
    if (savedCloudRoutineForMember) {
      const savedMeth = normalizeText(savedCloudRoutineForMember.methodology || '');
      const currentMeth = normalizeText(resolvedMethodologyName || '');
      if (savedMeth && currentMeth && savedMeth !== currentMeth) return true;
      const baseCoach = resolveCoachSelectionFromRoutine(savedCloudRoutineForMember);
      if (selectedCoachIdDraft !== baseCoach.choice) return true;
    } else if (Boolean(customMethodologyName)) {
      return true;
    }
    return false;
  }, [
    overrideDays,
    selectedGeneralTemplateId,
    selectedMember,
    selectedRoutineId,
    canEditCoach,
    savedCloudRoutineForMember,
    selectedMember?.objetivo,
    goalDraft,
    targetGenderDraft,
    resolvedMethodologyName,
    customMethodologyName,
    selectedCoachIdDraft,
    activeGymCoaches,
  ]);

  useEffect(() => {
    const selectionKey = `${selectedMemberId || ''}::${selectedRoutineId || ''}`;
    const isSameSelection = lastSyncedSelectionKeyRef.current === selectionKey;
    if (isSameSelection && hasUnsavedChanges) {
      if (savedCloudRoutineForMember?.id) {
        setCloudUpdateNotice(true);
      }
      return;
    }
    lastSyncedSelectionKeyRef.current = selectionKey;
    setCloudUpdateNotice(false);
    setHighlightedEmptyDayIdx(null);

    if (savedCloudRoutineForMember) {
      const savedMethRaw = String(savedCloudRoutineForMember.methodology || '').trim();
      setCustomMethodologyName(savedMethRaw || savedCloudRoutineForMember.title || 'Rutina personalizada');
      setGoalDraft(
        normalizeRoutineGoalKey(
          savedCloudRoutineForMember.goal || selectedMember?.objetivo || 'general'
        )
      );
      setTargetGenderDraft(
        normalizeRoutineTargetGender(savedCloudRoutineForMember.target_gender)
      );
      setDaysPerWeekDraft(
        Number(
          savedCloudRoutineForMember.days_per_week ||
            savedCloudRoutineForMember.days?.length
        ) || 5
      );
      setOverrideDays(null);
      setSelectedGeneralTemplateId('');
      setSelectedDayIdx(0);
      setEditingCell(null);
      setEditingNoteUid(null);
      setSaveNotice('');
      setSaveNoticeIsError(false);
      const nextCoachSel = resolveCoachSelectionFromRoutine(savedCloudRoutineForMember);
      setSelectedCoachIdDraft(nextCoachSel.choice);
      setLegacyCoachNameDraft(nextCoachSel.legacyName);
    } else {
      setCustomMethodologyName('');
      setGoalDraft(normalizeRoutineGoalKey(selectedMember?.objetivo || 'general'));
      setTargetGenderDraft('unisex');
      setOverrideDays(null);
      setSelectedGeneralTemplateId('');
      setSelectedDayIdx(0);
      setEditingCell(null);
      setEditingNoteUid(null);
      setSaveNotice('');
      setSaveNoticeIsError(false);
      const activeUserMatch = activeGymCoaches.find(
        (c) =>
          String(c.name || '').trim().toLowerCase() ===
          String(activeUser?.nombre || '').trim().toLowerCase()
      );
      setSelectedCoachIdDraft(activeUserMatch ? String(activeUserMatch.id) : '');
      setLegacyCoachNameDraft('');
    }
  }, [
    selectedMemberId,
    selectedRoutineId,
    savedCloudRoutineForMember?.id,
    savedCloudRoutineForMember?.virtualKey,
    savedCloudRoutineForMember?.updated_at,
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
    const list = Array.isArray(members) ? members : [];
    if (!q) return list.slice(0, 12);
    return list
      .filter(
        (m) =>
          m &&
          (normalizeText(m.nombre || m.name || '').includes(q) ||
            normalizeText(m.id || '').includes(q) ||
            normalizeText(m.telefono || '').includes(q))
      )
      .slice(0, 12);
  }, [members, memberSearch]);

  const draftCoachMeta = resolveDraftCoachMeta();
  const resolvedCoachNombre =
    draftCoachMeta.coach_name && draftCoachMeta.coach_name !== 'Oficial del Gimnasio'
      ? draftCoachMeta.coach_name
      : savedCloudRoutineForMember?.assigned_by_name ||
        selectedMember?.coachAsignado ||
        gymConfig?.coachPrincipal ||
        (activeUser?.rol === 'Coach' ? activeUser.nombre : 'Oficial del Gimnasio');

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

  const filteredSavedTemplates = useMemo(() => {
    const list = Array.isArray(generalCloudTemplates) ? generalCloudTemplates : [];
    return list.filter((t) => {
      if (!matchesStripCoachFilter(t)) return false;
      if (templatesDayFilter !== 'all') {
        return Number(t?.days?.length || t?.days_per_week || 0) === Number(templatesDayFilter);
      }
      return true;
    });
  }, [generalCloudTemplates, templatesDayFilter, matchesStripCoachFilter]);

  const quickPickerItems = useMemo(() => {
    const q = normalizeText(quickPickerSearch);
    const list = Array.isArray(exerciseCatalog?.all) ? exerciseCatalog.all : [];
    return list.filter((item) => {
      if (!item) return false;
      if (quickPickerMuscle !== 'Todos' && item.muscle_group !== quickPickerMuscle) return false;
      if (!q) return true;
      return normalizeText(
        `${item.name} ${item.muscle_group || ''} ${item.machine_name || ''} ${item.equipment_type || ''}`
      ).includes(q);
    });
  }, [exerciseCatalog?.all, quickPickerSearch, quickPickerMuscle]);

  const handleSafeSelectMember = (nextId, targetViewMode = null) => {
    const targetStr = String(nextId || 'general');
    if (targetStr !== String(selectedMemberId || '')) {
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
      setSelectedRoutineId('');
      setCloudUpdateNotice(false);
      setHighlightedEmptyDayIdx(null);
      setEditingCell(null);
      setEditingNoteUid(null);
      setSelectedDayIdx(0);
      setSaveNotice('');
      setSaveNoticeIsError(false);
      setTemplatesStripOverride(null);
      setShareMenuOpen(false);
      setSelectedMemberId(targetStr);
    }
    setMemberSearch('');
    setShowMemberPicker(false);
    if (targetViewMode) {
      setViewMode(targetViewMode);
    }
  };

  const handleSelectRoutineSlot = (nextRoutineId) => {
    const cleanNext = String(nextRoutineId || '');
    if (cleanNext === String(selectedRoutineId || '')) return;
    if (
      hasUnsavedChanges &&
      typeof window !== 'undefined' &&
      !window.confirm(
        'Tienes cambios sin guardar en esta rutina. ¿Deseas cambiar de rutina de todos modos?'
      )
    ) {
      return;
    }
    setSelectedRoutineId(cleanNext);
    setOverrideDays(null);
    setSelectedGeneralTemplateId('');
    setTemplatesStripOverride(null);
    setShareMenuOpen(false);
    setCloudUpdateNotice(false);
    setHighlightedEmptyDayIdx(null);
    setSelectedDayIdx(0);
    setEditingCell(null);
    setEditingNoteUid(null);
    setSaveNotice('');
    setSaveNoticeIsError(false);
    if (cleanNext === '__new__') {
      setCustomMethodologyName('Rutina personalizada');
      setGoalDraft(normalizeRoutineGoalKey(selectedMember?.objetivo || 'general'));
      setTargetGenderDraft('unisex');
      setDaysPerWeekDraft(1);
      setOverrideDays([
        {
          dayIndex: 1,
          label: 'Día 1',
          focus: 'Entrenamiento general',
          exercises: [],
        },
      ]);
    }
  };

  const handleReloadCloudVersion = () => {
    setOverrideDays(null);
    setSelectedGeneralTemplateId('');
    setCloudUpdateNotice(false);
    setHighlightedEmptyDayIdx(null);
    setEditingCell(null);
    setEditingNoteUid(null);
    setSaveNotice('');
    setSaveNoticeIsError(false);
    if (savedCloudRoutineForMember) {
      const savedMethRaw = String(savedCloudRoutineForMember.methodology || '').trim();
      setCustomMethodologyName(savedMethRaw || savedCloudRoutineForMember.title || 'Personalizada');
      setGoalDraft(
        normalizeRoutineGoalKey(
          savedCloudRoutineForMember.goal || selectedMember?.objetivo || 'general'
        )
      );
      setTargetGenderDraft(
        normalizeRoutineTargetGender(savedCloudRoutineForMember.target_gender)
      );
      setDaysPerWeekDraft(
        Number(
          savedCloudRoutineForMember.days_per_week || savedCloudRoutineForMember.days?.length
        ) || 5
      );
    }
  };

  const updateDraftDays = (updater) => {
    setOverrideDays((prev) => {
      const base = Array.isArray(prev) && prev.length > 0 ? cloneRoutineDays(prev) : cloneRoutineDays(activeDays);
      return updater(base);
    });
    setSaveNotice('');
  };

  const handleSelectGeneralCloudTemplate = (tpl) => {
    if (!tpl || !Array.isArray(tpl.days) || tpl.days.length === 0) return;
    const normalizedDays = cloneRoutineDays(tpl.days);
    setSelectedGeneralTemplateId(String(tpl.id || tpl.title || ''));
    const tplMethRaw = String(tpl.methodology || '').trim();
    setCustomMethodologyName(tplMethRaw || tpl.title || 'Plantilla General');
    setGoalDraft(normalizeRoutineGoalKey(tpl.goal || 'general'));
    setTargetGenderDraft(normalizeRoutineTargetGender(tpl.target_gender));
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
      setCustomMethodologyName(savedMethRaw || savedCloudRoutineForMember.title || 'Personalizada');
      setGoalDraft(
        normalizeRoutineGoalKey(
          savedCloudRoutineForMember.goal || selectedMember?.objetivo || 'general'
        )
      );
      setTargetGenderDraft(
        normalizeRoutineTargetGender(savedCloudRoutineForMember.target_gender)
      );
      setDaysPerWeekDraft(
        Number(
          savedCloudRoutineForMember.days_per_week || savedCloudRoutineForMember.days?.length
        ) || 5
      );
    } else {
      setCustomMethodologyName('');
      setGoalDraft(normalizeRoutineGoalKey(selectedMember?.objetivo || 'general'));
      setTargetGenderDraft('unisex');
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

  const handleEmptyDraftDay = (idxToEmpty) => {
    updateDraftDays((days) =>
      days.map((d, idx) => (idx === idxToEmpty ? { ...d, exercises: [] } : d))
    );
    setEditingCell(null);
    setEditingNoteUid(null);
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

  const handleUnlinkSupersetGroup = (groupKey) => {
    if (!groupKey) return;
    const targetGroup = String(groupKey).trim();
    updateDraftDays((days) =>
      days.map((d, dIdx) => {
        if (dIdx !== selectedDayIdx) return d;
        const cleaned = (d.exercises || []).map((ex) => {
          if (String(ex?.supersetGroup || '').trim() !== targetGroup) return ex;
          const next = { ...ex };
          delete next.supersetGroup;
          delete next.supersetLabel;
          delete next.supersetId;
          return next;
        });
        return { ...d, exercises: normalizeSupersetGroups(cleaned) };
      })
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
    const nextDays = buildRoutineDaysFromParsedText(parsed);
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

  const validateAndBuildRoutinePayloadDays = () => {
    if (!Array.isArray(activeDays) || activeDays.length < 1 || activeDays.length > 7) {
      setSaveNoticeIsError(true);
      setSaveNotice('La rutina debe tener entre 1 y 7 días configurados antes de guardar.');
      return null;
    }
    const emptyDayIdx = activeDays.findIndex(
      (d) => !Array.isArray(d?.exercises) || d.exercises.length === 0
    );
    if (emptyDayIdx !== -1) {
      const emptyLabel = activeDays[emptyDayIdx]?.label || `Día ${emptyDayIdx + 1}`;
      setSelectedDayIdx(emptyDayIdx);
      setHighlightedEmptyDayIdx(emptyDayIdx);
      setSaveNoticeIsError(true);
      setSaveNotice(`El ${emptyLabel} no tiene ejercicios. Agrega al menos uno antes de guardar.`);
      return null;
    }
    for (let dIdx = 0; dIdx < activeDays.length; dIdx += 1) {
      const d = activeDays[dIdx];
      const dayLabel = d?.label || `Día ${dIdx + 1}`;
      const exList = Array.isArray(d?.exercises) ? d.exercises : [];
      for (let eIdx = 0; eIdx < exList.length; eIdx += 1) {
        const ex = exList[eIdx];
        const cleanExName = String(
          ex?.name ?? ex?.nombre ?? ex?.ejercicio ?? ex?.exercise_name ?? ''
        ).trim();
        if (!cleanExName) {
          setSelectedDayIdx(dIdx);
          setHighlightedEmptyDayIdx(dIdx);
          setSaveNoticeIsError(true);
          setSaveNotice(`En ${dayLabel}, el ejercicio #${eIdx + 1} no tiene nombre.`);
          return null;
        }
      }
    }
    const daysConfig = activeDays.map((d, idx) => {
      const usedDayUids = new Set();
      return {
        dayIndex: idx + 1,
        label: d?.label || `Día ${idx + 1}`,
        focus: d?.focus || '',
        modified_by_member: false,
        last_modified_by: activeUser?.rol === 'Coach' ? 'coach' : 'admin',
        exercises: normalizeSupersetGroups(d?.exercises || []).map((ex, eIdx) => {
          const restSeconds = parseRestSeconds(ex);
          let finalUid = String(ex?.uid || '').trim() || `EX-${idx + 1}-${eIdx + 1}`;
          if (usedDayUids.has(finalUid)) {
            let bump = eIdx + 1;
            while (usedDayUids.has(`${finalUid}-${bump}`)) bump += 1;
            finalUid = `${finalUid}-${bump}`;
          }
          usedDayUids.add(finalUid);
          return {
            ...ex,
            uid: finalUid,
            rest_seconds: restSeconds,
            rest: `${restSeconds}s`,
            tempo: String(ex?.tempo || '').trim(),
            dropset: Boolean(ex?.dropset || ex?.drop_set),
          };
        }),
      };
    });
    const flatExercises = daysConfig.flatMap((d) =>
      (d.exercises || []).map((ex) => ({
        ...ex,
        dayIndex: d.dayIndex,
        dayLabel: d.label,
        dayFocus: d.focus,
      }))
    );
    return { daysConfig, flatExercises };
  };

  const handleSaveMethodologyToMemberRoutines = async () => {
    if (!onSaveMemberRoutine || isSavingRoutine || !canEditCoach) return;
    const built = validateAndBuildRoutinePayloadDays();
    if (!built) return;
    const { daysConfig, flatExercises } = built;

    setHighlightedEmptyDayIdx(null);
    setIsSavingRoutine(true);
    setSaveNotice('');
    setSaveNoticeIsError(false);
    try {
      const isGen = !selectedMember;
      const isCreatingNewSlot = Boolean(!isGen && selectedRoutineId === '__new__');
      const explicitTemplateId = isGen ? String(selectedGeneralTemplateId || '').trim() : '';
      const matchingSavedRoutine = isGen
        ? explicitTemplateId
          ? generalCloudTemplates.find((r) => String(r?.id || '') === explicitTemplateId) ||
            (lastSavedRoutine?.is_general && String(lastSavedRoutine.id || '') === explicitTemplateId
              ? lastSavedRoutine
              : null)
          : null
        : isCreatingNewSlot
        ? null
        : [lastSavedRoutine, savedCloudRoutineForMember].find(
            (r) =>
              r &&
              !r.is_general &&
              !r.is_custom_week_virtual &&
              String(r.member_id || '') === String(selectedMember.id || '')
          );
      const forceNewGenTemplate = Boolean(isGen && !matchingSavedRoutine?.id);
      const coachMeta = resolveDraftCoachMeta();
      const methToSave = resolvedMethodologyName;
      const res = await onSaveMemberRoutine({
        id: matchingSavedRoutine?.id || '',
        gym_id: normalizedActiveGymId,
        is_general: isGen,
        forceNewTemplate: forceNewGenTemplate,
        member_id: isGen ? null : selectedMember.id,
        member_name: isGen ? 'General' : String(selectedMember.nombre || selectedMember.name || 'Socio'),
        coach_id: coachMeta.coach_id,
        assigned_by_name: coachMeta.assigned_by_name,
        coach_name: coachMeta.coach_name,
        assigned_by_role: coachMeta.assigned_by_role,
        last_modified_by: coachMeta.assigned_by_role === 'Coach' ? 'coach' : 'admin',
        goal: normalizeRoutineGoalKey(goalDraft),
        target_gender: normalizeRoutineTargetGender(targetGenderDraft),
        methodology: methToSave,
        days_per_week: daysConfig.length,
        maxRoutines: isGen ? 1 : memberMaxRoutines,
        createNewSlot: isCreatingNewSlot,
        title: `${methToSave} (${daysConfig.length} días)`,
        days_config: daysConfig,
        exercises: flatExercises,
      });
      if (res?.ok && res?.routine) {
        setLastSavedRoutine(res.routine);
        if (!isGen && res.routine.id) {
          setSelectedRoutineId(String(res.routine.id));
        }
        setSelectedGeneralTemplateId(isGen && res.routine.id ? String(res.routine.id) : '');
        setOverrideDays(null);
        setCloudUpdateNotice(false);
        setHighlightedEmptyDayIdx(null);
        setSaveNoticeIsError(false);
        const savedMethRaw = String(res.routine.methodology || '').trim();
        if (savedMethRaw) {
          setCustomMethodologyName(savedMethRaw);
        }
        if (res.routine.goal) {
          setGoalDraft(normalizeRoutineGoalKey(res.routine.goal));
        }
        if (res.routine.target_gender) {
          setTargetGenderDraft(normalizeRoutineTargetGender(res.routine.target_gender));
        }
        const savedDaysLen = Number(res.routine.days_per_week || res.routine.days?.length);
        if (savedDaysLen > 0) {
          setDaysPerWeekDraft(savedDaysLen);
          setSelectedDayIdx((prevIdx) => Math.min(prevIdx, Math.max(0, savedDaysLen - 1)));
        }
        if (selectedMember?.id && onSaveMember) {
          const savedGoalKey = normalizeRoutineGoalKey(res.routine.goal || goalDraft);
          if (savedGoalKey !== 'general') {
            await onSaveMember({
              id: selectedMember.id,
              objetivo: getRoutineGoalLabel(savedGoalKey),
            });
          }
        }
        setRoutineToast('Rutina actualizada en tiempo real');
        setSaveNotice(res?.message || `Rutina "${methToSave}" guardada correctamente.`);
      } else {
        setSaveNoticeIsError(true);
        setSaveNotice(res?.error || res?.message || 'Error guardando rutina en la nube.');
      }
    } catch (err) {
      setSaveNoticeIsError(true);
      setSaveNotice(err?.message || 'Error guardando rutina en Supabase.');
    } finally {
      setIsSavingRoutine(false);
    }
  };

  const handleSaveCurrentAsGeneralTemplate = async () => {
    if (!onSaveMemberRoutine || isSavingTemplate || !canEditCoach) return;
    const built = validateAndBuildRoutinePayloadDays();
    if (!built) {
      setTemplateDrawerNotice('Revisa que todos los días de la rutina tengan al menos 1 ejercicio con nombre.');
      return;
    }
    const { daysConfig, flatExercises } = built;
    const cleanTitle =
      String(newTemplateTitleDraft || '').trim() ||
      `${resolvedMethodologyName} (${daysConfig.length} días)`;
    const coachMeta = resolveDraftCoachMeta();
    setIsSavingTemplate(true);
    setTemplateDrawerNotice('');
    try {
      const res = await onSaveMemberRoutine({
        id: '',
        gym_id: normalizedActiveGymId,
        is_general: true,
        forceNewTemplate: true,
        member_id: null,
        member_name: 'General',
        coach_id: coachMeta.coach_id,
        assigned_by_name: coachMeta.assigned_by_name,
        coach_name: coachMeta.coach_name,
        assigned_by_role: coachMeta.assigned_by_role,
        goal: normalizeRoutineGoalKey(goalDraft),
        target_gender: normalizeRoutineTargetGender(targetGenderDraft),
        methodology: resolvedMethodologyName,
        days_per_week: daysConfig.length,
        maxRoutines: 1,
        title: cleanTitle,
        days_config: daysConfig,
        exercises: flatExercises,
      });
      if (res?.ok && res?.routine) {
        setNewTemplateTitleDraft('');
        setTemplateDrawerNotice(`✓ Plantilla "${cleanTitle}" guardada en Plantillas del gym.`);
        setRoutineToast(`Plantilla "${cleanTitle}" guardada`);
      } else {
        setTemplateDrawerNotice(res?.message || 'No se pudo guardar la plantilla.');
      }
    } catch (err) {
      setTemplateDrawerNotice(err?.message || 'Error guardando plantilla.');
    } finally {
      setIsSavingTemplate(false);
    }
  };

  const handleDeleteGeneralTemplate = async (tpl) => {
    if (!tpl?.id || deletingTemplateId || !canEditCoach) return;
    setDeletingTemplateId(String(tpl.id));
    setTemplateDrawerNotice('');
    try {
      const res = onDeleteMemberRoutine
        ? await onDeleteMemberRoutine(tpl)
        : await deleteMemberRoutineInCloud(tpl.id, tpl.gym_id || normalizedActiveGymId);
      if (res?.ok) {
        setConfirmDeleteTemplateId('');
        if (selectedGeneralTemplateId === String(tpl.id)) {
          setSelectedGeneralTemplateId('');
        }
        setTemplateDrawerNotice(res.message || 'Plantilla eliminada ✓');
      } else {
        setTemplateDrawerNotice(res?.message || 'No se pudo eliminar la plantilla.');
      }
    } finally {
      setDeletingTemplateId('');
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
    const baseList = Array.isArray(exerciseCatalog?.all) ? exerciseCatalog.all : [];
    return baseList.filter((item) => {
      if (!item) return false;
      if (catalogMuscleFilter !== 'Todos' && item.muscle_group !== catalogMuscleFilter) {
        return false;
      }
      if (catalogEquipmentFilter !== 'Todos' && item.equipment_type !== catalogEquipmentFilter) {
        return false;
      }
      return true;
    });
  }, [exerciseCatalog, catalogMuscleFilter, catalogEquipmentFilter]);

  const memberInjuryLabel =
    selectedMember?.injury_zone && selectedMember.injury_zone !== 'none'
      ? INJURY_ZONE_LABELS[selectedMember.injury_zone] || selectedMember.injury_zone
      : '';

  return (
    <div className="w-full max-w-full overflow-x-clip space-y-4 pb-8">
      {/* Header compacto (1 fila) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <h1 className="text-xl sm:text-2xl font-black tracking-tight text-zinc-900">Rutinas</h1>
          {!canEditCoach && (
            <span className="inline-flex items-center gap-1 rounded-full border border-zinc-300 bg-slate-100 px-2.5 py-0.5 text-[11px] font-extrabold text-zinc-700">
              Solo lectura
            </span>
          )}
          {isSavingRoutine ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-extrabold text-blue-700">
              <span className="h-1.5 w-1.5 rounded-full bg-blue-600 animate-pulse" />
              Enviando...
            </span>
          ) : hasUnsavedChanges ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-800">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
              Cambios sin guardar
            </span>
          ) : selectedMember && !hasAssignedPersonalRoutine ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200/80 bg-amber-50/70 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
              Vista previa · sin asignar al celular
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-700">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              {selectedMember ? 'Activa en celular del socio' : 'Sincronizado'}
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
            onClick={() => {
              setTemplateDrawerNotice('');
              setConfirmDeleteTemplateId('');
              setTemplatesDrawerOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-950 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-[#E10600] transition cursor-pointer shadow-xs"
          >
            <LayoutTemplate className="h-3.5 w-3.5" />
            <span>Plantillas ({generalCloudTemplates.length})</span>
          </button>
        </div>
      </div>

      {/* Aviso de calentamiento colapsado por defecto */}
      {showWarmupBanner && <CoachWarmupBanner />}

      {cloudUpdateNotice && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950 shadow-2xs">
          <span className="font-bold">
            Hay una actualización reciente en la nube para esta rutina. Tus cambios locales siguen protegidos.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleReloadCloudVersion}
              className="rounded-xl bg-amber-900 px-3 py-1.5 text-[11px] font-extrabold text-white hover:bg-amber-950 cursor-pointer"
            >
              Recargar versión de la nube
            </button>
            <button
              type="button"
              onClick={() => setCloudUpdateNotice(false)}
              className="rounded-lg p-1 text-amber-800 hover:bg-amber-100 cursor-pointer"
              aria-label="Cerrar aviso"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Barra del Socio Activo (tarjeta blanca limpia) */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-sm space-y-3.5">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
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

            <div className="min-w-0 flex-1 space-y-1.5">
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

                {selectedMember && (
                  hasUnsavedChanges ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-800">
                      <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                      Cambios sin guardar
                    </span>
                  ) : hasAssignedPersonalRoutine ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-800">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                      Activa en celular del socio
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50/70 px-2.5 py-0.5 text-[11px] font-bold text-zinc-700">
                      <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                      Vista previa · sin asignar al celular
                    </span>
                  )
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  aria-label="Objetivo de la rutina"
                  disabled={!canEditCoach}
                  value={goalDraft}
                  onChange={(e) => setGoalDraft(e.target.value)}
                  className="rounded-full border border-zinc-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-bold text-zinc-800 focus:border-[#E10600] focus:outline-none cursor-pointer disabled:opacity-75 disabled:cursor-default"
                >
                  {ROUTINE_GOAL_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>

                {!selectedMember && (
                  <select
                    aria-label="Dirigido a"
                    disabled={!canEditCoach}
                    value={targetGenderDraft}
                    onChange={(e) => setTargetGenderDraft(e.target.value)}
                    className="rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-[11px] font-bold text-sky-900 focus:border-[#E10600] focus:outline-none cursor-pointer disabled:opacity-75 disabled:cursor-default"
                  >
                    {ROUTINE_TARGET_GENDER_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                )}

                <select
                  aria-label="Coach responsable"
                  disabled={!canEditCoach}
                  value={selectedCoachIdDraft}
                  onChange={(e) => setSelectedCoachIdDraft(e.target.value)}
                  className="rounded-full border border-zinc-200 bg-white px-2.5 py-0.5 text-[11px] font-bold text-zinc-800 focus:border-[#E10600] focus:outline-none cursor-pointer disabled:opacity-75 disabled:cursor-default max-w-[200px]"
                >
                  <option value="">Oficial del Gimnasio</option>
                  {activeGymCoaches.map((c) => (
                    <option key={`rp-coach-${c.id}`} value={String(c.id)}>
                      Coach: {c.name}
                    </option>
                  ))}
                  {legacyCoachNameDraft && (
                    <option value="__legacy__">
                      Anterior: {legacyCoachNameDraft}
                    </option>
                  )}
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
                  {resolvedMethodologyName} · {nonEmptyDaysCount}{' '}
                  {nonEmptyDaysCount === 1 ? 'día' : 'días'}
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
            {canEditCoach &&
              viewMode === 'auto' &&
              (hasUnsavedChanges || (selectedMember && !hasAssignedPersonalRoutine)) && (
                <button
                  type="button"
                  disabled={isSavingRoutine}
                  onClick={handleSaveMethodologyToMemberRoutines}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#E10600] px-3.5 py-2 text-xs font-extrabold text-white hover:brightness-110 disabled:opacity-50 transition cursor-pointer shadow-sm"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>{isSavingRoutine ? 'Enviando...' : 'Guardar y enviar al socio'}</span>
                </button>
              )}

            {viewMode !== 'auto' && (
              <button
                type="button"
                onClick={() => setViewMode('auto')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-950 px-3 py-2 text-xs font-extrabold text-white hover:bg-zinc-800 transition cursor-pointer shadow-xs"
              >
                <Dumbbell className="h-3.5 w-3.5" />
                <span>Volver a rutina</span>
              </button>
            )}

            <div className="relative" ref={shareMenuRef}>
              <button
                type="button"
                onClick={() => setShareMenuOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-bold text-zinc-800 hover:border-zinc-400 transition cursor-pointer"
              >
                <Share2 className="h-3.5 w-3.5 text-zinc-600" />
                <span>Compartir / PDF</span>
                <ChevronDown className={`h-3.5 w-3.5 text-zinc-500 transition ${shareMenuOpen ? 'rotate-180' : ''}`} />
              </button>

              {shareMenuOpen && (
                <div className="absolute left-0 xl:left-auto xl:right-0 mt-1.5 w-56 rounded-2xl border border-zinc-200 bg-white p-1.5 shadow-xl z-40 space-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setPdfScopeMode('weekly');
                      setWaPreviewMode('weekly');
                      downloadWeeklyRoutinePdf(routinePlanData);
                      setPdfNotice('PDF semanal descargado.');
                      setShareMenuOpen(false);
                    }}
                    className="w-full rounded-xl px-3 py-2 text-left text-xs font-bold text-zinc-800 hover:bg-slate-100 flex items-center gap-2 cursor-pointer"
                  >
                    <FileDown className="h-3.5 w-3.5 text-zinc-600" />
                    <span>PDF Semanal</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPdfScopeMode('monthly');
                      setWaPreviewMode('monthly');
                      downloadMonthlyRoutinePdf(routinePlanData);
                      setPdfNotice('PDF mensual descargado.');
                      setShareMenuOpen(false);
                    }}
                    className="w-full rounded-xl px-3 py-2 text-left text-xs font-bold text-zinc-800 hover:bg-slate-100 flex items-center gap-2 cursor-pointer"
                  >
                    <FileDown className="h-3.5 w-3.5 text-zinc-600" />
                    <span>PDF Mensual</span>
                  </button>
                  <div className="my-1 border-t border-zinc-100" />
                  <button
                    type="button"
                    onClick={() => {
                      handleSendPdfWhatsApp();
                      setShareMenuOpen(false);
                    }}
                    className="w-full rounded-xl px-3 py-2 text-left text-xs font-bold text-emerald-800 hover:bg-emerald-50 flex items-center gap-2 cursor-pointer"
                  >
                    <ExternalLink className="h-3.5 w-3.5 text-emerald-600" />
                    <span>Enviar por WhatsApp</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleCopyWhatsAppMessage();
                      setShareMenuOpen(false);
                    }}
                    className="w-full rounded-xl px-3 py-2 text-left text-xs font-bold text-zinc-700 hover:bg-slate-100 flex items-center gap-2 cursor-pointer"
                  >
                    {copiedWa ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5 text-zinc-500" />
                    )}
                    <span>{copiedWa ? 'Texto copiado' : 'Copiar texto WhatsApp'}</span>
                  </button>
                </div>
              )}
            </div>

            {canEditCoach && (
              <button
                type="button"
                onClick={() => setViewMode(viewMode === 'coach_manual' ? 'auto' : 'coach_manual')}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition cursor-pointer ${
                  viewMode === 'coach_manual'
                    ? 'border-zinc-950 bg-zinc-950 text-white'
                    : 'border-zinc-200 bg-white text-zinc-600 hover:border-zinc-400 hover:text-zinc-950'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Modo avanzado</span>
              </button>
            )}
          </div>
        </div>

        {/* Selector de múltiples rutinas del socio cuando aplica (cupo > 1) */}
        {selectedMember &&
          (memberPersonalRoutines.length > 1 ||
            selectedRoutineId === '__new__' ||
            (canEditCoach && memberPersonalRoutines.length >= 1 && memberPersonalRoutines.length < memberMaxRoutines)) && (
            <div className="flex flex-wrap items-center gap-1.5 pt-2.5 border-t border-zinc-100">
              <span className="text-[11px] font-black uppercase tracking-wider text-zinc-500 mr-1">
                Planes asignados ({memberPersonalRoutines.length}/{memberMaxRoutines}):
              </span>
              {memberPersonalRoutines.map((rt, rIdx) => {
                const rtId = String(rt.id || '');
                const isSelectedSlot =
                  selectedRoutineId !== '__new__' &&
                  String(savedCloudRoutineForMember?.id || '') === rtId;
                const rtDaysCount = Number(rt.days_per_week || rt.days?.length || 0) || 5;
                const rtTitle = String(rt.methodology || rt.title || `Rutina ${rIdx + 1}`).trim();
                return (
                  <button
                    key={rtId || `slot-${rIdx}`}
                    type="button"
                    onClick={() => handleSelectRoutineSlot(rtId)}
                    className={`rounded-full border px-3 py-1 text-xs font-extrabold transition cursor-pointer ${
                      isSelectedSlot
                        ? 'border-zinc-950 bg-zinc-950 text-white shadow-2xs'
                        : 'border-zinc-200 bg-slate-50 text-zinc-700 hover:border-zinc-400 hover:text-zinc-950'
                    }`}
                  >
                    {rtTitle} · {rtDaysCount}d
                  </button>
                );
              })}
              {canEditCoach && memberPersonalRoutines.length < memberMaxRoutines && (
                <button
                  type="button"
                  onClick={() => handleSelectRoutineSlot('__new__')}
                  className={`inline-flex items-center gap-1 rounded-full border border-dashed px-3 py-1 text-xs font-extrabold transition cursor-pointer ${
                    selectedRoutineId === '__new__'
                      ? 'border-[#E10600] bg-red-50 text-[#E10600]'
                      : 'border-zinc-300 bg-white text-zinc-700 hover:border-[#E10600] hover:text-[#E10600]'
                  }`}
                >
                  <Plus className="h-3 w-3" />
                  <span>Nueva rutina</span>
                </button>
              )}
            </div>
          )}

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
                const hasMemberSelfEdit = (Array.isArray(memberRoutines) ? memberRoutines : []).some(
                  (r) =>
                    !r?.is_general &&
                    String(r?.member_id || '') === String(m.id || '') &&
                    normalizeScopedGymId(r?.gym_id) === normalizedActiveGymId &&
                    (r?.last_modified_by === 'member' ||
                      (Array.isArray(r?.days) && r.days.some((d) => Boolean(d?.modified_by_member))))
                );
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleSafeSelectMember(m.id)}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer inline-flex items-center gap-1.5 ${
                      isSel
                        ? 'border-zinc-950 bg-zinc-950 text-white'
                        : hasMemberSelfEdit
                        ? 'border-red-300 bg-red-50 text-red-900 hover:border-[#E10600]'
                        : 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-400 hover:bg-slate-50'
                    }`}
                  >
                    {hasMemberSelfEdit && (
                      <span
                        title="Modificado por el socio"
                        className="h-2 w-2 rounded-full bg-[#E10600] animate-pulse shrink-0"
                      />
                    )}
                    <span>{m.nombre || m.name}</span>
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
      {viewMode === 'requests' && (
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
          embeddedInAdmin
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
          {selectedMember &&
            savedCloudRoutineForMember &&
            !savedCloudRoutineForMember.is_general &&
            (savedCloudRoutineForMember.last_modified_by === 'member' ||
              activeDays.some((d) => Boolean(d?.modified_by_member))) && (() => {
                const modAtRaw =
                  savedCloudRoutineForMember.last_modified_at ||
                  activeDays.find((d) => d?.modified_at)?.modified_at ||
                  '';
                const modSummary =
                  savedCloudRoutineForMember.last_change_summary ||
                  activeDays.find((d) => d?.modified_note)?.modified_note ||
                  'Cambió un día desde /mi-gym';
                const modTimeStr = modAtRaw
                  ? new Intl.DateTimeFormat('es-MX', {
                      timeZone: 'America/Mexico_City',
                      day: '2-digit',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                      hour12: true,
                    }).format(new Date(modAtRaw))
                  : '';
                return (
                  <div
                    role="status"
                    className="rounded-2xl border border-red-200 bg-red-50/90 px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2 text-red-900 font-bold min-w-0">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#E10600] animate-pulse shrink-0" />
                      <span className="truncate sm:whitespace-normal">
                        Modificado por el socio{modTimeStr ? ` · ${modTimeStr}` : ''} · {modSummary}
                      </span>
                    </div>
                    {canEditCoach && (
                      <button
                        type="button"
                        disabled={isSavingRoutine}
                        onClick={handleSaveMethodologyToMemberRoutines}
                        className="shrink-0 rounded-xl bg-[#E10600] px-3 py-1.5 text-[11px] font-black text-white hover:brightness-110 cursor-pointer disabled:opacity-50"
                      >
                        Marcar revisado
                      </button>
                    )}
                  </div>
                );
              })()}

          {/* Franja visible de Plantillas listas (colapsable) */}
          {generalCloudTemplates.length > 0 && (
            <section className="rounded-2xl border border-zinc-200 bg-white p-3.5 sm:p-4 shadow-2xs space-y-3 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setTemplatesStripOverride(!isTemplatesStripOpen)}
                  className="inline-flex items-center gap-2 text-left cursor-pointer group"
                >
                  <LayoutTemplate className="h-4 w-4 text-[#E10600] shrink-0" />
                  <span className="text-xs sm:text-sm font-black text-zinc-900">
                    Plantillas listas ({generalCloudTemplates.length})
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 text-zinc-500 transition ${
                      isTemplatesStripOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                <div className="flex flex-wrap items-center gap-1.5">
                  {isTemplatesStripOpen && (
                    <div className="flex flex-wrap items-center gap-1">
                      {[
                        { id: 'all', label: 'Todas' },
                        { id: 'hombre', label: 'Hombre' },
                        { id: 'mujer', label: 'Mujer' },
                        { id: 'general', label: 'General' },
                      ].map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setStripAudienceFilter(f.id)}
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold transition cursor-pointer ${
                            stripAudienceFilter === f.id
                              ? 'border-zinc-950 bg-zinc-950 text-white'
                              : 'border-zinc-200 bg-slate-50 text-zinc-600 hover:border-zinc-400 hover:text-zinc-950'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setTemplateDrawerNotice('');
                      setConfirmDeleteTemplateId('');
                      setTemplatesDrawerTab('saved');
                      setTemplatesDrawerOpen(true);
                    }}
                    className="rounded-xl border border-zinc-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-zinc-700 hover:border-zinc-400 hover:text-zinc-950 transition cursor-pointer"
                  >
                    Gestionar / Crear
                  </button>
                </div>
              </div>

              {isTemplatesStripOpen && !isCoachSession && activeGymCoaches.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span className="text-[11px] font-bold text-zinc-500 mr-0.5">Coach:</span>
                  {[
                    { id: 'all', label: 'Todos' },
                    { id: 'official', label: 'Oficial del Gym' },
                    ...activeGymCoaches.map((c) => ({
                      id: String(c.id),
                      label: String(c.name || 'Coach').trim(),
                    })),
                  ].map((cf) => (
                    <button
                      key={`rp-cf-${cf.id}`}
                      type="button"
                      onClick={() => setStripCoachFilter(cf.id)}
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold transition cursor-pointer ${
                        stripCoachFilter === cf.id
                          ? 'border-[#E10600] bg-[#E10600] text-white'
                          : 'border-zinc-200 bg-slate-50 text-zinc-600 hover:border-zinc-400 hover:text-zinc-950'
                      }`}
                    >
                      {cf.label}
                    </button>
                  ))}
                </div>
              )}

              {isTemplatesStripOpen && (
                stripTemplatesList.length === 0 ? (
                  <p className="text-xs text-zinc-500 py-1">
                    No hay plantillas en este filtro.
                  </p>
                ) : (
                  <div className="flex items-stretch gap-2.5 overflow-x-auto pb-1.5">
                    {stripTemplatesList.map((tpl, idx) => {
                      const tplKey = String(tpl.id || `${tpl.title || 'tpl'}-${idx}`);
                      const isTplLoaded =
                        Boolean(selectedGeneralTemplateId) && selectedGeneralTemplateId === tplKey;
                      const daysList = Array.isArray(tpl.days) ? tpl.days : [];
                      const activeTplDaysCount =
                        daysList.filter((d) => Array.isArray(d?.exercises) && d.exercises.length > 0)
                          .length || Number(tpl.days_per_week || daysList.length) || 4;
                      const metaRaw = normalizeText(
                        `${tpl.title || ''} ${tpl.methodology || ''} ${tpl.goal || ''}`
                      );
                      const levelLabel = /\bprincipiante\b/.test(metaRaw)
                        ? 'Principiante'
                        : /\bavanzado\b|\bcompetidor\b/.test(metaRaw)
                        ? 'Avanzado'
                        : 'Intermedio';
                      const shortTitle = String(tpl.title || tpl.methodology || `Plantilla ${idx + 1}`).trim();
                      return (
                        <div
                          key={`strip-${tplKey}`}
                          className={`w-[235px] shrink-0 rounded-2xl border p-3 flex flex-col justify-between gap-2.5 transition ${
                            isTplLoaded
                              ? 'border-[#E10600] bg-red-50/40 ring-1 ring-[#E10600]/30'
                              : 'border-zinc-200 bg-slate-50/70 hover:border-zinc-300 hover:bg-white'
                          }`}
                        >
                          <div className="space-y-1">
                            <div className="text-xs font-black text-zinc-950 leading-snug line-clamp-2">
                              {shortTitle}
                            </div>
                            <div className="flex flex-wrap items-center gap-1 text-[10px] font-bold text-zinc-600">
                              <span className="rounded-md bg-white border border-zinc-200 px-1.5 py-0.5">
                                {activeTplDaysCount} días
                              </span>
                              <span className="rounded-md bg-sky-50 border border-sky-200 px-1.5 py-0.5 text-sky-900">
                                {getRoutineTargetGenderLabel(tpl.target_gender)}
                              </span>
                              <span className="rounded-md bg-white border border-zinc-200 px-1.5 py-0.5 text-[#E10600]">
                                {getRoutineGoalLabel(tpl.goal)}
                              </span>
                              <span className="rounded-md bg-white border border-zinc-200 px-1.5 py-0.5">
                                {levelLabel}
                              </span>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleSelectGeneralCloudTemplate(tpl)}
                            className={`w-full rounded-xl px-3 py-1.5 text-[11px] font-extrabold transition cursor-pointer ${
                              isTplLoaded
                                ? 'bg-[#E10600] text-white'
                                : 'bg-zinc-950 text-white hover:bg-[#E10600]'
                            }`}
                          >
                            {isTplLoaded ? 'Cargada en borrador' : 'Usar plantilla'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )
              )}
            </section>
          )}

          {/* Pestañas de Días con contador y alerta visual si algún día está vacío */}
          <div className="flex flex-wrap items-center gap-2">
            {activeDays.map((d, idx) => {
              const isDayActive = idx === selectedDayIdx;
              const shortFocus = String(d?.focus || '').trim();
              const exCount = Array.isArray(d?.exercises) ? d.exercises.length : 0;
              const isEmptyDay = exCount === 0;
              const isHighlightedEmpty = highlightedEmptyDayIdx === idx && isEmptyDay;
              const isMemberEditedDay = Boolean(d?.modified_by_member);
              return (
                <div
                  key={`${d.label}-${idx}`}
                  className={`inline-flex items-center rounded-full border transition ${
                    isDayActive
                      ? isHighlightedEmpty
                        ? 'border-amber-600 bg-amber-600 text-white shadow-sm'
                        : 'border-[#E10600] bg-[#E10600] text-white shadow-sm'
                      : isEmptyDay
                      ? 'border-amber-300 bg-amber-50 text-amber-900 hover:border-amber-500'
                      : isMemberEditedDay
                      ? 'border-red-300 bg-red-50 text-red-900 hover:border-[#E10600]'
                      : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400 hover:text-zinc-950'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDayIdx(idx);
                      setHighlightedEmptyDayIdx(null);
                      setEditingCell(null);
                      setEditingNoteUid(null);
                    }}
                    className="px-4 py-2 text-xs sm:text-sm font-extrabold cursor-pointer inline-flex items-center gap-1.5"
                  >
                    {(isEmptyDay || isMemberEditedDay) && (
                      <span
                        className={`h-2 w-2 rounded-full shrink-0 ${
                          isMemberEditedDay
                            ? isDayActive
                              ? 'bg-white'
                              : 'bg-[#E10600] animate-pulse'
                            : isDayActive
                            ? 'bg-amber-200'
                            : 'bg-amber-500'
                        }`}
                      />
                    )}
                    <span>
                      {d.label} · {exCount}
                      {isDayActive && shortFocus ? ` · ${shortFocus}` : ''}
                    </span>
                    {isMemberEditedDay && (
                      <span
                        className={`rounded-full px-1.5 py-0.2 text-[9px] font-black uppercase ${
                          isDayActive
                            ? 'bg-white/25 text-white'
                            : 'bg-[#E10600] text-white'
                        }`}
                      >
                        Socio
                      </span>
                    )}
                  </button>
                </div>
              );
            })}

            {canEditCoach && activeDays.length < 7 && (
              <button
                type="button"
                onClick={handleAddDraftDay}
                className="inline-flex items-center gap-1 rounded-full border border-dashed border-zinc-400 bg-white px-3.5 py-2 text-xs font-extrabold text-zinc-800 hover:border-[#E10600] hover:text-[#E10600] transition cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Día</span>
              </button>
            )}
          </div>

          {/* Lista limpia de ejercicios del día activo */}
          <div className="space-y-3">
            {!currentDayPlan.exercises || currentDayPlan.exercises.length === 0 ? (
              <div
                className={`rounded-2xl border border-dashed p-8 text-center space-y-3 ${
                  highlightedEmptyDayIdx === selectedDayIdx
                    ? 'border-amber-400 bg-amber-50/70'
                    : 'border-zinc-300 bg-white'
                }`}
              >
                <p className="text-sm font-bold text-zinc-800">
                  {currentDayPlan.label} aún no tiene ejercicios.
                </p>
                <p className="text-xs text-zinc-500">
                  Agrega al menos un ejercicio o aplica una plantilla para poder guardar.
                </p>
                {canEditCoach && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuickPickerSearch('');
                      setQuickPickerMuscle('Todos');
                      setQuickPickerMode({ type: 'add' });
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-950 px-4 py-2 text-xs font-extrabold text-white hover:bg-[#E10600] transition cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Agregar ejercicio a {currentDayPlan.label}</span>
                  </button>
                )}
              </div>
            ) : (
              (() => {
                const dayExList = Array.isArray(currentDayPlan?.exercises) ? currentDayPlan.exercises : [];
                const daySsMeta = resolveSupersetSequenceMeta(dayExList) || {};
                const daySsMetaList = Array.isArray(daySsMeta)
                  ? daySsMeta
                  : Object.values(daySsMeta);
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
                  const canLinkWithNext = Boolean(
                    canEditCoach &&
                      idx < dayExList.length - 1 &&
                      !isLinkedWithNext &&
                      !/\s+VS\s+/i.test(exName) &&
                      !/\s+VS\s+/i.test(
                        String(nextEx?.name || nextEx?.ejercicio || nextEx?.exercise_name || '')
                      ) &&
                      (!ss || daySsMetaList.filter((m) => m && m.group === ss.group).length < 3)
                  );
                  const badgeText = ss
                    ? `${ss.label} ${ss.group}${ss.position}`
                    : ex.methodBadge || ex.supersetGroup || 'SUPERSERIE VS';

                  return (
                    <div key={ex.uid || `${exName}-${idx}`}>
                      <div className="rounded-2xl border border-zinc-200 bg-white p-3.5 sm:p-4 shadow-2xs space-y-2.5">
                        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0 flex-1">
                            <span
                              className={`flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl border font-mono text-xs font-black ${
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

                          {/* Series · Reps · Descanso + chips sutiles + controles de fila */}
                          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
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
                                className={`rounded-xl border px-2.5 py-1.5 font-mono text-[11px] font-bold transition cursor-pointer disabled:cursor-default ${
                                  tempoText
                                    ? 'border-indigo-300 bg-indigo-50 text-indigo-800 hover:border-indigo-400'
                                    : 'border-zinc-200/80 bg-white text-zinc-400 hover:border-zinc-300 hover:text-zinc-700'
                                }`}
                                title="Clic para definir tempo (ej. 3-1-1-0)"
                              >
                                {tempoText ? `Tempo ${tempoText}` : 'Tempo'}
                              </button>
                            )}

                            {canEditCoach && (
                              <button
                                type="button"
                                onClick={() => handleToggleExerciseDropset(ex.uid)}
                                className={`rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition cursor-pointer ${
                                  isDropset
                                    ? 'border-amber-300 bg-amber-50 text-amber-900 font-black'
                                    : 'border-zinc-200/80 bg-white text-zinc-400 hover:border-zinc-300 hover:text-zinc-700'
                                }`}
                                title="Activar o desactivar Dropset"
                              >
                                {isDropset ? '⚡ Dropset' : 'Dropset'}
                              </button>
                            )}

                            {canEditCoach && (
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
                                className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition cursor-pointer ${
                                  noteText
                                    ? 'border-sky-300 bg-sky-50 text-sky-900'
                                    : 'border-zinc-200/80 bg-white text-zinc-400 hover:border-zinc-300 hover:text-zinc-700'
                                }`}
                              >
                                <MessageSquare className="h-3 w-3 shrink-0" />
                                <span>Nota</span>
                              </button>
                            )}

                            {canEditCoach && (
                              <div className="flex items-center gap-0.5 pl-1 border-l border-zinc-200">
                                {canLinkWithNext && (
                                  <button
                                    type="button"
                                    onClick={() => handleToggleSupersetWithNext(idx)}
                                    title="Enlazar en biserie o triserie con el siguiente ejercicio"
                                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-slate-50 px-2 py-1 text-[11px] font-bold text-zinc-600 hover:border-[#E10600] hover:bg-red-50 hover:text-[#E10600] transition cursor-pointer mr-0.5"
                                  >
                                    <Link2 className="h-3 w-3" />
                                    <span>Enlazar</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => handleMoveExerciseOrder(idx, -1)}
                                  title="Subir ejercicio"
                                  aria-label="Subir ejercicio"
                                  className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                                >
                                  <ChevronUp className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx >= dayExList.length - 1}
                                  onClick={() => handleMoveExerciseOrder(idx, 1)}
                                  title="Bajar ejercicio"
                                  aria-label="Bajar ejercicio"
                                  className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                                >
                                  <ChevronDown className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setQuickPickerSearch('');
                                    setQuickPickerMuscle('Todos');
                                    setQuickPickerMode({ type: 'swap', uid: ex.uid });
                                  }}
                                  title="Cambiar ejercicio"
                                  className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                                >
                                  <ArrowLeftRight className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveExerciseFromDay(ex.uid)}
                                  title="Quitar ejercicio"
                                  className="rounded-lg p-1.5 text-slate-600 hover:bg-red-50 hover:text-red-600 cursor-pointer"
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
                          <div className="flex items-center justify-between gap-2 px-1">
                            <span className="text-[11px] font-black uppercase tracking-wider text-[#E10600]">
                              ⚡ {u.supersetLabel || 'BISERIE'} {u.supersetGroup} ·{' '}
                              {u.items.map((_, pI) => (pI === 0 ? 'A' : pI === 1 ? 'B' : 'C')).join(' + ')}
                            </span>
                            {canEditCoach && (
                              <button
                                type="button"
                                onClick={() => handleUnlinkSupersetGroup(u.supersetGroup)}
                                className="rounded-full border border-red-200 bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#E10600] hover:bg-red-50 transition cursor-pointer"
                              >
                                Separar
                              </button>
                            )}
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
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setQuickPickerSearch('');
                    setQuickPickerMuscle('Todos');
                    setQuickPickerMode({ type: 'add' });
                  }}
                  className="flex-1 min-w-[220px] rounded-2xl border-2 border-dashed border-zinc-300 bg-white py-3.5 px-4 text-xs sm:text-sm font-extrabold text-zinc-700 hover:border-[#E10600] hover:text-[#E10600] hover:bg-red-50/30 transition flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span>Agregar ejercicio a {currentDayPlan.label}</span>
                </button>
                {(currentDayPlan.exercises?.length || 0) > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        typeof window === 'undefined' ||
                        window.confirm(`¿Vaciar todos los ejercicios de ${currentDayPlan.label}?`)
                      ) {
                        handleEmptyDraftDay(selectedDayIdx);
                      }
                    }}
                    className="rounded-2xl border border-zinc-200 bg-white px-3.5 py-3 text-xs font-bold text-slate-600 hover:border-zinc-400 hover:text-zinc-950 transition cursor-pointer"
                  >
                    Vaciar día
                  </button>
                )}
                {activeDays.length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        typeof window === 'undefined' ||
                        window.confirm(`¿Eliminar ${currentDayPlan.label} de la rutina?`)
                      ) {
                        handleRemoveDraftDay(selectedDayIdx);
                      }
                    }}
                    className="rounded-2xl border border-red-200 bg-red-50/60 px-3.5 py-3 text-xs font-bold text-red-600 hover:bg-red-100 transition cursor-pointer"
                  >
                    Eliminar día
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Barra Sticky inferior: Cambios sin guardar / Vista previa vs Activa en celular */}
          {canEditCoach &&
            (hasUnsavedChanges || (selectedMember && !hasAssignedPersonalRoutine) ? (
              <div className="sticky bottom-4 z-30 rounded-2xl bg-zinc-950 text-white px-4 py-3 shadow-2xl border border-white/10 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs sm:text-sm font-bold">
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-400 shrink-0" />
                  <span>
                    {hasUnsavedChanges
                      ? 'Cambios sin guardar'
                      : 'Vista previa · sin asignar al celular'}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {hasUnsavedChanges && (
                    <button
                      type="button"
                      disabled={isSavingRoutine}
                      onClick={handleDiscardDraft}
                      className="rounded-xl bg-zinc-800 px-3.5 py-2 text-xs font-bold text-zinc-200 hover:bg-zinc-700 disabled:opacity-50 transition cursor-pointer"
                    >
                      Descartar
                    </button>
                  )}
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
            ) : (
              <div className="sticky bottom-4 z-20 rounded-2xl border border-emerald-200 bg-emerald-50/95 backdrop-blur-xs text-emerald-900 px-4 py-2.5 shadow-sm flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-bold">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
                  <span>Activa en celular del socio</span>
                </div>
                <span className="text-[11px] font-semibold text-emerald-700">
                  {nonEmptyDaysCount} {nonEmptyDaysCount === 1 ? 'día' : 'días'} activos
                </span>
              </div>
            ))}
        </div>
      ) : viewMode === 'catalog' ? (
        /* Catálogo Filtrado de Ejercicios + Máquinas */
        <section className="rounded-2xl border border-zinc-200 bg-white p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-black text-zinc-900 flex items-center gap-2">
                <Dumbbell className="h-5 w-5 text-[#E10600]" />
                Catálogo de Ejercicios
              </h2>
              <p className="text-xs text-zinc-600 mt-0.5">
                {exerciseCatalog.all.length} ejercicios disponibles para tus rutinas y máquinas del gimnasio.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {canEditCoach && typeof onSaveGymExercise === 'function' && (
                <button
                  type="button"
                  onClick={() => {
                    setBranchExerciseError('');
                    setBranchExerciseDraft({
                      id: '',
                      gym_id: normalizedActiveGymId,
                      name: '',
                      muscle_group: EXERCISE_MUSCLE_GROUPS[0] || 'Pecho',
                      equipment_type: EXERCISE_EQUIPMENT_TYPES[0] || 'Máquina',
                      machine_name: '',
                      aliasesText: '',
                      notes: '',
                    });
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 px-4 py-2 text-xs font-extrabold text-white cursor-pointer shadow-sm"
                >
                  <Plus className="h-4 w-4" /> Nuevo ejercicio
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setEditingMachine(null);
                  setShowMachineModal(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#E10600] px-4 py-2 text-xs font-extrabold text-white hover:brightness-110 cursor-pointer shadow-sm"
              >
                <Plus className="h-4 w-4" /> Nueva máquina
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold text-zinc-600 mr-1">Músculo:</span>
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
              const itemGymRaw = String(item.gym_id || '').trim().toLowerCase();
              const isGlobalCatalogItem =
                !rawMachine && (!itemGymRaw || itemGymRaw === 'global' || itemGymRaw === 'default');
              const isBranchOwnedExercise = Boolean(
                !rawMachine &&
                  item.id &&
                  !isGlobalCatalogItem &&
                  normalizeScopedGymId(item.gym_id) === normalizedActiveGymId
              );
              return (
                <div
                  key={item.key}
                  className="rounded-xl border border-zinc-200 bg-slate-50 p-4 flex items-start justify-between gap-2"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="text-sm font-black text-zinc-900 break-words">{item.name}</div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-extrabold text-[#E10600]">
                        {item.muscle_group || item.category}
                      </span>
                      <span className="rounded-full border border-zinc-200 bg-white px-2 py-0.5 text-[10px] font-bold text-zinc-700">
                        {item.machine_name || item.equipment_type || item.category}
                      </span>
                      {isGlobalCatalogItem && (
                        <span className="rounded-full border border-zinc-200 bg-zinc-100 px-2 py-0.5 text-[9px] font-bold uppercase text-zinc-500">
                          Global
                        </span>
                      )}
                      {isBranchOwnedExercise && (
                        <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[9px] font-bold uppercase text-emerald-700">
                          Propio
                        </span>
                      )}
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
                  {isBranchOwnedExercise && canEditCoach && typeof onSaveGymExercise === 'function' && (
                    <button
                      type="button"
                      onClick={() => {
                        setBranchExerciseError('');
                        setBranchExerciseDraft({
                          id: String(item.id),
                          gym_id: normalizedActiveGymId,
                          name: String(item.name || ''),
                          muscle_group: String(item.muscle_group || 'Pecho'),
                          equipment_type: String(item.equipment_type || 'Máquina'),
                          machine_name: String(item.machine_name || ''),
                          aliasesText: normalizeExerciseAliases(item.aliases).join(', '),
                          notes: String(item.notes || ''),
                        });
                      }}
                      className="rounded-lg p-1.5 text-zinc-500 hover:bg-white hover:text-zinc-900 cursor-pointer shrink-0"
                      title="Editar ejercicio de esta sucursal"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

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

            <div className="px-4 sm:px-5 pt-3 pb-2.5 border-b border-zinc-200 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black uppercase tracking-wider text-zinc-800">
                  Plantillas del gym ({generalCloudTemplates.length})
                </span>
                <span className="text-[11px] font-semibold text-zinc-500">
                  Sincronizado con Supabase
                </span>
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
              {canEditCoach && (
                <div className="rounded-2xl border border-zinc-200 bg-slate-50 p-3 space-y-2">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-700">
                    Guardar rutina actual como plantilla
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      aria-label="Dirigido a (plantilla)"
                      value={targetGenderDraft}
                      onChange={(e) => setTargetGenderDraft(e.target.value)}
                      className="rounded-xl border border-zinc-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-zinc-800 focus:border-[#E10600] focus:outline-none"
                    >
                      {ROUTINE_TARGET_GENDER_OPTIONS.map((opt) => (
                        <option key={`drw-tg-${opt.value}`} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Objetivo (plantilla)"
                      value={goalDraft}
                      onChange={(e) => setGoalDraft(e.target.value)}
                      className="rounded-xl border border-zinc-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-zinc-800 focus:border-[#E10600] focus:outline-none"
                    >
                      {ROUTINE_GOAL_OPTIONS.map((opt) => (
                        <option key={`drw-gl-${opt.value}`} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      maxLength={80}
                      value={newTemplateTitleDraft}
                      onChange={(e) => setNewTemplateTitleDraft(e.target.value)}
                      placeholder={`${resolvedMethodologyName} (${nonEmptyDaysCount || activeDays.length} días)`}
                      className="flex-1 min-w-0 rounded-xl border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-900 placeholder-zinc-400 focus:border-[#E10600] focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={isSavingTemplate}
                      onClick={handleSaveCurrentAsGeneralTemplate}
                      className="whitespace-nowrap rounded-xl bg-[#E10600] px-3 py-1.5 text-xs font-extrabold text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer shrink-0"
                    >
                      {isSavingTemplate ? 'Guardando...' : '+ Guardar'}
                    </button>
                  </div>
                </div>
              )}

              {templateDrawerNotice && (
                <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-semibold text-zinc-800">
                  {templateDrawerNotice}
                </div>
              )}

              {filteredSavedTemplates.length === 0 ? (
                <div className="rounded-xl border border-dashed border-zinc-300 p-6 text-center text-xs text-zinc-500">
                  No hay plantillas guardadas con ese filtro.
                </div>
              ) : (
                filteredSavedTemplates.map((tpl, idx) => {
                  const tplKey = String(tpl.id || `${tpl.title || 'tpl'}-${idx}`);
                  const isCloudSelected =
                    Boolean(selectedGeneralTemplateId) && selectedGeneralTemplateId === tplKey;
                  const coachBadge = String(tpl.assigned_by_name || tpl.coach_name || 'Coach').trim();
                  const daysList = Array.isArray(tpl.days) ? tpl.days : [];
                  const activeTplDaysCount =
                    daysList.filter((d) => Array.isArray(d?.exercises) && d.exercises.length > 0)
                      .length || daysList.length;
                  const totalExercises = daysList.reduce(
                    (sum, d) => sum + (Array.isArray(d?.exercises) ? d.exercises.length : 0),
                    0
                  );
                  const isConfirmingDel = confirmDeleteTemplateId === tplKey;
                  const isDeletingThis = deletingTemplateId === tplKey;
                  return (
                    <div
                      key={tplKey}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleSelectGeneralCloudTemplate(tpl)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleSelectGeneralCloudTemplate(tpl);
                        }
                      }}
                      className={`w-full text-left rounded-2xl border p-3.5 transition cursor-pointer space-y-2 ${
                        isCloudSelected
                          ? 'border-[#E10600] bg-red-50/50 ring-1 ring-[#E10600]/40'
                          : 'border-zinc-200 bg-slate-50/70 hover:border-zinc-400 hover:bg-white'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-black text-zinc-950 truncate">
                            {tpl.title || tpl.methodology || 'Plantilla General'}
                          </div>
                          {tpl.methodology && (
                            <div className="text-[11px] font-semibold text-zinc-500 truncate">
                              {tpl.methodology}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="rounded-full bg-white border border-zinc-200 px-2 py-0.5 font-mono text-[10px] font-extrabold text-zinc-700">
                            {activeTplDaysCount}d · {totalExercises} ej.
                          </span>
                          {canEditCoach && tpl.id && !isConfirmingDel && (
                            <button
                              type="button"
                              title="Eliminar plantilla del gym"
                              onClick={(e) => {
                                e.stopPropagation();
                                setConfirmDeleteTemplateId(tplKey);
                              }}
                              className="rounded-lg border border-zinc-200 bg-white p-1 text-zinc-500 hover:border-[#E10600] hover:text-[#E10600] cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                        <span className="font-bold text-zinc-600">Coach: {coachBadge}</span>
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="rounded-md bg-sky-50 border border-sky-200 px-1.5 py-0.5 text-[10px] font-bold text-sky-900">
                            {getRoutineTargetGenderLabel(tpl.target_gender)}
                          </span>
                          <span className="font-bold text-[#E10600]">
                            {getRoutineGoalLabel(tpl.goal)}
                          </span>
                        </div>
                      </div>
                      {isConfirmingDel && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-200 text-[11px]"
                        >
                          <span className="font-bold text-red-700">¿Eliminar esta plantilla?</span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isDeletingThis}
                              onClick={() => handleDeleteGeneralTemplate(tpl)}
                              className="rounded-lg bg-[#E10600] px-2.5 py-1 font-extrabold text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                            >
                              {isDeletingThis ? 'Eliminando...' : 'Confirmar'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteTemplateId('')}
                              className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1 font-bold text-zinc-700 hover:border-zinc-950 cursor-pointer"
                            >
                              No
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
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
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-600 mb-1">
                  Coach responsable de esta rutina
                </label>
                <select
                  aria-label="Coach responsable en importación WhatsApp"
                  value={selectedCoachIdDraft}
                  onChange={(e) => setSelectedCoachIdDraft(e.target.value)}
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-bold text-zinc-900 focus:border-[#E10600] focus:outline-none"
                >
                  <option value="">Oficial del Gimnasio</option>
                  {activeGymCoaches.map((c) => (
                    <option key={`wa-coach-${c.id}`} value={String(c.id)}>
                      {c.name}{c.specialty ? ` · ${c.specialty}` : ''}
                    </option>
                  ))}
                  {legacyCoachNameDraft && (
                    <option value="__legacy__">
                      Anterior: {legacyCoachNameDraft}
                    </option>
                  )}
                </select>
              </div>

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
                <div className="rounded-xl border border-zinc-200 bg-slate-50 p-3 space-y-2 max-h-60 overflow-y-auto">
                  <div className="text-xs font-extrabold text-zinc-800">
                    Vista previa: {waImportPreview.blocks.length} día(s) ·{' '}
                    {waImportPreview.allItems?.length || 0} ejercicio(s)
                  </div>
                  {waImportPreview.blocks.map((blk) => (
                    <div key={blk.id} className="space-y-1.5">
                      <div className="text-[11px] font-black text-[#E10600] uppercase">
                        {blk.title}
                      </div>
                      {(blk.items || []).map((it) => {
                        const topSug = Array.isArray(it.topSuggestions)
                          ? it.topSuggestions.slice(0, 3)
                          : Array.isArray(it.suggestions)
                          ? it.suggestions.slice(0, 3)
                          : [];
                        return (
                          <div
                            key={it.lineId}
                            className="text-[11px] text-zinc-700 bg-white rounded-lg border border-zinc-200 px-2.5 py-2 space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-zinc-950 break-words">
                                {it.supersetGroup ? `[${it.supersetGroup}] ` : ''}
                                {it.matchedExercise?.name || it.matchedName || it.rawName}
                                {!it.matchedExercise ? ' (personalizado)' : ''}
                              </span>
                              <span className="font-mono text-[10px] text-zinc-500 shrink-0">
                                {it.series}x{it.reps}
                                {it.restSeconds ? ` · ${it.restSeconds}s` : ''}
                              </span>
                            </div>
                            {it.techNote && (
                              <div className="rounded border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] text-sky-800">
                                <span className="font-bold">Nota técnica: </span>
                                <span>{it.techNote}</span>
                              </div>
                            )}
                            {(!it.matchedExercise || it.status !== 'exact') && topSug.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                <span className="text-[9px] font-bold uppercase text-zinc-500">
                                  Sugerencias:
                                </span>
                                {topSug.map((sug) => (
                                  <button
                                    key={sug.id || sug.name}
                                    type="button"
                                    onClick={() =>
                                      setWaImportPreview((prev) =>
                                        prev
                                          ? {
                                              ...prev,
                                              blocks: (prev.blocks || []).map((b) =>
                                                b.id !== blk.id
                                                  ? b
                                                  : {
                                                      ...b,
                                                      items: (b.items || []).map((row) =>
                                                        row.lineId !== it.lineId
                                                          ? row
                                                          : {
                                                              ...row,
                                                              status: 'exact',
                                                              matchedExercise: sug,
                                                              matchedName: sug.name,
                                                              matchedId: sug.id,
                                                            }
                                                      ),
                                                    }
                                              ),
                                            }
                                          : prev
                                      )
                                    }
                                    className="rounded border border-zinc-300 bg-slate-50 hover:border-[#E10600] hover:bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-zinc-800 cursor-pointer"
                                  >
                                    {sug.name}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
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

      {branchExerciseDraft && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
          onClick={() => {
            if (!isSavingBranchExercise) setBranchExerciseDraft(null);
          }}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              if (!onSaveGymExercise || isSavingBranchExercise) return;
              const cleanName = String(branchExerciseDraft.name || '').trim();
              if (!cleanName) {
                setBranchExerciseError('Escribe el nombre del ejercicio.');
                return;
              }
              setIsSavingBranchExercise(true);
              setBranchExerciseError('');
              try {
                const res = await onSaveGymExercise({
                  ...(branchExerciseDraft.id ? { id: branchExerciseDraft.id } : {}),
                  gym_id: normalizedActiveGymId,
                  name: cleanName,
                  muscle_group: branchExerciseDraft.muscle_group || 'Pecho',
                  equipment_type: branchExerciseDraft.equipment_type || 'Máquina',
                  machine_name: String(branchExerciseDraft.machine_name || '').trim() || null,
                  aliases: normalizeExerciseAliases(branchExerciseDraft.aliasesText || ''),
                  notes: String(branchExerciseDraft.notes || '').trim(),
                  is_active: true,
                });
                if (!res?.ok) {
                  setBranchExerciseError(res?.message || 'No se pudo guardar el ejercicio.');
                  return;
                }
                setBranchExerciseDraft(null);
                setRoutineToast(
                  branchExerciseDraft.id
                    ? `✓ "${cleanName}" actualizado en tu sucursal`
                    : `✓ Ejercicio "${cleanName}" creado en tu sucursal`
                );
              } finally {
                setIsSavingBranchExercise(false);
              }
            }}
            className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-zinc-200 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-black text-zinc-950">
                  {branchExerciseDraft.id ? 'Editar ejercicio propio' : 'Nuevo ejercicio de sucursal'}
                </h3>
                <p className="text-[11px] text-zinc-500">
                  Solo aplica a esta sucursal; los ejercicios globales no se sobrescriben.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBranchExerciseDraft(null)}
                className="rounded-lg p-1 text-zinc-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              {branchExerciseError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                  {branchExerciseError}
                </div>
              )}
              <div>
                <label className="block text-xs font-bold text-zinc-700 mb-1">Nombre</label>
                <input
                  type="text"
                  required
                  value={branchExerciseDraft.name}
                  onChange={(e) =>
                    setBranchExerciseDraft((p) => (p ? { ...p, name: e.target.value } : p))
                  }
                  placeholder="Ej. Remo T en máquina"
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-950"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">Músculo</label>
                  <select
                    value={branchExerciseDraft.muscle_group}
                    onChange={(e) =>
                      setBranchExerciseDraft((p) => (p ? { ...p, muscle_group: e.target.value } : p))
                    }
                    className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-950"
                  >
                    {EXERCISE_MUSCLE_GROUPS.map((mg) => (
                      <option key={`br-mg-${mg}`} value={mg}>
                        {mg}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">Equipo</label>
                  <select
                    value={branchExerciseDraft.equipment_type}
                    onChange={(e) =>
                      setBranchExerciseDraft((p) => (p ? { ...p, equipment_type: e.target.value } : p))
                    }
                    className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-950"
                  >
                    {EXERCISE_EQUIPMENT_TYPES.map((eq) => (
                      <option key={`br-eq-${eq}`} value={eq}>
                        {eq}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-zinc-700 mb-1">
                  Máquina relacionada (opcional)
                </label>
                <input
                  type="text"
                  value={branchExerciseDraft.machine_name}
                  onChange={(e) =>
                    setBranchExerciseDraft((p) => (p ? { ...p, machine_name: e.target.value } : p))
                  }
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-950"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-zinc-700 mb-1">
                  Aliases (separados por coma)
                </label>
                <input
                  type="text"
                  value={branchExerciseDraft.aliasesText}
                  onChange={(e) =>
                    setBranchExerciseDraft((p) => (p ? { ...p, aliasesText: e.target.value } : p))
                  }
                  placeholder="Ej. Remo T, T-Bar Row"
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-950"
                />
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-zinc-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                disabled={isSavingBranchExercise}
                onClick={() => setBranchExerciseDraft(null)}
                className="rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-xs font-bold text-zinc-700 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSavingBranchExercise}
                className="rounded-xl bg-[#E10600] px-4 py-2 text-xs font-extrabold text-white cursor-pointer disabled:opacity-50"
              >
                {isSavingBranchExercise ? 'Guardando...' : 'Guardar ejercicio'}
              </button>
            </div>
          </form>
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
